// The calendar and draft checker must agree about both the subject and
// target date. Changing the noun alone is a negative control.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import {openHost} from './harness.mjs'
import {calendarEdit,affectsPlan} from '../src/bridge/plan-status.mjs'
const now=Date.parse('2029-07-04T10:03:00+08:00')
const task='我今天要修理木门。',ask='我今天还要做什么？',yes='你今天要修理木门。'
const cases=[
 ['之前说的那件事不用办了。',true],
 ['之前说要做的那件事，现在不办了。',true],
 ['今天不做了，明天再说。',true],
 ['木门暂时不修了。',true],
 ['我取消了修理木门的计划。',true],
 ['修理木门改由青松负责。',true],
 ['没取消，还是照常。',false],
 ['我差点取消修理木门。',false],
 ['我没说要取消修理木门的计划。',false],
 ['我明天修理木门的计划取消了。',false],
 ['假如修理木门取消了，那就逛逛。',false],
 ['我取消了修理雨伞的计划。',false],
 ['修理雨伞改由青松负责。',false],
 ['我把修理雨伞的事取消了。',false],
 ['青松修理木门的事取消了。',false],
 ['修理雨伞的计划取消了。',false],
 ['我现在决定取消修理木门。',true],
 ['上次修理木门取消了，这回照常。',false],
 ['我今天改为修理雨伞。',true]
]
for(const [line,stop] of cases)test('状态与证据 '+line,()=>{
 assert.equal(affectsPlan(line,task,now,now,'今天'),stop)
 assert.equal(Boolean(calendarEdit(line,task,now,now,'今天')),stop)
})
for(const g of [true,false])test('计划变更与复核 '+(g?'群':'私'),async()=>{
 const h=await openHost('.',{start:now,domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'scope-calendar'),cfg:{privateUtcOffset:'+08:00'}})
 let clock=now
 const speak=(c,t)=>c.say(t,clock+=10000)
 try{
  for(const [line,stop] of cases){
   const a=h.chat({g})
   await speak(a,task)
   await speak(a,line)
   const q=await speak(a,ask)
   assert.equal(q.valid(yes),!stop,line)
   if(!stop)assert(q.prompt.includes('修理木门'),line)
   const b=h.chat({g})
   await speak(b,task)
   const start=await speak(b,ask)
   assert(start.valid(yes))
   await speak(b,line)
   assert.equal(start.valid(yes),!stop,'迟到 '+line)
  }
  for(const bad of [0,1,2]){
   const c=h.chat({g})
   const links=[await speak(c,task),await speak(c,'修理木门取消了。'),await speak(c,'我决定继续修理木门。')]
   const res=await speak(c,ask)
   assert(res.prompt.includes('修理木门'))
   assert(res.valid(yes))
   assert(!res.valid('你今天要修理雨伞。'))
   links[bad].entry.recalled=true
   assert(!res.valid(yes),'撤回链中第'+bad+'条')
  }
 }finally{await h.close()}
})
for(const g of [true,false])test('执行时间与决定时间分开 '+(g?'群':'私'),async()=>{
 const h=await openHost('.',{start:now,domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'new-date'),cfg:{privateUtcOffset:'+08:00'}})
 let clock=now
 const speak=(c,t)=>c.say(t,clock+=10000)
 try{
  const tomorrow='你明天要修理木门。',query='我明天要做什么？'
  for(const [change,next] of [
   ['今天先不做了，明天再说。',false],['今天先不做了，明天接着做。',true],
   ['明天再决定。',false],['修理木门改到明天。',true],
   ['今天先不做了，明天再想想。',false],['今天修理木门改为明天。',true]
  ]){
   const c=h.chat({g})
   const link=await speak(c,task)
   await speak(c,change)
   const q=await speak(c,query)
   assert.equal(q.valid(tomorrow),next,change)
   assert.equal(q.prompt.includes('修理木门'),next,change)
   if(next){link.entry.recalled=true;assert(!q.valid(tomorrow))}
  }
  const a=h.chat({g})
  await speak(a,'我明天上午十点要修理木门。')
  const q=await speak(a,query)
  assert(q.valid('你明天上午十点要修理木门。'))
  assert(!q.valid('小梨明天上午十点要修理木门。'))
  await speak(a,'明天下午修理木门取消了。')
  assert(q.valid('你明天上午十点要修理木门。'))
  await speak(a,'修理木门改到上午九点。')
  assert(!q.valid('你明天上午十点要修理木门。'))
  const time=await speak(a,query)
  assert(time.valid('你明天上午九点要修理木门。'))
  assert(!time.valid('你明天上午十点要修理木门。'))
  for(const [x,y] of [['清点长桌','清点圆桌'],['收集银杏种子','收集松树种子']]){
   const room=h.chat({g})
   await speak(room,'我今天要'+x+'。')
   await speak(room,y+'没有取消，'+x+'取消了。')
   const revoked=await speak(room,ask)
   assert(!revoked.valid('你今天要'+x+'。'))
  }
 }finally{await h.close()}
})
