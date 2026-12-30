// Resolve a version only inside a single, dated chain of design decisions.
// A later question or a rejected alternative cannot displace a settled choice.
import {statement} from './subject.mjs'
import {acknowledgment} from './transcript.mjs'
const keep=/不[再用]?(?:改|变|换|调整|动)|不需要改|照旧|还是原[来先]|照.{0,9}定的|只(?:是|想)看看|纯粹看看/u
const revert=/(?:恢复|改回|换回|回到|用回|照|按)(?:到|最初的|原来|最早)?(?:第?一[个版稿]|最早|最初|第一|原稿|头版)/u
const choice=/暂定|先定|定下|定为|定的|确定[用做选]|决定|选了|最后选|就选|定了|定稿|拍板|改为|改用|改成|换成|[原旧新]稿|第[一二三四五六七八九\d][稿版]|最早是|最初是|一开始|原本是/u
const proposal=/只是想|打算|建议|觉得|能不能|可以吗|可以试|要不|没[有定]|还没|未定|想试|可能|不确定|没法决定|考虑|[?？]/u
const stop=/不做了|放弃|取消|作废|暂停|撤销|不再用|先别|算了|另一个|改天再/u
const revision=/^(?:我|又|再|中间|后来|最后|最终|于是|现在|决定|那就|还是|刚才|先|直接|已|已经|又想了想|确定|[,，。 ]){0,8}(?:改成|改为|换成|改用|定了|定下|选了|就用|就选|决定用|选定|第[二三四五六七八九\d][稿版]|恢复|换回|改回|改回了)/u
const generic=/^(?:计划|图案|决定|款式|确定|定下|下来|先定|现行|最终|定稿|最早|方案|上一|之前|改成|做成|我想|最先|打算|当初|一版|一稿|最初|花纹|选择|还是|已经|用的|正在|修改|改过|设计)$/u
const topicShift=/换个?话题|另外一件事|再聊聊|不说这个|咱不说|聊点别的|对了顺便|说回别的/u
const withdrawn=/撤回|更正无效|不算|这[次个]改动.{0,6}作废|撤了|当我没说|更改取消/u
const rest=/不想|想改|我准备|我打算|要换|想换|还可以|不妨|再看|可以试|有点想|也许|有没有|考虑|好不好/u
export function revisionSeries(info,list,edits,usable){
 const wantsMiddle=edits.some(x=>/还没定稿|中间那版|改过但|未定稿|中间稿/u.test(x.q))
 const mode=wantsMiddle?'middle':info.mode
 if(info.role!=='own'||!info.version||info.completion||!['previous','recent','middle'].includes(mode)||edits.some(x=>x.qualifier||x.completion))return
 if(!wantsMiddle&&mode==='recent'&&!/定下|[现当]在|现行|做的|确定|当前|目前|最后[定选]|最新版|最终款/u.test(info.s))return
 const rows=list.slice(0,32).reverse()
 const anchor=[...info.terms].find(k=>!generic.test(k)&&rows.some(y=>y.norm.includes(k)&&choice.test(y.text)))
 if(!anchor)return
 const start=rows.findIndex(x=>x.norm.includes(anchor)&&choice.test(x.text)&&!proposal.test(x.text))
 if(start<0)return
 const initial=rows[start]
 // A two-character prefix can be shared by unrelated projects. Extend it
 // to the full, consecutive noun shared by the question and the first
 // decision before using it as a reference to a later decision.
 const source=initial.norm
 let name=anchor
 const q=info.s
 for(let size=Math.min(12,q.length);size>2;size--){
  let best=false
  for(let i=0;i<=q.length-size;i++){
   const part=q.slice(i,i+size)
   if(!part.includes(anchor)||!source.includes(part)||/[在跟了要做定选改先我你这那是什么的将说还和用时]/u.test(part))continue
   name=part;best=true;break
  }
  if(best)break
 }
 const sequence=[initial],support=[initial.e.id]
 let active=initial,last=initial,changed=false,isolated=false
 if(!usable(initial.e)||!statement(initial.text)||stop.test(initial.text))return false
 for(const y of rows.slice(start+1)){
  const named=y.norm.includes(name)
  if(acknowledgment(y.text))continue
  if(withdrawn.test(y.text))return false
  if(topicShift.test(y.text)){isolated=true;continue}
  if(!named&&name!==anchor&&y.norm.includes(anchor)){
   if(!usable(y.e))return false
   isolated=true
   continue
  }
  if(!usable(y.e)||y.e.at<=last.e.at||y.e.at-last.e.at>7*86400000){
   if(named||revision.test(y.text))return false
   isolated=true
   continue
  }
  const text=y.text.trim()
  if(stop.test(text)&&(named||/^(?:我|还是|那就|先)?(?:取消|放弃|作废|暂停|算了)/u.test(text)))return false
  if(keep.test(text)&&!revert.test(text)){
   if(!isolated&&statement(text))support.push(y.e.id)
   continue
  }
  if(proposal.test(text)||rest.test(text)){
   if(!named&&!rest.test(text))isolated=true
   continue
  }
  if(!named&&!revision.test(text)){isolated=true;continue}
  if(isolated&&!named)return false
  if(!statement(text))return false
  if(revert.test(text)){
   if(sequence.length<2||!named&&isolated)return false
   active=initial
  }else if(choice.test(text)||revision.test(text)){
   if(!named&&/^(?:给|把|关于|至于|另外|别的|这个不是)|(?:改成|换成|决定用)(?:给|去|把|要|先去|别的|不再)/u.test(text))return false
   active=y
  }else{
   isolated=true
   continue
  }
  if(isolated&&named&&mode!=='recent')return false
  isolated=false
  changed=true
  support.push(y.e.id);sequence.push(active)
  last=y
 }
 if(!changed){
  if(mode==='recent'&&name!==anchor&&rows.some(x=>x!==initial&&x.norm.includes(anchor)&&!x.norm.includes(name))){
   if(/暂定|先想|准备|想换|想改|想做|吧[。!！]*$/u.test(initial.text))return false
   return {events:[initial.e],role:'own',proof:support}
  }
  return
 }
 const selected=mode==='middle'?sequence.length===3?sequence[1]:undefined:
   mode==='previous'?sequence.at(-2):active
 if(!selected||mode==='recent'&&/(?:暂定|先想|准备|想换|想改|想做|吧[。!！]*$)/u.test(selected.text))return false
 if(mode==='middle'&&/定稿/u.test(selected.text))return false
 return {events:[selected.e],role:'own',proof:support}
}
