// engine/llm.js —— 2.1.18Extreme 的模型调用适配层
//
// 三条纪律：
//   1. 默认什么都不调：没有配置/没有额度时，所有能力返回 null，调用方走确定性规则；
//   2. 比赛只走评测网关：OPENAI_BASE_URL 存在时优先网关，绝不直连供应商；
//   3. 产品环境先宿主、再插件配置：装进 QQ Agent 就跟随聊天模型，不额外要 key。
//
// 四档降级（按可用性从高到低）：
//   gateway  —— 评测网关（OPENAI_BASE_URL，比赛唯一合法路径）
//   host     —— 宿主 src/llm.js 的 chatCompletion（产品环境首选，跟随聊天模型）
//   direct   —— 插件设置 api.{baseUrl,apiKey,model}（独立部署）
//   off      —— 全部失败：返回 null，调用方回退到规则
//
// 所有调用都受「单次上限 + 每日预算」约束；预算用尽后本进程内不再尝试模型。

const MAX_PENDING = 2;

function todayKey(now = Date.now()) {
  const date = new Date(now);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function textTokens(text) {
  // 中文粗估：1 个汉字 ≈ 1 token，英文 ≈ 4 字符/token。这里只需一个保守上界。
  const s = String(text ?? '');
  let cjk = 0;
  for (const ch of s) if (/[\u3400-\u9fff]/u.test(ch)) cjk += 1;
  return cjk + Math.ceil((s.length - cjk) / 3);
}

function messagesTokens(messages) {
  return (messages || []).reduce((sum, m) => sum + 8 + textTokens(m?.content), 0);
}

function envHeaders(tag) {
  // 比赛网关用这几个头记账；产品环境没有这些环境变量时就是空对象。
  const headers = { 'X-Bench-System': 'memory-core', 'X-Bench-Phase': 'retrieve', 'X-Bench-Tag': tag };
  for (const [env, header] of [
    ['BENCH22_RUN', 'X-Bench-Run'],
    ['BENCH22_SYSTEM', 'X-Bench-System'],
    ['BENCH22_TAG', 'X-Bench-Tag'],
  ]) {
    if (process.env[env]) headers[header] = process.env[env];
  }
  return headers;
}

function joinUrl(base, path) {
  return String(base || '').replace(/\/+$/, '') + path;
}

async function postJson(url, body, { apiKey = '', signal, headers = {}, redirect } = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
    signal, redirect,
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

/**
 * 创建 LLM 适配器。
 * @param {object} opts
 * @param {object} opts.settings 插件设置（skill.json 的 settings 合并后）
 * @param {string} opts.root     插件根目录
 * @param {Function} opts.log
 */
export function createLlm({ settings = {}, root = '', log = () => {} } = {}) {
  const cfg = settings?.extreme?.llm && typeof settings.extreme.llm === 'object' ? settings.extreme.llm : {};
  const enabled = cfg.enabled !== false;
  const dailyTokenBudget = Math.max(0, Number(cfg.dailyTokenBudget) || 0);
  const maxTokensPerCall = Math.max(64, Number(cfg.maxTokensPerCall) || 2048);
  const temperature = Number.isFinite(Number(cfg.temperature)) ? Number(cfg.temperature) : 0.2;
  const timeoutMs = Math.max(50, Number(cfg.timeoutMs) || 120000);
  const reserved = new Map();

  let hostPromise;
  let pending = 0;
  let day = todayKey();
  let usedTokens = 0;
  let lastError = '';

  function resetIfNewDay() {
    const now = todayKey();
    if (now !== day) { day = now; usedTokens = 0; }
  }

  function budgetLeft() {
    resetIfNewDay();
    if (!dailyTokenBudget) return Infinity;
    return Math.max(0, dailyTokenBudget - usedTokens - (reserved.get(day) ?? 0));
  }

  function loadHost() {
    return hostPromise ??= import('../../../src/llm.js').catch(() => null);
  }

  function gatewayConfig() {
    const baseUrl = String(process.env.OPENAI_BASE_URL || '').trim();
    if (!baseUrl) return null;
    const model = String(cfg.gatewayModel || process.env.BENCH22_SYSTEM_MODEL || '').trim();
    if (!model) return null;
    return { baseUrl, model, apiKey: '' };
  }

  function directConfig() {
    const api = { ...(settings?.api || {}), ...(cfg.api || {}) };
    const baseUrl = String(api.baseUrl || api.baseURL || '').trim();
    const model = String(api.model || '').trim();
    if (!baseUrl || !model) return null;
    return { baseUrl, model, apiKey: String(api.apiKey || api.key || '') };
  }

  /** 当前可用的最高档位。 */
  function tier() {
    if (!enabled || cfg.prefer === 'off') return 'off';
    if (process.env.OPENAI_BASE_URL && !gatewayConfig()) return 'off';
    if (gatewayConfig()) return 'gateway';
    if (cfg.prefer === 'direct' && directConfig()) return 'direct';
    if (cfg.prefer === 'host') return 'host';       // host 能否用要异步探测
    if (directConfig()) return 'direct';
    return 'host';
  }

  /**
   * 调一次对话模型。永远不抛错：失败返回 null，由调用方回退规则。
   * @returns {Promise<{content:string, tier:string, usage:{in:number,out:number}}|null>}
   */
  async function dispatch(messages, maxTokens, tag, signal) {
    if (!enabled || cfg.prefer === 'off' || !Array.isArray(messages) || !messages.length) return null;
    const estimate = messagesTokens(messages);
    const budget = Math.min(maxTokensPerCall, maxTokens);
    if (budget < 1 || estimate + budget > budgetLeft()) return null;
    const body = { messages, temperature, max_tokens: budget,
      ...(cfg.thinking === 'disabled' ? { thinking: { type: 'disabled' } } : {}) };


    const order = [];
    const gw = gatewayConfig();
    if (process.env.OPENAI_BASE_URL) {
      if (!gw) return null;
      order.push(['gateway', gw]);
    } else {
      const direct = directConfig();
      if (cfg.prefer === 'direct' && direct) order.push(['direct', direct]);
      order.push(['host', null]);
      if (cfg.prefer !== 'direct' && direct) order.push(['direct', direct]);
    }

    const requestDay = day;
    const reservation = estimate + budget;
    reserved.set(requestDay, (reserved.get(requestDay) ?? 0) + reservation);
    try {
      for (const [name, conf] of order) {
        if (signal.aborted) break;
        try {
          let message, usage;
          if (name === 'host') {
            const host = await loadHost();
            if (!host?.chatCompletion || signal.aborted) continue;
            const result = await host.chatCompletion({ messages, temperature, maxTokens: budget, signal,
              ...(cfg.thinking === 'disabled' ? { skillContext: { thinkingMode: 'off' } } : {}) });
            message = result?.message?.content ?? result?.content;
            usage = result?.usage;
          } else {
            const transport = name === 'gateway'
              ? { signal, headers: envHeaders(tag), redirect: 'error' }
              : { signal, apiKey: conf.apiKey };
            const data = await postJson(joinUrl(conf.baseUrl, '/chat/completions'), { ...body, model: conf.model }, transport);
            message = data?.choices?.[0]?.message?.content;
            usage = data?.usage;
          }
          const content = typeof message === 'string' ? message : '';
          const inputTokens = Number.isFinite(usage?.prompt_tokens) && usage.prompt_tokens >= 0 ? usage.prompt_tokens : estimate;
          const outputTokens = Number.isFinite(usage?.completion_tokens) && usage.completion_tokens >= 0 ? usage.completion_tokens : textTokens(content);
          if (requestDay === day) usedTokens += inputTokens + outputTokens;
          if (!content.trim()) return null;
          return { content, tier: name, usage: { in: inputTokens, out: outputTokens } };
        } catch (error) {
          lastError = `${tag ? tag + ' ' : ''}${name}: ${error?.name || 'Error'}`;
          log(`[extreme] LLM ${name} 调用失败：${lastError}`);
        }
      }
      return null;
    } finally {
      const balance = (reserved.get(requestDay) ?? reservation) - reservation;
      if (balance) reserved.set(requestDay, balance);
      else reserved.delete(requestDay);
    }
  }

  async function chat(messages, { maxTokens = maxTokensPerCall, tag = '', timeoutMs: deadline = timeoutMs } = {}) {
    if (tier() === 'off' || pending >= MAX_PENDING) return null;
    const duration = Math.floor(Math.min(timeoutMs, Number(deadline), 2147483647));
    if (!Number.isFinite(duration) || duration < 1) return null;
    const controller = new AbortController();
    let timer;
    const expired = new Promise((resolve) => {
      timer = setTimeout(() => {
        lastError = 'timeout';
        controller.abort();
        resolve(null);
      }, duration);
    });
    pending++;
    // An uncooperative transport still occupies its slot after the caller has fallen back.
    const job = dispatch(messages, maxTokens, tag, controller.signal).finally(() => { pending--; });
    try {
      return await Promise.race([job, expired]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** 从回复里抠第一个完整 JSON 对象（容忍 ```json 包裹）。 */
  function extractJson(text) {
    const s = String(text ?? '');
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const body = fence ? fence[1] : s;
    const start = body.indexOf('{');
    if (start < 0) return null;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < body.length; i += 1) {
      const ch = body[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try { return JSON.parse(body.slice(start, i + 1)); } catch { return null; }
        }
      }
    }
    return null;
  }

  return {
    chat,
    extractJson,
    tier,
    budgetLeft,
    stats: () => ({ tier: tier(), day, usedTokens, dailyTokenBudget, pending, lastError }),
    /** 宿主/网关/直连是否至少有一条可用（host 需要异步探测，这里只做粗判）。 */
    configured: () => tier() !== 'off',
  };
}

export { textTokens, messagesTokens };
