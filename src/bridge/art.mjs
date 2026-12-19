// Optional host integration. This module never schedules or bills a job.
import {createHash} from 'node:crypto'
import {suppressed} from '../boundaries.js'
import {good,same,historyRows,publicWords,indexFor,delivery} from './continuity.mjs'
import {policy} from './preferences.mjs'
import {evidenceType} from './turn.mjs'
const num=v=>'一二三四五六七八九十'.indexOf(v)+1||Number(v)
const codes=/(?:作品\s*#?|#)([a-f0-9]{8})(?![a-f0-9])/giu
const timeLimit=7*86400000
const stable=s=>['string','number'].includes(typeof s)&&/^[\w.-]{1,100}$/u.test(String(s))&&String(s)!=='0'
const validUser=v=>v&&!v.muted&&!v.disabled&&!v.limits.all&&!v.limits.topics.length
const visible=(v,r)=>validUser(v)&&r.ts>v.floor
const blocked=/(?:先别|暂停|先停|先不|先算了|算了|停止|停下|取消|等一等|不用画|不画了|不继续|别动手|不要动手|别画|不要画|别重画|不要改|别改|不用改|不太合适|不合适|不太好看|不喜欢|不满意|不怎么好|得多久|要多久|多长时间|几分钟|多少|费用|额度|多少钱|会不会|能不能|可不可以|好不好|要不要|可以不|行不行|怎么样|怎么收费|会更|你觉得|假如|如果|是不是|能否|[?？]|[吗嘛么呢][呀啊。！!~～ ]*$)/u
const edit=/(?:换成|换回|改成|改为|改一下|修改|只改|保留.{1,10}改|继续画|重画|重绘|画出来|画一张|再画|绘制|生成|出图|去掉|加上)/u
const lock=/(?:其[他余它]|背景|脸|五官|构图|姿势|发型|画风)(?:地方|部分)?(?:都)?(?:别|不要|不用|不)(?:再)?(?:改动?|动|换)|(?:不要|别|不用)改(?:动)?(?:脸|背景|五官|衣服|发型|姿势|构图|画风|配色)/gu
export function drawingIntent(text){
 const s=String(text??'').normalize('NFKC').trim()
 if(!s||s.length>320||/工单|任务编号|代码|部署|项目进度|私聊|换个话题/u.test(s))return 'none'
 if(evidenceType(s))return 'discussion'
 if(/^我(?:自己|已经|刚才|刚|也|这边|画的图){0,4}(?:画完|画好|画出来|发了|发出)/u.test(s))return 'statement'
 if(/^(?:(?:我的|我让你|我请你|你|给我|刚才|画的|点的|那张|这张|上一张|图|绘图|图片|成图|作品|已经|现在)){0,9}(?:(?:画完|画好|发了|发出|验收|复核|好了|出图|完成)(?:了|去|通过)?(?:吗|嘛|没|没有|呢|[?？])|进度(?:如何|怎么样|呢)?|什么状态)[?？。!！]*$/u.test(s)&&/画|图|作品/u.test(s))return 'status'
 if(blocked.test(s.replace(lock,'保持原样')))return 'discussion'
 if(edit.test(s)&&/^(?:(?:请|请你|麻烦|帮我|把|用|将|按|照着|从|基于|就|只|继续|重画|重绘|给我|再|我的|这次|以|那就|回到|[ ,]){0,8})(?:作品|#|第|初版|上一?版|上一?张|这张|眼睛|背景|头发|发型|衣服|裙子|发色|改|画)/u.test(s))return 'request'
 return 'none'
}
export function listedPhotos(text){
 const s=String(text).normalize('NFKC')
 if(!/(?:张|幅)/u.test(s)||!/第|对比|比较|区别|这[两三23]张|哪张/u.test(s))return
 const matches=[...s.matchAll(/第([零一二三四五六七八九十\d]+)(?=张|幅|[、,\s和与及跟])/gu)]
 const list=matches.map(m=>num(m[1]))
 if(list.length){
  if(list.length>3||new Set(list).size!==list.length||list.some(x=>!Number.isInteger(x)||x<1||x>3))return []
  return list
 }
 const n=/(?:这|那|最近|刚才|上)(两|二|三|2|3)(?:张|幅)/u.exec(s)?.[1]
 if(n)return n==='三'||n==='3'?[1,2,3]:[1,2]
}
const gallery=s=>/作品(?:相册|集|列表)|绘图相册|本群相册|我的画册/u.test(s)
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,8)
const mid=r=>r.mid??r.messageId
function permitted(store,key,r,rows,cache=new Map()){
 if(!r||r.dead||suppressed(store,key,r.source)||suppressed(store,key,r.ask))return false
 const matches=rows.filter(x=>same(mid(x),r.mid))
 const asks=rows.filter(x=>same(mid(x),r.request))
 if(matches.length>1||asks.length>1||matches.some(e=>!good(e)||!e.self||e.ts!==r.ts||e.imageUnavailable)||
   asks.some(e=>!good(e)||!same(e.senderId,r.by)))return false
 if(!cache.has(r.by))cache.set(r.by,policy(store,key,r.by))
 const owner=cache.get(r.by),parent=store.eventBySource(key,r.ask)
 return good(parent)&&same(parent.id,r.event)&&same(parent.speakerId,r.by)&&parent.at<=r.ts&&owner.visible(parent)&&visible(owner.view,r)
}
// Only accept a delivered, single-image reply to one known request.
// A receipt supplies authorship of the request, never identity of its subject.
export function noteArt(store,key,entry,who,linked,state,source){
 if(!key.startsWith('group:'))return false
 const chat=store.db.chats[key],t=Date.now(),old=chat?.meta?.artSources||[]
 if(!chat)return false
 const hit=old.find(r=>r.source===source||same(entry.messageId,r.mid))
 if(hit){
  if(hit.dead)return false
  if(state==='撤回'||state==='失败'||hit.source!==source||!same(hit.mid,entry.messageId)||!good(entry)||!good(entry.receipt)){
   hit.dead=true
   return true
  }
  return false
 }
 if(!linked||state!=='送达'||entry.type!=='image'||entry.imageCount!==1||entry.memoryArt!==true||
    !good(entry)||!good(entry.receipt)||entry.receipt.status!=='delivered'||!stable(entry.messageId)||!stable(who?.source)||
    !same(entry.replyMessageId,who.source)||!Number.isSafeInteger(entry.at)||entry.at>t+10000||t-entry.at>timeLimit)return false
 const request=String(who.source),by=String(who.recipientId),ask='in:'+by+':'+request
 const parent=store.eventBySource(key,ask),scope=policy(store,key,by)
 if(!good(parent)||!same(parent.id,who.replyTo)||!same(parent.speakerId,by)||!scope.visible(parent)||parent.at>entry.at||
    suppressed(store,key,ask)||!visible(scope.view,{ts:parent.at})||!publicWords(parent.text))return false
 const item={mid:String(entry.messageId),source,ts:entry.at,by,request,ask,event:parent.id,code:hash(JSON.stringify([key,entry.messageId,source]))}
 if(entry.baseMessageId!=null){
  const base=old.find(r=>same(r.mid,entry.baseMessageId))
  if(!base||base.by!==by||base.ts>=item.ts||!permitted(store,key,base,[]))return false
  item.parent=base.mid
 }
 ;(chat.meta??={}).artSources=[...old.filter(r=>t-r.ts<=timeLimit),item].sort((a,b)=>a.ts-b.ts).slice(-128)
 return true
}
const unsure={isolate:true,hint:'作品来源或顺序不清楚，请对方引用原图或给出本群作品编号。不触发绘图。'}
const artQuestion=/(?:这|那|刚才|上|刚刚|刚发|刚画|你刚发|你发|你画|里面|它|图里).{0,18}(?:图|张|眼睛|颜色|什么|品种|是谁|好看|哪里|是谁|几只|爪子|耳朵|尾巴|怎么|啥)|^(?:为什么|那它|它的|怎么|这是|这只).{0,22}[呢吗呀?？]$/u
export function artTurn(store,key,actor,text,ctx,scope){
 if(!good(actor)||!validUser(scope.view)||!visible(scope.view,{ts:actor.ts})||actor.images?.length||actor.imageCount||
    !Number.isSafeInteger(actor.ts)||actor.chatKey&&actor.chatKey!==key||!publicWords(text.replace(codes,'作品'))||
    /工单|任务编号|我发的|我刚发|别人发|他发的|她发的/u.test(text))return
 const rows=historyRows(ctx,key)
 if(!rows)return
 const intent=drawingIntent(text),edit=intent==='request'
 if(intent==='statement')return {isolate:true,hint:'这是对方在讲自己的创作，不报助手订单状态。'}
 const at=actor.ts,by=String(actor.senderId),ref=actor.replyMessageId
 const album=(store.db.chats[key]?.meta?.artSources||[]).filter(r=>r.ts<=at&&at-r.ts<=timeLimit)
 const codesIn=[...text.matchAll(codes)].map(m=>m[1].toLowerCase())
 const order=listedPhotos(text)
 const own=edit||intent==='status'||/我的|我点的|给我画/u.test(text)
 const cache=new Map([[by,scope]])
 const version=/第([一二三四五六七八九十1-9])版|初版|上一?版/u.exec(text)
 const follow=/^(?:那|为什么|它的?|那只|图里|刚才).{0,10}(?:爪子|颜色|眼睛|品种|背景|花纹|尾巴|发型|耳朵|姿势|衣服)/u.test(text)
 if(!gallery(text)&&intent!=='status'&&!edit&&!codesIn.length&&!version&&!order&&ref==null&&!follow&&!artQuestion.test(text))return
 const visibleArt=album.filter(r=>(!own||r.by===by)&&permitted(store,key,r,rows,cache))
 if(gallery(text)&&ref==null&&!edit){
  const items=visibleArt.slice(-6)
  return {isolate:true,hint:items.length?'本群最近可核对的作品，按时间从早到晚列出。只复述作品编号和时间。':'这里没有可核实的作品记录。',
   prompt:items.map(r=>'#'+r.code+' '+new Date(r.ts).toISOString()).join('\n')}
 }
 if(intent==='status'){
  const latest=album.filter(r=>r.by===by&&(ref==null||same(ref,r.mid))).at(-1)
  return {isolate:true,hint:latest&&visibleArt.includes(latest)?'此人点的作品 #'+latest.code+' 有图像送达回执。未核对最新任务的进度或用户验收。':'没有当前请求的可靠送达依据，不能断言已发、正在画或用户已验收。'}
 }
 const quoted=ref!=null&&album.find(r=>same(ref,r.mid))
 if(ref!=null&&!quoted)return
 const asksForEdit=edit&&(codesIn.length||version||order||quoted||/换成|改成|修改|继续画|重画|重绘|只改|上一?张/u.test(text))
 if(!album.length&&!codesIn.length&&!version)return
 if(!quoted&&!codesIn.length&&!order&&!version&&!asksForEdit&&!follow&&!artQuestion.test(text))return
 if(edit&&!asksForEdit)return
 if(!edit&&intent==='discussion'&&/继续画|重画|重绘|换成|改成|画出来/u.test(text))return {isolate:true,hint:'只讨论这次修改的想法，不执行绘图。'}
 if(codesIn.length&&/颜色值|色号|色码|透明度|rgba/iu.test(text)&&!text.includes('作品'))return
 const recent=album.filter(r=>at-r.ts<=600000)
 const uploads=store.db.chats[key]?.meta?.photoSources||[]
 const otherPhoto=since=>uploads.some(r=>r.ts>=since&&r.ts<=at)||rows.some(e=>!e.self&&e.ts>=since&&e.ts<=at&&(e.images?.length||e.imageCount))
 let chosen=[]
 if(codesIn.length){
  if(quoted||version||order||edit&&codesIn.length!==1)return unsure
  chosen=codesIn.map(code=>{
   const choices=visibleArt.filter(r=>r.code===code)
   return choices.length===1?choices[0]:null
  })
 }else if(quoted){
  if(version||order)return unsure
  chosen=[quoted]
 }else if(version){
  const last=album.filter(r=>r.by===by).at(-1)
  if(!last||at-last.ts>45*60000||order)return unsure
  const chain=[last]
  while(chain[0].parent){
   const previous=album.find(r=>same(r.mid,chain[0].parent))
   if(!previous||previous.by!==by||previous.ts>=chain[0].ts||!visibleArt.includes(previous))return unsure
   chain.unshift(previous)
  }
  chosen=[version[1]?chain[num(version[1])-1]:version[0]==='初版'?chain[0]:chain.at(-2)]
 }else if(order){
  if(!recent.length)return
  if(otherPhoto(at-600000)||recent.length<2||recent.length>3||new Set(recent.map(r=>r.ts)).size!==recent.length)return unsure
  if(!/第/u.test(text)&&order.length!==recent.length)return unsure
  chosen=order.map(n=>recent[n-1])
 }else{
  const last=recent.at(-1)
  if(!last||otherPhoto(last.ts))return
  if(at-last.ts>120000){
   if(edit||!follow)return
   const idx=indexFor(store,key,rows)
   const viewed=idx.events.findLast(e=>e.kind==='self'&&same(e.recipientId,by)&&e.photoLink&&e.at<at&&at-e.at<=600000)
   const link=viewed?.photoLink
   if(!link||link.by!=='self'||!same(link.mid,last.mid)||link.ts!==last.ts||
    suppressed(store,key,'in:'+by+':'+link.ask)||rows.some(e=>same(mid(e),link.ask)&&(!good(e)||!same(e.senderId,by)))||
    !delivery(store,key,viewed,idx,scope))return
  }
  if(recent.at(-2)?.ts===last.ts)return unsure
  chosen=[/上一张/u.test(text)?recent.at(-2):last]
 }
 if(!chosen.length||chosen.length>3||new Set(chosen).size!==chosen.length||chosen.some(r=>!visibleArt.includes(r)))return unsure
 const mix=edit&&chosen.length===2&&/第.张的?(?:发型|衣服|配色|姿势|背景|画风).{0,12}第.张的?(?:发型|衣服|配色|姿势|背景|画风)/u.test(text)
 if(edit&&(chosen.length>1&&!mix||actor.atMe!==true))return unsure
 const plan=chosen.map(r=>({mid:r.mid,senderId:'self',ts:r.ts,count:1,art:true,code:r.code}))
 const roles=chosen.map((r,i)=>'图'+(i+1)+(r.by===by?'由本轮提问者点图':'由其他成员点图')).join('，')
 return {plan,isolate:true,kind:edit?'revision':'art',
  hint:roles+'。点图人、画中角色和当前提问者分别核对。仅根据实际读到的图片回答。'+(edit?'只按本句明确选择的原图和特征提供参考，执行权限由宿主检查。':'看图或比较，不执行绘图。')}
}

