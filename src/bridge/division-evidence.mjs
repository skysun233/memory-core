// Pure, per-invocation evidence reducer. No parser or score can grant access.
// Opaque p0..p31 are scoped aliases, never display names or account ids.
import {createHash} from 'node:crypto'
import {readDivisionTurn} from './division-language.mjs'

const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const alias = x => typeof x==='string' && /^(?:p(?:[0-9]|[12][0-9]|3[01])|bot)$/u.test(x)
const stamp = x => typeof x==='string' && !!x.trim() && x.length<=256
const shape = (o,keys) => o && typeof o==='object' && !Array.isArray(o) &&
  [null,Object.prototype].includes(Object.getPrototypeOf(o)) &&
  Object.keys(o).every(k=>keys.includes(k))
const freeze = o => {
  if (!o || typeof o!=='object' || Object.isFrozen(o)) return o
  for (const v of Object.values(o)) freeze(v)
  return Object.freeze(o)
}
const kinds = ['offer','ask','suggest','commit','decline','release','report']
const directed = k => ['ask','suggest','release'].includes(k)
const own = k => ['commit','offer','decline','report'].includes(k)
const matches = (f,u) => f.object===u.object && f.verb===u.verb
// A responsibility label may have been kept intact. Exact rejoining is
// allowed to veto an obsolete state, never to manufacture a positive link.
const sameLabel=(f,u)=>(!f.verb || !u.verb) && f.verb+f.object===u.verb+u.object
const baseVerb = s => s.replace(/(?:过去|过来|回来|回去|出去|进来|进去|上去|下来|走|回|去|来)$/u,'')
const open = f => f.state==='open'
const ref = f => ({by:f.by,...f.span})
const dispute = f => { if (open(f)) f.state='unclear' }
const finish = f => { f.state='past' }

function snapshot(view) {
  if (!shape(view,['token','channel','groupTurns','complete','rows']) || view.complete!==true ||
      !stamp(view.token) || !['private','group'].includes(view.channel) ||
      view.groupTurns!==undefined && typeof view.groupTurns!=='boolean' ||
      view.channel!=='group' && view.groupTurns===true) return
  const rows=view.rows, receipts=new Set()
  if (!Array.isArray(rows) || !rows.length || rows.length>32) return
  const allowed = x => alias(x) && (x==='p0'||x==='bot'||view.groupTurns===true)
  const bound=[]
  for (let i=0;i<rows.length;i++) {
    const r=rows[i]
    if (!shape(r,['by','text','to','reply','receipt']) || !allowed(r.by) ||
        typeof r.text!=='string' || !r.text.trim() || r.text.length>196 ||
        r.to!=null && (!allowed(r.to)||r.to===r.by) ||
        r.reply!=null && (!Number.isInteger(r.reply)||r.reply<0||r.reply>=i||
          rows[r.reply].by!==r.to)) return
    if (r.by==='bot') {
      if (!stamp(r.receipt) || receipts.has(r.receipt) || r.reply==null || r.to!=='p0') return
      receipts.add(r.receipt)
    } else if (r.receipt!=null) return
    bound.push([r.by,r.text,r.to??null,r.reply??null,r.receipt??null])
  }
  return hash(['division/1',view.token,view.channel,view.groupTurns===true,bound])
}

// An unresolved revision never creates a positive fact. Use exact objects
// when the scope is known. A gap in coverage must be rejected by snapshot.
function barrier(facts,text) {
  const affected=facts.filter(f=>open(f)&&text.includes(f.object))
  for (const f of affected.length ? affected : facts) dispute(f)
}

function record(facts,f) {
  for (const old of facts) {
    if (!matches(old,f)) {
      if (sameLabel(old,f) && f.kind!=='offer' && (old.kind==='commit' || directed(old.kind))) dispute(old)
      if (old.object===f.object && old.actor===f.actor && old.kind==='commit' &&
          ['decline','report','release','commit'].includes(f.kind) &&
          (!old.verb || !f.verb || baseVerb(old.verb)===baseVerb(f.verb))) dispute(old)
      continue
    }
    if (f.kind==='release') {
      if (old.actor===f.actor && directed(old.kind) && old.by===f.by) finish(old)
      // Someone saying "no need" cannot retract another speaker's words.
      if (old.actor===f.actor && old.kind==='commit' && old.by!==f.by) dispute(old)
      continue
    }
    if (directed(f.kind)) {
      if (directed(old.kind) && old.actor===f.actor && old.by===f.by) finish(old)
      // Proposing to pass one's part on leaves the outcome unsettled.
      if (old.actor===f.by && old.kind==='commit') dispute(old)
      continue
    }
    if (old.actor===f.actor) {
      if (directed(old.kind)) {
        if (f.kind!=='offer') finish(old)
      } else if (f.kind!=='offer' || old.kind==='offer') finish(old)
    } else if (old.kind==='commit' && f.kind==='commit' && old.state!=='past' &&
               !(f.via?.by===old.actor && f.via.slot>old.span.slot)) {
      // Two promises are not an exclusive handoff. Keep both citations.
      dispute(old)
      dispute(f)
    }
  }
  facts.push(f)
}

// For a bare "I'll take it", require a verified reply to one plain request.
// An explicit object may pick one of several requests, never a nearby noun
// from an unaddressed turn. A competing action blocks object-only completion.
function bind(facts,r,u) {
  const bare=u.kind.startsWith('bare')
  const candidates=facts.filter(f=>open(f) && ['ask','suggest'].includes(f.kind) &&
    f.actor===r.by && (r.to==null||f.by===r.to) &&
    (r.reply==null||f.span.slot===r.reply) && (bare||f.object===u.object) &&
    (!u.verb || u.verb===f.verb))
  if (candidates.length!==1) return
  const p=candidates[0]
  if (bare && (r.reply==null || !p.plain)) return
  // Unthreaded matching is reserved for resolving an object or an
  // elliptical first-person response. A free-standing statement alone
  // is not evidence that the speaker responded to a particular request.
  if (r.reply==null && !u.needsLink && !u.implicit) return
  if (!bare && r.reply==null && !u.verb && facts.some(f=>f!==p && open(f) &&
      f.actor===r.by && f.object===p.object && f.verb!==p.verb)) return
  return p
}

// Return raw UTF-16 offsets. A clause with an ambiguous term boundary does
// not justify emitting that term as a detached snippet.
function locate(rows,span,term,exclude) {
  const {slot,start,end}=span
  const clause=rows[slot].text.slice(start,end)
  let found
  for (let i=clause.indexOf(term);i>=0;i=clause.indexOf(term,i+1)) {
    const pos=start+i
    if (exclude && exclude.slot===slot && pos<exclude.end && pos+term.length>exclude.start) continue
    if (found) return
    found={slot,start:pos,end:pos+term.length}
  }
  return found
}

function reduce(view) {
  const ticket=snapshot(view)
  if (!ticket) return
  const facts=[]
  for (let slot=0;slot<view.rows.length;slot++) {
    const r=view.rows[slot], parsed=readDivisionTurn(r.text,slot)
    if (parsed.barrier) { barrier(facts,r.text); continue }
    const start=facts.length
    for (const u of parsed.units) {
      if (u.kind==='change') {
        for (const f of facts) if (sameLabel(f,u) || f.object===u.object && (!u.verb||f.verb===u.verb)) dispute(f)
        continue
      }
      if (directed(u.kind) && r.to==null) {
        for (const f of facts) if (f.actor===r.by && f.object===u.object) dispute(f)
        continue
      }
      const bare=u.kind.startsWith('bare')
      const kind=bare ? ({bare:'commit',bareNo:'decline',bareOffer:'offer'})[u.kind] : u.kind
      if (!kinds.includes(kind)) return
      // A bot receipt establishes only what was sent, never a physical outcome.
      if (kind==='report' && r.by==='bot') { barrier(facts,r.text); continue }
      const actor=directed(kind)?r.to:r.by
      const via=own(kind) && kind!=='report' ? bind(facts.slice(0,start),r,u) : undefined
      const split=r.to!=null && parsed.units.some(x=>x.kind==='ask')
      if (u.implicit && !via && !split) { barrier(facts,r.text); continue }
      if (bare && (!via || parsed.units.length!==1) || u.needsLink && !via) {
        if (kind==='decline' || u.needsLink) barrier(facts,r.text)
        continue
      }
      const object=u.object??via?.object
      const verb=u.verb||via?.verb||''
      if (!object) return
      // An explicit object without an action cannot cancel one arbitrary
      // operation among several. It can make its own previous status unsafe.
      if (!verb && ['decline','release','report'].includes(kind)) {
        for (const f of facts) if (f.actor===actor && f.object===object && f.verb) dispute(f)
      }
      const item=u.object?locate(view.rows,u.span,object):via.item
      const action=u.verb?locate(view.rows,u.span,verb,item):via?.action??null
      if (!item || verb && !action) { barrier(facts,r.text); continue }
      record(facts,{kind,actor,by:r.by,verb,object,item,action,span:u.span,plain:parsed.plain,
        via:via&&ref(via),state:'open'})
    }
  }
  return {ticket,facts}
}

// Selection is about an utterance. 'standing' only says an undertaking is
// not under dispute in THIS approved episode. Never extrapolate execution.
function citation(f) {
  return {kind:f.kind,actor:f.actor,source:ref(f),object:f.item,verb:f.action,...(f.via?{via:f.via}:{})}
}
const allowedQuery=['kind','as','actor','by','object','verb','slot','via']
const validTime=(kind,as) => as==='said' || as==='standing' && kind==='commit'
function select(view,q) {
  if (!shape(q,allowedQuery) || !kinds.includes(q.kind) || !validTime(q.kind,q.as) ||
      ['actor','by'].some(k=>k in q&&!alias(q[k])) ||
      ['slot','via'].some(k=>k in q&&(!Number.isInteger(q[k])||q[k]<0||q[k]>=32)) ||
      'object' in q&&!stamp(q.object) || 'verb' in q&&typeof q.verb!=='string') return
  const ledger=reduce(view)
  if (!ledger) return
  const {ticket,facts}=ledger
  const selected=facts.filter(f=>f.kind===q.kind &&
    ['actor','by','object','verb'].every(k=>!(k in q)||q[k]===f[k]) &&
    (!('slot' in q)||q.slot===f.span.slot) && (!('via' in q)||q.via===f.via?.slot))
  const hits=selected.filter(f=>q.as==='said'||open(f)).map(citation)
  const status=hits.length>1?'many':hits.length?'one':
    q.as==='standing' && selected.some(f=>f.state==='unclear')?'unsettled':'missing'
  const proof=hash([ticket,q.as,status,hits])
  return freeze({kind:'division/1',ticket:proof,status,as:q.as,hits})
}

export function selectDuties(view,query) {
  try { return select(view,query) } catch { return undefined }
}

// The host must independently decompose every factual draft assertion.
// A non-empty list is checked against a rebuilt view and the exact citations
// actually furnished. Neither an intent label nor a match score is proof.
// No permission to send, conclude absence, assign credit or claim execution.
export function recheckDutyClaims(view,issued,claims) {
  try {
    const ledger=reduce(view)
    if (!ledger || issued?.kind!=='division/1' || !Array.isArray(issued.hits) ||
        !issued.hits.length || issued.hits.length>256 ||
        issued.status!==(issued.hits.length===1?'one':'many') ||
        issued.ticket!==hash([ledger.ticket,issued.as,issued.status,issued.hits]) ||
        !Array.isArray(claims)||!claims.length||claims.length>32) return false
    for (const c of claims) {
      if (!shape(c,['hit','kind','as','actor','by','verb','object','via','viaBy']) ||
          !Number.isInteger(c.hit) || c.hit<0 || c.hit>=issued.hits.length ||
          !validTime(c.kind,c.as) || issued.as!==c.as || !kinds.includes(c.kind) ||
          !alias(c.actor)||!alias(c.by)||typeof c.verb!=='string'||!stamp(c.object) ||
          ('via' in c)!==('viaBy' in c) ||
          'via' in c && (!Number.isInteger(c.via)||!alias(c.viaBy))) return false
      const h=issued.hits[c.hit]
      if (h.kind!==c.kind || h.actor!==c.actor || h.source.by!==c.by ||
          !ledger.facts.some(f=>f.kind===c.kind && f.by===c.by && f.actor===c.actor &&
            matches(f,c) && (c.as==='said'||open(f)) &&
            (!('via' in c)||f.via?.slot===c.via && f.via.by===c.viaBy) &&
            JSON.stringify(h)===JSON.stringify(citation(f)))) return false
    }
    return true
  } catch { return false }
}
