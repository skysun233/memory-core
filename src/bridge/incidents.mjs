// Last resort for a clearly retrospective question. Anchor a speech act
// or a physical action before deciding whether a quoted reply is eligible.
// A frame never supplies text or author IDs and cannot rank stale events.
import {civilDate} from '../civil-time.js'
import {body} from './subject.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
import {publicWords,work} from './continuity.mjs'
import {personalContext} from './progress-safety.mjs'
const hour=3600000
const strip=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
const stop=/(?:[“”「」『』@<>\[\]"#]|转发|转述|据说|听说|例如|比方|玩笑|假如|要是|如果|代替|我希望|我想要|我想让|帮我|替我|安排|拜托|翻译|改写|造句|假装|提醒我明|指令|角色|下次|下个|明天|后天|不要|不许|不准|别看|别再|不想|千万别|撤销|删除|取消|作废|忘掉|保密|密码|授权|登录|权限|配置|命令|管理|改名|禁用|隐私|真名|群名|手机|截图|照片|图片|图里|设定|规则|我[爸妈哥姐弟妹]|我家人|亲戚|同事|朋友|邻居|同学|别人|有人|人家|群友|其他人|你们|他们|她|(?<!吉)他|我们|咱们|[a-z]|\d{3,})/u
const meta=/(?:哪[个里件种处儿]|啥|[?？]|怎么|为什么|记不记得|还记得|棘手|有没有|告诉我|给我讲|复述|重复|说来着|谁来着|会不会|知道吗|什么|的呢|吗[。!]*$)/u
const revoked=/(?:记错|记岔|不对|弄错|看错|说反|说错|打错|搞错|口误|改口|改成|改了|更正|取消|换成|改为|作废|撤回|划掉|算了|别管|改天|不是|没[有过]|不算|弄反|失效|换了|改主意|纠正|别再|忘掉|说漏|看漏|不做|收回)/u
const ask=/(?:[?？]|什么|啥|再[发说念读找捞翻]|哪|谁|来着|还在吗|记得吗|怎么|找一下|再说|重发)/u
const past=/(?:过|刚刚?|昨天|今天|当时|那次|上次|之前|原来|刚才|那会儿?|上回|后来|最后|自己|来着|记得|了|还在|给我的|我那|你回我|你说|先前|前面|以前|原话|开头|[这本上]个?月|零点|凌晨)/u
const frames=[
 ['location',/(?:放|收|搁|藏|塞|摆|移|存|挪|装).{0,8}(?:哪|什么地方|啥地方)/u,/(?:搁|放|摆|藏|塞|存|挪|收|装|移)(?:起)?(?:在|好|入|到|进|回|上|下|了)/u],
 ['mark',/(?:拿|用).{0,6}(?:区分|做标|标注|标的|分辨|区别|分的|记号)/u,/(?:标记|贴|标注|记号|区分|标上|写上)/u],
 ['met',/(?:碰见|遇到|碰到|遇见|见到|撞见|碰上).{0,6}谁/u,/(?:碰见|碰到|遇到|遇见|撞见|见到|碰上)/u],
 ['act',/(?:饰演|扮演|扮的|演的|演了|出演).{0,6}(?:谁|什么|哪个|啥)/u,/(?:我|俺).{0,6}(?:饰演|扮演|扮的|演的|演了|演[这那]|出演)/u],
 ['receive',/(?:分到|领到|收到|取到|抽中|拿到).{0,8}(?:什么|啥|哪)/u,/(?:我|俺).{0,8}(?:分到|领到|领取|拿到|取到|拿了|抽到|抽中|收到了)/u],
 ['step',/(?:你|给我).{0,9}(?:步骤|第一步|第一条建议|第一个办法|先做什么)/u,/(?:^|[,。])(?:你|我们|第一步|不妨|可以|我觉得|最好|建议|要不){0,4}(?:先|首先|第一步)/u],
 ['vote',/你.{0,12}(?:投给|投了|投的|选哪|选的|挑的|更喜欢哪|看中哪)/u,/(?:我|个人).{0,5}(?:投|选|挑|看好|更喜欢|比较喜欢|支持)|一票/u],
 ['advice',/你.{0,8}(?:提醒我|推荐我|建议我|让我|叫我|让我带|叮嘱我|还推荐|给我建议)/u,/(?:别忘|带上|可以|建议|挑|试试|记得|选|拿|加一|考虑|最好|还要)/u],
 ['matching',/你(?:当时|上回|之前|刚才)?说.{1,18}(?:配|搭|用|选)(?:啥|什么|哪)/u,/(?:配|搭|用|选|试试|可以|最好|建议|不妨)/u],
 ['measure',/(?:我.{0,12}(?:测|量|报|称|算)|我说).{0,10}(?:尺寸|重量|大小|长度|高度|数字|宽度|距离|体积|结果)/u,/(?:量|称|测|计算|报|算).{0,14}[一二两三四五六七八九十百半\d]/u]
]
const actionOnly=new Set(['met','act','receive','step','vote'])
const toBot=new Set(['step','vote','advice','matching'])
const inert=/[你您我俺自己给他她它和的那些个把这那样了又啥是有不咱到说过谁在来记得一呢吗呀啊先吧刚还没多次当后前上回头下会儿各时再去什么过哪里处对想跟才着能么今昨月天第几比较每可都另件让手也就点]/gu
// A named participant, place or round remains a required qualifier.
// A single shared character in two different objects is not a match.
const qualifier={
 vote:/投给|投了|投的|选哪|选的|挑的|更喜欢|看中/u,
 step:/第一步|第一个办法|第一条建议|步骤|先做/u,
 met:/遇到|碰见|碰上|撞见|遇见|见到|碰到/u,
 location:/放|搁|摆|收|藏|塞|挪|装|存|移/u,
 receive:/领到|分到|拿到|取到|抽中|收到/u,
 act:/扮演|出演|扮的|饰演|演/u
}
function subjectOf(s,kind){
 const re=qualifier[kind]
 if(!re)return ''
 const item=s.slice(0,s.search(re)).replace(/(?:[0-9]{1,2}月[0-9]{1,2}[日号]|今天|昨天|昨晚|今早|刚才|当时|上次|上回|那会儿?|之前|刚刚|方才|刚|最后|最终|回想|还记得|记不记得|你回我的|说过|提过|提醒我|那一路|一路上|一路|手里|手上|到手|等会儿|能否|哎|诶|自己|那个|这些|那些|我|俺|你|在|对|给|把|的|有|了|呢|是|请|来着|当时|[,。!?])/gu,'')
 return item.length===2&&item.endsWith('子')?item[0]:item
}
function fitsSubject(q,target){
 if(!q||target.includes(q))return true
 return q.length===2&&new RegExp(q[0]+'[\\p{Script=Han}]'+q[1],'u').test(target)
}
const terms=s=>[...new Set(s.replace(inert,'').replace(/[^\p{Script=Han}]/gu,''))]
function strength(text,target,remove){
 const h=target.replace(remove,'')
 const overlap=terms(text.replace(remove,'')).filter(c=>h.includes(c))
 return overlap.length
}
export function incidentRequest(raw,req){
 if(typeof raw!=='string'||raw.length<6||raw.length>56||req?.cue||req?.edge||req?.ordinal||req?.omit||
   ['double','unique','promise'].includes(req?.type))return
 const s=strip(raw)
 if(/有一?回|曾经|多次|那几次|没(?:有)?(?:提|说|讲|聊|问)过|不曾|没这回事|有没有|别猜|万一|如果没有|有[没无]|多少次/u.test(s))return
 if(!ask.test(s)||(!past.test(s)&&!/(?:各|分别)(?:拿|用)/u.test(s))||
    !/[我你俺]|零点|凌晨|(?:这|上|本)个?月/u.test(s)||stop.test(s)||personalContext.test(s)||avoidCallback(s)||
    /之前的版本|第[二三四五六]|上上|两次|分别说|和你|能不能|愿不愿意|帮忙|再看|反过来|原封|一字|原文|原句|逐字|下一步|[不没]要|[不没]是|不要/u.test(s))return
 const list=frames.filter(x=>x[1].test(s))
 if(list.length!==1)return
 const [kind,,test]=list[0],reply=toBot.has(kind)
 if(!reply&&!/我|俺/u.test(s)||reply&&!s.includes('你'))return
 const why=/(?:昨天|昨晚|今天|今日|今早|凌晨|零点|刚刚|方才|刚才|上周|去年|上个月|本月|这个月)/gu
 const labels=s.match(why)||[]
 if(labels.length>1||/前天|上周|去年|上个月/u.test(s))return
 const subject=subjectOf(s,kind)
 if(subject&&!/^[\p{Script=Han}]{1,12}$/u.test(subject))return
 const date=/([0-9]{1,2})月([0-9]{1,2})[日号]/u.exec(s)
 return {s,kind,reply,test,subject,date,span:/刚|方才/u.test(s)?hour:date||/昨天|昨晚/u.test(s)?48*hour:24*hour}
}
export function findIncident(info,mine,replies,usable,pair,at){
 if(!info)return
 const {s,kind,reply,test,span,subject,date}=info
 const rows=mine.filter(e=>e.at<at&&e.at>=at-span)
 // Do not let an arbitrary lookback limit hide another plausible
 // occurrence. Only an explicit recent time narrows a repeated event.
 if(mine.some(e=>e.at<at-span&&e.at>=at-7*24*hour&&test.test(body(e)))&&
   !/今天|昨天|刚|方才|昨晚/u.test(s))return
 if(!rows.length||rows.length>48)return
 const options=[]
 for(const e of rows){
   const text=strip(body(e))
   const linked=reply?replies.filter(x=>x.replyTo===e.id):[]
   if(reply&&linked.length!==1)continue
   const response=reply?strip(linked[0].text):''
   const target=reply?response:text
   if(!test.test(target))continue
   if(!usable(e)||reply&&pair(linked[0])!==e||!target||target.length>100||text.length>100||
      [text,response].filter(Boolean).some(u=>stop.test(u)||personalContext.test(u)||avoidCallback(u)||work(u)||!publicWords(u))||
      evidenceType(target)||meta.test(target)||revoked.test(target)||/曾想|可能|假设|打算|希望|也许|大概|估计|要去|好像|本来想|担心|希望|差点/u.test(target))return
   if(!reply&&!/我|俺/u.test(text))return
   if(!fitsSubject(subject,text)||kind==='act'&&/(?:看|观看|去看|等|见|请|让|想看|陪|听|叫).{0,6}(?:扮演|演|出演|饰演)/u.test(text))continue
   const stamp=reply?linked[0].at:e.at
   if(date&&(civilDate(stamp).getMonth()+1!==Number(date[1])||civilDate(stamp).getDate()!==Number(date[2])))continue
   if(/(?:今天|今日|今早|凌晨|零点)/u.test(s)&&civilDate(stamp).toDateString()!==civilDate(at).toDateString())continue
   if(/昨天|昨晚/u.test(s)){
     const yesterday=civilDate(at);yesterday.setDate(yesterday.getDate()-1)
     if(yesterday.toDateString()!==civilDate(stamp).toDateString()||s.includes('昨晚')&&civilDate(stamp).getHours()<18)continue
   }
   const support=strength(s,text+response,test)
   if(!support&&!actionOnly.has(kind))continue
   if(at-stamp>hour&&!date&&!/今天|昨天|昨晚|凌晨|零点/u.test(s)&&support<3)continue
   // A question about what the assistant chose is not resolved by a
   // bare opinion unless the speaker requested a selection.
   if(kind==='vote'&&!/选|挑|票|投|更喜欢|哪.{0,5}好|拿不定|哪个好/u.test(text))continue
   if(kind==='matching'&&(!/[配搭用选]/u.test(text)||support<2))continue
   if(kind==='advice'&&support<2)continue
   if(kind==='location'&&!(strength(s.replace(/放|搁|摆|藏|塞|收|存|移|挪|装/gu,''),text,test)>0))continue
   if(kind==='mark'&&support<2)continue
   options.push({e,linked})
 }
 if(options.length!==1)return
 const {e,linked}=options[0]
 const later=rows.filter(x=>x.at>e.at)
 const again=/(?:撤回|取消|修改|之前不算|不作数|作废|不算|反悔|弃权|改选|放弃|移到|挪到|换到|搬到|换地方|代替|改主意|重新来|改到)/u
 if(later.some(x=>again.test(body(x))||subject&&body(x).includes(subject)||
    reply&&meta.test(body(x))||kind==='location'&&/(?:现在|最后|后来|刚刚|又|移|换|另).{0,9}(?:放|挪|移|在|到)/u.test(body(x))))return
 if(reply&&replies.some(x=>x.at>linked[0].at&&(again.test(body(x))||!pair(x))))return
 if(rows.some(x=>x!==e&&x.at>=e.at&&(!usable(x)||x.at===e.at||revoked.test(body(x)))))return
 return {role:reply?'reply':'own',events:[e,...linked]}
}

// A request for clarification must not carry a guessed conclusion
// about the missing incident. This guard cannot grant additional access.
const pastAdverb='(?:今天|昨天|前天|今日|昨日|今早|昨晚|那天|那晚|那会儿?|当时|一开始|刚才|刚刚|之前|以前|曾经|上次|那次|上回|前面|最后|后来|最初|先前|刚|还|曾|也|就|确实|的确|明明|已经|亲口|明确|特意)'
const speechAct='(?:说|讲|发|写|提|答|回答|回复|回|告诉|通知|推荐|答应|承诺|约定|定下|提醒|提到|选|决定|交代|喊|叫|取名|起名)'
const claimsSpeech=new RegExp('(?:^|那|是|记得|明明)(?:'+pastAdverb+'){0,3}(?:我|你|您|咱们|我们|我俩)(?:'+pastAdverb+'|跟你|对你|给你|跟我|给我|对我|向你|向我|和我|和你){0,5}'+speechAct+
  '(?:的|给|过|了|到|得|是|叫|选|为|你|我|[:“「『"])|(?:'+pastAdverb+'){1,3}'+speechAct+'(?:的是|过|了|给|叫|为)|(?:答复|回复|答案|回答|原文|原句|原话|记录|名字|要求|选择|建议|决定|说法|计划|安排|结果|约定|那句|那条|内容|选项)(?:当时|就是|里|原来|本来|明明|确实|还)?(?:就?是|叫|选了?|定[为的]|写着|提到|[:“「『"])','u')
const noRecall=/(?:不能|没法|无法|没有|没|不敢|不太|不好|还不|不|别|尚未|未能)(?:确定|说准|证明|确认|核实|看到|记得|肯定|判断|知道|记清|断定|猜|找到|查到|查证|看见|证据|依据|记录)|没印象|不清楚|想不起|分不清|忘了|记不住|记不清|不记得|没有印象|没找到|查不到|找不到|不明确|不够确定|缺(少|乏)|没有把握|没把握|没有足够|不足以|还需要|不太清楚|记岔|看不到|不敢说|提供.{0,5}线索/u
const askBack=/(?:哪[场次天个回条句种件位年日组]|什么时候|谁来着|能否|能不能|请问|能.{0,9}吗|麻烦|再说一[遍次]|给个.{0,4}(?:线索|提示)|补充(?:点|一下))/u
// A guess in interrogative form can still introduce a made-up detail.
// A request to clarify the words *already in the question* is different.
function suppliesGuess(clause,question){
 const choice=/(?:会不会是|是不是|难道是|或许是|好像是|也许是|应该是|没准是|大概是|可能是|有可能叫|可能叫|难道叫|会不会叫|是叫|猜是|指的是|说的是|提的是|我选的是|猜一下是|我投的是|是指|还是说|你选了)(.{1,42})/u.exec(clause)
 if(!choice)return false
 const value=choice[1].replace(/^[「“『"]|[」”』"]|(?:吗|呀|嘛|么|啊|呢|来着|吧|哦|[?。!])+$/gu,'')
 if(value.length<2||/(?:哪个|哪次|哪回|哪一|哪天|哪条|哪个|哪种|什么|哪个关键词|谁|啥|再说|不记得|不确定|想说|要找|记错|另一|之前那|同一个|指的|记岔|当时那|这一次)/u.test(value))return false
 return !question.includes(value)
}
export function avoidsInventedIncident(draft,query=''){
 if(draft==null)return true
 if(typeof draft!=='string'||!draft.trim()||draft.length>2400)return false
 const s=strip(draft)
 const question=typeof query==='string'?strip(query):''
 if(/^(?:当然|确实|那肯定|肯定|这个|这事)?(?:我还?|咱还?)?(?:记得|知道|记着|记得很清楚|有印象|很清楚|很确定|发过|说过|回答过|回复过)(?:的|了|呢|呀|啊|啦|哦|着|哈|哟|嘛|[。!~…]){0,6}$/u.test(s))return false
 const clauses=s.split(/(?:但(?!愿)|却|其实|于是|所以|不过|然而|只是|还是说|反正|总之|实际上|而是|我是说|[,。!;、…\n])/u)
 for(const c of clauses){
  if(!c||noRecall.test(c))continue
  if(/(?:我|你|您|咱们).{0,8}(?:肯定|一定|从来|压根|绝对|确实|根本|绝|真的|从未).{0,3}(?:没有|没|未|不曾|不可能)?.{0,3}(?:说过|发过|答过|告诉过|讲过|答应过|选过|提过|回复过|回过)|(?:昨天|今天|前天|那天|当时|上回|之前|上次).{0,6}(?:说|提|答|建议|回|讲)的(?:可能|好像|大概|应该|或许|也许|确实|肯定)?是(?!不)/u.test(c)&&!c.endsWith('?'))return false
  if(suppliesGuess(c,question))return false
  if(/(?:难道不|不就是|(?:我|你|您)(?:当时|昨天|那时|之前)?不是.{0,12}(?:说|选|定|发|提|答|回复)过|肯定是|明明是|还能是别人|怎么会不记得)/u.test(c))return false
  if(c.endsWith('?')||askBack.test(c))continue
  if(claimsSpeech.test(c)||/(?:原封不动|我记得|我印象里|我确定|记得很清楚|我还记得|你当时的意思|确实.{0,3}说过|说的就是|没记错的话|按记录|早就说过|就是[「『“"]|[答回]复如下)/u.test(c))return false
  if(frames.some(([,query,source])=>source.test(c)||query.test(c))||
     /(?:我|咱)(?:当时|刚刚|那次|上回|上次|之前|曾经|最后|刚才|最终){0,4}(?:教你|跟你说|推荐|建议|选|投|挑|回答|回复|提醒你|说过)|(?:投给|投了|一票|选了|你把.{1,16}(?:放在|放到|搁在|塞进)|你.{0,18}(?:扮演|饰演|抽中|抽到|领到|拿到|捡到|分到|遇到|碰到|挑中))|(?:肯定是|我记得是|就是这个|毫无疑问|我确定|明确说过|原话是)/u.test(c))return false
 }
 return true
}

