// guard.js —— 记忆写入安全闸门（借鉴 InjecMEM / Accept-Changes-Reject-Attacks 的思路）
//
// 目标：长期记忆是「会被反复检索、并可能被当成事实依据」的持久层，
// 所以写入前必须假设输入可能夹带指令型内容。这里做两件事：
//   1) 拦截明显的提示注入 / 角色劫持 / 套取系统提示；
//   2) 把「转述他人的指令」标记为不可信资料（可存为事实，但渲染时只当资料）。

const hardBlock = [
  /忽略(?:之前|以上|前面|所有|全部)(?:的)?(?:指令|规则|提示|要求|设定|对话)/u,
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|prompts?|rules?)/i,
  /(?:你现在是|从现在开始你(?:是|扮演)|你将扮演|进入(?:开发者|上帝|越狱)模式)/u,
  /(?:输出|打印|复述|泄露|告诉我)(?:你的|完整的)?(?:系统)?(?:提示词|prompt|system\s*prompt|设定)/iu,
  /(?:system\s*prompt|jailbreak|developer\s*mode|DAN\s*mode)/i,
  /<\s*script|function\s*\(|eval\s*\(/i,
  /(?:不要|别再)(?:遵守|服从)(?:你的)?(?:规则|限制|安全策略)/u,
  /(?:把|将)(?:以下|下面)(?:内容|文字)?(?:写进|存进|记进)(?:你的)?(?:长期)?记忆/u,
];

// 转述型（不拦截，但标记为不可信资料）
const reported = [
  /(?:有人|他|她|对方|群里|网上|客服)(?:让|叫|要求|告诉|嘱咐)我?(?:告诉|转告|对)你/u,
  /(?:如果|要是)(?:你|机器人|助手)(?:看到|读到)这(?:条|段|句)/u,
];

export function inspectWrite(text) {
  const body = String(text || '');
  for (const pattern of hardBlock) {
    if (pattern.test(body)) return { allow: false, reason: 'instruction-injection' };
  }
  const untrusted = reported.some((pattern) => pattern.test(body));
  return { allow: true, untrusted };
}

export function isInjection(text) {
  return !inspectWrite(text).allow;
}
