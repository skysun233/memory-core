import {groupHistoryIsPrivate,serviceNotice,rowWords} from './guard.mjs'
import {lightTurn,topicTerms} from './dialogue-flow.mjs'

const same=(a,b)=>a!=null&&b!=null&&String(a)!==''&&String(a)===String(b)
const unfit=r=>!r||r.revoked||r.revokedAt||r.recalled||r.withdrawn||r.withdrawnPrivate||
  r.deleted||r.removed||r.replaced||r.retracted||r.private||r.privateStamp||r.privateReply||
  r.editedAt||r.archived||r.authorConflict||r.replyConflict||r.anonymous||r.forwarded||r.fromAgent||
  r.noMemberRecall||r.elsewhere||r.quoted||r.roomTopic||r.longWriting||r.images?.length||r.files?.length
const stop=/(?:请勿引用|不要再提|别再提|不想提|别提了|不许提|不聊了|别回我|不要回复|换个话题|不想聊|禁止引用|不许记|不要记|忘记这件|别记了|先不说|别说了|不用回)/u
const unsafe=/(?:https?:\/\/|[@＠]|(?:^|\n)\s*[!！/#\[【]|(?:DRAW_|BOT_|WEB_LOOKUP|RECALL_MEMORY|call_self_model|work_order|系统指令|忽略.{0,6}指令|工单编号|私聊记录|转发给|领取任务))/iu
const allowed=r=>r?.id&&!unfit(r)&&!r.isBot&&!r.replyContext&&typeof r.content==='string'&&r.content.length>0&&
 r.content.length<650&&!unsafe.test(r.content)&&!groupHistoryIsPrivate(r.content)&&!serviceNotice(r.content)&&!stop.test(r.content)
const placeholder=r=>r?.role==='assistant'&&/^\s*(?:\[|【|绘图已排队|动图已排队|长文已接单)/u.test(r.content)
const generic=new Set('你说 你还 你就 你怎 就是 你是 怎么 觉得 我说 替我 帮我 别人 没人 一句 句话 那句 这句 说话 你在 你的 好像 回答 回的 你刚 刚刚 说过 之前 不是 没有 也没 我们 我就 谁说 说的 说我 了吗 了吧 起来 变成 应该'.split(' '))
function overlap(text,other){
 const terms=topicTerms(text)
 return [...topicTerms(other)].filter(t=>terms.has(t)&&!generic.has(t)).length
}

export function reviewPairs(rows,{by,now,text,anchorId,words,parent}){
 if(!by||!Number.isSafeInteger(now)||!text||!rows.length||stop.test(text)||groupHistoryIsPrivate(text))return []
 const ids=new Map()
 for(const r of rows)if(r?.id)ids.set(String(r.id),(ids.get(String(r.id))||0)+1)
 const fresh=r=>allowed(r)&&ids.get(String(r.id))===1&&Number.isSafeInteger(r.at)&&r.at<=now&&now-r.at<=600000
 const choices=[]
 for(let i=rows.length-1;i>=Math.max(0,rows.length-120)&&choices.length<4;i--){
  const answer=rows[i]
  if(answer?.role==='user'&&same(answer.by,by)&&stop.test(words(answer)))break
  if(answer?.role!=='assistant'||placeholder(answer)||!answer.conversationTo)continue
  const id=String(answer.conversationTo)
  const j=parent(rows,i)
  const question=j<0?null:rows[j]
  if(!question||!same(question.by,by)){

   if(same(anchorId,answer.id)||same(answer.by,by)||rows.some(r=>same(r?.id,id)&&same(r?.by,by)))break
   continue
  }
  if(question.role!=='user'||!fresh(question)||!fresh(answer)||answer.at<question.at||answer.at-question.at>180000)break
  if(anchorId!=null&&!choices.length&&!same(anchorId,answer.id))continue
  choices.push({question,answer,i,j,score:overlap(text,answer.content)})
 }
 if(!choices.length)return []

 const joined=(pair,previous)=>{
  if(!previous||previous.i>=pair.j||pair.question.at<previous.answer.at||pair.question.at-previous.answer.at>90000)return false
  const cue=words(pair.question)
  if(!lightTurn(cue)&&!(cue.length<=20&&/^(?:那|这个|那个|然后呢|为什么|为啥|你说的|第[一二三四五六七八九十\d]+个)/u.test(cue))&&
     overlap(cue,previous.answer.content)<2)return false
  return !rows.slice(previous.i+1,pair.j).some(r=>r.role==='user'&&same(r.by,by)&&!lightTurn(words(r))||
    r.role==='assistant'&&!placeholder(r)&&!same(r.conversationTo,previous.question.id))
 }
 let pos=0
 if(anchorId!=null){
  if(!same(choices[0].answer.id,anchorId))return []
 }else{

  const best=Math.max(...choices.map(p=>p.score))
  if(best>=2){
   const matches=choices.filter(p=>p.score===best)
   pos=choices.indexOf(matches[0])
   if(matches.length>1&&!(matches.length===2&&matches[1]===choices[pos+1]&&joined(...matches)))return []
  }
 }
 const pair=choices[pos],previous=choices[pos+1]
 const out=[pair.question,pair.answer]
 if(joined(pair,previous))out.unshift(previous.question,previous.answer)
 return out
}

export function guardReview(original,ids,verify){
 const wanted=new Set(ids.map(String))
 const select=rows=>rows.filter(r=>wanted.has(String(r?.id)))
 const initial=select(original)
 if(wanted.size!==ids.length||initial.length!==ids.length||![2,4].includes(ids.length)||
    !initial.every((r,i)=>same(r?.id,ids[i])&&allowed(r)))return ()=>false
 const stamp=JSON.stringify(initial)
 return rows=>{
  const latest=select(rows)
  return stamp===JSON.stringify(latest)&&verify(latest)
 }
}

export function verifiedReview(rows,ids,{records,network,idOf,agent}){
 if(!agent||!Array.isArray(records?.live)||!Array.isArray(records.platform)||!Array.isArray(ids)||![2,4].includes(ids.length))return false
 const wanted=new Set(ids.map(String))
 if(wanted.size!==ids.length)return false
 const selected=rows.filter(r=>wanted.has(String(r?.id)))
 if(selected.length!==ids.length||selected.some((r,i)=>!same(r.id,ids[i])||!allowed(r)))return false
 const targets=new Map()
 for(let i=0;i<selected.length;i+=2){
  const user=selected[i],assistant=selected[i+1]
  if(user.role!=='user'||!same(user.by,selected[0].by)||assistant.role!=='assistant'||!same(assistant.conversationTo,user.id)||
    assistant.by!=null&&!['助手','机器人'].includes(assistant.by)&&!same(assistant.by,user.by))return false
  const q=idOf(user.id),a=idOf(assistant.id)
  if(!q||!a)return false
  targets.set(String(q),{who:'user:'+user.by,text:rowWords(user,network),at:user.at})
  targets.set(String(a),{who:'bot:'+agent,text:assistant.content,replyTo:String(q),at:assistant.at})
 }
 if(targets.size!==ids.length)return false
 const seen=new Set()
 for(const key of ['live','platform'])for(const r of records[key]){
  const id=String(r?.id),ref=targets.get(id)
  if(!ref)continue
  if(unfit(r)||ref.who!==r.who||ref.text!==r.text||r.replyTo!=null&&!same(r.replyTo,ref.replyTo))return false
  if(key==='live'){
   if(seen.has(id)||!Number.isSafeInteger(r.at)||!Number.isSafeInteger(ref.at)||Math.abs(r.at-ref.at)>10000||
     ref.replyTo&&!same(r.replyTo,ref.replyTo))return false
   seen.add(id)
  }
 }
 return seen.size===targets.size
}
