// Ephemeral group projections. No saved aliases, new privileges or automatic sends.
import {createHash} from 'node:crypto'
import {authored} from '../trial-evidence.js'
import {groupSourceId} from '../group-memory.js'
import {suppressed} from '../boundaries.js'
import {good,publicWords,historyRows,same,checkPair,indexFor,work} from './continuity.mjs'

const norm=s=>String(s??'').normalize('NFKC').trim()
const bare=s=>norm(s).replace(/“[^”]*”|「[^」]*」|『[^』]*』|‘[^’]*’|"[^"]*"|\x60[^\x60]*\x60|^>.*$/gmu,' ').replace(/\s+/gu,'')
const digest=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex')
const labels=ctx=>[...new Set(['机器人','助手',...(Array.isArray(ctx?.assistantNames)?ctx.assistantNames:[])])]
 .filter(s=>typeof s==='string'&&/^[\p{L}\p{N}_-]{1,24}$/u.test(s)).map(norm).sort((a,b)=>b.length-a.length).slice(0,16)
const owner=(ctx,by)=>typeof ctx.assistantOwnerId==='string'&&ctx.assistantOwnerId!==''&&same(ctx.assistantOwnerId,by)
const different=/(?:别人|朋友|同事|另一个人|隔壁|他|她|它|群友|你|其他人|他们|你们)(?:的|自己家|自己家的|家|家的|养的|那边的|自己的)$|(?:另一只|另一个|别家|别家的|其他的|另外的|那只)$|(?:他们|别人|朋友|同事|他|她)(?:让|叫|找|用)(?:了)?$/u
const mine=/(?:我|咱)(?:们)?(?:的|自己(?:的)?|家(?:的|那只)?|自己家的|养的|这边的|那边的|用的)?$|(?<!帮|替|请)(?:我|咱)(?:们)?(?:(?!帮我|替我|你)[^,。!?]){0,15}(?:让|找|用|给|教|训|收拾|派|问了|跟)(?:了|我家|我的|自家)?$/u
const report=/(?:之前|昨天|上次|后来|刚刚|当时|然后|刚才)$/u
const redir=/换个话题|不聊了|不说这个|先不说|另一个问题|聊点别的|我说的是你|我在叫你|回到正题/u
const pronoun=/让[她它]|[她它](?:的|给|自己|说|还|做|想|弄|又|之前|也|把|怎么|是不是|能不能)|跟[她它]|给[她它]|也给我|这俩.{0,16}底层/u
const presence=(s,names)=>names.some(n=>s.startsWith(n)&&/^(?:呢|在吗|在嘛|在不在|人呢|出来|呀)?[\p{P}\p{S}\s]*$/u.test(s.slice(n.length)))
function label(text,by,ctx,names){
 const s=bare(text)
 let result=''
 for(const n of names){
  let j=-1
  while((j=s.indexOf(n,j+1))!==-1){
   const left=s.slice(0,j),right=s.slice(j+n.length)
   if(different.test(left)||/不是(?:指|说)?你.{0,9}$/u.test(left)||/^.{0,8}不是你/u.test(right))return 'outside'
   if(mine.test(left)){
    if(!owner(ctx,by))return 'outside'
    result='self'
   }else if(/[\p{L}\p{N}_]{1,14}家(?:的|那只)?$/u.test(left))return 'outside'
   else if(!owner(ctx,by)&&(report.test(left)&&/^(?:想|还|说|把|帮|写|改|画|又|自己|忘|做|给)/u.test(right)||
    /^(?:之前|昨天|上次|自己|还把|帮我|给我|替我|把).{0,24}(?:改了|写了|弄了|做了|画了|安排了|删了|并行|统一|做过|说过)/u.test(right)))result='reported'
  }
 }
 return result|| (presence(s,names)?'self':'')
}
const external=k=>k==='outside'||k==='reported'
const domain=/(?:记忆(?:插件|模块|引擎|系统|核心|库)|内置记忆|memory[-_ ]?core)/iu
const unrelated=/(?:gpt|claude|gemini|模型|显卡|气温|手机|游戏版本|客户端版本|内存条|价格|绘图|画图|\d\s*[%°℃元米倍块]|\d{1,2}月\d|(?:\d+\.){3}\d+)/iu
const versions=t=>[...new Set(norm(t).match(/(?<![\d.])v?\d{1,2}\.\d{1,3}(?:\.\d{1,3})?(?![\d.])/giu)||[])].slice(0,3)
const pointer=/^(?:我用的(?:是|就是)?|就是|用的|是)?(?:这|那)(?:一|个)?(?:版|版本)(?:呀|啊|呢|吗|吧|了|哦|[?!.。~])*$/u
const topic=/(?:哪一版|我用的是|最新版|最新的更新|群里最新|新版本|基于什么|版本号|那个版本|这个版本|仓库|群文件|社区版|开发版|更新了啥|更新啥|调研|那一版)/u
const origin=s=>/群文件/u.test(s)?'群文件':/仓库|主分支/u.test(s)?'仓库':/社区版/u.test(s)?'社区版':/自用版|个人版|内置版/u.test(s)?'自用版':'出处未明'
const id=r=>String(r.mid??r.messageId??'')
function recent(ctx,actor,target,key,scope,call){
 const timeline=historyRows(ctx,key)
 if(!timeline||!scope.view||scope.view.disabled||scope.view.muted||scope.view.limits.blocks(actor.text))return []
 const unique=new Map()
 for(const r of timeline.slice(-512)){
  if(!id(r))continue
  unique.set(id(r),unique.has(id(r))?null:r)
 }
 const rows=[]
 for(const r of unique.values()){
  if(!r||id(r)===id(actor)||!r.senderId||r.self||['self','assistant','bot'].includes(String(r.senderId))||
   !Number.isSafeInteger(r.ts)||r.ts>=actor.ts||actor.ts-r.ts>480000||!good(r)||r.editedAt||
   r.images?.length||r.recalled||r.revokedAt||r.withdrawn||r.deleted||r.mentions?.length||r.atNames?.length||
   r.hasExplicitMentions||typeof r.text!=='string'||r.text.length>200||!publicWords(r.text))continue
  const source=groupSourceId(r),event=source&&target.eventBySource(key,source)
  // Count a collapsed echo only for the local duplicate veto. It cannot
  // become a historical quote, a version hint, or a game answer.
  if(call&&!event&&source&&actor.ts-r.ts<=45000&&!suppressed(target,key,source)){
   const folded=target.db.chats[key]?.events.slice(-160).some(e=>good(e)&&scope.visible(e)&&e.at<=r.ts&&
    e.sourceId&&!suppressed(target,key,e.sourceId)&&e.lastRepeatAt>=r.ts&&e.text===authored(r)&&
    e.repeatSpeakers?.some(w=>same(w.id,r.senderId)))
   if(folded)rows.push(r)
   continue
  }
  // Only an authenticated match may provide a cross-turn hint.
  if(!event||event.kind==='self'||!good(event)||!scope.visible(event)||!same(r.senderId,event.speakerId)||
    event.at!==r.ts||event.text!==authored(r)||suppressed(target,key,source))continue
  rows.push(r)
 }
 return rows.sort((a,b)=>b.ts-a.ts).slice(0,80)
}
// A disclaimer only negates its own clause. It cannot license a later
// claim about an external actor's work, even with no punctuation.
const denied=/(?:不是|并非|不可能是|不一定是|不能算是|别算在)(?:由)?我(?:自己|亲手)?(?:负责|完成|做|改|写|处理|弄|搞|开发|实现|维护|优化)?的?|我(?:自己|也)?(?:并没|没|不曾|没有|不负责|未曾|未)(?:有)?(?:参与|负责|完成|做|写|改|删|处理|弄|搞|开发|实现|维护|优化)/gu
const claims=/(?:原来|合着|看来|都是|又是|就是|怪|是)我(?:自己|亲手|干|搞|改|写|做|把|也|的|啊|呀|了)|我(?:自己|当时|昨天|之前|想|也|又|还|亲手|给你|给|刚才|倒是|在|已经|硬|把|这|的|是){0,6}(?:搅|干的|画[的了]|改[的了]|写[的了]|做[的了]|搞[的了砸]|删[了的]|垒|挨骂|认了|背锅|合二为一|弄[的了]|记错)|也得我自己写|是我的锅|昨天挨的骂|(?:由|归)?我(?:当时|也|自己|已经|之前|昨天|当初|刚才|刚|亲自|亲手|还|又|来|把.{1,12}){0,4}(?:负责(?:了|做|写|改|完成|处理|实现|设计|开发|优化)|(?:独立)?(?:开发|实现|完成|设计|优化|维护|处理|改|写|做|弄|调试|更新)(?:了|的|过|完|好)|做(?:开发|优化|调整|改造))|我就是你家的/u
export function acceptReference(ref,draft){
 if(!ref)return true
 if(ref.quiet)return false
 if(typeof draft!=='string')return true
 if(ref.kind==='external')return !draft.normalize('NFKC').split(/[，,。！？!?\n；;]|但(?:是)?|而且|不过|然而|只是/u)
  .some(clause=>claims.test(clause.replace(denied,' ')))
 if(ref.kind==='versions')return !/(?:底模|模型名|底座信息|还是模型版本|已(?:经)?到\s*v?\d+\.|又更了一版|刚跟上.{0,20}落后|从\s*v?\d+\.[\d.]+\s*(?:直接)?(?:升|跳|更)到)/iu.test(draft)
 return !ref.echoes?.includes(norm(draft))
}
const quoteQuery=/^你(?:以前|之前|曾经|上次|上回|那天|刚才|刚刚)?(?:跟我|对我|给我)?(?:说|提|讲|回答)(?:到过|过的|过|到|的是)[「“"]?([\p{L}\p{N}，、]{3,36}?)[」”"]?(?:这句话|这几个字)?(?:吗|么|对吗|对吧|是不是)[?？。!！]*$/u
function priorWords(ctx,actor,target,key,scope){
 const match=quoteQuery.exec(norm(actor.text))
 if(!match||actor.replyMessageId!=null)return
 const none={isolate:true,kind:'prior-unknown',hint:'同一发言人名下没有唯一可核对的送达记录。不能把相似话题或别人的回答当成原话。'}
 const term=match[1],span=/^你刚(?:才|刚)/u.test(norm(actor.text))?1800000:180*86400000
 if(!scope.view||scope.view.muted||scope.view.disabled||scope.view.limits.blocks(actor.text)||!publicWords(term)||
  /(?:以前|刚才|别人|上次|东西|那一版|什么|刚刚|怎么|这个|那个|过的|我的记忆|的记忆|那句话|什么意思|记不记得|机器人|你的话|这句话)/u.test(term)||new Set(term).size<3)return none
 const idx=indexFor(target,key,historyRows(ctx,key))
 if(!idx.ready)return none
 let found
 for(const e of idx.events){
  if(e.kind!=='self'||!same(e.recipientId,actor.senderId)||e.at>=actor.ts||actor.ts-e.at>span||!norm(e.text).includes(term))continue
  const p=checkPair(target,key,idx,e,actor.senderId,scope,actor.ts)
  if(!p||work(p.text)||work(e.text)||!publicWords(e.text)||e.text.length>220||externalExcerpt(ctx,[p],target,key))continue
  if(found)return none
  found={kind:'prior-words',isolate:true,used:[p,e],prompt:'助手当时已回复 '+JSON.stringify(e.text),
   hint:'仅核实对方询问的原话，历史回复不代表事实为真或操作已执行。'}
 }
 return found||none
}

// A game answer needs a recent, explicit host and an unambiguous quoted question.
// Project a verdict only. Never store game roles as personal identities.
const gameStart=/(?:我来(?:出题|主持)|我当主持|我是主持|汤面|我出题).{0,22}海龟汤|海龟汤.{0,22}(?:我来(?:出题|主持)|我当主持|我是主持|汤面|我出题)/u
const uncertainHost=/(?:并?不|没|未|无须|别|不要|不必|不用|假如|如果|要是|可能|也许|好像|不是).{0,10}(?:我|主持|出题|汤面)|(?:我|主持|出题).{0,8}(?:不当|不负责|换人|交给|另请|算了)|[吗么呢吧]([。！!]|$)/u
const gameEnd=/游戏结束|不玩了|揭晓汤底|本局结束|下一局|换题|换主持|重新开始/u
const keyWords=t=>norm(t).replace(/^(?:请问|我猜|这局|所以)/u,'').replace(/[\s?？!！。]+$/u,'')
const possibleVote=/^(?:是|对|不是|不对|无关|不重要|部分对|不一定)[。!！]*$/u
function gameTurn(actor,rows,make,select){
 const q=keyWords(actor.text)
 if(q.length<4||q.length>70||!/(?:是不是|有没有|是否|吗$|么$|[?？]$)/u.test(norm(actor.text)))return
 const start=rows.find(r=>gameEnd.test(r.text)||gameStart.test(r.text))
 if(!start||uncertainHost.test(start.text)||gameEnd.test(start.text)||start.replyMessageId!=null||/[?？]|听说|据说|假设|开玩笑|转述|[「“"]/u.test(start.text))return
 const answers=[]
 for(const r of rows){
  if(r.ts<=start.ts||!same(r.senderId,start.senderId)||r.replyMessageId==null||!possibleVote.test(norm(r.text)))continue
  const asked=rows.find(p=>same(id(p),r.replyMessageId))
  if(!asked||asked.ts<=start.ts||asked.ts>=r.ts||same(asked.senderId,start.senderId)||keyWords(asked.text)!==q)continue
  answers.push([asked,r])
 }
 if(answers.length!==1)return
 const [question,vote]=answers[0]
 select([start,question,vote])
 return make('puzzle','当前是群内推理游戏。同一局中已有相同问题，出题人当时的引用回答为「'+norm(vote.text)+'」。只用于本局，不能当作成员现实经历或自行推断汤底。')
}

export function referenceFocus(ctx,actor,target,key,scope,route){
 if(!good(actor)||!publicWords(actor.text)||actor.images?.length||actor.text.length>400||!id(actor))return
 const ownWords=priorWords(ctx,actor,target,key,scope)
 if(ownWords)return ownWords
 const names=labels(ctx),s=bare(actor.text),by=actor.senderId
 const query=norm(actor.text),point=pointer.test(s)
 let tag=label(query,by,ctx,names),sources=[]
 const call=presence(norm(query),names)
 const numeric=versions(query).length
 const gameQuestion=/是不是|有没有|是否|[吗么?？]$/u.test(query)
 if(!tag&&!call&&!point&&!numeric&&!pronoun.test(s)&&!topic.test(s)&&!gameQuestion)return
 const timeline=recent(ctx,actor,target,key,scope,call)
 const rows=timeline.filter(r=>r.replyMessageId==null)
 const make=(kind,hint,extra={})=>({kind,hint,isolate:true,...extra,
  proof:digest([names,owner(ctx,by),tag,extra,sources.map(r=>[id(r),r.ts,r.senderId,r.text])])})
 if(!tag&&pronoun.test(s)&&!redir.test(s)){
  const quoted=actor.replyMessageId
  for(const r of rows){
   if(quoted!=null?!same(id(r),quoted):!same(r.senderId,by))continue
   if(actor.ts-r.ts>210000||redir.test(r.text)||/我(?:妹妹|姐姐|朋友|同学|同事|妈妈)/u.test(r.text))break
   const t=label(r.text,r.senderId,ctx,names)
   if(t||quoted!=null){
    if(external(t)){tag=t;sources=[r]}
    break
   }
  }
 }
 if(external(tag)){
  const asked=['direct','name','reply'].includes(route)||/(?:你怎么看|你觉得呢|你也会吗|你呢|你能不能)/u.test(s)
  const hint=tag==='outside'?'发言者说的是其他实例。用第三人称，不认领对方的代码、经历、错误、承诺或记忆。':'这是转述，不能确认指当前助手。不要用第一人称认领。'
  return make('external',hint+(asked?'对方明确询问时可给出自己的意见。':'仅提及别处的助手，避免主动接话。'),{quiet:!asked})
 }
 if(actor.replyMessageId!=null)return
 if(call){
  const counts=new Map()
  for(const r of rows){
   const t=norm(r.text)
   if(actor.ts-r.ts>45000||t.length>32||presence(t,names))continue
   if(!counts.has(t))counts.set(t,new Set())
   counts.get(t).add(String(r.senderId))
  }
  const echoes=[...counts].filter(([,v])=>v.size>=3).map(([t])=>t)
  sources=rows.filter(r=>echoes.includes(norm(r.text))&&actor.ts-r.ts<=45000)
  if(echoes.length)return make('call','对方刚刚单独呼唤你。自然应声，不要延续其他人的复读。',{echoes})
  return
 }
 if(gameQuestion){
  if(historyRows(ctx,key)?.some(r=>r.ts>actor.ts&&good(r)&&gameEnd.test(r.text)))return
  const game=gameTurn(actor,timeline,make,rows=>{sources=rows})
  if(game)return game
 }
 if(unrelated.test(query)||(!numeric&&!point&&!topic.test(s)))return
 const eligible=[]
 for(const r of rows){
  if(same(by,r.senderId)&&(redir.test(r.text)||unrelated.test(r.text)&&!domain.test(r.text)))break
  if(!unrelated.test(r.text)&&!external(label(r.text,r.senderId,ctx,names)))eligible.push(r)
 }
 const anchors=eligible.filter(r=>domain.test(r.text))
 const anchor=anchors.find(r=>same(by,r.senderId))||anchors[0]
 const nearby=eligible.filter(r=>versions(r.text).length&&actor.ts-r.ts<=240000&&r.ts>=(anchors.at(-1)?.ts??actor.ts-180000))
 const mine=nearby.find(r=>same(by,r.senderId))
 const relevant=domain.test(query)||anchor&&(actor.ts-anchor.ts<=180000||mine&&actor.ts-mine.ts<=90000)
 if(!relevant||(!numeric&&!nearby.length)||point&&!mine&&new Set(nearby.flatMap(r=>versions(r.text))).size>1){
  if(point)return make('unclear','版本指代缺少可靠依据，不从无关的旧话题补全。')
  return
 }
 const refs=[...new Set([mine,...nearby].filter(Boolean))].slice(0,4)
 sources=[...new Set([anchor,...refs].filter(Boolean))]
 const history=refs.map(r=>[same(r.senderId,by)?'本轮发言人':'其他成员',versions(r.text),origin(r.text)])
 return make('versions','当前话题是记忆插件。版本号只是发言者提及的数字，优先参考同一人上一句。仓库、群文件和个人版分开，不推断模型、发布顺序或实际安装情况。'+(refs.length?'此前提及 '+JSON.stringify(history):''))
}
export function externalExcerpt(ctx,used,target,key){
 const names=labels(ctx)
 for(const e of used||[]){
  const parent=e.kind==='self'&&e.replyTo?target.db.chats[key]?.events.find(r=>r.id===e.replyTo):e
  if(parent?.speakerId&&external(label(parent.text,parent.speakerId,ctx,names)))return true
 }
 return false
}
