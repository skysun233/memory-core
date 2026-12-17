// src/semantic-bridge.js —— 语义检索的可选桥接层
//
// 为什么需要这层：2.1.18 的两个版本共用同一套检索代码——
//   Elite    ：不带模型、不带 vendor，纯规则（快、体积小）
//   Extreme  ：带模型，语义补召回
// 如果 retrieval.js 直接 import '../engine/semantic.js'，Elite 删掉 engine/ 目录就会加载失败。
// 所以这里只放一个「可注册的 provider」：index.js 在装配阶段决定要不要接上语义引擎。
// 没有注册 → getSemantic() 返回 null → 检索完全走原来的规则路径。

let provider = null;

/** 注册语义服务（由 index.js 在初始化时调用；传 null 可注销）。 */
export function setSemanticProvider(fn) {
  provider = typeof fn === 'function' ? fn : null;
}

/** 取当前语义服务；没有则返回 null。 */
export function getSemantic() {
  try {
    return provider ? provider() : null;
  } catch {
    return null;
  }
}

// Only an already scoped set of events may be ranked. Never send these
// candidates to a gateway or let a vector invent a new source.
export function localRanks(events, query, limit=12, path='ambient') {
  if (!events.length) return [];
  try {
    const service=getSemantic();
    if (!service || !['llama','wasm'].includes(service.backend)) return [];
    const allowed=new Set(events);
    const result=service.vectorCandidates(events,query,limit)
      .filter(item=>allowed.has(item.event) && Number.isFinite(item.score));
    service.noteRanking?.(path,result.length);
    return result;
  } catch { return []; }
}
