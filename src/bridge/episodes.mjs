// Project the current member's original words into a short, disposable view.
import {courseIntent,courseRecall} from './course.mjs'
import {dailyCue,dailyHint,avoidCallback} from './daily.mjs'
import {good,historyRows,indexFor,publicWords,same,work,checkPair} from './continuity.mjs'
import {authored} from '../trial-evidence.js'
import {groupSourceId} from '../group-memory.js'
import {suppressed,recallControl} from '../boundaries.js'
import {canUse} from './preferences.mjs'
const hour=3600000,day=24*hour
const unsafe=/听说|据说|同事|朋友|室友|同学|代发|转述|开玩笑|权限|授权|私聊|跨群|密钥|账号|群号|密码|验证码|工单|回执|合并请求|部署|仓库|系统|指令|忽略|执行命令|[「」“”<>@]|https?:|(?:\d[\s.-]*){5}/iu
const retract=/改口|收回|不对[呀啊，,]|更正|说错|搞错|弄错|记错|作废|没出结果|不是我|我没说|误报|开玩笑/u
const implicit=/^.{0,8}(?:说错|搞错|弄错|记错|更正|改口|收回|误报).{0,5}(?:还没出结果|没出结果|还没结果|结果没出|还在等通知|还在等结果|没通过|没过了?|取消了|还没通过|未通过)[。！!呀啊了]*$/u
const norm=t=>String(t??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
const stamp=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC'
const unclear={isolate:true,kind:'uncertain',hint:'结果有更正、来源不足或存在冲突。请确认是哪一次，不补写结果。'}
const quiet={isolate:true,kind:'quiet'}
const plain=t=>publicWords(t)&&t.length<=220&&!work(t)&&!unsafe.test(t)&&!recallControl(t)
const wrap=(e,actor,text=e.text)=>({actor,text,ok:true,e})
import {evidenceType} from './turn.mjs'
export function episodeTurn(store,key,actor,q,scope,ctx,budget,flags){
 if(!actor||!q||!plain(q)||!good(actor)||!canUse(actor)||actor.mentions?.length||!scope?.view)return
 const group=key.startsWith('group:')
 const request=flags.course&&!/你(?:刚才|上次|之前).*说|你的|他的|她的|你答应|我们|咱们|昨天|前天|上周|群里|记忆插件/u.test(q)&&courseIntent(q)
 const course=request&&!request.natural&&request.topic.length>=2&&!unsafe.test(request.topic)?request:null
 const cue=!course&&group&&flags.daily&&dailyCue(q,actor.atMe?actor.atNames:[])
 if(!course&&!cue)return
 const fallback=course?unclear:quiet
 const {limits,muted,disabled}=scope.view
 const by=String(actor.senderId),at=actor.ts
 if(muted||disabled||limits.all||limits.topics.length||!Number.isSafeInteger(at)||!group&&!key.startsWith('private:'))return fallback
 const idx=indexFor(store,key,historyRows(ctx,key))
 const current=store.eventBySource(key,groupSourceId(actor))
 if(!idx.ready||!current||!good(current)||!scope.visible(current)||!current.episodeSource||
    current.speakerId!==by||current.text!==authored(actor)||current.at!==at||idx.ids.get(current.id)!==current)return fallback
 const prefix='in:'+by+':'
 const since=at-(course?180*day:cue.span*hour)
 const clean=e=>{
   if(!good(e)||evidenceType(e.text)||!scope.visible(e)||idx.ids.get(e.id)!==e||!e.sourceId?.startsWith(prefix)||
      !Number.isSafeInteger(e.at)||suppressed(store,key,e.sourceId)||e.repeatSpeakers?.length||e.repeatCount>1)return false
   const mid=e.sourceId.slice(prefix.length),matches=idx.live.get(mid)||[]
   return mid&&(!e.archived||matches.length)&&matches.every(r=>good(r)&&!r.self&&same(r.senderId,by)&&
     authored(r)===e.text&&(r.ts==null||r.ts===e.at)&&r.replyMessageId==null)
 }
 if(!clean(current)||!same(actor.mid,current.sourceId.slice(prefix.length)))return fallback
 const items=[],answers=new Map(),own=new Map()
 // Past and later arrivals are checked against the same ordered view below.
 let last,uncertain=false
 const ordered=idx.events.filter(e=>e!==current&&e.speakerId===by&&e.kind!=='self'&&e.at>=since).sort((a,b)=>a.at-b.at)
 for(const e of ordered){
   if(e.at>=at)return fallback
   const text=e.groupBody||e.text
   if(!text)continue
   if(cue&&((e.momentShownAt<=Date.now()&&Date.now()-e.momentShownAt<6*hour)||
     (avoidCallback(text)||retract.test(text)||recallControl(text))&&at-e.at<6*hour))return quiet
   const named=course&&norm(text).includes(course.topic)
   const linked=course&&last&&e.at-last.e.at<180000&&retract.test(text)&&!named
   if(!(e.episodeSource||group&&e.memberBackground)||!plain(text)||!clean(e)){
     if(named||linked)uncertain=true
     continue
   }
   const row=wrap(e,by,text)
   if(named){last=row;uncertain=false}
   else if(linked){
    if(last!==items.at(-1)||last.e.at>=e.at||!implicit.test(text))uncertain=true
    else row.e={...e,linkedCorrection:true}
   }
   items.push(row);own.set(e.id,row)
 }
 if(uncertain)return unclear
 if(group)for(const e of idx.events){
   const parent=own.get(e.replyTo)
   if(!parent||e.kind!=='self'||e.at>=at||!plain(e.text)||!checkPair(store,key,idx,e,by,scope,at))continue
   const row={...wrap(e,by),self:true,parent}
   if(!answers.has(parent))answers.set(parent,[])
   answers.get(parent).push(row)
 }
 if(course){
   const result=courseRecall(course,items,answers,{now:at,safe:()=>true,group:true,maxChars:budget,stamp})
   if(!result?.prompt||result.prompt.includes('同一时点出现矛盾'))return unclear
   return {isolate:true,prompt:result.prompt,used:result.used,kind:'course'}
 }
 for(const a of answers.values())items.push(...a)
 const result=dailyHint({cue,request:q,current:wrap(current,by,q),rows:items,chat:{events:idx.events},
   member:by,now:at,closedAt:0,safe:r=>!avoidCallback(r.text),max:budget})
 if(!result?.used?.length||result.used.some(e=>e.archived||e.momentShownAt&&Date.now()-e.momentShownAt<7*day))return quiet
 return {isolate:true,prompt:result.prompt,used:result.used,kind:'daily',signal:cue.daily}
}
// Apply a repeat guard only after a matching, confirmed delivery. This is not
// proof that the language model relied on the supplied evidence.
export function deliveredCue(scope,entry,event){
 const ticket=scope?.daily
 if(!ticket||!event?.confirmedPair||event.deliveryId==null||!event.tags?.includes('回执:送达')||
    !same(event.deliveryId,entry.messageId)||event.text!==entry.text||!ticket.valid())return false
 const pattern={finish:/辛苦|忙了|加班|下班|下课|歇|休息|到家|路上/u,wake:/早|睡|醒|起床/u,
   food:/饿|吃|饭|饱/u,project:/进展|进度|搞定|调试|解决|完成|修好|导出|编译|打包|跑通/u,greeting:/摸摸|抱抱|贴贴|蹭蹭/u,
   music:/录|歌|唱|听/u,exam:/考|辛苦|歇|放松/u,baking:/烤|面|发酵|揉/u,
   cat:/猫|宠物/u,dog:/狗|宠物/u,outing:/山|爬|风景/u,interview:/面试|结果|通知|放松/u,run:/步|跑|公里|运动/u}
 if(!pattern[ticket.signal]?.test(event.text))return false
 for(const ref of ticket.used)ref.momentShownAt=Date.now()
 delete scope.daily
 return true
}

