// Weak conversational context. A speaker may already have told us
// what would make today's outcome welcome. Record no derived sentiment.
import {compact,progressBarrier} from './progress-safety.mjs'
import {directReport} from './aside.mjs'
import {readStatedIntent,presentAssociation} from './association-intent.mjs'
const minute=60000
const tally=/^(?:(?:现在|今天|最后|这回|结果|就|刚才|刚刚|刚|刚去|刚看|刚查|这次|终于|居然|到现在|到最后|等了半天|原来|果然|还真是|后来|一看|一查|一数|刚才看|刚刚看|刚才查|刚刚查|总共|一共|总算|还真|还是|居然|竟然|才|只|连|也|已经|啊|哎|唉|[,。!~])){0,5}(?:有|来了?|剩下?|收到|等到|拿到|找到|抢到|得了|留了?|多了|少了|发来|出现了?|挑中|错了)?([零一二两三四五六七八九十几]+)(条|封|份|个|张|件|本|只|场|页|段|幅|种|次|家)(?:都|也|全|总算|就|还|都还)?(?:没(?:有|来|收到|等到|出现|剩|找着|拿到|找到)|没能等到|也没|没|不剩|来了?|有了?|剩下|收到了?|到手|就够了?|都在|搞定)?[啦呀吧呐嘛啊呢哦了哈诶哇,。!~…]*$/u
const result=/(?:终于|刚|原来|果然|还好|最后|总算|结果|直到|后来|这回|这下|这次|还是|现在|全程|好在|已经|真是|一下|才发现|没想到|一.{0,6}就|连.{1,10}都|了[。!,呀啦啊~]*$)/u
const skip=/(?:[?？]|的意思|比如|当成|另一个|这边有|有人|朋友|还是要|提醒|别说|发给|我没说|我说的是|原来是|试着|假如|假设|估计|大概|也许|不知|听说|据说|转告|通知我|计划|准备|打算|可能|明天|后天|下次|建议|办法|想要|记得|记住|换|算了|希望|假装|说过|转发|顺便|对了|怎么办|认错|想起)/u
const stop=new Set('我们你他她它在了没不的下点是以后去想个几次那一两多少做会也才没过好有得又怎么今天说我这还到又就很真之前时候等好像现在把给又样出来之前准备顺手自己事情什么已经总算终于就是上次着早后呢用看见知道这回也都吧')
function countReport(s){
 const x=compact(s)
 if(x.length<3||x.length>36||!/(?:来|有|到|剩|没|只|全|才|数量|少|多|找|了|就|总共|一共)/u.test(x))return
 if(/^(?:刚才|刚刚|今天|这回|结果|居然|最后|总共|才|就|只|还|总算){0,3}(?:来了|收到了?|剩下|找到了?)俩(?:啦|呀|哦|啊|了|[。!~]){0,3}$/u.test(x))return '个'
 return tally.exec(x)?.[2]
}
// A near miss or an absence is an observation, never proof of success.
// Only the stated-intention branch may relax this wording check. The
// original utterance must still pass all source, attribution and privacy gates.
function outcomeSurface(raw){
 const s=compact(raw)
 if(s.length<4||s.length>54||!/(?:还好|幸好|好在|这次|这回|刚才|终于|后来|总算|结果|最后|全程|居然)/u.test(s))return false
 const normalized=s.replace(/差一?点(?:儿)?(?=[\p{Script=Han}]{2})/gu,'')
  .replace(/((?:^我|[,。!]我|还好[,。]?我?|好在[,。]?我?|幸好[,。]?我?|结果我|这次我|这回我)(?:倒是|居然|全程|竟然|一直)?)没(?:有)?(?=[\p{Script=Han}]{2,6}(?:[,。!~]|$))/gu,'$1')
 return normalized!==s&&directReport(normalized)
}
// A bare update such as "two arrived" cannot establish a past wish,
// its beneficiary or the fulfillment of that wish.
export function acceptsCountWording(query,draft){
 if(draft==null||!countReport(query))return true
 if(typeof draft!=='string'||!draft.trim())return false
 return !compact(draft).split(/[,。;!]|(?:但是|可是|不过|而是|然而|其实)/u).some(s=>
    !s.includes('?')&&!/(?:没法|无法|不敢|不能|不该|不好)(?:确定|确认|说|判断|断定|猜测)/u.test(s)&&
    /(?:愿望|梦想|心愿|期待|盼头|目标).{0,8}(?:实现|达成|完成|成真|满足|落空)|(?:你|您).{0,6}(?:还|一直|仍|当时|上次|那会儿|之前|原来|当初|本来|以前|至今).{0,5}(?:在盼|希望|想要|期待|盼望|盼着|等着|在等)|(?:如愿以偿|梦想成真|愿望实现|果然如你所愿)/u.test(s))
}
export function compactResult(raw){
 return typeof raw==='string'&&!progressBarrier(raw)&&!skip.test(compact(raw))&&
  (!!countReport(raw)||outcomeSurface(raw)||
    /^(?:好在|还好|这次|后来|这回|没想到|刚刚|结果|最后|真|居然|竟然|还是|还真|我|今天|真的|又|总算|[,。]){1,6}[\p{Script=Han}]{1,3}不[\p{Script=Han}]{1,4}了[呀啊啦!。~]*$/u.test(compact(raw)))
}
export function statedHistory(raw){
 if(typeof raw!=='string'||raw.length>120||progressBarrier(raw))return
 return readStatedIntent(raw)
}
const linkReady=(s)=>s.length>=3&&s.length<=86&&!skip.test(s)&&!progressBarrier(s)&&
 (result.test(s)||!!countReport(s))
function clueUnits(s){
 const q=compact(s),items=new Set()
 for(const part of q.match(/\p{Script=Han}{2,}/gu)||[]){
  for(let i=0;i<part.length-1;i++){
   const a=part[i],b=part[i+1]
   if(!stop.has(a)&&!stop.has(b))items.add(a+b)
  }
 }
 return [...items]
}
function links(row,view,unit){
 const age=view.at-row.at
 if(age<=0||age>180*minute||row.segment||row.interrupted)return
 const src=statedHistory(row.text)
 if(!src||src.withQuestion&&!row.answer)return
 const get=role=>{
   const e=src.evidence.find(t=>t.role===role)
   return e&&row.text.slice(e.start,e.end)
 }
 const subject=get('counted'),amount=get('quantity'),body=get('content')
 if(unit){
   if(!subject||!amount||row.digression)return
   // A generic counter, e.g. 个, needs an immediately preceding,
   // concrete counted item and no competing person or turn.
   if(unit==='个'&&!amount.endsWith(unit)){
    if(age>30*minute||row.slot!==0||row.gaps>1||view.rows.some(t=>t!==row&&view.at-t.at<=45*minute))return
   }else if(!amount.endsWith(unit))return
   for(const other of view.rows){
    if(other===row||view.at-other.at>180*minute)continue
    if(other.text.includes(subject)||other.answer?.includes(subject)||new RegExp('[一二三四五六七八九十几两零]'+unit).test(other.text))return
   }
   if(row.slot>0&&(age>90*minute||row.slot>2||unit==='个'))return
   return src
 }
 if(!body||row.slot>3||age>120*minute)return
 const contained=body.includes('不')&&body.length>=4&&compact(view.text).includes(body)
 if(!contained&&!directReport(view.text)){
  if(!outcomeSurface(view.text)||row.slot!==0||age>90*minute||row.gaps>1)return
  const focus=compact(view.text).match(/(?:差一?点儿?|(?:我|好在[,。]?|幸好[,。]?|还好[,。]?)(?:倒是|居然|全程|竟然|一直)?没(?:有)?)([\p{Script=Han}]{2,6})(?:[,。!~]|$)/u)?.[1]
  if(!focus||!body.includes(focus.replace(/[了呢啊呀啦]+$/u,'')))return
 }
 const salient=(contained?[body]:clueUnits(body)).filter(s=>view.text.includes(s))
 // A generic noun such as time is insufficient. A near-adjacent
 // observation that addresses the same stated constraint can link.
 if(!salient.length&&row.slot===0&&age<=35*minute&&!row.gaps){
   const limit=/^([\p{Script=Han}]{2,4})(?:不够|不足|不太够)$/u.exec(compact(body))?.[1]
   if(limit&&new RegExp('^(?:今天|刚才|这次|这回|最后|结果|还好|好在|原来|幸好|现在|[,。]){0,4}'+limit+
     '(?:居然|还|倒是|刚好|竟然|终于|已经|正好|也|又|还是|仍然|倒){0,2}(?:足够|够用|不够|够了|充足|有余|来不及)[啦呀啊了,。!~]*$','u').test(compact(view.text)))salient.push(limit)
 }
 // Do not infer who experienced a reported event from the noun alone.
 // For very short outcomes require a self or discourse prefix. An
 // unrecognised subject is allowed to suppress, never to establish, a link.
 const prefix=/^(?:(?:我|俺|自己|真|还|就|也|竟|最|一下子|倒是|还真|还是|刚才|这次|台上|刚刚|后来|现在|最后|真是|今天|这回|原来|好在|还好|幸好|总算|终于|果然|结果|全程|差一?点儿?|好险|已经|没想到|居然|竟然|一直|并|没|没有|都|不小心|一上台|在台上|讲到一半|讲着讲着|说到一半|上台|一开口|后来|一下|刚|没再|彻底)){0,10}$/u
 const positioned=salient.some(k=>{
  const [before]=compact(view.text).split(k)
  return prefix.test(before.split(/[,。!~]/u).at(-1))
 })
 if(!positioned||view.rows.some(t=>t!==row&&salient.some(k=>t.text.includes(k)||t.answer?.includes(k))))return
 return src
}
export function intentReady(query){
 return typeof query==='string'&&linkReady(compact(query))
}
export function chooseStated(view,budget){
 if(!view?.rows?.length||view.competing||!intentReady(view.text))return
 const unit=countReport(view.text),hits=[]
 for(const row of view.rows){
   const src=links(row,view,unit)
   if(src)hits.push({row,src})
 }
 if(hits.length!==1)return
 const {row,src}=hits[0],include=!!src.withQuestion
 const packet=presentAssociation({history:row.text,current:view.text,include,advice:include?row.answer:undefined,budget})
 if(!packet)return
 return {slot:row.slot,include,packet}
}
// Evidence coordinates are UTF-16 offsets into exactly one live event.
// Never look up an alternate speaker or another copy to fill a hole.
export function verifyPacket(selected,packet,bound){
 if(!packet?.evidence?.length||!bound?.used?.length)return
 const located=[]
 for(const e of packet.evidence){
  if(!['history','advice'].includes(e.source))return
  const answer=e.source==='advice',local=answer?selected.answer:selected.text
  const ev=bound.used[answer?1:0],raw=answer?ev?.text:ev?.groupBody??ev?.text
  if(!local||typeof raw!=='string'||!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||
    e.start<0||e.end<=e.start||e.end>local.length)return
  const k=raw.indexOf(local)
  if(k<0||raw.lastIndexOf(local)!==k||raw.slice(k+e.start,k+e.end)!==local.slice(e.start,e.end))return
  located.push([answer?1:0,e.role,k+e.start,k+e.end])
 }
 return located
}
