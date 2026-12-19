import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStore} from './src/store.js';
import {retrieveMemory} from './src/retrieval.js';
import {courseIntent} from './src/episode-course.js';
import {setup,hooks,dispose} from './index.js';

const day=86400000,now=Date.parse('2026-12-19T12:00:00+08:00'),key='group:course';
const question='还记得我那次面试从头到尾是怎么走过来的吗？';
function fixture(chat=key){
  const s=new MemoryStore();
  let n=0;
  const say=(text,days,actor='a',extra={})=>{
    const e=s.add(chat,{speakerId:actor,sourceId:'in:'+actor+':'+ ++n,who:'同名',text,kind:'statement',
      weight:2,at:now-days*day,preserveImportedSource:true});
    Object.assign(e,extra);
    return e;
  };
  const answer=(e,text)=>{
    const r=s.addSelf(chat,{at:e.at+16000,text,recipientId:e.speakerId,sourceId:'out:'+ ++n,
      replyTo:e.id,tags:['来源:已发送']});
    r.triggerSourceId=e.sourceId;r.deliveryId='reply'+n;
    return r;
  };
  const ask=(q=question,extra={})=>retrieveMemory(s,chat,q,{now,speakerId:'a',mode:'ambient',...extra});
  return {s,ask,say,answer};
}

test('不同问法识别同一主题，拒绝含糊或第三人的题目',()=>{
  for(const q of [question,'我上次面试后来怎么样了？','关于面试，能帮我复盘一下吗？','陪我复盘一下那次面试','我那场面试的最终结果是什么？','我面试那件事后来有结果了吗？']){
    assert.equal(courseIntent(q)?.topic,'面试',q);
  }
  for(const q of ['我同事面试后来怎么样了','关于那件事，帮我复盘一下','我上次面试还没通过','我想知道我的结果'])assert(!courseIntent(q),q);
});

test('起因、担忧、实际回复、练习、结局和后续心情按时间保留',()=>{
  for(const chat of [key,'private:12345']){
    const {s,say,ask,answer}=fixture(chat);
    const begin=say('我收到了面试通知。',16);
    const worry=say('面试快到了，我有点紧张。',13);
    const bot=answer(worry,'先把自我介绍讲给我听吧。');
    const practice=say('我照你的办法练习了面试。',8);
    const outcome=say('面试结果出来了，我通过了。',3);
    const after=say('面试这事，我总算放心了。',1);
    const original=JSON.stringify(s.db);
    const result=ask();
    assert.deepEqual(result.used,[begin,worry,bot,practice,outcome,after]);
    assert.match(result.prompt,/本人报喜或确认完成/);
    assert.equal(JSON.stringify(s.db),original);
    assert(!ask(question,{maxChars:18}).prompt);
    const earlier=ask(question,{now:now-5*day});
    assert(!earlier.used.includes(outcome));
    assert.match(earlier.prompt,/结果未知/);
  }
});

test('情绪、鼓励、希望、已结束和等待都不能代替最终结果',()=>{
  for(const [line,expected] of [
    ['我面试完终于松了口气。','结果未知'],['面试之后我一直在等通知。','结果待定'],
    ['我面试结束了。','本次已结束，结果未知'],['我面试没有通过。','本人报告未成功'],
    ['我面试还没通过。','结果待定'],['我面试没有取消。','结果未知'],['我面试取消了。','本人说已取消'],
    ['希望我面试通过了。','结果未知'],['面试我以为通过了。','结果未知'],['我面试差点通过了。','结果未知'],
    ['我面试通过了吗？','结果未知'],['我朋友面试通过了。','结果未知'],
    ['面试还没消息，笔试通过了。','结果待定'],['我面试快通过了。','结果未知'],
    ['我面试挺紧张，资格审查通过了。','结果未知'],['我以为面试没过。','结果未知'],
    ['我面试顺利结束了。','本次已结束，结果未知'],['我拿到了面试通知。','结果未知'],
    ['我面试没考好。','结果未知'],['我面试有点慌，同学通过了。','结果未知'],
  ]){
    const {say,ask,answer}=fixture();
    answer(say('我要参加面试了。',6),'我觉得你一定能通过！');
    say(line,2);
    assert(ask().prompt.includes('最新记录为'+expected),line);
  }
});

test('晚到的纠正优先，新一轮与旧结果分开，时间相同的冲突不猜',()=>{
  const {say,ask}=fixture();
  say('面试我通过了。',5);
  say('更正，面试没通过。',3);
  assert.match(ask().prompt,/最新记录为本人报告未成功/);
  say('我重新报名参加面试。',2);
  assert(!ask().prompt.includes('没通过'));
  say('我的面试失败了。',1);say('我面试成功了。',1);
  assert.match(ask().prompt,/矛盾/);
});

test('带引用的简短后续必须核对双方编号，不能用邻近消息顶替',()=>{
  const {say,ask,answer}=fixture();
  const parent=say('我担心面试出错。',9);
  const bot=answer(parent,'先练习一遍。');
  const other=answer(say('我的面试也很紧张。',8,'b'),'先看面试流程。');
  say('通过了！',4,'b',{courseReply:bot.deliveryId});
  say('没通过。',3,'a',{courseReply:other.deliveryId});
  say('刚刚收到通知，通过了！',2,'a',{courseReply:bot.deliveryId});
  say('我的驾照考试没通过。',1,'a',{courseReply:bot.deliveryId});
  const result=ask();
  assert(result.prompt.includes('刚刚收到通知'));
  assert(!result.prompt.includes('没通过'));
  assert(!result.prompt.includes('面试流程'));
  assert(!ask(question,{excludeSourceIds:[parent.sourceId]}).prompt);
  bot.text='后来改过';
  assert(!ask().prompt.includes('刚刚收到通知'));
  parent.removed=true;
  assert(!ask().prompt);
});

test('混合叙述只作私聊追问背景，不能证明本人成功或者作为联想依据',()=>{
  for(const chat of [key,'private:12345']){
    const {ask,say,answer}=fixture(chat);
    const mixed=say('我帮室友准备面试，她通过了。',12);
    answer(mixed,'可以一起庆祝。');
    assert(!ask('我面试终于通过了！').prompt);
    if(chat===key)assert(!ask().prompt);
    else{
      assert.match(ask().prompt,/话题背景，主体和结果未核实/);
      assert.match(ask().prompt,/最新记录为结果未知/);
      assert(!ask().prompt.includes('一起庆祝'));
    }
  }
});

test('过往被撤回、拒绝、非本人、转述不能作为主动接话的依据',()=>{
  const {say,ask,answer}=fixture();
  const parent=say('我明天参加面试，有点紧张。',7);
  const r=answer(parent,'可以先练练自我介绍。');
  const q='我面试终于通过了！';
  const event=ask(q);
  assert.equal(event.moment,r);
  assert(!ask(q,{speakerId:'b'}).prompt);
  assert(!ask(q,{unsafeLayer:true}).prompt);
  r.momentShownAt=now-day;
  assert(!ask(q).prompt);delete r.momentShownAt;
  say('别再提面试了',3,'a',{tags:['仅当轮:boundary']});
  assert(!ask(q).prompt);
  assert(!ask().prompt);
});

test('宿主回放，直接引用助手确认结果，隔日可核对，撤回后停止引用',async()=>{
  const flush=MemoryStore.prototype.flush,clock=Date.now;
  MemoryStore.prototype.flush=()=>true;
  let t=now-10*day,n=0;
  Date.now=()=>t;
  async function receive(text,extras={}){
    const ctx={chatKey:key,sessionId:'t'+ ++n,messages:[],triggerEntries:[{mid:'m'+n,ts:t,text,senderId:'a',senderName:'同名',...extras}]};
    hooks['before-context'](ctx);await hooks['before-llm-messages'](ctx);
    return ctx.messages.map(m=>m.content).join('\n');
  }
  try{
    setup({config:()=>({semanticMode:'off'}),log(){}});
    await receive('我下周要去面试，心里很紧张。');
    hooks['after-tool']({chatKey:key,session:{id:'t1',sent:[{type:'text',messageId:'r1',at:t+4000,recipientId:'a',text:'先练习一下自我介绍。'}]}});
    t=now-2*day;
    await receive('刚收到结果，通过了！',{replyMessageId:'r1',quote:{id:'r1',fromSelf:true,text:'先练习一下自我介绍。'}});
    t=now;
    const prompt=await receive(question);
    assert.match(prompt,/刚收到结果，通过了/);
    assert.match(prompt,/先练习一下自我介绍/);
    await receive('',{mid:'m2',recalled:true});
    assert(!(await receive(question)).includes('刚收到结果'));
  }finally{await dispose();Date.now=clock;MemoryStore.prototype.flush=flush}
});
