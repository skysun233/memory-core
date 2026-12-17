import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStore} from './src/store.js';
import {memberStory,pairedMoment} from './src/shared-moments.js';
import {retrieveMemory} from './src/retrieval.js';

test('只陈述本人经历，不把群友独自完成的作品说成共同完成',()=>{
 const story='我终于画完了月光森林水彩画。';
 assert(memberStory(story));
 for(const text of ['他画了水彩画。','我想要画了送人。','我终于画完了，这是秘密。','我终于做完了医院检查。'])assert(!memberStory(text));
 const db=new MemoryStore(),now=Date.now();
 const key='group:222';
 db.add(key,{at:now-86400000,who:'阿白',speakerId:'11',text:story,memberStory:true});
 const ask=(query,speakerId='11')=>retrieveMemory(db,key,query,{speakerId,now,mode:'ambient'});
 const q='今天又看到月光森林水彩画了！';
 assert.match(ask(q).prompt||'',/群友本人说过/);
 assert(!ask(q,'22').moment);
 assert(!ask('今天又看到很多画了。').moment);
 assert(!ask('我现在很难过，'+q).moment);
 assert(!ask('别再提以前的事情，'+q).moment);
});

test('跨轮取名核验原消息、助手原话、发言人和撤回',()=>{
 const db=new MemoryStore(),key='group:888',now=Date.now(),at=now-86400000;
 const request='帮我给蓝鲸纸船取个名字吧。',reply='就叫星沙号吧。';
 assert(pairedMoment(request,reply));
 assert(!pairedMoment(request,'我现在没法取名。'));
 const parent=db.add(key,{at,who:'同名',speakerId:'1',text:request,sourceId:'a',sharedMoment:true});
 const sent=db.addSelf(key,{at:at+10,text:reply,recipientId:'1',replyTo:parent.id,tags:['来源:已发送']});
 parent.pairedMoment=sent.id;
 const ask=(q,id='1',extra={})=>retrieveMemory(db,key,q,{now,speakerId:id,mode:'ambient',...extra});
 const q='雨后门口的水洼都能漂东西了！';
 assert.match(ask(q).prompt||'',/星沙号/);
 assert.match(ask('你上次给蓝鲸纸船取的名字叫什么？').prompt||'',/星沙号/);
 assert(!ask(q,'2').moment);
 assert(!ask(q,'1',{excludeSourceIds:['a']}).moment);
 sent.text='伪造的名字';assert(!ask(q).moment);
 sent.text=reply;sent.removed=true;assert(!ask(q).moment);
});

test('真实钩子连续多轮，定向前缀和撤回处理',async t=>{
 const mod=await import('./index.js?linked-smoke');
 const save=MemoryStore.prototype.flush;
 MemoryStore.prototype.flush=()=>true;
 const clock=Date.now;let now=clock()-8*86400000;
 Date.now=()=>now;
 t.after(async()=>{await mod.dispose();Date.now=clock;MemoryStore.prototype.flush=save});
 mod.setup({config:()=>({semanticMode:'off'}),log(){}});
 const chatKey='group:1212121';
 const ask=(id,senderId,text)=>{
   const ctx={chatKey,sessionId:id,messages:[],triggerEntries:[{text:'@小羽 '+text,atMe:true,atNames:['@小羽'],senderId,senderName:'同名',ts:now,mid:id}]};
   mod.hooks['before-context'](ctx);mod.hooks['before-llm-messages'](ctx);
   return ctx.messages[0]?.content||'';
 };
 ask('a','1','帮我给蓝鲸纸船取个名字吧。');
 ask('b','2','帮我给小猫取个名字。');
 const send=(id,text,revoked=false)=>mod.hooks['after-tool']({chatKey,session:{id,sent:[{type:'text',text,revoked}]}});
 send('b','就叫云朵吧。');send('a','就叫星沙号吧。');
 now+=7*86400000;
 const q='雨后门口的水洼都能漂东西了！';
 assert.doesNotMatch(ask('c','2',q),/星沙号/);
 assert.match(ask('d','1',q),/星沙号/);
 assert.doesNotMatch(ask('e','1',q),/星沙号/);
 send('a','就叫星沙号吧。',true);now+=8*86400000;
 assert.doesNotMatch(ask('f','1',q),/星沙号/);
});

test('群成员旧话题可以跟进，但不冒充共同经历或破坏拒绝',()=>{
 const db=new MemoryStore(),key='group:358',now=Date.now();
 const a=db.add(key,{at:now-86400000,who:'甲',speakerId:'1',text:'帮我看看这个木雕小狐狸尾巴怎么上色',directedTopic:true});
 const ask=(query,speakerId='1')=>retrieveMemory(db,key,query,{now,speakerId,mode:'ambient'});
 const q='今天又看到木雕小狐狸尾巴上色了！';
 assert.equal(ask(q).moment?.id,a.id);
 assert.match(ask(q).prompt,/不能断言/);
 assert(!ask(q,'2').prompt);
 assert(!ask('听说'+q).prompt);
 assert(!ask('我现在很难过，'+q).prompt);
 assert(!ask('别提以前，'+q).prompt);
});

test('含蓄自忆用同句动作和时长找回原话，并检查归属、撤回与矛盾',()=>{
  const db=new MemoryStore(), now=Date.now(), key='group:712';
  const add=(speakerId, reply, ago)=>{
    const at=now-ago;
    const parent=db.add(key,{at,text:'大厅里还要排一会儿',speakerId,who:'同名',sourceId:'in:'+speakerId+':'+ago});
    return db.addSelf(key,{at:at+5,text:reply,recipientId:speakerId,replyTo:parent.id,
      sourceId:'out:'+speakerId+':'+ago,tags:['来源:已发送']});
  };
  const q='你到底准备陪我等多久啊';
  const ask=(speakerId='1', text=q)=>retrieveMemory(db,key,text,{speakerId,now,mode:'ambient'});
  const expected=add('1','快排到了，这半小时我陪你等。',2000);
  const other=add('2','还有十分钟，我再过来。',1900);
  const negated=add('1','接下来一小时我不能陪你等。',1600);
  assert.ok(ask().used.includes(expected));
  assert.ok(!ask().used.includes(negated));
  assert.ok(!ask('2').used.includes(expected));
  assert.ok(!ask('2').used.includes(other));
  assert.ok(!ask('1','我现在想静静，你到底准备陪我等多久啊').used.includes(expected));
  const conflict=add('1','这十分钟我陪你等。',1500);
  assert.ok(!ask().used.includes(expected));
  assert.ok(!ask().used.includes(conflict));
  conflict.removed=true;
  assert.ok(ask().used.includes(expected));
  expected.removed=true;
  assert.ok(!ask().used.includes(expected));
});
