import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {conversationAdvice,interaction,mediaRef} from './src/continuity.js';
import {MemoryStore} from './src/store.js';
import {retrieveMemory} from './src/retrieval.js';
import './src/health.js';

async function fixture(t) {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'memory-continuity-'));
  for(const file of ['index.js','src','data/dict.txt'])fs.cpSync(fileURLToPath(new URL(file,import.meta.url)),path.join(folder,file),{recursive:true});
  const p=await import(pathToFileURL(path.join(folder,'index.js')));
  t.after(()=>{p.dispose();fs.rmSync(folder,{recursive:true,force:true})});
  const setup=()=>p.setup({config:()=>({semanticMode:'off',dailyQuota:10000}),log(){}});
  setup();
  let n=0;
  const k='group:888';
  const read=()=>JSON.parse(fs.readFileSync(path.join(folder,'data/memory-core.json'),'utf8'));
  function turn(senderId,text,extra={},chatKey=k) {
    const id='m'+(++n);
    const m={senderId,senderName:'同名',ts:Date.now()-60000+n,mid:id,text,atMe:true,...extra};
    const ctx={chatKey,sessionId:id,triggerEntries:[m],messages:[]};
    p.hooks['before-context'](ctx);
    p.hooks['before-llm-messages'](ctx);
    return {id,prompt:ctx.messages[0]?.content||'',send:(...sent)=>p.hooks['after-tool']({chatKey,session:{id,sent:sent.map(x=>({type:'text',...x}))}})};
  }
  return {k,turn,read,hooks:p.hooks,restart(){p.dispose();setup()}};
}
test('配置回放期间宿主替换发言者或消息编号，放弃绑定旧触发者',async t=>{
  const {hooks,k,read}=await fixture(t);
  for(const [sessionId,senderId,mid] of [['m1','22','a'],['m2','11','b']]){
    const ctx={chatKey:k,sessionId,messages:[],triggerEntries:[{text:'你好呀',senderId:'11',mid:'a',ts:Date.now()-100}]};
    hooks['before-context'](ctx);
    ctx.triggerEntries=[{text:'你好呀',senderId,mid,ts:Date.now()}];
    hooks['before-llm-messages'](ctx);
    hooks['after-tool']({chatKey:k,session:{id:sessionId,sent:[{type:'text',text:'回给谁呢',messageId:'out'}]}});
    assert(!read().chats[k].events.some(e=>e.kind==='self'));
  }
});
test('承诺完成须另有同群、同人、同消息的宿主确认，旧回执不能覆盖新状态',async t=>{
  const {turn,k,read}=await fixture(t);
  const a=turn('11','帮我整理一下表格吧');
  const s={type:'text',text:'我会帮你整理表格',at:Date.now()-5000,messageId:'p1'};
  const receipt={verified:true,chatKey:k,recipientId:'11',messageId:'p1',actionId:'run1',at:Date.now()-100,status:'completed'};
  a.send(s);
  for(const wrong of [{chatKey:'group:other'},{recipientId:'22'},{messageId:'p2'},{verified:false}]){
    a.send({...s,actionReceipt:{...receipt,...wrong}});
    assert(!read().chats[k].events.find(e=>e.kind==='self').execution);
  }
  a.send({...s,actionReceipt:receipt});
  a.send({...s,actionReceipt:{...receipt,status:'failed',at:receipt.at-1}});
  assert.match(turn('11','你答应我的事完成了吗？').prompt,/执行回执，状态为已完成/);
  assert.doesNotMatch(turn('22','你答应我的事完成了吗？').prompt,/整理表格/);
});
test('私聊自忆核验原话中的时间、度量与用户半句，不能把用户猜测当成答复',()=>{
  const key='private:888',s=new MemoryStore(),now=Date.now();
  const add=(text,reply)=>{
    const m=s.add(key,{at:now-2000,who:'甲',text});
    s.addSelf(key,{at:now-1000,text:reply,replyTo:m.id,tags:['来源:已发送']});
  };
  add('猫咪栗子刚从秤上下来','四公斤，称好啦。');
  add('昨晚看到流星时刚到山顶','三点一刻，记下来了。');
  add('我猜有七公斤','我也不清楚。');
  const recall=q=>retrieveMemory(s,key,q,{now}).prompt||'';
  assert.match(recall('你上次说栗子多重来着？'),/四公斤/);
  assert.match(recall('你上次说流星是几点来着？'),/三点一刻/);
});
test('群内并发倒序回复与跨会话误投，问承诺不冒充完成',async t=>{
  const {turn,read,k,restart}=await fixture(t);
  const a=turn('11','帮我写一份报告吧'),b=turn('22','帮我画个封面',{replyMessageId:'opener'});
  b.send({text:'我明天给你画封面',messageId:'b',recipientId:'22'});
  a.send({text:'我明天给你写报告',messageId:'a',recipientId:'11'});
  turn('11','你好').send({text:'错人',recipientId:'22'},{text:'错消息',replyMessageId:'none'},{text:'错群',to:'group:777'});
  const out=read().chats[k].events.filter(e=>e.kind==='self');
  assert.equal(out.length,2);
  assert.equal(out[0].triggerSourceId,'in:22:'+b.id);
  assert.equal(out[0].quotedMessageId,'opener');
  assert.equal(out[1].triggerSourceId,'in:11:'+a.id);
  restart();
  const answer=turn('11','你答应过我什么？').prompt;
  assert.match(answer,/写报告/);assert.match(answer,/履行情况/);assert.doesNotMatch(answer,/封面/);
  assert.doesNotMatch(turn('11','你答应过我什么？',{},'group:777').prompt,/写报告/);
});
test('待确认、内部文本、失败和重试，撤回后不再召回',async t=>{
  const {turn,read,k}=await fixture(t);
  const a=turn('11','明天能帮我带一把伞吗？');
  const sent={messageId:'p',text:'我明天给你带雨伞'};
  for(const status of ['unknown','draft','pending','timeout','error'])a.send({...sent,status});
  assert(!read().chats[k].events.some(e=>e.kind==='self'));
  a.send(sent,{text:'<think>不对外</think>'},{text:'内部',internal:true});
  a.send(sent);
  assert.equal(read().chats[k].events.filter(e=>e.kind==='self').length,1);
  a.send({...sent,revoked:true});a.send(sent);
  assert(!read().chats[k].events.some(e=>e.kind==='self'&&!e.removed));
  assert.doesNotMatch(turn('11','你答应我什么？').prompt,/雨伞/);
});
test('纯图与表情不编造文本，不保存图片或地址，媒体可查重、撤回和重载',async t=>{
  const {turn,read,k,restart}=await fixture(t);
  const attachment={kind:'image',bytes:new Uint8Array([6,5,4]),url:'https://notstored.invalid/image'};
  const a=turn('11',undefined,{attachment});
  a.send({type:'sticker',messageId:'st1'},{text:'收到啦',messageId:'t1'});
  const db=read(),chat=db.chats[k];
  assert.equal(chat.sentMedia[0].triggerSourceId,'in:11:'+a.id);
  assert.equal(chat.events.find(e=>e.kind==='self').triggerSourceId,'in:11:'+a.id);
  assert.equal(chat.events.filter(e=>e.kind==='self').length,1);
  assert(!JSON.stringify(db).includes('notstored'));
  restart();
  for(const [id,key] of [['22',k],['11','group:999']])
    assert(!turn(id,'这张以前发过吗？',{attachment},key).prompt.includes('相同文件'));
  assert.match(turn('11','这张以前发过吗？',{attachment}).prompt,/相同文件/);
  turn('11','',{mid:a.id,recalled:true});
  assert(!read().chats[k].mediaRefs.some(x=>x.sourceId==='in:11:'+a.id));
  assert(!mediaRef(k,{mid:'xx',ts:Date.now(),senderId:'11',noMemory:true,attachment}));
});
test('多人小互动按发起者区分，重名不猜，撤回不提',async t=>{
  const {turn}=await fixture(t);
  const a=turn('11','我给你掖了掖被角',{senderName:'青禾'});
  turn('22','我摸了摸你的头',{senderName:'星河'});
  assert.match(turn('33','那天是谁给你掖被角？').prompt,/青禾/);
  assert.match(turn('33','谁摸了摸你的头？').prompt,/星河/);
  turn('44','我去看风景',{senderName:'青禾'});
  assert.doesNotMatch(turn('33','那天是谁给你掖被角？').prompt,/青禾/);
  turn('11','',{mid:a.id,recalled:true});
  assert.doesNotMatch(turn('11','我给你掖被角了吗？').prompt,/表达了/);
  for(const text of ['我没有给你掖被角','我给你掖被角了吗？','听说他摸了你的头','我明天给你掖被角'])
    assert(!interaction({senderId:'11',mid:1,atMe:true},text));
});
test('主动接话尊重他人对话、冷却与拒绝',()=>{
  const m={senderId:'A',text:'刚才好像又见过'};
  const allow=(more,opts={})=>conversationAdvice({...m,...more},{proactive:true,...opts}).allow;
  assert(!allow({mentions:['B']}));assert(!allow({quote:{fromSelf:false}}));
  assert(!allow({text:'不想聊',atMe:true}));assert(!allow({text:'好难受'}));
  assert(!allow({},{recentReplies:[{at:Date.now(),recipientId:'A'}]}));
  assert(allow({atMe:true}));assert(allow({},{recentReplies:[{at:Date.now(),recipientId:'B'}]}));
});
test('计划跨天，明确的取消和改口只更新同一个人',()=>{
  const key='group:42',s=new MemoryStore(),day=Date.parse('2026-12-14T09:00:00+08:00');
  const add=(id,text,at)=>s.add(key,{text,at,speakerId:id,who:id,sourceId:'in:'+id+':'+at});
  const ask=(now,q)=>retrieveMemory(s,key,q,{now,speakerId:'a'}).prompt||'';
  add('a','我今天主要是写代码',day);
  add('a','今天的任务临时取消了',day+5*3600000);
  add('a','我明天准备继续写代码',day+10*3600000);
  add('b','我明天主要是游泳',day+11*3600000);
  assert.match(ask(day+11*3600000,'我今天主要做什么？'),/取消/);
  assert.match(ask(day+11*3600000,'我明天主要做什么？'),/继续写代码/);
  assert.match(ask(day+86400000,'我今天主要做什么？'),/继续写代码/);
  add('a','我今天改成看书',day+86400000);
  assert.match(ask(day+86400001,'我今天主要做什么？'),/看书/);
});
test('私聊日期按本人原话核对，改期后不把别人的时间填进来',()=>{
  const s=new MemoryStore(),key='private:11',now=Date.parse('2026-12-02T16:00:00+08:00');
  for(const [i,text] of ['我补休定在12月4日','我的补休改到12月6日','同事补休定在12月7日'].entries())
    s.add(key,{text,at:now-1000+i,who:'用户'});
  const answer=retrieveMemory(s,key,'我补休那天是几号？',{mode:'ambient',now}).prompt;
  assert.match(answer,/12月6日/);assert.doesNotMatch(answer,/12月[47]日/);
});
test('健康扫描只返回计数并保留原始数据',()=>{
  const db={chats:{'private:a':{events:[{id:'p',text:'不可见'}]},'group:a':{events:[
    {id:'a',speakerId:'a',sourceId:'in:a:1'},{id:'b',kind:'self',recipientId:'b',replyTo:'a'},
    {id:'c',kind:'self',replyTo:'p'},{id:'d',kind:'self',replyTo:'missing'},{id:'e',revoked:true}
  ]}}};
  const before=JSON.stringify(db),r=globalThis.memoryHealth(db);
  assert.equal(r.counts.scope,1);assert.equal(r.counts.conflict,1);assert.equal(r.counts.broken,1);
  assert.equal(r.counts.revoked,1);assert.equal(JSON.stringify(db),before);assert(!JSON.stringify(r).includes('不可见'));
});
