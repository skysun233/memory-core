// Explicit bounds and exact repetitions, in the speaker's own transcript.
// Anchor turns help order the search but are never rendered as the answer.
import {body} from './subject.mjs'
import {asksQuestion} from './request-scope.mjs'
import {extractQualifiers,resolveQualifiers} from './evidence-qualifiers.mjs'
const clean=s=>s.normalize('NFKC').replace(/\s+/gu,'')
const plain=s=>clean(s).replace(/^(?:在|我|本人|那时|刚才|当时|我正式|宣布|喊|通知|发出|说过|说|讲|提到|提出|告诉大家|提醒大家|发了){0,5}/u,'').replace(/(?:之|那次|那句|那条|那会儿?)$/u,'')
const ord=s=>/^[1-9]$/u.test(s)?Number(s):'一二三四五六七八九'.indexOf(s)+1
const stop=/假设|扮演|编一|造句|重写|翻译|模拟|转述|代问|替我|替他|朋友说|不必|不用|他人|其他人|别再|不要查|建议改|举例/u
const prefix=/^(?:请|麻烦|请你|能不能|帮我|帮忙|回忆一下|找找|还记得|你还记得|你记得|能帮我|从|在){0,4}/u
export function anchoredQuery(raw){
 if(typeof raw!=='string'||raw.length<12||raw.length>175)return
 const s=clean(raw).replace(prefix,'')
 if(stop.test(s)||!/原话|原文|原句|回复|回答|怎么回|怎么答|哪一句|哪一条|怎么问|原样|怎么说/u.test(s))return
 const left=/^(.{2,24}?)(?:之后|以后)[,、。;]?(.{2,24}?)(?:之前|以前)(?:那段时间|这段时间|之间)?[,。;、](.{5,65})$/u.exec(s)
 if(left&&/我/u.test(left[0])){
  const a=plain(left[1]),b=plain(left[2])
  if(a.length<2||b.length<2||a.includes(b)||b.includes(a)||/[?]|你|他|她/u.test(a+b))return {type:'insufficient'}
  let cue=plain(left[3]).replace(/(?:的)?那(?:一|整)?[句条].*$/u,'').replace(/(?:的)?原[文话句].*$/u,'').trim()
  const unit=cue.match(/([张台盒件份套把支卷页根本碗位])数$/u)?.[1]
  if(unit)cue=cue.slice(0,-2)
  else cue=cue.replace(/(?:数量|总数|总量|件数|到底多少|有多少)$/u,'')
  if(cue.length<2||cue.length>35)return {type:'insufficient'}
  return {type:'range',a,b,cue,unit,role:/你.*(?:回|答)/u.test(left[3])?'reply':'own'}
 }
 const literal=[...s.matchAll(/[「“『"‘]([^」”』"’]{2,68})[」”』"’]/gu)]
 const outer=s.replace(/[「“『"‘]([^」”』"’]{2,68})[」”』"’]/gu,'◎')
 const orders=[...outer.matchAll(/第([一二三四五六七八九1-9])[回次遍]/gu)]
 if(literal.length===1&&orders.length===1&&/我(?:重复|连着|连续|一共|反复)?问/u.test(outer)&&
    /(?:那一|第.{1,2}|哪一)(?:遍|次|回)(?:提问|问|的)|你对我第/u.test(outer)&&
    !/上次|上周|昨|今天|前天|刚|倒数|之后|之前|以后|以前|从后|最近/u.test(outer)){
  return {type:'ordinal',cue:clean(literal[0][1]),n:ord(orders[0][1]),role:/你.*(?:答|回)|回复|答复/u.test(outer)?'reply':'own'}
 }
}
export function anchoredTurn(info,{records,replies,pair,usable}){
 if(!info||info.type==='insufficient'||records.length>240||!records.length||records.some(e=>!usable(e)))return
 const sorted=[...records].sort((a,b)=>a.at-b.at)
 if(sorted.some((e,i)=>i&&e.at===sorted[i-1].at))return
 const words=e=>clean(body(e))
 let pick,guard=[]
 if(info.type==='ordinal'){
  const hits=sorted.filter(e=>words(e).includes(info.cue))
  if(hits.length<info.n||hits.some(e=>!asksQuestion(words(e))||words(e)!==info.cue))return
  pick=hits[info.n-1]
  guard=hits
 }else if(info.type==='range'){
  const find=c=>sorted.filter(e=>words(e).includes(c)&&!/(?:[?]|并没|不是|听说|撤销|作废|假如|假设|如果|尚未|还没|不再|[「“『"‘])/u.test(words(e)))
  const open=find(info.a),close=find(info.b)
  if(open.length!==1||close.length!==1||open[0].at>=close[0].at)return
  const between=sorted.filter(e=>open[0].at<e.at&&e.at<close[0].at)
  const options=between.filter(e=>words(e).includes(info.cue))
  if(options.length!==1)return
  if(info.unit){
   const query=extractQualifiers('我说'+info.cue+'几'+info.unit+'?',{mode:'fact'})
   if(resolveQualifiers(query,options.map(body))!==0)return
  }
  pick=options[0];guard=[open[0],pick,close[0]]
 }
 if(!pick)return
 const events=[pick]
 if(info.role==='reply'){
  const answer=replies.filter(e=>e.replyTo===pick.id)
  if(answer.length!==1||pair(answer[0])!==pick)return
  events.push(answer[0])
 }
 return {events,role:info.role,proof:guard.map(e=>[e.id,e.at,e.version])}
}
