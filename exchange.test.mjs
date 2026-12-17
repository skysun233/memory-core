import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStore} from './src/store.js';
import {retrieveMemory} from './src/retrieval.js';
import {exchangeHint,confirmExchange} from './src/exchange.js';

const key='group:123',now=Date.now(),day=86400000;
const query='我终于练会吉他横按了！';
function fixture(){
 const db=new MemoryStore();
 const add=(text,age=7*day,id='a')=>db.add(key,{text,at:now-age,who:'小白',speakerId:id});
 const sent=(text,parent,age=7*day)=>db.addSelf(key,{text,at:now-age+3000,recipientId:'a',replyTo:parent?.id,tags:['来源:已发送']});
 const parent=add('吉他横按怎么练才不会闷音？');
 add('吉他横按我已经会了',7*day-1000,'b');
 const reply=sent('食指稍微侧一点，先放松再压弦。',parent);
 const ask=(q=query,opts={})=>retrieveMemory(db,key,q,{mode:'ambient',speakerId:'a',now,...opts});
 return {db,add,sent,parent,reply,ask};
}
test('同名成员插话，一周后仍按原始问答取回省略主题的建议',()=>{
 const {ask,parent,reply}=fixture();
 const r=ask();
 assert.equal(r.exchange,true);
 assert.deepEqual(r.used,[parent,reply]);
 assert(!ask(query,{speakerId:'b'}).exchange);
 assert(!ask(query,{cutoffTurn:0}).exchange);
 assert(!ask(query,{allowExchange:false}).exchange);
 for(const q of ['他说'+query,'听说'+query,'不想聊了，'+query,'心情不好，'+query,'我终于练会吉他扫弦了','我终于练会了','游泳池终于放水了','我明天打算练吉他横按','我终于练会吉他横按了吗？'])assert(!ask(q).exchange,q);
});
test('拒绝、改口、冷却、撤回和来源排除在使用时生效',()=>{
 for(const bad of ['别再提了','我改成学钢琴了']){
   const {add,ask}=fixture();add(bad,day);assert(!ask().exchange);
 }
 const {db,ask,parent,reply}=fixture(),result=ask();
 assert(confirmExchange(db,key,query,{speakerId:'a'},result));
 parent.sourceId='test';
 assert(!ask(query,{excludeSourceIds:['test']}).exchange);
 parent.removed=true;
 assert(!confirmExchange(db,key,query,{speakerId:'a'},result));
 parent.removed=false;reply.momentShownAt=now-1000;
 assert(!ask().exchange);
 delete reply.momentShownAt;reply.text+='修改';
 assert(!ask().exchange);
});
test('旧自忆只能证明助手原话，不能从相邻消息猜测提问人',()=>{
 const {ask,reply}=fixture();
 delete reply.replyTo;
 assert(!ask().exchange);
 const r=ask('按你说的，食指稍微侧一点真的好用！');
 assert(r.exchange);
 assert.deepEqual(r.used,[reply]);
 assert(!r.prompt.includes('这位成员当时说'));
 reply.replyTo='missing';assert(!ask('按你说的，食指稍微侧一点真的好用！').exchange);
});
test('同一主题多轮反馈保留前后两次建议，不夹带其他成员的原话',()=>{
 const {ask,add,sent,parent,reply,db}=fixture();
 const later=add('吉他横按我的食指还是很僵',day);
 const next=sent('吉他横按可以先练两根弦。',later,day);
 const r=ask();assert(r.exchange);
 assert.deepEqual(r.used,[reply,later,next]);
 assert(!r.used.includes(parent));
 assert(!exchangeHint(db,'private:123',query,{speakerId:'a'}));
});test('只有宿主回复 ID 唯一命中本人的已发送建议，才能接上无主题短反馈',()=>{
 const {ask,reply,sent,parent}=fixture();
 const q='搞定啦！';
 reply.deliveryId=789;
 assert(!ask(q).exchange);
 assert(ask(q,{replyMessageId:'789'}).exchange);
 assert(!ask(q,{replyMessageId:790}).exchange);
 assert(!ask(q,{replyMessageId:789,speakerId:'b'}).exchange);
 assert(!ask('空调修好了！',{replyMessageId:789}).exchange);
 sent('再试试。',parent,day).deliveryId='789';
 assert(!ask(q,{replyMessageId:789}).exchange);
});
test('即使共享完整话题，环境变化也不是成员本人练习进展',()=>{
 const {ask,sent,add}=fixture();
 const a=add('社区游泳池里该怎么练换气？',day);
 sent('社区游泳池里可以先练吐气。',a,day);
 assert(!ask('社区游泳池终于放水了！').exchange);
 assert(!ask('我家社区游泳池终于开放了！').exchange);
});

import {setSemanticProvider} from './src/semantic-bridge.js';

test('本地语义联想只排同一成员可核验的问答，拒绝单边命中和缺失向量',t=>{
 t.after(()=>setSemanticProvider(null));
 const {db,add,sent,ask,reply,parent}=fixture();
 const q='今天我终于弹出完整的一首曲子了';
 const other=add('我想学习演奏，有什么窍门？',day,'b');
 sent('可以先跟节拍器练习。',other,day);
 const use=(a,b,backend='llama')=>setSemanticProvider(()=>({backend,vectorCandidates(events){
   seen=events;
   return events.map(event=>({event,score:event===reply?a:b}));
 }}));
 let seen;
 assert(!ask(q).exchange);
 use(.6,.6,'gateway');assert(!ask(q).exchange);assert(!seen);
 use(.95,.2);assert(!ask(q).exchange);
 use(.8,NaN);assert(!ask(q).exchange);
 use(.6,.6);
 const result=ask(q);
 assert(result.semanticExchange);
 assert.deepEqual(seen,[parent,reply]);
 assert.deepEqual(result.used,[parent,reply]);
 assert(confirmExchange(db,key,q,{speakerId:'a'},result));
 for(const text of ['今天我终于把琴弦修好了','今天我终于买了新吉他','我朋友终于弹出完整的一首曲子了','今天我差点就学会弹琴了','别再提了，'+q,'我还没练会，'+q])assert(!ask(text).semanticExchange,text);
 assert(!ask(q,{speakerId:'b'}).exchange);
 assert(!ask(q,{replyMessageId:'unknown'}).exchange);
 parent.removed=true;
 assert(!confirmExchange(db,key,q,{speakerId:'a'},result));
});
test('两个话题相似时不强选，超时与未绑定旧回复都安全退回',t=>{
 t.after(()=>setSemanticProvider(null));
 const {add,sent,ask,reply}=fixture();
 const q='我终于敢在舞台上独奏了！';
 const other=add('我想学拉小提琴，有什么技巧？',day);
 const r=sent('建议先每天练习空弦。',other,day);
 setSemanticProvider(()=>({backend:'wasm',vectorCandidates:events=>events.map(event=>({event,score:.62}))}));
 assert(!ask(q).exchange);
 delete r.replyTo;delete reply.replyTo;
 assert(!ask(q).exchange);
 reply.replyTo='missing';
 setSemanticProvider(()=>({backend:'llama',vectorCandidates(){throw Error('timeout')}}));
 r.replyTo=other.id;
 assert(!ask(q).exchange);
});

test('处理建议里出现的物件不等于原目标有进展',t=>{
 t.after(()=>setSemanticProvider(null));
 const {ask,add,sent}=fixture();
 const parent=add('我每天刷手机太晚，怎么才能早睡？',day);
 const reply=sent('建议把充电器放在客厅。',parent,day);
 setSemanticProvider(()=>({backend:'llama',vectorCandidates:events=>events.map(event=>({
  event,score:event===parent ? .34 : event===reply ? .55 : .15
 }))}));
 assert(!ask('我终于把手机充满电了').exchange);
});
