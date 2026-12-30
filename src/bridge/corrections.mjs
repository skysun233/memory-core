// Each correction must identify the same object as the immediately prior
// statement. An edit with no connection is never a new choice by default.
import {statement} from './subject.mjs'
import {acknowledgment} from './transcript.mjs'
const editing=/(?:^|[，,。！!])(?:我|刚|刚刚|上面|这次|前面|刚才|之前|原先|刚才我|我刚|我刚才|刚刚我|我先前)?(?:听岔|听错|说错|记岔|记错|看漏|看错|漏看|数错|算错|打错|写错|拼错|写反|说反|打反|弄反|顺序颠倒|改口|纠正|修正|更正|补正|改正)|我退出.{1,12}[，,]改[成为]/u
const ambiguous=/也许|估计|可能|差点|如果|打算|没想好|未确定|说不准|建议|听说|开玩笑|编造|比如|例如|转述|引用|[他她]说|不是我|撤回|作废|不要了|不算|开个玩笑|故意|假设|算了|下次|[?？]/u
const weak=/[我你他她那这的了里吧呀哪次先上后又把不有都刚想要给比和就能最还跟从一说当自准备在]/u
const nonSubject=/^(?:后来|之前|更正|刚才|改正|改成|实际|颜色|数量|最后|记错|最终|现在|起初|明确|怎么|什么|多少|四个|两个|名称|原本|好像|提过)$/u
const tokens=t=>{
 const out=new Set()
 for(let i=1;i<t.length;i++){
  const w=t.slice(i-1,i+1)
  if(!weak.test(w)&&!nonSubject.test(w)&&/^\p{Script=Han}{2}$/u.test(w))out.add(w)
 }
 return out
}
function tied(a,b){
 const words=tokens(a.norm)
 if([...words].some(w=>b.norm.includes(w)))return true
 if(!/反了|次序|顺序|颠倒/u.test(b.text))return false
 // A transposition has the same letters in a different order.
 const chars=new Set([...a.norm].filter(t=>!weak.test(t)&&/\p{Script=Han}/u.test(t)))
 return [...chars].filter(c=>b.norm.includes(c)).length>=4
}
export function correctedStatement(info,rows,edits,usable){
 if(info.role!=='own'||edits.length||info.relativeTo||info.completion||rows.length<2)return
 const recent=/改正|更正|纠正|修正|改口|后来改|之后改|改过后|最后说|最后改|最后报|按新的|以.{0,6}为准/u.test(info.s)
 const earlier=!recent&&/当时我说|当时我讲|起初|最初|原来|更正前|改正前|最早|最先/u.test(info.s)
 const active=/现在|目前|当前|到底|最新|最后|最终/u.test(info.s)
 if(!recent&&!earlier&&!active)return
 const list=rows.slice(0,24),links=[]
 const queryTerms=tokens(info.s)
 const hit=x=>[...queryTerms].some(k=>x.norm.includes(k))
 for(let i=0;i+1<list.length;i++){
  const b=list[i],a=list[i+1]
  if(!editing.test(b.text)||!hit(a)&&!hit(b))continue
  // The older statement may have been uncertain. A later explicit
  // correction can use that statement for attribution only.
  const initial=statement(a.text)||!earlier&&/^(?:我)?好像/u.test(a.text)&&statement(a.text.replace('好像',''))
  if(!usable(a.e)||!usable(b.e)||!initial||!statement(b.text)||b.e.at-a.e.at>300000||
     b.e.at<=a.e.at||ambiguous.test(b.text)||ambiguous.test(a.text)||!tied(a,b))return false
  if(!hit(a)&&!editing.test(a.text))return false
  if(list.slice(0,i).some(x=>!acknowledgment(x.text)&&(hit(x)||editing.test(x.text)||/撤回|改为|改成|不算|作废|取消|更改|改主意/u.test(x.text))))return false
  links.push({a,b})
 }
 if(!links.length){
  if(recent&&list.some(x=>editing.test(x.text))||/更正|纠正|修正|改正|改口/u.test(info.s))return false
  return
 }
 if(links.length!==1)return false
 const {a,b}=links[0]
 if(earlier&&list.some(v=>v!==a&&v!==b&&hit(v)))return false
 return {role:'own',events:[earlier?a.e:b.e],proof:[a.e.id,b.e.id]}
}
