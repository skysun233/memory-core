import assert from 'node:assert/strict';
import test from 'node:test';
import {MemoryStore} from './src/store.js';
import {retrieveMemory} from './src/retrieval.js';
import {hooks,setup,dispose} from './index.js';

const now=Date.parse('2026-12-20T10:00:00+08:00'),min=60000,day=1440*min,chat='group:stage';
const first='我最近在准备毕业答辩。',advice='可以先对着镜子练习开场白。',update='我照你的建议对着镜子练了三遍。';
const question='我明天就要毕业答辩了。';
function fixture({parent=first,step=update,questionText=question,reply=true}={}){
  const s=new MemoryStore();let i=0;
  function say(text,at,id='a'){
    return s.add(chat,{speakerId:id,sourceId:'in:'+id+':'+ ++i,at,text,weight:2,who:'同名',kind:'statement',preserveImportedSource:true});
  }
  const a=say(parent,now-6*day);
  const bot=reply&&s.addSelf(chat,{text:advice,at:a.at+min,tags:['来源:已发送'],recipientId:'a',replyTo:a.id,sourceId:'out:case:0'});
  if(bot)bot.triggerSourceId=a.sourceId;
  const m=say(step,a.at+25*min);
  const c=say(questionText,now);
  const ask=(options={})=>retrieveMemory(s,chat,questionText,{now,mode:'ambient',speakerId:'a',currentSourceId:c.sourceId,
    excludeSourceIds:[c.sourceId],...options});
  return {a,bot,m,c,s,ask,say};
}

test('没有 QQ 引用或回执编号时，核对会话对应关系与本人的具体反馈',()=>{
  const {a,bot,m,s,ask,say}=fixture();
  for(let j=0;j<200;j++)say('我在搭自己的木屋'+j,a.at+2*min+j*1000,'b'+j);
  const old=JSON.stringify(s.db);
  const r=ask();
  assert.equal(r.thread,'dialogue');assert.deepEqual(r.used,[a,bot,m]);
  assert(!r.prompt.includes('镜子')&&!r.prompt.includes('开场白'));
  assert.equal(JSON.stringify(s.db),old);
  assert(!ask({maxChars:8}).prompt);
  assert(!ask({speakerId:'z'}).prompt);
  assert(!ask({excludeSourceIds:[a.sourceId]}).prompt);
  assert(!ask({replyMessageId:'q1'}).moment);
});
test('任何一段归属冲突、篡改、过期、撤回或复读均不可认领',()=>{
  for(const [name,values] of [
    ['a',{layerWithdrawn:true}],['a',{archived:true}],['a',{speakerId:'b'}],['a',{repeatSpeakers:[{id:'b'}]}],
    ['a',{sourceId:''}],['bot',{recipientId:'b'}],['bot',{text:'可以对着镜子练习。'}],
    ['bot',{triggerSourceId:'in:a:99'}],['bot',{tags:[]}],['bot',{revoked:true}],['bot',{momentShownAt:now-day}],
    ['m',{removed:true}],['m',{fromAgent:true}],['m',{speakerId:'b'}],['m',{dialogueExcluded:true}],['m',{at:now+1}],
    ['c',{speakerId:'b'}],['c',{replyMessageId:'elsewhere'}],['c',{layerUncertain:true}]
  ]){
    const f=fixture();Object.assign(f[name],values);assert(!f.ask().moment,name+JSON.stringify(values));
  }
  for(const step of ['我照你的建议试了。','我照他的话对着镜子练了。','我没有照你的建议对着镜子练了。','我朋友对着镜子练了。','我照你的建议用计时器练了。']){
    assert(!fixture({step}).ask().moment,step);
  }
});
test('同名旁人抢话、复读或竞争细节仅用于否决，用户可以结束或拒绝',()=>{
  for(const line of [first,update,'我刚刚试了对着镜子的方法。','我也在准备毕业答辩。']){
    const {a,say,ask}=fixture();say(line,a.at+15*min,'b');assert(!ask().moment,line);
  }
  for(const note of ['我毕业答辩取消了。','别再提毕业答辩了。','我毕业答辩已经结束了。']){
    const {ask,say}=fixture();say(note,now-day);assert(!ask().moment,note);
  }
});
test('只有成员两次独立发言时，不推断 Bot 参与或把别人的发言补进来',()=>{
  const {ask,m}=fixture({reply:false,step:'我毕业答辩已经练了三遍。'});
  assert.equal(ask().thread,'memberUpdate');
  assert.match(ask().prompt,/不能声称你参与/);
  m.speakerId='b';assert(!ask().moment);
  const code=fixture({parent:'我正在调试星空地图插件。',step:'我把星空地图插件改了两遍。',questionText:'我今晚继续写星空地图插件了。',reply:false});
  assert.equal(code.ask().thread,'memberUpdate');
});
test('真实钩子顺序下不需要引用字段，注入后冷却，撤回反馈停止联想',async()=>{
  const save=MemoryStore.prototype.flush,clock=Date.now;
  MemoryStore.prototype.flush=()=>true;
  let t=now-5*day,n=0;Date.now=()=>t;
  async function receive(text,id='a',extra={}){
    const ctx={chatKey:chat,sessionId:'trial'+ ++n,triggerEntries:[{senderName:'同名',senderId:id,mid:'m'+n,ts:t,text,...extra}],messages:[]};
    hooks['before-context'](ctx);await hooks['before-llm-messages'](ctx);
    return ctx.messages.map(x=>x.content).join('');
  }
  try{
    setup({config:()=>({semanticMode:'off'}),log(){}});
    await receive(first);
    t+=min;
    await receive('我今天要做饭。','b');
    hooks['after-tool']({chatKey:chat,session:{id:'trial1',sent:[{type:'text',at:t+1000,text:advice,recipientId:'a'}]}});
    t+=30*min;await receive(update);
    // The feedback itself injected the earlier exchange. Honour its cooldown.
    t=now;assert(!(await receive(question)).includes('共同对话'));
    t+=3*day;assert.match(await receive(question),/共同对话/);
    t+=day;assert(!(await receive(question)).includes('共同对话'));
    t+=8*day;await receive('','a',{mid:'m3',recalled:true});
    assert(!(await receive(question)).includes('共同对话'));
  }finally{await dispose();Date.now=clock;MemoryStore.prototype.flush=save}
});
