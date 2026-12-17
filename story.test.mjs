import test from 'node:test';
import assert from 'node:assert/strict';
import {quietNow} from './src/relationship-bridge.js';
const now=Date.now(),time=n=>now+n*1000;
test('群聊只承认同成员、有效回执 ID 的明确回复，回放截止轮生效',async()=>{
 const {bench:b}=await import('./index.js?storyGroup');
 function add(turn,user,extra={}){
   assert.ok(b.ingestGroup({time:time(turn),turn,user,senderId:'a',senderName:'同名',...extra}).ok);
 }
 const ask=(id='a',cut=8)=>b.retrieveGroup('回忆我们的故事',time(10),cut,id);
 add(1,'帮我整理一下',{assistant:'照片按时间排好了。',assistantMessageId:'m1'});
 add(2,'谢谢你帮我整理照片',{replyMessageId:'m1'});
 add(3,'我们一起完成了海报',{replyMessageId:'m1',senderId:'b'});
 add(4,'我们一起完成了拼图',{atMe:true});
 add(5,'我们一起完成了练习',{replyMessageId:'m1',quoted:true});
 add(6,'我们一起完成了明信片',{replyMessageId:'m1',replyConflict:true});
 assert.match(ask().prompt,/整理照片/);
 assert.deepEqual(ask().used_turns,[1,2]);
 assert.doesNotMatch(ask().prompt,/海报|拼图|练习|明信片/);
 assert.deepEqual(ask('b').used_turns,[]);
 assert.deepEqual(ask('a',1).used_turns,[]);
 add(7,'再试一次',{assistant:'两条同号',assistantMessageId:'m1'});
 assert.deepEqual(ask().used_turns,[]);
});
test('私聊区分约定和做完，情绪、临时偏好和玩笑不覆盖原偏好',async()=>{
 const {bench:b}=await import('./index.js?storyPrivate');
 const texts=['我最喜欢喝红茶。','我喜欢喝咖啡才怪','我今天心情不好，我喜欢喝奶茶','我们约好明天一起画画','我们一起完成了油画吗？','我们一起完成了海报才怪'];
 texts.forEach((user,i)=>b.ingest({time:time(i),turn:i+1,user}));
 const ask=q=>b.retrieve(q,time(10),6);
 assert.match(ask('回忆 我们的历史').prompt,/约定 · 画画/);
 assert.deepEqual(ask('回忆 我们的历史').used_turns,[4]);
 assert.match(ask('我现在喜欢喝什么？').prompt,/红茶/);
 assert.doesNotMatch(ask('我现在喜欢喝什么？').prompt,/奶茶|咖啡/);
 for(const q of ['我想静静','不要再提这个','我心情不好，画画又失败了']){
   assert.ok(quietNow(q));assert.equal(b.retrieve(q,time(10),6,{mode:'ambient'}).prompt,'');
 }
});

import {MemoryStore} from './src/store.js';
import {storyRecall} from './src/relationship-bridge.js';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

test('短时情绪只看已发的助手自述，拒绝他人、撤回、引用和过期',()=>{
 const db=new MemoryStore(),key='group:g';
 const send=(text,age,id='a')=>db.addSelf(key,{text,recipientId:id,at:now-age,tags:['来源:已发送']});
 const query=(opts={})=>storyRecall(db,key,'你心情怎么样？',{now,speakerId:'a',botMoodEnabled:true,...opts});
 send('我很开心。',10800000);
 send('我很难过。',600,'b');
 send('她说我很开心。',500);
 assert.equal(query(),undefined);
 const e=send('我有点紧张。',400);
 assert.equal(query({botMoodEnabled:false}),undefined);
 assert.match(query().prompt,/紧张/);
 assert.match(query({now:now+3600000}).prompt,/已淡化/);
 e.removed=true;
 assert.equal(query(),undefined);
});

test('真实钩子链路：迟到的发送 ID、同日去重、重启、好感度与撤回',async t=>{
 const root=fs.mkdtempSync(path.join(fileURLToPath(new URL('.',import.meta.url)),'story-'));
 for(const f of ['index.js','src','data/dict.txt'])fs.cpSync(fileURLToPath(new URL(f,import.meta.url)),path.join(root,f),{recursive:true});
 const plugin=await import(pathToFileURL(path.join(root,'index.js')).href);
 t.after(()=>{plugin.dispose();fs.rmSync(root,{recursive:true,force:true})});
 const setup=()=>plugin.setup({config:()=>({semanticMode:'off',affinityEnabled:true,botMoodEnabled:true}),log(){}});
 setup();
 const chatKey='group:3478';
 let i=0;
 function speak(text,extra={}){
   const sessionId=String(++i),messages=[];
   const ctx={chatKey,sessionId,triggerEntries:[{ts:now-10000+i*100,text,senderId:'123',mid:sessionId,...extra}],messages};
   plugin.hooks['before-context'](ctx);plugin.hooks['before-llm-messages'](ctx);
   return messages[0]?.content||'';
 }
 speak('帮我改个图');
 const sent=[{type:'text',text:'我很开心。',at:now-9850}];
 const flush=()=>plugin.hooks['after-tool']({chatKey,session:{id:'1',sent}});
 flush();sent[0].messageId='m1';flush();
 speak('谢谢你帮我整理照片',{replyMessageId:'m1'});
 speak('我们一起完成了相册',{replyMessageId:'m1'});
 assert.match(speak('回忆 我们的故事'),/整理照片/);
 assert.match(speak('你对我的好感度是多少？'),/10\/100/);
 assert.match(speak('你心情怎么样？'),/开心/);
 assert.doesNotMatch(speak('回忆 我们的故事',{senderId:'456'}),/整理照片/);
 plugin.dispose();setup();
 assert.match(speak('回忆我们的故事'),/相册/);
 speak('',{recalled:true,mid:'2'});
 assert.doesNotMatch(speak('回忆我们的故事'),/整理照片/);
 sent[0].recalled=true;flush();
 assert.doesNotMatch(speak('回忆我们的故事'),/相册/);
 assert.doesNotMatch(speak('你对我的好感度是多少？'),/10\/100/);
});

test('情绪原话保留但不参与检索或派生账本',()=>{
 const store=new MemoryStore(),key='private:23456';
 const e=store.add(key,{at:now,text:'我借给阿强100元，开个玩笑',tags:['仅当轮:uncertain']});
 assert.ok(store.db.chats[key].events.includes(e));
 assert.deepEqual(store.eventsForChat(key,{now}),[]);
 assert.deepEqual(store.db.chats[key].ledger,[]);
});
