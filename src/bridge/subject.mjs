// Interpret the question, then choose a dated utterance by its author.
// Avoid generating values: all visible words come from the selected event.
import {projectScope} from './request-scope.mjs'
import {planned,replacement,dayCoordinates,calendarEdit,nextDayIntention} from './plan-status.mjs'
import {civilDate} from '../civil-time.js'
import {drinkChange,temporary} from '../trial-evidence.js'
import {evidenceType} from './turn.mjs'
import {avoidCallback} from './daily.mjs'
import {work} from './continuity.mjs'
export const norm=t=>String(t??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]/gu,'')
export const body=e=>e.groupBody??e.text
const ask=/什么|啥|怎么|哪|谁|多少|几[点号次天]|来着|[?？]|叫我|喊我|记得|照旧/u
const aboutOther=/(?:他|她|你们|别人|同学|同事|朋友|群友|大家)(?:家|们|的|要|喜欢|说|想|上次|之前)|你(?:最喜欢|喜欢|爱喝)|你家|帮(?:忙|我)|提醒我|建议|推荐|查询天气|查一下/u
const unsafe=/[?？]|(?:说|表示|讲|提到|原话|告诉我|回复|解释|问道)[：:,，]|(?:哥哥|姐姐|弟弟|妹妹|家人|店员|客户|同桌).{0,3}(?:说|问|提到|表示)|我朋友|我同学|我同事|我爸|我妈|我哥|我姐|朋友家|别人家|转述|引用|听说|据说|开玩笑|代发|比如|举例|不是我|^你|^他|^她|^如果/u
export const statement=t=>!unsafe.test(t)&&!evidenceType(t)&&!avoidCallback(t)&&!work(t)
const update=/^(?:我)?(?:改主意了|改口了?|改变主意了|刚才说错了|说错了|纠正一下|更正一下|更正)[，,：:\s]+(?:我)?/u
const tea=/茶|乌龙|普洱|龙井|铁观音|大红袍|碧螺春|岩韵|单丛|毛尖|寿眉|白毫银针/u
const drink=t=>drinkChange(t)||(/^我(?:现在|平时|以后|一直)?(?:最|更|比较)?(?:喜欢喝|爱喝|改喝|改成喝|换成喝|不再喝|不喝|只喝)([\p{L}]{1,16})[。！!]*$/u.exec(t.replace(update,'我'))||[])[1]
const pet='猫咪|小猫|猫|小狗|狗狗|狗|兔子|仓鼠|鹦鹉|乌龟|宠物|毛孩子'
const petName=new RegExp('我(?:家|养的|的)(?:那只|那条)?('+pet+')(?:的名字是|名字叫|叫做|叫|名叫)([\\p{L}\\p{N}]{1,10}?)(?:[，,。！!]|$)','u')
const species=s=>s.replace(/小|咪|狗(?=狗)/gu,'')
const animal=new RegExp(pet,'u')
const code=/\b(?:typescript|javascript|python|java|rust|golang|kotlin|swift|c[+#]{1,2}|csharp|scala|ruby|lua|perl|php|dart|go|c|r)\b|编程|语言/iu
const spans=t=>new Set(norm(t).match(/[\p{L}\p{N}]/gu)?.flatMap((c,i,a)=>i?[a[i-1]+c]:[])||[])
const generic=new Set('什么 之前 以前 我们 了什 上次 喜欢 最喜 我最 我家 我以 我说 那个 怎么 还记 记得 那件 当时 说过 这个 一起 叫什 我在 那次 那个 之前 说的 的是 那个 说了 那会 事情 我的'.split(' '))
function affinity(t,q){
 const tokens=spans(t)
 return [...spans(q)].filter(x=>tokens.has(x)&&!generic.has(x)).length
}
const stripVerb=t=>t.replace(/(?:了|过|的|着|到|走|掉|完|好|一下|昨天|今天|我家|毛孩子|小猫|小狗|上次|上回|什么|啥|怎么|哪个|哪种|来着|我之前|我以前|我说过|我说的|我刚才)/gu,'')
const alias=t=>t.normalize('NFKC').toLowerCase().replace(/周未|礼拜末/gu,'周末')
 .replace(/(?:每个?)?礼拜|星期/gu,'周').replace(/gateway/gu,'网关').replace(/顺走|偷走|偷拿/gu,'偷')
const activity=t=>/偷|吃|抓|叼|咬|捡|带回|藏|拿|碰|跑去|撕|打翻|弄坏|喜欢/u.exec(alias(t))?.[0]
const no={isolate:true,kind:'uncertain',hint:'没有唯一可核验的本人原话，请对方补充线索。'}
// If a lookup names a class, "a drink" is insufficient evidence. Preserve
// the selected time first. A class must never silently resurrect a prior value.
function classFits(q,event){
 const s=q.normalize('NFKC').replace(/\s+/gu,'')
 // "哪种" is complete by itself. Only a noun after the complete
 // interrogative (or the category just before it) is a constraint.
 const normalized=s.replace(/(喝(?:茶|咖啡|饮料|饮品))(?:的)?(?:偏好|喜欢|最爱|偏爱|一般喝|比较喜欢)(?:是)?(哪一?种|哪一?款|什么|啥)/gu,(_,d,t)=>'喝'+t+d.slice(1))
 const part=/(?:什么|哪一?(?:种|款|个|杯|样|类)?|啥)(?:样的|牌子的|口味的)?([\p{L}\p{N}]*)/u.exec(normalized)
 if(!part)return true
 const tail=part[1].replace(/(?:更|最)?(?:合|符合|适合|对)(?:我|自己).*$|来着.*$|你(?:还)?记得.*$|[了吗呢啊呀嘛啦吧哦哇]+$/gu,'')
 const prep=/(?:爱喝|喜欢喝|偏爱喝|改喝|换成喝|喝)(?:的|得)?([\p{L}\p{N}]{1,8}?)(?:是|叫|选|为|属于)?$/u.exec(s.slice(0,part.index))?.[1]
 const cls=(tail||(/(?:你|我|挑|找|以前|曾经|说过|记得|觉得|想|换|改|爱|喜欢|喝)|^(?:是|的|的是|了|的那种|的那杯|哪|的那款|的东西|的那一种)$/u.test(prep||'')?'':prep)||'').replace(/^(?:那|这)(?:一)?[种款杯个类]/u,'')
 if(!cls||/^(?:喝的|好喝的|东西|饮料|饮品|口味|口味的|类型|味道|来着|时候|名字)$/u.test(cls))return true
 const selected=drink(body(event))
 const word=typeof selected==='string'?selected:selected?.value
 if(!word)return false
 if(cls==='茶')return tea.test(word)
 if(cls==='咖啡')return /咖啡|拿铁|美式|卡布奇诺|摩卡/u.test(word)
 return norm(word).includes(cls)
}
// Fail closed on unverified references, conditional reports and role swaps.
// These are roles relative to the named pet, not a bag of matching words.
function petRole(text,name,verb){
 const s=alias(text),v=s.indexOf(verb)
 if(v<0||s.lastIndexOf(verb)!==v||s.split(name).length!==2)return null
 const i=s.indexOf(name)
 const left=s.slice(0,v),right=s.slice(v+verb.length)
 if(/不|没|差点|假如|可能|要是|似乎|应该|据说|好像|快要|打算|准备|想让|我猜|并非|听.{0,4}说/u.test(left))return null
 if(i<v){
  const before=left.slice(0,i),between=left.slice(i+name.length)
  if(/被|让|给/u.test(between))return /被|让/u.test(between)?'affected':null
  if(/(?:把|给|将)$/u.test(before))return 'affected'
  if(/[另别]一|或者|和|跟|以及/u.test(between))return null
  if(/^(?:刚刚|刚才|刚|今天|昨天|又|也|之前|前天|居然|一下子|总是|昨晚|后来|偷偷|上次|那天|还|已经|特别|最|了|就|先|又一次|当时|那次|[，,]){0,5}(?:把[\p{L}\p{N}]{1,10})?$/u.test(between))
   return 'actor'
 }else if(/^(?:了|过|到|走|住|伤|坏|着|掉|的|的是|过的|一下){0,4}$/u.test(right.slice(0,right.indexOf(name))))return 'affected'
 return null
}
export function subjectIntent(raw){
 const q=alias(raw)
 if(q.length>100||aboutOther.test(q)||work(q)||avoidCallback(q))return
 if(!ask.test(q)){
  if(/^(?:我)?(?:又|还是|再次).{0,9}(?:手心出汗|紧张|忐忑|心慌|怕搞砸)/u.test(q))
   return {kind:'feeling',implicit:true,match:t=>/我.{1,42}(?:紧张|焦虑|担心|害怕|忐忑)/u.test(t)}
  return
 }
 if(/(?:喝|饮料|饮品|口味|那杯|老样子|点单|(?:茶|咖啡).{0,30}(?:喜欢|偏爱|偏好))/u.test(q)&&
    /喜欢|喜好|偏好|偏爱|改[口喝]|爱喝|口味|喝[什么啥哪]|哪种|哪一款|照旧|那杯|老样子|点单/u.test(q)&&
    !/今天想|明天|谁|建议|配什么|多少钱|想试|\d月|几月|几杯|不想|想要|喝了/u.test(q)&&(!/想喝/u.test(q)||/(?:以前|从前|原来|早先|之前).{0,6}问.{0,10}想喝.{0,16}(?:喜欢|爱喝|偏好)/u.test(q)))
   return {kind:'drink',match:t=>!temporary(t)&&!!drink(t),current:true}
 if(/(?:叫我|喊我|称呼我|怎么称呼|怎么叫我|给我起|我的昵称|我的称呼)/u.test(q)&&/我|老规矩/u.test(q))
   return {kind:'address',match:t=>/^(?:我希望你|以后|今后|往后|从今以后|请|记得|麻烦|你|就|不要|别再|别|不用|还是|可以|都|再|，|,){0,8}(?:叫我|喊我|称呼我)[\p{L}\p{N}]{1,16}/u.test(t),current:true}
 if(animal.test(q)&&/名字|叫什么|叫啥|叫的什么|怎么称呼/u.test(q))
   return {kind:'pet',match:t=>{const m=petName.exec(t);return m&&(/毛孩子|宠物/u.test(q)||species(m[1])===species(q.match(animal)[0]))}}
 if(/(?:什么|啥|哪|怎么|谁)/u.test(q)&&activity(q)&&!/(?:今天|今晚|明天|昨天).{0,5}吃|想吃/u.test(q)&&
    (animal.test(q)||/偷|叼|打翻|撕|咬|弄坏/u.test(q)))
   return {kind:'animal',match:t=>activity(t)===activity(q)}
 if(/我.{0,12}(?:喜欢|偏爱|最爱).{0,6}(?:什么|哪种|啥|哪个)/u.test(q)){
   const term=/(花|树|颜色|运动|水果|季节|乐器|电影|书|歌|游戏|动物)/u.exec(q)?.[1]
   const family={花:/山茶|玫瑰|百合|郁金香|绣球|月季|海棠|向日葵|紫藤|风信子|蔷薇|茉莉|牡丹|芍药|风铃|雏菊|樱花|水仙|鸢尾|丁香|兰花|康乃馨|满天星|花$/u,
    颜色:/[红橙黄绿青蓝紫黑白灰粉棕金桃]色|纯白|天蓝|鹅黄|墨绿|浅紫|深蓝/u,
    水果:/苹果|葡萄|荔枝|香蕉|樱桃|蜜桃|西瓜|杨梅|柿子|芒果|哈密瓜|草莓|橘子|菠萝|柚子|菠萝蜜/u}
   if(term)return {kind:'taste',match:t=>/^我.{0,8}(?:喜欢|偏爱|最爱|讨厌)/u.test(t)&&
    !/喜欢喝|爱喝|喜欢吃.*味道/u.test(t)&&(family[term]?.test(t)||t.includes(term)),current:true}
 }
 if(/我.{0,5}(?:今天|今日|今晚|这会儿|明天).{0,8}(?:做|干|要忙|安排|任务|计划)/u.test(q)){
   const date=/(今晚|明天)/u.exec(q)?.[0]||'今天'
   return {kind:'plan',date,match:planned}
 }
 if(/我.+(?:考试|考[的个啥哪]|考什么|哪门考)|我.{0,5}考(?:试|的|啥|哪|什么)/u.test(q))
   return {kind:'exam',match:t=>/我.{0,20}(?:要考|考试|参加.{1,10}考|备考|报考)/u.test(t)}
 if(/我.{0,6}(?:每|固定|经常|平时).{0,12}(?:练|学|做|去|玩|干|运动)/u.test(q)){
   const when=/周[一二三四五六日天]/u.exec(q)?.[0]
   return {kind:'habit',match:t=>/我.{0,5}(?:每|固定|经常|平时|都会)/u.test(t)&&(!when||alias(t).includes(when))}
 }
 if(/(?:什么|啥|哪种|哪个).{0,5}(?:语言|敲|开发|编写|写的)|用.{0,6}(?:写|编程|开发).{0,5}(?:什么|啥|哪种)/u.test(q))
   return {kind:'language',match:t=>code.test(t)&&/用|写|开发|代码|实现|语言/u.test(t),anchor:true}
 if(/还(?:差|缺|剩)|没(?:做|写|弄)完|进度.*(?:哪|什么|多少)/u.test(q)){
   const vague=/^(?:上次|上回|之前|那个|那次|我|项目|之前我){1,4}还(?:差|缺|剩)/u.test(q)
   if(vague||/项目|功能|版本|没[做写弄]完/u.test(q))return {kind:'progress',match:t=>/还[差缺剩]|没[做写弄]完|尚未|未完成|进度/u.test(t),anchor:!vague}
 }
 if(/我|之前|来着|上次|原来|记得|那个|地儿|准备|打算/u.test(q)&&/(?:我|周末|假期|放假).{0,12}(?:旅行|出游|旅游|去哪里|去哪|去玩|出去耍|地儿|景点)/u.test(q))
   return {kind:'trip',match:t=>/我.{0,15}(?:去|打算|准备|旅行|旅游)/u.test(t)&&/旅行|出游|游玩|去玩|度假|周末|旅游/u.test(alias(t)),anchor:/周末|假期|放假/u.test(q)}
 if(/我.*(?:为什么|为啥|因为什么).*(?:紧张|焦虑|担心|害怕|兴奋|开心)/u.test(q))
   return {kind:'feeling',match:t=>/我.{1,42}(?:紧张|焦虑|担心|害怕|兴奋|开心|忐忑)/u.test(t)}
 if(/(?:我们|咱们|咱俩|一起).{0,20}(?:取|起|叫|命名).{0,10}(?:名|什么|啥)/u.test(q))
   return {kind:'naming',match:t=>/我们|一起|咱俩|咱们/u.test(t)&&/起名|取名|叫作|命名|取了个名|叫做/u.test(t)}
}

export const earliest=q=>/最早|最初|最开始|一开始|头一回|第一回|头一次|最先/u.test(q)
export function historyMode(q){
 if(/(?:改成|换成|换到|改为|变成)(?:了|现在|我)?(?:喜欢|爱喝|更爱|喝)|(?:改过|换过|改了|换了)(?:口味|喜好|偏好).{0,8}(?:后来|现在|如今|改成|换成)/u.test(q)&&!/之前的|以前的|原来|最开始/u.test(q))return false
 if(/改(?:口|了|过|完|成|喝|主意|变)?(?:以|之)?后.{0,8}(?:现在|喜欢|爱喝|哪种|是什么)|现在(?:最|更|才)?(?:爱喝|喜欢|喝的|的口味)|后来(?:我)?(?:改成|改喝|换成|喜欢|爱喝)/u.test(q))return false
 return earliest(q)||/(?:从前|早先|早前|曾经|以前|那会儿?|当初).{0,22}(?:最爱|爱喝|喜欢|偏好|偏爱|喜好|喝的)|还没(?:有)?(?:换|改)(?:口味|喜好|主意|偏好)|(?:改口|改主意|更改|改变主意|换口味|改喝|换了|改成)(?:以|之)?前|原来|原先|起初|一开头|(?:以前|之前|先前).{0,5}(?:最|喜欢|喝|爱喝|偏爱|口味)|后来才改/u.test(q)
}
function choosePlan(spec,rows,usable,at,allowCarry=true){
 const when=spec.date
 const wanted=civilDate(at)
 if(when==='明天')wanted.setDate(wanted.getDate()+1)
 const missing={...no,schedule:{when}}
 const span=3*3600000
 let lookups=0,carry=null,extraProof=[]
 let current=null,anchors=[],ambiguous=false,suggestion=false,task='',suspended=null
 for(const e of rows.slice().reverse()){
  if(e.at>=at||at-e.at>3*86400000)continue
  const words=body(e)
  const days=words.match(/昨天|昨日|前天|后天|明天|明日|明早|明晚|今天|今日|今早|今晚|这会儿/gu)||[]
  if(allowCarry&&/明[天日早晚]/u.test(words)&&/(?:再|接着|继续|顺延|延到|延期到|改到|改为|改成|推迟|挪到|挪至|推到|留到|移到|放到|改在|照常)/u.test(words)&&
    !/再说|再看|再决定|再考虑/u.test(words)&&statement(words)){
   const actual=civilDate(e.at);actual.setDate(actual.getDate()+1)
   if(actual.toDateString()===wanted.toDateString()){
    // At most one carry and one predecessor. No recursive chaining of
    // "tomorrow", no materialization of a new statement by the speaker.
    if(++lookups>4)return missing
    const prior=choosePlan({...spec,date:'今天'},rows,usable,e.at,false)
    const dep=prior.rows?.[0]
    if(dep&&e.at-dep.at>0&&e.at-dep.at<=span&&!prior.schedule.pending&&
       nextDayIntention(words,prior.schedule.task,e.at,at,when)){
     if(!usable(e)||current||ambiguous)return missing
     task=prior.schedule.task;current=e;carry=dep;extraProof=prior.proof
     suspended=null;suggestion=false;anchors=[dep]
     continue
    }
   }
  }
  const edit=calendarEdit(words,task||suspended?.task,e.at,at,when)
  if(current&&e.at===current.at&&edit)return missing
  if(edit?.kind==='pending'&&current){suggestion=e;continue}
  if(edit?.kind==='stop'&&current){
   suspended=ambiguous||!usable(e)?null:{task,at:e.at,proof:[...anchors,current,e]}
   current=null;carry=null;anchors=[];suggestion=false;task=''
   continue
  }
  if(edit?.kind==='time'&&current&&statement(words)){
   if(!usable(e)||ambiguous||(!days.length&&e.at-current.at>span))return missing
   anchors.push(current)
   // An updated time can cite the original object but must never
   // retain its superseded clock as the current appointment.
   carry=carry||current;current=e;suggestion=false;suspended=null
   continue
  }
  if(edit?.kind==='switch'&&current&&statement(words)){
   if(!usable(e)||ambiguous||(!days.length&&e.at-current.at>span))return missing
   anchors.push(current)
   current=e;carry=null;task=edit.task;suggestion=false;suspended=null
   continue
  }
  if(edit?.kind==='resume'&&!current&&suspended&&!days.length&&statement(words)){
   // Relative reaffirmations require the old subject, its date and
   // its withdrawal. Recalling any of the three invalidates this result.
   if(e.at<=suspended.at||e.at-suspended.at>span||!usable(e)||ambiguous)return missing
   task=suspended.task;anchors=suspended.proof;current=e;suspended=null;suggestion=false
   continue
  }
  if(days.length!==1||/昨天|昨日|前天|后天/u.test(days[0])||!spec.match(words)||!statement(words))continue
  const target=civilDate(e.at)
  if(/^明/u.test(days[0]))target.setDate(target.getDate()+1)
  if(target.toDateString()!==wanted.toDateString())continue
  if(when==='今晚'&&!/今晚|明晚|晚上/u.test(words))continue
  if(current&&e.at===current.at)return missing
  if(current&&norm(words)!==norm(body(current))&&!/重新决定|决定重新|改成|改为|改回|改变主意|改主意|换成/u.test(words))ambiguous=true
  if(!current||!ambiguous)anchors=[]
  current=e;carry=null;extraProof=[];task=replacement(words)||words;suggestion=false;suspended=null
 }
 if(!current||ambiguous||!usable(current)||anchors.some(e=>!usable(e)))return missing
 if(suggestion){
   if(!usable(suggestion))return missing
   anchors.push(suggestion)
 }
 return {rows:carry?[carry,current]:[current],schedule:{when,task,source:body(current),pending:!!suggestion,coordinates:dayCoordinates(at,when)},
   proof:[...extraProof,...anchors.map(e=>[e.id,e.at,e.version])],
   hint:(carry?'前一条说明原任务，后一条明确调整时间。以变更后的日期或时刻为准。':'这是一条本人当时的计划。')+
    '原话中的相对日期以发言当天为准，计划日期对应提问中的'+when+'。未核实是否完成，不推定已完成或仍未完成。'+
    (suggestion?'之后出现变更建议，尚无确定结果。只陈述已核实的原计划。':'')}
}
export function chooseFact(spec,raw,rows,usable,at){
 const q=alias(raw),kind=spec.kind
 if(kind==='plan')return choosePlan(spec,rows,usable,at)
 let matches=rows.filter(e=>statement(body(e))&&spec.match(body(e)))
 const dated=kind==='drink'&&/昨天|昨日|前天|上周|上个月|上月|去年|上年|[0-9一二三四五六七八九十][月日号]/u.test(q)
 const earlier=historyMode(q)
 if(dated){
  if(!/昨天|昨日|前天/u.test(q))return no
  const date=civilDate(at);date.setDate(date.getDate()-(/前天/u.test(q)?2:1))
  matches=matches.filter(e=>civilDate(e.at).toDateString()===date.toDateString())
  if(!matches.length)return no
 }
 if(kind==='animal'){
  // Resolve an explicit name or a unique same-owner alias before an action.
  const companions=rows.filter(e=>petName.test(body(e))&&statement(body(e)))
  const companionsByName=companions.map(e=>{
   const [,kind,name]=petName.exec(body(e))
   return {e,name,kind:species(kind)}
  })
  const value=q.match(animal)?.[0]
  const kinds=companionsByName.filter(x=>!value||/毛孩子|宠物/u.test(value)||x.kind===species(value))
  const names=new Set(kinds.map(x=>x.name))
  const named=[...new Set(companionsByName.map(x=>x.name))].filter(x=>q.includes(x))
  const name=named.length===1?named[0]:!named.length&&value&&names.size===1?[...names][0]:null
  if(!name||!names.has(name)||new Set(companionsByName.filter(x=>x.name===name).map(x=>x.kind)).size!==1)return no
  const source=kinds.find(x=>x.name===name)?.e,verb=activity(q)
  if(!usable(source)||!verb||/不|没|假如|可能|应该|如果|传说|想让/u.test(q))return no
  const subject=named.length?name:value
  if(!subject)return no
  const p=q.indexOf(subject),v=q.indexOf(verb)
  if(p<0||v<0||q.indexOf(subject,p+subject.length)>=0)return no
  const wanted=p>v||/(?:被|让)/u.test(q.slice(p+subject.length,v))||/(?:把|将)(?:我(?:的|家))?$/u.test(q.slice(0,p))?'affected':'actor'
  matches=matches.filter(e=>e.at>=source.at&&petRole(body(e),name,verb)===wanted)
  if(matches.length!==1||!usable(matches[0]))return no
  return {rows:[...new Set([source,matches[0]])]}
 }
 // A completed or abandoned item cannot be reported as pending.
 // For a named project, do not rank states from other projects by
 // generic words such as "project" or "language".
 if(kind==='progress'||kind==='language'){
  const scope=projectScope(raw)
  if(scope?.conflict)return no
  if(scope){
   matches=matches.filter(e=>scope.accepts(body(e)))
   if(!matches.length)return no
  }
  if(!earlier&&matches.length){
   const latest=matches[0]
   const updates=rows.filter(x=>x.at>latest.at&&(!scope||scope.accepts(body(x))||
    /^(?:我|这个|那个|先|刚才|刚刚)?(?:改用|改成|作废|已经|已做完|更正|改口|取消|失效|不做|算了)/u.test(body(x))))
   if(updates.some(x=>/全部完成|已经完成|已[经做]?(?:做完|完工|完成|交付|结束|收尾|结项|失效|取消|过期)|完成了|已过期|过期了|作废|不再|失效|只(?:差|需|剩)|改成|换用|更正|改用|取消|搞定|暂停|终止|已结项|撤销|不用了/u.test(body(x))))return no
   if(kind==='language'&&scope&&/转为|用回|改用|换成|改成|更正|纠正|转用|现在用|目前用|换用/u.test(body(latest))&&
      !/计划|准备|考虑|打算|不想|不会|没有|想用|想换|拟定|可能|先试/u.test(body(latest))){
    if(!usable(latest)||matches.some(x=>x!==latest&&x.at===latest.at))return no
    return {rows:[latest]}
   }
   if(kind==='progress'&&scope&&matches.length>1&&/目前|现在|最新|还差|还剩|还缺/u.test(q)&&
      /目前|现在|最新|只剩下|只差|就差|就剩|刚才/u.test(body(latest))){
    if(!usable(latest)||matches.some(x=>x!==latest&&x.at===latest.at))return no
    return {rows:[latest]}
   }
  }
 }
 if((kind==='language'||kind==='progress')&&projectScope(raw)){
   if(!matches.length)return no
 }else if(kind==='language'||kind==='progress'||kind==='trip'||kind==='habit'||kind==='naming'){
   const score=e=>affinity(stripVerb(alias(body(e))),stripVerb(q))
   const best=Math.max(0,...matches.map(score))
   if(spec.anchor&&!best)return
   if(best)matches=matches.filter(e=>score(e)===best)
 }
 if(!matches.length)return
 if(kind==='drink'){
  if(earlier&&matches.length===1&&/改口|改主意|更改|改变主意/u.test(q))return no

 }
 if(!spec.current&&new Set(matches.map(e=>norm(body(e)))).size>1)return no
 const pos=earlier&&spec.current&&matches.length>1?(earliest(q)?matches.length-1:1):0
 const e=matches[pos]
 if(kind==='drink'&&e&&!classFits(q,e))return no
 if(!usable(e)||matches.some(other=>other!==e&&other.at===e.at))return no
 const newer=rows.filter(x=>x.at>e.at&&!matches.includes(x)&&(!dated||civilDate(x.at).toDateString()===civilDate(e.at).toDateString()))
 if(newer.some(x=>/说错|弄错|改口|不对[，,]|更正|改主意|不再|不要再|不喜欢|记错|取消|作废|改名/u.test(body(x))))return no
 return {rows:[e],past:earlier||dated}
}
