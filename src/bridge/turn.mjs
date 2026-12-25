// Only the current room and verified message identifiers are usable.
// Display names can invite a reply but can never grant tool permissions.
import {invalidSource} from '../boundaries.js'
import {groupHistoryIsPrivate} from './guard.mjs'

const clean=s=>String(s??'').normalize('NFKC').trim()
const same=(a,b)=>a!=null&&b!=null&&String(a)!==''&&String(a)===String(b)
const id=e=>e?.mid??e?.messageId
const bot=e=>e?.self===true||['self','assistant','bot'].includes(String(e?.senderId))
const other=e=>e?.atMe!==true&&!!(e?.elsewhere||e?.addressedElsewhere||e?.hasExplicitMentions||e?.atNames?.length||e?.mentions?.length)
const reliable=e=>!!e&&!!e.senderId&&!bot(e)&&!invalidSource(e)&&Number.isSafeInteger(e.ts)&&
 !e.removed&&!e.noMemory&&!e.noMemberRecall&&!e.noDialogue&&!e.isAnonymous&&!e.anonymous&&
 !e.fromAgent&&!e.authorConflict&&!e.replyConflict&&!e.private&&!e.forwarded&&!e.isForward&&
 !e.forward&&!e.isQuote&&!e.quoted&&!e.editedAt&&!e.recalled&&!e.revokedAt&&!e.withdrawn&&!e.deleted
const usable=e=>reliable(e)&&!!id(e)&&!groupHistoryIsPrivate(e.text)
const addressed=e=>e?.atMe===true||e?.addressed===true
const aside=/^(?:哈+|笑死了?|嘿+|233+|6+|嗯+|哦+|呀+|啊+|[!~。…]+|[\p{Extended_Pictographic}\uFE0F\u200D])+$/u
const dependent=/^(?:好像是?|应该是?|那|还有|我记得|就|是|刚刚|所以|不是|哦|啊|刚才|不过|话说|[ ,]){0,5}(?:你(?!们)|您|我说的|我指的|我问的|我跟你|我给你|你的意思|刚才那|我是说|对你说)/u
const open=/^(?:大家|群友们?|各位|谁来|谁能|谁知道|你们|有没有人|换个话题|不聊了|先不说|题外话|另外问)/u
const noQuotes=s=>clean(s).replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"|‘[^’]*’|^\s*>[^\n]*/gmu,' ').trim()
const names=ctx=>[...new Set(['助手','机器人',...(Array.isArray(ctx?.assistantNames)?ctx.assistantNames:[])])]
 .filter(n=>typeof n==='string'&&/^[\p{L}\p{N}_-]{1,24}$/u.test(n)).map(clean).sort((a,b)=>b.length-a.length).slice(0,16)
function named(ctx,s){
 if(/^(?:他说|她说|转述|转发|引用|有人说)/u.test(s))return ''
 const t=s.replace(/^(?:@|对了|请问|麻烦|不过|那)[ ,]*/u,'')
 for(const n of names(ctx)){
  if(!t.startsWith(n))continue
  const rest=t.slice(n.length)
  if(/^(?:帮我|给我|替我).{0,24}(?:做|画|安排|发|改|写)(?:了|的|过)/u.test(rest))return ''
  if(!rest||/^(?:呢|在嘛|在不在|人呢|出来|呀)[\p{P}\p{S}\s]*$/u.test(rest)||/^(?:[,!?:~\s]|你|您|请|麻烦|帮我|给我|替我|来看看|看看|在吗|还记得|能不能|怎么看|怎么想|早安|晚安)/u.test(rest))return n
 }
 return ''
}
function peerEdge(rows,i){
 const r=rows[i]
 if(!usable(r)||addressed(r))return null
 if(r.replyMessageId==null)return other(r)?{explicit:true}:null
 const parents=rows.slice(0,i).filter(p=>same(id(p),r.replyMessageId))
 const p=parents[0]
 if(parents.length!==1||!usable(p)||p.ts>r.ts||same(p.senderId,r.senderId)||
   r.quoteBy!=null&&!same(p.senderId,r.quoteBy))return null
 return {to:String(p.senderId)}
}
function continuation(ctx,rows,e,text){
 if(open.test(text)||named(ctx,text)||text.length>240)return false
 const mention=names(ctx).some(n=>text.includes(n)&&/(?:你|您).{0,18}(?:跟|给|对|向|喊|问|让|找|和|告诉|发给)\s*$/u.test(text.slice(0,text.indexOf(n))))
 if(mention)return true
 if(!dependent.test(text)||/你(?:自己)?刚(?:刚|才)?(?:画|发)的图/u.test(text))return false
 let noise=0
 const skipped=new Set()
 for(let i=rows.length-1;i>=0&&i>=rows.length-6;i--){
  const r=rows[i],t=clean(r.text)
  if(!usable(r)||addressed(r)||named(ctx,noQuotes(t))||e.ts-r.ts>240000||open.test(t))break
  const edge=peerEdge(rows,i)
  if(same(r.senderId,e.senderId)){
   if(edge)return edge.to?!skipped.has(edge.to):!skipped.size
   if(other(r)||r.replyMessageId!=null||e.ts-r.ts>30000||!dependent.test(t))break
  }else{
   if(same(edge?.to,e.senderId))return !skipped.has(String(r.senderId))
   if(++noise>2)break
   if(!other(r)&&r.replyMessageId==null&&t.length<=24&&aside.test(t))continue
   if(!edge?.to)break
   skipped.add(String(r.senderId));skipped.add(edge.to)
  }
 }
 return false
}
export function recentRows(ctx){
 if(typeof ctx?.store?.recent!=='function')return []
 try{
  const rows=ctx.store.recent(ctx.chatKey,{limit:512,includeSelf:true})
  if(Array.isArray(rows))return rows.filter(e=>e&&(!e.chatKey||e.chatKey===ctx.chatKey))
 }catch{}
 return null
}
export function groupAudience(ctx,rows=recentRows(ctx)){
 const actor=ctx?.triggerEntries?.[0]
 if(!ctx?.chatKey?.startsWith('group:')||ctx.triggerEntries?.length!==1||!reliable(actor)||
    !id(actor)||actor.chatKey&&actor.chatKey!==ctx.chatKey||!rows)return 'unknown'
 if(actor.atMe===true)return 'direct'
 if(other(actor))return 'peer'
 const text=noQuotes(actor.text)
 if(named(ctx,text))return 'name'
 if(actor.replyMessageId!=null){
  const hit=rows.filter(r=>same(id(r),actor.replyMessageId)&&r.ts<=actor.ts)
  if(hit.length!==1||invalidSource(hit[0]))return 'quote'
  if(bot(hit[0]))return 'reply'
  return 'quote'
 }
 const prior=rows.filter(r=>!same(id(r),id(actor))&&r.ts<=actor.ts).sort((a,b)=>a.ts-b.ts)
 if(continuation(ctx,prior,actor,text))return 'peer'
 return names(ctx).some(n=>text.includes(n))?'mention':'open'
}
export const turnStamp=e=>JSON.stringify([e?.mid,e?.ts,e?.senderId,e?.replyMessageId,e?.atMe,e?.addressed,
 e?.atNames,e?.mentions,e?.hasExplicitMentions,e?.addressedElsewhere,e?.elsewhere,e?.quoteBy,e?.text])
export function draftCurrent(ctx,stamp,route){
 const actor=ctx?.triggerEntries?.[0],rows=recentRows(ctx)
 if(!rows||!reliable(actor)||stamp!==turnStamp(actor)||route==='peer'||route==='unknown'||groupAudience(ctx,rows)!==route)return false
 const self=rows.filter(r=>same(id(r),id(actor)))
 if(self.length>1||self.some(r=>!reliable(r)||!same(r.senderId,actor.senderId)||r.ts!==actor.ts||r.text!==actor.text||other(r)))return false
 for(const r of rows){
  if(!same(actor.senderId,r.senderId)||same(id(r),id(actor))||!Number.isSafeInteger(r.ts)||r.ts<actor.ts||invalidSource(r))continue
  if(other(r)||r.replyMessageId!=null&&!same(r.replyMessageId,id(actor))||addressed(r)||named(ctx,noQuotes(r.text))||
    /^(?:不用了|算了|先别|取消|先停|我说的是|我是说|更正|补充|说错了|换个话题|改成|已解决|搞定了)/u.test(clean(r.text)))return false
 }
 return true
}
export function evidenceType(value){
 const s=clean(value)
 if(/开个?玩笑|反串|逗你玩|说着玩|才怪|骗你的|瞎编|纯属玩梗|整活而已|\[狗头\]/u.test(s)&&
   !/(?:不喜欢|讨厌|别|不要|禁止|不是|没在)(?:你)?(?:(?:拿|用|对).{1,16})?开玩笑/u.test(s))return '玩笑或反串'
 if(/听说|据说|转述|据传|传闻|引用|(?:他|她|朋友|有人|别人|同事|群友)(?:们)?(?:刚才|刚刚|跟我)?(?:说|讲|告诉我)|[「『“‘"][^」』”’"]+[」』”’"]/u.test(s))return '转述或引语'
 if(/海龟汤|汤面|汤底|本局谜题|猜谜游戏|角色扮演/u.test(s)&&/猜|凶手|死者|谜底|扮演|设定|是不是|如果/u.test(s))return '游戏内设定或猜想'
 if(/^(?:哇+|呀+|天哪|我的天|好家伙|离谱|太夸张了|笑死我了|不会吧)[呀啊吧啦哦喔吗呢嘛!?.。~]*$/u.test(s))return '即兴感叹'
 if(/猜的|我猜|猜测|估计|好像|未核实|不确定|可能是|假如|假设|也许|似乎|打个比方|举个例子|说不定|没准是|我怀疑|大概是/u.test(s))return '猜测或假设'
 return ''
}
export function perspective(actor,route){
 const s=clean(actor.text),kind=evidenceType(s),notes=[]
 if(route==='mention')notes.push('只提到助手，不能据此认定呼叫。')
 if(actor.replyMessageId!=null||kind||/我.{0,8}[他她]|[他她].{0,10}[我你]|你.{0,8}[他她]/u.test(s))
  notes.push('每段“我”属于那段原话的作者，“你”看当时的收件人。分清发言者、引用者和被提及的人。')
 if(kind)notes.push('本句含'+kind+'，不作为本人确认的事实或执行依据。')
 if(/你(?:之前|刚才|说过|答应)|做好了没|你不是说|执行了吗|发出去了吗|进展呢/u.test(s))
  notes.push('分开承诺、正在处理、自述完成和真实送达。旧回复不能代替实际操作回执。')
 return notes.join('')
}
const topics=[/额度|用量|次数|重置/u,/游戏|服务器|装备|模组|联机/u,/作业|考试|上课|学校|课程/u,/画图|配色|画风|插画|图案|绘图/u,/下班|上班|加班|开会/u]
export function sameTopic(query,hits){
 const unique=s=>topics.filter(re=>re.test(s))
 const now=unique(query)
 if(now.length!==1)return hits
 const related=hits.filter(e=>unique(e.text).length===1&&now[0].test(e.text))
 return related.length?related:hits
}

