// Rejections are facts about a named option, not acceptance of its
// alternative. The quoted evidence must be the member's own statement.
import {body,norm,statement} from './subject.mjs'
import {acknowledgment} from './transcript.mjs'
import {evidenceType} from './turn.mjs'
import {avoidCallback} from './daily.mjs'
const refuse=/(?:明确)?(?:排除|不要的|拒绝的)|哪.{1,10}不考虑/u
const accept=/(?:最后|最终).{0,5}(?:明确|确定|拍板)?(?:选了|选的|定了|定的|用的).{0,4}哪/u
const generic=/^(?:选的|选了|明确|之后|排除|拒绝|不想|不考|考虑|一种|两种|已经|最终|最后|打算|方案|之前|确定|用了|选款|定下|确认|自己|关于|还是|时候|决定|愿意)$/u
const unclear=/我先想|不[是用]我|不是|其实|如果|比如|转述|建议|别人|好像|大概|没想好|打算|还没|可能|想想|撤回|算了|[?？]/u
const canceled=/不算|又要|改口|保留|取消|更正|纠正|作废|撤回|改成|改用|重新选|也行|还是要|还是选|说错/u
function denied(s){
 const r=/^(?:我)?(?:先)?(?:不要|排除|不选|不考虑)([\p{Script=Han}\d]{2,12}?)(?:了|吧)?$/u.exec(s)||
  /^(?:我)?([\p{Script=Han}\d]{2,12}?)(?:我)?(?:就)?(?:不要|不选|不考虑|排除)(?:了|吧)?$/u.exec(s)
 return r?.[1]
}
export function namedOption(info,rows,pair,usable){
 if(info.role!=='own'||info.relativeTo||info.completion)return
 const no=refuse.test(info.s),chosen=!no&&accept.test(info.s)
 if(!no&&!chosen)return
 const terms=[...info.terms].filter(k=>!generic.test(k)&&!/哪|款|一种|什么|不要|为何|[我你他她]/u.test(k))
 if(!terms.length)return
 const named=/(?:哪一?[种款项个])([\p{Script=Han}]{2,11})$/u.exec(norm(info.head))?.[1]
 const anchor=named&&!/不用|排除|不要|不考虑|还是|来着|最后|才对|吗|呢|给我|告诉我/u.test(named)?named.replace(/的/gu,''):null
 const support=[]
 for(const row of rows.slice(0,40)){
  if(row.linked.length!==1||!terms.some(k=>row.norm.includes(k)))continue
  if(anchor&&!row.norm.replace(/的/gu,'').includes(anchor))continue
  const reply=row.linked[0]
  if(!/(?:[和或、跟]|也可以|另一种|还有|也能|另一款)/u.test(reply.text))continue
  if(pair(reply)!==row.e||evidenceType(reply.text)||avoidCallback(reply.text))return false
  const later=rows.filter(r=>r.e.at>=reply.at).reverse()
  const x=later[0]
  if(!x||x.e.at-reply.at>900000||x.e.at===reply.at)continue
  const out=denied(norm(x.text))
  if(!out||!norm(reply.text).includes(out))continue
  if(!usable(x.e)||!statement(x.text)||unclear.test(x.text))return false
  const proof=[row.e.id,reply.id,x.e.id]
  const relevant=later.slice(1).filter(r=>!acknowledgment(r.text))
  if(relevant.some(v=>!usable(v.e)||canceled.test(v.text)||v.norm.includes(out)))return false
  if(no){
   if(relevant.some(v=>denied(norm(v.text))))return false
   support.push({role:'own',events:[x.e],proof})
   continue
  }
  if(relevant.length!==1)return false
  const next=relevant[0]
  if(next.e.at-x.e.at>7200000||next.e.at<=x.e.at||!statement(next.text)||unclear.test(next.text))return false
  const match=/^(?:我(?:自己)?)?(?:改主意了|变卦了|考虑好了|想清楚了)(?:最后|最终)?(?:定了|决定用|确定选|选了|就选)([\p{Script=Han}\d]{2,10})$/u.exec(norm(next.text))
  if(!match||match[1].at(-1)!==out.at(-1)||!row.norm.includes(out.at(-1)))return false
  support.push({role:'own',events:[next.e],proof})
 }
 if(support.length===1)return support[0]
 if(support.length>1||no)return false
}
