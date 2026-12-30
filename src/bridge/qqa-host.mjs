// Optional QQA API v1 adapter for hosts that keep a nested session and store.
// The default plugin cannot infer member-deletion cutoffs from an orchestrator.
// Never use flat chat IDs as an implicit cross-account or cross-persona grant.
import {createHash} from 'node:crypto'
import {withheld,protectedWords,repeatsProtected} from './discretion.mjs'
import {MemoryStore} from '../store.js'
import {blockedOrigin,recallControl} from '../boundaries.js'
import {canUse,policy,command} from './preferences.mjs'
import {groupAudience,turnStamp} from './turn.mjs'
import {good,publicWords,proofHistory,same,fault,work} from './continuity.mjs'
import {memberRecall,transcriptRequest} from './recall.mjs'
import {currentTextOnly} from './utterance.mjs'
import {norm} from './subject.mjs'
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const id=v=>Number.isSafeInteger(v)||typeof v==='string'&&!!v.trim()&&v.length<150
function clock(ms){
 const d=new Date(ms)
 return [d.getHours(),d.getMinutes(),d.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':')
}
const safe=(fn,otherwise)=>{try{return fn()}catch{return otherwise}}
const validTime=(ms,now)=>Number.isSafeInteger(ms)&&ms>0&&ms<=now
const block={block:true,reason:'本轮记忆证据或可见范围已改变，丢弃草稿并重新生成。'}

export function nestedHost(c){
 const s=c?.session
 if(c?.cfg?.memory?.globalEnabled===false||c?.cfg?.memory?.recall3Enabled===false||
    s?.chatKey!=null&&s.chatKey!==c.chatKey||s?.id!=null&&c?.sessionId!=null&&!same(s.id,c.sessionId))return true
 // Flat aliases never supply visibility, persona or account authorization.
 // All nested QQA traffic must enter through the explicit readScope adapter.
 return c?.orchestrator!=null||s?.chatKey!=null||s?.memoryOwner!=null||
   !(c?.windowMemory38===true&&c?.threadId!=null&&typeof c?.readSubjectScope==='function')&&
   Array.isArray(c?.triggerEntries)&&c.triggerEntries.some(r=>r?.memoryOwner!=null)
}

function scopeOf(c,readScope){
 const s=c?.session,host=c?.orchestrator,store=host?.store,key=c?.chatKey
 if(!s||typeof s!=='object'||!id(s.id)||s.chatKey!==key||!Array.isArray(s.sent)||!Array.isArray(s.trigger)||
    c.sessionId!=null&&!same(s.id,c.sessionId)||c.store!=null&&c.store!==store||
    !/^(group|private):\d+$/u.test(key)||key.split(':')[0]!==c.kind||c.proactive||c.reminder||
    c.threadId!=null||c.windowMemory38||c.readSubjectScope||c.triggerEntries?.length!==1||
    c.cfg?.memory?.globalEnabled===false||c.cfg?.memory?.recall3Enabled===false||
    typeof store?.recent!=='function'||typeof store.findByMid!=='function'||typeof store.findByLocalId!=='function')return
 const a=c.triggerEntries[0],g=readScope(c)
 if(!g||g.authorized!==true||g.enabled!==true||g.paused!==false||!id(g.epoch)||g.key!==key||
    !id(g.account)||!same(g.account,host.onebot?.selfId)||!id(g.persona)||!same(g.persona,store.currentOwner?.())||
    s.memoryOwner!=null&&!same(s.memoryOwner,g.persona)||!same(g.persona,a?.memoryOwner)||
    typeof g.visible!=='function'||typeof host.memory?.global?.isForgotten!=='function')return
 const allowed=r=>!!r&&id(r.id)&&id(r.mid)&&!r.manualTest&&!r.displayOnly&&r.threadId==null&&
   !r.forwardResId&&!r.media?.length&&!r.images?.length&&!r.reply&&!r.replyMessageId&&!r.atQqs?.length&&
   !r.atNames?.length&&!r.mentions?.length&&!r.hasExplicitMentions&&
   (r.chatKey==null||r.chatKey===key)&&same(r.memoryOwner,g.persona)&&validTime(r.ts,Date.now())&&
   !blockedOrigin(r)&&good(r)&&g.visible(r)===true&&host.memory.global.isForgotten(r.text)===false&&
   publicWords(r.text)&&!work(r.text)&&!r.text.includes('\n')
 if(!allowed(a)||a.self||!canUse(a)||command(a.text)||recallControl(a.text)||
    s.trigger!=null&&(s.trigger.length!==1||!same(s.trigger[0]?.mid,a.mid)||!same(s.trigger[0]?.senderId,a.senderId)))return
 const stamp=r=>hash([key,g.account,g.persona,g.epoch,r.id,turnStamp(r)])
 const live=store.findByLocalId(key,a.id),byMid=store.findByMid(key,a.mid)
 if(!allowed(live)||!allowed(byMid)||stamp(live)!==stamp(a)||stamp(byMid)!==stamp(a)||
    s.trigger!=null&&(!allowed(s.trigger[0])||stamp(s.trigger[0])!==stamp(a)))return
 return {a,g,s,key,store,allowed,stamp,id:hash([s.id,stamp(a)])}
}
function receipt(x,r){
 return hash([x.stamp(r),x.stamp(x.a),r.replyLocal,r.replyTargetId])
}
function sentRow(x,r){
 return x.allowed(r)&&r.self===true&&r.senderId==='self'&&same(r.replyLocal,x.a.id)&&
  (r.replyTargetId==null||same(r.replyTargetId,x.a.senderId))&&r.ts>=x.a.ts&&r.ts-x.a.ts<=1800000
}
function tool(c,x){
 return c.name==='send_message'&&c.toolName===c.name&&c.ctx?.session===x.s&&c.ctx.chatKey===x.key&&
   c.ctx.store===x.store&&c.ctx.kind===c.kind&&same(c.ctx.userId,x.a.senderId)&&same(c.ctx.selfId,x.g.account)
}
function texts(c,x){
 const args=typeof c.argsRaw==='string'?JSON.parse(c.argsRaw):c.argsRaw
 if(args?.replyToMessageId!=null&&!same(x.a.mid,String(args.replyToMessageId).replace(/^#/,''))||
    args?.atUserId!=null&&!same(x.a.senderId,args.atUserId))return
 const values=Array.isArray(args?.messages)?args.messages:[args?.messages]
 if(values.length&&values.length<=16&&values.every(t=>typeof t==='string'&&!!t.trim()))return values
}

// Only receipt fingerprints survive between turns. No foreign rows, messages,
// tool output or persona data are written to the plugin's ordinary database.
export function makeAdapter({readScope,rememberInbound,asMemoryContext,budget}){
 if(typeof readScope!=='function')throw TypeError('readScope must supply the current authorization')
 const turns=new WeakMap(),received=new Map()
 // Reusing a prepared session must not erase the fact that an earlier
 // draft depended on history, even when the new context is unauthorized.
 const protectedIds=new Map()
 const bound=s=>s&&id(s.id)&&protectedIds.has(String(s.id))
 const protects=c=>bound(c?.session)||bound(c?.ctx?.session)||
   turns.get(c?.session)?.proof||turns.get(c?.ctx?.session)?.proof
 const bind=s=>{
  protectedIds.set(String(s.id),true)
  if(protectedIds.size>512)protectedIds.delete(protectedIds.keys().next().value)
 }
 function revoke(t){
  for(const stamp of t?.stamps||[])received.delete(stamp)
  if(t){t.stamps=[];delete t.confirmation;delete t.send}
 }
 const ackStamp=(x,c)=>hash([x.id,c.name,c.toolName,c.argsRaw,c.result,x.s.sent])
 const get=c=>{
  const t=turns.get(c?.session)
  if(!t||t.invalid||!budget()||Date.now()<t.start||Date.now()-t.start>120000)return
  const x=scopeOf(c,readScope)
  return x&&x.id===t.id&&t.store===x.store&&same(x.s.replyLocal,x.a.id)&&same(x.s.memoryOwner,x.g.persona)?x:undefined
 }
 function lookup(c,x){
  const {a,key,store,allowed}=x
  if(currentTextOnly(a,a.text))return
  const request=transcriptRequest(a.text)
  if(!request?.cue||!['own','reply'].includes(request.type)||request.ordinal)return
  const context={chatKey:key,store,triggerEntries:[a]}
  const rows=proofHistory(context,key,true)
  if(!rows||!rows.length||!same(rows.at(-1).mid,a.mid)||
    c.kind==='group'&&!['open','direct','name'].includes(groupAudience(context,rows)))return
  const confirmed=r=>{
   const m=store.findByMid(key,r.mid),l=store.findByLocalId(key,r.id)
   return allowed(m)&&allowed(l)&&receipt(x,m)===receipt(x,r)&&receipt(x,l)===receipt(x,r)
  }
  const mids=new Set(),local=new Set()
  for(const r of rows){
   if(!id(r?.mid)||!id(r?.id)||mids.has(String(r.mid))||local.has(String(r.id))||
      r.chatKey!=null&&r.chatKey!==key||r.ts>a.ts)return
   mids.add(String(r.mid));local.add(String(r.id))
  }
  // Decide audience constraints before keyword filtering. A later notice
  // need not repeat the requested keyword. A new one invalidates a draft.
  const timeline=[]
  const localSources=new Set(rows.filter(r=>!r.self&&same(r.senderId,a.senderId)&&
    same(r.memoryOwner,x.g.persona)&&(r.chatKey==null||r.chatKey===key)).map(r=>String(r.id)))
  for(const r of rows){
   if(r.self&&(r.replyLocal==null||!localSources.has(String(r.replyLocal))||
      r.replyTargetId!=null&&!same(r.replyTargetId,a.senderId)))continue
   if(!same(r.memoryOwner,x.g.persona)||r.chatKey!=null&&r.chatKey!==key||!r.text||
      !r.self&&!same(r.senderId,a.senderId))continue
   if(!allowed(r))continue
   timeline.push({id:String(r.id),kind:r.self?'self':'speech',at:r.ts,
     speakerId:String(r.senderId),text:r.text,
     replyTo:r.self&&r.replyLocal!=null?String(r.replyLocal):undefined})
  }
  const privateIds=withheld(timeline,Date.now())
  const shield=protectedWords(timeline,privateIds)
  const ephemeral=new MemoryStore({maxTextLength:4000}),parents=new Map(),visible=[]
  for(const r of rows){
   if(r.self||!same(r.senderId,a.senderId)||!same(r.memoryOwner,x.g.persona))continue
   const live=same(r.mid,a.mid)
   if(!live&&r.ts<a.ts-request.span)continue
   if(!live&&(recallControl(r.text)||command(r.text)))return
   if(!live&&!norm(r.text).includes(request.cue))continue
   if(privateIds.has(String(r.id))||!allowed(r)||!confirmed(r)||!canUse(r)||live&&x.stamp(r)!==x.stamp(a))return
   if(parents.size>=32)return
   const e=rememberInbound(ephemeral,key,r)
   if(!e?.episodeSource||e.removed)return
   parents.set(String(r.id),{r,e})
   visible.push(r)
  }
  if(request.type==='reply')for(const r of rows){
   if(!r.self||r.replyLocal==null)continue
   const parent=parents.get(String(r.replyLocal))
   if(!parent||same(parent.r.mid,a.mid))continue
   const origin={...x,a:parent.r}
   if(privateIds.has(String(r.id))||!sentRow(origin,r)||!confirmed(r)||!received.has(receipt(origin,r)))return
   const e=ephemeral.addSelf(key,{text:r.text,at:r.ts,sourceId:'out:receipt:'+r.mid,
     recipientId:String(a.senderId),replyTo:parent.e.id,tags:['来源:已发送','回执:送达']})
   if(!e)return
   e.confirmedPair=true;e.deliveryId=r.mid;visible.push(r)
  }
  const ctx={...context,store:{recent:room=>room===key?visible:[]}}
  const selected=memberRecall(ephemeral,key,a,a.text,policy(ephemeral,key,a.senderId),ctx,budget(),{daily:false,preferences:false})
  if(selected?.kind!==request.type||!selected.prompt||!selected.used?.length||repeatsProtected(shield,selected.prompt))return
  return {content:asMemoryContext(selected.prompt),
    proof:hash([x.id,selected.prompt,selected.used.map(e=>[e.sourceId,e.at,e.deliveryId])])}
 }
 function validate(c,draft){
  const t=turns.get(c?.session),x=get(c)
  if(!x||!t?.proof||t.modelContext?.messages!==t.messages||t.messages!==c.messages||
     !c.messages?.includes(t.block)||hash(t.block)!==t.blockId||
     draft!=null&&(typeof draft!=='string'||!draft.trim()||fault(draft)||/^\s*DRAW_(?:STATIC|AUTO|GIF):/iu.test(draft)))return false
  return lookup(c,x)?.proof===t.proof
 }
 return {
  'before-context'(c){safe(()=>{
   const prior=turns.get(c?.session)
   if(prior?.proof||bound(c?.session)){
    if(prior){prior.invalid=true;delete prior.send}
    return
   }
   if(c?.session)turns.delete(c.session)
   const x=budget()&&scopeOf(c,readScope)
   if(x)turns.set(x.s,{id:x.id,start:Date.now(),store:x.store})
  })},
  'before-llm-messages'(c){safe(()=>{
   const x=get(c)
   if(!x||!Array.isArray(c.messages)||!same(x.s.replyLocal,x.a.id)||!same(x.s.memoryOwner,x.g.persona))return
   const t=turns.get(x.s)
   if(t.prepared)return
   t.prepared=true
   const found=lookup(c,x)
   if(!found)return
   const block={role:'system',content:found.content}
   bind(x.s)
   Object.assign(t,{proof:found.proof,block,blockId:hash(block),messages:c.messages,modelContext:c})
   c.messages.push(block)
  })},
  checkMemoryDraft(c,draft){return safe(()=>validate(c,draft),false)},
  'before-tool'(c){
   const t=turns.get(c?.session)
   if(c?.name!=='send_message'&&c?.toolName!=='send_message')return
   if(!t||t.invalid||!t.proof&&protects(c))return protects(c)?block:undefined
   return safe(()=>{
    delete t.send
    const x=get(c),values=x&&tool(c,x)&&texts(c,x)
    if(!values||!t.prepared)return t.proof?block:undefined
    if(t.proof&&(c.messages!==undefined&&c.messages!==t.messages||
       c.ctx?.messages!==undefined&&c.ctx.messages!==t.messages||
       !validate({...c,messages:t.messages},values.join('\n'))))return block
    t.send={at:Date.now(),from:x.s.sent.length,ctx:c.ctx,values:hash(values)}
   },t.proof?block:undefined)
  },
  'after-tool'(c){safe(()=>{
   const t=turns.get(c?.session)||turns.get(c?.ctx?.session)
   if(!t||c?.name!=='send_message'&&c?.toolName!=='send_message')return
   if(!t.send){
    // A duplicate of the same success is harmless. A correction, a
    // malformed acknowledgment or different output invalidates the
    // previous batch. It cannot confirm a new batch by itself.
    if(t.confirmation&&!safe(()=>{
     const x=get(c)
     return x&&tool(c,x)&&t.confirmation===ackStamp(x,c)
    },false))revoke(t)
    return
   }
   const sent=t.send
   delete t.send
   const x=get(c),result=c.result
   if(!x||!tool(c,x)||sent.ctx!==c.ctx||!same(x.s.replyLocal,x.a.id)||!same(x.s.memoryOwner,x.g.persona)||
      !result||result.isError||result.ok===false||typeof result.content!=='string'||result.content.length>32768)return
   const ack=JSON.parse(result.content),values=texts(c,x),ids=ack.messageIds,batch=x.s.sent.slice(sent.from)
   if(!values||!Array.isArray(ids)||!ids.length||ids.length!==ack.sent||ids.length!==values.length||
      ids.length!==batch.length||ack.partialFailure!==false||!ids.every(id)||new Set(ids.map(String)).size!==ids.length||
      sent.values!==hash(values))return
   const stamps=[]
   for(const [i,mid] of ids.entries()){
    const item=batch[i],row=x.store.findByMid(x.key,mid)
    if(!item||item.type!=='text'||!good(item)||item.text!==values[i]||!sentRow(x,row)||
       !same(x.store.findByLocalId(x.key,row.id)?.mid,mid)||
       !same(row.mid,mid)||row.ts<sent.at||item.text!==row.text||item.at!==clock(row.ts)||
       item.to!=null&&item.to!==x.key||item.messageId!=null&&!same(item.messageId,mid)||
       item.recipientId!=null&&!same(item.recipientId,x.a.senderId)||item.failed||item.pending||item.receipt!=null||
       item.replyMessageId!=null&&!same(item.replyMessageId,x.a.mid)||item.status!=null||item.ok===false||item.success===false)return
    stamps.push(receipt(x,row))
   }
   t.confirmation=ackStamp(x,c)
   t.stamps=[...(t.stamps||[]),...stamps].slice(-512)
   for(const stamp of stamps){
    received.set(stamp,true)
    if(received.size>512)received.delete(received.keys().next().value)
   }
  })}
 }
}

