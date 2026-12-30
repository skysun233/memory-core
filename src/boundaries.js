import {createHash,randomBytes} from 'node:crypto'
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const keyOf=(key,id)=>digest([key,String(id)])
const topicOf=t=>t.normalize('NFKC').replace(/^(?:那艘|这艘|那个|那件|关于|这件|那次|那只|我的)(?=.{2,})/u,'').replace(/(?:的事(?:情)?|这个话题|的事情)$/u,'').trim()
const generic=/^(?:以前|旧事|往事|旧账|过去|从前|之前|曾经|我们的故事|我们的历史|这些|那些|那|这|任何事|回忆|历史|以前那些|过去那些|旧话题|以前的事情|旧事和回忆|)$/u
export function recallControl(value){
 const t=String(value||'').trim().replace(/[。！!～~]+$/u,'')
 if(!t||t.length>64||/[“”"'「」『』?？\n]|转述|如果|假设|开玩笑|举例|据说|别人说|他说|她说|不可以再提.*吗/u.test(t))return
 const m=/^(?:(?:助手|机器人)[，,：: ]*)?(?:请你|请|你)?(?:以后|现在|从现在起)?(?:先)?(?:主动)?(?:(别再?|不要再?|不许再?|不可以再?|我不想再?|停止)(?:主动)?(?:提起?|聊起?|说起|回忆|翻|联想|扯)|(可以再?|允许再?|恢复)(?:主动)?(?:提起?|聊起?|说起|回忆|翻|联想))(.{0,32}?)(?:了|啦|吧|哦|哈)?$/u.exec(t)
 if(!m||/^(?:醒|供|交|示|升|问|议|前|取|高|倡|名|及其)/u.test(m[3])||/[，,。！!；;]|(?:吗|呢|嘛|不|没|别|可以|不是|才怪)$/u.test(m[3]))return
 const subject=topicOf(m[3])
 return {pause:!!m[1],topic:generic.test(subject)?'':subject}
}

export function recallLimits(rows,speaker,now=Date.now(),cutoff,aliases=[]){
 const linked=new Map(),ambiguous=new Set()
 const norm=t=>String(t??'').normalize('NFKC').trim()
 for(const group of aliases){
  const names=[...new Set(group.map(norm).filter(x=>x.length>1&&x.length<=32))]
  if(names.length<2)continue
  for(const word of names){
   if(linked.has(word)&&!linked.get(word).some(x=>x!==word&&names.includes(x)))ambiguous.add(word)
   linked.set(word,names)
  }
 }
 const expand=t=>ambiguous.has(t)?[t]:linked.get(t)||[t]
 const latest=new Map()
 for(const e of rows){
  if(e.kind==='self'||e.removed||e.revoked||e.editedAt||e.recalled||e.noMemory||e.quoted||e.forwarded||
    e.tags?.includes('不可信资料')||e.tags?.includes('非本人控制')||e.at>now||(cutoff!=null&&!(e.turn<=cutoff))||
    (speaker!=null&&String(e.speakerId)!==String(speaker)))continue
  const c=recallControl(e.groupBody??e.text)
  if(!c)continue
  for(const topic of expand(norm(e.resolvedTopic??c.topic))){
   const prior=latest.get(topic)
   if(!prior||prior.at<e.at||prior.at===e.at&&c.pause)latest.set(topic,{...c,topic,at:e.at})
  }
 }
 const topics=[...latest.values()].filter(x=>x.topic&&x.pause).map(x=>x.topic)
 const all=!!latest.get('')?.pause
 return {all,topics,blocks:value=>all||topics.some(t=>norm(value).includes(t))}
}
export const invalidSource=e=>!!(e?.recalled||e?.revoked||e?.revokedAt||e?.editedAt||e?.edited||e?.withdrawn||e?.retracted||e?.deleted||e?.replaced)
// Never turn a relay, an unknown author or a veto into a personal fact.
// Withdrawal is handled separately so its original event can still be hidden.
// A transport role is only a veto. It must never grant the author or
// delivery status on its own. QQ membership ranks (e.g. admin) are separate.
export function roleConflict(e,outbound=false){
 if(!e)return true
 const own=outbound===true||e.self===true||/^(?:self|assistant|bot)$/iu.test(String(e.senderId??'').trim())
 for(const value of [e.role,e.messageRole,e.authorRole]){
  if(value==null||value==='')continue
  if(typeof value!=='string')return true
  const role=value.normalize('NFKC').trim().toLowerCase()
  if(['system','tool','developer','function','service','system_message'].includes(role)||
    !own&&['self','assistant','bot','model','ai','agent','robot'].includes(role)||
    own&&['user','human','person'].includes(role))return true
 }
 return false
}
export const blockedOrigin=(e,outbound=false)=>!!(!e||roleConflict(e,outbound)||e.noMemory||e.noRecall||e.noMemberRecall||e.noDialogue||e.removed||
 e.authorConflict||e.replyConflict||e.quoteConflict||e.deliveryGap||e.private||e.isAnonymous||e.anonymous||
 e.fromAgent||e.isBot||e.fromBot||e.bot||e.isForward||e.isForwarded||e.forwarded||e.forward||
 e.isQuote||e.quoted||e.quote||e.quotedText)
export function suppressed(store,key,id){
 return !!id && !!store.db.withheld?.[keyOf(key,id)]
}

export function withhold(store,key,id,reason='withdrawal',row){
 const chat=store.db.chats[key]
 if(id)(store.db.withheld??={})[keyOf(key,id)]=true
 if(!chat)return
 const ids=new Set()
 const hide=e=>{
  ids.add(e.id)
  e.removed=true
  e.forgetReason=reason
  if(e.story)e.story.invalid=true
  if(e.sourceId)(store.db.withheld??={})[keyOf(key,e.sourceId)]=true
 }
 for(const e of chat.events)if(e===row||id&&e.sourceId===id)hide(e)
 if(!ids.size)return
 for(const e of chat.events)if(e.kind==='self'&&e.replyTo&&ids.has(e.replyTo)&&(!row||!e.recipientId||String(e.recipientId)===String(row.speakerId)))hide(e)
 for(const e of chat.events)if(ids.has(e.pairedMoment)){delete e.pairedMoment;e.sharedMoment=false}
 for(const versions of Object.values(chat.facts||{}))for(const v of versions)if(ids.has(v.eventId))v.removed=true
 return {removed:true}
}
const previews=new Map()
export function scopedForget(store,key,actor,args){
 const member=String(actor?.senderId??'')
 const word=typeof args?.keyword==='string'?args.keyword.trim():''
 if(!member||/^(?:bot|self|assistant)$/iu.test(member)||!word||word.length>120||!key||!store||!(/^(?:group|private):/.test(key))||actor.self||
    invalidSource(actor)||actor.isAnonymous||actor.anonymous||actor.isQuote||actor.quote||actor.quoted||
    actor.forwarded||actor.isForward||actor.authorConflict||actor.noMemory||actor.fromAgent)
    return {content:'需要在原会话中核实本人和关键词。'}
 const now=Date.now()
 for(const [k,r] of previews)if(r.expires<now)previews.delete(k)
 const entries=store.db.chats[key]?.events||[]
 const matches=entries.filter(e=>e.kind!=='self'&&e.kind!=='insight'&&String(e.speakerId)===member&&!e.removed&&
  !invalidSource(e)&&!e.memberBoundary&&!recallControl(e.text)&&e.text.includes(word))
 const linked=entries.filter(e=>e.kind==='self'&&!e.removed&&e.replyTo&&matches.some(m=>m.id===e.replyTo)&&
   (!e.recipientId||String(e.recipientId)===member))
 const scope=digest([key,member,word])
 const revision=digest([...matches,...linked].map(e=>[e.id,e.sourceId,e.speakerId,e.text,e.at,e.version,e.replyTo]))
 if(!matches.length)return {content:'没有找到本人可停止引用的匹配记录。'}
 if(args.confirm!==true){
  const token=randomBytes(20).toString('hex')
  if(previews.size>=512)previews.delete(previews.keys().next().value)
  previews.set(scope,{token,revision,expires:now+300000,store})
  return {content:'将停止引用你在本会话的 '+matches.length+' 条原话及 '+linked.length+' 条相连回复。原记录保留。请在五分钟内明确回复“确认停止引用”。',preview:token,events:matches.length,linked:linked.length}
 }
 const p=previews.get(scope)
 if(!p||p.store!==store||p.token!==args.preview||revision!==p.revision||
   !/^确认(?:停止引用|忘掉|忘记)[。！!]*$/u.test(String(actor.text??'').trim()))
   return {content:'未取得与本次预览一致的本人确认，请重新预览。'}
 previews.delete(scope)
 for(const e of matches)withhold(store,key,e.sourceId,'user-request',e)
 if(!store.flush())return {content:'仅在当前进程停止引用，未能持久化。'}
 return {content:'已停止引用你的 '+matches.length+' 条记录及相连回复。保留原始记录。',result:{events:matches.length,linked:linked.length}}
}
