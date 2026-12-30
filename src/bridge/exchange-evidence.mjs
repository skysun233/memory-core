// Topic-based questions about a previous conversation, including two
// deliveries in chronological order. Lexical overlap retrieves candidates.
// A valid speaker, receipt and unambiguous subject are still mandatory.
import {ordinaryEvidence,threadLinks,evidenceWords} from './event-frame.mjs'
import {calendar,samePeriod} from './transcript.mjs'
import {deliveryFocus,focusedReply} from './delivery-focus.mjs'
const clean=v=>v.normalize('NFKC').toLowerCase().replace(/[\s\p{Cf}]/gu,'')
const block=/举例|造句|假装|假如|如果|假设|角色扮演|翻译|润色|模仿|让他|让她|你们|别人|好感|工单|谁[说提写发]|亲密|关系值|同事|朋友|其他人|群友|转述|转发|答应|承诺|建议我现在|你觉得|你喜欢|今天|明天|下周|周[一二三四五六日天]|哪天|上周|自己决定|你会|怎么做|别翻|别提|不要查|不用查|别找|接手|负责|交给谁|认领|代发|记忆设置|规则|发给我|送到|收到了吗|撤回|改口|改名|变更|纠正|更正|哪个项目|第一[次轮回]|第[二三四五六七八九十\d][次轮回句条]|[前上后]一[次条轮句]|前[面一]?[两三]条|上上|倒数|前一轮|后[面一]?[两三]条|前半句|后半句|最近那|刚才|最近[两三四\d]|上个[月周]|前[一二三四五六七八九十\d]天|[0-9]{1,3}[.:\-][0-9]|型号|尺寸|重量|总价|一字不|一模一样|对照|原话|原文|原句|再发|再贴|自己写|全文|整[句话段条]|[一两二三四五六七八九十\d]号|几毫米|上一条|我那条|那句话|你刚|我刚|哪次|哪轮|补一句|帮我写|愿意吗|帮我想|算一下|怎么算|[你我]要不要|解释一下|是不是[你我]|找我.{1,12}那句/u
const reported=/我[给向对和跟]你|我问.{0,12}你|我说|你还记得|记得我|想想我|我建议|我推荐|你听说|听我|我是怎么|你记不记得我|我让你/u
const answer=/你(?:之前|上次|原先|后来|当时|那时|那次|那回|那天|先前|早先|前后|前几天|在群里|还|曾经|先|最初|又|给我|帮我|对我|替我|为我|跟我|总共|一共|分[两二]回){0,4}(?:给|推荐|提出|提了|想过|想的|支的|选的|定的|给的|出的|说[的过了]|答的|回[答复的]|建议|教[我过的]|提过|让[我人]|帮|配的|写[的过了]|取[了的]|起[的过了]|留[的了过]|挑[的过了]|用了|提的|写给|设计|拿什么|怎么[答回说])/u
const feature=/(?:当时|之前|以前|那[回次时天]|原来|上次|先后|前后|最后|昨天|来着|的时候|那会儿?|提[的了过]|选的|定的|回[答复]|说的|出的|建议|推荐|给的|给我|说过|写的|[教让]我|拟的|想的|起的|叫我|第一|留下|想过|记得|一共|哪些|排[的了]|出的主意|咱[们俩]?聊)/u
const own=/(?:我|咱俩|咱们).{0,24}(?:说|提|叫|选|起|打算|画|挑|留|给|定|取|最后|拿|决定|报|发|用|投|跟你|宣布|排|写|起名|贴|做|收|用了|名字|想的|准备)|[。?,]我[当后最之前回用了跟]|我[昨那这]天/u
const slot=/名字|叫什么|名[字号称]|什么声|种声|什么图案|几下|什么画|什么料|什么质|什么东西|拿什么|用什么|什么动物|哪种动物|什么方法|哪件|什么颜色|什么色|哪[个一]种|挑了什么|选了什么|画个什么|材料|材质|哪两|什么办法|办法|做了什么|顺序|两件事|怎么做的|说过哪|什么名|响几|什么容器|哪个|哪种|是什么|回想一下|给的建议|什么主意|[念读].{0,5}名|名字|怎么写的|怎么念|原句|想听|再说说|拿什么/u
const ask=/[?]|什么|啥|哪|几[个声下条件份次]|多久|怎么|来着|原样贴|回想|想听|再说说|告诉我|列出来/u
const quote=/[「“『"‘]([^」”』"’]{2,32})[」”』"’]/gu
const onlyCue=/是我[说讲写发]|自己写|我那次|我写了|自己说|我提到|我提它|有个|里的一截|带.{1,24}的话|那一整|回复我的|我怎么(?:问|说|写)的|原文|当时的措辞|说到.{1,12}那会|那一轮|那段|上次我|你[当时]{0,2}怎么回我的|我说了|有一回|含.{0,10}字/u
const fixedDay=s=>/(?:昨天|昨晚|前天|大前天|昨日|上周|周末)/u.test(s)&&!/昨天[写提唱]|报[了过]两次/u.test(s)
const order=/(?:前后|先后|两(?:种|次|个|件|回|段)|从早到晚).{0,36}(?:名字|顺序|先后|早到晚|列|捋|念|两个)|按.{0,14}顺序|分两回/u
const narrative=/我(?:说|提|写|报)|给我|你给|推荐|跟我|当时|最后|出来|我[昨那这]天|我跟你|想听|想看|还记得|来着|后来|起的|选的|我画|的时候|挑的|叫什么|咱俩|那回|我给|留下|起名/u
export function exchangeRequest(raw){
 if(typeof raw!=='string'||raw.length<12||raw.length>150||!ordinaryEvidence(raw))return
 const q=clean(raw)
 if(/[0-9]|[一二三四五六七八九十两][箱张枚页个人台架]?(?:箱|人|号|次问|行|排|毫升|米|斤|台|架|份|克|件)|只问|只看|只要|只提|只说|只引|不许|不要说|不要提|别说/u.test(q))return
 if(!ask.test(q)||block.test(q)||/^[#/@!]|[?][^?]{9,}[?]/u.test(q)&&!/顺序|前后|几个|两回/u.test(q))return
 const words=[...q.matchAll(quote)].map(m=>m[1])
 const outer=q.replace(quote,'·')
 const focus=!words.length&&!fixedDay(q)&&!order.test(q)&&!reported.test(q)&&deliveryFocus(q)
 if(focus)return {q,outer,words,multi:false,isReply:true,focus}
 if(words.length>1||words.length&&(onlyCue.test(outer)||evidenceWords(outer).length<1||!/(?:那次|聊|同样|的时候|给|之前|我那天|我当时|你给|压[一两]|讲起)/u.test(outer)))return
 const directQuestion=/(?:时候|时|当时|那会儿|那次|那回|[，,。])你(?:当时|后来|之前|那次|到底|还|是){0,3}(?:建议|提议|推荐|回[的答复]|说了|说的|给我|教我|让我|出了).{0,16}(?:什么|啥|怎样|怎么|哪|几)/u.test(outer)
 const isReply=answer.test(outer)&&(!reported.test(outer)||directQuestion||/你(?:当时|之前|前后|给|推荐|提|说的|让我|教我|出的)/u.test(outer))
 if(!feature.test(outer)&&!order.test(outer)&&!words.length)return
 if(!isReply&&fixedDay(q))return
 if(!isReply&&(!own.test(outer)||!slot.test(outer)||!narrative.test(outer)))return
 if(!isReply&&!words.length&&!order.test(q)&&!/(?:我说|我昨天写|回想|起的|起名|来着|最后.{0,9}(?:选|投|拿|留|画)|挑的|选了|起了|起个|说过哪|说要|那回|想听|名字.{0,5}随|留下的|给我留下)/u.test(q))return
 if(!isReply&&/(?:[?].{1,12}[?]|喜欢|偏好|绰号|叫我|喊我|临时|几个|多少|几点|原来|最早|收纳|帮我找|数[量字]|手机|几号)/u.test(q))return
 const multi=order.test(q)
 const fixed=/昨天|昨日|前天|昨晚/u.test(q)?calendar(q.replace(/(?:编号|代号|称号|型号|句号|括号|问号|叹号|感叹号)/gu,'')):null
 if(fixed===false||!evidenceWords(outer).length)return
 return {q,outer,words,multi,isReply,fixed}
}
const priorQuestion=/就是问|说过吗|怎么答|怎么问|你记得|之前.{0,7}你|我前面|回我的|还记得|说在哪|说的啥|我说过|是什么来着|我问的是|再说一遍|什么来着|刚才说过|刚才你/u
const noSpeech=/假如|假设|可能|大概|万一|他说|她说|别人说|朋友的|小伙伴的|不是我|没有说|我没说|代问|代转|你说过|你记得|我忘了|还记得吗|如果是|他们说|我刚才问|没决定|猜猜|还记得|上回我说|还没想|问了你|不是我想的/u
const marker=/想.{0,6}[个一]|这[个次章节页项回边].{0,8}(?:要|想|就|用|再|让|个|呢)|试.{0,8}一|试出来|换成|改成|改了|取消|另一件|就叫|最终|最后|后来|画一|起.{0,12}名|叫它|投|拿.{1,7}接|用.{1,7}接|找.{1,7}到|照旧|回来|也|接下|然后|那个|那件|第[一二三]关/u
const clear=/不是|取消|不再|改成|改为|撤回|更正|换成|改口|说错|算了|不要了|定下|最终|另一个|另一件|改了|作废|写错/u
const fitLabel=/叫什么|名字|称呼|起了|起的|叫啥|取名|起名/u
const nameShape=/名字|称呼|叫|取名|[《「“]|投.{0,12}票|定为/u
function scoreExchange(req,r,i){
 if(!r||!r.text||!ordinaryEvidence(r.text))return
 const t=clean(r.text),a=req.isReply&&r.answer?clean(r.answer):''
 if(noSpeech.test(t)||!req.multi&&priorQuestion.test(t)||!req.isReply&&/[?]|怎么办|要不要|好不好|行不行|哪款好|能不能|怎么才/u.test(t))return
 const link=threadLinks(req.outer,t),answer=a?threadLinks(req.outer,a):null
 const hits=[...new Set([...link.common,...answer?.common||[]])]
 const quoted=!!req.words.length&&req.words.every(w=>t.includes(w))
 const label=fitLabel.test(req.outer)&&nameShape.test(req.isReply?a:t)
 let summary=link.score+(answer?.score||0)+(quoted?4:0)+(label?2:0)
 if(marker.test(t))summary+=1
 if(clear.test(t)&&/定|最后|最新|最终|现用/u.test(req.q))summary+=2
 if(!req.isReply&&/名字|全名|叫什么|称呼/u.test(req.outer)&&!label&&
    !/(?:顺序|先后|念下|报|拿着|留下)/u.test(req.outer))summary-=6
 return {i,t,a,at:r.at,hits,link,answer,quoted,label,score:summary}
}
// A noun-rich introduction may precede the utterance that actually
// answers the question. Look for evidence of the requested predicate and
// its dependent events before committing to that first topical mention.
const referential=/[该这那]一?(?:次|个|件|章|条|份|段|样|边|边儿|本|首|节|处|批|回|点|串|句)|它|现在|再来|又|试了|试试|出来了|最后|我刚|接下来|回来|跟着|后来|尝试|于是|然后|取消|换成|重新|终于|还是|改[为成了]|就叫|刚试|另一[个件项]|其他照|前面|照旧|剩下|挪[到走]|写好|想好/u
const shifted=/换(一|个|个新)?话题|说(个|点)别的|不说这个|另一个问题|无关|另外一件事|我问别的/u
const irrealis=/暂时不|没做|没有|没空|还没|待会儿|下次|明天|打算|不想|再考虑|以后再|也许|或许|原本|如果/u
const distinctive=/第[一二三四五六七八九十][关章句段页首部册件类季集]|首句|开头|结尾|结束语|前言|封面|封底|正文|内页|落款|顺序|日期|题目|标题|小标题|笔名|名字|数量|材料|内容|涂料|颜色|尺寸|用来|位置|样式|办法|编号|哪种|什么东西|特征|后面|前面|起点|终点/gu
const weak=new Set('写 取 想 出 去 下 给 听 关 到 来 要 选 说 看 点 在 好 有 是 让 做 的 数 用 号 第 一 再 么 谁 从 当 时 那 这 会 也 很 麻 问 刚 昨 早 上 会 方 个 几 件 种 哪 吗 了 太 晚 手 开 样 大 选 每 好 能 改 活 过 再 前 新 都 什 又 着 名 字 一 样'.split(' '))
const active=/[画写贴留选放挂换用加排挑改配装选吹敲贴裱染戴删印刻寄取读摘签投挪拧分编调接拟穿选补搬做取写捏捡装定掰试拿擦添炖拍投寄拟念盖晾浇吃封夹贴涂擦]/gu
function cues(q){return new Set([...q.matchAll(active)].map(m=>m[0]))}
function alignment(q,entry){
 const payload=entry.a||entry.t,body=entry.t+entry.a,features=q.match(distinctive)||[]
 const verbs=cues(q),coincide=[...verbs].filter(ch=>payload.includes(ch)||
  entry.a&&/[拟写画起编取]/u.test(ch)&&entry.t.includes(ch)&&/(?:帮我|请你|试[一着试]|替我|给.{0,10}[拟写画起编取]|想请)/u.test(entry.t))
 const literal=features.filter(x=>body.includes(x))
 const queryLetters=new Set([...q].filter(c=>/[\p{L}\p{N}]/u.test(c)&&!weak.has(c)))
 const shared=[...queryLetters].filter(ch=>body.includes(ch))
 const pred=coincide.filter(x=>!/选|定|拿|取|分|放|用|做|加|试|留/u.test(x))
 return {size:shared.length,pred:pred.length,literal:literal.length,
  score:literal.length*4+coincide.length*2+pred.length*2+Math.min(shared.length,5)}
}
function supporting(req,pool,list,lead){
 if(req.words.length||req.multi||!list.length)return
 const q=req.outer
 const anchors=pool.filter(e=>e.hits.length&&e.score>=5)
 if(!anchors.length)return
 const connected=[]
 for(const row of pool){
  if(req.isReply&&!row.a||!req.isReply&&irrealis.test(row.t)&&!row.hits.length)continue
  const marks=alignment(q,row)
  const bridge=anchors.some(x=>x.i<row.i&&row.i-x.i<=2&&row.at-x.at<=(row.hits.length&&row.hits.some(y=>x.hits.includes(y))?240:120)*60000&&
   !pool.some(y=>y.i>x.i&&y.i<=row.i&&shifted.test(y.t)))
  if(!row.hits.length&&(!bridge||!referential.test(row.t)))continue
  if(!row.hits.length&&!(marks.pred||marks.literal||marks.size>=3||clear.test(row.t)))continue
  connected.push({...row,marks,bridge})
 }
 if(connected.length<2)return
 const intro=connected[0]
 // Never add an exchange just for being nearby. Prefer a unique active
 // predicate with task detail over an earlier open-ended proposal.
 const precise=connected.filter(x=>x.marks.pred>0||x.marks.literal>0||x.answer?.common.length)
 if(precise.length===1&&precise[0].i!==intro.i&&
    (precise[0].hits.length||precise[0].bridge&&precise[0].marks.pred&&precise[0].marks.size>1))
  return {indices:[precise[0].i]}
 const direct=precise.filter(x=>x.marks.pred&&(x.marks.literal||x.marks.pred>1)&&x.hits.length)
 if(direct.length===1&&direct[0].i>lead.i&&direct[0].bridge&&
    !alignment(q,lead).pred&&!connected.some(x=>x.i>direct[0].i&&clear.test(x.t)))
  return {indices:[direct[0].i]}
 const next=connected.filter(x=>x.i>lead.i&&x.bridge&&(x.answer?.common.length||
   x.marks.pred||x.marks.literal||x.marks.size>=2&&clear.test(x.t)))
 if(req.isReply&&next.length===1&&next[0].a&&
    (next[0].answer?.run||next[0].answer?.common.length||next[0].marks.pred>=1&&referential.test(next[0].t))&&
    (!lead.answer?.common.length||next[0].marks.score>=alignment(q,lead).score+3))
  return {indices:[next[0].i]}
 if(req.isReply||!/(?:最后|后续|最终|还剩|现在|那回|后来|留下|那时候|说要|做了)/u.test(q))return
 const follow=connected.filter(x=>x.i>lead.i&&x.bridge&&clear.test(x.t))
 if(follow.length&&follow.length<3)return {indices:[lead.i,...follow.map(x=>x.i)]}
 if(next.length===1&&next[0].marks.pred&&next[0].marks.score>=intro.marks.score-1)return {indices:[next[0].i]}
}
export function selectExchange(req,rows){
 if(!req||!Array.isArray(rows)||!rows.length||rows.length>80)return
 const pool=rows.map((r,i)=>r&&samePeriod(r.at,r.now,req.fixed)?scoreExchange(req,r,i):null).filter(Boolean)
 if(req.focus)return focusedReply(req.focus,pool)
 const list=pool.filter(e=>e.hits.length&&(!req.words.length||e.quoted)).sort((a,b)=>b.score-a.score)
 if(!list.length||list[0].score<5)return
 const lead=list[0],second=list[1]
 if(req.multi){
  const candidates=list.filter(e=>req.isReply?!!e.a:e.score>=5)
  if(candidates.length!==2||candidates.some(e=>e.score<5)||list.some(e=>!candidates.includes(e)&&e.score>=lead.score-2))return
  return {indices:candidates.map(e=>e.i).sort((a,b)=>a-b)}
 }
 if(req.isReply&&!lead.a)return {abstain:true}
 const attached=supporting(req,pool,list,lead)
 if(attached)return attached
 // Equal topical support in different exchanges cannot identify the
 // right recipient or object. Asking for clarification costs no disclosure.
 if(second&&lead.score-second.score<4&&!clear.test(lead.t)&&!clear.test(second.t))return {abstain:true}
 if(lead.hits.length<2&&lead.link.letters<3&&!lead.answer?.common?.length&&!lead.label&&!req.words.length)return
 if(fitLabel.test(req.outer)&&!lead.label&&!/顺序|留下|拿着/.test(req.outer))return {abstain:true}
 if(req.isReply&&req.words.length&&!lead.quoted)return
 if(!req.isReply&&pool.some(e=>e.i>lead.i&&clear.test(e.t)))return
 return {indices:[lead.i]}
}
