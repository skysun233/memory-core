import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {sentStatus} from './src/trial-evidence.js';
const time=n=>Date.parse('2026-01-10T12:00:00+08:00')+n*86400000;
for(const group of [false,true])test((group?'群聊':'私聊')+' 当前与历史饮品、临时意愿和截止轮次',async()=>{
 const {bench:b}=await import('./index.js?drink='+group);
 const add=(n,user,at,id='123')=>assert((group?b.ingestGroup:b.ingest)({time:time(at),turn:n,user,senderId:id,senderName:'小白'}).ok);
 add(1,'我最喜欢喝红茶。',0);
 add(2,'我改喝乌龙了。',60);
 add(3,'我今天想喝奶茶。',61);
 if(group)add(4,'我最喜欢喝咖啡。',62,'234');
 const ask=(q,c=group?4:3,id='123')=>(group?b.retrieveGroup(q,time(130),c,id):b.retrieve(q,time(130),c)).prompt;
 assert.match(ask('我现在喜欢喝什么？'),/乌龙/);
 assert.doesNotMatch(ask('我现在喜欢喝什么？'),/红茶|奶茶|咖啡/);
 assert.match(ask('我以前喜欢喝什么？'),/红茶/);
 assert.match(ask('我3月喜欢喝什么？'),/乌龙/);
 assert.match(ask('我三月份喜欢喝什么？'),/乌龙/);
 assert.match(ask('我现在喜欢喝什么？',1),/红茶/);
 if(group){
   assert.equal(ask('小白喜欢喝什么？'),'');
   assert.equal(ask('我喜欢喝什么？',4,'小白'),'');
 }
 const turn=group?5:4;
 add(turn,'我现在已经不喝茶了。',120);
 assert.match(ask('我现在喜欢喝什么茶？',turn),/不喝茶/);
 assert.doesNotMatch(ask('我现在喜欢喝什么茶？',turn),/乌龙|红茶/);
});
test('同名、引用与付款归属',async()=>{
 const {bench:b}=await import('./index.js?progress');
 const add=(turn,user,senderId='123',more={})=>assert(b.ingestGroup({turn,time:time(turn),user,senderId,senderName:'小白',...more}).ok);
 add(1,'我准备画封面');add(2,'我画完封面了','234');
 add(3,'> 我画完封面了\n还在等消息');
 add(4,'我画完封面了\n还没呢','123',{quote:{text:'我画完封面了'}});
 add(5,'车票的钱我先垫，之后AA。','234');
 const ask=(q,id='123')=>b.retrieveGroup(q,time(7),5,id);
 assert.deepEqual(ask('我画完封面了吗？').used_turns,[1]);
 assert.deepEqual(ask('我画完封面了吗？','234').used_turns,[2]);
 assert.equal(ask('小白画完封面了吗？').prompt,'');
 assert.deepEqual(ask('车票钱谁先垫的？').used_turns,[5]);
});
test('回执匹配、延迟送达、撤回与诊断快照',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'trial-'));
 for(const f of ['index.js','src','data/dict.txt'])fs.cpSync(fileURLToPath(new URL(f,import.meta.url)),path.join(root,f),{recursive:true});
 const p=await import(pathToFileURL(path.join(root,'index.js')).href);
 t.after(()=>{p.dispose();fs.rmSync(root,{recursive:true,force:true})});
 const setup=()=>p.setup({config:()=>({semanticMode:'off',memoryDiagnostics:true}),log(){}});
 setup();
 const chatKey='group:2378';
 let count=0;
 function speak(text,senderId='123'){
   const sessionId=String(++count),messages=[];
   const ctx={chatKey,sessionId,triggerEntries:[{ts:Date.now()-10,text,senderId,mid:sessionId}],messages};
   p.hooks['before-context'](ctx);p.hooks['before-llm-messages'](ctx);
   return messages[0]?.content||'';
 }
 speak('发我一下蓝图');
 const e={type:'text',text:'蓝图文件明天给你',messageId:'a',draft:true};
 const sent=[e,{type:'text',failed:true,text:'失败内容'}];
 const send=()=>p.hooks['after-tool']({chatKey,session:{id:'1',sent}});
 const query='你发了蓝图吗？';
 send();assert.equal(speak(query),'');
 e.draft=false;send();assert.match(speak(query),/未核实送达/);
 e.receipt={status:'delivered',messageId:'b'};
 assert.equal(sentStatus(e),'发送');
 e.receipt.messageId='a';send();assert.match(speak(query),/确认该文本送达/);
 assert.equal(speak(query,'234'),'');
 p.dispose();
 const file=path.join(root,'data','memory-trial.json');
 const snapshot=fs.readFileSync(file,'utf8');
 assert.doesNotMatch(snapshot,/蓝图|失败内容|2378/);
 assert.match(snapshot,/已加入提示/);
 const rows=JSON.parse(snapshot).rows;
 const ref=rows.find(x=>x.stage==='自忆写入').ref;
 assert(ref && rows.some(x=>x.stage==='注入' && x.ref===ref));
 assert(rows.some(x=>x.stage==='落盘' && x.state==='保存成功'));
 setup();assert.match(speak(query),/确认该文本送达/);
 e.revoked=true;send();assert.equal(speak(query),'');
});

test('诊断面板只渲染受限快照，拒绝超大文件',async()=>{
 const vm=await import('node:vm');
 const nodes=new Map(),html=fs.readFileSync(new URL('./viz.html',import.meta.url),'utf8');
 const get=id=>{
   assert(html.includes('id="'+id+'"'));
   if(!nodes.has(id))nodes.set(id,{replaceChildren(){this.children=[]},append(li){this.children.push(li)}});
   return nodes.get(id);
 };
 vm.runInNewContext(fs.readFileSync(new URL('./trial.js',import.meta.url),'utf8'),{
   document:{getElementById:get,createElement:()=>({})}
 });
 const file=get('trial-file');
 const snap={version:1,updated:Date.now(),ready:true,rows:[{stage:'检索',ref:'abcd',evidence:1,vectors:2,inferred:1,ms:46}]};
 file.files=[{size:80,text:async()=>JSON.stringify(snap)}];
 await file.onchange();
 assert.match(get('trial-rows').children[0].textContent,/证据 1 条.*abcd/);
 file.files=[{size:80000}];
 await file.onchange();
 assert.match(get('trial-state').textContent,/无法读取/);
});
test('运动设施开放不代表本人取得进步',async t=>{
 const {findMoment}=await import('./src/shared-moments.js');
 const {setSemanticProvider}=await import('./src/semantic-bridge.js');
 t.after(()=>setSemanticProvider(null));
 const now=Date.now(),event={id:'swim',speakerId:'a',at:now-86400000,sharedMoment:true,text:'咱俩一起练了游泳换气。'};
 setSemanticProvider(()=>({backend:'llama',vectorCandidates:()=>[{event,score:.95}]}));
 assert.equal(findMoment([event],'今天又看到泳池终于放水了',{now,speakerId:'a',group:true}),null);
});

test('群聊实时写入不会把两位同名成员的本人进度折叠成复读',async()=>{
 const {MemoryStore}=await import('./src/store.js');
 const s=new MemoryStore(),chat='group:199';
 const add=speakerId=>s.add(chat,{speakerId,who:'小白',text:'我已经画完封面了。',at:Date.now(),sourceId:'src'+speakerId});
 const first=add('1'),second=add('2');
 assert.notEqual(first.id,second.id);
 assert.equal(second.speakerId,'2');
});
