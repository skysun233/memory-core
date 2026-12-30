// Fictional exchanges only. The test reads no data from an installation.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {test,after} from 'node:test'
import assert from 'node:assert/strict'
const root=fs.mkdtempSync(path.join(process.env.QA_SCRATCH||os.tmpdir(),'dialogue-check-'))
const src=fileURLToPath(new URL('../',import.meta.url))
for(const part of ['index.js','src','package.json','skill.json','data/dict.txt'])fs.cpSync(path.join(src,part),path.join(root,part),{recursive:true})
const settings=JSON.parse(fs.readFileSync(path.join(root,'skill.json'))).settings
const api=await import(pathToFileURL(path.join(root,'index.js')))
const setup=()=>api.setup({log(){},config:()=>({...settings,semanticMode:'off',importLegacyMemory:false})})
const clock=Date.now,at=new Date(2026,9,14,13,30).getTime(),min=60000
let now=at
Date.now=()=>now
setup()
after(()=>{try{api.dispose()}finally{Date.now=clock}})
let seq=0
function open(group){
 const key=(group?'group:':'private:')+(7005001+(++seq)),log=[]
 const author=String(7171000+seq)
 const paging={mode:'blocked',older:0}
 async function say(text,age=0,extra={},record=true){
  now=at-age*min
  const row={id:++seq,ts:now,mid:'input-'+seq,senderId:author,senderName:'雨嘉',text,chatKey:key,...extra}
  log.push(row)
  const ctx={chatKey:key,sessionId:'turn-'+seq,messages:[],triggerEntries:[row],assistantNames:['小竹'],assistantOwnerId:'98700002',
   store:{recent:(room,{includeSelf=true,limit=512,offset=0}={})=>{
    const data=log.filter(x=>x.chatKey===room&&(includeSelf||!x.self))
    if(offset&&paging.mode==='throw')throw Error('not supported')
    const end=Math.max(0,data.length-(paging.mode==='blocked'?0:offset))
    const rows=data.slice(Math.max(0,end-Math.min(limit,512)),end)
    if(offset&&limit===512){
     paging.older++
     if(paging.mode==='boundary'&&rows.length)rows.at(-1).ts+=1
     if(paging.mode==='duplicate'&&rows.length>2)rows[1]={...rows[0]}
     if(paging.mode==='wrong-room'&&rows.length)rows[0]={...rows[0],chatKey:'group:another'}
    }
    return rows
   }}}
  api.hooks['before-context'](ctx)
  if(record)await api.hooks['before-llm-messages'](ctx)
  const prompt=ctx.messages.map(v=>v.content).join('\n')
  function reply(text,delay=2000,fields={}){
   const messageId='sent-'+(++seq)
   now=row.ts+delay
   const sent={type:'text',text,at:now,to:key,messageId,recipientId:row.senderId,receipt:{status:'delivered',messageId},...fields}
   const rowOut={id:seq,mid:messageId,ts:now,senderId:'self',self:true,chatKey:key,text,replyLocal:row.id}
   const notify=patch=>api.hooks['after-tool']({chatKey:key,session:{id:ctx.sessionId,sent:[{...sent,...patch}]}})
   notify({})
   log.push(rowOut)
   return {row:rowOut,notify}
  }
  const valid=()=>api.checkMemoryDraft(ctx,'好的。')
  return {row,prompt,ctx,reply,valid}
 }
 function noise(n){
  for(let i=0;i<n;i++){
   const id=++seq
   log.push({id,ts:at-60*min+i*500,mid:'noise-'+id,senderId:group?'member-b':author,senderName:'雨嘉',chatKey:key,text:'临时对照发言'+i})
  }
 }
 return {say,key,log,paging,noise}
}
for(const group of [true,false]){
 const scenario=(name,f)=>test((group?'群聊 ':'私聊 ')+name,async()=>{const h=open(group);await f(h)})
 const own='我在旧城区拍到了三座石桥。',ans='把桥影留在画面左下角。'
 const own2='我晚上想去逛灯会。',ans2='带一只折叠小板凳。'
 const setupPair=async(h,t1=14,t2=4)=>{
  const a=await h.say(own,t1),x=a.reply(ans)
  const b=await h.say(own2,t2),y=b.reply(ans2)
  return {a,b,x,y}
 }
 for(const [q,ok,no] of [
  ['我上条消息的内容是什么？','逛灯会',/石桥|画面|板凳/],
  ['我上一句是怎么说的？','逛灯会',/石桥|画面|板凳/],
  ['我想看看我刚才怎么写的。','逛灯会',/石桥|画面|板凳/],
  ['把你上一次回复我的内容念一遍。','小板凳',/石桥|画面/],
  ['你方才给我的那条答复，具体是怎么说的？','小板凳',/石桥|画面/],
  ['我说的那句带“旧城区”的话，整条是什么？','三座石桥',/画面|灯会|板凳/],
  ['我提“旧城区”那次，你是怎么回我的？','画面左下角',/灯会|板凳/],
  ['我倒数第二条消息说了啥？','石桥',/灯会|板凳/],
  ['你倒数第二条回复的原话是什么？','画面左下角',/灯会|板凳/],
  ['你上上次是怎么回我的？','画面左下角',/灯会|板凳/],
  ['刚才我倒数第二句发了什么？','石桥',/灯会|板凳/]
 ])scenario('发言归属 '+q,async h=>{
   const {a,b}=await setupPair(h)
   const r=await h.say(q)
   assert(r.prompt.includes(ok),q+' '+r.prompt)
   assert.doesNotMatch(r.prompt,no)
   assert.equal(r.valid(),true)
   const row=/板凳|灯会/u.test(ok)?b.row:a.row
   row.recalled=true
   assert.equal(r.valid(),false)
 })
 for(const [phrase,respond] of [
  ['先等会儿。',false],['等一下，我刚才没打完。',false],['先别发了。',false],['你先不要回。',false],
  ['麻烦等一会儿。',false],['停一下',false],['请取消。',false],['我说错了。',false],
  ['“先别发了”是书里的原句。',true],['我去挑个水果。',true],['我也很想知道。',true]
 ])scenario('生成后出现本人发言 '+phrase,async h=>{
  await setupPair(h)
  const q=await h.say('上次我说「旧城区」时你是怎么回复我的？',1)
  assert.ok(q.prompt.includes(ans)&&q.valid())
  h.log.push({...q.row,id:q.row.id+100000,mid:'new-'+q.row.mid,ts:at,text:phrase})
  now=at
  assert.equal(q.valid(),respond)
 })
 if(group)scenario('旁人的停顿不代表本人取消',async h=>{
  await setupPair(h)
  const q=await h.say('上次我说「旧城区」时你是怎么回复我的？',1)
  h.log.push({...q.row,id:q.row.id+100000,mid:'other-'+q.row.mid,senderId:'8675000',ts:at,text:'先等会儿。'})
  now=at
  assert.ok(q.prompt.includes(ans)&&q.valid())
 })
 const book='黄铜书签',oldest='我把黄铜书签夹在地理图册。',later='我把黄铜书签送给班长了。'
 const oldAnswer='留心夹子别刮伤内页。',lateAnswer='放一张便签写句祝福。'
 async function repeat(h){
  const a=await h.say(oldest,52),x=a.reply(oldAnswer)
  const b=await h.say(later,15),y=b.reply(lateAnswer)
  return {a,b,x,y}
 }
 for(const [position,first] of [['第一次',true],['第一回',true],['最后一次',false],['最近一次',false]])for(const bot of [true,false]){
  const query='我'+position+'说「'+book+'」'+(bot?'时你是怎么回复我的？':'的完整原话是什么？')
  scenario('明确限定同一短语的次序 '+query,async h=>{
   const {a,b,x,y}=await repeat(h)
   const q=await h.say(query)
   assert.ok(q.prompt.includes(first?oldest:later))
   assert.equal(q.prompt.includes(first?later:oldest),false)
   assert.equal(q.prompt.includes(first?oldAnswer:lateAnswer),bot)
   assert.equal(q.prompt.includes(first?lateAnswer:oldAnswer),false)
   assert.ok(q.valid())
   const relevant=bot?(first?x:y):(first?a:b)
   relevant.row.recalled=true
   assert.equal(q.valid(),false)
  })
  scenario('撤回事先选中的次序后不能拿其余记录替代 '+query,async h=>{
   const {a,b,x,y}=await repeat(h)
   const selected=bot?(first?x:y):(first?a:b)
   selected.row.recalled=true
   const q=await h.say(query)
   assert.doesNotMatch(q.prompt,/图册|班长|刮伤|祝福/)
  })
 }
 for(const q of ['我之前说「黄铜书签」时你是怎么回复我的？','我第一次和最后一次说「黄铜书签」时你是怎么回复我的？','我第一次说「幽兰山谷」时你是怎么回复我的？']){
  scenario('多义、冲突或不存在的关键词 '+q,async h=>{
   await repeat(h)
   const x=await h.say(q)
   assert.doesNotMatch(x.prompt,/图册|班长|刮伤|祝福/)
  })
 }
 scenario('明示最近一次却没有回复，不选更早的回答',async h=>{
  const a=await h.say(oldest,52);a.reply(oldAnswer)
  await h.say(later,15)
  const q=await h.say('我最后一次说「黄铜书签」时你是怎么回复我的？')
  assert.doesNotMatch(q.prompt,/图册|班长|刮伤|祝福/)
 })
 scenario('补充线索必须和初始线索命中同一条',async h=>{
  await repeat(h)
  await h.say('我今天把木盒放到了写字台。',3)
  await h.say('我之前说「黄铜书签」时你是怎么回复我的？',1)
  const q=await h.say('关键词是「木盒」。')
  assert.doesNotMatch(q.prompt,/图册|班长|刮伤|祝福|写字台/)
 })
 scenario('两次送达的原文遵守时间顺序',async h=>{
  const {a}=await setupPair(h)
  const r=await h.say('你刚才的两条回复，分别说了什么？')
  assert(r.prompt.includes(ans)&&r.prompt.indexOf(ans2)>r.prompt.indexOf(ans))
  assert(r.valid())
  a.row.recalled=true
  assert(!r.valid())
 })
 for(const patch of [{to:'group:other'},{recipientId:'B'},{receipt:{status:'delivered',to:'group:other'}},{replyMessageId:'other'}]){
  scenario('同次送达更正使旧凭据失效 '+Object.keys(patch),async h=>{
   const {y}=await setupPair(h)
   const r=await h.say('你刚才对我说了什么？',1)
   assert.match(r.prompt,/板凳/)
   assert(r.valid())
   y.notify(patch)
   assert(!r.valid())
   const next=await h.say('你刚才对我说了什么？')
   assert.doesNotMatch(next.prompt,/板凳|画面/)
  })
 }
 scenario('同一会话索引的无关异群消息不掩盖既有凭据',async h=>{
  const {y}=await setupPair(h)
  y.notify({to:'group:unrelated',messageId:'z',receipt:{status:'delivered',messageId:'z'}})
  const r=await h.say('你刚才对我说了什么？')
  assert.match(r.prompt,/板凳/)
 })
 for(const cold of [false,true])scenario('服务回执缺口不回退上一轮 '+(cold?'重开':'当前'),async h=>{
  const a=await h.say(own,20)
  a.reply(ans)
  const b=await h.say(own2,6)
  b.reply('网络异常，请稍后再试。')
  if(cold){
   await api.dispose()
   h.log.length=0
   setup()
  }
  const r=await h.say('你刚才对我说了什么？')
  assert.doesNotMatch(r.prompt,/网络异常|画面左下角|三座石桥/)
  assert.match(r.prompt,/补充|不能|不确定/)
  const first=await h.say('我说「旧城区」那次你是怎么回我的？',-1)
  assert.match(first.prompt,/画面左下角/)
 })
 scenario('其他成员的服务回执不影响本人',async h=>{
  const a=await h.say(own,19)
  a.reply(ans)
  const b=await h.say(own2,5,{senderId:'P'})
  b.reply('连接失败，请稍后再试。')
  const r=await h.say('你刚才对我说了什么？')
  assert.match(r.prompt,/画面左下角/)
  assert.doesNotMatch(r.prompt,/逛灯会/)
 })
 scenario('不跨天借用承诺',async h=>{
  const a=await h.say('我的桌上适合放什么？',60)
  a.reply('我答应给你一枝栀子花。')
  const r=await h.say('你昨天答应送我什么？',1)
  assert.doesNotMatch(r.prompt,/栀子花/)
  assert.match((await h.say('你今天答应送我什么？')).prompt,/栀子花/)
 })
 scenario('午夜前请求、午夜后送达，日期限定请求',async h=>{
  const a=await h.say('我看到了远山间的流萤。',811)
  a.reply('像一船摇晃的小灯。',120000)
  const r=await h.say('我昨天说“远山间”时你是怎么回复我的？')
  assert.match(r.prompt,/一船摇晃/)
  assert(r.valid())
 })
 scenario('同一日期和上下午的区间不串用',async h=>{
  await h.say('我在果园摘到了一只红苹果。',1680)
  await h.say('我在果园看到了两只刺猬。',1270)
  await h.say('我在果园门口买了一捧铃兰。',90)
  const r=await h.say('我昨天上午说「果园」的完整原话是什么？')
  assert.match(r.prompt,/红苹果/)
  assert.doesNotMatch(r.prompt,/刺猬|铃兰/)
 })
 scenario('补一句直接片段后锁定中间来源',async h=>{
  await h.say('我在水壶里装了红枣茶。',1400)
  const right=await h.say('我想把落日剪成一张书签。',1280)
  await h.say('今天回家要去换一双鞋。',20)
  const r=await h.say('咱们前面聊过的那件事，我当时怎么说的来着？',1)
  assert.doesNotMatch(r.prompt,/红枣茶|书签|一双鞋/)
  const q=await h.say('我说的是「落日剪成」那句。')
  assert.match(q.prompt,/一张书签/)
  assert.doesNotMatch(q.prompt,/红枣茶|一双鞋/)
  assert(q.valid())
  right.row.recalled=true
  assert(!q.valid())
 })
 for(const kind of ['withdraw','switch','timeout','other','no-cue','conflict'])scenario('澄清来源必须有效 '+kind,async h=>{
  await h.say('我在水壶里装了红枣茶。',85)
  await h.say('我想把落日剪成一张书签。',78)
  const r=await h.say('咱们前面聊过的那件事，我当时怎么说的来着？',kind==='timeout'?8:2)
  if(kind==='withdraw')r.row.recalled=true
  if(kind==='conflict')r.row.authorConflict=true
  if(kind==='switch')await h.say('换个话题。',1)
  const q=await h.say(kind==='no-cue'?'关键词是「晴空万里」。':'我说的是「落日剪成」那句。',0,kind==='other'?{senderId:'another'}:{})
  assert.doesNotMatch(q.prompt,/红枣茶|一张书签/)
 })
 for(const kind of ['owner','bot']){
  const ask=kind==='owner'?'我之前说「旧城区」的完整原话是什么？':'上次我说「旧城区」时你是怎么回复我的？'
  for(const mode of ['blocked','throw','boundary','duplicate','wrong-room','enabled'])scenario('更早消息复核 '+kind+' '+mode,async h=>{
   const a=await h.say(own,150),x=a.reply(ans)
   h.noise(550)
   h.paging.mode=mode
   const r=await h.say(ask)
   assert(h.paging.older>0||mode==='throw')
   if(mode!=='enabled'){
    assert.doesNotMatch(r.prompt,/三座石桥|画面左下角/)
    return
   }
   assert.match(r.prompt,kind==='owner'?/三座石桥/:/画面左下角/)
   assert(r.valid())
   const target=kind==='owner'?a.row:x.row
   target.recalled=true
   assert(!r.valid())
   target.recalled=false
   const next=await h.say(ask,-1)
   assert.doesNotMatch(next.prompt,/三座石桥|画面左下角/)
  })
  scenario('旧页可见性丢失即停止 '+kind,async h=>{
   const a=await h.say(own,150)
   a.reply(ans)
   h.noise(1100)
   h.paging.mode='enabled'
   const r=await h.say(ask)
   assert.match(r.prompt,kind==='owner'?/三座石桥/:/画面左下角/)
   assert(r.valid())
   h.paging.mode='blocked'
   assert(!r.valid())
  })
 }
 for(const phrase of ['改写一下“旧城区”，让这几个字更好听。','帮我写一段去灯会的回复。','“石桥”这个词能造句吗？','他问我去不去灯会，怎么回比较礼貌？','如果我说我在旧城区，你会怎么回我？','你帮我把“旧城区”翻译一下。']){
  scenario('改写或拟答不需要旧话 '+phrase,async h=>{
   await setupPair(h)
   const r=await h.say(phrase)
   assert.doesNotMatch(r.prompt,/三座石桥|画面左下角|折叠小板凳|晚上想去逛灯会/)
  })
 }
}

