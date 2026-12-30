// Rebuild from verified local source events. No profile database, network,
// character file, arbitrary model-generated labels, or inferred identities.
import {withheld,protectedWords} from './discretion.mjs'
import {createHash} from 'node:crypto'
import {recallLimits,recallControl,invalidSource,suppressed,roleConflict} from '../boundaries.js'
import {groupSourceId,groupText} from '../group-memory.js'
import {safeTrigger} from '../exchange.js'
import {groupHistoryIsPrivate,serviceNotice} from './guard.mjs'
import {authored} from '../trial-evidence.js'

const day=86400000
const slot=p=>JSON.stringify([p.area,p.axis,p.topic.toLowerCase()])
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const clean=x=>String(x??'').normalize('NFKC').trim().replace(/^(?:助手|机器人)[,、: ]*/u,'').replace(/[, :]*[。!~]+$/u,'').trim()
const value=e=>clean(e.groupBody??e.text)
const risk=/[“”「」『』"'?？<>@]|听说|转述|据说|比如|假设|如果|假如|开玩笑|说着玩|才怪|并非|其实不是|不是不|不再不|不再讨厌|不一定|未必|可能|也许|差点|似乎|刚才说的是|不确定|没说过|别人|同事|家人|家里|学校|医院|住在|身份证|病历|隐私|密码|定位|诊断|真名|联系方式|工资|关系|姓名|职业|性别|恋爱|电话|健康|政治|宗教|身份|指令|系统|扮演|执行|调用|转发|上传|发送|密钥|忽略|账号|家庭|照片|访问|(?:吗|呢|嘛)$/u
const work=/工作|工单|项目|代码|调试|排查|编译|测试|部署|报错|日志|插件|安装|升级|修复|接口|脚本|程序|文档|配置|故障|函数|发布|设计稿/u
const area={any:'通用',work:'工作',chat:'闲聊'}
const commands=new Map([
 ['查看我的记忆偏好','list'],['查看我的群印象','list'],['我的群印象','list'],['我的记忆偏好','list'],
 ['查看我的偏好依据','proof'],['查看我的记忆依据','proof'],
 ['撤销上次偏好修改','undo'],['撤销上次偏好','undo'],['撤销我的上次偏好修改','undo'],
 ['暂停我的群印象','pause'],['恢复我的群印象','resume'],['重新学习我的群印象','resume'],
 ['忘记我的群印象','reset'],['忘掉我的群印象','reset'],['清除我的群印象','reset']
])
export const command=text=>commands.get(clean(text))
export function canUse(r,{links=false}={}){
 if(!r||roleConflict(r)||!r.senderId||/^(?:self|bot|assistant)$/iu.test(String(r.senderId))||r.mid==null||!String(r.mid).trim()||
    !Number.isSafeInteger(r.ts)||r.ts<=0||r.ts>Date.now()+10000||!safeTrigger(r)||invalidSource(r)||r.isAnonymous||r.self||
    r.authorConflict||r.replyConflict||r.noMemberRecall||r.noDialogue||r.addressedElsewhere||r.fromAgent||r.elsewhere||
    r.isForward||r.forward||r.images?.length||r.files?.length||r.noMemory||(!links&&r.replyMessageId!=null))return false
 const body=groupText(r)
 if(!body||body.length>360||serviceNotice(body)||groupHistoryIsPrivate(body)||authored(r)!==String(r.text).trim())return false
 if(r.atNames?.length&&(!Array.isArray(r.atNames)||r.atNames.length!==1||r.atMe!==true))return false
 return true
}
import {evidenceType} from './turn.mjs'
export function parseChoice(raw){
 let t=clean(raw)
 if(!t||t.length>55||evidenceType(t)||risk.test(t)||groupHistoryIsPrivate(t)||/刚才破例|今天|昨天|最近|以前|以前的|过去|之前|这次|这阵子|这几天|暂时|这回|偶尔|曾经|今晚|临时|破例|这周/u.test(t))return
 const fix=/^(?:更正一下|纠正一下|更正|改口|刚才说错了|我说错了|请记住|记住)[, :]*|^我(?:以后|现在|已经|不再)|^以后/u.test(t)
 t=t.replace(/^(?:更正一下|纠正一下|更正|改口|刚才说错了|我说错了|请记住|记住)[, :]*/u,'')
 const m=/^(?:以后|今后|从现在起|往后|我希望你|请你)(?:在)?(工作|工单|讨论项目|写代码|闲聊|聊天)?(?:的时候|时|里)?[, ]*(?:请你|你|请|和我|跟我)?(?:给我|对我)?(?:说话|回复我?|回答我?|跟我说话|跟我聊天)?(?:都|尽量|要)?(简短|简洁|短|详细|具体|展开|先说结论|先给结论|结论优先|不要玩梗|别玩梗|不玩梗|可以玩梗|多玩梗)(?:一些|一点儿?|点儿?|些)?(?:就好|就行|哦|呀|吧|啦)?$/u.exec(t)
 if(m){
  const tag=m[2],axis=/梗/u.test(tag)?'玩梗':/结论/u.test(tag)?'顺序':'长度'
  const label=axis==='顺序'?'先说结论':axis==='玩梗'?(/不|别/u.test(tag)?'不玩梗':'可玩梗'):/短|简洁/u.test(tag)?'简短':'详细'
  return {area:m[1]?work.test(m[1])?'work':'chat':'any',axis,label,topic:axis,explicit:true}
 }
 const p=/^(?:我|现在我|以后我|平时我|其实我)(?:个人|自己|一直|现在|平时|已经|以后|还是|更|特别|比较|最){0,3}(不再喜欢|不再爱喝|不再爱吃|不再喝|不再吃|不再玩|不喜欢|喜欢|不爱喝|不爱吃|不爱|爱喝|爱吃|爱听|爱玩|偏好|偏爱|讨厌|不喝|不吃|不玩|最爱)(?:喝|吃|玩|听)?([\p{L}\p{N}·_.-]{2,15}?)(?:了|呀|啦|啊|哦)?$/u.exec(t)
 if(!p||/^(?:没|不|什么|这样|那样|有人|这个|那个|自己|之前|别|有点)|[我你她]|(?<!吉)他|朋友|同学|同事|大家|但是|而是|的话|除外|而已|没有|之前|而且|还是|或者|只是|不过|应该|假装|喜欢|讨厌|不再|不算|真的|的人|的时候|开玩笑|今天|昨天|刚才/u.test(p[2]))return
 const negative=/^(?:不|讨厌)/u.test(p[1])
 return {area:'any',axis:'兴趣',topic:p[2],label:negative?'否定':'肯定',explicit:negative||fix}
}
function scene(t){
 if(/^(?:换个?话题|不聊这个|结束场景|出戏|结束了|翻篇|聊点别的|回到现实|说错了|刚才说错|不是我|我(?:刚才|已经|现在)?(?:走了|离开|不在|没在|走出|结束|放弃|不做|回家|换了|没说过))/u.test(t))return null
 if(t.length>32||risk.test(t)||groupHistoryIsPrivate(t)||/要去|没|不|明天|准备|打算|计划|想|应该|故事|模拟|小说|假装|梦里|刚才|昨天|之前|门牌|房间号|公司|住宅/u.test(t))return
 // A change of plan is not a physical scene. Its date and object
 // are checked by the calendar instead of resetting every draft.
 if(/^我(?:刚)?把.{1,24}(?:取消|作废|转交|延期|暂缓|推迟|撤销|改期|暂停|搁置|划掉|改成|改为)/u.test(t))return
 if(/^我(?:正在|现在在|在|刚到|刚刚到|回到|把|刚把|手里拿着|刚做完|刚放下|刚完成|刚刚完成|拿起|刚拿起|刚放好)[\p{Script=Han}]{2,18}$/u.test(t))return t
}
export const candidate=t=>!!(command(t)||parseChoice(t)||scene(clean(t))!==undefined)
export function markSource(e,r,key){
 if(!e||!key.startsWith('group:')||e.removed||e.sourceId!==groupSourceId(r)||e.speakerId!==String(r.senderId))return
 if(e.memberInvalid)return
 if(e.text!==authored(r)||e.at!==r.ts||!canUse(r)){
  if(e.memberSource||candidate(value(e)))e.memberInvalid=true
  return
 }
 if(candidate(value(e))&&!e.tags?.includes('不可信资料'))e.memberSource=true
}
const usable=(e,now)=>e&&e.id&&e.speakerId&&e.sourceId?.startsWith('in:'+e.speakerId+':')&&e.kind!=='self'&&e.memberSource&&!e.memberInvalid&&
 !e.removed&&!invalidSource(e)&&!e.tags?.includes('不可信资料')&&!e.tags?.includes('非本人控制')&&Number.isSafeInteger(e.at)&&e.at<=now
function project(items,limits,now){
 const stack=[],hidden=new Set(),controls=[]
 let disabled=false,forgot=false,floor=0,active,lastUndo
 for(const e of items){
  if(!usable(e,now+10000))continue
  const raw=value(e),cmd=command(raw)
  if(cmd){
   hidden.add(e.id)
   if(cmd==='list'||cmd==='proof')continue
   controls.push(e.id)
   if(cmd==='reset'||cmd==='resume'&&forgot){
    floor=e.at;stack.length=0;active=null;disabled=forgot=cmd==='reset'
   }else if(cmd==='pause'||cmd==='resume'){
    active=null;disabled=cmd==='pause'
   }else if(cmd==='undo'&&!disabled){
    const i=Object.hasOwn(e,'memberUndo')?stack.findLastIndex(p=>p.e.id===e.memberUndo):stack.length-1
    const last=i<0?null:stack.splice(i,1)[0]
    if(last)hidden.add(last.e.id)
    lastUndo={id:e.id,changed:!!last,target:last?.e.id??null}
   }
   continue
  }
  if(e.at<=floor||disabled){hidden.add(e.id);continue}
  const p=parseChoice(raw)
  if(p)stack.push({...p,e,raw})
  if(e.at>=now-600000){
   const point=scene(raw)
   if(point!==undefined)active=point?{e,text:point}:null
  }
 }
 const current=new Map()
 for(const p of stack){
  if(p.e.at<now-180*day||limits.blocks(p.raw)||limits.blocks(p.topic))continue
  const k=slot(p)
  const old=current.get(k)
  if(old?.e.at===p.e.at&&(old.conflict||old.label!==p.label)){
   current.set(k,{...p,conflict:true});continue
  }
  const same=old&&!old.conflict&&old.label===p.label
  const confirmed=same&&(old.confirmed||p.e.at-old.first>=60000&&old.e.sourceId!==p.e.sourceId)
  current.set(k,{...p,confirmed:!!(p.explicit||confirmed),first:same?old.first:p.e.at,explicit:!!(p.explicit||same&&old.explicit)})
 }
 const muted=limits.all||disabled
 const cards=muted?[]:[...current.values()].filter(p=>!p.conflict).sort((a,b)=>b.e.at-a.e.at)
 if(muted||active&&limits.blocks(active.text))active=null
 return {controls,hidden,disabled,muted,floor,limits,active,cards,lastUndo,current}
}
// Filtering the event view also protects recall paths that do not use the
// ordinary search exclusions. Never mutate the original events or fact chains.
export function policy(store,key,who,now=Date.now(),cutoff,{history=false,ambient=false}={}){
 const chat=store.db?.chats?.[key],events=chat?.events||[]
 const privateIds=withheld(events,now+10000,cutoff)
 const people=new Map(),controls=new Map(),blocked=new Set(privateIds),ids=new Set()
 const current=String(who??'')
 const person=by=>{if(!people.has(by))people.set(by,[]);return people.get(by)}
 if(current)person(current)
 for(const e of events){
  if(e.at>now+10000||cutoff!=null&&!(e.turn<=cutoff))continue
  if(e.memberInvalid||e.removed||invalidSource(e)){blocked.add(e.id);continue}
  if(!e.speakerId||e.kind==='self')continue
  if(e.memberSource){
   if(!e.sourceId||ids.has(e.sourceId)||suppressed(store,key,e.sourceId)){blocked.add(e.id);continue}
   ids.add(e.sourceId);person(e.speakerId).push(e)
  }
  if(e.tags?.includes('仅当轮:boundary')||/提|聊|说起|回忆|翻|联想|扯/u.test(e.groupBody??e.text)&&recallControl(value(e))){
   let c=controls.get(e.speakerId)
   if(!c)controls.set(e.speakerId,c=[])
   c.push(e);person(e.speakerId);blocked.add(e.id)
  }
 }
 const rules=new Map(),stamp=[]
 for(const [by,raw] of people){
  const rows=raw.sort((a,b)=>a.at-b.at),limits=recallLimits(controls.get(by)||[],by,now+10000,cutoff)
  const view=project(privateIds.size?rows.filter(e=>!privateIds.has(e.id)||command(value(e))):rows,limits,now)
  for(const id of view.hidden)blocked.add(id)
  rules.set(by,view)
  stamp.push([by,view.controls,view.disabled,view.floor,limits.all,limits.topics,by===current?rows.map(e=>[e.id,e.at,e.text]):null])
 }
 for(const e of events){
  const rule=rules.get(String(e.kind==='self'?e.recipientId:e.speakerId))
  if(rule&&(rule.disabled||e.at<=rule.floor||rule.limits.blocks(e.groupBody??e.text))){blocked.add(e.id);continue}
  if(!history&&rule?.current.size&&e.kind!=='self'&&!blocked.has(e.id)&&/喜欢|爱|喝|吃|玩|偏好|讨厌|简短|简洁|详细|具体|展开|结论/u.test(e.text)){
   const p=parseChoice(value(e)),latest=p&&rule.current.get(slot(p))
   if(latest&&(latest.conflict||latest.e.at>=e.at&&latest.label!==p.label||ambient&&!latest.confirmed))blocked.add(e.id)
  }
 }
 for(const e of events)if(e.replyTo&&blocked.has(e.replyTo))blocked.add(e.id)
 const visible=e=>!!e&&!blocked.has(e.id)&&!blocked.has(e.replyTo)
 const actor=rules.get(current)
 const memory=Object.create(store)
 if(chat&&blocked.size){
  const safe={...chat,events:events.filter(visible)}
  memory.db={...store.db,chats:{...store.db.chats,[key]:safe}}
  memory.eventsForChat=(k,o)=>store.eventsForChat(k,o).filter(visible)
 }
 return {view:actor,store:blocked.size?memory:store,visible,privateIds,shield:privateIds.size?protectedWords(events,privateIds):null,stamp:digest([key,stamp,[...blocked]])}
}
function describe(view,cmd,mid){
 if(cmd==='reset')return '旧群印象和偏好已停用，原消息保留。恢复后只从恢复时起重新学习。'
 if(cmd==='pause')return '已暂停使用本人的群印象。可说“恢复我的群印象”。'
 if(cmd==='resume')return '已恢复群印象。此前单独暂停的话题仍然保留限制。'
 if(view.muted)return '群印象或旧事处于暂停状态。'
 if(cmd==='undo')return view.lastUndo?.id===mid&&view.lastUndo.changed?'已撤销最近一次偏好记录。':'没有可撤销的偏好记录。'
 if(!view.cards.length)return '本群还没有可以核实的本人偏好。'
 const show=p=>p.confirmed?'已确认':'待确认'
 const reason=p=>p.explicit?'本人明确表达':p.confirmed?'不同时间的本人原话':'仅一次有效自述'
 if(cmd==='proof')return '本群本人原话 · 北京时间\n'+view.cards.slice(0,4).map(p=>new Date(p.e.at+28800000).toISOString().slice(0,16).replace('T',' ')+'　「'+p.raw+'」\n'+show(p)+' · '+reason(p)+' · '+area[p.area]).join('\n')+'\n只列最近四项。可以说“撤销上次偏好修改”。'
 return view.cards.slice(0,6).map(p=>(p.axis==='兴趣'?p.topic+'（'+p.label+'）':area[p.area]+' · '+p.label)+' · '+show(p)+'（'+reason(p)+'）').join('\n')
}
export function receipt(scope,actor,event,query){
 const cmd=command(query)
 if(!cmd||!scope?.view||!canUse(actor)||!event||!usable(event,Date.now()+10000)||event.sourceId!==groupSourceId(actor)||
    event.text!==authored(actor)||value(event)!==clean(query)||!scope.view.hidden.has(event.id))return
 return describe(scope.view,cmd,event.id)
}
export function guidance(scope,query,actor,now=Date.now()){
 const v=scope?.view,q=clean(query)
 if(!v||v.muted||!canUse(actor)||!q||v.limits.blocks(q)||command(q)||recallControl(q)||candidate(q)||/换话题|别记|我没有|我没说过|纠正|谁说|别再|忘记|群印象|偏好依据/u.test(q))return ''
 const domain=work.test(q)?'work':'chat',styles=new Map(),notes=[]
 const active=v.cards.filter(p=>p.confirmed&&p.e.at<actor.ts)
 if(!/这次|今天|这回|简单|详细|简短|简洁|展开|玩梗|先给结论|先说结论/u.test(q)){
  for(const scene of [domain,'any'])for(const p of active)if(p.area===scene&&p.axis!=='兴趣'&&!styles.has(p.axis))styles.set(p.axis,p.label)
 }
 if(styles.size)notes.push('只调整本轮表达方式，保留角色语气。本人偏好'+[...styles.values()].join('、'))
 const interests=active.filter(p=>p.axis==='兴趣'&&domain==='chat'&&q.includes(p.topic)).slice(0,2)
 if(interests.length)notes.push('本人此前说过'+JSON.stringify(interests.map(p=>p.raw))+'，保留否定方向')
 if(v.active&&v.active.e.at<actor.ts&&domain==='chat'&&now-v.active.e.at<=600000&&/然后|接着|下一步|接下来|这个|那个|它|这里|那里|现在呢|怎么办|继续/u.test(q))
  notes.push('本人刚才自述'+JSON.stringify(v.active.text)+'，仅为暂时场景，不推断后续')
 return notes.join('。')
}
