import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {threadRecall} from './src/thread-recall.js';
import {retrieveMemory} from './src/retrieval.js';
import {setSemanticProvider} from './src/semantic-bridge.js';
import {MemoryStore} from './src/store.js';
import {hooks,setup,dispose} from './index.js';

const day=86400000, now=Date.parse('2026-12-18T16:00:00+08:00'),group='group:practice',pm='private:12345';
function person(id,text,days=7,actor='a'){
  return {id,at:now-days*day,speakerId:actor,text,who:'小雨',tags:[],kind:'statement',sourceId:'in:'+actor+':'+id};
}
function bot(parent,text){
  return {id:'b'+parent.id,kind:'self',who:'self',recipientId:parent.speakerId,replyTo:parent.id,
    triggerSourceId:parent.sourceId,sourceId:'out:'+parent.id,deliveryId:'d'+parent.id,
    text,verified:'sha256:'+createHash('sha256').update(text).digest('hex'),at:parent.at+1000,tags:['来源:已发送']};
}
const ask=(events,q,extra={},key=group)=>threadRecall({db:{chats:{[key]:{events}}}},key,q,{now,mode:'ambient',speakerId:'a',...extra});
const a=person('1','我下周要上台演讲，我有点紧张。'),r=bot(a,'先对着镜子练习几遍，别急。');
const achievement='我终于敢拿起话筒讲完这段了！';
test('跨话题进展只取本人与助手对应的那段对话',()=>{
  const b=person('2',a.text,3,'b'),other=bot(b,'可以先在教室试一次。');
  assert.deepEqual(ask([b,other,r,a],achievement).used,[a,r]);
  assert.equal(ask([a,r],achievement).moment,r);
  assert.deepEqual(ask([a,r],achievement,{},pm).used,[a,r]);
  const s=new MemoryStore();s.ensureChat(group,now).events=[a,r];
  assert.deepEqual(retrieveMemory(s,group,achievement,{now,mode:'ambient',speakerId:'a'}).used,[a,r]);
});
test('话题边界独立，提到其他事不能解除原话题的拒绝',()=>{
  const declined=person('n','别再提演讲这件事了。',3);
  const unrelated=person('s','现在可以再提吉他的事了',2);
  assert(!ask([a,r,declined,unrelated],achievement)?.prompt);
  assert(ask([a,r,person('x','别再提吉他的事了',3)],achievement)?.prompt);
  assert(!ask([a,r],'后来我说过我今天去了书店。')?.prompt);
});
test('说话人与情绪主体区分，测量的是当时的表达',()=>{
  const expression=globalThis.MemoryLayers.expressed;
  for(const text of ['我同事面试很紧张','我朋友面试后，心里很紧张','她收到礼物好开心','听说他今天特别开心','你是不是很紧张？'])assert(!expression(text));
  for(const text of ['我讲完之后，终于松了口气。','这回我不怕了','我现在没那么紧张了'])assert(expression(text));
});
test('同名、撤回、篡改、过期、身份冲突和歧义都不能拼接',()=>{
  for(const pair of [[a],[r],[{...a,revoked:true},r],[{...a,layerWithdrawn:true},r],
    [a,{...r,text:'编的'}],[a,{...r,recipientId:'b'}],[a,{...r,triggerSourceId:'in:a:2'}],
    [{...a,tags:['仅当轮:moment']},r],[a,{...r,archived:true}],[a,{...r,at:now+day}],
    [a,r,person('c','上台演讲的事取消了',2)],[a,r,person('d','别再提我上台演讲的事',3)],
    [a,r,person('e','别再提以前的事情',5)]]){
    assert(!ask(pair,achievement)?.prompt);
  }
  const another=person('h','我上次演讲很害怕。',3);
  assert(!ask([a,r,another,bot(another,'先练习发声。')],achievement)?.prompt);
  for(const opts of [{unsafeLayer:true},{allowStory:false},{speakerId:'b'},{excludeSourceIds:[a.sourceId]},
    {maxChars:16},{replyMessageId:'x'},{excludeTexts:[r.text]}])assert(!ask([a,r],achievement,opts)?.prompt);
});
test('进展误触、近期重复提示与撤回后的恢复',()=>{
  for(const q of ['我朋友终于敢拿起话筒讲完了','我明天准备拿起话筒讲完','我终于买了个话筒','我终于看到同学拿起话筒讲完了','我今天好烦，终于拿起话筒讲完了','我终于能进泳池了，泳池放水了']){
    assert(!ask([a,r],q)?.prompt);
  }
  assert(!ask([a,{...r,momentShownAt:now-day}],achievement)?.prompt);
  assert(ask([a,r,person('3','不要再提以前的事',4),person('4','可以再提以前的事了',2)],achievement)?.prompt);
});
test('情绪时间线区分起初、好转和同名转述，不推断当前感受',()=>{
  const old=person('o','准备面试时我特别紧张。',9);
  const later=person('l','面试结束后，我终于松了口气。',1);
  const others=[person('n','我面试后很失落。',3,'b'),person('x','我同事面试很高兴。',3),person('y','听说他面试很紧张。',2)];
  const q='之前我面试时的心情有什么变化？';
  const first=ask([later,...others,old],q);
  assert.deepEqual(first.used,[old,later]);
  assert.match(first.prompt,/不把过去/);
  assert.deepEqual(ask([old,later],q,{now:now-2*day}).used,[old]);
  assert(!ask(others,q)?.prompt);
});
test('混合叙述只在私聊追问时作为不确定背景，绝不参与主动联想',()=>{
  const mixed=person('m','她对调岗很担心，我陪她把新岗位的资料理了一遍。');
  const query='之前提到调岗时我的感受如何？';
  const r=ask([mixed],query,{},pm);
  assert.match(r.prompt,/情绪主体未确认/);
  assert.match(r.prompt,/不要把其他人的情绪归给提问者/);
  assert(!r.moment);
  assert(!ask([mixed],query)?.prompt);
  assert(!ask([{...mixed,tags:['仅当轮:moment']}],query,{},pm)?.prompt);
  assert(!ask([mixed,bot(mixed,'慢慢来，别急。')],'我调岗终于放心了！',{},pm)?.prompt);
});
test('同一成员多个话题同时好转时只回顾点名话题',()=>{
  const v=person('v','我准备口试时心里没底。',21);
  const w=person('w','我口试结束了，终于踏实了。',4);
  const unrelated=person('u','我复习笔试很紧张。',5);
  assert.deepEqual(ask([v,w,unrelated],'我之前口试时的情绪有什么变化？',{},pm).used,[v,w]);
});
test('私聊跨轮只接确定话题，保持旧账号别名读取与截止轮限制',()=>{
  const messages=[person('x','这回我练的是口琴。',10),person('y','我改用长笛。',6),person('z','口琴演出很顺利。',1)];
  messages.forEach((e,i)=>e.turn=i+1);
  const s=new MemoryStore();s.ensureChat(pm,now).events=messages;
  s.db.chats['private:web_12345_bot_abc']=s.db.chats[pm];delete s.db.chats[pm];
  const q='我之前几次提到口琴，都说过什么？';
  assert.deepEqual(retrieveMemory(s,pm,q,{now,mode:'ambient'}).used,[messages[0],messages[2]]);
  assert.deepEqual(retrieveMemory(s,pm,q,{now,mode:'ambient',cutoffTurn:2}).used,[messages[0]]);
});
test('私聊接回实际答复，不能把相邻的别件事补成自己的回复',()=>{
  const q='我之前说到演讲时你是怎么安慰我的？';
  const wrong=bot(person('z','我练琴总是练不好。'),'每天练琴一刻钟。');
  assert.deepEqual(ask([a,wrong,r],q,{},pm).used,[a,r]);
  assert(!ask([a,wrong],q,{},pm)?.prompt);
  assert(!ask([a,{...r,verified:null}],q,{},pm)?.prompt);
});
test('私聊语义联想需要双方分数，缺一侧或模型失败则不推断',()=>{
  const q='我终于敢独自面对全场了！';
  try{
    for(const mode of ['partial','error','full']){
      setSemanticProvider(()=>({backend:'llama',vectorCandidates(pool){
        if(mode==='error')throw Error('unavailable');
        return pool.slice(0,mode==='partial'?1:2).map(event=>({event,score:.81}));
      }}));
      assert.equal(!!ask([a,r],q,{},pm)?.prompt,mode==='full');
    }
  }finally{setSemanticProvider(null)}
});
test('宿主实际接话，旧事仅在注入后进入冷却',async()=>{
  const oldFlush=MemoryStore.prototype.flush,oldClock=Date.now;
  let time=now-7*day,seq=0;
  Date.now=()=>time;
  MemoryStore.prototype.flush=()=>true;
  const message=async text=>{
    const id='s'+ ++seq;
    const ctx={chatKey:group,sessionId:id,triggerEntries:[{mid:id,senderId:'a',senderName:'小雨',ts:time,text}],messages:[]};
    hooks['before-context'](ctx);await hooks['before-llm-messages'](ctx);
    return ctx.messages.map(m=>m.content).join('');
  };
  try{
    setup({config:()=>({semanticMode:'off'}),log(){}});
    await message(a.text);
    hooks['after-tool']({chatKey:group,session:{id:'s1',sent:[{type:'text',recipientId:'a',messageId:'out1',text:r.text,at:time+1000}]}});
    time=now;
    assert((await message(achievement)).includes(r.text));
    time+=3000;
    assert(!(await message(achievement)).includes(r.text));
  }finally{await dispose();MemoryStore.prototype.flush=oldFlush;Date.now=oldClock}
});
