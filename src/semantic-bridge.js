let provider = null;

export function setSemanticProvider(fn) {
  provider = typeof fn === 'function' ? fn : null;
}

export function getSemantic() {
  try {
    return provider ? provider() : null;
  } catch {
    return null;
  }
}

const graphic=/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3\u{20000}-\u{323af}]/u
const segmenter=new Intl.Segmenter('zh',{granularity:'grapheme'})
const western=/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]+(?:[-_.:][\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]+)*/gu
const precisely=/代号|编号|代碼|代码|标记|字母|数字|房间号|谁.*过|具体|原话|写的是|「|“/u
export function characterFence(query,han){
  const fullQuery=String(query??'').normalize('NFKC')
  const literal=fullQuery.match(/(?:谁.*?(?:说|提到|提|发|写|讲)过)\s*["「“『]([^"」”』\n]{1,80})["」”』]/u)?.[1]
  const q=literal||fullQuery
  const strict=!!literal||precisely.test(q)
  const letters=[...new Set(q.match(western)||[])].filter(w=>strict||w===q||
    (/[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u.test(w)?/[A-Z0-9]|[-_.:]|[^\x00-\x7f]/u.test(w):/^\d{4,}$/u.test(w)))

  const rare=ch=>han instanceof Set&&/\p{Script=Han}/u.test(ch)&&!han.has(ch)
  const mark=s=>graphic.test(s)||[...s].some(rare)||/\p{M}/u.test(s)||strict&&/[\p{S}\p{Lm}]/u.test(s)
  const signs=mark(q)?[...new Set([...segmenter.segment(q)].map(x=>x.segment).filter(mark))]:[]
  if(!letters.length&&!signs.length&&!literal)return null
  return event=>{
    const value=String(event.groupBody||event.text||'').normalize('NFKC')
    if(literal&&!value.includes(literal))return false
    if(letters.length){
      const words=new Set(value.match(western)||[])
      if(!letters.every(w=>words.has(w)))return false
    }
    if(signs.length){
      if(!signs.every(w=>value.includes(w)))return false
      const full=new Set([...segmenter.segment(value)].map(x=>x.segment))
      if(!signs.every(w=>full.has(w)))return false
    }
    return true
  }
}

export function localRanks(events, query, limit=12, path='ambient') {
  if (!events.length) return [];
  try {
    const service=getSemantic();
    if (!service || !['llama','wasm'].includes(service.backend)) return [];
    const filter=characterFence(query,service.han),pool=filter?events.filter(filter):events;
    if(!pool.length)return [];
    const allowed=new Set(pool);
    const explicit=(path==='paraphrase'||path==='fragment')&&service.backend==='wasm'&&typeof service.explicitCandidates==='function';
    if(explicit&&pool.length!==events.length)return [];
    const result=(explicit?service.explicitCandidates(pool,query,limit):service.vectorCandidates(pool,query,limit))
      .filter(item=>allowed.has(item.event) && Number.isFinite(item.score));
    service.noteRanking?.(path,result.length);
    return result;
  } catch { return []; }
}
