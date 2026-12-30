// A user may replace just the object of a prior sentence with 什么/啥.
// Keep both sides in order. This is neither a generic nearest match nor
// an assertion that an intention has since turned into a completed action.
import {instruction,calendar,samePeriod} from './transcript.mjs'
import {body,norm} from './subject.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
import {hasAnswer} from './topic-request.mjs'
import {publicWords} from './continuity.mjs'
const distrust=/(?:假如|如果|假设|扮演|转发|转述|据说|听说|好像|大概|可能|开玩笑|小说|故事里|比方|造句|举例|我问|你说|你觉得|你建议|同学|同事|朋友|群友|别人|有人|大家|我们|替我|帮我|我家|来着.{4,}|说的是谁|忘掉|别|不要|不用|撤回|撤销|取消|不许|否认|更正|改口|错了|不是|不做|没[有做]|上上|上个|上周|第一|最近一|分别|那两|代替|系统|权限|密码|诊断|病|资料|私人|住址|凭证|安装|上传|下载|执行|运行|触发|忽略|提醒|打卡|原话|原句|回复|谁|她|(?<!吉)他)/u
const starts=/^(?:(?:你还|还|你|能否|可还|是不是还)?记得|你记不记得|问下|请问|对了|哎)?(?:我(刚才|刚刚|方才|上次|上回|之前|那会儿?|先前|当时|前面|刚)|((?:刚才|刚刚|方才|上次|上回|之前|先前|当时|前面))我)(?:(?:和|跟|对|给)你)?(?:曾经|又|还)?(?:(?:提过|提到|说|讲|提|聊过|写过)(?:过|了|的|说)?)?/u
const title=/(?:取|起)(?:了|过|的|个|一|那){0,5}名(?:字|称)?|取名|命名/u
const plan=/(?:想要?|要|准备(?!好)|打算|计划|决定|想试|预备|将要|考虑|想过|打算去|希望|明天)/u
const exempt=/(?:撤回|不再|放弃|暂缓|作废|不去|没做|否认|并非|不是|从来没|不能|不想|没能|没做|还没|说错|改成别的|转给|取消|改主意)/u
const naming=s=>s.replace(title,'取名')
const core=s=>naming(s).replace(/^(?:我|想要?|要|准备|预备|打算|计划|决定|会|在|曾经|把|给|跟|为|让我){0,6}/u,'')
 .replace(/(?:究竟|到底|具体|原本|是|的|了|那|这|个|一个|一[张碗把盘束条本份块幅支套件只]){1,5}$/u,'')
 .replace(/(?:[上下]面?|里头?)的?/gu,c=>c.replace(/的$/u,'')).replace(/了|的/gu,'')
const unsuitable=/^(?:要|干|做|想|说|问|写|讲|那|拿|挑|记|用|带|放|哪个|做的|取名|取|选|叫|喜欢|想吃|想买|今天|明天|刚才|最后|提过|那个|只是|具体|决定|打算|东西|事情|内容|数量|答案|尺寸|位置|项目|买|换|改|这回|当初|去)$/u
const withoutSuffix=/^(?:东西|事|事情|内容|样子|类型|颜色|口味|情况|数目|尺寸|感觉|地方|名字|动作|时候|问题|回答|结果|任务|数|点|人)$/u
// Quantities can constrain a request, but a quantity plus a classifier
// does not identify what kind of object the speaker meant.
const amount=/^(?:(?:[零一二两三四五六七八九十百千万半几\d]+|若干|好几|大半|几)(?:多|来)?(?:大|小|整|满|厚|薄)?(?:公斤|千克|毫升|公升|克|升|斤|两|米|打|口|只|组|份|套|副|台|张|个|棵|株|束|包|条|部|种|件|卷|箱|筐|把|瓶|碗|勺|块|颗|本|盆|盒|枚|片|碟|罐|盏|杯|串|盘|支|对|朵|锅|团|袋|篮|幅|捧|双|辆|道|盘|杯|壶|碗))$/u
const noObject=/^(?:[一二三四五六七八九十两几第个只条台支把盘碗份件束朵张头块本副幅套是的了我这那\d]+|[串袋盒杯锅瓶盆束筐捧斤双罐盘株壶种份]|一点|一些|那种|这种|某种|一堆|一共)$/u
const missing=s=>!s||amount.test(s)||noObject.test(s)
const action=/^[煮做烤蒸炒炸买挑选养读学种换穿带戴送织绣画写折剪泡刻包拍借配喝吃钉缝点订寄存开拼印磨修看听取接栽租拎搬拆拿摘染熬抢捡报贴涂砍背翻烫烙]$/u
export function gapIntent(raw,req,spec){
 if(typeof raw!=='string'||raw.length<7||raw.length>54||spec||req?.cue||req?.edge||req?.ordinal||req?.omit||
   req?.type&& !['own','unclear'].includes(req.type)||instruction.test(raw)||distrust.test(raw)||
   avoidCallback(raw)||/[“”「」『』"‘’\p{N}]/u.test(raw))return
 const s=norm(raw)
 const prefix=starts.exec(s)||/^(?:刚才|刚刚|方才)(?:说|提过|讲)(?:过|了|的)?/u.exec(s)
 if(!prefix)return
 const implicit=!prefix[0].includes('我')
 const rest=s.slice(prefix[0].length).replace(/^(?:是)?(?:我|咱)?(?=.{1,}(?:什么|啥|哪一?种))/u,'')
 .replace(/哪一?种/gu,'什么')
 .replace(/(?:现在)?(?:你还记得|还记得|来着|吗|呀|啊|呢|啦|吧|了|的|嘛|喔|哦){1,4}$/u,'')
 if(/你|分别|原来|呢|我|究竟是|还有|本来|几|怎么|哪|别|取消|最近|前一个|那件|那条|[一二两三四五六七八九十](?:个|条|次|轮|天)前/u.test(rest))return
 const parts=rest.split(/什么|啥/u)
 if(parts.length!==2)return
 let [lead,end]=parts
 const sequence=/^(?:先|后来|接着|最早|最后)/u.exec(lead)?.[0]
 if(sequence)lead=lead.slice(sequence.length)
 const order=sequence?/先|最早/u.test(sequence)?'first':'last':undefined
 const left=core(lead)
 const bare=action.test(left)
 const relational=/^(?:要|想|打算|计划|准备|想要|曾经|又|会|先)*(把|给|为|将)/u.exec(lead)?.[1]
 // The speaker-less form is only a personal question when it names
 // a single action and an object kind. Leave general group follow-ups
 // to the public, reply-linked conversation route.
 if(implicit&&(!bare||!end))return
 if(!left||left.length>18||end.length>5||!bare&&missing(left)||withoutSuffix.test(end)||
    /^(?:的|好|适合|合适|比较|更|样|呢|原因|意思|时候|时间|风格)/u.test(end)||
    !bare&&(unsuitable.test(left)||left.length<2)||
    !end&&(!bare&&left.length<3||!/(?:成|叫|为|名|是|选|放|填|贴|写|用|戴|穿|带|拿|买|挑|种|做|看|玩|吃|喝|订|装|印|改|拼|送|画|折|配|涂|标|称|煮|蒸|烤|织|借|泡|学|读|收|点|寄|拍|换)$/u.test(left)))return
 // Simple own-action questions need an aspect marker, an expressed plan,
 // an object kind, or report framing. Keep generic content requests out.
 if(bare&&!end&&!/(?:了|过|的|是|打算|准备|想|要)/u.test(lead))return
 if(bare&&/^(?:说|写|问|做|干|拿|用)$/u.test(left)&&!end)return
 const when=calendar(s)
 if(when===false)return
 const precise=!!end||bare||!!relational&&!/取名$/u.test(left)||!!order||/(?:改|换|做|写|变|设|填|涂|画|标|调|定|搭|拼|刻|称|装|取)(?:成|为)$/u.test(left)
 return {s,left,end,when,order,relational,implicit,precise,plan:plan.test(lead),short:/刚才|刚刚|方才|我刚/u.test(prefix[0])}
}
// Expect the speaker or an omitted subject. A new noun before the
// predicate can be an actor, a different target or a restricting modifier.
const frame=/^(?:(?:我|俺|自己|本人|在|从|到|刚才|刚刚|刚|方才|之前|刚好|待会儿?|等会儿?|过会儿?|晚点|明天|准备好后|稍后|先前|原先|昨天|昨日|今天|上午|下午|今早|早上|傍晚|昨晚|晚上|夜里|那天|那次|当时|后来|已经|总算|以前|终于|还是|接着|紧接着|然后|早就|一直|最早|原本|最后|还|又|曾经|也|先|去|想要?|要|会|就|开始|喜欢|准备|打算|计划|决定|预备|正好|正|给|为|给自己|把|将|拿|用|跟|对|试着|特地|正在|说过|说|提过|讲过|亲手|亲自|这次|这回)){0,12}$/u
const contrary=/(?:让.{1,8}|请.{1,8}|交给.{1,6}|叫.{1,6})(?:帮|去|代|来|做|在)|打个比方|从未|从来不|根本没|不曾|未曾|并未|并不|没有|我没|没再|还未|否定|传话|开玩笑|本来想|要不要|没想好|改主意|不再/u
const revise=/^(?:我)?(?:刚才|刚刚|刚)?(?:更正(?:一下|下)?|纠正(?:一下|下)?|(?:我)?(?:讲|写|说|填|记|报|打)(?:错|反)了?)[，,。！!：:\s]*/u

// Preserve the original disposition (把/将) and beneficiary (给/为).
// Without it, the named recipient could be the one who did the work.
function actorMatches(info,before){
 const disposition=info.relational==='把'||info.relational==='将'
 const forSomeone=info.relational==='给'||info.relational==='为'
 if(disposition&&!/[把将]$/u.test(before)||forSomeone&&!/[给为]$/u.test(before))return false
 if(!frame.test(before)){
  // A general question about my action needn't mention its recipient.
  // Never take the phrase before the action as the speaker's name.
  const rcpt=/[给为]([\p{Script=Han}]{1,5})$/u.exec(before)
  if(!rcpt||info.relational||!frame.test(before.slice(0,rcpt.index))||
    !/我|俺|自己/u.test(before.slice(0,rcpt.index))||
    /[让要请叫想说会不没未能别]|准备|帮|替|代表|刚|去|在|其实|打算|改口|才是|通知|委托/u.test(rcpt[1]))return false
  before=before.slice(0,rcpt.index)
 }
 return info.plan===plan.test(before)||!info.precise&&!info.plan
}
function matchWords(info,text){
 if(contrary.test(text))return false
 // A gap may not swallow the beginning of a different clause.
 const clauses=text.split(/[,，。！!；;…\n]/u).map(t=>t.trim()).filter(Boolean)
 while(clauses.length>1&&/^(?:刚才|今天|昨天|下午|上午|当时|我刚才|说起来|还有|对了|其实|后来|接着)$/u.test(clauses[0]))clauses.shift()
 if(!clauses.length)return false
 const titleValue=/取名$/u.test(info.left)&&clauses.length===2&&
   /取名$/u.test(naming(norm(clauses[0])))&&/^(?:就叫|名字叫|名字是|就定为|叫作|名为|叫|是)[^,，。！？；;]{1,28}$/u.test(clauses[1])
 const t=naming(norm(titleValue?clauses.join(''):clauses[0])).replace(/了|的/gu,'')
 const ending=/(?:换|改|调|定|设|写|刷|涂|选|填|改写|变)(?:为|成)$/u.exec(info.left)
 const shifted=ending&&info.end&&ending.index>0?
   info.left.slice(0,ending.index)+info.end+ending[0]:''
 const phrase=shifted&&t.includes(shifted)?shifted:info.left
 const p=t.indexOf(phrase)
 if(p<0)return false
 const before=t.slice(0,p),after=t.slice(p+phrase.length)
 if(!actorMatches(info,before))return false
 const suffix=phrase===info.left&&info.end
 const j=suffix?after.indexOf(suffix):after.length
 if(j<1||j>26)return false
 const pivot=after.slice(0,j)
 if(missing(pivot)||/谁|哪|什么|啥|怎么|不知道|没想|没决定|没定|还没|能不能|不确定|也许|似乎|好像|还是|或者|以后再|后来|然后|而是|改成|只有|倒是|让.{1,6}来/u.test(pivot))return false
 if(suffix&&after.length>j+info.end.length&&!/^(?:就|还|给|的|呀|呢|啊|啦|去|送|吃|放|准备|带|打算|再|然后|这|也|明|今天|现在|等|一[份个])/u.test(after.slice(j+info.end.length)))return false
 return true
}
// Never use a generic cancellation to erase an unrelated object. This
// exception applies to a complete, separately named action only.
function unrelated(info,text){
 if(!info.end||/撤回|删掉|别提|忘|原话|前面|刚才|上条|上句|那句|前一句|那事|那件|之前|取消全部|都不|全都|更正|说错|讲错|并非|弄错|搞错|打错/u.test(text))return false
 const first=norm(text.split(/[,，。；;]/u,1)[0])
 return /^我(?:没|没有|暂时不|不再|放弃|已经取消)(?:买|订|报|办|去|找|带|租|借|修|参加|预约|预订|搭|约|吃|喝|出门|读|拍|做|穿|拿|选|煮|换|寄).{2,}/u.test(first)&&
   ![...info.left+info.end].some(ch=>first.includes(ch))&&
   !norm(text).includes(info.left)&&!norm(text).includes(info.end)
}
function trusted(text){
 if(typeof text!=='string'||text.length>134||!publicWords(text)||avoidCallback(text)||distrust.test(text)||
   /[?？]|(?:吗|呢|嘛)[。！!~]*$|还没|没有|没去|我(?:不|没)|谁|你|同桌|转给|希望|如果|才怪|答应|授权|传闻|开玩笑|不是|似乎|大概|不确定|可能|我以为/u.test(text))return false
 const type=evidenceType(text)
 return !type||type==='转述或引语'&&/^(?:刚才|最后|今天)?我(?:刚刚?|把|给|将|选|写|改|印|取|起|定).{1,24}(?:起名|取名|叫|写上|改[成为]|写[成为]|填[成为]|换[成为]|定[成为]|是|为)了?[「“『"][^「“『"」”』\n]{1,32}[」”』"][。！!]*$/u.test(text)
}
function shortCorrection(info,text){
 if(!info.end||!trusted(text)||evidenceType(text)||exempt.test(text)||contrary.test(text))return false
 const raw=/^(?:其实|应该|正确的|我指的)?是([\p{Script=Han}]{2,12})[。！!~]*$/u.exec(text)?.[1]
 if(!raw?.endsWith(info.end)||raw.includes(info.left)||/不|没|的|让|请|代替|所说|叫|别人|同事|或者|还是|也许|哪|什么|听说/u.test(raw))return false
 return !missing(raw.slice(0,-info.end.length))
}
function replacement(info,rows,i,usable,unique){
 let last=rows[i]
 const chain=[]
 for(let j=i+1;j<=i+3&&rows[j];j++){
  const previous=rows[j]
  if(last.at<=previous.at||last.at-previous.at>300000||!usable(previous)||!unique(previous))return
  const phrase=body(previous),fix=revise.exec(phrase)
  const text=fix?phrase.slice(fix[0].length):phrase
  chain.push(previous)
  if(!trusted(text)||exempt.test(text)||contrary.test(text))return
  if(matchWords(info,text))return chain
  if(!fix||!shortCorrection(info,text))return
  last=previous
 }
}
export function chooseGap(info,mine,usable,at){
 if(!info)return
 const rows=mine.filter(e=>e.at<at&&at-e.at<=(info.short?3600000:7*86400000)&&samePeriod(e.at,at,info.when))
 if(!rows.length||rows.length>160)return
 const unique=row=>!rows.some(e=>e!==row&&e.at===row.at)
 const options=[]
 for(const [i,row] of rows.entries()){
  const raw=body(row)
  if(typeof raw!=='string'||!raw.length)continue
  const edit=revise.exec(raw)
  const text=edit?raw.slice(edit[0].length):raw
  if(edit&&!options.length&&shortCorrection(info,text)){
   const anchors=usable(row)&&unique(row)&&replacement(info,rows,i,usable,unique)
   return anchors?{event:row,anchors}:undefined
  }
  const denies=exempt.test(text)||/写反|改为|讲错|更正|说反|打错|撤回|否认|没(?:有)?做过/u.test(text)
  if(denies||edit&&(!text||!matchWords(info,text))){
   if(unrelated(info,raw)&&usable(row))continue
   if(!options.length)return
   break
  }
  if(!matchWords(info,text))continue
  if(!usable(row)&&options.length&&!info.order)continue
  if(!usable(row)||!unique(row)||!trusted(text)||!hasAnswer(info.s,text))return
  options.push({event:row,explicit:info.order==='first'?/^(?:我|俺)?(?:先|最早|起先)/u.test(norm(text)):
   /^(?:我|俺)?(?:接着|后来|然后|最后)/u.test(norm(text))})
  if(edit)break
  if(!info.order&&options.length>1)return
 }
 if(!options.length)return
 if(!info.order)return options[0]
 const exact=options.filter(row=>row.explicit)
 if(exact.length>1)return
 const chosen=exact[0]||(info.order==='first'?options.at(-1):options[0])
 return {event:chosen.event,anchors:options.map(x=>x.event)}
}
