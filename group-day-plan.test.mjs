
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore } from './src/store.js';
import { retrieveMemory } from './src/retrieval.js';

test('当天与昨天的个人任务按成员 ID 和时间取证，最近改口优先',()=>{
  process.env.TZ='Asia/Shanghai';
  const db=new MemoryStore();
  const key='group:daily-plan', morning=Date.parse('2026-12-14T09:00:00+08:00'), afternoon=morning+6*3600000;
  let sequence=0;
  const add=(speakerId,text,at=morning)=>{
    const turn=++sequence;
    return db.add(key,{speakerId,who:speakerId==='c'?'小林':'小白',at,text,turn,sourceId:'in:'+speakerId+':'+turn});
  };
  const yesterday=add('a','我今天的主要任务是更新部署文档。',morning-86400000);
  const first=add('a','我今天主要是写代码。');
  const other=add('b','我今天主要是配置服务器。');
  add('c','我今天的任务是清点设备。');
  add('c','小白说他今天主要是练习吉他。');
  add('a','今天我主要写小说才怪。',morning+6);
  const ask=(speakerId,q,cutoffTurn,now=afternoon+60000)=>retrieveMemory(db,key,q,{speakerId,now,cutoffTurn,mode:'ambient'});
  assert.deepEqual(ask('a','我今天主要忙什么来着？').used,[first]);
  assert.deepEqual(ask('b','我今天主要忙什么来着？').used,[other]);
  assert.deepEqual(ask('c','小白今天主要忙什么来着？').used,[]);
  assert.deepEqual(ask('a','小林今天的主要任务是什么？').used.map(x=>x.speakerId),['c']);
  assert.deepEqual(ask('a','我昨天的主要任务是什么？').used,[yesterday]);
  assert.deepEqual(ask('a','我今天的代码还没写完。').used,[first]);
  assert.deepEqual(ask('b','我今天的代码还没写完。').used,[]);
  assert.deepEqual(ask('a','今天风挺大。').used,[]);
  const changed=add('a','计划改了，今天改成补单元测试。',afternoon);
  assert.deepEqual(ask('a','我今天的主要任务是什么？').used,[changed]);
  assert.deepEqual(ask('a','我今天上午的主要任务是什么？').used,[first]);
  assert.deepEqual(ask('a','我今天的主要任务是什么？',first.turn).used,[first]);
  const cancelled=add('a','我今天的主要任务取消了。',afternoon+10);
  const stopped=ask('a','我今天还有什么任务？');
  assert.deepEqual(stopped.used,[cancelled]);
  assert.match(stopped.prompt,/取消/);
  assert.deepEqual(ask('a','我今天的主要任务是什么？',null,afternoon+86400000).used,[]);
});

test('任务只在宿主记录里时，按日期、来源和成员补捞，撤回后停止引用',async t=>{
  const {hooks,setup,dispose}=await import('./index.js?task-archive');
  const flush=MemoryStore.prototype.flush, clock=Date.now;
  MemoryStore.prototype.flush=()=>true;
  const now=Date.parse('2026-12-14T15:00:00+08:00');
  Date.now=()=>now;
  t.after(async()=>{await dispose();MemoryStore.prototype.flush=flush;Date.now=clock});
  setup({config:()=>({chatTimezone:'Asia/Shanghai',semanticMode:'off'}),log(){}});
  const chatKey='group:1710001';
  const morning={senderId:'101',senderName:'同名',ts:now-6*3600000,mid:'1000',id:1,text:'我今天主要是写代码。'};
  const other={...morning,senderId:'201',mid:'1001',id:2,text:'我今天主要是部署服务器。'};
  const history=[morning,other,...Array.from({length:2400},(_,i)=>({
    senderId:'331',senderName:'群友',ts:now-(2400-i)*6000,mid:String(3000+i),id:3+i,text:'然后呢'
  }))];
  const store={recent(_, {limit,offset=0}){const end=Math.max(0,history.length-offset);return history.slice(Math.max(0,end-limit),end)}};
  let turn=0;
  const ask=(id='101')=>{
    const sessionId=String(++turn),messages=[];
    const ctx={chatKey,store,sessionId,messages,triggerEntries:[{ts:now,mid:sessionId,senderId:id,senderName:'同名',text:'我今天主要忙什么来着？'}]};
    hooks['before-context'](ctx);hooks['before-llm-messages'](ctx);
    return messages[0]?.content||'';
  };
  assert.match(ask(),/写代码/);
  assert.doesNotMatch(ask(),/部署服务器/);
  assert.match(ask('201'),/部署服务器/);
  morning.recalled=true;
  morning.text='';
  assert.doesNotMatch(ask(),/写代码/);
});
