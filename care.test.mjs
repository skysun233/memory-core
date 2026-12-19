import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStore} from './src/store.js';
import {retrieveMemory} from './src/retrieval.js';
import {setup,dispose,hooks} from './index.js';

const day=86400000, now=Date.parse('2026-12-20T14:00:00+08:00');
const group='group:care',pm='private:12345';
const question='我明天就要面试了。';
function create(key=group,text='我下周面试，心里有点紧张。',advice='可以先练一遍自我介绍。'){
  const store=new MemoryStore();let n=0;
  function say(text,d=8,id='a',extra={}){
    const e=store.add(key,{text,who:'同名',speakerId:id,at:now-d*day,weight:2,
      kind:'statement',sourceId:'in:'+id+':'+ ++n,preserveImportedSource:true});
    Object.assign(e,extra);
    return e;
  }
  function answer(e,msg=advice){
    const r=store.addSelf(key,{text:msg,at:e.at+4000,sourceId:'out:'+ ++n,recipientId:e.speakerId,
      replyTo:e.id,tags:['来源:已发送']});
    r.deliveryId='d'+n;r.triggerSourceId=e.sourceId;
    return r;
  }
  const old=say(text),bot=answer(old);
  const ask=(q=question,options={})=>retrieveMemory(store,key,q,{mode:'ambient',speakerId:'a',now,...options});
  return {store,say,answer,old,bot,ask};
}
test('临近、练习、等待与再次紧张，提示只谈当前，不复述旧事',()=>{
  for(const key of [pm,group]){
    const {ask,old,bot,store}=create(key);
    const before=JSON.stringify(store.db);
    for(const [text,pattern] of [[question,/鼓励/],['我还在等面试结果。',/不要追问结果/],
      ['我又开始准备面试了。',/努力/],['我的面试就在明天，我有点紧张。',/此刻的紧张/]]){
      const r=ask(text);
      assert.equal(r.thread,'care',text);
      assert.deepEqual(r.used,[old,bot]);
      assert.equal(r.moment,bot);
      assert.match(r.prompt,pattern);
      assert(!r.prompt.includes(old.text)&&!r.prompt.includes(bot.text));
    }
    assert.equal(JSON.stringify(store.db),before);
    assert(!ask(question,{maxChars:15}).prompt);
  }
});
test('跨话题联想要有旧活动和共同细节，旁人的举动和同名物品不算',()=>{
  const q='我明天就要拿起话筒上台了！';
  const src='我准备演讲时有点紧张。';
  const {ask}=create(group,src,'可以先握着话筒练一遍。');
  assert.equal(ask(q).thread,'care');
  assert(!create(group,src,'可以先练个开场。').ask(q).prompt);
  assert(!ask('我明天就要买话筒了。').prompt);
  assert(!ask('我朋友明天就要拿起话筒上台了！').prompt);
  assert.equal(create().ask('我明天面试。').thread,'care');
});
test('拒绝、结案、已释怀、换话题或临时不方便时不提示',()=>{
  for(const note of ['我面试已经通过了','面试我不紧张了','面试这件事翻篇了','以后不用主动关心我了',
    '面试的事情别问我了','我不参加面试了','面试取消了','我重新报名面试了','我面试已经没事了']){
    const {ask,say}=create();say(note,2);
    assert(!ask().prompt,note);
  }
  const {ask,say,bot}=create();
  say('别再提我练琴的事了',4);say('我面试已经通过了',2,'b');
  assert.equal(ask().thread,'care');
  say('通过了！',1,'a',{courseReply:bot.deliveryId});
  assert(!ask().prompt);
  for(const q of ['我明天就要面试了，先别问我','面试这事已经翻篇了','我面试已经放下了','我明天就要面试了，只是通知',
    '我明天就要面试了，没空聊','我明天就要面试了，我快崩溃了','别再提面试了，我想静静'])assert(!create().ask(q).prompt,q);
});
test('明确重新授权限同话题，新一期不能借用上一期的回应',()=>{
  const {ask,say,answer}=create();
  say('以后别再提面试的事。',6);
  say('现在可以再聊吉他的事了。',5);
  assert(!ask().prompt);
  say('现在可以再聊面试的事了。',4);
  assert.equal(ask().thread,'care');
  say('面试的事已经结束了。',3);
  assert(!ask().prompt);
  const msg=say('我下周又有面试，有点紧张。',2);
  const response=answer(msg,'可以先练一遍回答。');
  assert.deepEqual(ask().used,[msg,response]);
});
test('群内只用同成员的可信对话，拒绝第三人、相近名词及旧情绪误关联',()=>{
  for(const t of ['我朋友面试，心里很紧张。','我面试完了，驾考让我很紧张。','我面试题还没看，我很紧张。','我在看面试攻略，心里很紧张。',
    '我怕手术，还要准备面试。','我面试终于不怕了。','我明天去面试。','我只是听说面试挺紧张的。']){
    assert(!create(group,t).ask().prompt,t);
  }
  const {ask,old,bot,say,answer}=create();
  for(const opts of [{speakerId:'b'},{unsafeLayer:true},{allowStory:false},{excludeSourceIds:[old.sourceId]},{excludeTexts:[bot.text]}])
    assert(!ask(question,opts).prompt);
  for(const [e,changes] of [[old,{removed:true}],[old,{layerWithdrawn:true}],[old,{archived:true}],[old,{tags:['仅当轮:moment']}],
      [bot,{text:'先练一下伪造的内容'}],[bot,{recipientId:'b'}],[bot,{momentShownAt:now-day}],[bot,{at:now+day}]]){
    const saved={...e};Object.assign(e,changes);assert(!ask().prompt);
    for(const k of Object.keys(changes))if(!(k in saved))delete e[k];Object.assign(e,saved);
  }
  answer(say('我面试真的很担心。',4),'先准备简历。');
  assert(!ask().prompt);
  assert(!create(group,undefined,'哦，知道了。').ask().prompt);
});
test('情绪追问保留不确定的反应，不能把哭笑当成确定感受',()=>{
  const {ask,say,old}=create(pm,'我面试那天竟然笑个不停。');
  const b=say('面试结束，我哭了一路。',3);
  const r=ask('关于面试，我之前和后来的心情有过哪些变化？');
  assert.deepEqual(r.used,[old,b]);
  assert.match(r.prompt,/情绪主体未确认/);
  assert(!ask().moment);
});
test('宿主注入走现有冷却，群内重复发言不反复关心，撤回后失效',async()=>{
  const flush=MemoryStore.prototype.flush,clock=Date.now;
  MemoryStore.prototype.flush=()=>true;
  let t=now-9*day,n=0;
  Date.now=()=>t;
  async function receive(text,id='a',extra={}){
    const ctx={chatKey:group,sessionId:'s'+ ++n,triggerEntries:[{mid:'m'+n,ts:t,text,senderId:id,senderName:'同名',...extra}],messages:[]};
    hooks['before-context'](ctx);
    await hooks['before-llm-messages'](ctx);
    return ctx.messages.map(m=>m.content).join('\n');
  }
  try{
    setup({config:()=>({semanticMode:'off'}),log(){}});
    await receive('我快面试了，有点紧张。');
    hooks['after-tool']({chatKey:group,session:{id:'s1',sent:[{at:t+3000,text:'可以先练习一遍。',messageId:'rr',recipientId:'a',type:'text'}]}});
    t=now;
    assert.match(await receive('我今天有点紧张。','fresh'),/当下回应/);
    assert(!(await receive('我今天有点紧张。','fresh')).includes('当下回应'));
    assert(!(await receive('我朋友今天有点紧张。','someone')).includes('当下回应'));
    assert(!(await receive('我今天有点紧张。','someone',{replyMessageId:'rr'})).includes('当下回应'));
    assert(!(await receive('我今天有点紧张。','anonymous',{anonymous:true})).includes('当下回应'));
    assert(!(await receive(question,'b')).includes('关心提示'));
    assert.match(await receive(question),/关心提示/);
    t+=2*day;
    assert(!(await receive('我的面试就在明天。')).includes('关心提示'));
    t+=6*day;
    assert.match(await receive('我还在等面试的结果。'),/关心提示/);
    t+=8*day;
    await receive('','a',{mid:'m1',recalled:true});
    assert(!(await receive(question)).includes('关心提示'));
  }finally{await dispose();Date.now=clock;MemoryStore.prototype.flush=flush}
});
