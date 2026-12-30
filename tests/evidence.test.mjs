// All identities, receipts, windows, and events are fictional.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {pathToFileURL,fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {test,after} from 'node:test'
const src=['../','../'].map(k=>fileURLToPath(new URL(k,import.meta.url))).find(k=>fs.existsSync(path.join(k,'skill.json')))
const root=fs.mkdtempSync(path.join(process.env.QA_SCRATCH||os.tmpdir(),'evidence-test-'))
for(const item of ['src','index.js','skill.json','package.json','data/dict.txt']){
 fs.cpSync(path.join(src,item),path.join(root,item),{recursive:true})
}
const api=await import(pathToFileURL(path.join(root,'index.js')))
const config=JSON.parse(fs.readFileSync(path.join(root,'skill.json'))).settings
const tools=new Map()
function start(options={}){
 api.setup({log(){},config:()=>({...config,semanticMode:'off',...options}),registerTool:t=>tools.set(t.id,t)})
}
start()
after(()=>api.dispose())
// Relative-day fixtures that subtract several minutes must not cross
// midnight by accident. Use the most recent local noon for these cases.
const now=Date.now()
const noon=new Date(now)
noon.setHours(12,0,0,0)
if(noon.getTime()>now)noon.setDate(noon.getDate()-1)
const dayAnchor=noon.getTime()
let seq=0
function chat(group=true,anchor=now){
 const key=(group?'group:':'private:')+'sample-'+ ++seq
 const rows=[]
 async function turn(text,ago=10,extra={},scope={}){
  const entry={chatKey:key,text,id:++seq,mid:'msg'+seq,ts:anchor-ago*1000,senderName:'同名',senderId:'A',...extra}
  rows.push(entry)
  const c={chatKey:key,messages:[],sessionId:'turn'+seq,triggerEntries:[entry],store:{recent:()=>rows},...scope}
  api.hooks['before-context'](c)
  await api.hooks['before-llm-messages'](c)
  c.output=c.messages.map(m=>m.content).join('\n')
  return c
 }
 function deliver(c,text,patch={}){
  const r=c.triggerEntries[0],messageId='ack'+ ++seq
  const sent={type:'text',text,messageId,recipientId:r.senderId,at:r.ts+2000,receipt:{status:'delivered',messageId},...patch}
  const send=e=>api.hooks['after-tool']({chatKey:key,session:{id:c.sessionId,sent:[e]}})
  send(sent)
  rows.push({self:true,senderId:'self',text,chatKey:key,ts:sent.at,mid:messageId,replyLocal:r.id})
  return change=>send({...sent,...change})
 }
 return {key,rows,turn,deliver}
}
for(const g of [true,false]){
 const type=g?'群':'私'
 for(const flag of ['authorConflict','replyConflict','anonymous','isAnonymous','forwarded','isForwarded','noMemory','noRecall','isBot','fromAgent','noMemberRecall','edited','deleted']){
  test(type+'拒绝异常来源 '+flag,async()=>{
   const {turn,key}=chat(g)
   await turn('我家猫叫小跟班',300,{[flag]:true})
   const current=await turn('我家猫叫什么？')
   assert.doesNotMatch(current.output,/小跟班/)
   const stored=JSON.parse(fs.readFileSync(path.join(root,'data/memory-core.json'))).chats[key]
   assert(!stored.events.some(e=>e.text.includes('小跟班')))
   assert.doesNotMatch((await tools.get('memory_search').execute(current,{query:'我家猫叫什么？'})).content,/小跟班/)
  })
 }
 for(const [reason,patch] of Object.entries({错人:{recipientId:'B'},无身份:{recipientId:undefined},错群:{to:'group:other'},回执冲突:{receipt:{status:'delivered',messageId:'other'}},未送达:{pending:true},回执缺失:{receipt:undefined},引用冲突:{replyMessageId:'other'},禁止记忆:{noMemory:true},发送失败:{failed:true}})){
  test(type+'不认领错误回执 '+reason,async()=>{
   const h=chat(g)
   h.deliver(await h.turn('我的灯架该用什么材质？',200),'可以试试胡桃木的。',patch)
   assert.doesNotMatch((await h.turn('你刚才对我说了什么？')).output,/胡桃木/)
  })
 }
 test(type+'区分最新本人、回复和指定片段，双轮保持时间顺序',async()=>{
  const h=chat(g)
  h.deliver(await h.turn('我计划搭一个阁楼',500),'看看承重的横梁。')
  h.deliver(await h.turn('我还想做一张长桌',380),'可以搭配长条木凳。')
  await h.turn('我刚找到一块格纹桌布',220)
  await h.turn('我讲过星空天幕',215,{senderId:'B'})
  const x=await h.turn('我刚才说了什么？',200)
  assert.match(x.output,/格纹桌布/)
  assert.doesNotMatch(x.output,/横梁|长条木凳|天幕/)
  const y=await h.turn('上次我说「计划搭一个」时你是怎么回复我的？',170)
  assert.match(y.output,/横梁/);assert.doesNotMatch(y.output,/长条木凳/)
  const z=await h.turn('刚才这两轮你分别是怎么回答我的？',150)
  assert.match(z.output,/横梁[\s\S]*长条木凳/)
  assert(api.checkMemoryDraft(z,'先说了横梁，再说木凳。'))
  h.rows[1].recalled=true
  assert(!api.checkMemoryDraft(z,'先说了横梁，再说木凳。'))
 })
 for(const mode of ['recalled','remove','edit','owner','duplicate','forward','permission']){
  test(type+'投递前历史失效 '+mode,async()=>{
   const h=chat(g)
   await h.turn('我家猫叫毛栗子',400)
   const x=await h.turn('我家猫叫什么？')
   assert.match(x.output,/毛栗子/)
   assert(api.checkMemoryDraft(x,'你说它叫毛栗子。'))
   const e=h.rows[0]
   if(mode==='edit')e.text='我家猫叫新月'
   if(mode==='recalled')e.recalled=true
   if(mode==='remove')h.rows.shift()
   if(mode==='owner')e.senderId='B'
   if(mode==='duplicate')h.rows.push({...e})
   if(mode==='forward')e.forwarded=true
   if(mode==='permission')e.noMemory=true
   assert(!api.checkMemoryDraft(x,'你说它叫毛栗子。'))
  })
 }
 test(type+'改口前后仅给对应的原话',async()=>{
  const h=chat(g)
  await h.turn('我最喜欢喝茉莉银针茶',600)
  await h.turn('我改变主意了，现在最喜欢喝炭焙乌龙',300)
  const latest=await h.turn('我现在喜欢喝什么茶？',100)
  assert.match(latest.output,/炭焙乌龙/);assert.doesNotMatch(latest.output,/银针/)
  const first=await h.turn('最早我喜欢喝什么茶？',80)
  assert.match(first.output,/银针/);assert.doesNotMatch(first.output,/炭焙乌龙/)
 })
 test(type+'没有把重复片段当作唯一线索',async()=>{
  const h=chat(g)
  h.deliver(await h.turn('今晚来做饼干吧',600),'准备黄油')
  h.deliver(await h.turn('今晚来做奶酥吧',300),'准备奶粉')
  assert.doesNotMatch((await h.turn('上次我说「今晚来做」时你是怎么回复我的？')).output,/黄油|奶粉/)
 })
 test(type+'相同发送人撤回后不回退到前一条回复',async()=>{
  const h=chat(g)
  h.deliver(await h.turn('给盆栽浇点水好吗',600),'可以等到傍晚')
  const change=h.deliver(await h.turn('那我今天先做什么',300),'先清理枯叶')
  change({recalled:true})
  assert.doesNotMatch((await h.turn('你刚才对我说了什么？')).output,/枯叶|傍晚/)
 })
}

test('含图片关键词的追问仍以本人原话为准',async()=>{
 const h=chat()
 await h.turn('刚刚看了晚霞的图片，最喜欢金色云朵',400)
 const x=await h.turn('我之前说「刚刚看了」的完整原话是什么？')
 assert.match(x.output,/金色云朵/);assert.deepEqual(api.getMemoryImagePlan(x),[])
})
test('紧张、夸张不属于图片量词',async()=>{
 const h=chat()
 await h.turn('我明天要参加大提琴试奏，有点紧张',400)
 const x=await h.turn('我之前为什么紧张？')
 assert.match(x.output,/大提琴/);assert.doesNotMatch(x.output,/图片/)
 const y=await h.turn('他之前为什么这么夸张？')
 assert.doesNotMatch(y.output,/没有可核实的图片/)
})
test('模糊感受不得用上个月的经历补齐',async()=>{
 const h=chat()
 await h.turn('我周末有一场钢琴比赛，特别紧张',30*86400)
 assert.doesNotMatch((await h.turn('我又开始紧张了')).output,/钢琴/)
})
test('明确拒绝后不因考试话题再次提起',async()=>{
 const h=chat()
 h.deliver(await h.turn('我下午要考美术鉴赏',19000),'等你的好消息。')
 await h.turn('不要再提美术鉴赏了',12000)
 assert.doesNotMatch((await h.turn('刚刚考完，松了口气')).output,/鉴赏/)
})
test('角色名与平台提及同时出现时尊重真实收件人',async()=>{
 const h=chat()
 await h.turn('我最爱喝拿铁',600)
 const x=await h.turn('小竹，我喜欢喝什么？',100,{atQqs:['other']},{assistantNames:['小竹']})
 assert.equal(api.groupAudience(x),'peer');assert.doesNotMatch(x.output,/拿铁/)
 assert(!api.checkMemoryDraft(x,'我记得。'))
})
test('同名复读旁人被撤回不影响本人的原话',async()=>{
 const h=chat(true,dayAnchor)
 await h.turn('我今天要修小提琴',300)
 await h.turn('我今天要修小提琴',270,{senderId:'B'})
 const x=await h.turn('我今天要做什么？',10)
 assert.match(x.output,/小提琴/)
 h.rows[1].recalled=true
 assert(api.checkMemoryDraft(x,'小提琴'))
 h.rows[0].recalled=true
 assert(!api.checkMemoryDraft(x,'小提琴'))
})
test('不因相同片段串到别人的回复',async()=>{
 const h=chat()
 h.deliver(await h.turn('准备在门边做个小屋',290,{senderId:'B'}),'用绿色的门')
 assert.doesNotMatch((await h.turn('上次我说「做个小屋」时你是怎么回复我的？')).output,/绿色/)
})
test('同一来源有两个作者时不能复用',async()=>{
 const h=chat()
 await h.turn('我家狗叫暖炉',200)
 h.rows.push({...h.rows[0],senderId:'B'})
 assert.doesNotMatch((await h.turn('我家狗叫什么？')).output,/暖炉/)
})
test('一周内的无关消息不主动搬出运动经历',async()=>{
 const h=chat()
 h.deliver(await h.turn('我每天晚上都去公园跑步',18000),'慢慢来就好。')
 for(const s of ['芯片的跑分变高了','我同事今天也跑完了','别再提以前的事了']){
  assert.doesNotMatch((await h.turn(s)).output,/公园/)
 }
})
async function windowCase(){
 const h=chat(false),t=now-20000
 const shared={senderId:'A',chatKey:h.key,memoryOwner:'bird'}
 const old={...shared,ts:t-120000,mid:'w1',threadId:'one',text:'我喜欢喝龙井茶'}
 const actor={...shared,ts:t,mid:'w2',threadId:'two',text:'我喜欢喝什么？'}
 const person={key:h.key,account:'bot1',user:'A',persona:'bird'}
 const oldScope={...person,threadId:'one',visibility:'private_threads',approved:true,rows:[old]}
 const scope={...person,rows:[actor],threadId:'two',trigger:actor.mid,authorized:true,paused:false,windows:true,
   enabled:true,now,visible:()=>true,sources:[oldScope]}
 const c={threadId:'two',windowMemory38:true,selfId:'bot1',companionId:'bird',readSubjectScope:()=>scope}
 const ask=()=>h.turn(actor.text,20,actor,c)
 return {h,ask,old,oldScope,scope,c}
}
for(const [label,mutate] of Object.entries({
 '来源已撤':o=>o.old.recalled=true,'当前权限失效':o=>o.scope.authorized=false,
 '账号换人':o=>o.oldScope.account='bot2','聊天不可见':o=>o.scope.visible=()=>false,
 '异步可见性不是授权':o=>o.scope.visible=async()=>true,'来源有同号消息':o=>o.oldScope.rows.push({...o.old}),
 '当前触发不符':o=>o.scope.trigger='other','标识缺失':o=>delete o.old.mid,
 '归属不符':o=>o.old.memoryOwner='other','来源拒绝':o=>o.oldScope.approved=false,
 '角色变更':o=>o.oldScope.persona='other','成员冲突':o=>o.old.senderId='other',
 '窗口错配':o=>o.old.threadId='other','关闭':o=>o.scope.enabled=false,
 '暂停':o=>o.scope.paused=true,'授权回调故障':o=>o.c.readSubjectScope=()=>{throw Error('offline')}
})){
 test('分窗复查 '+label,async()=>{
  const o=await windowCase(),x=await o.ask()
  assert.match(x.output,/龙井茶/);assert(api.checkMemoryDraft(x,'龙井茶'))
  mutate(o)
  if(label==='授权回调故障')x.readSubjectScope=o.c.readSubjectScope
  assert(!api.checkMemoryDraft(x,'龙井茶'))
  assert.doesNotMatch((await o.ask()).output,/龙井茶/)
  assert.doesNotMatch((await tools.get('memory_search').execute(x,{query:'茶'})).content,/龙井茶/)
 })
}
test('分窗上下文不写入普通聊天库，缺协议时也不回退到旧库',async()=>{
 const o=await windowCase()
 const x=await o.ask()
 o.h.deliver(x,'你说过龙井茶。')
 await api.dispose();start()
 assert.doesNotMatch((await o.h.turn('你刚才对我说了什么？')).output,/龙井茶/)
 await o.h.turn('我最喜欢喝祁门红茶',600)
 const r=await o.h.turn('我喜欢喝什么？',10,{threadId:'unknown'},{threadId:'unknown'})
 assert.doesNotMatch(r.output,/祁门红茶|龙井茶/)
})
test('关闭偏好提示时不经新增路径绕过',async()=>{
 await api.dispose();start({memberPreferences:false})
 try{
  const h=chat()
  await h.turn('我现在最喜欢喝白牡丹茶',250)
  assert.doesNotMatch((await h.turn('我现在喜欢喝什么茶？')).output,/白牡丹茶/)
 }finally{await api.dispose();start()}
})

for(const g of [true,false]){
 const name=g?'群':'私'
 for(const mode of ['wrong','wrongAck','ackRevoked','bareRecall','noAuthor','conflict','becameBot','blocked','edited']){
  test(name+'同一消息事后失效，检索和重载都拒绝 '+mode,async()=>{
   const h=chat(g)
   const notify=h.deliver(await h.turn('我自己做个灯罩合适吗？',500),'可以考虑竹编骨架。')
   const r=await h.turn('你刚才对我说了什么？',200)
   assert.match(r.output,/竹编骨架/)
   const reply=h.rows[1],mid=reply.mid
   if(mode==='wrong')notify({recipientId:'B'})
   if(mode==='wrongAck')notify({receipt:{status:'delivered',messageId:mid,recipientId:'B'}})
   if(mode==='ackRevoked')notify({receipt:{status:'revoked',messageId:mid}})
   if(mode==='bareRecall')notify({recalled:true,messageId:undefined})
   if(mode==='noAuthor')h.rows[0]={mid:h.rows[0].mid,recalled:true}
   if(mode==='conflict')h.rows.push({...h.rows[0],senderId:'C'})
   if(mode==='becameBot')h.rows[0].isBot=true
   if(mode==='blocked')h.rows[0].noMemberRecall=true
   if(mode==='edited')h.rows[0].text='我想做一个杯子。'
   assert(!api.checkMemoryDraft(r,'竹编骨架'))
   const search=()=>tools.get('memory_search').execute(r,{query:'竹编骨架'})
   assert.doesNotMatch((await search()).content,/竹编骨架/)
   await api.dispose();start()
   h.rows.length=0
   const next=await h.turn('你上次是怎么回复我的？',10)
   assert.doesNotMatch(next.output,/竹编骨架/)
   assert.doesNotMatch((await search()).content,/竹编骨架/)
  })
 }
 test(name+'延迟回执确认前不进入检索，匹配送达才认领',async()=>{
  const h=chat(g)
  const c=await h.turn('我想学学做木工',500)
  const notify=h.deliver(c,'从松木小凳开始吧。',{receipt:undefined})
  const mid=h.rows[1].mid
  assert.doesNotMatch((await tools.get('memory_search').execute(c,{query:'松木小凳'})).content,/松木小凳/)
  notify({receipt:{messageId:mid,status:'delivered'}})
  assert.match((await h.turn('你上次是怎么回复我的？')).output,/松木小凳/)
 })
 test(name+'昨天和改口之前都不读今天的新说法',async()=>{
  const h=chat(g,dayAnchor)
  await h.turn('我最喜欢喝高山乌龙茶',86400)
  await h.turn('更正一下，我现在最喜欢喝生椰拿铁',300)
  for(const q of ['我昨天最喜欢喝什么茶？','我改口之前最喜欢喝什么茶？']){
   const x=await h.turn(q,100)
   assert.match(x.output,/高山乌龙/);assert.doesNotMatch(x.output,/生椰拿铁/)
  }
 })
 test(name+'当天任务完成后不再作为待办',async()=>{
  const h=chat(g,dayAnchor)
  await h.turn('我今天要修理晒衣架',600)
  assert.match((await h.turn('我这会儿要做什么？',300)).output,/晒衣架/)
  await h.turn('晒衣架已经修好了，今天不用再修了',180)
  assert.doesNotMatch((await h.turn('我今天要做什么？')).output,/我今天要修理晒衣架/)
 })
 for(const text of ['小岚原话：我家猫叫向日葵。','我妹妹说，我家猫叫向日葵。','小陈说：我家猫叫向日葵。']){
  test(name+'转述不归给发言人 '+text,async()=>{
   const h=chat(g)
   await h.turn(text,300)
   assert.doesNotMatch((await h.turn('我家猫叫什么？')).output,/向日葵/)
  })
 }
}
for(const text of ['我姐姐刚走出考场','我还没走出考场','等朋友考完了','弟弟刚考完啦']){
 test('自然承接要区分他人或否定 '+text,async()=>{
  const h=chat()
  h.deliver(await h.turn('我今晚要考古代史',20000),'祝你顺利')
  assert.doesNotMatch((await h.turn(text)).output,/古代史/)
 })
}
test('另一个作者使用同一窗口消息标识时整条失效',async()=>{
 const o=await windowCase()
 o.oldScope.rows.push({...o.old,senderId:'Y'})
 assert.doesNotMatch((await o.ask()).output,/龙井茶/)
})
test('来源窗口禁用时不能继续回顾',async()=>{
 const o=await windowCase()
 o.oldScope.enabled=false
 assert.doesNotMatch((await o.ask()).output,/龙井茶/)
})

for(const group of [true,false]){
 const type=group?'群':'私'
 for(const [title,age,ask,update,expected] of [
  ['次日兑现时间',86400,'我今天要做什么？','',true],
  ['当天问明天',80,'我明天要做什么？','',true],
  ['不能跨过两天',172800,'我今天要做什么？','',false],
  ['不能提前',80,'我今天要做什么？','',false],
  ['不能重复顺延',86400,'我明天要做什么？','',false],
  ['已取消',86400,'我今天要做什么？','我已经把安排取消了',false],
  ['已完成',86400,'我今天要做什么？','我已经完成了',false],
  ['改期',86400,'我今天要做什么？','挪到下个月，先延期了',false],
  ['日间安排不认作晚上',86400,'我今晚要做什么？','',false]
 ]){
  test(type+'按发言日核对计划 '+title,async()=>{
   const h=chat(group,dayAnchor)
   const date=new Date(dayAnchor-10000)
   date.setDate(date.getDate()-Math.floor(age/86400))
   await h.turn('我明天要整理舞台幕布',age,{ts:date.getTime()-(age%86400)*1000})
   if(update)await h.turn(update,40)
   const c=await h.turn(ask,10)
   assert.equal(c.output.includes('舞台幕布'),expected,c.output)
   if(expected)assert.match(c.output,/原话中的相对日期/)
  })
 }
}
for(const change of ['none','withdraw','wrong','other','directed','different']){
 test('群内按关键词搜索已核实的回复 '+change,async()=>{
  const h=chat(true)
  const a=await h.turn('想做一个小板凳，材料选什么好？',300)
  h.deliver(a,'榉木可以试试，记得磨圆边角。')
  const c=await h.turn('你上次是怎么回复我的？',60,change==='other'?{senderId:'B'}:change==='directed'?{atQqs:['B']}:{})
  if(change==='withdraw')h.rows[1].recalled=true
  if(change==='wrong')h.rows[1].recipientId='B'
  const out=(await tools.get('memory_search').execute(c,{query:change==='different'?'花梨木':'榉木'})).content
  assert.equal(out.includes('榉木'),change==='none',out)
 })
}
