// Optional host-side preflight. Metadata only. The host supplies its own
// authorization and restriction decisions and accounts for every dynamic
// segment before rendering. We cannot attest to an opaque assembled prompt.
import {createHash} from 'node:crypto'

const id = x => typeof x === 'string' && x.length > 0 && x.length <= 128 &&
                     x.trim() === x && !/[\p{Cc}\p{Cf}]/u.test(x)
const kinds = new Set(['original','reply','quotation','summary','card','fragment'])
const dense = (a,n) => Array.isArray(a) && a.length <= n &&
  Array.from({length:a.length},(_,i)=>i).every(i=>Object.hasOwn(a,i))
const pair = x => {
  if (!id(x?.ref) || !id(x.revision)) throw Error('missing revision')
  return [x.ref,x.revision]
}
const route = status => Object.freeze({version:1,status,allow:Object.freeze([]),cache:'fresh'})
const same = (a,b) => a.length===b.length && a.every((x,i)=>x===b[i])
const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex')

function decide(s) {
  if (s?.version !== 1 || !id(s.turnToken) || !id(s.scope) || !id(s.policyStamp) ||
      !dense(s.sources,4096) || !dense(s.items,2048)) throw Error('unavailable')
  if (s.authorized !== true || s.complete !== true) return null
  const nodes = new Map()
  const key = id => JSON.stringify(id)
  for (const item of s.sources) {
    const ref = key(pair(item))
    if (nodes.has(ref) || !dense(item.parents,128)) return null
    const parents = item.parents.map(p=>key(pair(p))).sort()
    const usable = item.eligible===true && item.complete===true && item.restricted===false &&
      kinds.has(item.kind) && (item.kind==='original' ? !parents.length : !!parents.length)
    nodes.set(ref,{kind:id(item.kind)?item.kind:'',parents,usable})
  }

  // Compute the maximum dependency depth independent of query order.
  // Nodes with unknown provenance, or cycles, never enter the ready queue.
  const level=new Map(), waiting=new Map(), children=new Map(), ready=[]
  for (const [ref,n] of nodes) {
    if (!n.usable) continue
    if (!n.parents.length) {
      level.set(ref,0)
      ready.push(ref)
    } else {
      waiting.set(ref,n.parents.length)
      for (const p of n.parents) {
        if (!children.has(p)) children.set(p,[])
        children.get(p).push(ref)
      }
    }
  }
  for(let i=0;i<ready.length;i++){
    for(const child of children.get(ready[i])||[]){
      const remaining=waiting.get(child)-1
      waiting.set(child,remaining)
      if(remaining)continue
      const depth=1+Math.max(...nodes.get(child).parents.map(p=>level.get(p)))
      if(depth<=128){level.set(child,depth);ready.push(child)}
    }
  }
  const items=s.items.map(pair)
  // The source inventory may refer to previous versions but only one
  // revision per item may actually be selected by the host.
  if (new Set(items.map(([ref])=>ref)).size!==items.length) return null
  const allow=[]
  for (let i=0;i<items.length;i++) if (level.has(key(items[i]))) allow.push(i)
  const cache=s.cache
  let mode=cache===null?'none':'fresh',prefix=[]
  // Reuse only a known, still permitted, ordered prefix. An absent
  // inventory never proves an existing conversation or cache is clean.
  if (cache && cache.complete===true && cache.scope===s.scope && cache.policyStamp===s.policyStamp &&
      id(cache.revision) && dense(cache.items,allow.length) && cache.items.length) {
    try {
      prefix=cache.items.map(pair)
      if (prefix.every((item,i)=>same(item,items[allow[i]]))) mode='reuse'
    } catch { mode='fresh' }
  }
  const proof=digest([s.turnToken,s.scope,s.policyStamp,Array.from(nodes).sort(([x],[y])=>x<y?-1:x>y?1:0),items,allow,mode,
    mode==='reuse'?[cache.revision,prefix]:null])
  return {plan:Object.freeze({version:1,status:'filtered',allow:Object.freeze(allow),cache:mode}),proof}
}

/**
 * readSnapshot is a synchronous, trusted host callback. Each ref/revision
 * must bind the same exact material and attribution for its entire lifetime.
 * It must include today's controls before this call. No raw message content,
 * private store access or user identifiers are needed by this interface.
 */
export function createHistoryFilter(readSnapshot) {
  if (typeof readSnapshot!=='function') throw TypeError('readSnapshot')
  const tickets=new WeakMap()
  return Object.freeze({
    prepare(){
      try {
        const r=decide(readSnapshot())
        if (!r) return route('isolated')
        tickets.set(r.plan,{proof:r.proof,at:Date.now()})
        return r.plan
      } catch { return route('unavailable') }
    },
    // Call after assembling, and again immediately before using the answer.
    // 'positions' covers *all* history, including what is in the cache.
    verify(plan,actual){
      const ticket=tickets.get(plan)
      if (!ticket) return false
      let ok=false
      try {
        const age=Date.now()-ticket.at
        ok=age>=0 && age<=120000 && actual?.complete===true && actual.cache===plan.cache &&
          dense(actual.positions,2048) && same(actual.positions,plan.allow) &&
          decide(readSnapshot())?.proof===ticket.proof
      } catch { ok=false }
      if (!ok) tickets.delete(plan)
      return ok
    }
  })
}
