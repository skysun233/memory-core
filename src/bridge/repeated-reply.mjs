// A time of day or nearby remark can disambiguate repeated questions.
// Evidence comes from a single user, verified reply, and (if requested)
// the immediately preceding remark, never from a similarity search.
import {projectScope,disowned} from './request-scope.mjs'
import {civilDate} from '../civil-time.js'
import {norm,body,statement} from './subject.mjs'
import {audience,calendar,samePeriod,instruction} from './transcript.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
const clean=t=>norm(t).replace(/[呀啊吗呢嘛吧啦呀]+$/u,'')
const selected=/^(?:我|刚才我|当时我|我上次|昨天我|之前我|我之前)(?:只|当时)?(?:问过|问了|问)(?:你|了句|一句|句|你一句)?(.{2,35}?)(?:的?那句|那次|那轮|的时候|当时|昨天|今天|上次|前天|你.{0,4}(?:给|建议|回|选|怎么|答))/u
const preceding=/^(?:是|就|指)?(?:前面|之前|紧挨着)(?:我|我刚|刚|先)?(?:提起|提过|提到|说起|聊到|说过)([\p{Script=Han}\d]{2,12}?)(?:的)?那[次轮句条]/u
const excluded=/^(?:你问我|假设|如果|转述|据说|比如)|听说|谁说|别人|应该|能不能|试着|帮忙|改写|作废|撤回|问的是谁|上一条|第二次|第一个|最后一|最早|我自己说|先后|现在|最近|第一次|刚刚|刚才/u
const similar=t=>new Set(Array.from(t).slice(1).map((c,i)=>t[i]+c).filter(w=>!/哪种|什么|哪里|怎么样|一下|之前|怎么|你我|谁的/u.test(w)))
export function narrowedReply(prev,extra,mine,replies,pair,usable){
 const raw=body(prev),s=norm(raw),q=norm(extra.q)
 if(!raw||raw.length>100||!q||excluded.test(s)||avoidCallback(raw)||audience.test(s)||instruction.test(s)||
    !/你.{0,9}(?:答|回|推荐|提醒|选|建议|给)/u.test(s))return
 const term=preceding.exec(q)?.[1]
 const focus=extra.period
 if(!term&&!focus)return
 if(focus&&(!/发的|那个|那句|那条|那回|那会儿|那次|那轮|那一|给你的/u.test(q)||
    /今天和|明天|最后|改成|除了|不是|更正|之前的|更早/u.test(q)))return
 const quoted=[...raw.matchAll(/[“「『"]([^”」』"]{2,40})[”」』"]/gu)]
 const clause=selected.exec(s)?.[1]
 if(!clause||quoted.length>1)return
 const needle=quoted.length?clean(quoted[0][1]):clean(clause)
 if(needle.length<3)return
 const project=projectScope(s)
 if(project?.conflict)return false
 const topic=similar(needle)
 const when=calendar(s.replace(norm(quoted[0]?.[1]),''))
 if(when===false)return
 const all=mine.filter(e=>e.at<prev.at&&prev.at-e.at<=7*86400000)
 const hits=[],links=new Set()
 for(const [i,e] of all.entries()){
  const text=body(e),p=clean(text)
  if(!p||p.length>100||!/哪|什么|[?？]|怎么办|好不好|啥|怎么|几[个样种]/u.test(text))continue
  if(quoted.length?p!==needle:!needle.includes(p)&&!p.includes(needle)&&[...topic].filter(w=>p.includes(w)).length<2)continue
  if(!samePeriod(e.at,prev.at,when)||project&&!project.accepts(text))continue
  let before=term
  if(!before&&needle.endsWith(p)&&needle.length>=p.length+2)before=needle.slice(0,-p.length)
  let prevStatement
  if(before){
   prevStatement=all[i+1]
   if(!prevStatement||!usable(prevStatement)||e.at<=prevStatement.at||e.at-prevStatement.at>600000||
    !statement(body(prevStatement))||disowned(body(prevStatement),before))continue
  }
  const delivered=replies.filter(x=>x.replyTo===e.id)
  if(delivered.length!==1||pair(delivered[0])!==e||!usable(e)||!samePeriod(delivered[0].at,prev.at,when))return false
  links.add(p)
  const hour=civilDate(e.at).getHours()
  if(focus?.implicit&&focus.band){
   if(hour<focus.band[0]||hour>=focus.band[1])continue
  }else if(!samePeriod(e.at,extra.at,focus))continue
  if(evidenceType(delivered[0].text)||avoidCallback(text)||audience.test(text)||instruction.test(text))return false
  hits.push({e,reply:delivered[0],prevStatement})
 }
 if(hits.length!==1||links.size!==1)return false
 const {e,reply,prevStatement}=hits[0]
 return {events:[e,reply],proof:[prev.id,...(prevStatement?[prevStatement.id]:[])]}
}
