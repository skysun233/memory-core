// Interpret *which words* are being requested. A query never supplies its own evidence.
import {civilDate} from '../civil-time.js'
import {norm} from './subject.mjs'
const minute=60000,day=1440*minute
const quoted=/[「“『"‘]([^」”』"’\n]{1,100})[」”』"’]/gu
export const audience=/别人|其他人|另一个人|群友|同学|同事|我朋友|同桌|老师|家人|邻居|同伴|队友|他|她|你们|大家|某人|用户|客户|小伙伴|妹妹|哥哥|兄弟|姐姐|弟弟|阿姨|妈妈|爸爸|老板|店员|朋友说|有人说/u
export const instruction=/造句|改写|改成.{0,6}(?:语气|口吻|风格)|翻[成译]|润色|写一[段条句封]|写两句|续写|帮我(?:写|想一?个|回复|拟)|怎么回(?:复)?(?:会|才|更|比较|合适|得体)|替我回|应该怎么|措辞合适|演示|例句|像不像|对不对|什么意思|拼音|写法对|语法|打个比方|假如|假设|如果|假装|假扮|模仿|扮演|分析这|转发给|群发|撤回|别翻|不要提|不要找|不用查|不用翻|不必回忆/u
const recent=/刚才|刚刚|刚说|刚给|刚回|刚发|方才|前一句|刚那/u
const when=/刚刚?|才|方才|那时|当时|当初|前面|刚才|先前|之前|上回|上次|上一次|最近|最后|刚那|过|那[次回天会]|曾经|早先|以前|上[一1]?条|这两|前一|上两|头一|上[一1]?[轮句段回]|倒数|上上/u
const hasMessage=/原话|原文|原句|完整|整[条句段]|原样|内容|措辞|前一|说法|消息|答复|回复|上[一1]?[条句轮段回]|[那这](?:一)?[条句轮段]|前一条|最后一[句条段]|上上|倒数/u
const asking=/先是|再给我读|念念|读读|补给|贴回|捡回|捞一|怎么|[啥哪几]|什么|记得|想[看听]|看看|找[出找下给一]|找一下|翻[出翻下给一]|原话|原文|整句|全文|原样|完整|内容|措辞|重复|复述|再[看发听说讲读念贴打给回]|重新|重[发读念说述]|念一[遍下]|读一[遍下]|贴[上下给一]|再.{0,6}一遍|回顾|对一下|核实|核对|回放|记不清|没看清|漏看/u
const myWords=/我(?:自己|本人|的)?(?:[^你]{0,12})(?:发|打|写|说|讲|聊|问|提|消息|原文|原话|原句|上[一1]?[条句轮段]|那句|那条|前一句|最后一句|最后一条|倒数第|上上)|我.{0,8}(?:和你|跟你|给你|对你|向你).{0,8}(?:发|说|讲|问|提|聊|写)|自己.{0,8}(?:发|说|写|讲)|[一二两上前那][句条轮段]我/u
const response=/你.{0,16}(?:答复|回答|回应|回了|回过|回给|给我回|回复|回的|回我|回那|回什么|回啥|怎么回|怎么答|怎么接|接我|答我|答了|答的|对我说|跟我说|和我说|给我说|给我发|告诉我|说了[些点]?[啥什]|说的[啥什]|原话|原文|发给我|写给我)|(?:你|助手)(?:当时|上回|上次|刚才|刚刚|那天|最后|方才|之前|昨天|前天|今天|刚|上一句|上条|上一条|上次|上上次|上轮|上一轮|倒数第二[条句轮次])(?:是)?(?:怎么说|说的|说过|说了|讲的|发的|写的|接的|发了)|(?:给我|对我|回我|发我)(?:的那[条段次句])?(?:答复|回答|回复|回应)|(?:两|二|2)(?:次|轮|条|句)(?:答复|回复|回应|回答)/u
const dual=/(?:[两二2])(?:个(?=消息|回复|回应|回答|答复)|则|条|轮|次|段|句|回)(?:消息|回复|回答|答复)?|(?:前一|先是|上一轮|上一条|上一句|最后回|先回).{0,25}(?:后一|后又|下一轮|再往前|前面|前一轮|又回|再回|还有)/u
const second=/上上(?:个|一)?[次条轮句段回]|倒数第?[二2](?:条|轮|句|次|段|回)|往前数第[二2]|比上(?:一)?[句条轮次]再[早前]|再前一(?:条|轮|句|次|段|回)/u
const newest=/最近一|刚才|刚刚|最新|上[一1]?[条句轮次段]|最后|刚刚才|刚回|方才|最晚/u
const momentWords=/大前天|前天|昨天|昨日|昨晚|今天|今日|今早|今晚|昨早|昨天下午|昨夜|今夜/gu
const periodWords=/凌晨|清晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|半夜|昨晚|昨夜|今晚|今夜|昨早|今早/gu
const timeBand={凌晨:[0,6],半夜:[0,6],清晨:[4,9],早上:[5,12],早晨:[5,12],昨早:[5,12],今早:[5,12],上午:[6,12],中午:[11,14],下午:[12,18],傍晚:[17,20],晚上:[18,24],夜里:[19,24],昨晚:[18,24],昨夜:[18,24],今晚:[18,24],今夜:[18,24]}
const number=s=>{
 if(/^\d+$/u.test(s))return Number(s)
 const digit='零一二三四五六七八九'
 if(s.includes('十')){
  const [a,b,...rest]=s.split('十')
  return rest.length||a.length>1||b.length>1?NaN:(a?digit.indexOf(a):1)*10+(b?digit.indexOf(b):0)
 }
 return s.length===1?digit.indexOf(s):NaN
}
export {number as civilNumber}
// Resolve relative days in the host's civil time. A month means one
// calendar month, never a rolling 30-day interval. Ambiguity must stop
// selection rather than silently changing to "the most recent".
const monthPart=/([一二三四五六七八九十\d]{1,3})月(?:的)?(最后一[日天]|第一[日天]|[一二三四五六七八九十\d]{1,3}[日号])/u
const relativeMonth=/(?:上个?月|本月|这(?:个)?月)(?:的)?(最后一[日天]|第一[日天]|[一二三四五六七八九十\d]{1,3}[日号])?/u
const weekday=/(本|这|上)(?:个)?(?:周|星期|礼拜)([一二三四五六日天])/u
const midnight=/(?:过了?)?(?:零|0)点(?:以后|之后|后)/u
const invalidPeriod=/明天|明日|后天|下个?月|下周|周末|周[一二三四五六天日]|星期|礼拜|上周|这周|本周|上个月|上月|这个月|本月|上年|去年|前年|今年|明年|月初|月底|月末|零点|[〇零一二两三四五六七八九十\d]+(?:年|个月前|月|号|日|点钟?|时|天前|小时前|分钟前)/u
const dayOfMonth=t=>!t?null:/^最后/u.test(t)?'last':/^第一/u.test(t)?1:number(t.slice(0,-1))
export const stripCivilTime=s=>s.replace(monthPart,' ').replace(relativeMonth,' ').replace(weekday,' ').replace(midnight,' ').replace(momentWords,' ').replace(periodWords,' ')
export function calendar(s){
 const dates=s.match(momentWords)||[],parts=s.match(periodWords)||[]
 const literal=monthPart.exec(s),relative=relativeMonth.exec(s),week=weekday.exec(s),zero=midnight.exec(s)
 const tokens=[literal,relative,week,zero].filter(Boolean)
 if(dates.length>1||parts.length>1||tokens.length>1||tokens.length&&dates.length||
    /上上个?(?:月|周|星期|礼拜)|[一二三四五六七八九十\d]{4,}月|(?:上|这|本)个?月(?:初|中|底|末)|后半月|前半月|次月/u.test(s))return false
 const residue=tokens.length?s.replace(tokens[0][0],''):s
 if(invalidPeriod.test(residue))return false
 const band=timeBand[parts[0]]
 if(literal||relative){
  const date=dayOfMonth(literal?literal[2]:relative[1])
  if(date!==null&&date!=='last'&&!(date>=1&&date<=31))return false
  if(relative)return {monthsPrior:relative[0].startsWith('上')?1:0,date,back:62,band}
  const month=number(literal[1])
  if(!(month>=1&&month<=12))return false
  return {month,date,back:178,band}
 }
 if(week)return {weeksPrior:week[1]==='上'?1:0,weekday:'一二三四五六'.indexOf(week[2])<0?6:'一二三四五六'.indexOf(week[2]),back:14,band}
 if(zero)return parts.length?false:{back:0,band:[0,6]}
 if(!dates.length&&!parts.length)return null
 const d=dates[0]||''
 return {implicit:!d,back:d==='大前天'?3:d==='前天'?2:/^昨/u.test(d)?1:0,band}
}
export function samePeriod(ts,at,period){
 if(period==null)return true
 if(period===false||!Number.isSafeInteger(ts)||!Number.isSafeInteger(at)||ts>at||at-ts>180*day)return false
 const wanted=civilDate(at),actual=civilDate(ts),hours=actual.getHours()
 if(period.band&&(hours<period.band[0]||hours>=period.band[1]))return false
 if(period.month||period.monthsPrior!=null){
  if(period.monthsPrior!=null){
   const month=d=>12*d.getFullYear()+d.getMonth()
   if(month(wanted)-month(actual)!==period.monthsPrior)return false
  }else if(actual.getMonth()+1!==period.month)return false
  if(period.date==='last'){
   actual.setDate(actual.getDate()+1)
   return actual.getDate()===1
  }
  return period.date==null||actual.getDate()===period.date
 }
 if(period.weeksPrior!=null){
  wanted.setDate(wanted.getDate()-(wanted.getDay()+6)%7-period.weeksPrior*7+period.weekday)
 }else wanted.setDate(wanted.getDate()-period.back)
 return wanted.toDateString()===actual.toDateString()
}
function dissect(q){
 const parts=[...q.matchAll(quoted)]
 const s=norm(q.replace(quoted,''))
 const cue=norm(parts[0]?.[1])
 return {s,cue,invalid:parts.length>1||parts.length&&cue.length<2||/[“”「」『』"‘’]/u.test(q.replace(quoted,''))}
}
const unsupported={type:'unclear',span:180*day}
export function transcriptIntent(q,prior){
 if(typeof q!=='string'||!q.trim()||q.length>200)return
 const {s,cue,invalid}=dissect(q)
 const mine=myWords.test(s),their=response.test(s),story=calendar(s)
 const history=when.test(s)||!!story||!!cue||second.test(s)||/回合|回话之前|回答之前/u.test(s)
 const repeat=asking.test(s)||!!cue&&/重[看读温听]|翻回|找回|再对一下|给我看|重新看/u.test(s)||/还原|贴一下|原样贴|接了句|里面写|什么来着/u.test(s)
 if(audience.test(s)||instruction.test(s)){
  if(prior||repeat&&(mine||their)&&history&&hasMessage.test(s))return unsupported
  return
 }
 // Keep narrowly specified subject questions with the fact resolver.
 const factual=/(?:爱喝|喝哪|喜欢|口味|偏好|叫我|称呼|安排|计划|愿望|几斤|多重|几点|什么时候|吃什么|什么颜色|哪门|考什么|去哪里|哪种语言)/u.test(s)
 if(!prior&&factual&&!cue&&!/原文|原话|原句|复述|重念|再读/u.test(s))return
 if(!prior&&!repeat&&!/写的分别|分别写|一条一条|再给我读|下一轮又|先后|分别是|各自|各是什么/u.test(s))return
 if(prior?.type==='promise'&&(invalid||story===false||cue))return unsupported
 let type=prior?.type
 // Locate the owner of the words, not the most recent pronoun. "You"
 // inside the time reference or as a recipient is not the speaker.
 if(!cue&&!story&&!invalid&&!/第[一二三四五]|倒数|另外|上上|两[轮句条次]|提到|关于|里面有|那件/u.test(s)){
  if(/(?:轮到)?你(?:回答|回复|回话)(?:以|之)?前我(?:都|又)?(?:发|说|写|讲|打)|我刚(?:才|刚)?(?:发|说|讲|写)给你(?:的)?那[一条句]|(?:上|前)一?回合我(?:说|发|讲|问|打|写)/u.test(s))type='own'
  else if(/我.{0,7}(?:说完|发完|讲完|问完).{0,3}你(?:回了|答了|接了|说了)|你(?:刚才|刚刚?|最近一[回次]|上回)(?:怎么跟我说|回过我|回我的|回给我|接了)/u.test(s))type='reply'
 }
 if(cue&&!invalid&&/(?:那[段条句话]|我.{0,8}(?:那[段条句]|消息|说|发|提到|讲|写)).{0,22}你.{0,14}(?:回复|答复|回答|回应|回我)|你.{0,12}(?:给我|对我|当时).{0,6}(?:回复|回答|答复).{0,10}我(?:的|那|发|写)/u.test(s))type='reply'
 if(!cue&&!story&&!invalid&&/你(?:的)?上[一1]?[条句轮](?:和|跟|以及|与)上上[一1]?[条句轮]/u.test(s)&&/(?:答我|回我|回答|回复|说的)/u.test(s))return {type:'double',cue:'',ordinal:0,span:180*day}
 if(!type&&/我刚(?:刚|才)?.{0,4}(?:发|打|写).{0,10}那句话|前一条我发的/u.test(s)&&repeat)type='own'
 if(!type&&dual.test(s)&&/你.{0,20}(?:怎么回我|回我的|回我那|回的|回我)|先是怎么回/u.test(s))type='double'
 if(!type){
  if(!history&&!hasMessage.test(s)&&!dual.test(s))return
  if((their||/怎么回我|你最后回/u.test(s))&&dual.test(s)&&!second.test(s))type='double'
  else if(their&&history||their&&hasMessage.test(s))type='reply'
  else if(mine&&(history||hasMessage.test(s))&&
    (hasMessage.test(s)||cue||/(?:发|写|打|讲|问|说|提).{0,6}(?:什么|啥|怎么)|(?:怎么).{0,7}(?:发|写|打|讲|问|说|提)|复述|重说/u.test(s)))type='own'
  else return
 }
 if(type==='reply'&&!cue&&dual.test(s)&&/先是|再往前一轮|下一轮又|前一条.{1,18}后一条/u.test(s))type='double'
 if(type==='double'&&second.test(s)&&!/(?:[两2]条|两轮|两次|分别|各自)/u.test(s))type='reply'
 if(invalid||story===false||second.test(s)&&type==='double'||/我.{0,5}怎么回[复答]?你|我.{0,4}回你的/u.test(s))return unsupported
 if(type==='own'&&their&&cue&&/答复|回答|回应|回复|回我|回了我/u.test(s))type='reply'
 if(type==='own'&&their&&/分别|各自|还有你|我和你|我跟你都/u.test(s))return unsupported
 const ordinal=second.test(s)?(/算这次|当这次|是这次/u.test(s)&&/上上/u.test(s)?2:1):0
 const span=story?(story.back+2)*day:recent.test(s)?30*minute:prior?.span??180*day
 // A quoted expression can occur many times. Resolve it only when
 // the speaker explicitly chooses the first or last occurrence.
 const first=!!cue&&/第一次|第一回|头一次|头一回|首次|最初那次|最早那次|最早一[次回条句]/u.test(s)
 const last=!!cue&&/最后一[次回条句]|最近一[次回条句]|最晚一[次回条句]|最后那[次回条句]/u.test(s)
 if(first&&last||(first||last)&&(ordinal||type==='double'||type==='promise'))return unsupported
 const edge=first?'first':last?'last':undefined
 const unique=!!story&&!edge&&!newest.test(s)&&!ordinal&&type!=='double'
 const targetQuestion=!!cue&&/(?:我(?:之前|以前|刚才|刚刚|最后|曾经|上次)?(?:向你|曾|跟你|当时)?问|问了|问的|问题|提问|问句|上一条|上一句|刚才|最近一|最后一)/u.test(s)
 return {...prior,type,cue,span,period:story,ordinal,unique,latest:newest.test(s),edge,
  targetQuestion:targetQuestion&&!(edge&&/说|讲|提到|聊到/u.test(s)&&!/问过|问你|问的|我.*问/u.test(s))}
}
// Accept a compact clarification only after a real recall turn. Never interpret a lone unrelated sentence as a cue.
export function clarification(q){
 if(typeof q!=='string'||q.length>60)return
 const {s,cue,invalid}=dissect(q)
 if(invalid||audience.test(s)||instruction.test(s)||/[?？]|取消|算了|不对|说错|换个|不(?:是|用|要)|然后|继续|再说|现在|改口|其实|作废|我现在/u.test(q))return
 const period=calendar(s)
 if(period===false)return
 const raw=cue||norm(/^(?:我(?:说|指|问)的是|指的是|就是|关键词(?:是)?|线索(?:是)?|带|有|含有)[，,：:\s]*([\p{L}\p{N}+#]{2,18}?)(?:那(?:一)?[条句次轮段]|的那条|的那句|那[件回事]|那一个|那个)?[啊呀啦呢。！!\s]*$/u.exec(q)?.[1])
 const rest=stripCivilTime(s).replace(/\s+/gu,'').replace(/^(?:我(?:指|说|问)的是|关键词是|线索是|关键词|线索|就是|带有|带|有|含|提到|说到|说|关于|包含|提过|提|是)/u,'')
 if(period&&!raw&&!/^(?:的|那|那件事|的?那?[一1]?[次回轮段句条件个]|的时候|那会儿|的那个)[呀啊呢啦]?$/u.test(rest)&&rest)return
 if(cue&&!/^(?:的|里面有|的?那?[一1]?[条次回句段轮件个]|的?那件事|那个|那件|这个|这句|那一句话|的?那句话|开头的那句|这几个字|这个词|的那个|那个词)?[呢呀啊啦]?$/u.test(rest))return
 if(!period&&!raw||raw.length>26||raw&&raw.length<2)return
 return {cue:period&&calendar(raw)?'':raw,period}
}
export const acknowledgment=s=>/^(?:嗯+|唔+|哦+|噢+|哈{2,}|嘻{2,}|嘿{2,}|谢谢你?|谢啦|收到|了解了?|懂了|原来如此|明白了?|知道了|好嘞|好哒|辛苦了)[呀啊啦哦呢！!。，,~～\s]*$/u.test(s)

