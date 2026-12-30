// Optional background work only. Regular retrieval always has priority.
import {good,publicWords} from './continuity.mjs'
import {groupSourceId} from '../group-memory.js'
import {authored} from '../trial-evidence.js'
import {suppressed,roleConflict} from '../boundaries.js'
import {policy} from './preferences.mjs'

const local=e=>e?.ready&&['llama','wasm'].includes(e.backend)
const human=x=>good(x)&&!roleConflict(x)&&!!x.senderId&&!x.isBot&&!x.fromBot&&!x.bot&&!x.isForwarded&&!x.self&&!x.noRecall&&
 !x.editedAt&&!x.edited&&!x.replaced&&!x.recalled&&!x.withdrawn&&!x.deleted&&!x.revoked&&!x.revokedAt&&
 !x.deliveryGap&&!x.quoteConflict&&!['self','assistant','bot'].includes(String(x.senderId))
const usable=e=>good(e)&&e?.kind!=='self'&&!e.bot&&!e.edited&&!e.replaced&&!e.isForwarded&&e.id&&e.speakerId&&e.sourceId&&!e.noRecall&&!e.fromBot&&
 !e.isBot&&!e.editedAt&&!e.recalled&&!e.withdrawn&&!e.deleted&&!e.revoked&&
 !e.archived&&Number.isSafeInteger(e.at)&&e.at>0&&e.text?.length>=5&&e.text.length<=240&&publicWords(e.text)
export function createPreparation({delay=setTimeout,clear=clearTimeout,clock=Date.now}={}){
 const rooms=new Map()
 let timer=null,epoch=0,active=true
 const schedule=()=>{
  if(timer==null&&rooms.size){
   timer=delay(tick,350)
   timer?.unref?.()
  }
 }
 const tick=()=>{
  timer=null
  const job=rooms.values().next().value
  if(!job||!active)return
  const {key,engine,source,target,until,born}=job
  rooms.delete(key)
  try{
   if(born!==epoch||clock()>until||!local(engine)||!job.live())return
   if(engine.inflight||engine.warmQueue?.length||engine.retryAfter>clock()){
    rooms.set(key,job)
    return
   }
   if(!job.pending){
    const actor=policy(target,key,job.actor)
    if(!actor.view||actor.view.disabled||actor.view.muted)return
    const room=target.db.chats[key]
    job.pending=(room?.events||[]).slice(-42).reverse().filter(e=>usable(e)&&actor.visible(e)&&
      e.at<=job.at&&job.at-e.at<=18*3600000&&!suppressed(target,key,e.sourceId)&&
      !engine.hasVector?.(e)).slice(0,10).map(e=>({id:e.id,sourceId:e.sourceId,at:e.at,by:e.speakerId,word:e.text}))
   }
   const item=job.pending.shift()
   if(!item)return
   const event=target.eventBySource(key,item.sourceId)
   function current(){
    if(!active||born!==epoch||!job.live()||clock()>until||!local(engine)||!usable(event)||
       event.id!==item.id||event.at!==item.at||event.speakerId!==item.by||event.text!==item.word||
       target.eventBySource(key,item.sourceId)!==event||suppressed(target,key,item.sourceId))return false
    const scope=policy(target,key,item.by)
    const viewer=job.actor===item.by?scope:policy(target,key,job.actor)
    if(!viewer.view||viewer.view.disabled||viewer.view.muted||!viewer.visible(event)||viewer.view.limits.blocks(event.text))return false
    if(!scope.view||scope.view.disabled||scope.view.muted||!scope.visible(event))return false
    const recent=source.deref()?.recent?.(key,{limit:512,includeSelf:true})
    if(!Array.isArray(recent))return false
    const rows=recent.filter(r=>r&&(!r.chatKey||r.chatKey===key)&&groupSourceId(r,item.by)===item.sourceId)
    const x=rows[0]
    return rows.length===1&&human(x)&&x.ts===item.at&&String(x.senderId)===item.by&&
      authored(x)===item.word&&String(x.text).trim()===item.word
   }
   if(current())engine.warm([event],current)
   if(job.pending.length)rooms.set(key,job)
  }catch{/* A busy or disappearing host cannot block a conversation. */}
  finally{schedule()}
 }
 return {
  offer(target,key,actor,source,engine,live){
   if(!active||typeof key!=='string'||!key.startsWith('group:')||!local(engine)||typeof source?.recent!=='function'||
     !human(actor)||actor.chatKey&&actor.chatKey!==key||!groupSourceId(actor)||actor.ts>clock()+10000||
     !Number.isSafeInteger(actor.ts)||actor.ts<=0||!publicWords(actor.text)||typeof live!=='function')return
   if(rooms.size>=12&&!rooms.has(key))return
   rooms.set(key,{target,key,source:new WeakRef(source),engine,live,actor:String(actor.senderId),
    at:actor.ts,born:epoch,until:clock()+20000})
   schedule()
  },
  stop(){active=false;epoch++;rooms.clear();if(timer!=null)clear(timer);timer=null}
 }
}
