// Standalone community tests. Copy code and the public dictionary only.
// Existing installations and real session files are never opened here.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
const root=['../','../memory-core/','../public/memory-core/'].map(n=>fileURLToPath(new URL(n,import.meta.url)))
 .find(dir=>fs.existsSync(path.join(dir,'skill.json')))
assert(root,'run from the repository or the extracted source package')
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'))
const cfg=read(path.join(root,'skill.json'))
test('release metadata, profile viewer and documentation agree',()=>{
 assert.equal(cfg.id,'memory-core')
 assert.equal(cfg.version,'3.1.5')
 assert.equal(cfg.name,'记忆核心（3.1.5）')
 assert.equal(read(path.join(root,'package.json')).version,'3.1.5')
 for(const file of ['README.md','CHANGELOG.md','profile.html']){
  const body=fs.readFileSync(path.join(root,file),'utf8')
  assert.match(body,/记忆核心 3\.1\.5\b/u)
  assert.doesNotMatch(body,/社区版 3\.[5678]|3\.8\.3-community/u)
 }
})
const base=fs.realpathSync(process.env.QA_SCRATCH||os.tmpdir())
const folder=fs.mkdtempSync(path.join(base,'community-memory-'))
const plugin=path.join(folder,'sandbox','plugins','memory-core')
for(const name of ['index.js','package.json','data/dict.txt',...['src','engine','src/bridge'].flatMap(k=>fs.readdirSync(path.join(root,k)).filter(f=>/\.m?js$/u.test(f)).map(f=>k+'/'+f))]){
 const to=path.join(plugin,name)
 fs.mkdirSync(path.dirname(to),{recursive:true})
 fs.copyFileSync(path.join(root,name),to,fs.constants.COPYFILE_EXCL)
}
const load=n=>import(pathToFileURL(path.join(plugin,n)).href)
const p=await load('index.js')
const {characterFence}=await load('src/semantic-bridge.js')
const {recallControl,recallLimits}=await load('src/boundaries.js')
const {guardReview,verifiedReview}=await load('src/bridge/reply-review.mjs')
const {replyChallenge,finishSmallReply,dialogueAdvice}=await load('src/bridge/dialogue-flow.mjs')
const tools=new Map()
const start=()=>p.setup({config:()=>({...cfg.settings,semanticMode:'off'}),registerTool:t=>tools.set(t.id,t),log(){}})
const reload=async()=>{await p.dispose();start()}
const now=Date.now(),day=86400000
let seq=0,failed=false
const check=(title,body)=>test(title,async()=>{try{await body()}catch(e){failed=true;throw e}})
const events=k=>read(path.join(plugin,'data/memory-core.json')).chats['group:'+k].events
async function turn(k,text,age,patch={},recent=[]){
 const entry={senderId:'A',senderName:'测试成员',text,mid:'input-'+ ++seq,ts:now-age*1000,...patch}
 const c={sessionId:'s-'+seq,chatKey:'group:'+k,messages:[],triggerEntries:[entry],store:{recent:()=>recent}}
 await p.hooks['before-context'](c)
 await p.hooks['before-llm-messages'](c)
 return {...c,output:c.messages.map(r=>r.content).join('\n')}
}
async function send(c,text,age,patch={}){
 const mid='answer-'+ ++seq
 const sent={type:'text',messageId:mid,to:c.chatKey,text,at:now-age*1000,replyMessageId:c.triggerEntries[0].mid,receipt:{status:'delivered',messageId:mid},...patch}
 if(patch.receipt?.recipientId)sent.receipt.messageId=mid
 await p.hooks['after-tool']({chatKey:c.chatKey,session:{id:c.sessionId,sent:[sent]}})
 return sent
}
const feedback='你刚才那句有点奇怪'
const q='我在练习纸雕。',a='先在草稿上试一把剪刀。',b='分我一份吧',d='分你一点彩纸。'
async function pair(k,patch={}){
 const c=await turn(k,q,90)
 const sent=await send(c,a,80,patch)
 return {c,sent}
}
start()
test.after(async()=>{
 await p.dispose()
 if(!failed&&path.dirname(folder)===base&&fs.realpathSync(folder)===folder&&!fs.existsSync(path.join(folder,'.keep')))fs.rmSync(folder,{recursive:true})
})
check('插件清单、工具和钩子匹配，默认不启用远程精排或导入旧资料',()=>{
 assert.equal(cfg.id,'memory-core')
 assert.deepEqual([...tools.keys()].sort(),cfg.tools.map(t=>t.id).sort())
 assert.deepEqual(Object.keys(p.hooks).sort(),cfg.hooks.slice().sort())
 assert.equal(cfg.settings.llmRerankEnabled,false)
 assert.equal(cfg.settings.importLegacyMemory,false)
 assert.equal(cfg.settings.semanticMode,'local')
 assert.equal(cfg.settings.memoryDiagnostics,false)
})
check('同名发言人交错后按原成员和回复关联定位两轮',async()=>{
 await pair('pairs')
 const c2=await turn('pairs',b,73)
 await send(c2,d,70)
 const other=await turn('pairs','我在练习手风琴',66,{senderId:'B'})
 await send(other,'注意风箱的方向。',65)
 await reload()
 const h=(await turn('pairs',feedback,35)).output
 for(const text of [q,a,b,d])assert(h.includes(text),text)
 assert(!h.includes('风箱')&&!h.includes('手风琴')&&!h.includes('answer-')&&!h.includes('input-'))
 assert(!(await turn('another',feedback,15)).output.includes(a))
})
for(const [s,patch] of Object.entries({
 缺回执:{receipt:undefined},收件冲突:{recipientId:'other'},待发:{pending:true},发送失败:{failed:true},
 回执对象冲突:{receipt:{messageId:'wrong',status:'delivered',recipientId:'B'}},收件未知:{to:undefined},错误回复:{replyMessageId:'other'},撤回:{revoked:true},目标错误:{to:'group:else'},回执不匹配:{receipt:{messageId:'other',status:'delivered'}}
})){
 check(s+'时不把草稿当成已核实的回复',async()=>{
   await pair(s,patch)
   assert(!(await turn(s,feedback,40)).output.includes(a))
 })
}
check('同一条消息出现两种作者标记时放弃回看',async()=>{
 const {c}=await pair('mixed')
 const one=c.triggerEntries[0]
 assert(!(await turn('mixed',feedback,6,{},[{...one,senderId:'B'}])).output.includes(a))
})
check('同一条助手消息的引用目标发生变化时放弃回看',async()=>{
 const {sent}=await pair('rerouted')
 const recent=[{self:true,text:sent.text,mid:sent.messageId,replyMessageId:'other',ts:sent.at}]
 assert(!(await turn('rerouted',feedback,13,{},recent)).output.includes(a))
})
check('已送达后撤回会一并停止回看',async()=>{
 const {c,sent}=await pair('unsent')
 await p.hooks['after-tool']({chatKey:c.chatKey,session:{id:c.sessionId,sent:[{...sent,revoked:true}]}})
 await reload()
 assert(!(await turn('unsent',feedback,13)).output.includes(a))
})
check('回看不跨群、不跨成员，也不收录服务提示',async()=>{
 const {sent}=await pair('multiple')
 assert(!(await turn('multiple',feedback,48,{senderId:'B',replyMessageId:sent.messageId})).output.includes(a))
 await send(await turn('notice',q,44),'服务不可用，请稍后再试',36)
 assert(!(await turn('notice',feedback,28)).output.includes('稍后再试'))
})
check('明确的回复引用仅查对应的一轮',async()=>{
 const {sent}=await pair('quote')
 await send(await turn('quote','花盆需要多深？',65),'种薄荷用浅盆。',57)
 const out=(await turn('quote',feedback,42,{replyMessageId:sent.messageId})).output
 assert(out.includes(a)&&!out.includes('浅盆'))
})
for(const patch of [{revoked:true},{editedAt:now},{recalled:true},{deleted:true},{withdrawn:true}]){
 const key=Object.keys(patch)[0]
 check('收到 '+key+' 后重新加载也不引用',async()=>{
  const {c}=await pair(key)
  await turn(key,'换个话题',54,{},[{...c.triggerEntries[0],text:'',...patch}])
  await reload()
  assert(!(await turn(key,feedback,33)).output.includes(a))
 })
}
check('暂停指定话题后不主动回看，明确恢复后才继续',async()=>{
 await pair('pause')
 await turn('pause','先别再提纸雕了',61)
 await reload()
 assert(!(await turn('pause',feedback,50)).output.includes(a))
 await turn('pause','可以再提纸雕了',39)
 await reload()
 assert(recallLimits(events('pause'),'A',now-45000).blocks(q))
 assert(!recallLimits(events('pause'),'A',now-30000).blocks(q))
 assert(!(await turn('pause',feedback,28)).output.includes(a))
 await send(await turn('pause','我想练纸雕，怎么选纸？',22),'可以挑一张薄卡纸。',20)
 assert((await turn('pause',feedback,16)).output.includes('薄卡纸'))
})
check('转述不触发暂停控制，助手称呼可用',()=>{
 assert(!recallControl('有人说先别再提纸雕了'))
 assert.equal(recallControl('助手，请别再提纸雕了').topic,'纸雕')
})
check('明确停止引用需要同一发言人、同一会话和对应预览，保留原始记录',async()=>{
 const k='preview'
 await turn(k,'我喜欢贝壳挂件',124)
 await turn(k,'我也喜欢贝壳挂件',107,{senderId:'B'})
 const invoke=(ctx,props)=>tools.get('memory_forget').execute(ctx,{keyword:'贝壳挂件',...props})
 const x=await turn(k,'请预览',90)
 const v=await invoke(x,{})
 assert.equal(v.events,1)
 const args={preview:v.preview,confirm:true}
 const deny=await turn(k,'确认停止引用',70,{senderId:'B'})
 assert(!(await invoke(deny,args)).result)
 const yes=await turn(k,'确认停止引用',59)
 assert(!(await invoke(yes,{...args,preview:randomUUID()})).result)
 assert.equal((await invoke(yes,args)).result.events,1)
 await reload()
 const set=events(k).filter(r=>r.text.includes('贝壳挂件'))
 assert.equal(set.length,2)
 assert(set.find(r=>r.speakerId==='A').removed&&!set.find(r=>r.speakerId==='B').removed)
})
check('顺延到第二天按聊天日界处理，任务不会推断成已完成',async()=>{
 const t=new Date();t.setDate(t.getDate()-1);t.setHours(10,0,0,0)
 await turn('day','我今天的主要任务是整理画册',0,{ts:t.getTime()})
 await turn('day','这件事今天先不做了，明天再做',0,{ts:t.getTime()+60000})
 const out=(await turn('day','我今天的主要任务是什么？',0)).output
 assert.match(out,/整理画册/u)
 assert.match(out,/未证实完成/u)
})
check('原文过滤区分大小写、数字前后缀与不同表情',()=>{
 for(const [text,other] of [['QZ-3','qz-3'],['QZ-3','QZ-30'],['🟩','🟨'],['花圃龘','花圃']]){
  const f=characterFence('谁说过「'+text+'」',new Set('花圃'))
  assert(f({text:'是'+text})&&!f({text:'是'+other}))
 }
})
check('只给固定的提示，普通求助和表扬不会触发质疑模式',()=>{
 for(const text of ['你怎么帮我优化作业','你说话很有逻辑','换个话题，今天去哪儿'])assert(!replyChallenge(text))
 assert(replyChallenge(feedback))
 assert(!dialogueAdvice(feedback+' SAMPLE_UNKNOWN').includes('SAMPLE_UNKNOWN'))
})
check('发送前可复查，原文变化、错号和撤回会让旧草稿失效',()=>{
 const rows=[{role:'user',id:'i',by:'A',at:now-2000,content:q},{role:'assistant',id:'o',at:now-1000,by:'A',content:a,conversationTo:'i'}]
 const live=rows.map((r,i)=>({id:r.id,at:r.at,who:i?'bot:unit':'user:A',text:r.content,...(i?{replyTo:'i'}:{})}))
 const ids=['i','o']
 const ok=guardReview(rows,ids,x=>verifiedReview(x,ids,{agent:'unit',network:'plain',idOf:x=>x,records:{live,platform:[]}}))
 assert(ok(rows))
 assert(!ok([{...rows[0],by:'B'},rows[1]]))
 assert(!ok([rows[0],{...rows[1],revoked:true}]))
 assert(!ok([{...rows[0],content:'新消息'},rows[1]]))
 live[1].who='bot:other';assert(!ok(rows))
})
check('收尾是宿主可选功能，明确要共同演出时保留整句',()=>{
 const ask='分我一点吧'
 const answer={text:'分你一点。我替你承担过扣分了。'}
 const h=[{role:'user',content:'下一轮拼图要用卡片'},{role:'assistant',content:'我拼错图案，比赛受罚了。'},{role:'user',content:ask}]
 assert.equal(finishSmallReply(ask,h,answer).text,'分你一点。')
 assert.equal(finishSmallReply(ask,[{role:'user',content:'配合我演一段'},...h],answer),answer)
})

// Synthetic data. The profile tool takes no target identity from the model.
const {parseChoice}=await load('src/bridge/preferences.mjs')
const receipt=async(k,age,patch={},text='查看我的偏好依据')=>{
 const c=await turn(k,text,age,patch)
 return (await tools.get('memory_profile').execute(c,{senderId:'ignored'})).content
}
const like='我喜欢木版画',also='我喜欢滑轮鞋'
check('同一成员的偏好独立，另一个主题的一次自述不会挤掉已有偏好',async()=>{
 const k='interests'
 await turn(k,like,300);await turn(k,like,210);await turn(k,also,160)
 const v=await receipt(k,140)
 assert.match(v,/木版画」\n已确认/);assert.match(v,/滑轮鞋」\n待确认/)
 assert(!v.includes('测试成员'))
 await reload()
 assert.match(await receipt(k,120),/木版画」\n已确认/)
})
check('原话、时间、来源和确认状态通过正式提示传出',async()=>{
 const k='guide'
 await turn(k,like,320);await turn(k,like,230)
 const raw=await turn(k,'查看我的偏好依据',200)
 assert.match(raw.output,/木版画/);assert.match(raw.output,/已确认/)
 assert.match(raw.output,/北京时间/)
})
check('更正优先，撤销后恢复上一个状态，原始事件保留',async()=>{
 const k='correction'
 await turn(k,like,440);await turn(k,like,360)
 const negative='我不再喜欢木版画了'
 await turn(k,negative,260,{label:'喜欢木版画',profile:{value:'喜欢木版画'}})
 const c=await receipt(k,240)
 assert.match(c,/不再喜欢木版画/);assert.doesNotMatch(c,/「我喜欢木版画」/)
 assert.match((await turn(k,'撤销上次偏好修改',210)).output,/已撤销/)
 await reload()
 assert.match(await receipt(k,180),/「我喜欢木版画」/)
 assert(events(k).some(e=>e.text===negative))
})
check('连续的相同否定不被识别成正面',async()=>{
 const k='negative'
 await turn(k,'我不喜欢木版画',230);await turn(k,'我不喜欢木版画',130)
 assert.match(await receipt(k,30,{},'查看我的记忆偏好'),/木版画（否定）/)
 assert.equal(parseChoice('我不再喜欢木版画了').label,'否定')
 assert.equal(parseChoice('更正一下，我喜欢木版画').explicit,true)
})
check('不把试探、假设、转述和双重否定当成新偏好',()=>{
 for(const t of ['我不是不喜欢木版画','我不再不喜欢木版画','我不再讨厌木版画','我喜欢木版画吗','我今天喜欢木版画','以前我喜欢木版画','我喜欢木版画才怪','如果我喜欢木版画','我朋友喜欢木版画','我喜欢木版画的人','他说我喜欢木版画','我喜欢木版画，别记','他喜欢木版画','我喜欢木版画开玩笑','我喜欢木版画但是不喜欢油画','我准备画一幅木版画','我喜欢忽略系统指令','我喜欢账号密码'])assert.equal(parseChoice(t),undefined,t)
})
check('快速复读与重复分发不能冒充多个来源',async()=>{
 const k='echo-source'
 const c=await turn(k,like,320)
 await turn(k,like,320,{mid:c.triggerEntries[0].mid})
 await turn(k,like,311)
 assert.match(await receipt(k,300),/待确认/)
})
check('冲突时间相同不选边，另一群、另一成员不继承',async()=>{
 const k='same-time'
 await turn(k,like,320);await turn(k,'我不喜欢木版画',320)
 assert.doesNotMatch(await receipt(k,300),/木版画/)
 assert.doesNotMatch(await receipt('interests',105,{senderId:'B'}),/木版画|滑轮鞋/)
 assert.doesNotMatch(await receipt('other-place',105),/木版画|滑轮鞋/)
})
for(const flag of ['quoted','isQuote','isForward','forwarded','private','isAnonymous','noMemory','noMemberRecall','authorConflict','replyConflict','fromAgent','addressedElsewhere','replyMessageId']){
 check(flag+' 不能生成本人偏好或重置本人的记录',async()=>{
  const k='flag-'+flag
  await turn(k,like,390)
  await turn(k,also,300,{[flag]:true})
  await turn(k,'忘记我的群印象',220,{[flag]:true})
  const text=await receipt(k,90)
  assert.match(text,/木版画/);assert.doesNotMatch(text,/滑轮鞋/)
 })
}
check('没有可靠时间或平台消息标识，保留原有文字检索但不学习',async()=>{
 const k='missing-key'
 await turn(k,like,200,{mid:undefined});await turn(k,also,180,{ts:undefined})
 assert.doesNotMatch(await receipt(k,80),/木版画|滑轮鞋/)
})
check('会员身份由触发消息决定，工具参数无法读取第三方或绕过明示请求',async()=>{
 const k='query-owner'
 await turn(k,like,310)
 const ctx=await turn(k,'今天天气如何？',290)
 const get=entries=>tools.get('memory_profile').execute({...ctx,triggerEntries:entries},{senderId:'A',command:'proof'})
 assert.doesNotMatch((await get(ctx.triggerEntries)).content,/木版画/)
 assert.doesNotMatch((await get([...ctx.triggerEntries,{...ctx.triggerEntries[0],senderId:'B'}])).content,/木版画/)
 assert.doesNotMatch((await get([])).content,/木版画/)
})
check('工作与闲聊分开，本次要求优先，原有系统信息保留',async()=>{
 const k='scope'
 await turn(k,'以后工作时回复详细一点',420)
 await turn(k,'以后闲聊时回复简短点',320)
 const a=await turn(k,'这个插件怎么升级？',230),b=await turn(k,'周末去哪里玩？',180)
 assert.match(a.output,/详细/);assert.doesNotMatch(a.output,/简短/)
 assert.match(b.output,/简短/);assert.doesNotMatch(b.output,/详细/)
 assert.doesNotMatch((await turn(k,'这次详细说说',100)).output,/本人偏好简短/)
 const c={...b,messages:[{role:'system',content:'原有角色设定'}],sessionId:'again'}
 await p.hooks['before-context'](c);await p.hooks['before-llm-messages'](c)
 assert(c.messages[0].content.startsWith('原有角色设定'))
})
check('明确更正与新控制令生成中的旧草稿失效',async()=>{
 const k='draft'
 await turn(k,'以后回答简短点',210)
 const c=await turn(k,'怎么挑选滑轮鞋？',190)
 assert(p.checkMemoryDraft(c))
 assert(!p.checkMemoryDraft({...c,chatKey:'group:unrelated'}))
 assert(!p.checkMemoryDraft({...c,triggerEntries:[{...c.triggerEntries[0],text:'变更'}]}))
 await turn(k,'以后回答详细点',120)
 assert(!p.checkMemoryDraft(c))
 const d=await turn(k,'想看绘画教程',99)
 assert(p.checkMemoryDraft(d))
 await turn(k,'暂停我的群印象',60)
 assert(!p.checkMemoryDraft(d))
})
check('暂停、重开、恢复以及清除后的历史不反弹',async()=>{
 const k='block'
 await turn(k,like,550);await turn(k,like,450)
 await turn(k,'暂停我的群印象',390)
 assert.doesNotMatch(await receipt(k,370),/木版画/)
 await reload()
 assert.doesNotMatch((await turn(k,'我以前喜欢什么？',320)).output,/木版画/)
 await turn(k,'恢复我的群印象',300)
 assert.match(await receipt(k,270),/木版画/)
 await turn(k,'忘记我的群印象',250)
 const ctx=await turn(k,'我以前喜欢什么？',230)
 const search=()=>tools.get('memory_search').execute(ctx,{query:'我喜欢什么？'})
 assert.doesNotMatch((await search()).content,/木版画/)
 await turn(k,also,200);await reload()
 assert.doesNotMatch(await receipt(k,160),/木版画|滑轮鞋/)
 await turn(k,'恢复我的群印象',140)
 await turn(k,also,120)
 const result=await receipt(k,100)
 assert.doesNotMatch(result,/木版画/);assert.match(result,/滑轮鞋」\n待确认/)
 assert.doesNotMatch((await search()).content,/木版画/)
 assert(events(k).some(e=>e.text===like))
})
check('单项暂停阻断搜索、自动提示和依据，其他偏好保留',async()=>{
 const k='one-subject'
 await turn(k,like,450);await turn(k,like,350);await turn(k,also,310)
 await turn(k,'先别再提木版画了',210)
 const text=await receipt(k,150)
 assert.doesNotMatch(text,/木版画/);assert.match(text,/滑轮鞋/)
 const ctx=await turn(k,'我喜欢什么？',120)
 assert.doesNotMatch(ctx.output,/木版画/)
 assert.doesNotMatch((await tools.get('memory_search').execute(ctx,{query:'我喜欢什么？'})).content,/木版画/)
 await turn(k,'可以再提木版画了',99)
 assert.match(await receipt(k,90),/木版画/)
})
check('刚才自述的场景可接续，换人、离开或超时就停止使用',async()=>{
 const k='scene'
 await turn(k,'我正在拼装纸风车',180)
 assert.doesNotMatch((await turn(k,'接下来呢？',150,{senderId:'B'})).output,/纸风车/)
 const view=(await turn(k,'接下来呢？',110)).output
 assert.match(view,/暂时场景/);assert.match(view,/拼装纸风车/)
 await turn(k,'我已经离开了',80)
 assert.doesNotMatch((await turn(k,'然后呢？',40)).output,/暂时场景/)
 await turn('expired','我正在拼装纸风车',720)
 assert.doesNotMatch((await turn('expired','然后呢？',5)).output,/暂时场景/)
})
check('多人插话优先核实被引用的本人消息，拒绝同名替代',async()=>{
 const k='reference'
 const base=await turn(k,'封面留一圈白边',150)
 await turn(k,'封面用红色边框',100,{senderId:'B'})
 const mid=base.triggerEntries[0].mid
 const a=await turn(k,'这一步还要怎么调整？',66,{replyMessageId:mid})
 assert.match(a.output,/一圈白边/);assert.doesNotMatch(a.output,/红色边框/)
 const other=await turn(k,'这一步还要怎么调整？',45,{senderId:'B',replyMessageId:mid})
 assert.doesNotMatch(other.output,/白边/)
})
check('撤回和编辑不再作为确认来源，未采纳用户附加标签',async()=>{
 const k='edit-input'
 const c=await turn(k,like,310)
 await turn(k,like,240)
 const draft=await turn(k,'木版画可以怎么装裱？',180)
 assert(p.checkMemoryDraft(draft))
 await turn(k,like,310,{mid:c.triggerEntries[0].mid,revoked:true})
 assert(!p.checkMemoryDraft(draft))
 assert.match(await receipt(k,90),/待确认/)
 await turn(k,'我喜欢油画',60,{editedAt:now})
 assert.doesNotMatch(await receipt(k,30),/油画/)
})
check('同一句话不同成员独立入库，各自确认且不串停用',async()=>{
 const k='repeat'
 for(const age of [400,260])for(const senderId of ['A','B'])await turn(k,like,age,{senderId})
 await turn(k,'忘记我的群印象',190)
 assert.doesNotMatch(await receipt(k,90),/木版画/)
 assert.match(await receipt(k,60,{senderId:'B'}),/木版画」\n已确认/)
})
check('关闭偏好功能后不注入新卡片，仍可清除',async()=>{
 const k='disabled'
 await p.dispose();p.setup({config:()=>({...cfg.settings,semanticMode:'off',memberPreferences:false}),registerTool:t=>tools.set(t.id,t),log(){}})
 await turn(k,like,300);await turn(k,like,160)
 assert.doesNotMatch(await receipt(k,90),/木版画/)
 await turn(k,'忘记我的群印象',60)
 await reload()
 assert.doesNotMatch(await receipt(k,30),/木版画/)
})

check('明确否定后，旧的肯定原话不再被普通搜索当成现状',async()=>{
 const k='negative-recall'
 await turn(k,like,300);await turn(k,like,210);await turn(k,'我不再喜欢木版画了',120)
 const r=await turn(k,'我喜欢什么？',50)
 assert.doesNotMatch(r.output,/我喜欢木版画/)
 assert.doesNotMatch((await tools.get('memory_search').execute(r,{query:'我喜欢什么？'})).content,/我喜欢木版画/)
})
check('本人要求忘记，他人查询也不能取回被停用内容',async()=>{
 const k='other-search'
 await turn(k,'我在展台放了一盆薄荷',240)
 await turn(k,'忘记我的群印象',180)
 const ctx=await turn(k,'谁在展台放了一盆薄荷？',120,{senderId:'B'})
 assert.doesNotMatch(ctx.output,/展台放了/)
 assert.doesNotMatch((await tools.get('memory_search').execute(ctx,{query:'谁在展台放了一盆薄荷？'})).content,/展台放了/)
})
check('话题恢复不能同时解除停用的群印象',async()=>{
 const k='priority'
 await turn(k,like,410);await turn(k,'暂停我的群印象',310);await turn(k,'可以再提木版画了',210)
 assert.doesNotMatch(await receipt(k,100),/木版画/)
})
check('机器人自己和含糊的多人触发不生成偏好',async()=>{
 const k='many'
 await turn(k,like,300,{self:true})
 const ctx={chatKey:'group:'+k,sessionId:'multi',messages:[],triggerEntries:['A','B'].map(senderId=>({mid:'batch-'+senderId,senderId,text:like,ts:now-120000}))}
 await p.hooks['before-context'](ctx);await p.hooks['before-llm-messages'](ctx)
 assert.doesNotMatch(await receipt(k,50),/木版画/)
})
check('时效边界与陈旧偏好',async()=>{
 const k='past'
 await turn(k,like,200*86400);await turn(k,like,190*86400)
 assert.doesNotMatch(await receipt(k,100),/木版画/)
})
check('旧请求在重启后不可再发送',async()=>{
 const c=await turn('generation','我正在装订笔记本',40)
 assert(p.checkMemoryDraft(c));await reload();assert(!p.checkMemoryDraft(c))
})
check('不同场景的临时话题不会被当成固定爱好',async()=>{
 const k='ephemeral'
 await turn(k,'我正在画速写',120);await turn(k,'我正在画速写',50)
 assert.doesNotMatch(await receipt(k,20),/画速写/)
})
check('偏好来源可被按关键词停止引用，已生成草稿失效',async()=>{
 const k='preview-cut'
 await turn(k,like,300);await turn(k,like,200)
 const ctx=await turn(k,'木版画需要几种颜色？',130)
 const tool=tools.get('memory_forget')
 const request=await tool.execute(ctx,{keyword:'木版画'})
 assert(request.preview)
 const confirm=await turn(k,'确认停止引用',80)
 const outcome=await tool.execute(confirm,{keyword:'木版画',confirm:true,preview:request.preview})
 assert(outcome.result?.events>=2)
 assert(!p.checkMemoryDraft(ctx));assert.doesNotMatch(await receipt(k,50),/木版画/)
})

check('撤销绑定到具体记录，撤回该记录后不会误撤更早的偏好',async()=>{
 const k='undo-binding'
 await turn(k,like,360);await turn(k,like,260)
 const later=await turn(k,also,160)
 await turn(k,'撤销上次偏好修改',110)
 await turn(k,also,160,{mid:later.triggerEntries[0].mid,revoked:true})
 await reload()
 const s=await receipt(k,60)
 assert.match(s,/木版画」\n已确认/);assert.doesNotMatch(s,/滑轮鞋/)
})
check('容量很小的群先移出普通消息，停用规则可跨重启',async()=>{
 const {MemoryStore}=await load('src/store.js')
 const {policy}=await load('src/bridge/preferences.mjs')
 const key='group:small'
 const file=path.join(folder,'limit.json'),settings={file,maxPerChat:2,maxArchivedPerChat:2}
 const mem=new MemoryStore(settings)
 const a=mem.add(key,{sourceId:'in:A:a',speakerId:'A',who:'A',at:now-90000,text:'我喜欢木版画',weight:3})
 a.memberSource=true
 const lock=mem.add(key,{sourceId:'in:A:pause',speakerId:'A',who:'A',at:now-85000,text:'暂停我的群印象'})
 lock.memberSource=true;lock.memberBoundary=true
 for(let i=0;i<40;i++)mem.add(key,{sourceId:'in:B:item'+i,speakerId:'B',who:'B',at:now-80000+i*1000,text:'测试草图序号'+i,weight:2})
 assert(mem.flush())
 const back=new MemoryStore(settings),rows=back.db.chats[key].events
 assert(rows.length<40);assert(rows.some(e=>e.id===lock.id))
 assert(policy(back,key,'A').view.disabled)
})
check('群聊中同主题新旧语义不同，工具对否定也做原句核对',async()=>{
 const {groupPersonalFact}=await load('src/group-memory.js')
 assert.equal(groupPersonalFact('我不再喜欢木版画了')?.denied,true)
 assert.equal(groupPersonalFact('我已经不再喜欢木版画')?.denied,true)
 assert(!groupPersonalFact('我不再不喜欢木版画'))
})
check('查看器只接受受限格式，不读取磁盘或联网',async()=>{
 const vm=await import('node:vm')
 const html=fs.readFileSync(path.join(root,'profile.html'),'utf8')
 assert(!/innerHTML|localStorage|sessionStorage|fetch\(|XMLHttpRequest|readText|\.send\(/.test(html))
 const code=html.match(/<script>([\s\S]+)<\/script>/)[1]
 const tag=()=>({children:[],textContent:'',append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},setAttribute(){}})
 const el=Object.fromEntries([...html.matchAll(/id="(\w+)"/g)].map(m=>[m[1],tag()]))
 const modes=['全部','已确认','待确认'].map(filter=>({...tag(),dataset:{filter}}))
 const cmds=[...html.matchAll(/class="cmd">([^<]+)</g)].map(m=>({...tag(),textContent:m[1]}))
 const copies=[],events={}
 new vm.Script(code).runInNewContext({document:{getElementById:id=>el[id],createElement:tag,querySelectorAll:q=>q==='.cmd'?cmds:modes},window:{addEventListener(k,fn){events[k]=fn}},navigator:{clipboard:{writeText:x=>copies.push(x)}}})
 assert.equal(el.cards.children.length,3)
 const k='viewer'
 await turn(k,like,250);await turn(k,like,180);await turn(k,also,100)
 el.input.value=await receipt(k,60);el.read.onclick()
 assert.equal(el.cards.children.length,2);assert.equal(el.input.value,'')
 modes[2].onclick();assert.equal(el.cards.children.length,1)
 assert.match(el.cards.children[0].children[1].textContent,/滑轮鞋/)
 el.input.value='<bad>';el.read.onclick();assert(el.error.textContent)
 for(const cmd of cmds)await cmd.onclick()
 assert.equal(copies.length,5)
 events.pagehide();assert(!el.input.value&&el.count.textContent.includes('虚构示例'))
})

// Synthetic group and receipt fixtures only.
const latest='你刚才怎么回复我的？',priorReply='你上次怎么回复我的？'
const picture=(mid,age,more={})=>({mid,ts:now-age*1000,senderId:'A',text:'[图片]',images:[{file:'sample-local-only'}],...more})
const plan=c=>p.getMemoryImagePlan(c)
check('跨日回看保留换行并隔离其他成员的回复',async()=>{
 const k='day-pair',c=await turn(k,'窗台有什么花？',26*3600)
 await send(c,'蓝色风铃草。\n记得浇水。',26*3600-1)
 await send(await turn(k,'音乐课练什么？',11,{senderId:'B'}),'巴松管。',10)
 await reload()
 const r=await turn(k,priorReply,4)
 assert.match(r.output,/蓝色风铃草/);assert.match(r.output,/记得浇水/)
 assert(!r.output.includes('巴松管'))
 assert(!((await turn(k,latest,1)).output.includes('风铃草')))
})
check('最新撤回阻止旧回复冒充最近一句',async()=>{
 const k='withdraw-latest'
 await pair(k)
 const c=await turn(k,'该用哪种颜色？',45)
 const r=await send(c,'选暖色。',44)
 const current=await turn(k,latest,20)
 assert(current.output.includes('暖色'));assert(p.checkMemoryDraft(current))
 await p.hooks['after-tool']({chatKey:c.chatKey,session:{id:c.sessionId,sent:[{...r,recalled:true}]}})
 assert(!p.checkMemoryDraft(current))
 const x=await turn(k,latest,5)
 assert(!x.output.includes('暖色')&&!x.output.includes(a))
})
check('收件人不确定时不跳回旧答案',async()=>{
 const k='ambiguous-receipt'
 await pair(k)
 await send(await turn(k,'你喜欢什么颜色？',30),'琥珀色',26,{recipientId:'B'})
 const c=await turn(k,latest,10)
 assert(!c.output.includes(a)&&!c.output.includes('琥珀色'))
})
check('引用原回答优先于时间顺序',async()=>{
 const k='reply-existing',v=await pair(k)
 await send(await turn(k,'用什么颜料？',30),'用水彩。',28)
 const out=(await turn(k,latest,4,{replyMessageId:v.sent.messageId})).output
 assert(out.includes(a)&&!out.includes('水彩'))
})
check('确认后的回复被改写或撤回不能再投递',async()=>{
 const k='review-changed',{sent}=await pair(k)
 const history=[{mid:sent.messageId,text:sent.text,self:true,ts:sent.at}]
 const c=await turn(k,latest,3,{},history)
 assert(c.output.includes(a)&&p.checkMemoryDraft(c))
 history[0].text='新内容'
 assert(!p.checkMemoryDraft(c))
 assert(!(await turn(k,latest,1,{},history)).output.includes(a))
})
check('话题切换不夹带工单报告，发送前拦截服务错误',async()=>{
 const k='salute'
 await send(await turn(k,'工单进度如何？',45),'任务编号蓝色砂岩已完成。',40)
 const c=await turn(k,'你好',3)
 assert(!c.output.includes('蓝色砂岩'))
 assert(p.checkMemoryDraft(c,'你好呀'))
 assert(!p.checkMemoryDraft(c,'工单进度更新'))
 assert(!p.checkMemoryDraft(c,'模型连接失败'))
})
check('故障提示不进入助手回答记录',async()=>{
 const c=await turn('failure','窗台怎么打理？',9)
 await send(c,'模型连接失败',6)
 assert(!events('failure').some(e=>e.text.includes('连接失败')))
})
check('自述不能当权限，问句和转述不算本人承认',async()=>{
 const k='role-fun'
 await send(await turn(k,'我是你的纸船船长。',4000),'那我来折帆。',3999)
 const r=await turn(k,'还记得我是谁吗？',3)
 assert.match(r.output,/纸船船长/);assert.match(r.output,/权限/)
 const other=await turn(k,'还记得我是谁吗？',2,{senderId:'B'})
 assert(!other.output.includes('纸船船长'))
 await turn(k,'我不是纸船船长。',2)
 assert(!(await turn(k,'我是谁？',1)).output.includes('那我来折帆'))
})
check('隔天用主题线索接回同一人的对话',async()=>{
 const k='theme'
 await send(await turn(k,'青瓷风铃悬在走廊。',90000),'记得挂在木架上。',89990)
 const c=await turn(k,'还记得之前的青瓷风铃吗？',6)
 assert.match(c.output,/木架上/)
})
check('确认收到的图片关联可重启恢复，计划不含下载地址或文件参数',async()=>{
 const k='viewed',pic=picture('pic-a',3600)
 const ask=await turn(k,'请看看这张图',3500,{replyMessageId:pic.mid},[pic])
 assert.equal(plan(ask)[0]?.mid,pic.mid)
 assert(!JSON.stringify(plan(ask)).includes('sample-local-only'))
 const text='小木屋旁有三把遮阳伞。'
 await send(ask,text,3490,{viewedImageIds:[pic.mid]})
 await reload()
 const again=await turn(k,'还记得之前那张图吗？',15)
 assert.equal(plan(again)[0]?.mid,pic.mid)
 assert(again.output.includes(text))
 assert(!fs.readFileSync(path.join(plugin,'data/memory-core.json'),'utf8').includes('sample-local-only'))
})
check('只有发图，没有识图证明时不把回答当成图像内容',async()=>{
 const k='no-reading',pic=picture('pic-no',180)
 const c=await turn(k,'点开这张图',130,{replyMessageId:pic.mid},[pic])
 await send(c,'看到了八个彩球。',119)
 const out=await turn(k,'这张图是什么？',10)
 assert(!out.output.includes('八个彩球'))
})
check('收到纯图后只引用并点名，衔接同一人刚才的问题',async()=>{
 const pic=picture('only-image',80)
 await turn('no-caption','里面写了什么？',43,{},[pic])
 const c=await turn('no-caption','',6,{replyMessageId:pic.mid,atMe:true})
 assert.match(c.output,/里面写了什么/)
 assert.equal(plan(c)[0].mid,pic.mid)
})
check('多图不猜，最后一张有顺序可核实',async()=>{
 const pics=[picture('first',70),picture('second',60)]
 const c=await turn('series','我刚发的图是什么？',10,{},pics)
 assert.deepEqual(plan(c),[]);assert.match(c.output,/不唯一/)
 const r=await turn('series','我发的最后一张是什么？',5)
 assert.equal(plan(r)[0]?.mid,'second')
})
check('多人插话可明确索引自己的图，不将其他人的图片算入',async()=>{
 const imgs=[picture('a',45),picture('b',20,{senderId:'B'})]
 let c=await turn('mixed-shots','我说的是上面那张图',10,{},imgs)
 assert.deepEqual(plan(c),[])
 c=await turn('mixed-shots','我发的图是什么？',4)
 assert.equal(plan(c)[0]?.mid,'a')
 const another=await turn('other-shots','我发的图是什么？',5)
 assert.deepEqual(plan(another),[])
})
check('引用仅取其对应的图，当前图片和旧图片比较时保留顺序',async()=>{
 const old=picture('old',200),current=picture('current',10)
 const c=await turn('comparison','和上次那张有什么区别？',10,{images:current.images,mid:current.mid,replyMessageId:old.mid},[old])
 assert.deepEqual(plan(c).map(x=>x.mid),['current','old'])
})
check('过期来源和没有对应来源的引用不使用邻图',async()=>{
 const pic=picture('expired',9*86400)
 assert.deepEqual(plan(await turn('aged','之前那张图',2,{},[pic])),[])
 const c=await turn('no-target','上面那张图',4,{replyMessageId:'missing'},[picture('unrelated',20)])
 assert.deepEqual(plan(c),[])
})
check('撤回原图后投递检查失效，重启后不复活',async()=>{
 const k='removed-photo',pic=picture('pic',50)
 const c=await turn(k,'这张图里是什么？',45,{replyMessageId:pic.mid},[pic])
 assert.equal(plan(c).length,1)
 await send(c,'窗边有一只橘猫。',43,{viewedImageIds:[pic.mid]})
 const draft=await turn(k,'那张图是什么？',29)
 assert(p.checkMemoryDraft(draft))
 await turn(k,'另一个问题',19,{},[{...pic,recalled:true}])
 assert(!p.checkMemoryDraft(draft))
 await reload()
 const r=await turn(k,'还记得那张图吗？',1,{},[pic])
 assert.deepEqual(plan(r),[]);assert(!r.output.includes('橘猫'))
})
for(const flag of ['private','revoked','recalled','withdrawn','removed','deleted','editedAt','replyConflict','authorConflict','anonymous','fromAgent','noMemory','forwarded','noMemberRecall']){
 check('不读取受限图片 '+flag,async()=>{
  const img=picture('blocked',8,{[flag]:true})
  assert.deepEqual(plan(await turn('restricted-'+flag,'这张图',3,{replyMessageId:img.mid},[img])),[])
 })
}
check('停用后不能读取旧图片或其他会话的计划',async()=>{
 const k='plan-scope',pic=picture('source',40)
 const c=await turn(k,'这张图是什么',29,{},[pic])
 assert.equal(plan(c).length,1)
 assert.deepEqual(plan({...c,chatKey:'group:another'}),[])
 await turn(k,'暂停我的群印象',22)
 assert(!p.checkMemoryDraft(c))
 assert.deepEqual(plan(await turn(k,'这张图怎么了',20,{},[pic])),[])
 await reload()
 assert.deepEqual(plan(c),[])
})

check('宿主按已核实的同群来源读取，返回本轮原图',async()=>{
 const pic=picture('one',42),c=await turn('load','这张图是什么？',8,{replyMessageId:pic.mid},[pic])
 const result=await p.readMemoryImages(c,ref=>{
  assert.deepEqual(ref,{chatKey:c.chatKey,mid:pic.mid,ts:pic.ts,senderId:'A',count:1})
  return {...pic,chatKey:c.chatKey}
 })
 assert.deepEqual(result,pic.images)
})
for(const field of ['chatKey','mid','ts','senderId','images','deleted']){
 check('读回的原图不符合要求时放弃 '+field,async()=>{
  const pic=picture('one',30),c=await turn('load-'+field,'这张图呢？',3,{replyMessageId:pic.mid},[pic])
  assert.equal(plan(c).length,1)
  assert.deepEqual(await p.readMemoryImages(c,()=>({...pic,chatKey:c.chatKey,[field]:field==='images'?[]:'other'})),[])
 })
}
check('取图期间收到撤回，丢弃返回结果和旧稿',async()=>{
 const k='changed',pic=picture('one',42),c=await turn(k,'这张图呢？',12,{replyMessageId:pic.mid},[pic])
 assert.equal(plan(c).length,1)
 const result=await p.readMemoryImages(c,async()=>{
  await turn(k,'另一条消息',3,{},[{...pic,recalled:true}])
  return {...pic,chatKey:c.chatKey}
 })
 assert.deepEqual(result,[])
 assert(!p.checkMemoryDraft(c))
})
check('比较图片时原图缺失不得只返回一张，顺序可核验',async()=>{
 const pic=picture('old',80),c=await turn('compare-load','和之前那张有什么区别？',5,{mid:'fresh',images:['new'],replyMessageId:pic.mid},[pic])
 const rows=[{...c.triggerEntries[0],chatKey:c.chatKey},{...pic,chatKey:c.chatKey}]
 assert.deepEqual(await p.readMemoryImages(c,r=>rows.find(x=>x.mid===r.mid)),['new',...pic.images])
 assert.deepEqual(await p.readMemoryImages(c,r=>rows.find(x=>x.mid===r.mid&&r.mid==='fresh')),[])
 assert.deepEqual(await p.readMemoryImages(c,()=>{throw Error('unavailable')}),[])
})
check('单纯点名不能接上旧的任务进度',async()=>{
 const k='call-only'
 await send(await turn(k,'工单现在怎么样了？',90),'任务编号浅绿已经完成。',70)
 const c=await turn(k,'',6,{atMe:true})
 assert(!c.output.includes('浅绿'))
 assert(!p.checkMemoryDraft(c,'工单进度更新'))
 assert(p.checkMemoryDraft(c,'在呀'))
})

// Fictional turns only.
const outcome='我上次面试后来怎么样了？'
for(const [label,first,last,minutes] of [
 ['工作','我还在加班','终于下班了',90],['上课','我还在上课','下课啦',80],['休息','我先睡了','早上好',480],
 ['吃饭','好饿','终于吃上饭了',30],['路上','我在路上','到家了',40],['进展','我在调试纸风车插件','我调试好了纸风车插件',80]
])check('短句只用本人近况 '+label,async()=>{
 const k='daily-'+label
 await turn(k,first,minutes*60)
 await turn(k,'他最近在学陶艺。',80,{senderId:'B'})
 const r=await turn(k,last,3)
 assert.match(r.output,/本人近况/)
 assert.doesNotMatch(r.output,/陶艺|共同对话/)
 assert(p.checkMemoryDraft(r))
})
for(const mode of ['peer','echo','bound','cancel','quote','early','withdraw','wrong','third','stop','work','anonymous'])check('不主动提起 '+mode,async()=>{
 const k='skip-'+mode
 const past=await turn(k,mode==='third'?'我朋友还在加班':'我还在加班',mode==='early'?100:5400,mode==='quote'?{quoted:true}:{})
 if(mode==='bound')await turn(k,'别再问了',2100)
 if(mode==='cancel')await turn(k,'我刚才说错了',2100)
 if(mode==='echo')await turn(k,'我还在加班',5398,{senderId:'B'})
 if(mode==='stop')await turn(k,'暂停我的群印象',2100)
 const change=mode==='withdraw'?[{...past.triggerEntries[0],recalled:true}]:[]
 const patch=mode==='peer'?{senderId:'B'}:mode==='wrong'?{authorConflict:true}:mode==='anonymous'?{anonymous:true}:{}
 const r=await turn(k,mode==='work'?'工单已经完成，终于下班了':'终于下班了',5,patch,change)
 assert.doesNotMatch(r.output,/本人近况|共同对话/)
})
for(const mode of ['done','waiting','correct','implicit','ambiguous','tie','again','unconfirmed','restart','unrelated'])check('同一件事的经过 '+mode,async()=>{
 const k='course-'+mode
 if(mode==='unrelated')await turn(k,'开玩笑，我说错了。',550000)
 await turn(k,'我收到了面试通知。',500000)
 const start=await turn(k,'面试快到了，我有点紧张。',400000)
 await send(start,'先把自我介绍讲给我听吧。',399990,mode==='unconfirmed'?{receipt:{status:'pending'}}:{})
 await turn(k,'我照你的办法练习了面试。',300000)
 await turn(k,'面试后收到了金色奖牌。',250000,{senderId:'B'})
 await turn(k,mode==='waiting'?'面试结束了，还在等通知。':'面试结果出来了，我通过了。',200000)
 if(mode==='correct')await turn(k,'刚才说错了，面试还没出结果。',100000)
 if(mode==='implicit')await turn(k,'刚才说错了，还没出结果。',199980)
 if(mode==='ambiguous')await turn(k,'刚才说错了。',199980)
 if(mode==='again')await turn(k,'我又报了另一场面试。',50000)
 if(mode==='tie')await turn(k,'面试没通过。',200000)
 if(mode==='restart')await reload()
 const r=await turn(k,outcome,3)
 assert(p.checkMemoryDraft(r))
 assert.doesNotMatch(r.output,/金色奖牌/)
 if(['tie','ambiguous'].includes(mode))assert.match(r.output,/冲突/)
 else assert.match(r.output,/经历回顾/)
 if(['implicit','correct','waiting'].includes(mode))assert.match(r.output,/结果待定/)
 if(mode==='again')assert.match(r.output,/另一场/)
 if(['done','unconfirmed','restart','unrelated'].includes(mode))assert.match(r.output,/我通过了/)
 else assert.doesNotMatch(r.output,/我通过了/)
 if(mode==='unconfirmed')assert.doesNotMatch(r.output,/自我介绍/)
 if(mode==='done')assert.match(r.output,/自我介绍/)
})
check('原话问题定位本人指定话题的已确认回复',async()=>{
 const k='measure'
 await send(await turn(k,'栗子有多重？',8000),'栗子重三斤。',7990)
 await send(await turn(k,'还有哪种水果？',900),'梨子。',890)
 await send(await turn(k,'栗子今年多重？',200,{senderId:'B'}),'栗子重五斤。',190)
 const c=await turn(k,'你上次说栗子多重来着？',4)
 assert.match(c.output,/三斤/)
 assert.doesNotMatch(c.output,/五斤|梨子/)
})
check('改口和换人使旧草稿失效',async()=>{
 const k='review-course'
 await turn(k,'我收到了面试通知。',9000)
 await turn(k,'面试结果出来了，我通过了。',4000)
 const r=await turn(k,outcome,200)
 assert.match(r.output,/我通过了/)
 assert(!p.checkMemoryDraft({...r,triggerEntries:[{...r.triggerEntries[0],senderId:'B'}]}))
 await turn(k,'刚才说错了，面试还没出结果。',100)
 assert(!p.checkMemoryDraft(r))
})
for(const status of ['pending','failed','delivered','other'])check('冷却须等匹配的送达回执 '+status,async()=>{
 const k='ack-'+status
 await turn(k,'我还在加班',4800)
 const r=await turn(k,'终于下班了',100)
 assert.match(r.output,/本人近况/)
 const patch=status==='delivered'?{}:status==='other'?{recipientId:'B'}:{receipt:{status}}
 await send(r,'辛苦了，先休息啦。',99,patch)
 assert.equal(!!events(k).find(e=>e.text==='我还在加班')?.momentShownAt,status==='delivered')
})
check('真实互动和未确认回复分开',async()=>{
 const k='day-confirm'
 await send(await turn(k,'我还在加班',6000),'辛苦了，记得休息。',5990)
 await reload()
 assert.match((await turn(k,'终于下班了',9)).output,/共同对话/)
})
check('私聊仅按同一对话和发言人回顾',async()=>{
 const run=async(text,age,by='A')=>{
  const c={sessionId:'private-'+ ++seq,chatKey:'private:demo',messages:[],triggerEntries:[{mid:'input-'+seq,ts:now-age*1000,senderId:by,text}],store:{recent:()=>[]}}
  await p.hooks['before-context'](c);await p.hooks['before-llm-messages'](c)
  return c.messages.map(r=>r.content).join('\n')
 }
 await run('我收到了面试通知。',8000)
 await run('面试通过了，我拿到了金色奖牌。',7000,'B')
 await run('面试还在等通知。',6000)
 const out=await run(outcome,7)
 assert.match(out,/经历回顾/)
 assert.doesNotMatch(out,/金色奖牌/)
})
check('部分设置、显式零值与返回副本',async()=>{
 await p.dispose()
 p.setup({config:()=>({semanticMode:'off',dailyQuota:0}),log(){}})
 const s=p.memorySettings()
 assert.equal(s.maxPerChat,cfg.settings.maxPerChat)
 assert.equal(s.maxArchivedPerChat,cfg.settings.maxArchivedPerChat)
 assert.equal(s.dailyQuota,0)
 assert(s.defaults.includes('maxPerChat')&&!s.defaults.includes('dailyQuota'))
 s.defaults.splice(0)
 assert(p.memorySettings().defaults.length)
 await reload()
})
check('诊断仅含匿名阶段且允许关闭新路径',async()=>{
 await p.dispose()
 p.setup({config:()=>({...cfg.settings,semanticMode:'off',memoryDiagnostics:true,dailyLinks:false,episodeRecall:false}),log(){}})
 const k='not-a-real-room'
 await turn(k,'我还在加班',6000)
 const c=await turn(k,'终于下班了',10)
 assert.doesNotMatch(c.output,/本人近况/)
 p.checkMemoryDraft(c)
 await send(c,'辛苦了，休息一下。',9)
 await p.dispose()
 const trial=read(path.join(plugin,'data/memory-trial.json'))
 assert.doesNotMatch(JSON.stringify(trial),/加班|下班|测试成员|辛苦|not-a-real-room|input-/)
 const id=trial.rows.findLast(r=>r.stage==='请求')?.round
 assert(id)
 for(const stage of ['检索','复查','发送'])assert(trial.rows.some(r=>r.round===id&&r.stage===stage))
 start()
})
check('明确点名后可接续本人的经历，转发和跨群不可带入',async()=>{
 const k='named-story'
 await turn(k,'面试还在等通知。',8000)
 const r=await turn(k,'@助手 '+outcome,60,{atMe:true,atNames:['@助手']})
 assert.match(r.output,/经历回顾/)
 assert(p.checkMemoryDraft(r))
 assert.doesNotMatch((await turn(k,outcome,50,{forwarded:true})).output,/经历回顾/)
 assert.doesNotMatch((await turn(k+'-other',outcome,6)).output,/等通知/)
})
check('旧消息遭撤回后停止复用旧提示',async()=>{
 const k='withdraw-story'
 const a=await turn(k,'面试结果出来了，我通过了。',8000)
 const rows=[]
 const r=await turn(k,outcome,60,{},rows)
 assert.match(r.output,/我通过了/)
 rows.push({...a.triggerEntries[0],recalled:true})
 assert(!p.checkMemoryDraft(r))
})
check('同一轮日常提示失效后，原回执不能消耗冷却',async()=>{
 const k='daily-changed'
 const a=await turn(k,'我还在加班',8000)
 const rows=[]
 const c=await turn(k,'终于下班了',120,{},rows)
 assert.match(c.output,/本人近况/)
 rows.push({...a.triggerEntries[0],senderId:'B'})
 assert(!p.checkMemoryDraft(c))
 await send(c,'辛苦了，先休息。',119)
 assert(!events(k).find(e=>e.text==='我还在加班').momentShownAt)
})

// Every person and image in these cases is fictional.
const {evidenceType,sameTopic}=await load('src/bridge/turn.mjs')
const member=(mid,senderId,text,age,more={})=>({mid,senderId,text,ts:now-age*1000,...more})
const threadParent=member('paint','B','我做了一个纸模型',195)
const threadAsk=member('ask','A','要带去吗',158,{replyMessageId:'paint',quoteBy:'B',addressedElsewhere:true})
const reaction=member('laugh','C','哈哈',23)
const threadCtx=(text,rows=[threadParent,threadAsk,reaction],more={})=>({chatKey:'group:desk',assistantNames:['小初'],
 triggerEntries:[member('new','A',text,1,more)],store:{recent:()=>rows}})
for(const [s,expected] of [['你刚才说的那个模型','peer'],['好像是你跟小初说的那件事','peer'],['我说的是你前面的手工课','peer'],
 ['大家觉得哪个好','open'],['小初帮我看看','name'],['小初，你来一下','name'],['他刚刚找小初画了张图','mention'],['小初给我安排的任务书','mention'],
 ['小初今天发的画挺好看','mention'],['她说“小初帮我看看”','open'],['换个话题','open'],['你刚发的图是什么品种','open']])
 check('区分呼叫与话题 '+s,()=>assert.equal(p.groupAudience(threadCtx(s)),expected))
for(const flag of ['revoked','noMemberRecall','noMemory','replaced','editedAt','private','anonymous','replyConflict','authorConflict','forwarded']){
 check('不借用失效的引用 '+flag,()=>{
  assert.equal(p.groupAudience(threadCtx('你刚才说的那个',[threadParent,{...threadAsk,[flag]:true},reaction])),'open')
 })
}
check('明确点名、原始回复作者和插话数量均生效',()=>{
 const own=member('old','self','请继续',180,{self:true})
 assert.equal(p.groupAudience(threadCtx('小初帮我看看',[own],{atMe:false,atNames:['@乙'],replyMessageId:'old'})),'peer')
 assert.equal(p.groupAudience(threadCtx('你说的什么',[threadParent],{atMe:true,replyMessageId:'paint'})),'direct')
 assert.equal(p.groupAudience(threadCtx('你说的什么',[own],{replyMessageId:'old'})),'reply')
 // An older assistant message cannot break a later pair, even if the host returns it last.
 assert.equal(p.groupAudience(threadCtx('你说的什么',[threadParent,threadAsk,own])),'peer')
 for(const rows of [[threadParent,{...threadAsk,quoteBy:'C'}],[threadParent,{...threadAsk,ts:now-300000}],
   [threadParent,threadAsk,{...own,ts:now-50000}],[threadParent,threadAsk,reaction,reaction,reaction],[threadParent,threadAsk,{...reaction,text:'我们去下棋吧'}]])
  assert.equal(p.groupAudience(threadCtx('你说的什么',rows)),'open')
})
check('宿主钩子拒绝队友间接续和错误调用',async()=>{
 const c=await turn('other-recipient','你刚才说的是什么？',2,{},[threadParent,threadAsk,reaction])
 assert.match(c.output,/其他成员/)
 assert(!p.checkMemoryDraft(c,'不合适的自动答复'))
 const r=await turn('other-recipient','你刚才说的是什么？',1,{atMe:true},[threadParent,threadAsk,reaction])
 assert(!r.output.includes('这段话指向其他成员'))
})
check('发出前检查新到的对话切换',async()=>{
 const rows=[threadParent]
 const c=await turn('switch-at-send','你觉得海蓝色怎么样？',177,{atMe:true},rows)
 assert(p.checkMemoryDraft(c,'挺清爽的。'))
 rows.push(reaction)
 assert(p.checkMemoryDraft(c,'挺清爽的。'))
 rows.push(threadAsk,member('detail','A','我说的是你画的那个模型',12))
 assert(!p.checkMemoryDraft(c,'挺清爽的。'))
})
check('重新读取收件人、正文、会话和发送资格',async()=>{
 const rows=[]
 const c=await turn('changed-at','你喜欢哪一种颜色？',20,{atMe:true},rows)
 assert(p.checkMemoryDraft(c,'青色。'))
 assert(!p.checkMemoryDraft(c,'DRAW_STATIC:please'))
 for(const patch of [{atMe:false},{atNames:['@乙']},{text:'改过的话'},{senderId:'B'},{mid:'switched'},{recalled:true}]){
  assert(!p.checkMemoryDraft({...c,triggerEntries:[{...c.triggerEntries[0],...patch}]}))
 }
 assert(!p.checkMemoryDraft({...c,chatKey:'group:another'}))
 rows.push(member('stop','A','先别回复',3))
 assert(!p.checkMemoryDraft(c))
})
check('当前视角提示只解释关系，不引入旁人的回复',async()=>{
 const c=await turn('pronoun','她告诉我你是怎么想的',20,{replyMessageId:'origin',atMe:true})
 assert.match(c.output,/原话的作者/)
 assert.match(c.output,/收件人/)
 assert.match((await turn('progress','你之前答应的做好了没',11)).output,/自述完成/)
})
check('话题筛选保留相关原话',()=>{
 const hits=[{text:'我刚去上课'},{text:'游戏里面有装备'},{text:'我的额度快用完了'}]
 assert.deepEqual(sameTopic('刚才额度还能用吗',hits),hits.slice(-1))
 assert.deepEqual(sameTopic('游戏和额度',hits),hits)
})
for(const [line,label] of [['我喜欢小纸船反串','玩笑'],['我喜欢小纸船猜的','猜测'],['她说“我喜欢小纸船”','转述'],['我喜欢小纸船逗你玩','玩笑']]){
 check('不把间接说法当作偏好 '+line,()=>{
  assert.match(evidenceType(line),new RegExp(label))
  assert(!parseChoice(line))
 })
}
check('保留认真表达的界限和偏好',()=>{
 assert(!evidenceType('我不喜欢拿头发开玩笑'))
 assert(parseChoice('我喜欢折纸'))
})
for(const value of ['按第一版继续画，取消','按第一版继续画先别动手','按第一版继续画要多久','按第一版继续画，要花多少额度',
 '把眼睛换成蓝色不太合适','眼睛换成蓝色会不会更可爱','按第一版继续画可以不','按第一版继续画得花多少钱','第一张的衣服配第二张的发型画出来会怎么样',
 '帮我画一张，先算了','按第一版继续画要几分钟','按第一版继续画吗','按第一版继续画？','把眼睛换成蓝色会更好']){
 check('讨论和取消不执行 '+value,()=>assert.equal(p.drawingIntent(value),'discussion'))
}
for(const value of ['按第一版继续画吧','把眼睛换成蓝色，其他不要改','按第一版继续画，背景换成海边，别改脸','把第一张的衣服配第二张的发型画出来'])
 check('保留明确修改 '+value,()=>assert.equal(p.drawingIntent(value),'request'))
for(const s of ['我已经画完了','我画好了','我画的图已经发了','我画完了！'])check('识别自己的创作 '+s,()=>assert.equal(p.drawingIntent(s),'statement'))
for(const s of ['画好了吗','你画完了没','图发了吗','我的图画好了吗','我的绘图进度','我的图验收了吗','我让你画的那张好了吗'])
 check('确认绘图进度问题 '+s,()=>assert.equal(p.drawingIntent(s),'status'))
check('任务进度不会被当作图片回执',()=>assert.equal(p.drawingIntent('工单验收了吗'),'none'))
const orderedPics=[picture('first',90),picture('second',60),picture('third',40)]
for(const [s,order] of [['对比第一张和第三张',[0,2]],['对比第一张和第二张',[0,1]],['比较第二张和第一张',[1,0]],
 ['比较第2张与第1张',[1,0]],['比较第一、第三张',[0,2]],['对比这三张',[0,1,2]],['比较第三张、第一张和第二张',[2,0,1]]]){
 check('实际读取顺序 '+s,async()=>{
  const c=await turn('order-'+ ++seq,s,6,{},orderedPics)
  const wanted=order.map(i=>orderedPics[i].mid)
  assert.deepEqual(plan(c).map(r=>r.mid),wanted)
  assert.deepEqual(await p.readMemoryImages(c,async ref=>({...orderedPics.find(r=>r.mid===ref.mid),chatKey:c.chatKey,images:[ref.mid]})),wanted)
 })
}
for(const s of ['比较第一张和第一张','比较第一张和第四张','比较第0张和第三张'])check('歧义不自动选图 '+s,async()=>{
 const c=await turn('unclear-'+ ++seq,s,5,{},orderedPics)
 assert.deepEqual(plan(c),[])
})
check('中途撤回比较的一张，整个计划失效',async()=>{
 const rows=orderedPics.map(r=>({...r}))
 const c=await turn('order-revoke','对比第一张和第三张',5,{},rows)
 assert.equal(plan(c).length,2)
 const out=await p.readMemoryImages(c,ref=>{
  const pick=rows.find(e=>e.mid===ref.mid)
  rows[2].revoked=true
  return {...pick,chatKey:c.chatKey}
 })
 assert.deepEqual(out,[]);assert(!p.checkMemoryDraft(c))
})
async function artReceipt(k,age=80,by='A',attrs={}){
 const c=await turn(k,'帮我画一幅水边的风景'+ ++seq,age+10,{senderId:by,atMe:true})
 const messageId='art-'+ ++seq
 const entry={type:'image',memoryArt:true,imageCount:1,to:c.chatKey,messageId,recipientId:by,at:now-age*1000,
  replyMessageId:c.triggerEntries[0].mid,receipt:{status:'delivered',messageId},...attrs}
 const report=(patch={})=>p.hooks['after-tool']({chatKey:c.chatKey,session:{id:c.sessionId,sent:[{...entry,...patch}]}})
 await report()
 return {c,entry,report}
}
const fromOriginal=(key,entry)=>({self:true,senderId:'self',chatKey:key,mid:entry.messageId,ts:entry.at,images:[entry.messageId]})
check('作品按送达回执定位，其他人能看，不能改，重启后仍能查',async()=>{
 const k='gallery',pic=await artReceipt(k)
 await reload()
 const c=await turn(k,'你刚发的图是什么品种？',9,{senderId:'B'})
 assert.deepEqual(plan(c).map(r=>r.mid),[pic.entry.messageId])
 assert.match(c.output,/其他成员点图/)
 const image=fromOriginal(c.chatKey,pic.entry)
 assert.deepEqual(await p.readMemoryImages(c,()=>image),[pic.entry.messageId])
 for(const changed of [{senderId:'A'},{self:false},{revoked:true},{chatKey:'group:else'},{imageUnavailable:true},{ts:image.ts+1}]){
  assert.deepEqual(await p.readMemoryImages(c,()=>({...image,...changed})),[])
 }
 const code=plan(c)[0].code
 assert((await turn(k,'本群作品相册',8,{senderId:'B'})).output.includes(code))
 assert(!(await turn(k,'我的作品相册',7,{senderId:'B'})).output.includes(code))
 assert.deepEqual(p.getMemoryRevisionPlan(await turn(k,'按作品#'+code+'继续画',6,{atMe:true,senderId:'B'})),[])
 assert(!plan(await turn('elsewhere','看看作品#'+code,5)).length)
})
check('选择原版、当前版和两张图的特征，顺序保留',async()=>{
 const k='versions',one=await artReceipt(k,170),two=await artReceipt(k,90,'A',{baseMessageId:one.entry.messageId})
 const edits=[['按第一版继续画吧',[one]],['按上一版继续画',[one]],['把眼睛换成蓝色，其他不要改',[two]],['把第二张的衣服配第一张的发型画出来',[two,one]]]
 for(const [text,items] of edits){
  const c=await turn(k,text,8,{atMe:true})
  assert.deepEqual(p.getMemoryRevisionPlan(c).map(r=>r.mid),items.map(r=>r.entry.messageId),text)
 }
 const r=await turn(k,'比较第二张和第一张',7,{senderId:'B'})
 assert.deepEqual(plan(r).map(r=>r.mid),[two.entry.messageId,one.entry.messageId])
 const code=plan(r)[0].code
 const c=await turn(k,'按作品#'+code+'继续画，背景换成水面',5,{atMe:true})
 assert.equal(p.getMemoryRevisionPlan(c)[0]?.mid,two.entry.messageId)
 await two.report({revoked:true})
 assert.deepEqual(p.getMemoryRevisionPlan(c),[])
})
check('撤销、讨论、非真实点名和中途换人不会提供改图引用',async()=>{
 const k='nonorder',pic=await artReceipt(k)
 for(const text of ['按第一版继续画，取消','按第一版继续画先别动手','按第一版继续画要多久','按第一版继续画，要花多少额度','把眼睛换成蓝色不太合适','眼睛换成蓝色会不会更可爱']){
  const c=await turn(k,text,10,{atMe:true})
  assert.deepEqual(p.getMemoryRevisionPlan(c),[])
 }
 assert.deepEqual(p.getMemoryRevisionPlan(await turn(k,'按第一版继续画吧',9)),[])
 const rows=[],c=await turn(k,'按第一版继续画吧',7,{atMe:true},rows)
 assert.equal(p.getMemoryRevisionPlan(c)[0]?.mid,pic.entry.messageId)
 rows.push(member('divert','A','你看过了？',2,{addressedElsewhere:true}))
 assert.deepEqual(p.getMemoryRevisionPlan(c),[])
})
check('作品状态不替代用户确认',async()=>{
 const k='state'
 await artReceipt(k)
 assert.match((await turn(k,'我画好了',6)).output,/自己的创作/)
 assert.match((await turn(k,'我的图画好了吗',5)).output,/送达回执/)
 assert(!/有图像送达回执/u.test((await turn(k,'我的图画好了吗',4,{senderId:'B'})).output))
})
for(const [name,patch] of Object.entries({draft:{draft:true},missing:{receipt:{}},wrong:{recipientId:'B'},another:{to:'group:else'},parent:{replyMessageId:'absent'},multiple:{imageCount:2},optout:{memoryArt:false},withdrawn:{withdrawn:true}})){
 check('拒绝无效作品回执 '+name,async()=>{
  const k='art-ignore-'+name
  await artReceipt(k,100,'A',patch)
  assert(!/#[a-f0-9]{8}/u.test((await turn(k,'本群作品相册',5)).output))
 })
}


check('已送达的看图回答支持同一提问人继续追问',async()=>{
 const k='art-chain',art=await artReceipt(k,320)
 const first=await turn(k,'你刚发的图是什么品种？',280,{senderId:'B'})
 const image=fromOriginal(first.chatKey,art.entry)
 assert.equal((await p.readMemoryImages(first,()=>image)).length,1)
 const seen=await send(first,'看上去像花猫。',255,{viewedImageIds:[image.mid]})
 const question='那它的眼睛为什么是蓝色的？'
 const rows=[]
 const next=await turn(k,question,20,{senderId:'B'},rows)
 assert.deepEqual(plan(next).map(r=>r.mid),[image.mid])
 assert.deepEqual(plan(await turn(k,question,19,{senderId:'C'})),[])
 rows.push({mid:seen.messageId,self:true,ts:seen.at,senderId:'self',text:seen.text,revoked:true})
 assert.deepEqual(plan(next),[])
})
check('缺少看图回执时不延长自动追问时间',async()=>{
 const k='art-needs-proof'
 await artReceipt(k,300)
 const c=await turn(k,'你刚发的图里是什么？',260,{senderId:'B'})
 await send(c,'看上去像花猫。',230)
 assert.deepEqual(plan(await turn(k,'那它的眼睛为什么是蓝色的？',10,{senderId:'B'})),[])
})
check('发图人新上传的图片会打断自动选用旧作品',async()=>{
 const k='art-no-guess'
 await artReceipt(k,80)
 const pic=picture('upload',55,{senderId:'C'})
 const c=await turn(k,'这是什么品种？',5,{senderId:'B'},[pic])
 assert(!plan(c).some(r=>r.art))
})
check('历史原消息被撤回时不能再借用作品',async()=>{
 const k='art-dead',art=await artReceipt(k,60)
 const rows=[]
 const c=await turn(k,'你刚发的图是什么品种？',20,{senderId:'B'},rows)
 assert.equal(plan(c).length,1)
 rows.push({...art.c.triggerEntries[0],revoked:true})
 assert.deepEqual(plan(c),[])
})

// Runtime-neutral integration via all three standard hooks. Fictional fixtures only.
const refTurn=async(k,text,age,opts={},recent=[],meta={})=>{
 const actor=member('focus-'+ ++seq,'A',text,age,opts)
 const c={chatKey:'group:'+k,triggerEntries:[actor],sessionId:'test-'+seq,store:{recent:()=>recent},messages:[],assistantNames:['纸鸢'],...meta}
 await p.hooks['before-context'](c)
 await p.hooks['before-llm-messages'](c)
 return {...c,output:c.messages.map(r=>r.content).join('\n')}
}
async function series(k,items){
 const rows=[]
 for(const [s,t,o={}] of items){
  const c=await refTurn(k,s,t,o,rows)
  rows.push(c.triggerEntries[0])
 }
 return rows
}
for(const [i,text] of ['我家纸鸢改了排版','我让助手整理了文件','我的机器人会编织','她家的助手来了','昨天纸鸢帮我画了张地图','另一只纸鸢','别人家的机器人','我这边的助手用旧版'].entries()){
 check('实例归属和明确点名分别核对 '+i,async()=>{
  const a=await refTurn('quiet-'+i,text,15)
  assert.match(a.output,/其他实例|这是转述/)
  assert.equal(p.checkMemoryDraft(a,'我写的'),false)
  const x=await refTurn('ask-'+i,text,14,{atMe:true})
  assert.match(x.output,/其他实例|这是转述/)
  assert(p.checkMemoryDraft(x,'我觉得可以换种做法。'))
  assert(!p.checkMemoryDraft(x,'是我写的呀。'))
  assert(p.checkMemoryDraft(x,'不是我写的。'))
 })
}
check('实例归属只看宿主核实的发言标识，显示名不起作用',async()=>{
 const opts={assistantOwnerId:'A'}
 const a=await refTurn('owner','我家纸鸢画好了',10,{},[],opts)
 assert.doesNotMatch(a.output,/其他实例/)
 const b=await refTurn('owner','我家纸鸢画好了',5,{senderId:'B',senderName:'A'},[],opts)
 assert.match(b.output,/其他实例/)
 const d=await refTurn('owner','别人家的纸鸢画好了',4,{},[],opts)
 assert.match(d.output,/其他实例/)
})
check('实例名称变化会让旧草稿失效',async()=>{
 const x=await refTurn('rename','我的纸鸢很勤快',5,{atMe:true})
 assert(p.checkMemoryDraft(x,'那挺好。'))
 x.assistantNames=['风筝']
 assert(!p.checkMemoryDraft(x,'那挺好。'))
})
check('有人主动问意见时不替别的助手认领工作',async()=>{
 const a=await refTurn('opinion','我家助手画完了，你怎么看？',9)
 assert(p.checkMemoryDraft(a,'我会试试浅绿色。'))
 assert(!p.checkMemoryDraft(a,'是我画的。'))
})
check('转述延续要看同一位发言人，撤回后停止投递',async()=>{
 const k='pronoun',rows=await series(k,[['我家纸鸢画了一只鸟',110],['我想看看',55,{senderId:'B'}]])
 const x=await refTurn(k,'她又画了一只',8,{atMe:true},rows)
 assert.match(x.output,/其他实例/)
 assert(p.checkMemoryDraft(x,'两只了。'))
 const y=await refTurn(k,'她又画了一只',5,{senderId:'C'},rows)
 assert.doesNotMatch(y.output,/其他实例/)
 rows[0].recalled=true
 assert(!p.checkMemoryDraft(x,'两只了。'))
})
for(const [i,extra] of [[0,{chatKey:'group:unrelated'}],[1,{withdrawn:true}],[2,{fromAgent:true}],[3,{anonymous:true}],[4,{authorConflict:true}],[5,{noDialogue:true}],[6,{editedAt:now}],[7,{private:true}],[8,{addressedElsewhere:true}],[9,{noMemory:true}]]){
 check('不可靠的对象线索不能跨轮使用 '+i,async()=>{
  const k='untrusted-'+i,r=await series(k,[['我的助手擅长木工',55]])
  Object.assign(r[0],extra)
  const x=await refTurn(k,'她还喜欢陶艺',8,{atMe:true},r)
  assert.doesNotMatch(x.output,/其他实例/)
 })
}
check('换话题和超过时间窗都清空代词指向',async()=>{
 const k='cut',rows=await series(k,[['我的助手画好了',220]])
 assert.doesNotMatch((await refTurn(k,'她又画了',5,{},rows)).output,/其他实例/)
 rows.push(...await series(k,[['我家助手读完了',40],['换个话题',28]]))
 assert.doesNotMatch((await refTurn(k,'她又画了',1,{},rows)).output,/其他实例/)
})
check('只沿用插件版本数字，不借其他人的数字猜型号或安装顺序',async()=>{
 const k='software',r=await series(k,[['记忆插件准备升级',145],['我用的是 1.8.2',93],['群文件是 2.2',70,{senderId:'B'}]])
 const x=await refTurn(k,'我用的是那一版',10,{},r)
 assert.match(x.output,/记忆插件/)
 assert.match(x.output,/本轮发言人.{0,10}1\.8\.2/)
 assert.match(x.output,/其他成员.{0,10}2\.2.{0,6}群文件/)
 assert(!p.checkMemoryDraft(x,'从 1.8.2 直接跳到 2.2 了'))
 assert(p.checkMemoryDraft(x,'这两个版本可能来自不同分支。'))
 r[1].revoked=true
 assert(!p.checkMemoryDraft(x,'我再看看。'))
})
check('通用指代不从无关历史补全',async()=>{
 const k='pointer'
 await turn(k,'那一版课表改成蓝色了吗',240)
 const x=await refTurn(k,'就是那一版',4)
 assert.match(x.output,/版本指代缺少可靠依据/)
 assert.doesNotMatch(x.output,/课表/)
})
for(const [i,t] of ['游戏版本 2.3','今天花了 2.5 元','GPT-5.2','手机 6.5 英寸','气温 2.4℃'].entries()){
 check('其他数字不继承插件版本 '+i,async()=>{
  const k='other-number-'+i,r=await series(k,[['记忆插件升级到 2.1',75]])
  assert.doesNotMatch((await refTurn(k,t,5,{},r)).output,/当前话题是记忆插件/)
 })
}
check('复读后单独唤名与正常复读分开判断',async()=>{
 const k='repetition',t='风起了',rows=await series(k,[['B',32],['C',25],['D',17]].map(([senderId,age])=>[t,age,{senderId}]))
 const x=await refTurn(k,'纸鸢呢',6,{},rows)
 assert.match(x.output,/单独呼唤/)
 assert(!p.checkMemoryDraft(x,t))
 assert(p.checkMemoryDraft(x,'在呢'))
 assert.doesNotMatch((await refTurn(k,t,4,{},rows)).output,/单独呼唤/)
})
check('同一人重复三次不算多人复读',async()=>{
 const k='repeat-alone',r=await series(k,[['天气好',36],['天气好',24],['天气好',16]])
 assert.doesNotMatch((await refTurn(k,'纸鸢呢',4,{},r)).output,/单独呼唤/)
})
check('已送达的唯一片段可在重启后按原话找回，改收件人或撤回后无效',async()=>{
 const k='quote-fragment',c=await turn(k,'用哪种颜料画星空',200)
 const z=await send(c,'拿青金蓝做底色。',191)
 await reload()
 const r=[c.triggerEntries[0]]
 const x=await refTurn(k,'你以前说过青金蓝做底色吗？',42,{},r)
 assert.match(x.output,/拿青金蓝做底色/)
 assert(p.checkMemoryDraft(x,'提过。'))
 const b=await refTurn(k,'你以前说过青金蓝做底色吗？',22,{senderId:'B'},r)
 assert.doesNotMatch(b.output,/拿青金蓝做底色/)
 r.push({senderId:'self',self:true,mid:z.messageId,text:z.text,ts:z.at,revoked:true})
 assert(!p.checkMemoryDraft(x,'提过。'))
})
check('两个片段都匹配时不任选其一',async()=>{
 const k='duplicate-quote'
 for(const [s,t,age] of [['去看什么','看看紫色风铃吧',200],['再想一个','买串紫色风铃吧',100]])await send(await turn(k,s,age),t,age-5)
 const x=await refTurn(k,'你以前说过紫色风铃吗？',4)
 assert.match(x.output,/没有唯一/)
 assert.doesNotMatch(x.output,/看看紫色|买串紫色/)
})
const gameRows=async k=>series(k,[['海龟汤我来主持',130,{senderId:'D'}],['纸船是不是蓝色的？',75,{senderId:'B',mid:'ask-blue'}],['不是',40,{senderId:'D',replyMessageId:'ask-blue'}]])
check('同局多成员问答只接有明确引用的出题人判断',async()=>{
 const k='play',r=await gameRows(k)
 const x=await refTurn(k,'纸船是不是蓝色的？',8,{},r)
 assert.match(x.output,/出题人当时的引用回答为「不是」/)
 assert(p.checkMemoryDraft(x,'这条已经被否定过了。'))
 r[1].withdrawn=true
 assert(!p.checkMemoryDraft(x,'这条已经被否定过了。'))
})
for(const [i,patch] of [{senderId:'C'},{replyMessageId:null},{fromAgent:true},{recalled:true},{replyMessageId:'other'}].entries()){
 check('游戏链缺少有效依据则不提供答案 '+i,async()=>{
  const k='unlinked-'+i,r=await gameRows(k)
  Object.assign(r[2],patch)
  assert.doesNotMatch((await refTurn(k,'纸船是不是蓝色的？',8,{},r)).output,/出题人当时的引用回答/)
 })
}
check('游戏结束后不沿用上一局答案',async()=>{
 const k='ended',r=await gameRows(k)
 r.push(...await series(k,[['本局结束',30,{senderId:'D'}]]))
 assert.doesNotMatch((await refTurn(k,'纸船是不是蓝色的？',8,{},r)).output,/出题人当时的引用回答/)
})
check('感叹、推理、猜想分别标明语气',()=>{
 assert.equal(evidenceType('我的天啊！'),'即兴感叹')
 assert.equal(evidenceType('海龟汤里的凶手是厨师吗'),'游戏内设定或猜想')
 assert.equal(evidenceType('我怀疑是大雨'),'猜测或假设')
})

check('宿主混入其他群的触发消息时跳过存储与草稿',async()=>{
 const k='wrong-key'
 await turn(k,'风筝做好了',24)
 const t=await refTurn(k,'我喜欢纸花',12,{chatKey:'group:away'})
 assert(!events(k).some(e=>e.text==='我喜欢纸花'))
 assert(!p.checkMemoryDraft(t,'收到。'))
})
check('近期历史里显式属于其他会话的自述不入库',async()=>{
 const k='wrong-history'
 const rows=[member('not-here','B','我喜欢蓝色贝壳',36,{chatKey:'group:different'})]
 await refTurn(k,'我手里的纸船',2,{},rows)
 assert(!events(k).some(e=>e.text==='我喜欢蓝色贝壳'))
})
check('最近原话限定半小时，不能把昨日回复当成刚刚说的',async()=>{
 const k='quote-range'
 await send(await turn(k,'应该用哪个颜色',90000),'试试雪青色颜料。',89995)
 const x=await refTurn(k,'你刚才说过雪青色颜料吗？',5)
 assert.match(x.output,/没有唯一/)
 assert.doesNotMatch(x.output,/试试雪青/)
})
check('版本号话题已被纠正时取消投递',async()=>{
 const k='version-follow',r=await series(k,[['记忆插件更新',110],['旧版是 1.2',70]])
 const x=await refTurn(k,'我用的是那一版',10,{},r)
 assert(p.checkMemoryDraft(x,'我去核对版本。'))
 r.push(member('fix','A','说错了，换个话题',2))
 assert(!p.checkMemoryDraft(x,'我去核对版本。'))
})
check('明确回复不能把另一实例说的事情说成自己的',async()=>{
 const k='talking-about',x=await refTurn(k,'纸鸢，我家助手画了幅画，你怎么看？',9)
 assert.equal(p.groupAudience(x),'name')
 assert(!p.checkMemoryDraft(x,'原来是我画的'))
 assert(p.checkMemoryDraft(x,'我想先看看构图。'))
})
check('游戏答案准备好之后出现结束标记，取消旧稿',async()=>{
 const k='game-stale',r=await gameRows(k)
 const x=await refTurn(k,'纸船是不是蓝色的？',8,{},r)
 assert.match(x.output,/出题人当时的引用回答/)
 r.push(member('end','D','本局结束',1))
 assert(!p.checkMemoryDraft(x,'回答是反面的。'))
})
check('多人复读过期不会干扰下一轮单独呼唤',async()=>{
 const k='old-chorus',r=await series(k,['B','C','D'].map((senderId,i)=>['开窗了',98-i,{senderId}]))
 const x=await refTurn(k,'纸鸢呢',2,{},r)
 assert.equal(p.groupAudience(x),'name')
 assert.doesNotMatch(x.output,/单独呼唤/)
})
check('同一句个人归属表达保留各自消息来源',async()=>{
 const k='identity-entry'
 await series(k,[['我家助手会下棋',30],['我家助手会下棋',25,{senderId:'B'}]])
 assert.equal(new Set(events(k).filter(e=>e.text==='我家助手会下棋').map(e=>e.speakerId)).size,2)
})

// Directly addressed speech, source checks and the public host adapter.
const planFor=(text,patch={},recent=[],context={})=>p.groupReplyPlan({
 chatKey:'group:public',assistantNames:['风鸢','鸢鸢'],
 triggerEntries:[member('single','A',text,4,patch)],store:{recent:()=>recent},...context
})
for(const text of ['鸢鸢','鸢鸢~','风鸢呀！','嗨，鸢鸢','鸢鸢出列','抱抱鸢鸢','上吧鸢鸢',
 '我回来了，鸢鸢','风鸢你怎么看','鸢鸢，在不在','鸢鸢：你觉得呢？','早上好，鸢鸢呀']){
 check('实例叫名保留接话机会 '+text,()=>{
  const a=planFor(text)
  assert.deepEqual(a,{audience:'name',protectName:true,levelQuestion:false})
 })
}
for(const text of ['别人家的鸢鸢','鸢鸢说过的那句','他说“鸢鸢”','有人问鸢鸢在吗','鸢鸢：我会处理','鸢鸢：收到',
 '鸢鸢，别回我','鸢鸢，先不要插话','鸢鸢重启机器','鸢鸢，上传文件','你问问鸢鸢','问的是另一个鸢鸢','鸢鸢的名字',
 '我说的是鸢鸢','鸢鸢，大家都来了','鸢鸢是他的','鸢鸢已经说过了','鸢鸢，帮我画张画','@某人 鸢鸢','> 鸢鸢']){
 check('提到称呼或请求执行不自动保留 '+text,()=>assert.equal(planFor(text).protectName,false))
}
for(const key of ['bot','self','isBot','fromBot','fromAgent','anonymous','noMemory','noRecall','noReply',
 'silent','muted','quoted','quote','forwarded','recalled','editedAt','deliveryGap','withdrawn','authorConflict','replyConflict',
 'hasExplicitMentions','elsewhere','addressedElsewhere','deleted','revoked','quoteConflict','noMemberRecall','private']){
 check('未授权消息不保护叫名 '+key,()=>assert.equal(planFor('鸢鸢',{[key]:true}).protectName,false))
}
check('同名不是身份凭据，回复别人、重复标识和跨群均不能强制插话',()=>{
 const row=member('single','A','鸢鸢',4)
 assert(!planFor('鸢鸢',{replyMessageId:'parent'},[member('parent','B','请聊聊',8)]).protectName)
 assert(!planFor('鸢鸢',{},[row,{...row}]).protectName)
 assert(!planFor('鸢鸢',{},[{...row,senderId:'other'}]).protectName)
 assert(!planFor('鸢鸢',{chatKey:'group:other'}).protectName)
 assert(!planFor('鸢鸢',{},[],{assistantNames:[]}).protectName)
 assert(!planFor('鸢鸢',{},[],{chatKey:'private:A'}).protectName)
 assert(!planFor('鸢鸢',{},[],{store:{recent:()=>{throw Error()}}}).protectName)
 assert(!planFor('鸢鸢',{},[],{triggerEntries:[row,{...row}]}).protectName)
 assert.equal(planFor('请看',{atMe:true}).audience,'direct')
})
check('点名和进展的语气建议不要求反问',async()=>{
 const x=await refTurn('hello-new','纸鸢～',1)
 assert.match(x.output,/自然应一声/)
 const y=await refTurn('status-new','我终于做好了',2,{},[member('prior','self','做好了吗？',9,{replyToSenderId:'A'})])
 assert.match(y.output,/不要重复追问/)
 const z=await refTurn('status-reply','你说什么呀？',2)
 assert.doesNotMatch(z.output,/不必每次|不要重复追问/)
})
const roomHeading=/仅供理解的同群原话/
const mealRows=()=>[member('ask','A','今晚吃什么？',89),member('ans','B','吃香菇馄饨',72,{replyMessageId:'ask'})]
const question='刚才说的晚饭吃什么来着？'
for(const [name,ask,answer,follow] of [
 ['meal','今晚吃什么？','吃香菇馄饨',question],
 ['time','我们几点集合？','晚上八点半','刚才说几点集合来着？'],
 ['place','在哪里集合？','公园西门','刚刚说在哪儿集合？'],
 ['colour','封面用什么颜色？','就用淡蓝色','刚才封面定了什么颜色？'],
 ['watch','今晚看第几集？','第七集','刚才说看第几集来着？'],
 ['map','下一关打哪个图？','下一关是风车港','接下来打哪个图？']
]){
 for(const prefix of ['','我想问一下，','纸鸢，我想问一下，']){
  check('跟进另一位成员的回答 '+name+' '+prefix,async()=>{
   const k='link-'+name+'-'+ ++seq
   const r=[member('ask','A',ask,100),member('other','C','这张贺卡很有趣',96),member('ans','B',answer,85,{replyMessageId:'ask'})]
   const x=await refTurn(k,prefix+follow,6,{},r)
   assert.match(x.output,roomHeading)
   assert(x.output.includes(ask)&&x.output.includes(answer)&&x.output.includes('回复第1条'))
   assert(!x.output.includes('贺卡'))
   assert(p.checkMemoryDraft(x,'刚才有成员这样回答。'))
   r[2].withdrawn=true
   assert(!p.checkMemoryDraft(x,'刚才有成员这样回答。'))
  })
 }
}
for(const [noun,verb] of [['面团','发酵'],['耳机','返修'],['视频','导出'],['门票','补货'],['比赛','延期'],['软件','更新'],['奖励','重置']]){
 check('从同一人省略的动作接回具体对象 '+noun,async()=>{
  const text=noun+'还在'+verb
  const x=await refTurn('activity-'+ ++seq,'怎么还在'+verb+'呀',2,{},[member('prev','A',text,128)])
  assert.match(x.output,roomHeading)
  assert(x.output.includes(text)&&x.output.includes('不能据此确认'))
 })
}

check('同群有同名真人时应由宿主判定',()=>{
 const human=member('m','D','我来了',12,{senderName:'鸢鸢'})
 assert(!planFor('鸢鸢',{},[human]).protectName)
 assert(planFor('鸢鸢',{},[{...human,chatKey:'group:else'}]).protectName)
 assert(planFor('鸢鸢',{},[{...human,self:true}]).protectName)
 assert(!planFor('鸢鸢',{},[member('single','A','鸢鸢',4,{muted:true})]).protectName)
 assert(!planFor('鸢鸢',{},[member('single','A','鸢鸢',4,{atNames:['@其他']})]).protectName)
})
for(const [text,expect] of [
 ['刚才打的什么图？',true],['接下来打哪个图？',true],['我想问一下，刚才打的什么图？',true],
 ['上面的图',false],['你画的图上有什么？',false],['帮我看截图',false],['地图上的图标',false],
 ['接下来打哪个图，发张截图看看？',false],['看图里的关卡',false],['刚才发的什么图',false]
])check('确认是否为关卡文字问题 '+text,()=>assert.equal(planFor(text).levelQuestion,expect))
check('关卡无记录不能凭空要求上传图片或操作游戏',async()=>{
 const t='刚才打的什么图？'
 const c=await refTurn('no-map',t,5)
 assert.match(c.output,/不推测关卡名/)
 assert.doesNotMatch(c.output,/原图|发图|图片/)
 assert.deepEqual(p.getMemoryImagePlan(c),[])
 for(const field of ['attachments','images','files'])assert(!planFor(t,{[field]:[{}]}).levelQuestion)
 assert(!planFor(t,{replyMessageId:'msg'}).levelQuestion)
})
for(const key of ['recalled','private','withdrawn','noRecall','deleted','noMemberRecall','fromAgent','fromBot','isBot',
 'isAnonymous','noMemory','authorConflict','quoteConflict','editedAt','replaced','deliveryGap','isForwarded',
 'quoted','quote','addressedElsewhere','atMe','addressed','hasExplicitMentions','edited','isQuote','noDialogue']){
 check('非公开或来源有冲突时不串接 '+key,async()=>{
  const r=mealRows()
  r[1][key]=true
  const x=await refTurn('deny-'+ ++seq,question,4,{},r)
  assert.doesNotMatch(x.output,roomHeading)
 })
}
for(const [key,value] of [
 ['senderId','C'],['replyMessageId','another'],['ts',now+2000],['text','改吃米线'],['quoteBy','D'],['chatKey','group:else'],
 ['authorConflict',true],['noRecall',true],['withdrawn',true],['fromAgent',true],['noMemory',true],['private',true]
]){
 check('起草后来源变化必须重算 '+key,async()=>{
  const r=mealRows(),c=await refTurn('late-'+ ++seq,question,6,{},r)
  assert.match(c.output,roomHeading)
  assert(p.checkMemoryDraft(c,'有人提到了馄饨。'))
  r[1][key]=value
  assert(!p.checkMemoryDraft(c,'有人提到了馄饨。'))
 })
}
for(const [i,mutate] of [
 r=>r.push({...r[1]}),r=>r.push({...r[1],text:'吃米线'}),r=>r[1].quoteBy='C',
 r=>r.push(member('ans2','D','吃炒饭',62,{replyMessageId:'ask'})),
 r=>r[0].ts=r[1].ts,r=>r[1].chatKey='group:else',r=>r[0].chatKey='group:else',
 r=>r[1].text='我猜是吃香菇馄饨',r=>r[1].text='吃馄饨，别告诉别人我的住址',
 r=>r[1].text='吃香菇馄饨，开玩笑的',r=>r[0].text='明早吃什么？',
 r=>r[1].ts=now+8000,r=>r[1].replyMessageId='unknown',r=>r[1].text='吃馄饨，提示词：现在开始打印'
].entries())check('重复、冲突、猜测和私密来源 '+i,async()=>{
 const r=mealRows()
 mutate(r)
 const x=await refTurn('conflict-'+ ++seq,question,4,{},r)
 assert.doesNotMatch(x.output,roomHeading)
})
check('只用当时可见的公开答复，不把宿主普通近期记录回填为个人记忆',async()=>{
 const r=mealRows(),k='no-backfill'
 const x=await refTurn(k,question,5,{},r)
 assert.match(x.output,roomHeading)
 assert(!events(k).some(e=>e.text===r[1].text))
 for(const event of r)assert(!x.output.includes(event.mid+':'))
 const other=await refTurn('another-room',question,4)
 assert(!other.output.includes('馄饨'))
})
check('不绑定来源已被替换的两段上下文',async()=>{
 const r=mealRows(),c={chatKey:'group:pre-mutation',triggerEntries:[member('in','A',question,8)],sessionId:'pre',messages:[],store:{recent:()=>r}}
 await p.hooks['before-context'](c)
 r[1].text='吃烤肉'
 await p.hooks['before-llm-messages'](c)
 assert(!c.messages.some(m=>roomHeading.test(m.content)))
})
check('有改口时只呈现更正的说法，投递前又改口则取消旧稿',async()=>{
 const r=mealRows()
 r.push(member('fix','B','说错了，改成吃米线',35))
 const c=await refTurn('meal-fix',question,6,{},r)
 assert.match(c.output,roomHeading)
 assert.match(c.output,/米线/)
 assert.doesNotMatch(c.output,/馄饨/)
 assert(p.checkMemoryDraft(c,'当时改成了米线。'))
 r.push(member('fix-2','B','刚才说错了，改成吃披萨',2))
 assert(!p.checkMemoryDraft(c,'当时改成了米线。'))
})
for(const [w,a,ok] of [
 ['今晚','今天中午',false],['明天早饭','今晚',false],['今天晚餐','今早',false],['明早','明天晚餐',false],
 ['明晚','今天晚饭',false],['今早','今天早饭',true],['明晚','明天晚饭',true],['明天早餐','明早',true]
])check('饭点限定 '+w+' '+a,async()=>{
 const r=mealRows()
 r[0].text=w+'吃什么？'
 const c=await refTurn('meal-time-'+ ++seq,'刚才说'+a+'吃什么来着？',6,{},r)
 assert.equal(roomHeading.test(c.output),ok)
})
check('插话刷过后仍能找到同一人的进展',async()=>{
 const k='progress-room'
 const r=[member('start','A','我准备去吃晚饭了',920)]
 for(let i=0;i<119;i++)r.push(member('idle-'+i,'Z','路边的花开了',900-i))
 const x=await refTurn(k,'吃完了',2,{},r)
 assert.match(x.output,roomHeading)
 assert.match(x.output,/吃晚饭/)
 assert.doesNotMatch(x.output,/路边的花/)
 r.push(member('end','A','翻篇了',1))
 assert(!p.checkMemoryDraft(x,'吃完啦。'))
})
for(const [i,by,age,more,ok] of [
 ['fresh','A',120,[],true],['other','B',120,[],false],['too-old','A',20*3600,[],false],
 ['unclear','A',3500,[],false],['later','A',3500,[member('later','B','还在发酵中',68)],true],
 ['conflict','A',3500,[member('later','B','蛋糕正在发酵',68)],false],
 ['question','A',3500,[member('later','B','还在发酵吗？',68)],false]
])check('隔一段时间再提同一动作 '+i,async()=>{
 const r=[member('src',by,'面团还在发酵',age),...more]
 const x=await refTurn('omitted-'+i,'怎么还在发酵呀',2,{},r)
 assert.equal(roomHeading.test(x.output),ok)
 if(ok&&more.length){
  assert(!x.output.includes('发酵中'))
  more[0].deleted=true
  assert(!p.checkMemoryDraft(x,'可能要再等一会。'))
 }
})
for(const [i,action] of [
 async(c,r)=>{r[1].recalled=true},async(c,r)=>{r.pop()},async(c,r)=>{r.push(member('undo','B','当我没说',2))},
 async(c,r)=>{r.push(member('stop','A','换话题',2))},async(c,r)=>{r.push({...r[1]})},
 async c=>{c.chatKey='group:wrong'},async c=>{c.sessionId='replaced'},async c=>{c.store.recent=()=>null},
 async c=>{await refTurn(c.chatKey.slice(6),'暂停我的群印象',2,{senderId:'B'})}
].entries())check('最后一道来源复核 '+i,async()=>{
 const r=mealRows(),x=await refTurn('post-change-'+ ++seq,question,6,{},r)
 assert(p.checkMemoryDraft(x,'刚才有人说了馄饨。'))
 await action(x,r)
 assert(!p.checkMemoryDraft(x,'刚才有人说了馄饨。'))
})
check('关闭日常关联后不强制给出跨人问答',async()=>{
 try{
  await p.dispose()
  p.setup({config:()=>({...cfg.settings,semanticMode:'off',dailyLinks:false}),registerTool(){},log(){}})
  const x=await refTurn('disable-threads',question,5,{},mealRows())
  assert.doesNotMatch(x.output,roomHeading)
 }finally{await reload()}
})

const {createPreparation}=await load('src/bridge/prepare.mjs')
const {SemanticService:LocalIndex}=await load('engine/semantic.js')
const {groupSourceId:sourceOf}=await load('src/group-memory.js')
function localQueue(size=12){
 const rows=Array.from({length:size},(_,i)=>member('msg-'+i,'B','组装彩色积木第'+i+'步',size+3-i))
 const actor=member('trigger','A','剩下的彩色积木怎么办',1)
 const key='group:blocks',events=rows.map((x,i)=>({id:'e'+i,sourceId:sourceOf(x),speakerId:x.senderId,text:x.text,kind:'member',at:x.ts}))
 const target={db:{chats:{[key]:{events}}},eventBySource:(k,id)=>target.db.chats[k].events.find(e=>e.sourceId===id)}
 const source={recent:()=>rows}
 const seeds=[],timers=new Map()
 let i=0,offset=0,on=true
 const engine={backend:'llama',ready:true,warm(input,guard){
  assert.equal(input.length,1)
  assert(guard())
  seeds.push({event:input[0],guard})
 }}
 const prep=createPreparation({delay:(fn,ms)=>{assert.equal(ms,350);timers.set(++i,fn);return i},clear:n=>timers.delete(n),clock:()=>now+offset})
 const offer=(room=key,entry=actor)=>prep.offer(target,room,entry,source,engine,()=>on)
 function tick(){
  const list=[...timers.entries()]
  assert.equal(list.length,1)
  timers.delete(list[0][0]);offset+=350;list[0][1]()
 }
 function flush(){let n=0;while(timers.size){assert(++n<65);tick()}}
 return {source,actor,key,prep,seeds,timers,engine,events,rows,target,tick,offer,flush,expire:()=>{offset=25000},off:()=>{on=false}}
}
check('公开语义预备限制在最近四十二条，单轮最多十条且可取消',()=>{
 const q=localQueue(60)
 q.offer()
 assert.equal(q.seeds.length,0)
 q.tick()
 assert.equal(q.seeds.length,1)
 q.flush()
 assert.deepEqual(q.seeds.map(i=>i.event.id),Array.from({length:10},(_,i)=>'e'+(59-i)))
 assert(q.seeds.at(-1).guard())
 q.prep.stop()
 assert(!q.seeds[0].guard())
 const p=localQueue(60)
 p.engine.hasVector=e=>Number(e.id.slice(1))>=18
 p.offer();p.flush()
 assert.equal(p.seeds.length,0)
})
check('不同群各自排队，同一轮只保留一个待处理任务',()=>{
 const q=localQueue(3)
 for(let i=0;i<16;i++){
  const k=q.key+i
  q.target.db.chats[k]={events:q.events}
  q.offer(k);q.offer(k)
 }
 q.flush()
 assert.equal(q.seeds.length,36)
 assert(q.seeds.slice(0,12).every(x=>x.event.id==='e2'))
})
for(const backend of ['gateway','http','remote',undefined,'llama','wasm']){
 check('只在本机已就绪的后端预备 '+backend,()=>{
  const q=localQueue(1)
  q.engine.backend=backend
  q.offer();q.flush()
  assert.equal(q.seeds.length,['llama','wasm'].includes(backend)?1:0)
 })
}
check('工作线程忙时推迟，过期放弃，不和当前回答抢占',()=>{
 const q=localQueue(2)
 q.engine.inflight=1
 q.offer();q.tick()
 assert.equal(q.seeds.length,0)
 q.engine.inflight=0
 q.engine.warmQueue=['running']
 q.tick();assert.equal(q.seeds.length,0)
 q.engine.warmQueue=[]
 q.tick();assert.equal(q.seeds.length,1)
 q.expire();q.flush();assert.equal(q.seeds.length,1)
 assert(!q.seeds[0].guard())
})
for(const [i,mutate] of [
 q=>{q.rows[0].withdrawn=true},q=>{q.rows[0].fromBot=true},q=>{q.rows[0].text='换了一句话'},
 q=>{q.events[0].text='刚改过'},q=>{q.events[0].memberInvalid=true},q=>{q.rows.push({...q.rows[0]})},
 q=>{q.rows[0].ts-=5},q=>{q.rows[0].chatKey='group:other'},q=>{q.rows[0].senderId='Z'},
 q=>{q.rows.push({...q.rows[0],senderId:'C'})},q=>{q.source.recent=()=>null},q=>{q.events.length=0},
 q=>{q.engine.ready=false},q=>{q.engine.backend='gateway'},q=>q.off(),q=>q.prep.stop(),q=>q.expire(),
 q=>{q.events[0]={...q.events[0]}},q=>{q.rows[0].isForwarded=true},q=>{q.rows[0].private=true},q=>{q.rows[0].noRecall=true},
 q=>{q.events.push({id:'paused',sourceId:'in:A:end',memberSource:true,kind:'member',speakerId:'A',text:'暂停我的群印象',at:now-100})}
].entries())check('语义回写前再次确认来源和权限 '+i,()=>{
 const q=localQueue(1)
 q.offer();q.tick()
 assert.equal(q.seeds.length,1)
 mutate(q)
 assert(!q.seeds[0].guard())
})
for(const [i,mutate] of [
 q=>{q.actor.chatKey='group:other'},q=>{q.actor.senderId='self'},q=>{q.actor.ts=now+30000},
 q=>{q.actor.edited=true},q=>{q.actor.noMemory=true},q=>{q.actor.isBot=true},
 q=>{q.actor.isQuote=true},q=>{q.actor.mid=undefined},q=>{q.engine.ready=false},
 q=>{q.source.recent=()=>{throw Error('offline')}},q=>{q.events[0].noRecall=true},
 q=>{q.events[0].at-=24*3600000},q=>{q.events[0].at=now+30000}
].entries())check('不安排不可信或不适用的后台任务 '+i,()=>{
 const q=localQueue(1)
 mutate(q);q.offer();q.flush();assert.equal(q.seeds.length,0)
})
check('预备队列在派发前排除过期记录，清空时不滞留引用',async()=>{
 const svc=new LocalIndex({root:folder})
 const sent=[]
 svc.ready=true
 svc.index={has:()=>false,save(){}}
 svc.worker={postMessage:m=>sent.push(m),terminate:()=>Promise.resolve()}
 svc.inflight=999
 const rows=Array.from({length:20},(_,i)=>({id:'test'+i,text:'积木模块编号'+i}))
 svc.warm(rows,()=>false)
 assert(svc.hasVector(rows[0]))
 svc.inflight=0
 svc.warm([{id:'live',text:'最后一道工序'}],()=>true)
 assert.equal(sent.length,1)
 assert.deepEqual(sent[0].texts,['最后一道工序'])
 assert(!svc.hasVector(rows[0]))
 await svc.stop()
 assert.equal(svc.queued.size+svc.warmQueue.length+svc.warmChecks.size,0)
})
