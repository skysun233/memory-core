// Reference integration for a host that has explicitly opted in.
// The caller owns authoritative manifests and an independent, empty
// session factory. A failed check never hands the old input to the model.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHistoryFilter} from '../src/bridge/history-filter.mjs'
function begin(host) {
 const filter=createHistoryFilter(host.read)
 const clean=()=>{
   const blank=host.isolated()
   if(!blank || !blank.empty || !host.currentAllowed())return null
   return {session:blank.id,positions:[],canSend:()=>host.currentAllowed()}
 }
 const plan=filter.prepare()
 if(plan.status!=='filtered')return clean()
 const built=host.assemble(plan.allow,plan.cache)
 if(!built || !filter.verify(plan,built))return clean()
 return {session:built.id,positions:built.positions,
   canSend:()=>host.currentAllowed()&&filter.verify(plan,built)}
}
const id=ref=>({ref,revision:'1'})
function hostFixture(){
 const read=()=>structuredClone(state)
 const state={version:1,turnToken:'current',scope:'local',policyStamp:'v1',authorized:true,complete:true,
   sources:['a','b','c'].map((ref,i)=>({...id(ref),kind:i===2?'reply':'original',parents:i===2?[id('a')]:[],
     eligible:true,complete:true,restricted:i===0})),items:['a','b','c'].map(id),
   cache:{complete:true,scope:'local',policyStamp:'v1',revision:'r1',items:[id('a')]}}
 return {state,read,isolated:()=>({empty:true,id:'blank'}),currentAllowed:()=>true,
  assemble:(allowed,cache)=>cache==='fresh'?{complete:true,id:'filtered',positions:[...allowed],cache}:null}
}
test('参照接法不会把旧缓存、受限原话及其衍生答复交给新会话',()=>{
 const host=hostFixture(),result=begin(host)
 assert.equal(result.session,'filtered')
 assert.deepEqual(result.positions,[1])
 assert(result.canSend())
 host.state.sources[1].restricted=true
 assert(!result.canSend())
 host.state.sources[1].restricted=false
 assert(!result.canSend())
})
test('来源不明、构建失败或组装期间变化时只能尝试独立的空历史会话',()=>{
 for(const alter of [
  h=>{h.read=()=>{throw Error('unavailable')}},
  h=>{h.state.complete=false},
  h=>{h.assemble=()=>null},
  h=>{h.assemble=()=>({complete:true,positions:[0,1,2],cache:'reuse'})},
  h=>{const run=h.assemble;h.assemble=(a,c)=>{h.state.items.push(h.state.items[0]);return run(a,c)}}
 ]){
   const h=hostFixture()
   alter(h)
   const result=begin(h)
   assert.equal(result?.session,'blank')
   assert.deepEqual(result.positions,[])
   h.currentAllowed=()=>false
   assert(!result.canSend())
   assert.equal(begin(h),null)
   h.currentAllowed=()=>true
   h.isolated=()=>null
   assert.equal(begin(h),null)
   h.isolated=()=>({empty:false})
   assert.equal(begin(h),null)
 }
})
test('发送前同时复核授权和两分钟时限',t=>{
 const h=hostFixture()
 t.mock.timers.enable({apis:['Date'],now:5000})
 const result=begin(h)
 assert(result.canSend())
 t.mock.timers.tick(120001)
 assert(!result.canSend())
 h.state.authorized=false
 h.currentAllowed=()=>false
 assert.equal(begin(h),null)
})
