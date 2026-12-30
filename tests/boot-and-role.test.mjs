import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import {SemanticService} from '../engine/semantic.js'
import {localRanks,setSemanticProvider} from '../src/semantic-bridge.js'
import {roleConflict,blockedOrigin} from '../src/boundaries.js'
import {plainMember} from '../src/bridge/evidence.mjs'
import {openHost} from './harness.mjs'
const events=['旧地毯晾在阳台','我在植物园换了张年票','点心柜今天休息'].map((text,i)=>({text,id:'f'+i}))
function imitation(){
 const seen=[],s=new SemanticService({root:'.',settings:{},log(){}})
 Object.assign(s,{backend:'wasm',dims:3,ready:true,queryPrefix:'',han:null,
  index:{has(){return false},get(){throw Error('index')},put(){throw Error('write')}},
  embedSync(items,wait){seen.push([items.length,wait]);return [[0,1,0],[1,0,0],[0,1,0],[0,0,1]]},
  warm(rows){seen.push('background');return rows.length}})
 return {seen,s}
}
test('A recent small request can be ranked without any index write',()=>{
 const {s,seen}=imitation()
 const ask='我上次说哪座园子办了会员呀'
 setSemanticProvider(()=>s)
 try{
  const ranked=localRanks(events,ask,3,'paraphrase')
  assert.equal(ranked.length,3)
  assert.equal(ranked[0].event,events[1])
  assert.equal(ranked[0].score,1)
  assert.deepEqual(seen,[[4,235]])
  assert.equal(s.queryStats.inferred,1)
  assert.equal(s.rankingStats.explicitBatch,1)
  assert.equal(s.queryCache.size,0)
 }finally{setSemanticProvider(null)}
})
test('Snapshot never scores half a pool or changes an ambient search',()=>{
 const {s,seen}=imitation()
 const q='我说起办理年卡是怎么说的'
 assert.deepEqual(s.explicitCandidates(events.concat(events,events),q),[])
 assert.deepEqual(seen,['background'])
 assert.deepEqual(s.vectorCandidates(events,q),[])
 assert.deepEqual(seen,['background','background'])
 assert.deepEqual(s.explicitCandidates(events,'谁说过「并没有这个词」'),[])
 assert.deepEqual(s.explicitCandidates(events,'原话「并没有这个词」'),[])
 s.backend='gateway'
 assert.deepEqual(s.explicitCandidates(events,q),[])
 s.backend='wasm'
 for(const returned of [null,[],[[1,0,0]],[[1],[1],[1],[1]],[[0,0,1],[NaN,0,0],[1,0,0],[0,0,1]]]){
  s.retryAfter=0
  s.embedSync=()=>returned
  assert.deepEqual(s.explicitCandidates(events,q),[])
 }
})
test('Roles can invalidate a source but never grant delivery',()=>{
 const user={senderId:'9988776'}
 for(const role of ['assistant','MODEL',' self ','robot','tool','function','SYSTEM','ＡＩ','developer']){
  for(const field of ['role','messageRole','authorRole']){
   const row={...user,[field]:role}
   assert.equal(roleConflict(row),true)
   assert.equal(plainMember(row),false)
  }
 }
 for(const role of ['user','member','admin','owner',undefined])assert.equal(plainMember({...user,role}),true)
 assert.equal(blockedOrigin({role:'assistant',senderId:'self',self:true}),false)
 assert.equal(blockedOrigin({role:'assistant'},true),false)
 assert.equal(blockedOrigin({role:'user'},true),true)
 assert.equal(blockedOrigin({senderId:'self',role:'human'}),true)
 assert.equal(blockedOrigin({role:'tool'},true),true)
})
for(const g of [true,false])test('Changing the author role invalidates a live draft '+g,async()=>{
 const h=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'author')})
 try{
  const t=Date.now(),seed='我在北边的小镇买到一块彩色玻璃',ask='我刚才发的那句原话是什么？'
  const a=h.chat({g,prefix:'rev'})
  const x=await a.say(seed,t-10000,{role:'user'})
  const r=await a.say(ask,t,{role:'user'})
  assert.ok(r.prompt.includes(seed))
  assert.equal(r.valid(),true)
  x.entry.role='assistant'
  assert.equal(r.valid(),false)
  const b=h.chat({g,prefix:'other'})
  await b.say(seed,t-10000,{role:'assistant'})
  assert.ok(!(await b.say(ask,t,{role:'user'})).prompt.includes(seed))
 }finally{await h.close()}
})

