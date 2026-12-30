// A proposal, a definite change and a recollection of a superseded
// intention have different effects. Shared by calendar and duty lookups.
// These tests operate only on the authorized statement, never on a name.
import {colloquialDuty,dutyDraft,namedCommit} from './duty-language.mjs'
import {civilDate} from '../civil-time.js'
const text=x=>String(x??'').normalize('NFKC').replace(/\s+/gu,'')
const conditional=/(?:[?？“”『』「」"]|假如|如果|假设|(?<!主|重|次|首|需|还|只)要是|要不|不如|一旦|倘若|倘使|或者|也许|可能|或许|应该|估计|有可能|万一|提议|建议|拟定|考虑|希望|打个比方|举例|例句|模拟|造句|想象|试想|打算让|听说|据说|转述|提醒我|要我|准备让|据传|大概|开玩笑|别当真|以为|声称|说过|提过|问过|说要|想不想|会不会|是不是|可不可以|还在商量|待定|未定|要不要|能不能|还没定|(?:吧|吗|呢|么)[!。.,]*$)/u
const retrospective=/(?:回忆|曾经|当初|过去的|那时|写过|我记得|只记得|以前|想起|先前|原先|原本|本来|之前(?:的|想|希望|打算|准备|计划|决定|说)|模仿|扮演|台词|假装)/u
const renewed=/(?:我|现在|今天|这次).{0,6}(?:重新决定|决定重新|又决定|重新安排|重新开始|还是决定|再次决定|改回|改为|改成|换成|现在决定|重新接手|我来负责)/u
export const possibility=s=>conditional.test(text(s))||retrospective.test(text(s))&&!renewed.test(text(s))
const denyTransfer=/(?:并没有|并未|并非|不曾|未曾|不会|不必|不需|不想|不应|不用|不打算|没有|并不|并没|还没|没|别|不能|不是|尚未|不再要).{0,15}(?:转交|交给|移交|接手|交接|改由|换成|交由|委托|替我|换人|让别人)/u
const forward=/(?:改由|换成|委托给|转交(?:给)?|交由|交给|移交给|换作|(?<!因|自|理|原|事)由)(?!了?(?:我|俺|自己|本人|咱们))(?:了)?[^,。!?;]{1,18}(?:负责|接手|接管|去[做办]|继续(?:办理|做|负责|处理|跟进)|处理|代办|来做|来办|来执行|去参加|去了|代劳|来弄|了(?:[,。!]|$))|(?:不归我|换人|不用我|换别人|有人接手|别人接手|已转交|另有人负责|让别人负责|不再由我|不是我负责|我不(?:再)?负责|不由我|交给.{1,10}[\u002c。]我只负责)|(?:替我|代我|接替我)(?:负责|完成|做|参加|办理|处理)/u
const withdraw=/(?:不用|做好了|弄完|做完|完事|搞定|不做|不去|不必|推迟|改天|延期|取消|算了|放弃|完成|结束|修好|作罢|不办|划掉|不再安排|搁置|不搞|先停|撤掉|撤了|无须|改期|不打算|不准备|不用管|不执行|不安排|暂缓|暂停|作废|撤销|改主意|作罢|明天再做|不再做|已经做了|已经办了|不想继续|改到|延后|不用来了)/u
const revise=/(?:改成|改为|改回|换成|换做|重新定为|变更为)/u
const stripped=s=>s.replace(/^(?:今日|今天|现在|刚才|刚刚|这次|刚|已经|明天|后来|我把|把|我|那个|这个|那件事|这件事|那件|这件|那项|这项|这事|那事|前面|之前|任务|安排|工作|的|就|都|又|改成|[,。])+/u,'')
function about(s,at,plan){
 const item=stripped(s.slice(0,at)).replace(/(?:这事|的|已经|已|现在|突然|先|就|才|[,。])+$/u,'')
 if(item.length<2)return true
 for(let i=0;i+1<item.length;i++)if(plan.includes(item.slice(i,i+2)))return true
 return false
}
const notFinal=/(?:尚未生效|尚未完成|正在办理|还在办理|拟(?:转交|交接|移交)|计划(?:由|转交|交接|改由|移交)|(?:仍然?|还是|照旧)(?:由)?我(?:来)?负责|(?:传闻|传言|消息|说法).{0,4}(?:不实|谣言|假的|不对|错了)|只是传闻|快要完成|还在收尾|即将完成|就要完成|差点完成|接近完成|马上完成|差.{0,4}(?:才|就能)完成|没完成|还没做完|待批准|未获批|待生效|未确定)/u
export function transferred(raw,plan){
 const s=text(raw)
 if(!s||possibility(s)||notFinal.test(s)||denyTransfer.test(s))return false
 const mark=forward.exec(s)
 return !!mark&&(s===text(plan)||sameTarget(s.slice(0,mark.index),text(plan)))
}
// "Earlier I said ..." identifies the subject. The *current* predicate
// can still be a definitive cancellation. A polite particle in a second
// clause does not turn the earlier decision into a hypothetical one.
export function endsEarlier(raw,plan){
 const s=text(raw)
 if(!s||s.length>180||/[?“”「」『』"?]|(?:假如|假设|如果|万一|倘若|要是|听说|据说|比如|例句|造句|回忆|只是说|当时取消|当初取消|当时不做|以前不做|那时取消|以前取消|过去取消|只是觉得|我以为|以为取消|假装|可能|建议|商量|还在考虑|准备取消|想取消|要不要|考虑取消|也许|他说|她说|别人说|要求我|希望我|让我|同事|朋友|别人|另一个|另外|别的事|我问|不想取消|不要取消|没有取消|没取消|并未取消|没说取消|不是取消|不是不做|别取消|不取消|没撤|并未撤|没有决定|还没决定|尚未决定|不确定|没决定|并不打算取消|别误会|又改回|重新决定|仍要|还是要|照旧|不作数的说法)/u.test(s))return false
 const action=/(?:取消|作废|作罢|撤销|撤回|撤了|划掉|划去|去掉|移除|删除|搁置|搁下|暂缓|先停|停了|暂停|终止|推迟|延期|不再(?:做|办|去|安排|继续|执行|算|处理|考虑)|不(?:用|必|需要)(?:再|去|我|继续|记着|安排|做|办|弄|管|去办|放在|处理|惦记)|不用了|不(?:做|弄|去|办|搞|安排|处理|执行|想做|想办|想去|打算做|打算去)(?:了|啦|[,。!]|$)|算了)/u.exec(s)
 if(!action)return false
 const lead=s.slice(0,action.index)
 if(/(?:怎么|能否|是否|谁|什么时候|为啥|该不该|会不会|要不要|[他她您你])|(?:别|并非|未曾|不曾|不|没有|没|还没|不会|不用|不能|不该|还想|拒绝|可能要|要|想|打算|考虑|准备|说要|希望|先别|不必|没必要|不要|不愿|并未|不想|不能够|并没)$/u.test(lead)||
    /(?:取消|不办|不做|暂停|不去|作废)(?:了)?(?:吗|嘛|么|吧|呢)[!。]*$/u.test(s))return false
 if(/(?:那|这)(?:[一两]{0,1})(?:件事|件工作|件任务|个计划|个安排|个事|项|个任务|个待办|件待办|件事情)|(?:原来|刚说|刚才|刚刚|之前|先前|前面|原先|原定|原本|上次|当时|前头|最早).{0,13}(?:安排|计划|任务|待办|件事|这事|那事|的事|去做|去办|要做|要办|那[个项件])|(?:计划|任务|安排|待办)(?:里|先|已|就|决定|已经|都|全都|临时|现在|要|还是|我|今天|又|原定|[,。]){0,5}(?:取消|作废|撤销|不做|作罢|暂停|划掉|撤了|去掉)|(?:待办|清单|列表).{0,10}(?:去掉|划掉|剔除|删除|移除)|不再算(?:进|入)/u.test(s)){
  // A recognized old reference and a current decision are both needed.
  if(!lead&&/(?:我以前|我当时|上次|以前是|我记得)/u.test(s))return false
  if(/(?:取消|作废|不做|不办)(?:了)?的(?:是|那|这)/u.test(s))return false
  const left=lead.split(/[,。!]/u).at(-1)
  if(left&&/^[\p{Script=Han}]{2,12}(?:活动|比赛|演出|聚会|课程|订单|预约|讲座|电影)(?:已|已经)?$/u.test(left)&&!about(left,left.length,text(plan)))return false
  return true
 }
 return false
}
export function cancels(raw,plan){
 if(endsEarlier(raw,plan))return true
 const s=text(raw)
 if(possibility(s)||notFinal.test(s)||denyTransfer.test(s)||/没有取消|并未取消|没有完成|尚未完成|未完成|并没有做完|没做完|还没完成|并非作废|不取消|取消作废|没有改主意/u.test(s))return false
 if(transferred(s,plan))return true
 const end=withdraw.exec(s)
 if(!end)return false
 return about(s,end.index,text(plan))||/改主意|改期|已完成|已经完成|延期|决定不去/u.test(s)
}
const act='(?:修|做|办理|处理|整理|编|写|拍|画|造|打|坐|乘|走|开|跑|排|录|刻|量|买|去|参加|协助|到|上|洗|组装|帮|听|看|练|备|出|学|捏|剪|演|考|还|约|接|搬|改|换|搭|清理|去取|读|印|装|收|试|种|寄|取|骑|负责|值班|打扫|准备)'
const plain=new RegExp('^(?:我(?:今天|今日|今晚|明天|明晚)|(?:今天|今日|今晚|明天|明晚)我)(?:早上|上午|中午|下午|晚上|早|先|再)?(?:继续|接着|重新)?'+act+'[\\p{L}\\p{N}]{1,18}(?:[。!]+)?$','u')
const indirect=/(?:要|打算|准备|安排|计划)(?:让|叫|请|委托|派|找人|找谁|由|拜托|托人|[他她]|[小老阿][\p{Script=Han}]{1,2}(?=去|来|修|做|准备|处理|负责|代|画|写|办|搞|帮|整理|参加|上))|(?:转交|交给|交由|改由).{1,10}(?:负责|接手|处理)/u
export function planned(s){
 s=text(s)
 if(!s||s.length>140||possibility(s)||indirect.test(s)||
   /不(?:想|要|用|必|打算|准备|需要)|还没决定|取消|作废|推迟|改天|延期|能不能|什么|哪儿|啥|说过|谁|怎么|记得|[?？]|不再|未必|刚才说/u.test(s))return false
 return /我.{0,8}(?:要|准备|打算|计划|安排|得|决定)|(?:今天|今晚|明天)我(?:来|负责)|我(?:今天|今晚|明天)的?(?:主要)?(?:任务|计划|安排)(?:是|[:：])[^,。!]{2}/u.test(s)||plain.test(s)
}
export function replacement(raw){
 const line=text(raw)
 if(!line||line.length>80||possibility(line)||indirect.test(line)||
   /说错|不是|没改|没有|别改|不改|假装|不想|据说|想改|想换|商量|提议|[你您他她]|别人|家人|群友|同学|朋友|老师|老板|[小阿老][\p{Script=Han}]{1,2}(?:说|提出|改|要)|[?？]/u.test(line))return
 const match=revise.exec(line)
 if(!match)return
 const rest=line.slice(match.index+match[0].length).replace(/[。!.]+$/u,'')
 if(rest.length<2||rest.length>42||/^(?:明天|后天|明日|明晚|今天|下周)(?:了|吧)?$/u.test(rest)||/[,。;]|暂时不|以后|不用|先停|取消|作废|别的|其他|另一个|下次|别人|不做|不去|原计划$/u.test(rest))return
 const lead=line.slice(0,match.index)
 if(lead&&!/^(?:今天|明天|今日|今晚|明晚|现在|刚才|我|那|这|计划|安排|就|先|任务|改口|[,。])/u.test(lead))return
 return rest
}
export function definiteDuty(s,name){
 s=text(s)
 name=text(name)
 if(!name||name.length<2||!s.includes(name)||s.length>152||
    possibility(s)||notFinal.test(s)||
    /(?:不是|并非|没有|不|没|疑问|另请|转交|改由|交给|代替|暂不|谣言|谣传|传言|传闻|道听途说|拒绝|要求我|替我|让我|叫我|要我|说我|安排我|问我|自称|尚待|报批|待定|同意吗|[他她]说)/u.test(s))return false
 // Match an assertion by the speaker, not a statement naming them.
 const tail=/^(?:(?:这个|这次的|这个项目的|这项)?(?:工作|项目|任务|部分|事宜|一事|事务|这项工作|的工作|的任务|的部分|的事务|这一块))?(?:了|啦|哈|哦|呀|啊|呢|吧|[!~。]){0,5}$/u
 return s.split(/[,;。!]/u).some(line=>{
   const z=line.replace(/^(?:好的?|明白|行|这次|今天|明天|本次|现在|这就|从现在起|那就|那|接下来|确认|重新|决定|后面|这回|已经){0,3}/u,'')
   if(z.startsWith(name)&&/^(?:就|归|交给|由|这次由|现在由|还是由|换成|改成)?我(?:自己|本人)?(?:来|会|重新|继续|已|已经|正式|负责来){0,3}(?:负责|接手|承担|认领|接管|接下)(?:了|啦|哈|哦|呀|啊|[!~。])*$/u.test(z.slice(name.length)))return true
   const act=/^我(?:本人|自己)?(?:来|会|已|已经|正式|继续|重新|确认|负责来|现在|决定|再次|主动|这回|这次|就){0,4}(?:负责|接手|承担|认领|接管|接下)(?:了|这次的|本次的)?/u.exec(z)
   if(!act)return false
   const rest=z.slice(act[0].length)
   return rest.startsWith(name)&&tail.test(rest.slice(name.length))
 })
}
// Suggestions qualify a claim without replacing the last confirmed
// plan. Do not demote a task solely because of a hypothetical example.
export function proposedChange(s,source){
 const words=text(s)
 if(!/(?:提议|建议|考虑|商量|打算让|要不|准备让|还没定)/u.test(words)||
    /(?:传闻|他建议|她建议|听说|据说|如果|假设|假如|不建议|没有建议|举例|模仿|只是回忆|[“”「」"])/u.test(words)||notFinal.test(words))return false
 const change=/(?:改由|改成|改为|取消|暂停|转交|改期|交给|换人|换成|另请|另找|重新安排|换作|移交|接手|接管|接替)/u.exec(words)
 if(!change)return false
 const without=words.slice(0,change.index).replace(/(?:我|现在|有个|我们|咱们)?(?:提议|建议|考虑|商量|要不|还没定|一下|不如|先|把|将|由|还是|能不能|是否|这事|这项|这件事|这个|那件事|原来的|那个)/gu,'')
 return sameTarget(without,text(source))
}
export function dutyUpdate(raw,source){
 const s=text(raw),task=text(source)
 if(!task||!s.includes(task)||s.length>280)return
 const spoken=colloquialDuty(s,task)
 if(spoken==='left')return 'left'
 if(definiteDuty(s,task)||spoken==='claim')return 'claim'
 if(proposedChange(s,task))return 'pending'
 if(notFinal.test(s)||possibility(s)||denyTransfer.test(s)||/(?:谣言|谣传|传言|传闻|不属实|造谣|澄清一下没有|并未退出|还没退出|没(?:有)?辞去|未曾辞去|拒绝退出|不退出|没有退出|不辞职|没(?:有)?辞职|无需退出|没(?:有)?撤销|没(?:有)?放弃|交接中|尚在交接|正在交接)/u.test(s))return
 if(cancels(s,task)||/(?:我(?:已|正式|已正式|决定|刚刚|刚|已经|主动|现在){0,3}(?:辞去|卸任|退出|辞任|辞职|退出了|退下|不再担任|不再负责|辞掉|不再接手)|(?:我|负责人|职务|这项工作|一职).{0,7}(?:已辞去|已卸任|卸下|不再担任)|(?:转交|移交|交给).{1,8}(?:接手|接管|了)$)/u.test(s))return 'left'
}
// Fold visible events in chronological order. One speaker cannot
// release another, and a suggestion cannot appoint a successor.
export function activeDuty(events,name,now){
 const task=text(name), owners=new Map(), decisions=[], aliases=new Map(), retired=new Map()
 let last=null
 for(const e of events){
  const id=String(e.speakerId??'')
  if(!id||!Number.isSafeInteger(e.at)||e.at>=now||e.kind==='self'||e.kind==='question'||
     e.removed||e.forwarded||e.noMemory||e.quoted||e.retracted||e.recalled||e.revoked||e.revokedAt||e.withdrawn||
     e.noMemberRecall||e.fromAgent||e.deleted||e.replaced||e.editedAt||e.anonymous||e.authorConflict||
     e.replyConflict||e.tags?.includes('不可信资料'))continue
  if(e.who){
   const alias=text(e.who)
   if(alias&&!aliases.has(alias))aliases.set(alias,id)
   if(aliases.get(alias)!==id)aliases.set(alias,null)
  }
  const body=e.groupBody??e.text
  if(typeof body!=='string'||!body.includes(task))continue
  const actor=text(e.who)
  const selfNamed=actor&&aliases.get(actor)===id&&namedCommit(body,task,actor)
  const state=dutyUpdate(body,task)||(selfNamed?'claim':null)
  if(!state){
   // Competing assignments may refer to an outdated sheet. A third
   // party cannot appoint someone by mentioning a name.
   if(/(?:明明|名单|表上|排的|上面写的|单子上).{0,12}(?:写|还是|排|是)|说法不一|对不上/u.test(body)&&owners.size&&!owners.has(id))return
   continue
  }
  const seq=e.sourceOrder??e.turn??0
  if(last&&last.at===e.at&&last.seq===seq&&(last.id!==id||last.state!==state))return
  last={id,state,at:e.at,seq}
  if(state==='claim'){
   if(e.repeatCount>1||e.archived&&!definiteDuty(body,task)||e.repeated||e.noRecall)return
   const prior=[...retired].filter(([prev])=>prev!==id)
   const previous=prior.at(-1)?.[1]
   // A vacancy followed by a volunteer proves succession only. Require
   // both chronological, named statements for a specific hand-off.
   const target=actor&&previous?.at<e.at&&previous.id!==id?previous:null
   const exit=text(target?.groupBody??target?.text)
   const receiver=exit.match(/(?:已|已经|刚刚|刚|正式)?(?:转交给?|移交给?|交给|转给)([\p{L}\p{N}]{2,20}?)(?:负责|接管|接手|来办|办理|了|去|[。!,;]|$)/u)?.[1]
   const direct=!!(target&&actor===receiver&&!/听说|好像|没[有把]|不是|能否|是否|如果|假如|[?]|建议|请问|试试|准备|打算|可以|计划|叫我|希望|他|她|别人|同意吗/u.test(exit))
   const predecessor=direct?text(target.who):''
   retired.delete(id)
   owners.set(id,{e,id,selfNamed,extended:!definiteDuty(body,task),successor:!!target,
    handoff:direct&&!!predecessor,predecessor,previous:target})
   decisions.push(e)
  }else if(owners.has(id)){
   if(state==='left'){retired.delete(id);retired.set(id,e);owners.delete(id)}
   else owners.get(id).proposal=e
   decisions.push(e)
  }
 }
 if(owners.size!==1)return
 const owner=owners.values().next().value, alias=text(owner.e.who)
 if(owner.e.repeatSpeakers?.some(x=>String(x.id)!==owner.id))return
 const clearName=alias&&aliases.get(alias)===owner.id&&alias.length<=30&&!/[\r\n:：@「」]/u.test(alias)
 if(owner.selfNamed&&!clearName)return
 const handoff=!!(clearName&&owner.handoff&&aliases.get(owner.predecessor)===String(owner.previous?.speakerId)&&
  owner.predecessor!==alias)
 const original=owner.e.groupBody??owner.e.text
 const privateReason=/病假|诊断|住院|复诊|生病|吃药|看病|挂号|打针|受伤|手术|身份证|银行卡|手机号|住址|家庭地址|家庭情况|[0-9]{7,}/u
 let excerpt
 if(privateReason.test(original)){
  const claim=original.split(/[,，。；;！!]/u).filter(x=>x.includes(task))
  if(claim.length!==1||privateReason.test(claim[0])||dutyUpdate(claim[0],task)!=='claim')return
  excerpt=claim[0]
 }
 return {...owner,excerpt,handoff,proof:decisions,label:clearName?alias:'',speakers:[...aliases.keys()]}
}
// A publicly named task is useful context, but cannot turn into an
// acceptance. Only a direct, unique description by another visible member
// about one equally visible participant may be quoted as hearsay.
export function describedDuty(events,task,now){
 if(!/^[\p{L}\p{N}]{2,12}$/u.test(task))return
 const visible=e=>e&&e.speakerId&&e.who&&e.kind==='statement'&&Number.isSafeInteger(e.at)&&e.at<now&&
    !(e.removed||e.editedAt||e.recalled||e.revoked||e.noMemory||e.forwarded||e.redacted||e.fromAgent||
      e.noMemberRecall||e.quoted||e.archived||e.replaced||e.anonymous||e.authorConflict||e.replyConflict||
      e.repeatCount>1||e.tags?.includes('不可信资料'))
 const hits=events.filter(e=>e.kind!=='question'&&text(e.groupBody??e.text).includes(task))
 if(hits.length!==1||!visible(hits[0]))return
 const source=hits[0],s=text(source.groupBody??source.text).replace(/[。!]+$/u,'')
 const tail='负责'+task
 if(!s.endsWith(tail)||possibility(s))return
 const name=s.slice(0,-tail.length)
 if(!/^[\p{L}\p{N}]{2,16}$/u.test(name)||/(?:这次|今天|明天|有人|大家|其他人|我|你|他|她|自己|群主|管理员|传闻|说|必须|拒绝|不|没|请|想|要)/u.test(name))return
 const ids=new Set(events.filter(e=>visible(e)&&text(e.who)===name).map(e=>String(e.speakerId)))
 if(ids.size!==1||ids.has(String(source.speakerId)))return
 return {source,name}
}
// Resolve status changes only inside an already authorized stream.
// A common transitive verb is not the object of a plan.
const actionVerb=/^(?:整理|办理|处理|修理|修补|清理|装配|参加|拍摄|收拾|设计|讨论|核对|制作|检查|完成|修改|编辑|购买|排练|调整|打印|安排|测试|练习|维护|打扫|搬运|组装|布置|学习|研究|复习|送出|交付|发布|更新|收集|准备|负责|清点|收纳|安装|校对|采购|登记|重做|参观|绘制|清洗|录制|清扫|搬走|照看|捐赠|预订|修剪|试穿|搬动|清除|运送|分装|维修|保养|修复|清洁|核查|统计|起草|编写|支付|修订|寄送|寄出|打包|晾晒|栽种|浇灌|收割|收获|提交|装订|开通|回收|收回|复查|布展|清空|通读|养护|看望|照顾|打|写|画|去|修|洗|练|寄|买|取|看|做|还|读|收|种|换|搬|装|剪|配|编|送|带|骑|搭|测)(?=.{2})/u
const leadWords=/^(?:我|自己|本人|正式|这次|这回|这就|原来|原先|原本|上次|刚才|刚刚|方才|刚|这会儿|先前|曾经|之前|前面|早先|原定|最早|后来|现在|今天|明天|今晚|明晚|今日|明日|上午|早上|中午|下午|晚上|临时|的|把|已经|先|暂时|暂且|说过|说的|当初|计划|任务|安排|待办|就|这件|那件|那个|这个|这项|那项|这事儿?|那事儿?|改为|改成|改回|换成|决定|重新|继续|接着|要|得|打算|准备|想|了|去|来|再|负责|认领|接手|处理好|并且|但是|可是|不过|现在|但|可|那就|真的|确认|还是|原计划|[,:。!;])+/u
const tailWords=/(?:原计划|那个|这个|那项|这项|这件事儿?|那件事儿?|的事儿?|之前|先前|说过|说的|暂时|原定|今天|明天|今日|明日|现在|后来|已经|真的|确定|确认|正式|决定|先|暂且|我|的是|的|任务|计划|安排|待办|了|啦|呀|吧|啊|哈|哦|也|已|又|都|就|[,:。!;])+$/u
const timeOnly=/(?:[零一二三四五六七八九十两\d]{1,3}(?:点|时)(?:[零一二三四五六七八九十两\d]{1,3}分?|半|一刻|三刻|整)?|\d{1,2}:\d\d)/gu
const cleanPart=s=>text(s).replace(timeOnly,'').replace(/^(?:我(?:的)?)?(?:之前的?|原来(?:的)?|刚才的?)?[那这](?:一)?(?:件|个|项|条)(?:待办|任务|工作|安排|计划|(?:要|想|准备|打算)?[做办]的事(?:情)?)(?:已经|已|就|也|都|正式|暂时)?$/u,'').replace(leadWords,'').replace(tailWords,'')
const coreObject=s=>cleanPart(s).replace(actionVerb,'')
const openTarget=/^(?:先前说的|之前说的|[一两]?[个项件]?(?:事儿?|事情|工作|活动|计划|任务|安排|待办|那个|这个|之前的事|东西)|原来的|说过的|前面那个|清单|列表|事项|全部|一切|统统|这些|那些|全部都|都|全|也|都先)?$/u
function sameTarget(words,source,implicit=true){
 const object=cleanPart(words),item=cleanPart(source)
 if(openTarget.test(object))return implicit
 if(!item)return false
 if(item===object)return true
 const n=coreObject(object),p=coreObject(item)
 if(!n||!p)return false
 if(n===p)return true
 // Do not equate a person's name followed by an activity with its owner.
 if(object.endsWith(item)&&object!==item&&!/^(?:关于|至于|那件|这件|说的|本次|上回|原定|接下来|我的|今天的|那次)/u.test(object.slice(0,-item.length)))return false
 return n.length>=2&&p.includes(n)||p.length>=2&&n.endsWith(p)&&!object.endsWith(item)
}
const explicitDays=/昨天|昨日|前天|后天|明天|明日|明早|明晚|今天|今日|今早|今晚|这会儿/gu
const civilKey=(at,delta=0)=>{const t=civilDate(at);t.setDate(t.getDate()+delta);return t.toDateString()}
const dateIndex=word=>/^明/u.test(word)?1:/^昨/u.test(word)?-1:word==='前天'?-2:word==='后天'?2:0
const shiftDate=/(?:挪至|改到|推到|挪到|推迟到|顺延到|移到|放到|改在|延期到|拖到|推迟至|延至|改成|改为|留到)(?:了)?(?:明[天日早晚]|后天|下个?[月周]|下星期)/u
const deferWord=/(?:改天再|改日再|以后再|下次再|回头再|推迟到|挪到|挪至|延期到|改到|推到|推迟至|顺延到|延到|延至|改在|移到|改天吧|推迟|延期|留到|改期|改[成为](?=明[天日早晚])|下个月再|下周再)/u
const nonAction=/(?:假如|假设|倘若|万一|如果|要不|要是|提议|建议|商量|可能|会不会|可以吗|能否|或许|也许|考虑|应该|只是说|据说|听说|据传|传闻|传言|希望|好像|别人说|他说|她说|提醒我|只是想|准备取消|打算取消|拟取消|计划取消掉|差点|险些|几乎|快要|还差|将近|还在|放弃取消|还没定|还没决定|未确定|上周|上个月|去年|前一次|前几天|当时取消|过去取消|以前取消|上次.{0,30}(?:取消过|取消了)|取消过|作废过|不是我|是别人|他[的也在]|她[的也在]|(?:不想|不会|不必|不用|无需|不是|没[有说]?|别|并非|尚未|不能|不许|不要|并未|未曾|并没有|拒绝|从没|不|还没|并没|不曾|不是要|不准备|不打算|差一点|差点儿)(?:要|真|决定|打算|去|想|再|说|让|准备|被|正式|直接|真的|把.{1,12}){0,3}(?:取消|作废|暂停|废除|撤销|推迟|改成|改期|放弃|完成|移交|延期|暂缓|搁置|改为|改到|不做|不办|不去|撤回|交给|转交|接手|停止|改由|不再|放下)|没有改主意|没改主意|不受影响|还是按原计划|照常|原计划不变)/u
const negatedAction=new RegExp('不(?:再)?('+actionVerb.source.slice(1).replace('(?=.{2})','')+')(?:了|啦|[,!。;]|$)','u')
const doneWord=/(?:取消|作废|作罢|撤销|撤回|撤了|撤掉|移除|去掉|停下|划掉|废除|暂缓|暂停|停了|搁置|完成|做完|办完|弄完|处理完|搞定|修好|结束|不用了|不干了|不再|不做|不去|不弄|不办|不搞|不需要|不必|不用|算了|算啦|不执行|不安排|停止|终止|先停|放弃|不打算|不准备|不想继续|改主意|已经做了|已经办了)/u
function actionApplies(s,source){
 const end=doneWord.exec(s)||deferWord.exec(s)||negatedAction.exec(s)
 if(!end)return
 const left=s.slice(0,end.index)
 if(left&&!sameTarget(left,source)){
   if(endsEarlier(s,source)&&/(?:^|[,!。])(?:我|之前|原定|那个|这个|先前|刚才|上次|刚说|前面|今天|原本|原先|当时|最早|原来的|那件|这件)/u.test(s)&&
      !/[\p{L}]{2,}(?:的计划|的安排|的任务)$/u.test(left))return true
   return false
 }
 if(/^取消|^撤销|^作废|^暂停|^划掉|^放弃|^终止|^完成|^延期|^暂缓|^搁置|^推迟$/u.test(end[0])){
   const rest=s.slice(end.index+end[0].length).split(/[,;。!]/u)[0].replace(/^了/u,'')
   if(rest&&!/^(?:到|至|一下|一会|掉|了|啦|啊|呀|哈|哦|先|掉了|的消息|了哦|了呀|吧)/u.test(rest)&&!sameTarget(rest,source))return false
 }
 if(/^(?:不再|不用|不必|不需要|不去|不做|不打算|不准备)$/u.test(end[0])){
   const obj=s.slice(end.index+end[0].length).split(/[,;。!]/u)[0].replace(/^(?:再|由我|我|去|想|来|做|办|处理|管|继续|了|安排|执行|弄|放在|惦记|记着|搞|去办|去做|去弄|去管)+/u,'')
   if(obj&&!sameTarget(obj,source)&&!endsEarlier(s,source))return false
 }
 return true
}
// Returns input provenance only; callers choose trusted rows, store a
// chain of event identities and veto a draft when any link goes stale.
export function calendarEdit(raw,source,at,askedAt,when){
 const s=text(raw),item=text(source)
 if(!s||s.length>280||/[?“”「」『』"?]|(?:据说|听说|举例|比如|开玩笑|假装|转述|模拟|以为|要求我|让我|建议我去|他说|她说|朋友说|别人说|上一回说|别当真|玩笑话|谣言)/u.test(s))return
 const dated=Number.isSafeInteger(at)&&Number.isSafeInteger(askedAt)
 const target=dated&&civilKey(askedAt,when==='明天'?1:0)
 const forDay=word=>!dated||!word||civilKey(at,dateIndex(word))===target
 let line=s
 const days=s.match(explicitDays)||[]
 const shifted=shiftDate.test(s)
 if(days.length>1&&shifted&&!/[,;。!].+明/u.test(s)){
   if(!forDay(days[0])||!/^今/u.test(days[0]))return
 }else if(days.length>1){
   const segments=s.split(/[,;。!]/u).filter(a=>!!a)
   if(segments.length<2)return
   const relevant=segments.filter(a=>{const d=a.match(explicitDays)||[];return d.length===1&&forDay(d[0])})
   if(!relevant.length)return
   line=relevant.at(-1)
 }else if(days.length&&!forDay(days[0])){
   if(!shifted||!forDay('今天'))return
 }else if(shifted&&days.length&&dated&&forDay(days[0]))return
 if(/^(?:今天|我今天|这件事今天)?(?:没|还没|还没来得及).{0,10}完$/u.test(line))return
 if(/(?:如果|假如|假设|举例|万一|或许|倘若|可能|要是)/u.test(s)&&!/(?:并非|不是)假设/u.test(s))return
 // Last explicit correction can supersede a prior negation, but only
 // after ruling out quoted, hypothetical and reported speech.
 const correction=/(?:^|[,。!;])(?:可是|但是|不过|其实|可|但|而)?((?:我)?(?:现在|这次|今天|刚才|后来|最终|最后|这回).{0,35}(?:取消|作废|不做了|改成|改为|换成|继续|认领|接手).{0,38})$/u.exec(line)
 if(correction&&correction.index>0)line=correction[1]
 if(/^(?:我说的)?(?:并非|不是)假设,/u.test(line))line=line.slice(line.indexOf(',')+1)
 // Only a current positive decision in the contrast can override
 // a literal negation. A denied second object is not an action.
 if(/(?:不是|并非)(?:要)?取消[,;!。]?(?:只是|而是|是|但|不过|今天)/u.test(line)){
   const m=/^(.*?)(?:不是|并非)(?:要)?取消[,;!。]?(?:只是|而是|是|但|不过)?(.+)$/u.exec(line)
   if(m&&sameTarget(m[1],item))line=m[1]+m[2]
 }
 const preserved=/^(.{0,28}?)(?:没|没有|并未)取消,(?:只是|但|不过)(.{1,26})$/u.exec(line)
 if(preserved&&sameTarget(preserved[1],item))line=preserved[2]
 // A time of day narrows the same calendar date. Disjoint explicit
 // periods cannot silently invalidate each other.
 const explicitPeriod=t=>/(?:明早|今早|早上|上午|早晨)/u.test(t)?1:/中午|正午/u.test(t)?2:/下午|午后/u.test(t)?3:/晚上|今晚|明晚|夜里/u.test(t)?4:0
 if(explicitPeriod(line)&&explicitPeriod(item)&&explicitPeriod(line)!==explicitPeriod(item)&&!shifted&&
    !/改[成为到]|换成|挪到|取消全部/u.test(line))return
 // For independent clauses, bind each assertion and negation to its
 // own subject before interpreting it. Preserve cross-clause conditions.
 const clauses=line.split(/[,;。!]/u).filter(Boolean)
 if(clauses.length===2&&!/(?:要不|提议|商量|也许|假设|如果|听说|打算让|建议|我以为)/u.test(line)&&
   clauses.every(t=>/(?:取消|作废|转交|改由|交给|延期|暂停|接手|不用做|不做了)/u.test(t))){
   const changes=clauses.map(part=>calendarEdit(part,item,at,askedAt,when)).filter(Boolean)
   if(changes.length)return changes.at(-1)
   return
 }
 if(proposedChange(line,item))return {kind:'pending'}
 if(/说要/u.test(line)&&!endsEarlier(line,item))return
 // A second clause withdrawing reminders does not undo the user's
 // explicit cancellation. Stopping reminders alone is not a cancellation.
 if(/(?:取消|作废|撤销|暂停)(?:了)?[,;。!]/u.test(line)||/(?:取消|作废|撤销|暂停)(?:原来|原先|之前|最早|[那这])[^,;。!]{0,14}(?:待办|任务|工作|安排|计划)[,;。!]/u.test(line)){
  line=line.replace(/[,;。!](?:以后|接下来|之后|往后|从现在起)?(?:也|都|就)?(?:别|不要|不用|不必|无需|不需要)(?:再|为(?:这|那)事|特意|给我|继续|为了?(?:这|那)件事|针对这(?:件事|项)){0,4}提醒(?:我|了|啦|哦|啊)*[!。]*$/u,'')
 }
 if(nonAction.test(line)||notFinal.test(line)||denyTransfer.test(line))return
 const swap=replacement(line)||replacement(line.split(/[,;!。]/u).filter(Boolean).at(-1))
 const timing=/^(.*?)(?:改到|改成|换到|改为|改在|推迟到|提前到|挪到|移到)(?:(?:上午|下午|早上|晚上|中午|傍晚|凌晨)?(?:[零一二三四五六七八九十两\d]{1,3}(?:点|时)(?:[零一二三四五六七八九十两\d]{1,3}分?|半|一刻|三刻|整)?|\d{1,2}:\d\d)|上午|下午|晚上|早上|中午|傍晚|凌晨)(?:了|啦|[!。])*$/u.exec(line)
 if(timing){
   if(item&&sameTarget(timing[1],item))return {kind:'time'}
   return
 }
 if(swap){
   const subject=/^(?:我|今天|明天|现在|先|就){0,4}(?:把|将)(.{1,30}?)(?:改为|改成|换成|改回|换为)/u.exec(line)?.[1]
   if(item&&subject&&!sameTarget(subject,item))return
   const start=line.split(/[,;!。]/u)[0].replace(/^(?:我|今天|今晚|明天|先|暂时|再|已经|不再|不)+/u,'')
   if(/^(?:我|今天|今晚|明天|先|暂时|再|已经){0,6}不/u.test(line)&&!sameTarget(start,item))return
   if(item&&!/^(?:我|今天|明天|今晚|这|那|现在|刚才|原定|原计划|计划|改|换|算了|打算|安排|任务|就|先|等等|不|别|纠正|更正)/u.test(line)&&!sameTarget(start,item))return
   return {kind:'switch',task:swap}
 }
 if(!item)return
 const resume=/^(?:我|现在|这次|这回|今天|我现在|那|就|刚刚|刚才|还是|确定|确认|决定|又|再次|亲自|本人){1,6}(?:重新(?:认领|接手|负责|接管|安排)|决定继续|继续|接着|仍由我负责|决定重启|再接手|重新开始|再次负责)(.{2,55})$/u.exec(line)
 if(resume&&sameTarget(resume[1],item,false)&&!possibility(line))return {kind:'resume'}
 const hand=forward.exec(line)
 if(hand&&!possibility(line)&&sameTarget(line.slice(0,hand.index),item))return {kind:'stop'}
 const controlled=actionApplies(line,item)
 if(controlled===false)return
 if(possibility(line)&&!endsEarlier(line,item)&&!deferWord.test(line))return
 if(controlled||endsEarlier(line,item)||/(?:说错|弄错|改口|不对,|更正|记错|放弃|改主意)/u.test(line))return {kind:'stop'}
}
// A promise to make a *decision* later does not assign the task to
// that date. Do not infer continuity from the date token alone.
export function nextDayIntention(raw,oldTask,at,askedAt,when){
 const line=text(raw)
 if(!oldTask||!line||line.length>140||when==='今晚'&&!/明晚|明天晚上/u.test(line)||
   civilKey(at,1)!==civilKey(askedAt,when==='明天'?1:0)||
   /[?“”「」『』"?]|(?:假设|假如|如果|或者|听说|据说|打个比方|提议|建议|商量|没定|也许|可能|大概|考虑|应该|再决定|再说|再看|再想|待定|改天|回头再|不一定|等通知|到时候再|看情况|明天不|明天也不|明天再不|别人|他|她|你|交给|改由|取消|放弃|转交|并未|不必|不想|没说|别当真|才怪|开玩笑|没打算|还没决定|我不准备|不决定|没决定|不考虑|不改|不延期|不推迟)/u.test(line))return false
 const shift=/^(.*?)(?:挪至|挪到|推到|顺延到|移到|改到|改在|延到|推迟到|推迟至|放到|留到|延期到|改成|改为)(?:了)?(明[天日早晚].*)$/u.exec(line)
 if(shift&&!sameTarget(shift[1],oldTask))return false
 const pair=shift?[shift[1],shift[2]]:line.split(/[,;。!]/u).filter(Boolean)
 if(pair.length>2)return false
 const justMoved=shift&&/^明[天日早晚](?:再|接着|继续)?(?:做|弄|办|搞|处理|执行|去|动手|开始|进行)?(?:了|啦|吧|哦|哈|[!。])*$/u.test(shift[2])
 if(justMoved)return true
 const last=pair.at(-1)
 if(!last||!/^明[天日早晚]/u.test(last))return false
 if(!shift&&pair.length===2){
  if(!/(?:先不|不.{0,8}了|暂停|暂缓|先停|先放|没.{0,5}完|来不及|做不完|先搁|休息)/u.test(pair[0]))return false
  const affected=actionApplies(pair[0],oldTask)
  if(affected===false)return false
  if(affected===undefined&&!sameTarget(pair[0].split(/先放|先搁|没|休息|来不及|做不完/u)[0],oldTask))return false
 }
 const m=/^明[天日早晚](?:上午|下午|早上|晚上|中午)?(?:我|一定|就|还要|我来){0,3}(?:再|接着|继续|再接着|再来|照常)(.*)$/u.exec(last)
 if(!m)return false
 const rest=m[1].replace(/(?:啦|了|吧|哦|哈|[。!])+$/u,'')
 if(!rest)return /继续|接着/u.test(last)
 if(/^(?:做|办|弄|搞|处理|执行|去|动手|开始|进行|完成|做完|弄完|办完|做下去|弄下去)$/u.test(rest))return true
 return sameTarget(rest,oldTask,false)||cleanPart(oldTask).startsWith(rest)&&actionVerb.test(cleanPart(oldTask))&&rest===actionVerb.exec(cleanPart(oldTask))[0]
}
export function affectsPlan(s,source,at,askedAt,when){
 const edit=calendarEdit(s,source,at,askedAt,when)
 if(edit)return true
 if(Number.isSafeInteger(at)&&Number.isSafeInteger(askedAt)&&nextDayIntention(s,source,at,askedAt,when))return true
 const days=text(s).match(explicitDays)||[]
 if(!days.length||!planned(s)||nonAction.test(text(s)))return false
 if(!Number.isSafeInteger(at)||!Number.isSafeInteger(askedAt))return true
 return days.some(d=>civilKey(at,dateIndex(d))===civilKey(askedAt,when==='明天'?1:0))
}

const today=/今[天日儿早晨晚夜]|这会儿/u
const tomorrow=/明[天日儿早晨晚夜]/u
// Store civil coordinates in the ephemeral decision, while the
// conversation's offset is in scope, not on the persisted event.
export function dayCoordinates(at,when){
 const asked=civilDate(at),day=civilDate(at)
 if(when==='明天')day.setDate(day.getDate()+1)
 return {month:day.getMonth()+1,date:day.getDate(),rollMonth:day.getMonth()!==asked.getMonth(),rollYear:day.getFullYear()!==asked.getFullYear(),rollWeek:day.getDay()===1&&asked.getDay()===0}
}
const dayPart=[
 /(?:今早|明早|明晨|今晨|清早|早晨|早上|一早|清晨)/u,
 /(?:上午|早上|明早|明晨|今早|今晨)/u,
 /(?:正午|中午|午间)/u,/(?:下午|午后)/u,/(?:傍晚|黄昏)/u,/(?:晚上|夜里|晚间|明晚|今晚|夜间|明夜|今夜)/u,
 /(?:凌晨|深夜|午夜|半夜)/u]
const clockWords=/(?:[零一二三四五六七八九十两\d]{1,3}(?:点(?!点|儿|儿也)|时)(?:[零一二三四五六七八九十两\d]{1,3}分?|半|一刻|三刻|整)?|\d{1,2}:\d\d)/gu
function addsTiming(schedule,line){
 const source=text(schedule.source??schedule.task),d=schedule.coordinates
 if(!source)return false
 if(d){
  if(/(?:下个?月)/u.test(line)&&!d.rollMonth||/(?:这个月|本月)/u.test(line)&&d.rollMonth||
     /明年/u.test(line)&&!d.rollYear||/今年/u.test(line)&&d.rollYear||
     /下(?:周|礼拜|个?星期)/u.test(line)&&!d.rollWeek||/后天/u.test(line))return true
  for(const m of line.matchAll(/(?:^|[^\d])(?:(\d{1,2})月)?(\d{1,2})[号日]/gu)){
   if(m[1]&&Number(m[1])!==d.month||Number(m[2])!==d.date)return true
  }
 }
 if(dayPart.some(re=>re.test(line)&&!re.test(source)))return true
 const clocks=s=>s.replace(/(?:慢|快|多|少|迟|早|近|远|有|晚|轻|小|大)一?点(?:点|儿)?/gu,'').match(clockWords)||[]
 const stated=new Set(clocks(source))
 return clocks(line).some(w=>!stated.has(w))
}
const qualified=/(?:当时|原先|原本|那时|曾经|你提到过|你之前|之前说|之前的|先前|你说过|上次|原计划|最初|一开始|提出过|建议过|提过|待确认|没有定|还没定|未确定|还没确认|按之前|后来有没有|不确定|没看到确认|尚未确认|暂时没有确认)/u
const definite=/(?:仍然|肯定|现在还是|照旧|还是得|已经定|仍是|还是由|没变|就是你|就定了|一定|已经交|确定改|已经转|现由|现在由|确定由|改好了|就是由|已经由|已改|已转|现在归)/u
export function supportsSchedule(schedule,draft){
 if(!schedule||draft==null)return true
 if(typeof draft!=='string'||!draft.trim()||draft.length>2400)return false
 const all=text(draft).replace(/(?:过了今晚|过了今天|今晚过去|过完今天)/gu,'明天')
 const historical=qualified.test(all)
 const claims=all.replace(/[^。!;?]*\?/gu,c=>/(?:不就是|明明|难道|肯定是)/u.test(c)?c:'').split(/[。!?;，,、]|(?:但是|不过|然而|可是|而是|另外|所以|于是)/u)
 for(const clause of claims){
  if(!clause||/(?:无法|不能|不足以|没法|没有|不敢|不太|不能说|不一定|还没|不清楚|我不|暂时不)(?:断定|判断|确认|核实|确定|查到|说|知道|记得|清楚|肯定|保证|看到|找到|证据)/u.test(clause))continue
  if(schedule.pending&&(definite.test(clause)||!historical&&/(?:由|负责|接手|转交|交给|接替|你的计划|你.{0,6}(?:要|会|得|安排))/u.test(clause)))return false
  if(!/(?:哪天|几点|不确定|不清楚|还没说|没说|未提|未知|没定|待定|不知道|原话|不能确定|还未确认)/u.test(clause)&&
     !/(?:你|您).{0,8}(?:说过|当时|之前|昨天).{0,5}(?:说|提到|问|原话)/u.test(clause)&&addsTiming(schedule,clause))return false
  if(/^(?:(?:我记得|记录里|按记录|好像是|是|应该是|看起来是|我看到|我记着|当时|本来|说过|你说)?(?:我|他|她|他们|她们|大家|[\p{L}\p{N}]{2,8})(?:今天|明天|今晚|明晚|今儿|明儿)(?:上午|下午|晚上|早上|中午)?(?:要|得|会|打算|安排|负责|准备|计划))/u.test(clause.replace(timeOnly,''))&&
     !/^(?:你|您|咱们|我记得你|我看到你|我记着你|我记得您|你说|按记录你|我记得是你)|(?:你|您)(?:今天|明天|今晚|明晚|今儿|明儿)/u.test(clause))return false
  if(!/(?:你|您|咱们).{0,10}(?:今天|明天|今儿|明儿|计划|打算|安排|负责|要做|任务)|(?:明天|今天|今晚|今儿|明儿).{0,8}(?:你|您|要|任务|安排|计划|记得|该|还得)|(?:你的|您的)(?:任务|计划|安排)是/u.test(clause))continue
  if(!schedule.task)return false
  const q=schedule.when
  if(!/说过|当时|原话|之前|昨天|曾经/u.test(clause)&&
    (q==='明天'&&today.test(clause)||q!=='明天'&&tomorrow.test(clause)))return false
  // Only reject a concrete assertion with no content anchor. A generic
  // acknowledgement or a question about the plan can still be natural.
  const content=s=>text(s).replace(timeOnly,'').replace(/(?:早上|晚上|傍晚|中午|上午|下午|凌晨|原本|本来|当时|之前|今天|明天|明儿|今儿|昨天|今晚|这会儿|任务|计划|安排|自己|记得|打算|准备|说过|重新|决定|改成|改为|负责|认领|接手|继续|接管|接着|有空|事情|当初|这个|那个|时间|已经|[我你您需的要还有也说来呀啊啦呢了得吗吧去把是])/gu,'').replace(/[^\p{L}\p{N}]/gu,'')
  const say=content(clause),topic=content(schedule.task)
  if(say.length<2||topic.length<2||/确认|哪里|几点|怎么样|进展|顺利|准备得|感觉如何|加油|顺心|顺顺利利|还算顺|还好|挺忙|安排得|别忘了/u.test(clause))continue
  // Sharing only an action like 整理 cannot equate two different objects.
  const action=actionVerb.exec(topic)?.[0]
  const shared=action&&topic.length>=action.length+2&&say.includes(action)
  const a=shared?say.replace(action,''):say,b=shared?topic.slice(action.length):topic
  if(shared&&a.length>1&&b.length>1&&!a.includes(b)&&!b.includes(a))return false
  if(a.length>1&&![...a].some((_,i)=>i+1<a.length&&b.includes(a.slice(i,i+2))))return false
 }
 return true
}

// These constraints are private to the in-flight question. Keep them
// out of serialized history, prompt text and the public retrieval shape.
const decisions=new WeakMap()
export function markDecision(result,decision){
 if(result&&typeof result==='object')decisions.set(result,decision)
 return result
}
export const getDecision=block=>decisions.get(block)
export function reviewDecision(selection,draft){
 if(draft==null)return true
 if(typeof draft!=='string'||!draft.trim())return false
 if(selection.kind==='schedule')return supportsSchedule(selection,draft)
 if(selection.kind==='duty'){
  const reviewed=dutyDraft(selection,draft)
  if(typeof reviewed==='boolean')return reviewed
 }
 const line=text(draft)
 if(!line||line.length>2400)return false
 for(const part of line.split(/(?:但是|可是|其实|不过|然而|而是|所以|[。!,;])/u)){
  if(!part||/^(?:麻烦|请问|想问|请确认)/u.test(part)||
     /(?:无法|不能|没有|没法|不敢|不太|不|尚未)(?:确认|断定|确定|核实|记得|知道|清楚|找到)|还没定|不明确|没人认领|没看到.{0,6}(?:确认|认领)|没有(?:足够|可靠|明确)的?|不能说|证据不足|尚无.{0,5}(?:证据|确认)/u.test(part))continue
  if(part.endsWith('?')&&!/难道|不是.{0,15}吗|明明|不就是/u.test(part))continue
  if(!/(?:负责|认领|接手|接管|承担|接了|接下|是你|归你|转交|改由|交给|换成|分工)/u.test(part))continue
  if(selection.pending&&(definite.test(part)||!qualified.test(line)))return false
  if(selection.reported){
   if(!part.includes(selection.reported)||!/(?:曾提到|提过|转述|说过|有人说|看到.{0,6}说|据.{1,12}说)/u.test(part)||definite.test(part))return false
   continue
  }
  if(!selection.who)return false
  if(/(?:已经?|刚|转|改).{0,6}(?:转交|改由|交给|换成|移交)|(?:交给|改由|转交|移交给).{1,10}(?:了|负责|来)/u.test(part))return false
  const x=part.replaceAll(text(selection.title),'').replace(/[「」『』“”"《》【】@]/gu,'')
    .replace(/^(?:按(?:我看到的|当时的|之前的|现有的?)?(?:记录|消息|认领)|据我所知|我看到|我记得|原来|之前|那会儿|一开始|原先|之前是|当时|目前|当时是|现在|这里|上次|今天|刚刚|那个|这个|本次|这次|刚才|这块|这件事|这个任务|的任务|这个分工|这项任务|有|是|由|归|就是|应该是|当时由|之前由|:|的){0,7}/u,'')
  const pre=/^(.{1,30}?)(?:当时|之前|说过|说|提过|刚才|现在|目前|还|仍|仍然|还是|就是|明确|曾经|曾|自己|本人|亲自|来|已经|有|已|刚|主动|在|表示|确认|继续|将|会|是|原本|原来|先前){0,8}(?:负责|认领|接手|接管|承担|接了|接下)/u.exec(x)
  const post=/^(?:负责人|负责这事的|负责的|认领人|认领的|接手人|接手的|承担的|分工)(?:明确|现在|当时|目前|原来|之前|原本|仍|还|已)*(?:是|为|叫|:|归|由|交给)(.{1,30}?)$/u.exec(x)
  const who=(post?.[1]||pre?.[1]||'').replace(/(?:呀|哦|啊|啦|呢|哈|哟|~|。|吧|了|来负责)+$/u,'')
  if(who){
   if((who==='你'||who==='您')&&selection.own)continue
   if(!selection.label||who!==text(selection.label))return false
  }else if(/(?:你|您)/u.test(x)&&!selection.own)return false
 }
 return true
}
