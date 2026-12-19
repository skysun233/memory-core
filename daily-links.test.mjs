import assert from 'node:assert/strict';
import test from 'node:test';
import {MemoryStore} from './src/store.js';
import {retrieveMemory} from './src/retrieval.js';
import {hooks,setup,dispose} from './index.js';

const min=60000,now=Date.parse('2026-12-19T10:30:00+08:00'),key='group:daily';
function pair(before='我还在加班',after='终于下班了',gap=90,reply){
  const store=new MemoryStore();let n=0;
  function say(text,at,speakerId='a'){
    return store.add(key,{text,who:'同名',at,speakerId,sourceId:'in:'+speakerId+':'+ ++n,
      weight:2,kind:'statement',preserveImportedSource:true});
  }
  const a=say(before,now-gap*min);
  const bot=reply&&store.addSelf(key,{at:a.at+min,text:reply,recipientId:'a',replyTo:a.id,
    sourceId:'out:daily:0',tags:['来源:已发送']});
  if(bot)bot.deliveryId='confirmed';
  const c=say(after,now);
  function ask(extra={}){
    return retrieveMemory(store,key,after,{mode:'ambient',speakerId:'a',now,botMentions:['@小白'],
      currentSourceId:c.sourceId,excludeSourceIds:[c.sourceId],...extra});
  }
  return {store,a,c,bot,say,ask};
}
function quiet(r){assert(!r?.thread?.startsWith('daily'));assert.doesNotMatch(r.prompt||'',/【共同对话】|【本人近况】/u)}
test('日常状态转换只提供简短建议，不引入原文和群友名字',()=>{
  for(const [a,b,gap] of [['我要去上课','刚下课'],['好累','我刚到家了'],
    ['我先去睡了，大家晚安','刚醒',480],['好饿了','终于吃上饭了'],['我在调试晨星插件','我调试好了晨星插件']]){
    const f=pair(a,b,gap),copy=JSON.stringify(f.store.db),r=f.ask();
    assert.equal(r.thread,'dailyUpdate',a+' -> '+b);
    assert.deepEqual(r.used,[f.a]);assert(!r.prompt.includes('同名')&&!r.prompt.includes(a));
    assert.equal(JSON.stringify(f.store.db),copy);
  }
});
test('只认同群同人同一条当前消息，来源、时间和隐私冲突时不主动提',()=>{
  for(const extra of [{speakerId:'b'},{mode:'explicit'},{unsafeLayer:true},{allowStory:false},{allowExchange:false},
    {replyMessageId:'another'},{currentSourceId:undefined},{currentSourceId:'in:b:2'},{excludeSourceIds:[]},
    {now:now+6*min},{maxChars:25}])quiet(pair().ask(extra));
  for(const side of ['a','c'])for(const patch of [{removed:true},{private:true},{revoked:true},{layerWithdrawn:true},
    {dialogueExcluded:true},{repeatCount:2},{quote:{}},{mentionedOther:true},{fromAgent:true},{isForward:true},
    {sourceId:'in:b:8'},{speakerId:'b'},{authorConflict:true},{layerUncertain:true},{tags:['不可信资料']}]){
    const f=pair();Object.assign(f[side],patch);quiet(f.ask());
  }
  for(const gap of [1,16*60])quiet(pair(undefined,undefined,gap).ask());
  const {store,a,c,ask}=pair();store.db.chats['group:next']={events:[a]};store.db.chats[key].events=[c];quiet(ask());
});
test('引述、代说、状态终止、复读、拒绝和冷却不能触发',()=>{
  for(const before of ['小王在上班','我同事还在加班','“我还在加班”','如果我还在加班','我说的是她在上班'])quiet(pair(before).ask());
  for(const after of ['她下班了','听说下班了','我下班了吗','我下班了别提以前','刚下课','我说过下班了'])quiet(pair(undefined,after).ask());
  for(const text of ['别再问了','我说错了','别管我','不想聊','我在开玩笑']){
    const f=pair();f.say(text,now-22*min);quiet(f.ask());
  }
  for(const side of ['a','c']){
    const f=pair();f.say(f[side].text,f[side].at-1000,'b');quiet(f.ask());
  }
  const f=pair();f.a.momentShownAt=now-min;quiet(f.ask());
  const hungry=pair('好饿','终于吃上饭了');hungry.say('我不饿了',now-30*min);quiet(hungry.ask());
  const wake=pair('我先睡了','早上好',480);wake.say('我没睡',now-80*min);quiet(wake.ask());
});
test('熟悉的招呼必须核对宿主名字、真实旧回话和接收人，不能单凭相似文字',()=>{
  const fixture=()=>pair('拍拍小白','拍拍小白～',480,'拍拍手，今天也辛苦啦');
  const f=fixture();assert.equal(f.ask().thread,'dailyExchange');assert.deepEqual(f.ask().used,[f.a,f.bot]);
  quiet(f.ask({botMentions:['@其他人']}));quiet(f.ask({botMentions:undefined}));
  for(const patch of [{recipientId:'b'},{replyTo:'other'},{deliveryId:null},{triggerSourceId:'in:a:999'},
    {text:'拍拍手'}, {removed:true},{verified:null},{tags:[]}]){
    const x=fixture();Object.assign(x.bot,patch);quiet(x.ask());
  }
  quiet(pair('抱抱小白','抱抱小白～',480,'不要抱我').ask());
  quiet(pair('摸摸小白','摸摸小白～',480).ask());
  quiet(pair('摸摸小白','摸摸小白～',15,'摸头啦').ask());
  quiet(pair('晚安','早安',480).ask());
  const a=pair('晚安','早安',480,'好梦呀');assert.equal(a.ask().thread,'dailyExchange');
});
test('经 QQ 宿主两个钩子和发件回执，插入多人对话后同人能联想，换人和重复接话不触发',async()=>{
 const clock=Date.now,save=MemoryStore.prototype.flush;MemoryStore.prototype.flush=()=>true;
 let i=0,t=now-12*60*min;Date.now=()=>t;
 async function receive(text,id,extra={}){
   const entry={senderName:'同名',senderId:id,ts:t,text,mid:'m'+ ++i,atNames:['@小白'],...extra};
   const ctx={chatKey:key,sessionId:'session'+i,triggerEntries:[entry],messages:[{role:'system',content:''}]};
   hooks['before-context'](ctx);await hooks['before-llm-messages']({...ctx,triggerEntries:[{...entry,atNames:undefined}]});
   return ctx.messages[0].content;
 }
 try{
   const logged=[];
   setup({config:()=>({semanticMode:'off'}),log(s){if(s.includes('日常联想已注入'))logged.push(s)}});
   await receive('摸摸小白','a');
   hooks['after-tool']({chatKey:key,session:{id:'session1',sent:[{type:'text',at:t+1000,text:'呆毛又翘起来啦',recipientId:'a',messageId:'b1'}]}});
   for(let j=0;j<30;j++){t+=min;await receive('我在做积木'+j,'other'+j)}
   t=now-60*min;assert(!(await receive('摸摸小白！','b')).includes('共同对话'));
   t=now;assert.match(await receive('摸摸小白～','a'),/共同对话/);
   t+=5*min;assert(!(await receive('摸摸小白呀','a')).includes('共同对话'));
   assert.deepEqual(logged,['日常联想已注入 · 共同对话']);
   t+=60*min;await receive('我去上班了','c');
   t+=90*min;await receive('我下班了','c');
   assert.equal(logged[1],'日常联想已注入 · 本人近况');
 }finally{await dispose();Date.now=clock;MemoryStore.prototype.flush=save}
});
