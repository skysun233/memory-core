// Interpret only a complete public utterance already authorized by the
// group resolver. A scoped predicate never transfers ownership by itself.
import {selectDuties,recheckDutyClaims} from './division-evidence.mjs'
const text=x=>String(x??'').normalize('NFKC').replace(/\s+/gu,'')
const blocked=/转述|传话|说过|声称|号称|要我|叫我|喊我|让我|问我|提议|建议|听说|据说|引用|转发|听见|传闻|有人说|[他她]说|听到|提到|举例|如果|假设|假如|要是|也许|或许|万一|估计|可能|考虑|有空再|应该|试试|打算|能否|是否|说不定|大概|暂定|拟定|听错|搞错|猜|开玩笑|代替|帮忙说|角色|例句|这句话|重复|模仿|玩笑|以前|原先|原来|本来|之前是|过去是|信不信|[「“『"‘”」』’‘:：]/u
const pending=/还没定|未确定|待定|没确定|不确定|没确认|未确认|未定|需要再问|不敢确定|不一定|再确认|还没确认|要问一下|得问问|还没商量/u
const denial=/不是我|不归我|不再|不用我|不[想能敢愿做去接]|没法|我没(?!问题)|无力|不能做|做不[来动到]|没空|退出|请假|出不来|来不了|去不了|不行了|办不了|搞不定|撤下|换人|来不及|算了|交给别人|我拒绝|赶不上|没时间|让别人|实在不行|处理不了|换个人/u
const renounce=/不再(?:接手|负责|担任|接|管|做|弄|去|来|干|承担|认领)|不能[去做接]|(?:我|咱)(?:也|现在|暂时|目前|这次)?(?:不能|没法|无法|没办法)(?:再|继续)?(?:来|去)?(?:负责|承担|接手|接下|接管|担任)(?!人|吗|么)|做不了|我不去了|我没法|没法(?:再)?(?:办|做|处理|干|去)|我(?:先|正式|只好|得|要|就)?(?:退出|撤了|算了|不[接干做去]了)|退出了|退出来|来不了|去不了|赶不上|换别人|撤下来|不归我了|换个人|换人吧|无法(?:继续|参加|负责)|麻烦换人|接不了|做不来/u
const deniedExit=/不是.{0,4}退出|没有.{0,4}(?:退出|放弃|撤下)|未退出|不退出|拒绝退出|不能退出|不要退出|没人退出|不打算退出|没有说|并未|并不是|不是说|不是要|不是不|没说过|别误会|不会退出/u
const prefix=/^(?:那就|好的?|这次|这回|这就|本次|今日|今晚|今天|明天|现在|那|行|接下来|这边|至于|关于|那个|这个|刚刚|好嘞|收到|知道了|交接后|另外|干脆|已经|确定|就|还是|那我这边|说好|嗯嗯?|没问题){0,5}/u
const role=/^(?:这次的|这个|本次的|这份|那份|那个|这项|那项|这件|那件|的)?(?:事情|工作|任务|部分|岗位|活儿?|事儿?|事务|这一项|一项|一栏|这一栏|这块|这个活|这摊|这件事|这一块|这事)?/u
const tail=/(?:就行|一下|就好|搞定|了|啦|哈|啊|哦|呀|呢|哟|嘛|哒|喽|~|!|。){1,4}$/u
const label=/^[\p{L}\p{N}]{2,18}$/u
const asView=(raw)=>({token:'authorized-statement',channel:'group',complete:true,rows:[{by:'p0',text:raw}]})
// The reducer sees this one utterance only, so it is used for "said".
// The state at question time is separately folded over every valid update.
export function localDuty(raw,title){
 if(!label.test(title)||typeof raw!=='string'||raw.length>196||blocked.test(raw)||denial.test(raw)||pending.test(raw)||/[?？]|吧[。!！]*$/u.test(raw))return
 const v=asView(raw)
 const res=selectDuties(v,{as:'said',kind:'commit',by:'p0'})
 if(res?.status!=='one')return
 const h=res.hits[0]
 if(h.via||h.source.slot!==0||h.actor!=='p0')return
 const at=ref=>ref?raw.slice(ref.start,ref.end):''
 const verb=at(h.verb),object=at(h.object)
 if(text(verb+object)!==title||!text(at(h.source)).includes(title))return
 const claim={kind:'commit',as:'said',hit:0,actor:'p0',by:'p0',verb,object}
 if(!recheckDutyClaims(v,res,[claim]))return
 return {verb,object,source:[h.source.start,h.source.end]}
}
// A name on a list is not an appointment. The speaker must explicitly
// take the job as well and must be the unique owner of that display name.
export function namedCommit(raw,title,alias){
 const s=text(raw),t=text(title),n=text(alias)
 if(!label.test(n)||!label.test(t)||s.length>150||blocked.test(s)||denial.test(s)||pending.test(s)||/[?]|如果|要不|大家|我们|也许|应该|他|她|别给|没有|不想|否决/u.test(s))return false
 const parts=s.split(/[,。!;]/u).filter(Boolean)
 const marker=parts.filter(p=>p.includes(t))
 if(marker.length!==1||!parts.some(p=>/^(?:那|行|好|好吧|行吧)?我(?:来|接手|接下|认领|顶上|来顶上|包了|来负责|来补上|来处理|来接手)[呀了啦哈]*$/u.test(p)))return false
 const [left,right,...extra]=marker[0].split(n)
 return !extra.length&&typeof right==='string'&&left.startsWith(t)&&
  /^(?:这项|那项|这栏|那栏|一栏|这活儿?)?(?:记在|填上|填|算在|写上|写|登记在)$/u.test(left.slice(t.length))&&
  /^(?:名下|的名字)?(?:吧|了|就行|啦|哈)?$/u.test(right)
}
export function colloquialDuty(raw,title){
 let s=text(raw)
 const name=text(title)
 if(!label.test(name)||!s.includes(name)||s.length>180||blocked.test(s)||pending.test(s))return
 const parts=s.split(/[,。;!]/u).filter(Boolean)
 const lines=parts.filter(t=>t.includes(name))
 if(!lines.length||lines.length>1)return
 const line=lines[0]
 // A short question about quantity or supplies after an explicit
 // commitment need not turn the commitment itself into a question.
 const note=parts.at(-1)
 if(parts.length>=2&&line!==note&&/^(?:要|需要|拿|买|带|打|准备|还差)?(?:几|多少)[份个张只袋箱件盒本米斤套瓶包人副把串对]*(?:呀|啊|呢)?[?]$/u.test(note))
  s=parts.slice(0,-1).join(',')
 if(/[?]|吗$|谁|是不是|要不要|能不能|可以吗|好不好|说让我|记得我/u.test(line))return
 if(renounce.test(line)&&!deniedExit.test(s)&&!/(?:他|她|同事|朋友|以为|之前|上次|听说|据说)/u.test(s)){
  const a=line.slice(0,line.indexOf(name))
  if(/(?:我|咱)/u.test(line)||/^(?:那|这|现在|至于|关于|那就|这次|这回|今天|明天|临时|已经|原定|先|[,!。])*$/u.test(a))return 'left'
 }
 if(denial.test(s.replace(/没问题/gu,''))||/不是|我没|没说|没定|要不|哪位|让[她他]|不算|先别|有空|可以试|能试|假装|建议|问问|要等|暂时|考虑|交接中|打算|都在|大家|我们|咱们|一起|[?？]|(?<!交给我|由我|我接手)吧[。!]*$/u.test(s.replace(/,(?:名单|表上|值日表|登记表|分工表)(?:里面|里|上)?(?:填|写|改成|写上|换成)[\p{L}]{2,8}吧[。!]*$/u,'')))return
 if(localDuty(raw,name))return 'claim'
 const k=line.indexOf(name),pre=line.slice(0,k).replace(prefix,''),post=line.slice(k+name.length).replace(role,'').replace(tail,'')
  .replace(/^就交给我吧$/u,'交给我').replace(/^我也(?=认领|负责|接下|接手|承担)/u,'我').replace(/^(?:算我的|我来补上|我顶上|我接了)$/u,'我来')
 if(/^(?:空出来的|空缺的|没人领的|还没人接的|剩下的|余下的)$/u.test(pre)&&/^我(?:补上|来|顶上|接手|负责|认领)$/u.test(post))return 'claim'
 if(!pre&&/^(?:算我的|算我一个|交给我吧|我来补上|我来处理|由我来办|我接下|我顶上|我接|我来|我认领|我负责)$/u.test(post)&&!/我来吧/u.test(line))return 'claim'
 if(!pre&&/^(?:(?:就|那就|由|交由|归|留给|交给|给|算|换|换成|改由|都|还是)?我(?:来|的|了|自己|本人|就|已经|正式|负责来|亲自|接着|继续|这边|去){0,3}(?:负责|认领|接手|接管|来办|来干|处理|接了|接下|包了|包|接|承包|领走了|领了|办|搞定|搞|干|做|补上|顶上|承担)?|包在我身上|我来就行)$/u.test(post)&&/我来|归我|交给我|由我|留给我|算我|就我|换我|给我|包在我|我(?:来|就|自己|本人|已经|亲自|正式)?(?:负责|认领|接手|接管|接了|接下|包|承担|处理|顶上|补上)/u.test(line))return 'claim'
 if(!post&&/^(?:(?:换|改由|换成|由)?我(?:自己|本人|这边|来|负责|接手|接下|会|现在|今晚|今天|已经|接着|去|亲自|就|继续|来帮忙|正式|来办|认领|也认领|也负责|也来|留下来|负责来|包|承包|接管|提前|顶上|补上|来干){1,4}|我接替[\p{L}]{2,6}去|换我)$/u.test(pre))return 'claim'
 if(/^(?:我把|我来把|那我把|我已经把)$/u.test(pre)&&/^(?:接下|领走|接手|认领|包下|接管|接过|承担|接了)$/u.test(post))return 'claim'
 if(/^(?:今天|明天|今晚)?(?:早上|晚上|上午|下午|中午|今晚|下课|下班|放学|散场|会后|赛后|会前|赛前)我(?:来|负责|亲自|留下来|去)$/u.test(pre)&&!post)return 'claim'
}
// Interpret only a statement about support for a commitment. Other speech
// acts and multi-clause drafts go through the existing check as well.
const outcome=/已经送出|已送出|已收工|核销|处理好了|弄完了|搞定|办妥|做完|交付|完成|做成了|拿走了|落地了|买好了|订好了|收齐|验收|妥了|去过了|落实了|已解决|已经拿到|已经处理|已经弄好|已发出|已经发了|已经成功|已经办好|已经交了|已经做好|已通知|送到了/u
const roleWords=/排给|带队|接班|分配|替补|定好由|排的|轮到|领了|安排给|安排的是|是谁的活|的活儿?$|仍然是|交由|定好由|归|交给|接手|认领|承担|负责|接下|领走|承[包接]|接了|接的|接去|包了|分工|换人|交由|分给|改由|改成|换成|接替|接管|来做|顶上|来办|会去|去做|来弄|记在|由.{1,16}来|包在|接走|算.{1,15}的|是.{1,12}的/u
const noChoice=/谁|哪位|不明|还没人|没人确认|没有人|没有.{0,4}(?:明确|确认|证据|认领)|没.{0,4}(?:确认|定下|接手|确定)|还没定|未定|不是.{0,4}负责|没法|没有.{0,4}负责|不清楚|不确定|不知道|无法|不能|尚未|没看到|得再|需要确认|证据不足|待确认|都接不了|没定人|对不上|只是被推荐|只是提议|只是问|只问|还得问|还得再|是否|要等|等.{0,12}确认|仍需确认|没人接|不能说/u
const explicitRelay=/转交|转给|交接给|交给|移交|让给|委托|交由|托付|派给|托给|分给|交到|分配/u
const sole=/独自|唯一|只有|全权|独家|包办|一起|也要|以及|还有|大家|另外|并由|同时负责|全都|和.{1,9}(?:一起|共同)|共同负责|必须|一定会|保证/u
const privilege=/授权|批准|许可|委任|同意了|有权|特许|命令|授意|代签|代替.{0,8}决定|替.{0,8}决定/u
const cannotTell=/(?:不代表|不等于|不能|无法|没法|不知|不清楚|未见|不确定|尚未|未能|没有证据|看不出|查不到|未核实|没看到|不能确定).{0,14}(?:是否|有没有|已经|转交|移交|交给|委托|完成|做完|办妥|搞定|授权|确认|接手|认领|负责)/u
const extra=/又让|还让|还会|也会|顺带|顺便|以及|兼任|还有|和[\p{L}]{1,18}一起|同时还|外加|另有|并负责|也负责|还负责|还得|还接|也接|[、+&]/u
export function dutyDraft(selection,raw){
 const msg=text(raw)
 if(!msg||msg.length>2400)return false
 const task=text(selection.title),name=text(selection.label)
 const otherNames=(selection.speakers||[]).filter(v=>v!==name&&v.length>1&&v!=='助手')
 const parts=msg.split(/[,。!;]|(?:但是|但(?!愿)|可是|不过|然而|而是|所以|况且|而且|并且|其实|只是说|可他|可她|然后|却又|紧接着)/u).filter(Boolean)
 let recognized=false,matched=false
 for(const p of parts){
  const uncertainty=cannotTell.test(p)&&!/(?:所以|就是|肯定|实锤|其实|毕竟|然而|还是得由|确实|却是)/u.test(p)
  if(outcome.test(p)&&!uncertainty&&!p.endsWith('?'))return false
  if(privilege.test(p)&&!uncertainty&&!p.endsWith('?'))return false
  if(uncertainty&&!/^(?:[^，,]{0,12})(?:已经|已由|就是|确定是)/u.test(p))continue
  if(recognized&&extra.test(p)||roleWords.test(p)&&extra.test(p))return false
  if(/^\s*(?:麻烦|请问|想问|请确认)/u.test(p))continue
  if(p.endsWith('?')&&!/难道|不就是|不是.{0,15}吗|明明/u.test(p))continue
  if(noChoice.test(p)&&!/(?:肯定|就是|一定|已经|其实是|确认了|说定了|其实|改由|定好由|安排给|换成)/u.test(p)){
   if(roleWords.test(p)&&!selection.who)recognized=true
   continue
  }
  const mentions=name.length>0&&p.includes(name)
  const directs=selection.own&&/(?:你|您)/u.test(p)
  const saying=roleWords.test(p)||p.includes(task)&&(/(?:是|去|来|会|拿|带|做|说)/u.test(p)||mentions||otherNames.some(v=>p.includes(v)))
  if(!saying){
   if(recognized&&otherNames.some(n=>p.includes(n))&&/是|由|来|归|顶|接|跑|管|去|做|担/u.test(p))return false
   continue
  }
  if(selection.reported)return
  if(!selection.who)return false
  if(selection.pending)return
  if(!mentions&&!directs){
   if(otherNames.some(v=>p.includes(v))||/(?:我|你|他|她|助手)/u.test(p))return false
   return
  }
  const relay=explicitRelay.test(p)
  if(relay&&!selection.handoff)return false
  const hasPrior=relay&&selection.predecessor&&p.includes(selection.predecessor)
  if(hasPrior&&(p.indexOf(name)<p.search(explicitRelay)||p.indexOf(selection.predecessor)>p.search(explicitRelay)))return false
  if(otherNames.some(v=>p.includes(v)&&!(hasPrior&&v===selection.predecessor))||/(?:是我|我来|由我|归我|我接|我负责|替我|助手负责|我也|和我|交给我)/u.test(p))return false
  if(/换成|改由|接替|改成|换人|顶上|换.{1,10}负责/u.test(p)&&!selection.successor)return false
  if(sole.test(p))return false
  if(!selection.extended&&!selection.successor&&!selection.handoff)continue
  if(p.includes(task)||/^(?:由|是|现在|目前|后来|这次|已经|就是|换成|改由|归|让)?(?:[\p{L}\p{N}]{1,20})(?:负责|来办|来做|做|接|处理|接手|接下|认领|来|包了|处理了)(?:了|的|呀|啊|啦|哦|哈|吧|呢)*$/u.test(p)){
   if(!directs&&p.includes(name)&&/另|由|换成|改由|归|是|交给/u.test(p)){
    const head=p.replace(task,'').replace(/^.*?(?:换成|改由|交给|由|归|就是|是)/u,'')
    if(head&&head.includes(name)&&!head.startsWith(name)&&!/^(?:现在|后来|之前|这次|新|还是|原来|确认|目前|已经)/u.test(head))return false
   }
   matched=true
   recognized=true
  }else return
 }
 if(recognized&&(!selection.who||matched))return true
}
