// Recheck the sources actually injected, including ordinary fact retrieval.
import {blockedOrigin,invalidSource,suppressed,withhold} from '../boundaries.js'
import {authored} from '../trial-evidence.js'
import {good,historyRows,proofHistory,same} from './continuity.mjs'

const self=r=>r?.self===true||/^(?:self|bot|assistant)$/iu.test(String(r?.senderId??'').trim())
const mid=r=>String(r?.mid??r?.messageId??'')
const changed=r=>blockedOrigin(r)||invalidSource(r)
export const directedAway=r=>r?.addressedElsewhere||r?.elsewhere||r?.atMe!==true&&
  (r?.hasExplicitMentions||r?.atQqs?.length||r?.atNames?.length||r?.mentions?.length)
export const plainMember=r=>!!r&&!self(r)&&!!String(r.senderId??'').trim()&&!changed(r)&&!directedAway(r)

export function sourceMid(e){
 if(e?.kind==='self')return String(e.deliveryId??'')
 const prefix='in:'+e?.speakerId+':'
 return e?.sourceId?.startsWith(prefix)?e.sourceId.slice(prefix.length):''
}
export function agrees(e,r,parent){
 if(!good(r)||changed(r)||!same(sourceMid(e),mid(r))||r.ts!=null&&e.at!==r.ts)return false
 if(e.kind!=='self')return plainMember(r)&&same(e.speakerId,r.senderId)&&e.text===authored(r)
 return self(r)&&typeof r.text==='string'&&r.text.trim()===e.text.trim()&&
   (r.recipientId==null||same(e.recipientId,r.recipientId))&&
   (r.replyMessageId==null||same(sourceMid(parent),r.replyMessageId))&&
   (r.replyLocal==null||parent?.sourceOrder==null||same(parent.sourceOrder,r.replyLocal))
}

// The host may deliver a withdrawal only in the latest history snapshot.
export function absorbWithdrawals(store,key,rows){
 const events=store.db.chats[key]?.events
 if(!events?.length||!rows?.length)return false
 const byMid=new Map(),invalid=new Set()
 for(const r of rows){
  const id=mid(r)
  if(!id)continue
  if(byMid.has(id)||changed(r)||!self(r)&&directedAway(r))invalid.add(id)
  byMid.set(id,r)
 }
 // Index once per snapshot. A withdrawal can have only a message id.
 const matched=[]
 for(const e of events){
  if(e.removed&&!e.awaitingReceipt||!e.sourceId)continue
  const id=sourceMid(e),r=byMid.get(id)
  if(!r)continue
  matched.push([id,e])
  if(invalid.has(id))continue
  const mine=e.kind==='self'
  const mismatch=mine!==self(r)||!mine&&r.senderId!=null&&!same(r.senderId,e.speakerId)||
    mine&&r.recipientId!=null&&!same(r.recipientId,e.recipientId)||
    Number.isSafeInteger(r.ts)&&Number.isSafeInteger(e.at)&&r.ts!==e.at||
    typeof r.text==='string'&&(mine?r.text.trim():authored(r))!==e.text.trim()
  if(mismatch)invalid.add(id)
 }
 let dirty=false
 for(const [id,e] of matched)if(invalid.has(id)&&(!e.removed||e.awaitingReceipt&&!suppressed(store,key,e.sourceId))){
  withhold(store,key,e.sourceId,'source-invalid');dirty=true
 }
 return dirty
}

export function watchEvidence(store,key,ctx,used,extend=false){
 if(!used?.length)return
 const tracked=new Map(),events=store.db.chats[key]?.events||[]
 function keep(e){
  if(!e?.sourceId||tracked.has(e.sourceId))return
  const stored=store.eventBySource(key,e.sourceId)
  if(!stored||stored.id!==e.id)return
  const parent=stored.replyTo&&events.find(x=>x.id===stored.replyTo)
  tracked.set(e.sourceId,{stored,parent,text:stored.text,at:stored.at,mid:sourceMid(stored),
   speaker:stored.speakerId,recipient:stored.recipientId,reply:stored.replyTo})
  if(parent)keep(parent)
 }
 for(const e of used)keep(e)
 if(!tracked.size)return
 const ids=new Set([...tracked.values()].map(x=>x.mid).filter(Boolean))
 const seen=new Set()
 return (current,initial=false)=>{
  const rows=proofHistory(current,key,extend)
  if(!rows)return false
  if(!initial&&absorbWithdrawals(store,key,rows.filter(r=>ids.has(mid(r)))))store.flush()
  for(const [id,x] of tracked){
   const e=store.eventBySource(key,id)
   if(!e||e!==x.stored||!good(e)||e.text!==x.text||e.at!==x.at||e.speakerId!==x.speaker||
      e.recipientId!==x.recipient||e.replyTo!==x.reply||sourceMid(e)!==x.mid||suppressed(store,key,id))return false
   if(!x.mid)continue
   const live=rows.filter(r=>mid(r)===x.mid)
   if(live.length>1||live.length===1&&!agrees(e,live[0],x.parent)||!live.length&&seen.has(id))return false
   if(initial&&live.length)seen.add(id)
  }
  return true
 }
}

// A host may acknowledge transmission before it can prove a reply target.
// A sender asking explicitly for delivery status can see that state only.
export function pendingStatus(store,key,actor,q,scope,ctx){
 if(!plainMember(actor)||scope?.view?.muted||scope?.view?.limits?.blocks(q)||actor.replyMessageId!=null||
    !/你.{0,12}(?:发了|发过|发送|交付|送达)|收到回执/u.test(q)||!/[?？]|吗|没|是否|回执/u.test(q))return
 const topic=q.replace(/你|之前|上次|刚才|那个|那份|这份|给我|发了|发过|发出去|发送|回执|有没有|已经|成功|送达|交付|到底|了吗|了没|吗|了|没|过|有|[，？?！!。\s]/gu,'')
 if(topic.length<2)return
 const events=store.db.chats[key]?.events||[]
 const matches=events.filter(e=>e.kind==='self'&&same(e.recipientId,actor.senderId)&&e.deliveryId!=null&&
   e.at<=Date.now()&&Date.now()-e.at<=180*86400000&&e.text.includes(topic)).sort((a,b)=>b.at-a.at)
 const e=matches[0]
 if(!e?.awaitingReceipt||matches[1]?.at===e.at||suppressed(store,key,e.sourceId)||!store.verifySelf(key,e.id,e.text))return
 const parent=events.find(x=>x.id===e.replyTo)
 if(!good(parent)||!scope.visible(parent)||!same(parent.speakerId,actor.senderId)||scope.view.limits.blocks(e.text))return
 const rows=historyRows(ctx,key)
 if(!rows||rows.some(x=>same(mid(x),e.deliveryId)&&!agrees(e,x,parent)))return
 const state=e.transmitted?'宿主确认该文本送达':'有发送记录，未核实送达'
 return {isolate:true,kind:'send-status',statusRef:e,proof:[e.id,state],used:[parent],
   prompt:state+'。仅说明这次发送记录，不复述正文，不证明接收者、附件内容或任务完成。'}
}
