import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SemanticService} from './semantic.js';

function fake(){
 const service=new SemanticService({root:'.'});
 Object.assign(service,{ready:true,backend:'llama',dims:2,
   worker:{postMessage(){}},control:new Int32Array(new SharedArrayBuffer(4)),
   payload:new Float32Array(new SharedArrayBuffer(8)),
   index:{has:()=>true,get:()=>[1,0],save(){}}});
 return service;
}
test('向量超时更换缓冲区，旧请求不能污染新查询',()=>{
 const s=fake(),old=s.control;
 assert.equal(s.embedSync(['测试'],1),null);
 Atomics.store(old,0,1);
 assert.equal(Atomics.load(s.control,0),0);
 assert.equal(s.queryStats.timedOut,1);
});
test('跨分支复用查询，失败后短暂回退',()=>{
 const s=fake(),e=[{id:'1',text:'今天'}];
 let n=0;
 s.embedSync=()=>++n===1?[[1,0]]:null;
 assert.equal(s.vectorCandidates(e,'今天')[0].event,e[0]);
 assert.equal(s.vectorCandidates(e,'今天').length,1);
 assert.deepEqual(s.vectorCandidates(e,'明天'),[]);
 assert.deepEqual(s.vectorCandidates(e,'后天'),[]);
 assert.equal(n,2);
});
test('繁忙群聊限制预热积压，未完成的刷新返回待处理数',async()=>{
 const s=fake();
 s.index.has=()=>false;
 assert.equal(s.warm(Array.from({length:1000},(_,i)=>({id:i+1,text:String(i)}))),256);
 assert.equal(s.inflight,1);
 assert.equal((await s.flush(0)).pending,256);
});

test('关闭时清空排队任务和查询缓存',async()=>{
 const s=fake();
 s.index.has=()=>false;
 s.warm([{id:'1',text:'预热'},{id:'2',text:'待预热'}]);
 s.queryCache.set('old', {});
 await s.stop();
 assert.equal(s.available(),false);
 assert.equal(s.queued.size+s.queryCache.size,0);
 assert.equal((await s.flush(0)).pending,0);
});
