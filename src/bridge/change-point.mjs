// Resolve the requested side of a change *before* selecting an answer.
// A missing or withdrawn reply is not equivalent to asking for the last
// surviving reply. This narrow route only handles adjacent, live turns.
import {ordinaryEvidence} from './event-frame.mjs'
import {audience,instruction} from './transcript.mjs'
import {body} from './subject.mjs'
import {sourceMid} from './evidence.mjs'
import {same} from './continuity.mjs'
import {compact} from './progress-safety.mjs'

export function changePoint(value) {
 if(typeof value!=='string'||value.length>72||audience.test(value)||instruction.test(value))return
 const s=compact(value).replace(/[?!。]+$/u,'')
 const m=/^(?:(\p{Script=Han}{2,12}?)(?:那件事|这件事|那个话题|那次),?)?我(?:后来|刚才|刚刚)?(?:改口|改主意|换了主意)(?:之|以)?(前|后),?你(?:当时|起先|最早|最初|后来)?(?:是)?(?:怎么|咋)(?:回[复答]?|答[复]?)(?:我)?(?:的|了)?(?:来着|呀|啊|呢)?$/u.exec(s)
 if(m)return {side:m[2]==='前'?'before':'after',subject:m[1]}
 if(/^我(?:后来|刚才|刚刚)?(?:改口|改主意)(?:的)?那一?[句条](?:话|消息)?原话(?:是|说的)?(?:什么|啥)(?:来着|呀|呢)?$/u.test(s))return {side:'self'}
}

const revision=/(?:^|[，,。]|我|后来|决定|又)(?:我)?(?:把.{1,12})?(?:临时|刚刚|刚才|后来|决定|最后|又)?(?:改(?:成|到|为|用|选|口)|换(?:成|到|为|用)|不对[,，]|更正)/u
function safe(e,source,view,idx,usable){
 if(!usable(e)||!ordinaryEvidence(body(e))||e.at<=view.floor||e.replyTo!=null||e.archived||
    e.quotedMessageId!=null||e.layerWithdrawn||e.layerUncertain||e.dialogueExcluded||e.editedAt)return false
 const live=idx.live.get(sourceMid(e))
 if(live?.length!==1)return false
 const r=live[0]
 return r.chatKey===source&&r.ts===e.at&&!r.forwarded&&r.replyLocal==null&&r.replyMessageId==null&&
    r.replyTargetId==null&&r.quotedMessageId==null&&!r.quotedText&&!r.threadId&&!r.memoryOwner&&!r.images?.length&&!r.media?.length
}
const related=(a,b)=>{
 const first=compact(a)
 return [...compact(b).matchAll(/(?=([\p{L}\p{N}]{2}))/gu)].some(m=>
   first.includes(m[1])&&!/[我你那这了在把还改就的去大家后来一吗呢要到下]|觉得|怎么|什么|时候|今天|明天|安排|建议/u.test(m[1]))
}
export function locateChange(request,{key,at,by,mine,replies,ctx,view,idx,usable,pair}){
 if(idx.bounded||ctx.proactive||ctx.reminder||ctx.orchestrator!=null||ctx.threadId!=null||
    ctx.memoryOwner!=null||ctx.windowMemory38||at>Date.now())return
 const recent=mine.filter(e=>e.at>=at-1800000)
 if(recent.length!==2||recent.some(e=>!safe(e,key,view,idx,usable)))return
 const [last,first]=recent
 if(last.at>=at||first.at>=last.at||last.at-first.at>600000)return
 const expected=new Set(recent.map(sourceMid))
 for(const [id,list]of idx.live)for(const r of list)if(!r.self&&same(r.senderId,by)&&r.ts>=first.at&&r.ts<at&&!expected.has(id))return
 const a=body(first),b=body(last)
 if(!revision.test(b)||revision.test(a)||!related(a,b)||/没改|不改|假[如设]|要是|如果|考虑|打算|据说|听说|转述|似乎|可能|也许|[“「『"]|别人|他们|她们|玩笑|例如|不确定/u.test(b))return
 if(request.subject&&![a,b].every(s=>compact(s).includes(request.subject)))return
 if(request.side==='self')return [last]
 const before=request.side==='before'
 const wanted=before?first:last
 const hits=replies.filter(e=>e.replyTo===wanted.id)
 if(hits.length!==1||hits[0].at<=wanted.at||hits[0].at>=(before?last.at:at)||pair(hits[0])!==wanted)return
 return [wanted,hits[0]]
}

// Check explicit quotation claims only. A conversational paraphrase is
// not being compared as if it were a byte-for-byte quotation.
export function verifyChangeQuote(selection,draft){
 if(draft==null)return true
 if(selection?.proof?.[0]!=='pivot'&&
   !(selection?.kind==='reply'&&selection.used?.at(-1)?.kind==='self'&&selection.used.filter(e=>e.kind==='self').length===1))return true
 if(typeof draft!=='string')return false
 const text=compact(draft)
 const exact=/(?:原[话句文]|当时的?(?:答复|回答|回复)|当时(?:说|回答|回复)的)(?:就是|是|为|[:：])[,:"「“『]?(.+?)[。"」”』!]*$/u.exec(text)
 if(!exact||/无法确认|记不清|没法核实|不确定|不能确认|找不到|没有证据/u.test(text))return true
 const literal=compact(body(selection.used.at(-1))).replace(/[。!?"“”「」『』,]/gu,'')
 const claimed=exact[1].replace(/[。!?"“”「」『』,]/gu,'')
 return !!claimed&&literal.includes(claimed)
}
