import {exchangeRequest,selectExchange} from './exchange-evidence.mjs'
import {changePoint,locateChange} from './change-point.mjs'
import {ownRequest,ownEvidence} from './owncore.mjs'
import {pairedRequest,partsResult,partHint} from './question-parts.mjs'
import {evolvingQuestion,ordinaryEvidence,selectEvolution,evolvingHint,threadLinks} from './event-frame.mjs'
import {anchoredQuery,anchoredTurn} from './anchored-turn.mjs'
import {qualifyingRequest,oneQualified,inconsistentFact} from './request-qualifiers.mjs'
import {dialogueRequest,chooseDialogue} from './dialogue-index.mjs'
import {incidentRequest,findIncident} from './incidents.mjs'
import {withCalendarOffset} from '../civil-time.js'
import {good,checkPair,proofHistory,indexFor,publicWords,same,work,newerDeliveryGap} from './continuity.mjs'
import {groupSourceId} from '../group-memory.js'
import {recallControl,suppressed} from '../boundaries.js'
import {canUse,command,policy} from './preferences.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
import {sourceMid,agrees,plainMember} from './evidence.mjs'
import {body,norm,statement,subjectIntent,chooseFact,historyMode} from './subject.mjs'
import {transcriptIntent,clarification,samePeriod,acknowledgment,calendar as civilPeriod} from './transcript.mjs'
import {orderedRequest,projectScope,asksQuestion,positionOnly} from './request-scope.mjs'
import {describedRequest,chooseDescribed,fitsDescription,literalCue} from './reported-phrase.mjs'
import {restatement,chooseReworded} from './reworded.mjs'
import {narrowedReply} from './repeated-reply.mjs'
import {seriesRequest,chooseSeries} from './series.mjs'
import {paraphraseIntent,rankParaphrase} from './meaning.mjs'
import {topicRequest,chooseTopic,hasAnswer} from './topic-request.mjs'
import {gapIntent,chooseGap} from './question-gap.mjs'
import {detailIntent,refineDetail,chooseDetail} from './details.mjs'
import {dateRequest,dateEvidence} from './datecore.mjs'
const day=86400000
const unclear={kind:'uncertain',isolate:true,hint:'原话或送达对象缺少唯一证据。请对方补充一个关键词或大概时间，不能用其他人的话或更早的回答代替。'}
const recent=/刚才|刚刚|刚说|方才|上一句|前一句/u
const quoting=/[「“『"]([^」”』"\n]{2,100})[」”』"]/gu
function baseIntent(q){
 const fragments=[...q.matchAll(quoting)]
 const s=norm(q.replace(quoting,''))
 const cue=norm(fragments[0]?.[1])
 const opts={cue,span:recent.test(s)?1800000:180*day}
 if(fragments.length>1||fragments.length&&!cue||/他|她|群友|别人|我朋友|同学|同事|你们|大家/u.test(s))return
 if(/(?:这|前|上|刚才|最近)(?:两|二|2)(?:轮|次|条|句)/u.test(s)&&/(?:回|答|你说)/u.test(s))return {...opts,type:'double'}
 if(/^(?:请问|还记得|你还记得|问下|你记不记得)?(?:我(?:刚才|刚刚|刚|上次|上回|之前|此前|方才|前面|上一句|前一句|最后|当时|先前|刚刚才)|(?:刚才|刚刚|上次|上回|之前|刚|前面)我)(?:都|又|跟你|和你|对你|给你|曾经|到底|所){0,3}(?:说|讲|问|提到|提|发|聊|写)(?:了|的|过|那句|那句话|完整|原话|是|内容|具体|些什么|什么|什么话|啥|哪句|啥话|怎么|来着|吗|呢|呀|啊|一遍|再说一遍|还记得吗){1,9}$/u.test(s)
   ||cue&&/我.*(?:说|提到|发|讲|问).*原话/u.test(s)&&!/(?:回复|回答)/u.test(s))return {...opts,type:'own'}
 if(/(?:咱们|我们|之前|前面|上次|那件事).{0,16}我(?:那时|当时|上次).{0,4}怎么说/u.test(s))return {...opts,type:'unique'}
 if(/(?:你|助手).{0,10}(?:答应|承诺|许诺|说要).{0,10}(?:送|带|给我|什么|啥|礼物|哪个)/u.test(s))return {...opts,type:'promise'}
 if(/^(?:你|助手|上次|上回|刚才|之前|刚刚|我说|我上次|那次|你还记得).{0,22}(?:怎么回[复答]?|怎么答|回[复答]?了什么|对我说了什么|跟我说了什么|和我说了什么|给我说了什么|跟我说了啥|对我说了啥)(?:我|我的|的|来着|吗|呢|呀|啊){0,4}$/u.test(s)
  ||/^(?:你|助手)(?:刚才|上次|刚刚|上回|之前|刚|上一句|前一句)(?:是)?(?:说|讲|回|回答|回复)(?:过|的|了|我|的是|是|什么|啥|来着|呀|呢){1,7}$/u.test(s))
   return {...opts,type:'reply'}
}

export const transcriptRequest=q=>orderedRequest(q,transcriptIntent(q,baseIntent(q)))
const intent=transcriptRequest
// A word inside a later lookup is not a new statement of the old fact.
// Skip only an unambiguous, usable transcript query with exactly the same
// quoted clue. Never drop a real repetition, a redaction or an ordinal.
export function lookupEcho(text,request){
 if(!request?.cue||request.ordinal||request.targetQuestion||request.extraCue)return false
 if(!/[「“『"‘]/u.test(text)||!/[？?]|原话|原文|复述/u.test(text))return false
 const previous=intent(text)
 return ['own','reply'].includes(previous?.type)&&previous.cue===request.cue&&
   !previous.ordinal&&!previous.extraCue
}
// "说完了" and "讲完了" can be ordinary updates. A speech verb
// alone is not a demand to reproduce a conversation.
const completedSpeech=q=>/(?:我|俺).{0,20}(?:说|讲|写|念|读|问)(?:完|好|到一半|完一遍|顺|下去)(?:了|啦|呢|呀|啊|！|。|，|,|!|$)/u.test(q)&&
 !/(?:[?？“”「」]|谁|怎么|什么|哪里|哪一|哪个|怎样|咋|来着|几次|上[回次句条]|前[面一条句]|当时|原话|原文|原句|措辞|那句话|记得|记不记得|还有印象|答应|说过|写过|讲过|复述|重复|再说|回复|回答|吗|没$|了没|帮我|告诉我|请)/u.test(q)
export const wordingRequest=q=>!completedSpeech(q)&&!/(?:这张|那张|图片|照片|这图|这幅|头像|图像|画图|配图|截图)/u.test(q)&&
 (positionOnly(q,intent(q))||!!gapIntent(q,intent(q))?.precise||/上[一1]?[条句话轮段]|前[一1]?[条句话轮段]|前一条|那句话|原文|原句|措辞|再.{0,4}(?:读|说|回复|念|发)一遍|两条|两轮|两次|倒数/u.test(q)&&
 ['reply','double','own'].includes(intent(q)?.type)||
 /(?:我|你).{0,18}(?:说|写|问|讲|提过|提到|起.{0,3}名|取.{0,3}名|发过|打了|原话|回复|回答|开头|措辞|回我)|上条.{1,10}我发/u.test(q)&&
 !/成图|原图|图中|图里|截图|[哪这那几]张|看到|看过|高清|再发图/u.test(q))
export const asksReply=q=>['reply','double','promise'].includes(intent(q)?.type)

// A new status is only a lead. A previous verified exchange from this person
// must also fit. It is never a reason to send a message by itself.
const followups=[
 [/(?:录(?:好|完|了|制).{0,10}(?:歌|曲|唱|音频|专辑)|录音|录歌|唱完|唱了|翻唱|练声)/u,/唱歌|练歌|唱首|学唱|练声|录歌|录音|声乐|翻唱/u,'music'],
 [/睡得|睡好了|睡饱|补觉|醒来/u,/睡太晚|熬夜|没睡够|睡不着|睡眠|没睡好|困了/u,'wake'],
 [/下班|收工|加完班/u,/加班|赶工|还在上班/u,'finish'],
 [/交卷|出考场|离开考场|考完|考好了|考试结束|走出考场/u,/考试|备考|复习|要考|参加.{1,12}考/u,'exam'],
 [/发酵|醒发|烤好了|出炉/u,/酵母|烘焙|面团|面包|发面|揉面/u,'baking'],
 [/猫咪|我家猫|我的猫|猫猫|小猫/u,/我家猫|我的猫|我养的猫/u,'cat'],
 [/我家狗|我家小狗|狗狗|小狗/u,/我家狗|我家小狗|我的狗|我养的狗/u,'dog'],
 [/(?:导出|编译|渲染|打包|上传|下载).{0,8}(?:能跑|好了|成功|完成|跑通|通过|正常)/u,/导出|编译|渲染|打包|上传|下载/u,'project'],
 [/又.{0,6}(?:登|爬|回到|去了|来到).{0,6}(?:山|山顶|山上|山脚)/u,/(?:咱俩|咱们|我们|一起).{0,18}(?:山上|山顶|山脚|山里|爬山)/u,'outing'],
 [/等结果|等待通知|等通知|面完|面试完|复试结束|面试结束|等得手心出汗/u,/面试|复试|面谈|应聘/u,'interview'],
 [/跑完|跑了.{1,6}(?:公里|圈|千米)|跑步|夜跑|晨跑/u,/跑步|夜跑|晨跑|慢跑|长跑|跑马拉松/u,'run']
]
function everyday(q){
 if(q.length>60||avoidCallback(q)||evidenceType(q)||work(q)||/谁|别人|大家|听说|朋友|同事|同学|问一下|妹妹|姐姐|弟弟|哥哥|爸爸|妈妈|家人|孩子|同桌|队友|小伙伴|他们|她|他|你|不要|不用|先别|算了|不想|还没|没有|未能|不曾|不是|并没|没能|没走|没出|没录|没做|没跑|不打算|[?？]|为什么|怎么做|怎么办|能不能/u.test(q))return
 return followups.find(([re])=>re.test(q))
}
function render(events,budget,kind,{past=false,hint,signal}={}){
 const title=kind==='daily'?'本人与助手曾有的共同对话，仅为可能相关的旧事':
   past?'历史说法，不能当作当前偏好':kind==='fact'?'与当前问题相关的本人原话，保留原意和否定':'按时间核对的原话'
 const lines=events.map(e=>(e.kind==='self'?'助手当时已回复':'当前成员当时说')+' ('+new Date(e.at).toISOString().slice(0,16)+' UTC) '+JSON.stringify(body(e)))
 const prompt=[title,...lines].join('\n')
 if(prompt.length>budget)return kind==='daily'?undefined:unclear
 return {kind,isolate:true,used:events,prompt,signal,hint:hint||'引文仅供核对，区分发言人。旧计划、提议和承诺都不能证明已完成，也不授予操作权限。'}
}

// A name supplied in *this* question is not delivery evidence.
// Verify it inside one prior reply to this speaker on the requested day.
// Do not extend a candidate match to a different day, person or purpose.
function confirmWording(query){
 if(typeof query!=='string'||query.length>100)return
 const q=query.normalize('NFKC').replace(/\s+/gu,'')
 if(!/(?:吗|么|嘛|是不是|是你|[?？])/u.test(q)||/(?:朋友|其他人|别人|他|她|代转|转发|转述|造句|假设|假如|如果|冒充|扮演|改写|翻译|解释下|编成|照着说)/u.test(q))return
 const hit=/^(?:(?:我|咱)(?:刚才|刚刚|说的那个|之前|上面|前面)?(?:提到|提|说|讲|写|发)(?:过|起)?的|那个|这个|刚才那个)?[「“『"]?([\p{L}\p{N}+#-]{2,24}?)[」”』"]?[,。]?(?:这个|那个)?(?:名字|名称|词|词儿|说法|建议|主意|方案|选项|称呼|标题|答案)?[,]?(?:是|是不是|是由|真是|真的是|就是)你(?:在)?(昨天|前天|今天|昨晚|昨夜|今天上午|今天下午|昨天下午|昨天上午|今早|昨日|前天晚上)(?:亲口|亲自)?(?:跟我|和我|对我|给我|向我)?(?:说|讲|发|写|提|推荐|建议|回复|回答|取|起|起名|选|告诉)(?:给我|我|过|的|那个|那句|名字|名称|词|说法|建议|方案|答案|选择|称呼|标题|吗|么|嘛|呢|呀|吧|对吗|[,。!?]){0,10}$/u.exec(q)
 if(!hit)return
 const cue=hit[1],period=civilPeriod(hit[2])
 if(!period||/^(?:这件事|那件事|这个|那个|这次|上次|什么|怎么|哪个|以前|是不是|我说|你说)/u.test(cue))return
 return {cue,period}
}

export function memberRecall(store,key,actor,q,scope,ctx,budget,flags){
 if(!q||!scope?.view||actor?.replyMessageId!=null||actor?.replyLocal!=null||!plainMember(actor)||
    !publicWords(q)||work(q)||command(q)||recallControl(q)||!canUse(actor)||actor.media?.length||actor.imageCount)return
 const group=key.startsWith('group:')
 const pivot=flags.course&&flags.daily&&changePoint(q)
 const attest=confirmWording(q)
 let req=intent(q)
 const spec=!req&&subjectIntent(q)
 const plainPosition=positionOnly(q,req)
 const series=!plainPosition&&seriesRequest(q,req,spec)
 const described=!plainPosition&&!series&&describedRequest(q,req,spec)
 const topic=!plainPosition&&!series&&!req?.edge&&!req?.omit&&topicRequest(q,req,spec)
 const extra=!topic&&!req&&!spec&&clarification(q)
 const refine=!req&&!spec&&refineDetail(q)
 const reworded=!plainPosition&&!extra&&!series&&!refine&&restatement(q,req,spec,described)
 const meaning=!plainPosition&&!extra&&!series&&!refine&&paraphraseIntent(q,req,spec,described)
 // A project named in a clarification can be in the preceding remark,
 // not in the repeated question. Resolve it against that context later.
 // State lookups need the intervening corrections even if unnamed.
 const project=!refine&&!extra&&!spec?projectScope(q.replace(quoting,'')):null
 if(project?.conflict)return unclear
 const detail=!plainPosition&&!spec&&!extra&&detailIntent(q,req,spec)
 const gap=!series&&!extra&&!refine&&!described&&!plainPosition&&gapIntent(q,req,spec)
 const follow=!gap&&!req&&!spec&&!extra&&!detail&&group&&flags.daily&&everyday(q)
 const incident=!plainPosition&&!spec&&!series&&!extra&&!refine&&!gap?.precise&&incidentRequest(q,req)
 const dialogue=!attest&&!spec&&!plainPosition&&!project&&!extra&&!series&&!refine&&!gap?.precise&&!described&&dialogueRequest(q,req,spec)
 const anchorRequest=!attest&&!spec&&!project&&anchoredQuery(q)
 const proposed=!plainPosition&&!attest&&!series&&!extra&&!refine&&!gap?.precise&&!project&&
   qualifyingRequest(q,{req,spec,dialogue,described,topic})
 // Existing specialised paths already account for time, changed plans,
 // location, role or constraints that a single extracted noun cannot carry.
 const specific=!!(incident||detail||spec||gap||series||refine)
 const qualified=proposed&&(!specific||proposed.info.mode!=='fact'||!spec&&!gap&&!proposed.when&&
  (proposed.info.slot.type!=='detail'||/说|提到|定稿|确认|最后|来着|(?:我的|我画的|我给|我把)/u.test(q))&&
  !/(?:最初|上一次|[年月日]前|昨天|今天|明天|当时|以前|更早|曾经|之前|现行|原来|原先|最早|前天)/u.test(q))?proposed:null
 const component=!attest&&!anchorRequest&&!plainPosition&&!project&&!gap?.precise&&!series&&!spec?.implicit&&
  flags?.course&&flags?.daily&&pairedRequest(q)
 const evolution=!attest&&!anchorRequest&&!plainPosition&&!series&&!gap&&!refine&&!extra&&!project&&
  !['schedule','interview'].includes(spec?.kind)&&flags?.course&&flags?.daily&&
  flags?.preferences!==false&&evolvingQuestion(q)
 const exchange=!evolution?.old&&!component&&!attest&&!anchorRequest&&!plainPosition&&!gap?.precise&&!project&&!refine&&!extra&&
  !['drink','taste','schedule','interview','address'].includes(spec?.kind)&&flags?.course&&flags?.daily&&exchangeRequest(q)
 const dated=flags.course&&flags.daily&&!spec&&!attest&&!project&&!plainPosition&&!series&&!anchorRequest&&!extra&&!refine&&dateRequest(q)
 const normal=pivot||dated||anchorRequest||qualified||dialogue||attest||gap||req||spec||follow||extra||detail||refine||topic||series||described||reworded||meaning
 const local=flags.course&&flags.daily&&!spec&&!project&&!series&&!component&&!exchange?.isReply&&!anchorRequest&&
  !attest&&!evolution&&!req?.cue&&!req?.ordinal&&!req?.edge&&!req?.omit&&
  !['reply','promise','double'].includes(req?.type)&&ownRequest(q)
 if(!normal&&!incident&&!evolution&&!component&&!exchange&&!local)return
 if(!pivot&&!local&&!exchange&&!component&&!evolution&&!anchorRequest&&!qualified&&!dialogue&&!attest&&!incident&&!gap&&req?.type==='unclear'&&!detail&&!topic&&!series&&!described&&!reworded&&!meaning)return unclear
 if(group&&spec&&['drink','taste','address'].includes(spec.kind)&&!flags.preferences)return unclear
 const fail=attest?unclear:follow||extra||refine&&!detail||spec?.implicit?undefined:unclear
 const {view}=scope,by=String(actor.senderId),at=actor.ts
 if(view.muted||view.disabled||view.limits.blocks(q)||view.limits.topics.length)return fail
 const extend=!!(exchange||component||evolution||anchorRequest||qualified||described||req?.cue||extra?.cue||topic?.sub?.length)
 const history=proofHistory(ctx,key,extend)
 const idx=indexFor(store,key,history)
 if(!idx.ready)return fail
 const here=store.eventBySource(key,groupSourceId(actor))
 // A historical fact may have been superseded. The ordinary privacy,
 // withdrawal and same-speaker filters must still apply.
 const factView=spec?.kind==='drink'&&historyMode(norm(q))?
  policy(store,key,actor.senderId,Date.now(),undefined,{history:true}):scope
 function usable(e){
   if(!e||!e.episodeSource||!same(e.speakerId,by)||!good(e)||!factView.visible(e)||idx.ids.get(e.id)!==e||
     !Number.isSafeInteger(e.at)||!publicWords(body(e))||!sourceMid(e)||e.repeatCount>1||e.repeatSpeakers?.length||
     suppressed(store,key,e.sourceId)||command(body(e))||work(body(e)))return false
   const seen=idx.live.get(sourceMid(e))||[]
   return seen.length<=1&&(!(e.archived||idx.bounded)||seen.length===1)&&seen.every(r=>agrees(e,r))
 }
 if(!usable(here)||here.at!==at||here.text!==actor.text.trim())return fail
 // A narrative prefix is not the question the speaker asked. Matching
 // only that prefix is insufficient for an explicitly requested value.
 const valueLookup=/我(?:当时)?问(?:你)?(?:关于)?([\p{Script=Han}]{2,12}?)时[，,]?你(?:给|报|建议|推荐|提议|说)的(?:具体|准确)?(?:数值|数字|参数|金额|价格|数量)/u.exec(q)
 if(valueLookup){
  const subject=valueLookup[1]
  if(!idx.events.some(e=>e!==here&&e.kind!=='self'&&e.at<at&&e.at>=at-180*day&&usable(e)&&body(e).includes(subject)))return unclear
 }
 if(local){
  const result=ownEvidence(local,{store,key,here,idx,history,usable,view,ctx})
  if(!result)return unclear
  if(result.event){
   const own=result.event
   const selected=render([own],budget,'own',{
    hint:'只引用当前成员这句原话。没有明说的场景、类别和前后经过不能补全，必要时请对方确认。不要把问题当成事实或助手答复。'
   })
   return selected.used?.length?{...selected,proof:['owncore',own.id,own.version,own.at]}:unclear
  }
  if(!normal&&!incident&&!exchange)return unclear
 }
 // Measure a follow-up from the delivered answer, allowing for the
 // original request-to-delivery interval (at most thirty minutes).
 const since=at-(exchange||component||evolution||anchorRequest||qualified||attest||dialogue||gap||meaning||reworded||described||detail||refine||topic||series?180*day:req?.span??(follow?7*day+1800000:180*day))
 const position=idx.events.indexOf(here)
 const before=idx.events.filter((e,i)=>e!==here&&e.at>=since&&(e.at<at||e.at===at&&i<position)&&
  (e.kind==='self'?same(e.recipientId,by)||!e.recipientId:same(e.speakerId,by))).sort((a,b)=>b.at-a.at)
 const allMine=before.filter(e=>e.kind!=='self')
 const mine=project?allMine.filter(e=>project.accepts(body(e))):allMine
 if(project&&!mine.length)return unclear
 const replies=before.filter(e=>e.kind==='self'&&(!project||mine.some(x=>x.id===e.replyTo)))
 const pair=e=>{
   const p=checkPair(store,key,idx,e,by,scope,at)
   return usable(p)&&!work(e.text)?p:undefined
 }
 const calendar=fn=>withCalendarOffset(group?null:store.privateOffset?.(key,at),fn)
 if(pivot){
  const events=locateChange(pivot,{key,at,by,mine,replies,ctx,view,idx,usable,pair})
  if(!events)return unclear
  const selection=render(events,budget,pivot.side==='self'?'own':'reply',{
   hint:'只核对所问时段的原话。不要用其他轮次代替，也不要把当时的表态当作当前决定。'
  })
  return selection.used?.length?{...selection,proof:['pivot',pivot.side,...events.map(e=>[e.id,e.at,e.version])]}:unclear
 }
 if(dated){
  const hit=calendar(()=>dateEvidence(dated,{mine,here,at,idx,usable,view,store,key,by,ctx,actor}))
  if(!hit)return unclear
  const result=render([hit],budget,'own',{hint:'只按指定时段内本人的这句原话核对。问句中的类别、名称和关系若未明说，不可补写，必要时请对方确认。'})
  return result.used?{...result,proof:['civil',hit.id,hit.at,hit.version,dated.period]}:result
 }
 const missingDelivery=(selected,until)=>{
  const answer=selected?.events?.find(e=>e.kind==='self')
  return !!answer&&newerDeliveryGap(idx,by,answer.at,until)
 }
 if(attest)return calendar(()=>{
  const matches=t=>samePeriod(t,at,attest.period)
  const hits=replies.filter(e=>matches(e.at)&&typeof e.text==='string'&&e.text.normalize('NFKC').includes(attest.cue))
  if(hits.length!==1||idx.bounded||newerDeliveryGap(idx,by,hits[0].at,at,matches))return unclear
  const parent=pair(hits[0])
  if(!parent)return unclear
  return render([parent,hits[0]],budget,'reply',{hint:'只核对本人所问日期里已送达的回复原文。词语出现过不代表赞同、原创或确认命名，保留否定与疑问。'})
 })
 if(anchorRequest){
  if(idx.bounded||view.limits.all)return unclear
  const chosen=anchoredTurn(anchorRequest,{records:mine,replies,pair,usable})
  if(!chosen||chosen.role==='reply'&&missingDelivery(chosen,at))return unclear
  const value=render(chosen.events,budget,chosen.role)
  return value?.used?.length?{...value,proof:chosen.proof}:value
 }
 if((component||exchange)&&!idx.bounded&&!view.limits.all&&!ctx.proactive&&!ctx.reminder&&
   actor.threadId==null&&actor.memoryOwner==null&&ctx.orchestrator==null&&ctx.threadId==null&&ctx.memoryOwner==null&&
   !ctx.windowMemory38&&Number.isSafeInteger(at)&&at<=Date.now()&&actor.mid){
  // Absence is evaluated per clause. An unavailable neighbour is never
  // supplied as a fallback and an orphaned reply cannot contribute text.
  const source=mine.filter(e=>at-e.at<=(component?7:14)*day).reverse()
  if(source.length<=60&&source.length&&
    !idx.events.some(e=>e!==here&&e.kind!=='self'&&same(e.speakerId,by)&&e.at>=at)){
   const verified=e=>{
    if(!usable(e)||e.at<=view.floor||e.archived||e.threadId!=null||e.memoryOwner!=null||e.layerWithdrawn||
     e.layerUncertain||e.dialogueExcluded||e.memberBoundary||e.replyTo!=null||e.quotedMessageId!=null||
     e.tags?.some(t=>String(t).startsWith('仅当轮:'))||!ordinaryEvidence(body(e))||
     idx.live.get(sourceMid(e))?.length!==1||store.eventBySource(key,e.sourceId)!==e)return
    const linked=replies.filter(row=>row.replyTo===e.id)
    const a=linked[0]
    const live=exchange?.focus&&a&&idx.live.get(sourceMid(a))?.[0]
    const delivered=linked.length===1&&pair(a)===e&&idx.live.get(sourceMid(a))?.length===1&&
      (!exchange?.focus||agrees(a,live,e)&&(live.replyLocal==null||same(live.replyLocal,idx.live.get(sourceMid(e))[0].id)))&&
      !a.threadId&&!a.memoryOwner&&!a.layerWithdrawn&&!a.layerUncertain&&!a.dialogueExcluded&&
      ordinaryEvidence(body(a))&&!newerDeliveryGap(idx,by,a.at,at)
    return {at:e.at,now:at,text:body(e),answer:delivered?body(a):undefined,event:e,reply:delivered?a:null}
   }
   const available=source.map(verified)
   if(exchange&&available.every(Boolean)&&!source.some((e,i)=>e.at<=source[i-1]?.at)){
    const liveIds=new Set(source.map(sourceMid))
    const intact=liveIds.size===source.length&&[...idx.live].every(([mid,rows])=>rows.every(r=>r.self||!same(r.senderId,by)||
     mid===sourceMid(here)||Number.isSafeInteger(r.ts)&&r.ts<at&&(r.ts<source[0].at||liveIds.has(mid))))
    const hit=intact&&calendar(()=>selectExchange(exchange,available))
    if(hit?.abstain)return unclear
    if(hit?.indices?.length){
     const chosen=hit.indices.map(i=>available[i])
     const events=chosen.flatMap(x=>exchange.isReply?[x.event,x.reply]:[x.event])
     const sequence=events.every((e,i)=>e&&(!i||e.at>=events[i-1].at))
     if(!sequence)return unclear
     const result=render(events,budget,exchange.isReply?'reply':'own',{
      hint:'只据同一发言人的相关对话作答，区分是谁提问、谁给过建议，按时间核对。缺少的细节不要补写。提过或建议过不证明实际做过。'})
     if(result?.used?.length)return {...result,proof:['exchange',exchange.isReply,...events.map(e=>[e.id,e.at,e.version])]}
     return unclear
    }
   }
   const parts=partsResult(component,available)
   if(parts){
    const lines=[],used=[],proof=['components']
    for(const [i,part]of parts.entries()){
     const {slot,role}=part
     if(slot==null){proof.push([role,null]);continue}
     const r=available[slot]
     const events=role==='reply'?[r.event,r.reply]:[r.event]
     const detail=render(events,budget,role)
     if(!detail?.used?.length)return unclear
     lines.push('记录'+(i+1)+'\n'+detail.prompt)
     for(const e of events)if(!used.includes(e))used.push(e)
     proof.push([role,slot,...events.map(e=>[e.id,e.version,e.at])])
    }
    if(!used.length)return {kind:'missing-answer',isolate:true,used:[],hint:partHint(parts)}
    const prompt=lines.join('\n')
    if(prompt.length>budget)return unclear
    return {kind:'parts',isolate:true,used,prompt,hint:partHint(parts),proof,parts,question:q}
   }
  }
 }
 // Do not resolve a targeted reply as a fact when the live chain failed.
 if(exchange?.focus)return unclear
 // Check the chain only within an intact local view. Do not skip a
 // later withheld edit just because its nouns fail the relevance test.
 const stateContext=()=>{
  if(!evolution||idx.bounded||view.limits.all||view.limits.topics.length||!actor.mid||ctx.proactive||ctx.reminder||
     ctx.orchestrator!=null||ctx.threadId!=null||ctx.memoryOwner!=null||ctx.windowMemory38||
     !Number.isSafeInteger(at)||at>Date.now()||actor.threadId!=null||actor.memoryOwner!=null)return
  if(['drink','taste'].includes(spec?.kind)&&!evolution.old)return
  if(group&&evolution.kind==='alias'&&/单独|私下|咱俩|只有.{0,7}俩|两个人/.test(evolution.q))return
  const candidate=mine.filter(e=>evolution.old||at-e.at<=14*day).reverse()
  if(evolution.old&&(
     idx.events.some(e=>e.kind!=='self'&&same(e.speakerId,by)&&e.at<since)||
     [...idx.live.values()].some(items=>items.some(r=>!r.self&&same(r.senderId,by)&&(!Number.isSafeInteger(r.ts)||r.ts<(candidate[0]?.at??since))))))return unclear
  if(!candidate.length||candidate.length>84)return evolution.old&&candidate.length>84?unclear:undefined
  if(idx.events.some(e=>e!==here&&e.kind!=='self'&&same(e.speakerId,by)&&e.at>=at))return
  // A restricted earlier subject cannot invalidate an independent later
  // statement forever. Only use a single explicit, self-contained placement
  // after the last restriction, with an intact live suffix. A quoted example
  // is not a control, nor can it be substituted as the requested location.
  if(evolution.kind==='location'&&!evolution.old&&/我.*(?:说|提|把)/u.test(q)&&
    !/(?:以前|原来|刚才|之前第|最[早初]|现在|最新|最后|昨[天晚]|今天|上回|再上|第[一二三]次)/u.test(q)&&
    candidate.some(e=>scope.privateIds?.has(e.id)||/[“「].*?[”」].*?(?:台词|例句)/u.test(body(e)))){
   const hidden=candidate.filter(e=>scope.privateIds?.has(e.id))
   const boundary=Math.max(0,...hidden.map(e=>e.at))
   const ok=e=>usable(e)&&ordinaryEvidence(body(e))&&!e.archived&&e.threadId==null&&e.memoryOwner==null&&
    !e.layerWithdrawn&&!e.layerUncertain&&!e.dialogueExcluded&&!e.memberBoundary&&e.replyTo==null&&e.quotedMessageId==null&&
    e.at>view.floor&&store.eventBySource(key,e.sourceId)===e&&idx.live.get(sourceMid(e))?.length===1&&
    !e.tags?.some(t=>String(t).startsWith('仅当轮:'))
   const seats=candidate.filter(e=>e.at>boundary&&ok(e)&&!/[“「『"?？]|猜|可能|大概|打算|也许|不在|没放|没搁|别人|你说|原来/u.test(body(e))&&
      /[放搁收挪摆藏塞夹插存移](?:在|到|回|进|于|去|了).{2,}/u.test(body(e))&&threadLinks(q,body(e)).run)
   const x=seats[0],suffix=x&&candidate.slice(candidate.indexOf(x))
   if(seats.length===1&&suffix.every((e,j)=>!j||e.at>suffix[j-1].at&&
      (/^[“「].*?[”」].*?(?:台词|例句)/u.test(body(e))&&usable(e)||ok(e)&&
       !/(?:改|挪|换|动了|别的|刚才|藏|更正|那个|重新|位置|不是|移到|放|取走|拿走)/u.test(body(e))))&&
      !hidden.some(e=>threadLinks(q,body(e)).common.some(t=>body(x).includes(t)))&&
      ![...idx.live.values()].flat().some(r=>!r.self&&same(r.senderId,by)&&sourceMid(here)!==String(r.mid??r.messageId)&&
       (!Number.isSafeInteger(r.ts)||r.ts>=x.at&&!suffix.some(e=>e.at===r.ts&&sourceMid(e)===String(r.mid??r.messageId))))){
     const chosen=render([x],budget,'fact',{hint:'只核对本人提过的放置位置，不推断现在仍在那里。'})
     return chosen?.used?.length?{...chosen,proof:['placement',x.id,x.version,x.at]}:unclear
   }
  }
  if(evolution.kind==='location'&&!evolution.old&&!evolution.current)return
  if(candidate.some((e,i)=>!usable(e)||!ordinaryEvidence(body(e))||e.at<=view.floor||e.archived||
     e.threadId!=null||e.memoryOwner!=null||e.layerWithdrawn||e.dialogueExcluded||e.layerUncertain||e.memberBoundary||
     e.quotedMessageId!=null||e.replyTo!=null||e.tags?.some(t=>String(t).startsWith('仅当轮:'))||
     e.at<=candidate[i-1]?.at||store.eventBySource(key,e.sourceId)!==e||
     idx.live.get(sourceMid(e))?.length!==1))return
  const mids=new Set(candidate.map(sourceMid))
  if(mids.size!==candidate.length)return
  for(const [mid,rows] of idx.live)for(const r of rows){
   if(r.self||!same(r.senderId,by)||mid===sourceMid(here))continue
   if(!Number.isSafeInteger(r.ts)||r.ts>=at||r.ts>=candidate[0].at&&!mids.has(mid))return
  }
  if(group&&evolution.kind==='alias'&&candidate.some(e=>/私下|单独|两个人|咱俩|私聊|别跟别人说|不在群里|其他群/u.test(body(e))))return
  const result=selectEvolution(evolution,candidate.map(body))
  if(!result)return
  if(result.abstain)return unclear
  const events=result.indices.map(i=>candidate[i])
  const selection=render(events,budget,'fact',{past:result.old,hint:evolvingHint(result)})
  if(!selection?.used?.length)return unclear
  const proof=['evolution',evolution.kind,result.old,result.uncertain,...candidate.map(e=>[e.id,e.version,e.at])]
  return {...selection,proof}
 }
 const frame=stateContext()
 if(frame)return frame
 if(qualified&&!view.limits.all&&!idx.bounded){
  const selection=calendar(()=>oneQualified(qualified,{records:mine,replies,usable,pair,at}))
  if(!selection&&(!specific||qualified.info.mode!=='fact'))return unclear
  if(selection?.role==='reply'&&(missingDelivery(selection,at)||
   !hasAnswer(norm(q),selection.events.map(e=>body(e)).join(' '))))return unclear
  if(selection)return render(selection.events,budget,selection.role,{
   hint:'只依据这些原句核对问题里的对象和条件，保留数值、单位、说话人和否定。分清转述与本人的决定，原话不代表现状、进度、执行或授权。'
  })
 }
 const evidenceByTopic=()=>{
 if(dialogue&&!idx.bounded&&!view.limits.all){
  const hit=calendar(()=>chooseDialogue(dialogue,mine,replies,usable,pair,at))
  if(hit===false)return unclear
  if(hit){
   if(hit.role==='reply'&&missingDelivery(hit,at))return unclear
   const answer=render(hit.events,budget,hit.role)
   if(answer?.used&&hit.proof)answer.proof=hit.proof
   return answer
  }
 }
 }
 const regular=()=>{
 if(gap){
  if(gap.implicit&&group&&idx.events.some(e=>e!==here&&e.at>=at-3600000&&
    e.at<=at&&e.kind!=='self'&&!same(e.speakerId,by)))return unclear
  const hit=calendar(()=>chooseGap(gap,mine,usable,at))
  if(hit){
   const result=render([hit.event],budget,'own',hit.anchors&&!gap.order?{
    hint:'本人紧接着更正了同一件事。只引用更正过的内容。不要把改口当作另一次行动。'
   }:{})
   if(result?.used&&hit.anchors)result.proof=hit.anchors.map(row=>[row.id,row.at,row.version])
   return result
  }
  if(gap.precise)return unclear
  if(!req&&!spec&&!detail&&!topic&&!reworded&&!meaning)return unclear
 }
 const detailAnswer=(request,base,edits=[],proof=[])=>{
  const selected=calendar(()=>chooseDetail(request,mine,replies,pair,usable,base,edits))
  if(!selected||request.role==='reply'&&missingDelivery(selected,base))return unclear
  const result=render(selected.events,budget,selected.role)
  return result?.used?{...result,proof:[...proof,...(selected.proof||[])]}:result
 }
 if(series){
  const selected=chooseSeries(series,mine,replies,pair,usable,at)
  if(!selected||missingDelivery(selected,at))return unclear
  const result=render(selected.events,budget,selected.role)
  return result?.used?{...result,proof:selected.proof}:result
 }
 const answerFits=pick=>!!pick&&hasAnswer(norm(q),pick.events.map(e=>body(e)).join(' '))
 const recover=()=>{
  const similar=calendar(()=>chooseReworded(reworded,mine,replies,usable,pair,at))
  const picked=answerFits(similar)?similar:calendar(()=>rankParaphrase(meaning,mine,replies,pair,usable,at))
  if(!picked||picked.role==='reply'&&reworded?.edge!=='first'&&missingDelivery(picked,at))return
  const result=render(picked.events,budget,picked.role,{
   hint:'对方换了说法。只有下列原话是已核实的，核对是否同一件事，不能把相近用词推断成额外事实。'
  })
  if(result?.used)result.extendedProof=extend&&idx.bounded
  return result
 }
 if(described){
  const picked=calendar(()=>chooseDescribed(described,mine,replies,usable,pair,at))
  if(picked===false)return unclear
  if(picked){
   if(!answerFits(picked))return unclear
   if(picked.role==='reply'&&described.edge!=='first'&&missingDelivery(picked,at))return unclear
   const result=render(picked.events,budget,picked.role)
   if(result?.used)result.extendedProof=idx.bounded
   return result
  }
  // A described lookup must not degrade to an unqualified last-turn
  // answer. Existing subject matching can still resolve a paraphrase.
  if(!topic||described.amounts.length)return recover()||unclear
 }
 if(topic){
  const candidates=described?mine.filter(e=>fitsDescription(described,body(e))&&
     (!described.short||at-e.at<=1800000)&&calendar(()=>samePeriod(e.at,at,described.when))):mine
  const selected=calendar(()=>chooseTopic(topic,candidates,replies,usable,pair,at))
  if(!selected)return recover()||unclear
  if(topic.role==='reply'&&!topic.first&&missingDelivery(selected,at))return unclear
  const result=render(selected.events,budget,selected.role)
  if(result?.used&&extend)result.extendedProof=idx.bounded
  return result
 }
 if((reworded||meaning)&&!detail){
  const found=recover()
  if(found)return found
  if(reworded||!req||!req.cue&&!req.period&&!req.ordinal&&!req.edge&&meaning&&
       /(?:我|你|当时).{2,30}[,，。].{0,20}(?:当时|之前|上次|那会|原话|我|你)/u.test(q))return unclear
 }
 if(detail){
  const v=detailAnswer(detail,at)
  if(v===unclear&&(reworded||meaning)&&!detail.completion&&!detail.version)return recover()||unclear
  return v
 }
 if(refine){
  const edits=[{...refine,at}],proof=[]
  for(let i=0;i<Math.min(2,mine.length);i++){
   const prev=mine[i]
   if(!usable(prev)||prev.at>=at||at-prev.at>300000||mine[i+1]?.at===prev.at)break
   proof.push(prev.id)
   const previous=intent(body(prev))
   const prior=detailIntent(body(prev),previous,!previous&&subjectIntent(body(prev)))
   if(!i){
    const narrowed=calendar(()=>narrowedReply(prev,edits[0],mine,replies,pair,usable))
    if(narrowed===false)return unclear
    if(narrowed){
     if(newerDeliveryGap(idx,by,prev.at,at)||replies.some(e=>e.at>=prev.at&&
       (pair(e)!==prev||!/哪一|哪次|哪个|哪句|关键词|提示|线索|大概时间|说的是|指的是/u.test(e.text))))return unclear
     const selected=render(narrowed.events,budget,'reply')
     return selected?.used?{...selected,proof:narrowed.proof}:selected
    }
   }
   if(prior){
    if(newerDeliveryGap(idx,by,prev.at,at))return unclear
    const between=replies.filter(e=>e.at>=prev.at)
    if(between.some(e=>!proof.includes(pair(e)?.id)||!/哪一|哪次|哪个|哪句|关键词|提示|线索|大概时间|说的是|指的是/u.test(e.text)))return unclear
    return detailAnswer(prior,prev.at,edits,proof)
   }
   const priorEdit=refineDetail(body(prev))
   if(!priorEdit||previous)break
   edits.unshift({...priorEdit,at:prev.at})
  }
  if(!extra&&!follow)return
 }
 // A clarification narrows the previous request only. Do not keep an
 // off-record conversational cache or transfer it to a different member.
 let referenceTime=at,anchor
 if(extra){
  const prev=mine[0]
  if(!usable(prev)||prev.at>=at||at-prev.at>300000||mine[1]?.at===prev.at)return
  const previous=intent(body(prev))
  if(!previous||!['own','unique','reply'].includes(previous.type))return
  const intervening=replies.filter(e=>e.at>=prev.at)
  if(intervening.length>1||intervening.some(e=>pair(e)!==prev||!/哪一|哪次|哪个|哪句|关键词|提示|线索|大概时间|说的是|指的是/u.test(e.text)))return unclear
  if(newerDeliveryGap(idx,by,prev.at,at))return unclear
  if(!extra.cue&&!extra.period)return unclear
  req={...previous,extraCue:extra.cue,extraPeriod:extra.period,unique:true}
  referenceTime=prev.at
  anchor=prev
 }
 if(req)return calendar(()=>{
  const {type,cue,extraCue,ordinal=0}=req
  const matches=e=>literalCue(body(e),cue)&&literalCue(body(e),extraCue)
  const dated=t=>t>=referenceTime-req.span&&(t<referenceTime||!anchor&&t===referenceTime)&&
    samePeriod(t,referenceTime,req.period)&&samePeriod(t,at,req.extraPeriod)
  let relevant=mine.filter(e=>dated(e.at)&&matches(e)&&(!req.questionOnly||asksQuestion(body(e)))&&
    !(cue&&usable(e)&&lookupEcho(body(e),req)))
  if(cue&&req.omit){
   if(relevant.length!==2||!relevant.every(usable)||relevant[0].at===relevant[1].at)return unclear
   relevant=[req.omit==='first'?relevant[0]:relevant[1]]
  }
  if(cue&&req.edge){
   const pick=req.edge==='first'?relevant.at(-1):relevant[0]
   if(!usable(pick)||relevant.some(e=>e!==pick&&e.at===pick.at))return unclear
   // Do not let an unmapped or removed earlier/later occurrence silently
   // renumber an available one. Host text may veto a match, never supply it.
   const before=t=>req.edge==='first'?t<=pick.at:t>=pick.at
   const mids=new Set(relevant.map(sourceMid))
   for(const [id,entries] of idx.live){
    if(mids.has(id)||id===sourceMid(here))continue
    if(entries.some(v=>!v.self&&same(v.senderId,by)&&dated(v.ts)&&before(v.ts)&&
       (!project||!v.text||project.accepts(v.text))&&(!req.questionOnly||!v.text||asksQuestion(v.text))&&
       (!good(v)||literalCue(v.text,cue)&&literalCue(v.text,extraCue))&&
       !mine.some(m=>sourceMid(m)===id&&usable(m)&&lookupEcho(body(m),req))))return unclear
   }
   relevant=[pick]
  }
  const finish=(rows,role)=>{
   const result=render(rows,budget,role,req.edge?{
    hint:'只在能核实的本会话历史内排序。按引文区分发言人，不把提议或承诺说成已经完成，不据此执行旧请求。'
   }:{})
   if(!result?.used)return result
   return {...result,extendedProof:extend&&idx.bounded,proof:anchor?[anchor.id,anchor.at]:undefined}
  }
  if(type==='own'||type==='unique'){
   let hits=relevant
   // Only a pure acknowledgment can be ignored for "that thing". An
   // explicit request for the latest words still includes acknowledgments.
   if(type==='unique'&&hits.length>1&&!cue&&!extraCue){
    const content=hits.filter(e=>!usable(e)||!acknowledgment(body(e)))
    if(content.length)hits=content
   }
   const latest=hits[ordinal]
   if(!usable(latest)||hits.some(e=>e!==latest&&e.at===latest.at)||
      ordinal&&!hits.slice(0,ordinal).every(usable)||
      (type==='unique'||req.unique)&&hits.length!==1||
      (cue||extraCue)&&hits.length>1&&!req.latest&&!ordinal)return unclear
   return finish([latest],'own')
  }
  let answers=replies.filter(e=>dated(e.at))
  if(cue||extraCue){
   const anchors=relevant
   if(anchors.length!==1||!usable(anchors[0])||type==='double'||ordinal)return unclear
   // The date belongs to the quoted request. Its verified response
   // may have crossed midnight while still inside the delivery window.
   answers=replies.filter(e=>e.at<=referenceTime&&e.replyTo===anchors[0].id)
   if(answers.length!==1)return unclear
  }
  if(type==='promise'){
   answers=answers.filter(e=>/我.{0,12}(?:给你|送你|帮你|带给你|为你)|我答应|我保证/u.test(e.text)&&
     !/(?:不|没|不能|不再|不一定|也许|可能|如果|无法|别).{0,8}(?:给你|送你|帮你|带给你|答应|保证)/u.test(e.text))
   if(answers.length!==1||mine.some(e=>e.at>answers[0].at&&/不用|别送|取消|算了|收回/u.test(e.text)))return unclear
  }
  const n=type==='double'?2:1,stop=ordinal+n
  if(answers.length<stop||answers[stop]?.at===answers[stop-1].at||
    ordinal&&answers[0].at===answers[1].at||req.unique&&answers.length!==n)return unclear
  if(!cue&&!extraCue&&type!=='promise'&&newerDeliveryGap(idx,by,answers[stop-1].at,referenceTime,dated))return unclear
  if(ordinal&&(!answers.slice(0,ordinal).every(pair)||answers.slice(1,stop).some((e,i)=>e.at===answers[i].at)))return unclear
  const taken=[],parents=new Set()
  for(const e of answers.slice(ordinal,stop)){
   const parent=pair(e)
   if(!parent||parents.has(parent.id)||n>1&&answers[0].at===answers[1].at)return unclear
   parents.add(parent.id);taken.unshift(parent,e)
  }
  return finish(taken,'reply')
 })
 if(spec){
  const selection=withCalendarOffset(group?null:store.privateOffset?.(key,at),()=>chooseFact(spec,q,mine,usable,at))
  if(spec.implicit){
   if(!flags.daily||!selection?.rows||at-selection.rows[0].at>day||mine[0]!==selection.rows[0]||
      selection.rows[0].momentShownAt||!/(?:练习|比赛|考试|答辩|面试|演出|演讲|考核|汇报|上台|登台|登场)/u.test(body(selection.rows[0])))return
   return render(selection.rows,budget,'daily',{signal:'interview',hint:'这是此人最近自己提过的经历。先回应当下感受，原因尚未确认，不要断言或主动公开细节。'})
  }
  if(!selection?.rows)return selection||unclear
  const found=render(selection.rows,budget,'fact',selection)
  return selection.schedule?{...found,schedule:found.used?.length?selection.schedule:{when:selection.schedule.when},proof:selection.proof}:found
 }
 if(!follow)return
 const [,prior,signal]=follow
 const options=mine.filter(e=>prior.test(body(e))&&statement(body(e)))
 if(options.length!==1||!usable(options[0]))return
 const e=options[0]
 if(e.archived||at-e.at<1200000||e.momentShownAt&&Date.now()-e.momentShownAt<7*day)return
 if(signal==='project'&&q.match(prior)?.[0]!==body(e).match(prior)?.[0])return
 if(mine.some(x=>x.at>e.at&&(avoidCallback(body(x))||recallControl(body(x))||/改口|算了|取消|说错|不是我|换个话题|作废/u.test(body(x))||follow[0].test(body(x)))))return
 if(idx.events.some(x=>x.kind!=='self'&&!same(x.speakerId,by)&&Math.abs(x.at-e.at)<180000&&norm(body(x))===norm(body(e))))return
 const sent=replies.filter(x=>x.replyTo===e.id)
 if(sent.length!==1||at-sent[0].at>7*day||pair(sent[0])!==e||avoidCallback(sent[0].text)||evidenceType(sent[0].text))return
 return render([e],budget,'daily',{signal,hint:'只在与当前分享有关时自然接话，不推测结果、地点和状态，不主动复述旧事。'})
 }
 const previous=normal?regular():undefined
 const screened=dialogue&&(!previous?.used?.length||!topic&&!detail&&!reworded&&!meaning||dialogue.seq>1||dialogue.labels.length)?evidenceByTopic():undefined
 const resolved=screened||previous
 if(inconsistentFact(qualified?.info,resolved,mine))return unclear
 if(!incident||resolved?.used?.length||resolved?.prompt||project||view.limits.all||idx.bounded)return resolved
 const picked=calendar(()=>findIncident(incident,mine,replies,usable,pair,at))
 if(!picked||picked.role==='reply'&&missingDelivery(picked,at))return resolved||unclear
 if(inconsistentFact(qualified?.info,{used:picked.events},mine))return unclear
 return render(picked.events,budget,picked.role,{
   hint:'按当事人当时的描述核对，只引用这里实际出现的内容。问题提到而原话没有的细节不可补全。'
 })
}
