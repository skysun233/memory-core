// Public, fictional host contract. No account files or installed program are required.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {test,after} from 'node:test'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const tmp=fs.mkdtempSync(path.join(process.env.QA_SCRATCH||os.tmpdir(),'host-'))
const source=fileURLToPath(new URL('../',import.meta.url))
for(const item of ['index.js','src','package.json','skill.json','data/dict.txt'])fs.cpSync(path.join(source,item),path.join(tmp,item),{recursive:true})
const api=await import(pathToFileURL(path.join(tmp,'index.js')))
const tools=new Map()
const setup=()=>api.setup({config:()=>({semanticMode:'off',importLegacyMemory:false}),log(){},registerTool:t=>tools.set(t.id,t)})
const real=Date.now,start=new Date(2026,2,25,9,10,0).getTime()
let now=start,num=13900
Date.now=()=>now
setup()
after(()=>{try{api.dispose()}finally{Date.now=real}})
const said='我把白棉缎裁成了八块小方巾。',answer='给四个角各绣一小朵梅花。'
const own='我之前说「白棉缎」的完整原话是什么？'
const ask='上次我说「白棉缎」时你是怎么回复我的？'
const draft='那会儿提过这件事。'
function fixture(kind,raw=false){
 now=start
 const chatKey=kind+':'+(++num),user='7590301',account='8050050',persona='fabric'
 const rows=[],scope={enabled:true,authorized:true,paused:false,account,persona,key:chatKey,epoch:101,visible:r=>!r.recalled}
 const store={currentOwner:()=>persona,recent:(key,{limit,offset=0})=>key===chatKey?rows.slice(0,rows.length-offset).slice(-limit):[],
  findByMid:(key,mid)=>key===chatKey?rows.find(r=>r.mid===mid):null,
  findByLocalId:(key,id)=>key===chatKey?rows.find(r=>r.id===id):null}
 const cfg={memory:{globalEnabled:true,recall3Enabled:true}}
 const global={isForgotten:()=>false}
 const orchestrator={store,onebot:{selfId:account},memory:{global}}
 const hooks=raw?api.hooks:api.createQQAAdapter(()=>scope)
 function row(text,self=false){
  const r={id:++num,mid:++num,ts:now+=1000,senderId:self?'self':user,senderName:self?'我':'鸢鸢',text,self,memoryOwner:persona,media:[],reply:null}
  rows.push(r);return r
 }
 async function say(text,modify=()=>{}){
  const a=row(text),triggerEntries=[a],session={id:'test-'+(++num),chatKey,trigger:triggerEntries,sent:[]}
  const c={kind,chatKey,session,triggerEntries,cfg,proactive:false,reminder:null,orchestrator}
  modify(c,a)
  await hooks['before-context'](c)
  Object.assign(session,{memoryOwner:persona,replyLocal:a.id})
  const ctx={...c,messages:[{role:'system',content:'测试'},{role:'user',content:text}]}
  const prefix=JSON.stringify(ctx.messages)
  await hooks['before-llm-messages'](ctx)
  assert.equal(JSON.stringify(ctx.messages.slice(0,2)),prefix)
  const prompt=ctx.messages.slice(2).map(m=>m.content).join('\n')
  function tool(t=draft){return {...c,ctx:{store,chatKey,kind,session,userId:user,selfId:account},name:'send_message',toolName:'send_message',argsRaw:JSON.stringify({messages:t})}}
  async function deliver(patch=()=>{},options={}){
   const toolcall=tool(answer)
   if(options.before!==false)await hooks['before-tool']?.(toolcall)
   const entry=Object.assign(row(answer,true),{replyLocal:a.id,replyTargetId:user})
   const when=new Date(entry.ts)
   const sent={type:'text',text:answer,at:[when.getHours(),when.getMinutes(),when.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':')}
   const result={content:''},receipt={sent:1,messageIds:[entry.mid],partialFailure:false,note:'成功'}
   session.sent.push(sent)
   patch({entry,receipt,result,sent,call:toolcall,a})
   if(!result.content)result.content=JSON.stringify(receipt)
   await hooks['after-tool']({...toolcall,result})
   return entry
  }
  return {a,ctx,prompt,deliver,tool,check:()=>hooks.checkMemoryDraft?.(ctx,draft)}
 }
 return {say,row,hooks,rows,scope,store,cfg,global,orchestrator}
}
for(const kind of ['private','group']){
 function run(name,exercise,raw=false){test(kind+' / '+name,async()=>exercise(fixture(kind,raw)))}
 run('标准嵌套字段没有许可时不读写平面库',async h=>{
  await (await h.say(said)).deliver()
  const t=await h.say(own)
  assert.equal(t.prompt,'')
  const hit=await tools.get('memory_search').execute(t.ctx,{query:'白棉缎'})
  assert.ok(!hit.content.includes(said))
 },true)
 for(const [label,mutate] of Object.entries({
  '相同字段':()=>{},'跨帐号':h=>h.orchestrator.onebot.selfId='9218202',
  '换角色':h=>h.store.currentOwner=()=>'other','遗忘':h=>h.global.isForgotten=t=>t===said
 }))run('嵌套字段不转成平面授权 / '+label,async h=>{
  const mixed=c=>Object.assign(c,{sessionId:c.session.id,store:h.store})
  await h.say(said,mixed)
  mutate(h)
  const q=await h.say(own,mixed)
  assert.equal(q.prompt,'')
  assert.equal(api.checkMemoryDraft(q.ctx,draft),false)
  const r=await tools.get('memory_search').execute(q.ctx,{query:'白棉缎'})
  assert.ok(!r.content.includes(said))
 },true)
 run('授权同一角色原话、回复、重复线索',async h=>{
  const t=await h.say(said)
  await t.deliver()
  const mine=await h.say(own)
  assert.ok(mine.prompt.includes(said)&&!mine.prompt.includes(answer)&&mine.check())
  const follow=await h.say(ask)
  assert.ok(follow.prompt.includes(said)&&follow.prompt.includes(answer)&&follow.check())
  assert.equal(mine.check(),false)
  assert.equal(await h.hooks['before-tool'](follow.tool()),undefined)
 })
 run('相同原话出现在不同发言时不根据顺序猜',async h=>{
  await (await h.say(said)).deliver()
  await h.say('我把剩下的白棉缎寄去做靠枕了。')
  assert.equal((await h.say(ask)).prompt,'')
 })
 for(const [what,patch] of Object.entries({
  '其他房间':p=>p.call.ctx.chatKey='group:8855135','收件人冲突':p=>p.entry.replyTargetId='8872200',
  '无父消息':p=>delete p.entry.replyLocal,'父消息冲突':p=>p.entry.replyLocal++,
  '回执号冲突':p=>p.receipt.messageIds[0]++,'部分成功':p=>p.receipt.partialFailure=true,
  '缺少状态':p=>delete p.receipt.partialFailure,'数量冲突':p=>p.receipt.sent++,'重复号':p=>p.receipt.messageIds.push(p.entry.mid),
  '发送失败':p=>p.result.isError=true,'错误结果':p=>p.result.content='格式不完整','存档已改':p=>p.entry.text+='改',
  '时钟冲突':p=>p.sent.at='00:00:00','发件角色冲突':p=>p.entry.memoryOwner='someone',
  '发送中':p=>p.sent.pending=true,'回执不同':p=>p.sent.messageId=2000,'收件会话冲突':p=>p.sent.to='private:11000',
  '工具错位':p=>p.call.toolName='upload','输入不一致':p=>p.call.argsRaw='{}',
  '绕过活动会话':p=>p.call.ctx.session={...p.call.ctx.session},'原消息在发送中撤回':p=>p.a.recalled=true,
  '存档手动测试':p=>p.entry.manualTest=true,'仅显示':p=>p.entry.displayOnly=true,
  '接收者不符':p=>p.sent.recipientId='9999112','多余的状态':p=>p.sent.status='failed',
  '备用回执冲突':p=>p.sent.receipt={status:'failed'},'消息号伪装':p=>p.receipt.messageIds=[{}]
 })){
  run('不接受回执 / '+what,async h=>{
   await (await h.say(said)).deliver(patch)
   assert.ok(!(await h.say(ask)).prompt.includes(answer))
  })
 }
 run('未完成发送前检查的记录不能确认为已送达',async h=>{
  await (await h.say(said)).deliver(undefined,{before:false})
  assert.equal((await h.say(ask)).prompt,'')
 })
 for(const [what,change] of Object.entries({
  '删除会话角色':(h,q)=>delete q.ctx.session.memoryOwner,
  '变更回复目标':(h,q)=>q.ctx.session.replyLocal=h.rows[0].id,
  '删除回复目标':(h,q)=>delete q.ctx.session.replyLocal,
  '删除触发人':(h,q)=>delete q.ctx.session.trigger,
  '替换消息列表':(h,q)=>q.ctx.messages=[...q.ctx.messages],
  '移除提示':(h,q)=>q.ctx.messages.pop(),
  '撤权后再次准备':(h,q)=>{h.scope.authorized=false;h.hooks['before-context'](q.ctx)},
  '同一会话二次进入':(h,q)=>h.hooks['before-context'](q.ctx),
  '触发记录与本地编号矛盾':(h,q)=>{const old=h.store.findByLocalId
   h.store.findByLocalId=(k,id)=>id===h.rows[0].id?{...h.rows[0],text:'假的历史'}:old(k,id)},
  '送达记录与消息号矛盾':(h,q)=>{const old=h.store.findByMid
   h.store.findByMid=(k,id)=>id===h.rows[1].mid?{...h.rows[1],text:'假的回复'}:old(k,id)},
  '撤回原话':h=>h.rows[0].recalled=true,'撤回回复':h=>h.rows[1].recalled=true,'撤回提问':h=>h.rows[2].recalled=true,
  '操作者变动':h=>h.scope.account='10000','角色变动':h=>h.scope.persona='other',
  '权限修订':h=>h.scope.epoch++,'宿主禁用':h=>h.cfg.memory.globalEnabled=false,
  '记忆暂停':h=>h.scope.paused=true,'宿主遗忘':h=>h.global.isForgotten=t=>t===said,
  '取消授权':h=>h.scope.authorized=false,'来源不可见':h=>h.scope.visible=e=>e.text!==answer,
  '异步许可':h=>h.scope.visible=async()=>true,'权限失败':h=>h.scope.visible=()=>{throw Error('stop')},
  '角色记录篡改':h=>h.rows[1].memoryOwner='other','同号':h=>h.rows.unshift({...h.rows[0]}),
  '原文变化':h=>h.rows[0].text+='改','回复变化':h=>h.rows[1].text+='改',
  '回执对象变化':h=>h.rows[1].replyTargetId='9000033','不在原会话':h=>h.rows[1].chatKey='group:8801234',
  '会话标签变化':(h,q)=>q.ctx.session.chatKey='private:80044','更换模板':(h,q)=>q.ctx.messages.at(-1).content+='改',
  '历史回调异常':h=>h.store.recent=()=>{throw Error('stop')},
  '具有他人指向':h=>h.rows[0].atQqs=['9999102'],'新消息到达':h=>h.row('不用了。'),
  '超过复查时间':()=>now+=120001,'时钟回退':()=>now-=9000
 })){
  run('送前阻止 / '+what,async h=>{
   await (await h.say(said)).deliver()
   const q=await h.say(ask)
   assert.ok(q.prompt.includes(answer)&&q.check())
   change(h,q)
   assert.equal(q.check(),false)
   assert.equal((await h.hooks['before-tool'](q.tool()))?.block,true)
  })
 }
 for(const [what,change] of Object.entries({
  '私聊分窗':c=>c.threadId=10,'主动':c=>c.proactive=true,'提醒':c=>c.reminder={},
  '发送人冲突':(c,a)=>a.authorConflict=true,'消息被转发':(c,a)=>a.forwardResId=1000,
  '回复来源':(c,a)=>a.replyMessageId=2000,'显式提及其他成员':(c,a)=>a.atQqs=['7066112'],
  '多人触发':(c,a)=>c.triggerEntries.push({...a,senderId:'7050012'}),'冲突的会话编号':c=>c.sessionId='inactive'
 })){
  run('禁止询问 / '+what,async h=>{
   await (await h.say(said)).deliver()
   assert.equal((await h.say(own,change)).prompt,'')
  })
 }
 for(const [label,mutate] of Object.entries({
  '变更外层消息':c=>c.messages=[],'变更工具消息':c=>c.ctx.messages=[],
  '复制会话':c=>c.session=c.ctx.session={...c.session},'移除外层会话':c=>delete c.session,
  '移除内层会话':c=>delete c.ctx.session,'同时重定向':c=>{c.ctx.userId='9067667';c.session.replyLocal--}
 }))run('发送前重验 / '+label,async h=>{
  await h.say(said)
  const q=await h.say(own)
  assert.ok(q.check())
  const call=q.tool()
  mutate(call)
  assert.equal((await h.hooks['before-tool'](call))?.block,true)
 })
 for(const [label,mutate] of Object.entries({
  '重复同一结果':()=>{},'更正为部分成功':c=>c.receipt.partialFailure=true,
  '消息数减少':c=>c.receipt.sent=0,'改报失败':c=>c.result.isError=true,
  '结果格式变化':c=>c.result.content='{','不相同的消息号':c=>c.receipt.messageIds[0]++,
  '改报另一成员':c=>c.call.ctx.userId='9991120'
 }))run('更正回执 / '+label,async h=>{
  let observed
  await (await h.say(said)).deliver(data=>{observed=data})
  mutate(observed)
  const {result,receipt,call}=observed
  if(result.content!=='{')result.content=JSON.stringify(receipt)
  await h.hooks['after-tool']({...call,result})
  const q=await h.say(ask)
  assert.equal(q.prompt.includes(answer),label==='重复同一结果')
  assert.equal(q.check(),label==='重复同一结果')
 })
 run('回执在草稿完成后被改为失败',async h=>{
  let observed
  await (await h.say(said)).deliver(data=>{observed=data})
  const q=await h.say(ask)
  assert.ok(q.check())
  await h.hooks['after-tool']({...observed.call,result:{isError:true}})
  assert.equal(q.check(),false)
  assert.equal((await h.hooks['before-tool'](q.tool()))?.block,true)
 })
 run('错误请求不改变宿主前缀和送达记录',async h=>{
  const t=await h.say(said);await t.deliver()
  const before=JSON.stringify(t.ctx.session.sent)
  const q=await h.say('把“我之前说「白棉缎」的完整原话是什么？”译成英文。')
  assert.equal(q.prompt,'')
  assert.equal(JSON.stringify(t.ctx.session.sent),before)
 })
 run('卸载后既有实体和草稿均失效',async h=>{
  await (await h.say(said)).deliver()
  const q=await h.say(ask)
  assert.ok(q.check())
  setup()
  assert.equal(q.check(),false)
  assert.equal((await h.say(own)).prompt,'')
 })
}
test('适配器没有写入主库',()=>assert.ok(!fs.existsSync(path.join(tmp,'data','memory-core.json'))))

