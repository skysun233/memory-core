// Only complete, single-action questions can opt into an elapsed-day lookup.
// Bare durations and transcript ordinals retain their original interpretation.
import {calendar,civilNumber,samePeriod,stripCivilTime,audience,instruction} from './transcript.mjs'
import {placeRelation,namedResult,actionDetail} from './details.mjs'
import {ordinaryEvidence} from './event-frame.mjs'
import {compact,risky,progressBarrier} from './progress-safety.mjs'
import {body,statement} from './subject.mjs'
import {sourceMid} from './evidence.mjs'
import {same} from './continuity.mjs'

const elapsed=/^(我?)([一二两三四五六七八九十\d]+)天之?前/u
function dated(s){
 const d=elapsed.exec(s)
 if(!d){
  const period=calendar(s)
  if(!period||period.implicit)return
  return {period,rest:stripCivilTime(s).replace(/\s+/gu,'')}
 }
 const value=d[2]
 if(!/^(?:[1-9]\d*|两|[一二三四五六七八九]|[一二三四五六七八九]?十[一二三四五六七八九]?)$/u.test(value))return
 const back=civilNumber(value.replace('两','二'))
 const tail=s.slice(d[0].length)
 const part=calendar(tail)
 if(back>180||part===false||part&&!part.implicit)return
 return {period:{back,band:part?.band},rest:d[1]+stripCivilTime(tail).replace(/\s+/gu,''),elapsed:true}
}

export function dateRequest(raw){
 if(typeof raw!=='string'||raw.length>64||!ordinaryEvidence(raw))return
 const s=compact(raw).replace(/[?。!]+$/u,'')
 if(audience.test(s)||instruction.test(s)||/你|我们|我家|图片|照片|截图|原话|怎么|应该|打算|计划|准备|会不会|帮我|不|没|[「」“”"'@]/u.test(s))return
 const time=dated(s)
 if(!time)return
 const {period,elapsed}=time
 const q=time.rest.replace(/^(我?)(?:那|这)(?:一)?[次回]/u,'$1').replace(/(?:了|来着|呀|呢)$/u,'')
 // The scene and its requested relation must both be present.
 const place=/^我在([\p{Script=Han}]{2,12})([\p{Script=Han}])哪[儿里]$/u.exec(q)
 if(place){
  const [,scene,verb]=place
  return {period,match:t=>{
   if(!t.startsWith('我在'+scene))return false
   const tail=t.slice(scene.length+2)
   if(tail.startsWith(verb)&&/^(?:在|到|的是)[\p{Script=Han}]{2,18}$/u.test(tail.slice(1)))return true
   if(/^(?:旁|外|附近|隔壁|对面|边上|后面|门口|楼下|楼上|侧面)/u.test(tail))return false
   const pair=/^[\p{Script=Han}]{1,4},(?:我的)?([\p{Script=Han}]{2,6})是[\p{Script=Han}]{2,16}$/u.exec(tail)
   // Project the shared subject only for the existing relation matcher.
   // No normalised text is returned as evidence.
   return !!pair&&placeRelation(q.replace('在'+scene,''),'我的'+pair[1],true)
  }}
 }
 // When the subject was elided, require an explicit local month in the
 // first-person statement. Another matching act still defeats uniqueness.
 const result=/^我?(\p{Script=Han})(?:去|出|过|递)的[那这][篇件本份首封幅套款部]是什么(\p{Script=Han}{2})?$/u.exec(q)
 if(period.monthsPrior!=null&&result&&(!result[2]||namedResult.test(result[2]))){
  const measure=/[那这]([篇件本份首封幅套款部])是什么/u.exec(q)[1]
  const sameUnit=t=>{
   const declared=/的是[一二两三四五六七八九十\d]+([篇件本份首封幅套款部箱包袋盒桶张条把辆支只颗棵个瓶])/u.exec(t)
   return !declared||declared[1]===measure
  }
  return {period,verb:result[1],explicitMonth:!q.startsWith('我'),match:t=>t.startsWith('我'+result[1])&&sameUnit(t)&&
   /^(?:给|到|向)[\p{Script=Han}]{2,12}的是[\p{Script=Han}]{2,18}$/u.test(t.slice(2))}
 }
 const action=/^我(在[\p{Script=Han}]{2,10}?)?(又|再次)?([\p{Script=Han}]{1,2})了(个)?(?:什么|啥)([\p{Script=Han}]{0,6})$/u.exec(q)
 if(!action)return
 const [,scene='',again='',verb,classifier,object]=action
 if(!elapsed&&!scene&&!again&&!object)return
 if(/说|讲|问|答|提|猜|想|听|梦|转|传|让|叫|帮|替|给|在|是|要|能|会|该|需|得/u.test(verb))return
 const prefix='我'+scene+again+verb+'了'
 return {period,match:(t,adjacent)=>{
  if(!t.startsWith(prefix))return false
  const result=t.slice(prefix.length)
  if(!/^[\p{Script=Han}]{2,20}$/u.test(result))return false
  if(!object||result.endsWith(object))return true
  // A repeated action can name a result without repeating its category.
  // Quote only that adjacent utterance. Never infer the missing category.
  return adjacent&&!!again&&!!classifier&&!!period.band&&
   (actionDetail(q)?.[1]===verb||/^(?:制作|绘制|编织|雕刻|缝制|折|绣|剪|拼|塑|钩)$/u.test(verb))&&
   /^一?[只件枚幅条把盏座张朵块本首艘辆双套对][\p{Script=Han}]{2,12}$/u.test(result)
 }}
}

const plain=e=>e.threadId==null&&e.memoryOwner==null&&e.replyTo==null&&e.replyMessageId==null&&
 e.replyLocal==null&&e.quotedMessageId==null&&!e.editedAt&&!e.media?.length&&!e.images?.length&&!e.imageCount&&
 !e.archived&&!e.layerWithdrawn&&!e.layerUncertain&&!e.dialogueExcluded&&!e.memberBoundary&&
 !e.tags?.some(t=>String(t).startsWith('仅当轮:'))

export function dateEvidence(request,{mine,here,at,idx,usable,view,store,key,by,ctx,actor}){
 if(idx.bounded||view.limits.all||ctx.proactive||ctx.reminder||ctx.orchestrator!=null||ctx.windowMemory38||
    ctx.threadId!=null||ctx.memoryOwner!=null||!actor.mid||!Number.isSafeInteger(at)||at>Date.now())return
 const inside=t=>samePeriod(t,at,request.period)
 const clean=e=>{
  if(!usable(e)||e.at<=view.floor||!plain(e)||store.eventBySource(key,e.sourceId)!==e)return false
  const live=idx.live.get(sourceMid(e))
  return live?.length===1&&live[0].chatKey===key&&live[0].ts===e.at&&plain(live[0])
 }
 if(!plain(actor)||!clean(here))return
 const rows=mine.filter(e=>inside(e.at))
 if(!rows.length||rows.some(e=>e.at>=at||!clean(e)))return
 // Live rows may veto a missing source or later edit, never provide words.
 const ids=new Set(mine.map(sourceMid))
 for(const [id,list] of idx.live)for(const r of list){
  if(r.self||!same(r.senderId,by)||id===sourceMid(here))continue
  if(!Number.isSafeInteger(r.ts)||r.ts>=at||!ids.has(id)&&(inside(r.ts)||r.ts>rows.at(-1).at))return
 }
 if(request.verb&&request.period.monthsPrior>0){
  // A newer clarification can refer back across a month boundary. It
  // can defeat uniqueness, but never supplies evidence for that month.
  for(const e of mine)if(e.at>rows[0].at&&!inside(e.at)){
   if(!clean(e))return
   const s=compact(body(e)),when=calendar(s)
   if(when?.monthsPrior>0&&s.includes(request.verb))return
  }
 }
 const hits=[]
 for(const e of rows){
  const raw=body(e)
  if(!ordinaryEvidence(raw)||!statement(raw)||risky(compact(raw)))continue
  const s=compact(raw).replace(/[。!]+$/u,'')
  const when=calendar(s)
  if(when===false||when&&!samePeriod(e.at,e.at,when))continue
  const text=stripCivilTime(s).replace(/\s+/gu,'')
  const adjacent=rows.length===1&&e===mine[0]&&at-e.at<=1800000
  if(!request.match(text,adjacent))continue
  if(request.explicitMonth&&when?.monthsPrior!==0)return
  hits.push(e)
 }
 if(hits.length!==1)return
 const [hit]=hits
 if(mine.some(e=>e!==hit&&e.at>=hit.at&&(e.at===hit.at||!clean(e)||progressBarrier(body(e))||
   /不对|不是|从没|并没|没.{0,6}过|其实没|没这回事|不算|口误/u.test(body(e)))))return
 return hit
}
