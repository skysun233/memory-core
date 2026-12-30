// Reconstruct unfinished work from the current authorised window. There
// is no stored "pending task", write-back or inference about what happened.
// The point is to distinguish an expected follow-up from coincidence.
import {associationSafe} from './aside.mjs'
import {personalContext,compact,neutralTurn} from './progress-safety.mjs'
const minute=60000
const indirect=/(?:听说|听到|转述|别人|人家|朋友|同事|室友|队友|群友|客户|家人|孩子|老师|同学|亲戚|小[伙伴哥姐弟妹]|[爸妈哥姐弟妹叔姨爷奶]|[他她]们?|对方|有人|叫我|让我|要我|通知我|替你|替我|来帮|转达|代替|告诉我|我问|我说|我听|我看到|新闻|广告|电影里|故事里|视频里|梦里|游戏里|看见有人|他们说)/u
const dropped=/别提|改口|不想聊|换话题|换个话题|别问|不说了|不算数|撤回|不记|记错|搞错|不是我|打住|取消|不要聊|不用管|想多了|放弃|作罢|先停|算了|不干了|没去|想象|如果|假如|要是|打个比方|万一|希望有人|看看再说|也许|不一定|考虑|可能|大概|估计|差不多要|难道|转发|举例|假装|玩笑|帮我|等通知/u
const later=/过几天|改天|另一天|下[周次回个月]|回头再|等有空|有空再|将来|明年|以后|明天再|明早再|明晚|后天|下星期|打算.{0,14}(?:明天|周末)|还没开始|没打算|还没决定/u
const topicChange=/(?:换|切换|改|先说|另说|聊)(?:一?个|个别的|点别的)?话题|那个先不|先不管|不说这个|说个别的|题外话|翻篇|说点别的|聊别的|不聊这个|说正事|对了[,。]/u
const unsafe=/[?？「」“”【】#@\n]|电话|证件|账号|联系方式|费用|薪水|账单|医院|看病|疫苗|隐私|密码|口令|地点|地址|私事|家里人|家里的事|不方便透露|我[家弟妹哥姐爸妈]的?(?:事|情况|资料)|住院|诊断|身体|证据|命令|记忆|历史|回答|回复|原话|聊天记录|之后再说|截图|下载|重启|账号|代码|漏洞|验证码|加好友/u
const action=/做|弄|试|修|找|装|拧|写|缝|盯|搬|拍|练|钉|画|调|挪|扛|洗|浇|烤|拆|接|剪|裁|敲|拼|磨|搓|打|拆|拿|垫|装|选|借|挂|扣|拿|取|包|买|查|抄|跑|排|抢|唱|录|煮|蒸|晾|扭|拆|刷|贴|封|刻|读|收|守|压|打印|投|订|等着|折腾|开工|抢修|返工|动手/u
const expect=/(?:等我|等下|回头|一会|过会|忙完|装好|修完|缝好|排完|写好|干完|试好|等到|看到|拿到|收工|做好|弄好|搞定|好[了后]|结束|做完|出来|完事|完工|弄完|完了|修好|试完|有结果|有消息|回来|稍后).{0,20}(?:回来|来说|再说一声|报个?[告信]|告诉|说一声|跟.{0,5}说|给.{0,4}说|发[来给]|给个消息|来反馈|来汇报|来交作业|来报到)|(?:一会|等会|待会).{0,16}(?:告诉|回来|捎个信|报个信|来汇报|给你看)/u
const finish=/(?:还|就|只|总算|眼下|现在|这会|目前|快|只剩下){0,4}(?:剩下?|差|缺)(?:最后|末尾|收尾|一[点小]|[两二三四五六七八九十\d][个页行段步块张件颗根片]|临门)|最后.{1,6}(?:了|没|还|就|做|弄|装|写|封|剩|等|搞|卡)|(?:在|到|该|要|就|正|快|能|准备)收尾|马上.{0,5}(?:好了|弄好|结束|做完|出炉|轮到我|到我|拿到|进去)|快.{1,6}完了/u
const problem=/折腾|卡(?:在|住|了|着|得)|还是.{0,8}(?:不|没)|老是|一直.{0,8}(?:不|没)|怎么都|好几回|好几遍|好多次|半天|反复|重试|又.{0,9}不|又.{0,6}(?:坏|断|丢|失败|歪)|不(?:上|好|动|到|进|出来|下|开|行|稳|成|来|住)|摸不到|没找[到着]|转不动|进不去|搞不定|弄不好|失败|找不着|有点难|不好办|真难|发愁|头疼|犯愁|够不到|差一点|还没.{0,10}(?:好|完|到|出来)|试.{0,8}次|没法|没带|忘带|停了|漏气|老.{0,5}(?:偏|歪|掉|翻|断|倒|卡|散)|总.{0,7}(?:错|歪|偏|打结|不稳)/u
const process=/刚刚|刚才|我刚|刚[动开拿找拆试装去把学走换借扔打买到]|第一次|头一回|头一次|正在|在这儿|在.{0,10}(?:等|排队|守|蹲)|手上|这会儿|眼下|我在|我得|我正|我把|我来|我拿|我试|我想|我准备|我自己|我买|刚到|刚学|刚上|练了|试试|再试|再守|试着|一边|一会儿?|等着|还在|忙着|快要|开始|中途|做到|进到|来回|半路|到一半|等下|待会|过会儿|才刚|准备|得把|我.{0,8}(?:装进|压着|拆了|贴了|备好|正打算)/u
const done=/(?:已经|都|总算|终于|刚刚?|全|可算|这下|之前)?(?:做好|做完|弄完|弄好|搞定|办妥|解决|完成|修好|写完|结束|收工|找到了|拿到了|办好了|装好|做成|完工|收尾了|搞完)(?:了|啦|了啊|咯|了呀)?(?:[,。!~]|$)/u
const briefLead=/^(?:啊|哎|唉|呼|好[了啦]|噢|我|可算|算是|这下|总算|终于|现在|刚刚?|这回|还是|又|还真|实在|真的?|果然|那边|这次|结果|搞了半天|累死|可|都|真是|彻底|差点|[,。!~…]){0,6}/u
const brief=new RegExp(briefLead.source+/(?:搞定|弄好|好了|搞好|成功|收工|做好|做完|弄完|弄成|完成|完工|办妥|行了|成了|解决|结束|顺利|给力|有结果|出来了|果然|还真是|没搞定|没成功|没[弄做好]好|没好|不行|不成|没成|失败|不太行|没用|白忙|白折腾|没辙|搞不定|做不到|舒服|舒坦|轻松|能睡|能休息|可以休息|能歇|可以歇|松(?:了|一|了口)?口?气|累坏|解脱|能睡觉|睡觉去|能睡个好觉)(?:一会儿?|一下|了|啦|咯|呀|啊|哈|嘛|呢|喽|哦|哎|吧|~|!|。|…|[,]|可算|终于|哈哈){0,8}$/u.source,'u')
const evidence=/了|着|到手|终于|总算|居然|竟然|还真|这下|这回|这次|一.{1,8}就|还是不|没想到|还好|感觉|一看|一试|我才|全都|才发现|差点|果然|好家伙/u
const meaningful=/一.{1,8}就|刚|我|这[个次下回]|还是|终于|果然|可算|总算|后来|结果|居然|竟然|现在|没想到|立刻|也能|原来|怎么也|才|上去|下来|回来|里面|它/u
// A promise to check back may address the listener. Only remove the
// addressee in a reporting formula for the speaker-shift test. All actual
// policy and source checks use the original, unmodified utterance.
const reportToListener=s=>s.replace(/(?:跟|向|和|给)(?:你|您)们?(?=说一声|说[说下]|报告|报个?信|汇报|报喜|反馈|报结果|说(?:[。，！!,]|$))/gu,'').replace(/告诉(?:你|您)们?(?=[。，！!,]|结果|情况|$)/gu,'报个信')
const clean=value=>typeof value==='string'&&value.length>0&&value.length<=96&&
  !unsafe.test(value)&&!personalContext.test(value)&&(associationSafe(value)||expect.test(value)&&associationSafe(reportToListener(value)))&&!dropped.test(value)&&!topicChange.test(value)
// A bare result supplies no object. Normalise the aspect particle only in
// this grammar, so an acknowledgement remains neutral in other contexts.
const resultOnly=new RegExp(briefLead.source+/(?:搞定|(?:搞|弄|做|整|办|处理)(?:好|完|妥)|干完|忙完|[好成行][了啦喽咯]|成功|收工|弄成|完成|完工|解决|结束|大功告成)[了啦喽咯呀啊哈嘛呢哦哎吧~!。…,]*$/u.source,'u')
export function ellipticResult(text){
 if(typeof text!=='string'||text.length>72)return false
 return resultOnly.test(compact(text))
}
export function updateShape(text){
 if(!clean(text))return
 const q=compact(text)
 if(indirect.test(q)||later.test(q)||/明天|后天|过几天|下一|到时候|故事|总觉得|还没想|要不|打算|建议|转告|设想|说完|讲完|写完那句|比赛结果|推测|感觉会/u.test(q))return
 if(brief.test(q)||ellipticResult(q))return 'short'
 if(q.length>=6&&q.length<=70&&meaningful.test(q)&&evidence.test(q)&&!/(?:哪|怎么|啥|想要|帮|吗|请|能不能|什么|好[不没]好)/u.test(q))return 'change'
}
export function backgroundRow(text){
 if(!clean(text))return false
 const s=compact(text)
 if(s.length<6||indirect.test(s)||/讲过|听故事|笑话|新闻|打个比方|玩梗|来着|[?？]|不许|禁止|别人|有人|命令|需要你/u.test(s))return false
 return true
}
function state(text){
 if(!backgroundRow(text))return
 const s=compact(text)
 if(later.test(s)||/明天|明早|今晚再|还没打算|还没计划|下个月|下个星期|周末才能/u.test(s))return
 const report=expect.test(s)&&!/(?:不|没|谁|别|也许|不必|不用|懒得|不想|不会|不一定|也不|不再|不打算|忘了|没能)(?:再|要|去|能|想)?(?:回来|告诉|汇报|报信|报个信|回头|说)/u.test(s),near=finish.test(s)
 if(!report&&done.test(s)&&!problem.test(s))return {closed:true}
 const hard=problem.test(s),now=process.test(s)&&action.test(s)
 if(!report&&!near&&!hard&&!now)return
 return {report,near,hard,now,weight:report?6:near?5:hard&&now?4:hard?3:2}
}
const stop=/^[我你他她它咱们在来去之前的了呢吧嘛啊哈呀那这上中下对跟给回等时是有都把又着现本就一不没之为原怎还个到多吗要吧做]$/u
const common=new Set(['自己','刚才','这样','昨天','之前','现在','今天','这次','结果','然后','那个','这个','大家','这里','那边','回来','开始','那个','没有','刚刚','什么','一起','时间','出来','同时','已经','一下','两个','一个','不能','不是','第一次','了一','起来','一下子','怎么','一个人','两个','好像','总是','真的','后面','看了','再来','别的','一天','一直','几个','感觉','小时','昨天','还是','终于','先把','后来'])
const grams=s=>new Set([...compact(s).matchAll(/(?=([\p{L}\p{N}]{2}))/gu)].map(m=>m[1]).filter(w=>!common.has(w)&&![...w].some(c=>stop.test(c))))
const overlap=(s,q)=>[...grams(s)].filter(w=>grams(q).has(w))
const focus=s=>new Set([...compact(s)].filter(w=>/[\p{L}\p{N}]/u.test(w)&&!stop.test(w)&&!/[第动刚同把再最也有好后前出来今每也能被是我去真多都了一天早等住进完地看手才点回样合过里只头面关会试谁从做接它大小能还还然在给过成]/u.test(w)))
const shared=(s,q)=>[...focus(s)].filter(w=>focus(q).has(w))
function compatible(source,query){
 const s=compact(source),q=compact(query)
 if(/放不下|装不下|盛不下/u.test(s)&&/装空|没有装/u.test(q))return false
 if(/没买|没拿|没去|放弃|取消|忘带/u.test(q)&&/买好|拿好|出发|回来/u.test(s))return false
 return !/听说|原来是别|不是我|没人|编号|发票|主人|家人|获得许可|同意了|老板|公司|亲友|没做过/u.test(q)
}
// A first-person promise can contain an addressee, but the reporting
// formula must end the sentence. Never remove an open speech complement.
const notice=/(?<=[了就我后再])回来(?:(?:跟|向|和|给)(?:你|您|大家|大伙儿?)们?)?(?:报(?:个?[信喜]|告)|汇报|反馈|说(?:一声|一下)?|告诉(?:你|您|大家|大伙儿?)们?)[呀啊哈啦哦呢~!。…]*$/u
const ongoing=/(?:^|[,;。])(?:[^,;。]{0,8}我(?:这会儿?|这儿|现在|还|一直|也)?(?:正在|正(?!好|确|常|式)|在|忙着)|正在|还在|忙着)(?!想|考虑|等着?以后|准备|计划|看见|听说)/u
export function ellipticRow(text){
 if(backgroundRow(text))return true
 if(typeof text!=='string'||text.length>96||indirect.test(text)||unsafe.test(text)||personalContext.test(text))return false
 const s=compact(text)
 if(s.length<6)return clean(text)&&!/[?？]/u.test(s)
 if(!ongoing.test(s))return false
 // Projection is only for the speaker-shift check. Proof uses the full row.
 return notice.test(s)&&clean(s.replace(notice,'回来汇报'))
}
const deferred=/明[天早晚日年]|下(?:个|星期|周|月)|打算|将要|计划|准备(?!好|完|了)|想等|得等|(?:周[末一二三四五六日天]|星期.|到时候|有空|晚些|晚上|今晚|以后|过会儿?|等[^,;。]{1,12}).{0,12}(?:再|才|开始|动手|有空)|(?:还没|尚未|并未)(?:有)?(?:动手|开工|开始|着手)|(?:再|才)(?:能)?(?:开始|动手)|(?:之后|以后|后)再(?:去|来|做|弄|动手)/u
const remaining=/(?:还|就|只|仅)(?:剩下?|差|缺)(?!不多|点没)|最后(?:的)?[一二两三四五六七八九十几\d]+|再.{1,12}就(?:能|可以)|目标.{0,8}[一二两三四五六七八九十\d]/u
// Repetition + a bounded attempt + persistence in a separate clause.
// This supports a follow-up, without asserting failure or eventual success.
const retry=/(?:刚|我又|重新|再试|又试)[^,;。]{1,20}(?:了|过)(?:一|两|几|半|\d)(?:回|遍|轮|次|下|圈|趟|组|阵|步|分钟|小时)[^,;。]{0,4}[,;。][^,;。]{0,12}(?:仍然?|还是|依然|照样|又)/u
const settled=/(?:好|妥|齐|完|完毕|完成|结束|搞定|解决|收工|收尾)(?:了|啦|喽|咯)[呀啊哈哦呢]*(?:[,;。!~]|$)/u
const parallel=/[,;。](?:我)?(?:另外|同时|还在|也在|又在|还得|还要|顺便|并且|正在|我在)|一边.+一边|(?:同时|另外|并且)(?:我)?(?:还|又|也)?在/u
const startsAction=new RegExp('^(?:'+action.source+')','u')
function openActivity(row){
 const s=compact(row.text)
 if(later.test(s)||deferred.test(s))return {boundary:true}
 if(/昨天|以前|上次|曾经|小时候|本来|平时|习惯/u.test(s))return
 const phase=ongoing.exec(s)
 const active=!!phase
 const working=active&&startsAction.test(s.slice(phase.index+phase[0].length))
 const report=(state(row.text)?.report||active&&notice.test(s))&&!/(?:不|没|别|忘).{0,6}回来/u.test(s)
 const near=(active||/我还.{1,12}呢/u.test(s))&&(finish.test(s)||remaining.test(s)||/就(?:能|可以)?(?:收工|完工|结束)/u.test(s))
 const repeated=retry.test(s)&&!/(?:喜欢|偏爱|更爱|好看|好听|好吃|觉得|感觉)/u.test(s)
 const hard=problem.test(s)
 if(!report&&!hard&&(!near||/最后[^,;。]{1,14}(?:已经|也|都)(?:[^,;。]{0,5})(?:完|好|齐)了[!。~]*$/u.test(s))&&
    (done.test(s)||settled.test(s)))return {closed:true}
 if(!report&&!near&&!hard&&!active&&!repeated)return
 return {report,near,hard,active,working,repeated,now:process.test(s)&&action.test(s)}
}
// A completion can retire only one earlier activity with a shared object.
// Discard grammatical overlap and the reporting/remaining-work suffix.
function relatedActivity(a,b){
 const subject=t=>compact(t).split(/[,;。]/u)[0].replace(/^(?:我|正在|还在|在|正|给|把|刚|又|这会儿?)+/u,'')
 return overlap(subject(a),subject(b)).some(w=>!/最后|剩下|已经|终于|总算|还差|完成|弄好|准备|继续|其他/u.test(w))
}
// A second attempt may name the subject after the description of the
// action. Shared aspect or retry wording alone is not an object.
function sameDifficulty(a,b){
 const subject=s=>compact(s).replace(/刚刚?|又试|还是|一直|重新|再试|一[回次遍]|仍然|依然|照样|半天|怎么都/gu,',')
 return overlap(subject(a),subject(b)).length>0
}
function chooseResult(view){
 const open=[],closures=[]
 for(const row of view.rows){
  const age=(view.at-row.at)/minute
  if(row.segment||age<=0||!ellipticRow(row.text))return
  if(age>180)break
  const status=openActivity(row)
  if(!status)continue
  if(status.boundary)break
  if(status.closed){closures.push(row);continue}
  if(parallel.test(compact(row.text)))return
  open.push({row,age,...status})
 }
 // Never choose the most recent or highest scoring of two live goals.
 for(const close of closures){
  if(!open.some(x=>x.row.at<close.at))continue
  const matches=open.filter(x=>x.row.at<close.at&&relatedActivity(close.text,x.row.text))
  if(matches.length!==1)return
  open.splice(open.indexOf(matches[0]),1)
 }
 const p=open[0]
 if(!p)return
 const {row,age,report,near,hard,now,active,working,repeated}=p
 const head=row.slot===0&&!row.digression&&row.gaps<=1&&!row.interrupted
 const previous=open.slice(1)
 const retrying=(hard||repeated)&&!active&&previous.length>0&&previous.every(x=>x.hard&&sameDifficulty(row.text,x.row.text))
 const recap=hard&&retrying
 if(previous.length&&!retrying)return
 if(row.slot>3||row.digression&&row.gaps>=3||age>(report?180:near?65:hard?30:15))return
 if(!head&&!report&&!(near&&(row.slot===0||closures.length))&&!recap)return
 if(!report&&!near&&!recap&&(neutralTurn(view.text)||!head||!((hard&&now||repeated)&&age<=10||working)))return
 return {...p,head,recap,type:'short'}
}
function choose(view){
 const type=updateShape(view?.text)
 if(!type||view.competing||!Array.isArray(view.rows)||!view.rows.length||view.rows.length>16)return
 if(type==='short'&&ellipticResult(view.text))return chooseResult(view)
 const q=compact(view.text),options=[],closed=[]
 for(const row of view.rows){
  const s=state(row.text),age=(view.at-row.at)/minute
  if(!s||row.segment||age<=0||age>240)continue
  if(s.closed){closed.push(row.text);continue}
  if(!compatible(row.text,q)||closed.some(t=>overlap(t,row.text).length||shared(t,row.text).length>=3))continue
  const head=row.slot===0&&!row.digression&&row.gaps<=1&&!row.interrupted
  const ageLimit=s.report?180:s.near?65:s.hard?30:15
  const words=overlap(row.text,q),chars=shared(row.text,q)
  const cue=words.length>=2?4:words.length?3:chars.length>=2?2:chars.length?1:0
  const recap=view.rows.some(r=>r!==row&&!r.segment&&r.at<row.at&&row.at-r.at<=45*minute&&
    state(r.text)?.hard&&(overlap(r.text,row.text).length>0||shared(r.text,row.text).length>=3))
  if(type==='short'){
   if(age>ageLimit||row.slot>3||row.digression&&row.gaps>=3)continue
   if(row.interrupted&&!s.report&&!s.near&&!recap)continue
   if(!head&&(!s.report&&!s.near&&!recap||row.slot>0&&!closed.length&&!recap))continue
   if(!(s.report||s.near||recap||s.hard&&s.now&&head&&age<=10))continue
  }else{
   if(row.text===view.text||q.includes(compact(row.text))||!q.length||age>Math.max(60,ageLimit)&&cue<3)continue
   if((!head||age>30)&&cue<3)continue
   if(!cue&&!(s.report&&head&&age<20&&q.length<=15&&/^(?:(?:哎呀|我|这[回下次]|居然|总算|终于|已经|现在|又|还|啊|哈哈|真的|好像|又是)){0,4}(?:做|修|拿|收|安|拼|交|弄|搞|试|找|等|赶|装|办|拍|写|画|考|过|好|成|全|解|有|来|通|完|结|卡|发|顺|出来|到手|没|不).{0,6}[了啦咯呀啊呢哦哎哈]$/u.test(q)))continue
   if(cue<2&&!(head&&age<=12&&s.weight>=4))continue
  }
  options.push({row,...s,cue,head,age,recap,type,score:s.weight+cue*2+(recap?1:0)})
 }
 options.sort((a,b)=>b.score-a.score)
 const p=options[0]
 if(!p)return
 if(options.slice(1).some(c=>c.score>=p.score-2&&overlap(c.row.text,p.row.text).length===0))return
 for(const r of view.rows){
  if(r===p.row||r.segment||view.at-r.at>120*minute)continue
  const alt=state(r.text)
  if(!alt||alt.closed||closed.some(t=>overlap(r.text,t).length>0))continue
  if(overlap(r.text,p.row.text).length||shared(r.text,p.row.text).length>=3)continue
  if(type==='short'&&alt.weight>=3||r.at>=p.row.at&&alt.weight>=p.weight-1||
     type==='change'&&overlap(r.text,q).length)return
 }
 return p
}
export function expectation(view,budget){
 if(!view||!Number.isSafeInteger(view.at)||!Number.isSafeInteger(budget)||budget<45)return
 const p=choose(view)
 if(!p)return
 const stage=p.report?'本人先前提过稍后再聊进展':p.near?'本人之前说事情快到收尾了':p.recap?'本人此前不止一次提到遇到困难':p.hard?'本人刚提到一件不顺利的事':'本人在尝试一件事'
 const direct=p.type==='change'&&p.cue>=3&&p.head&&p.age<40
 const detailed=direct&&p.row.text.length<80?'此前本人原话「'+p.row.text+'」。':''
 const tail='不确定说的是不是同一件事。只用于理解语气，顺着当下的话接，不点名旧事，不必追问，也别补写过程、原因或结果。'
 const prompt='【可能的前情】'+stage+'。'+(stage.length+detailed.length+tail.length+8<=budget?detailed:'')+tail
 if(prompt.length>budget)return
 return {prompt,slot:p.row.slot,type:p.type,brief:!prompt.includes('「'),stage}
}
