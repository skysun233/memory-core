const MAX_PENDING = 2;

function todayKey(now = Date.now()) {
  const date = new Date(now);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function textTokens(text) {

  const s = String(text ?? '');
  let cjk = 0;
  for (const ch of s) if (/[\u3400-\u9fff]/u.test(ch)) cjk += 1;
  return cjk + Math.ceil((s.length - cjk) / 3);
}

function messagesTokens(messages) {
  return (messages || []).reduce((sum, m) => sum + 8 + textTokens(m?.content), 0);
}

function envHeaders(tag) {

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

  function tier() {
    if (!enabled || cfg.prefer === 'off') return 'off';
    if (process.env.OPENAI_BASE_URL && !gatewayConfig()) return 'off';
    if (gatewayConfig()) return 'gateway';
    if (cfg.prefer === 'direct' && directConfig()) return 'direct';
    if (cfg.prefer === 'host') return 'host';
    if (directConfig()) return 'direct';
    return 'host';
  }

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

    const job = dispatch(messages, maxTokens, tag, controller.signal).finally(() => { pending--; });
    try {
      return await Promise.race([job, expired]);
    } finally {
      clearTimeout(timer);
    }
  }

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

    configured: () => tier() !== 'off',
  };
}

export { textTokens, messagesTokens };
