import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MemoryStore } from './src/store.js';
import { retrieveMemory } from './src/retrieval.js';
import { extractLedger, mergeLedger } from './src/ledger.js';

test('陌生称呼跟随动作和金额，不能用旁句的人补空位', () => {
  const read = text => extractLedger(text, 1).map(e => [e.party,e.amount,e.direction]);
  assert.deepEqual(read('小李在旁边，我借给阿强两百元，表姐先帮我垫了八十块。'),
    [['阿强',200,'lend'],['表姐',80,'owe']]);
  assert.deepEqual(read('昨天我欠阿晴80元，Alex找我借了100块。'), [['阿晴',80,'owe'],['Alex',100,'lend']]);
  for (const text of ['我借给阿强五十本书','听说阿强找我借了50块','我没借给阿强50元','如果我欠表姐50元','阿强来了，我借给他50块','我欠阿强50吗？','阿强借给表姐50元']) {
    assert.deepEqual(read(text), [], text);
  }
});
test('双向同额债务按还款方向匹配，助手复述不入账', () => {
  const ledger = mergeLedger([],extractLedger('我欠阿强80元。我借给阿强80元。',1));
  mergeLedger(ledger,extractLedger('阿强还我80元',2));
  assert(!ledger[0].settlement);
  assert(ledger[1].settlement);
  const store = new MemoryStore();
  store.addSelf('private:12345',{text:'我欠阿强80元'});
  assert.equal(store.db.chats['private:12345'].ledger.length,0);
});
test('核验已发原话，排除被遗忘、未来、被篡改的内容', () => {
  const store = new MemoryStore(), key='private:12345';
  const sent = store.addSelf(key,{at:100,turn:2,text:'我会帮你找回蓝色风筝。',tags:['来源:已发送']});
  const ask = (cutoffTurn=2) => retrieveMemory(store,key,'你上次答应过我什么？',{now:200,cutoffTurn}).prompt;
  assert.equal(ask(1),null);
  assert.match(ask(),/蓝色风筝/);
  const original = sent.text;
  sent.text='我答应你带来月亮。';
  assert.equal(ask(),null);
  sent.text=original;
  store.forget(key,'风筝');
  assert.equal(ask(),null);
});
test('宿主发送回执只归当轮群成员，失败、撤回、多人及跨群消息不引用',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'memory3-'));
  for(const name of ['src','index.js','data/dict.txt']) fs.cpSync(fileURLToPath(new URL(name,import.meta.url)),path.join(root,name),{recursive:true});
  const plugin=await import(pathToFileURL(path.join(root,'index.js')).href);
  t.after(()=>{plugin.dispose();fs.rmSync(root,{recursive:true,force:true})});
  const setup=()=>plugin.setup({config:()=>({semanticMode:'off'}),log(){}});
  setup();
  const key='group:12345';
  const entry=(senderId,text='下午去吗')=>({senderId,text,ts:Date.now()-50});
  const trigger=(sessionId,triggerEntries,chatKey=key)=>{
    const messages=[];
    plugin.hooks['before-llm-messages']({sessionId,triggerEntries,chatKey,messages});
    return messages[0]?.content||'';
  };
  const send=(id,sent)=>plugin.hooks['after-tool']({chatKey:key,session:{id,sent:sent.map(e=>({type:'text',...e}))}});
  trigger('a',[entry('123')]);
  send('a',[{text:'我会带蓝色风筝。'},{text:'错误消息',ok:false},{text:'撤回内容',recalled:true},{text:'其他群',to:'group:99776'}]);
  trigger('b',[entry('123'),entry('456')]);
  send('b',[{text:'多人发言'}]);
  plugin.dispose();
  setup();
  const ask=(who,chatKey)=>trigger('ask',[entry(who,'你上次跟我说了什么？')],chatKey);
  assert.match(ask('123'),/蓝色风筝/);
  assert.equal(ask('456'),'');
  assert.equal(ask('123','group:99776'),'');
  const chatKey='private:66227', sessionId='private-pair';
  const triggerEntries=[entry('66227','昨天寄走的是冬季画册。')];
  plugin.hooks['before-context']({chatKey,sessionId,triggerEntries});
  await plugin.hooks['before-llm-messages']({chatKey,sessionId,messages:[]});
  plugin.hooks['after-tool']({chatKey,session:{id:sessionId,sent:[{type:'text',text:'一共八箱，留好回执。'}]}});
  plugin.dispose();
  setup();
  const answer=trigger('private-ask',[entry('66227','你之前说冬季画册有几箱来着？')],chatKey);
  assert.match(answer,/助手：一共八箱/);
  assert.doesNotMatch(answer,/昨天寄走的是/);
});

test('昵称句尾不是名字，复述与旧称不能冒充本人最新约定',()=>{
  const store=new MemoryStore(),key='group:12345';
  const add=(who,text,turn)=>store.add(key,{who,speakerId:who,text,turn,at:turn});
  add('小青','以后叫我Azure就行。',1);
  add('阿蓝','我的朋友叫Azure。',2);
  const ask=()=>retrieveMemory(store,key,'谁说以后叫Azure就行？',{speakerId:'小林',now:20});
  assert.deepEqual(ask().used.map(e=>e.turn),[1]);
  add('小青','以后叫我Cloud就行。',3);
  assert.equal(ask().prompt,null);
});

test('只在明确追问历史报时时引用旧时刻',()=>{
  const store=new MemoryStore(),key='private:23456';
  store.addSelf(key,{text:'现在都三点半了。',tags:['来源:已发送'],at:120});
  const ask=q=>retrieveMemory(store,key,q,{mode:'ambient',now:200}).prompt||'';
  assert.match(ask('你当时说几点来着？'),/三点半/);
  assert.doesNotMatch(ask('现在几点了？'),/三点半/);
});

import {matchReply,replyExcerpt} from './src/reply-memory.js';
test('接话核对对象和视角，当前时间、无关话题和转述不带出旧回复',()=>{
  const store=new MemoryStore(),key='private:8877';
  const event=store.addSelf(key,{text:'周末我会陪你去逛玻璃花房，先到南门集合。',tags:['来源:已发送'],at:100});
  const find=(q,overrides={})=>matchReply(store,key,q,{now:200,excludeTexts:[],excludeSourceIds:[],...overrides});
  assert.equal(find('周末你准备怎么陪我逛玻璃花房？')?.event.id,event.id);
  for (const q of ['你觉得玻璃花房适合种玫瑰吗','他说你要带我逛玻璃花房？','现在到底几点了','我刚到家','你想喝茶吗？']) assert.equal(find(q),null,q);
  assert.equal(find('你上次说玻璃花房在哪里集合？',{now:99}),null);
  assert.equal(find('你上次说玻璃花房在哪里集合？',{excludeTexts:[event.text]}),null);
  const text='前情。'.repeat(50)+'如果还在下雨，玻璃花房就不去了。';
  assert.match(replyExcerpt({text},'玻璃花房',30),/如果还在下雨，玻璃花房就不去了/);
});
test('同轮提问只提供线索，返回的必须是助手原话',()=>{
  const store=new MemoryStore(),key='private:6644';
  const user=store.add(key,{text:'我寄出了冬季画册。',at:100,who:'用户'});
  const e=store.addSelf(key,{text:'一共八箱，注意留好凭证。',replyTo:user.id,tags:['来源:已发送'],at:102});
  const result=retrieveMemory(store,key,'你之前说冬季画册有几箱来着？',{now:103,mode:'ambient'});
  assert.deepEqual(result.used.map(x=>x.id),[e.id]);
  assert.match(result.prompt,/助手：一共八箱/);
  assert.doesNotMatch(result.prompt,/我寄出了/);
  store.forget(key,'冬季画册');
  assert.equal(matchReply(store,key,'你之前说冬季画册有几箱来着？',{now:103,excludeTexts:[],excludeSourceIds:[]}),null);
});
test('群聊定向回复不借用另一成员的同话题回复',()=>{
  const store=new MemoryStore(),key='group:6488';
  for(const [recipientId,where] of [['a','东门'],['b','西门']]) store.addSelf(key,{text:'玻璃花房集合地点是'+where,tags:['来源:已发送'],recipientId,at:110});
  const ask=speakerId=>retrieveMemory(store,key,'你上次说玻璃花房集合地点在哪里？',{speakerId,now:120}).prompt||'';
  assert.match(ask('a'),/东门/);
  assert.doesNotMatch(ask('a'),/西门/);
  assert.doesNotMatch(ask('c'),/东门|西门/);
});

test('用户反馈采纳建议时支持无问号接话，不把旁人的相似建议算成助手说过',()=>{
  const store=new MemoryStore(),key='private:5533';
  const sent=store.addSelf(key,{text:'你可以试试番茄计时法，先专注十分钟。',tags:['来源:已发送'],at:110});
  const ask=q=>matchReply(store,key,q,{now:120});
  assert.equal(ask('按你说的试了番茄计时法，确实管用！')?.event.id,sent.id);
  assert.equal(ask('朋友推荐的番茄计时法确实好用'),null);
  assert.equal(ask('按你说的试了，确实管用！'),null);
});
