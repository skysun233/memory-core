// Community adapter for the three standard plugin hooks. No direct sending.
// Only pair turns when their actual delivery and immutable source are present.
import {invalidSource,recallLimits,suppressed,recallControl} from '../boundaries.js'
import {safeTrigger} from '../exchange.js'
import {groupSourceId} from '../group-memory.js'
import {authored} from '../trial-evidence.js'
import {groupHistoryIsPrivate,serviceNotice} from './guard.mjs'
import {narrative,carriesContent} from './ambient-purpose.mjs'
import {sameTopic,evidenceType} from './turn.mjs'
import {reviewPairs} from './reply-review.mjs'
import {replyChallenge,dialogueAdvice,lightTurn,localFocus} from './dialogue-flow.mjs'

function trusted(e){
 return !!e&&!invalidSource(e)&&safeTrigger(e)&&!e.noMemberRecall&&!e.noMemory&&
  !e.private&&!e.isAnonymous&&!e.fromAgent&&!e.authorConflict&&!e.replyConflict&&!e.elsewhere&&
  !e.images?.length&&!e.files?.length&&!e.tags?.includes('非本人控制')
}
function parent(rows,i){
 const r=rows[i]
 if(!r.conversationTo)return -1
 const p=rows.findIndex(x=>x.id===r.conversationTo)
 return p>=0&&p<i&&rows[p].role==='user'&&r.by===rows[p].by?p:-1
}
function recordMatches(store,key,event,actual){
 if(!event.sourceId||!event.id||suppressed(store,key,event.sourceId))return false
 const self=event.kind==='self'
 if(self){
  if(!event.verified?.startsWith('sha256:')||!event.confirmedPair||!event.replyTo||!event.recipientId||!event.deliveryId||
     !event.tags?.includes('回执:送达')||!store.verifySelf(key,event.id,event.text))return false
 }else if(!event.speakerId||!event.sourceId.startsWith('in:'+event.speakerId+':'))return false
 for(const r of actual){
  if(!r)continue
  if(self){
   if(String(r.mid??r.messageId)!==String(event.deliveryId))continue
   if(r.replyMessageId!=null&&String(r.replyMessageId)!==String(event.replySource))return false
   if(r.recipientId!=null&&String(r.recipientId)!==String(event.recipientId))return false
   if(!trusted(r)||(!r.self&&!['bot','assistant','self'].includes(String(r.senderId)))||r.text?.trim()!==event.text)return false
  }else{
   if(groupSourceId(r,event.speakerId)!==event.sourceId)continue
   if(groupSourceId(r)!==event.sourceId||r.self)return false
   if(!trusted(r)||authored(r)!==event.text)return false
  }
 }
 return true
}
export function groupGuidance(store,key,actor,query,options,ctx,budget,scope){
 if(!key.startsWith('group:')||!actor?.senderId||!query||actor.self||recallControl(query))return null
 const challenge=replyChallenge(query)
 if(!trusted(actor)||actor.text?.length>400||groupHistoryIsPrivate(query)||serviceNotice(query))
  return challenge?{isolate:true}:null
 if(!challenge&&!lightTurn(query)&&!localFocus(query))return null
 const sender=String(actor.senderId)
 if(sender!==String(options.speakerId))return null
 // Hints are fixed. Historical messages enter the normal delimited memory block only.
 const fallback={isolate:true,hint:dialogueAdvice(query,[])}
 if(!challenge)return fallback
 const now=Date.now()
 const events=store.db?.chats?.[key]?.events||[]
 const limits=recallLimits(events,sender,now)
 if(limits.blocks(query))return fallback
 let actual=[]
 if(typeof ctx.store?.recent==='function'){
  try{actual=ctx.store.recent(key,{limit:120,includeSelf:true})}catch{return fallback}
  if(!Array.isArray(actual))return fallback
 }
 const excluded=new Set(options.excludeSourceIds||[])
 const pool=events.slice(-120).filter(e=>e?.id&&(!scope||scope.visible(e)||recallControl(e.groupBody??e.text))&&!excluded.has(e.sourceId)&&e.sourceId!==groupSourceId(actor))
 const rows=pool.map(e=>{
   const self=e.kind==='self'
   const content=String(e.groupBody??e.text??'').trim()
   return {id:e.id,by:self?e.recipientId:e.speakerId,role:self?'assistant':'user',at:e.at,
     content,conversationTo:self?e.replyTo:undefined,archived:e.archived,
     private:!trusted(e)||limits.blocks(content)||groupHistoryIsPrivate(content)||serviceNotice(content)}
 })
 let anchorId
 if(actor.replyMessageId!=null){
  const hits=pool.filter(e=>e.kind==='self'&&e.deliveryId!=null&&String(e.deliveryId)===String(actor.replyMessageId))
  if(hits.length!==1)return fallback
  anchorId=hits[0].id
 }
 const selected=reviewPairs(rows,{by:sender,now,text:query,anchorId,words:r=>r.content,parent})
 if(!selected.length)return fallback
 const used=selected.map(r=>pool.find(e=>e.id===r.id))
 if(!used.every((e,i)=>recordMatches(store,key,i%2?{...e,replySource:used[i-1].sourceId?.slice(('in:'+used[i-1].speakerId+':').length)}:e,actual)))return fallback
 // Do not truncate names, evidence or a pair. If necessary drop the older pair.
 const render=items=>items.map(r=>(r.role==='assistant'?'本助手已回复':'当前发言者当时说')+' '+JSON.stringify(r.content)).join('\n')
 if(render(selected).length>budget&&selected.length===4){selected.splice(0,2);used.splice(0,2)}
 const prompt=render(selected)
 if(!prompt||prompt.length>budget)return fallback
 return {...fallback,prompt,used}
}

// Only add evidence for a continuation. Host messages remain under host control.
// An explicit quote must resolve exactly. The last exchange must not replace it.
export function continuation(store,key,actor,query,ctx,scope,budget){
 if(!trusted(actor)||!actor.senderId||!actor.mid||!Number.isSafeInteger(actor.ts)||
    scope.view?.muted||scope.view?.limits.blocks(query)||!scope.view||recallControl(query)||
    groupHistoryIsPrivate(query)||replyChallenge(query)||serviceNotice(query)||budget<60)return
 const direct=actor.replyMessageId!=null
 if(!direct&&!/^(?:那|然后|接下来|下一步|继续|这(?:个|步|里|次)|刚才|它|上面|前面|再说|后来|接着)/u.test(query))return
 let actual=[]
 try{actual=ctx.store?.recent?.(key,{limit:120,includeSelf:true})??[]}catch{return}
 if(!Array.isArray(actual))return
 const sender=String(actor.senderId)
 const population=new Set(actual.filter(t=>t?.senderId&&!t.self&&t.ts>=actor.ts-180000).map(t=>String(t.senderId))).size
 const limit=direct?1:population>=5?4:population>=3?3:2
 const pool=(store.db.chats[key]?.events||[]).slice(-120)
 const hits=pool.filter(e=>e.speakerId===sender&&e.kind!=='self'&&e.sourceId?.startsWith('in:'+sender+':')&&e.at<actor.ts&&
   actor.ts-e.at<=600000&&scope.visible(e)&&!e.archived&&!e.memberInvalid&&!e.memberSource&&e.memberBackground&&
   trusted(e)&&!groupHistoryIsPrivate(e.groupBody??e.text)&&!serviceNotice(e.text)&&!recallControl(e.text)&&
   (!direct||e.sourceId==='in:'+sender+':'+actor.replyMessageId)&&recordMatches(store,key,e,actual))
 if(direct&&hits.length!==1)return
 const selected=[],names=new Set()
 let size=0
 for(const e of (direct?hits:sameTopic(query,hits)).sort((a,b)=>b.at-a.at)){
  const t=e.groupBody??e.text
  if(!t||t.length>160||names.has(t)||t.length+size+16>budget)continue
  if(!direct&&narrative(query)&&!carriesContent(query,t))continue
  selected.unshift(e);names.add(t);size+=t.length+16
  if(selected.length===limit)break
 }
 if(!selected.length)return
 return {prompt:'当前发言者此前的原话，按时间排序，仅供衔接，不推断已完成。\n'+JSON.stringify(selected.map(e=>evidenceType(e.text)?'〔含'+evidenceType(e.text)+'〕'+(e.groupBody??e.text):e.groupBody??e.text)),used:selected}
}

