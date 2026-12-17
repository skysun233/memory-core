import assert from 'node:assert/strict';
import { test, afterEach } from 'node:test';
import { setSemanticProvider, localRanks } from './src/semantic-bridge.js';
import { findMoment, sharedMoment } from './src/shared-moments.js';

const now=Date.now(), text='咱俩一起画过一幅雨天小狗散步的水彩。';
const a={at:now-86400000,id:'one',speakerId:'a',sourceId:'m1',text,sharedMoment:sharedMoment(text)};
const ask=(events,opts={})=>findMoment(events,'今天在公园看到一只穿着雨衣的小狗！',{now,group:true,speakerId:'a',...opts});
const use=(vectorCandidates,backend='llama')=>setSemanticProvider(()=>({backend,vectorCandidates}));
afterEach(()=>setSemanticProvider(null));

test('语义补召回只接收本地、同源、有限数值的候选',()=>{
 let calls=0;
 use(()=>{calls++;return []},'gateway');
 assert.deepEqual(localRanks([a],'test'),[]);
 assert.equal(calls,0);
 use(()=>[{event:{...a},score:.9},{event:a,score:NaN}]);
 assert.deepEqual(localRanks([a],'test'),[]);
 use(()=>{throw Error('offline')});
 assert.equal(ask([a]),null);
});
test('强语义命中仍需核对发言人、时间、撤回和冷却',()=>{
 assert.equal(ask([a]),null);
 let count=0;
 use(events=>{count++;return events.map(event=>({event,score:.81}))});
 assert.equal(ask([a]),a);
 for(const attrs of [{speakerId:'b'},{removed:true},{at:now+1000},{momentShownAt:now-100},{tags:['不可信资料']}])
   assert.equal(ask([{...a,...attrs}]),null);
 assert.equal(ask([a],{excludeSourceIds:['m1']}),null);
 assert.equal(ask([a,{...a,id:'two',at:now-1000,text:'以后别再提过去的事了。'}]),null);
 assert.equal(count,1);
});
test('候选接近或弱相关时放弃联想',()=>{
 const b={...a,id:'two',text:'咱俩一起画过一只戴帽子的猫。'};
 use(()=>[{event:a,score:.8},{event:b,score:.79}]);
 assert.equal(ask([a,b]),null);
 use(()=>[{event:a,score:.21}]);
 assert.equal(ask([a]),null);
});

test('词内的他和真正的第三人称分别处理',()=>{
 const source={...a,text:'我陪你练了一下午吉他和弦。'};
 const match=q=>findMoment([source],q,{now,group:true,speakerId:'a'});
 use(()=>[{event:source,score:.75}]);
 assert.equal(match('街边又听到吉他的声音了。'),source);
 assert.equal(match('街边又听到他弹吉他的声音了。'),null);
 assert.equal(match('街边又听到她弹吉他的声音了。'),null);
});
