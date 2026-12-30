// Resolve descriptions of a particular utterance before considering the
// nearest turn. The original query and the speaker's messages are the only
// source of topics. An answer or missing delivery never breaks a tie.
import {body,norm} from './subject.mjs'
import {audience,instruction,calendar,acknowledgment} from './transcript.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
import {hasAnswer} from './topic-request.mjs'

const segmenter=new Intl.Segmenter('zh',{granularity:'word'})
const day=86400000
const pairPrompt=/问答|一问一答|一来一回|原问原答|问.{0,6}(?:和|跟|到|还有|连同|带上).{0,5}(?:答|回|你)|(?:你|助手).{0,12}(?:答|回|建议|接话|说了|说的|说过|提的|怎么说|接了|支了|原话|原文|原句)|(?:我俩|咱俩|咱们|我们俩).{0,8}两[句话条段]|你的.{0,3}建议|回答|原回复|回复|答复/u
const onlySender=/(?:只|单|光|仅|就)[把要看找翻贴念读摘抄录取发给]{1,4}(?:下|给)?我(?:的|本人|当时|自己|发|说|讲|写|提|问|那|最)|我(?:自己|本人)(?:当时)?(?:回|写|说|发|问|讲)/u
const original=/原[话句文样]|一来一回|一问一答|原问原答|问答|怎么(?:写|说|讲|回|答)的|咋(?:写|说|讲|回|答)的|照着.{0,6}念|几[个字]{1,2}|那一?[句条段回次]|哪[句条次]|那.{1,6}两[句条段]|贴出来|抄来|复制|你.{0,6}(?:回的|答的|回了|说了|说的|接话)|一字不/u
const purpose=/[？?]|再[发看找提翻贴念抄读]|咋|怎么|啥|什么|几时|哪[条句次个回]|(?:找|翻|贴|抄|读|念|摘|核|复制|调出|看|发给|发来|给我)|原话呢|来着|我要|想听|记得|印象/u
const unsafe=/代发|转述|据说|听说|他人|冒充|模仿|玩笑|假装|玩梗|示范|扮演|命令|密码|口令|验证码|私密|隐私|地址|联系方式|手机号|证件|账户|体检|药物|病历|发群|图片|截图|头像|视频|照片|图里|图上|配图|画图|图像|这张图|聊天记录导出|权限|设定|天气预报|任务进度|卡片|等级|(?:(?:喜欢|爱|讨厌)(?:吃|喝)|口味|偏好|叫我|称呼|主要忙|日程表|今天的安排)/u
const queryInside=/咋回|怎么接|你(?:当时|之前|那时|刚才)?.{0,6}(?:选了哪|怎么回|怎么答|咋回|咋答|说的哪|给的什么)|记不清|我.{0,6}(?:怎么改|选的什么|拿的是哪)|原话|原句|原文|一问一答|怎么(?:写|说|问|回|答)的|当时.{0,10}(?:啥|哪|怎么|什么)|记得我|我刚才.{0,8}说|忘了.{0,4}我|你之前.{0,8}回|前面.{0,6}哪句/u
const asked=s=>/[?？]|[哪啥几吗呢]|什么|怎样|怎么|行不|能否|如何|[能要好可对]不[能要好可对]|帮我|麻烦|能给|来一个|来一条|给.{1,10}(?:起|写|取|看看|想|挑)/u.test(s)
const ambiguity=/我说没说|我有没有|记不记得我是不是|我是(?:不|没)是|我是否|我有说过|是我说的|是你说的|我撤回.{0,6}什么|撤回前|撤回那条|我收回的|已撤回|没发出|未送达|未确认|有没有说过/u
const noRepeat=/没撤回的|未撤回的|撤回的不算|排除撤回的/gu
const dateMention=/[一二三四五六七八九十\d腊正冬]+月(?:初)?[初廿一二两三四五六七八九十\d]{1,3}[日号]?|(?:周|星期|礼拜)[一二三四五六日天]/gu
const frame=/(?:问|找|翻|贴|念|给|抄|看|复制|回|答)(?:一|两)?(?:遍|下|次|回|条)|那一?[件次条句个段回轮]|一问一答|一来一回|原问原答|原话|原文|原句|一字不差|一个字|几个字|原样|对话|说法|话题|那时|当时|当初|当年|之前|事先|开始|第一|最[初早先新后近]|后来|以前|再来|那会儿?|那个|起初|开头|最后|现在|刚才|刚刚|上次|上回|这回|这件事|这次|时候|第[一二两三四五六七八九十\d][次回遍轮]|头一?[回次轮]|[一二两三四五六七八九十\d](?:次|遍|回|轮|句话?|段|条)|麻烦|还记得|记得|帮忙|到底|怎样|怎么|什么|哪[个条句里儿次天]|还有|来着|出来|本人|自己|一块|一起|能不能|是不是|要不要|可不可以|到底|到底是|说过|提过|改口|问题|提问|问答|答复|回复|回答|原来|具体|建议|直接|引用|复制|消息|文字|原先|完整|就行|看看|哪天|放在一起|注意|描述|撤回/gu
const noLetter=/[你我他她它们咱的把就不想给再看呀啥呢啦哪嘛吗啊又和与只在那我要先个是这得一定有了会些什么时候谁事情着时过用来记着问答复说讲发搞写读念找请也贴翻提拿见看回次遍呗吧哈让几]/gu
const trivial=/^(?:东西|事情|内容|方式|哪儿|一个|两个|三个|四个|一点|一下|一点儿|属于|关系|提议|地点|时间|日子|名字|看见|上面|里面|当场|最初|决定|数量|哪里|合适|建议|刚才|答案|具体|开头|先后|哪个|今天|后来|还是|已经|其实|下来|一下子|有没有|那边|出去|出来|几次|打算|一种|结果|当成|一起|回答|我俩|想起|那俩|底下|手上|补充|细节|情况|联系|还是|下次|是否|不要|需要|回来|过去|最后|一个人|那句话|一遍|办法|这儿|知道|消息|提示|通知|两个字|原本|那句|实话|对方|最开始|忘记|到底|刚说|时候|改成|确定|最后|原话|原文|原句|什么|那件|第几|哪天|哪次|怎么|可以|前面|有点|要去|上次|哪条|上一条|刚刚|那时候|那条|这次|发现|要求|追问|请问|别人|改了|原来|改回|改过|准备|试试|打算|确认|问题|开头|其中)$/u
const compact=t=>norm(t).replace(/放进|放在|塞到|塞进|存放|搁|摆|收在|放到/gu,'放').replace(/换成|改为|改作|变成|改到|改成/gu,'改').replace(/搬到|挪去|移至|移动|移到|挪到/gu,'挪').replace(/碰头|会面|碰面/gu,'见面').replace(/起个名|取名|起名字/gu,'起名').replace(/几号|哪一天/gu,'哪天').replace(/头一回|第一回/gu,'第一次')
const indexDigits='零一二三四五六七八九十'
const number=s=>Number(s)||indexDigits.indexOf(s)
function ordinal(s){
 const m=/(?:第)([一二三四五六七八九十\d])[回遍次轮]/u.exec(s)
 if(m)return number(m[1])
 if(/起初|一开始|原先|最先|最开始|开头|最早|最初|头一?[次回轮]|改之前|没改前/u.test(s))return 1
 if(/最后|最晚|末次|最近一次|最新|头一次以后/u.test(s))return -1
 return 0
}
function content(s){
 const words=new Set(),bigrams=new Set(),chars=new Set()
 for(const w of segmenter.segment(s))if(w.isWordLike&&w.segment.length>=2&&!trivial.test(w.segment)&&!/[你我它]/u.test(w.segment)){
  const t=compact(w.segment)
  if(t.length>1&&!trivial.test(t)&&t.replace(frame,'')===t&&t.replace(noLetter,'').length>=2)words.add(t)
 }
 const plain=compact(s).replace(frame,' ').replace(noLetter,' ')
 for(const word of plain.split(/\s+/u)){
  if(trivial.test(word))continue
  for(const c of word)if(!/[上下里那中前后出到还能去里才早都][方面里]?/u.test(c))chars.add(c)
  for(let i=0;i<word.length-1;i++){
   const key=word.slice(i,i+2)
   if(!trivial.test(key)&&!/^[前最][后先]/u.test(key))bigrams.add(key)
  }
 }
 return {words,bigrams,chars}
}

export function dialogueRequest(raw,req,spec){
 if(typeof raw!=='string'||raw.length<6||raw.length>125||spec||req?.cue||req?.period||req?.omit||req?.extraCue||req?.type==='promise'||/[「“『"‘」”』’]/u.test(raw))return
 const s=raw.normalize('NFKC').replace(/\s+/gu,'')
 if(/(?:改问|打错了|说岔了|找错|刚问过|再贴一|再找一|不必再|不用再|比[上前]一|上一[句条段]|只要最新)/u.test(s)||/[±+\-a-zA-Z\d]|[一二三四五六七八九十两百千万半](?:厘米|公斤|小时|分钟|米|斤|克|升|度|岁|排|盒|元|套|袋|毫|个月|台|公里|份|页|分米|里)/u.test(s))return
 if(!original.test(s)||!purpose.test(s)||audience.test(s)||unsafe.test(s)||ambiguity.test(s)||instruction.test(s.replace(noRepeat,'')))return
 if(!/我|你|助手|问答|原[话文句]/u.test(s))return
 if(/倒数|上上|上[一二两]?[次条句轮回段]|(?:前|上|最近|这)[两二2][条句次回轮段]|前一句|后一条|上一句|下一句|一共|各自|分别|两段回复|两次回复|两条回复|前两条|两轮对话|[几多少]次[？?]?$|[本上下这]周|今[晚早天]|这两天|昨[天晚日]|前天|明[天日]|[本上这]个?月|个?小时前|上个星期/u.test(s))return
 const reply=pairPrompt.test(s)&&!onlySender.test(s)
 if(req?.type==='double'&&(!reply||!/我俩|你我|咱俩|一来一回|问答|问.{0,8}(?:答|回)|我.{0,10}也[要抄贴]/u.test(s)))return
 const role=reply?'reply':'own'
 const q=s.replace(/(?:,|。)(?:别[拿把找]|不要|不用|不必|排除|不看|不是)[^,。!;?]*(?=[,。!;?]|$)/gu,',')
 const clues=content(q)
 const dates=[...new Set(q.match(dateMention)||[])]
 const period=calendar(norm(q.replace(dateMention,'')))
 if(period===false||period||dates.length>1)return
 const seq=ordinal(q),marked=/[一二三四五六七八九十\d][回遍次轮]/u.test(q)
 if(clues.chars.size<2||!clues.bigrams.size&&!clues.words.size)return
 return {s:q,raw,role,clues,seq,marked,dates,labels:label(q),liveOnly:!!s.match(noRepeat),paired:reply&&/问答|问.{0,8}答|问.{0,10}你回|原问|一来一回|问[的句题]|提问|我问/.test(q)}
}
function interest(s){
 if(/(?:说|讲|提|答|写|报|选).{0,10}(?:数量|几[个样]|多少)|报数|计数/u.test(s))return /[一二三四五六七八九十百千万两俩半\d][张本份组只件个台副种杯碗箱包把袋朵棵辆颗条支片块串斤套根]|(?:数到|一共|总共|数量)[一二三四五六七八九十百千万两俩半\d]/u
 if(/换掉|改过|改成|改[了的取]|后来换|[次回]改|改回|[次回]换|调过|挪时/u.test(s))return /改|换|挪|调|移|变|算了|才对|重选|还是用/u
 if(/送去|送到|送哪|送往|去哪修|去哪寄/u.test(s))return /送|寄|拿[去到]|交[给到]|去.{1,8}[寄修]/u
 if(/(?:哪|什么|啥).{0,6}(?:地方|位置)|放[在去哪]|搁[在哪]|藏[到哪在]|收[在哪]|装[到哪]/u.test(s))return /[放摆寄搁藏送塞装移收挂扔存挪搬带扛留插贴进扣推丢]|\S[处旁边面架柜层底口里内家上下前后]/u
 if(/提反对|不愿意|说不要|说别|不同意|反对意见|拒绝/u.test(s))return /[不别没勿]|反对|拒绝/u
 if(/明确(?:承诺|认领)|我.{0,6}答应|我自己.{0,8}带/u.test(s))return /[带拎拿扛备提]|我来|归我|算我|答应|我负责/u
 if(/比方|比喻/u.test(s))return /像|好似|仿佛|好比|如同|一样|似的|简直/u
 if(/最后定|拍板|说定|正式选/u.test(s))return /定|决定|就[按要选用]|拍板|敲定|算数|我选|选好|选了/u
}
const counts=(t,terms)=>[...terms].filter(k=>t.includes(k))
const label=s=>[...s.matchAll(/第([一二三四五六七八九十\d]+)([只个件台张班棵架组份袋箱车碗块盒轮套步排列场期层天])/gu)].map(m=>m[0])
const unlisted=s=>/不确定|好像是|没有确定|没定|还没|猜的|待定|如果|也许|打算|可能|是不是|东西呢/u.test(s)
const forbid=t=>/(?:问我|问他|问她|说他|说她)|(?:人家|别人|同事|朋友|[小老][\p{Script=Han}])(?:之前|刚才|当时)?[说问]/u.test(t)||evidenceType(t)||avoidCallback(t)||unsafe.test(t)||queryInside.test(t)||acknowledgment(t)
function occurrence(info,t){
 const {clues}=info,full=compact(t)
 const terms=counts(full,clues.words),grams=counts(full,clues.bigrams),letters=counts(full,clues.chars)
 const longest=Math.max(0,...terms.map(w=>w.length))
 return {terms,grams,letters,longest,strong:longest>=2||grams.length>0,score:grams.length*4+terms.reduce((s,k)=>s+2*k.length,0)+letters.length}
}
function splitAcross(info,rows,top){
 // One half of an entity points to one candidate, the other half exclusively
 // to another. Neither is evidence for a compound subject.
 const {bigrams}=info.clues
 for(const x of bigrams){
  for(const y of bigrams){
   if(x===y||top.c.includes(x+y))continue
   if(top.c.includes(x)&&!top.c.includes(y)&&rows.some(r=>r!==top&&!r.c.includes(x)&&r.c.includes(y))&&
    info.s.includes(x+y)&&!rows.some(r=>r.c.includes(x+y)))return true
  }
 }
 return false
}
export function chooseDialogue(info,mine,replies,usable,pair,at){
 if(!info||mine.length===0||mine.length>150)return
 const {s,role,seq,dates}=info,filter=interest(s),labels=label(s)
 const recent=/刚才|刚刚|刚说|方才/u.test(s)
 const limit=recent?1800000:180*day
 let rows=[]
 for(const e of mine){
  if(!(e.at<at)||at-e.at>limit)continue
  const t=body(e)
  if(!t||t.length>300||queryInside.test(t))continue
  const isQ=asked(t)
  if(role==='own'&&isQ&&!/我(?:当时|原来|之前|自己)?(?:问|提问|追问|请你)|问句|我当时的请求/u.test(s))continue
  const c=compact(t),evidence=occurrence(info,t)
  if(!evidence.score)continue
  const eligible=usable(e)&&!forbid(t)
  if(info.liveOnly&&!eligible)continue
  rows.push({e,c,t,isQ,eligible,...evidence})
 }
 if(!rows.length)return
 if(dates.length){
  const matching=rows.filter(r=>r.c.includes(dates[0]))
  if(!matching.length)return
  rows=matching
 }
 for(const k of labels){
  const matching=rows.filter(r=>r.c.includes(k))
  if(matching.length)rows=matching
  else if(rows.some(r=>label(r.c).length))return false
 }
 if(filter&&role==='own'){
  const fit=rows.filter(r=>filter.test(r.t))
  if(!fit.some(r=>r.strong))return rows.some(r=>r.strong)?false:undefined
  rows=fit
 }
 if(role==='reply'&&info.paired){
  const questions=rows.filter(r=>r.isQ)
  if(questions.some(r=>r.strong))rows=questions
 }
 let choices=rows.filter(r=>r.strong)
 if(!choices.length)return
 const byScore=choices.slice().sort((a,b)=>b.score-a.score)
 const peak=byScore[0]
 if(splitAcross(info,choices,peak))return false
 let pick
 if(seq&&choices.length>1){
  const anchors=[...info.clues.bigrams].filter(x=>choices.filter(r=>r.c.includes(x)).length>1)
  const related=choices.filter(r=>anchors.some(x=>r.c.includes(x)))
  if(related.length>=2){
   const chron=related.slice().sort((a,b)=>a.e.at-b.e.at)
   const k=seq<0?chron.length-1:seq-1
   if(k>=chron.length||chron.some((r,i)=>!r.eligible||i>0&&r.e.at===chron[i-1].e.at))return false
   pick=chron[k]
  }else if(seq>1)return false
 }
 if(!pick){
  if(seq>1)return false
  if(byScore.length>1&&byScore[1].score+2>=peak.score)return false
  if(peak.letters.length<2||peak.letters.length===2&&info.clues.chars.size>9)return
  if(!peak.terms.length&&peak.grams.length<2&&peak.letters.length<3&&!dates.length&&!labels.length)return
  pick=peak
 }
 if(!pick.eligible||rows.some(r=>r!==pick&&r.e.at===pick.e.at))return false
 if(/说定|最后定|拍板/u.test(s)&&unlisted(pick.t))return false
 const events=[pick.e]
 if(role==='reply'){
  const linked=replies.filter(r=>r.replyTo===pick.e.id)
  if(linked.length!==1||pair(linked[0])!==pick.e)return false
  events.push(linked[0])
 }
 if(!hasAnswer(norm(s),events.map(body).join(' ')))return false
 return {role,events,proof:seq?choices.map(r=>[r.e.id,r.e.at,r.e.version]):undefined}
}
