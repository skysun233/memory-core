import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseGroupJoin,hasReliableGroupRecall,hooks,setup,dispose} from './index.js';
import {MemoryStore} from './src/store.js';

test('只抽一次，静音或基准为零时不启动加成',()=>{
  const ctx={chatKey:'group:demo'};
  const never=()=>assert.fail('不应抽签');
  assert.equal(chooseGroupJoin(ctx,{random:never}),'skip');
  assert.equal(chooseGroupJoin(ctx,{eligible:true,baseChance:0,random:never}),'skip');
  assert.equal(chooseGroupJoin({chatKey:'private:demo'},{eligible:true,random:never}),'skip');
  let calls=0,ordinary=0;
  for(let i=0;i<10000;i++){
    const mode=chooseGroupJoin(ctx,{eligible:true,random:()=>{calls++;return i/10000}});
    if(mode==='ordinary')ordinary++;
    else assert.equal(mode,'skip');
  }
  assert.equal(calls,10000);
  assert.equal(ordinary,1000);
});

test('预检不消耗记忆，接话前重新核对群、成员、来源和撤回',async()=>{
  const clock=Date.now,flush=MemoryStore.prototype.flush;
  let t=Date.parse('2026-01-10T09:00:00Z'),seq=0,store;
  Date.now=()=>t;
  MemoryStore.prototype.flush=function(){store=this;return true};
  function receive(text,chatKey='group:demo',extra={}){
    const id=String(++seq);
    const entry={text,mid:id,senderId:'a',senderName:'同名',ts:t,...extra};
    const ctx={chatKey,sessionId:'turn'+id,triggerEntries:[entry]};
    hooks['before-context'](ctx);
    return {...ctx,senderId:entry.senderId,mid:entry.mid,text};
  }
  async function inject(ctx) {
    const messages=[];
    await hooks['before-llm-messages']({...ctx,messages,proactive:true,requireRecall:true});
    return messages.map(m=>m.content).join('');
  }
  try{
    setup({config:()=>({semanticMode:'off'}),log(){}});
    receive('我还在加班');
    t+=3600000;
    const c=receive('终于下班了');
    const before=JSON.stringify(store.db);
    const choose=roll=>chooseGroupJoin(c,{eligible:true,random:()=>roll});
    assert.equal(choose(.0999),'ordinary');
    assert.equal(choose(.10),'recall');
    assert.equal(choose(.1499),'recall');
    assert.equal(choose(.15),'skip');
    assert.equal(JSON.stringify(store.db),before);
    for(const wrong of [{chatKey:'group:other'},{senderId:'b'},{mid:'wrong'},{sessionId:'other'},{text:'不同内容'}]){
      assert.equal(hasReliableGroupRecall({...c,...wrong}),false);
    }
    assert.match(await inject(c),/本人近况/);
    assert.equal(hasReliableGroupRecall(c),false);
    assert.equal(await inject(c),'');
    const group='group:next';
    const previous=receive('我还在上课',group);
    t+=3600000;
    const end=receive('我下课了',group);
    assert(hasReliableGroupRecall(end));
    receive('',group,{mid:previous.mid,recalled:true});
    assert.equal(hasReliableGroupRecall(end),false);
    assert.equal(await inject(end),'');
  }finally{
    await dispose();
    MemoryStore.prototype.flush=flush;
    Date.now=clock;
  }
});
