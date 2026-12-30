// Independent rooms. Simulation time never changes the OS clock.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import {openHost} from './harness.mjs'
import {supportsSchedule,dayCoordinates,proposedChange,affectsPlan} from '../src/bridge/plan-status.mjs'
import {avoidsInventedIncident} from '../src/bridge/incidents.mjs'
import {acceptsCountWording} from '../src/bridge/expectation.mjs'
import {withCalendarOffset} from '../src/civil-time.js'
const at=Date.parse('2028-02-29T23:59:00+08:00')
const after=Date.parse('2028-03-01T08:50:00+08:00')
const task='我明天要整理地图。'
const schedule=(t,minutes=480,source=task)=>({task:source,source,when:'明天',coordinates:withCalendarOffset(minutes,()=>dayCoordinates(t,'明天'))})
for(const [offset,ts,line,accept] of [
 [480,at,'你明天要整理地图。',true],[480,at,'下个月要整理地图。',true],[480,at,'这个月要整理地图。',false],
 [480,at,'你明天要整理菜单。',false],[480,at,'过了今晚就整理地图。',true],[480,at,'下周要整理地图。',false],
 [480,at,'你明天上午去整理地图。',false],[480,at,'你明早要整理地图。',false],[480,at,'明天的事，你想约几点？',true],
 [480,at,'你明天要整理地图，慢一点也没关系。',true],[480,at,'你明天下午三点整理地图。',false],
 [480,at,'3月1日整理地图。',true],[480,at,'3月2日整理地图。',false],[480,at,'我记得你要整理地图。',true],
 [480,after,'下月要整理地图。',false],[-300,at+600000,'下个月整理地图。',true],[480,at+600000,'下个月整理地图。',false]
])test('当时可核验的日期精度 '+offset+' '+ts+' '+line,()=>assert.equal(supportsSchedule(schedule(ts,offset),line),accept))
test('约定具体时段后只允许该精度',()=>{
 const s=schedule(at,480,'我明天下午三点要整理地图。')
 assert(supportsSchedule(s,'你明天下午三点要整理地图。'))
 assert(supportsSchedule(s,'你明天下午要整理地图。'))
 assert(!supportsSchedule(s,'你明天下午四点要整理地图。'))
})
for(const [word,pending] of [
 ['我建议把整理地图交给小鹿负责。',true],['我建议整理地图改由小鹿负责。',true],
 ['如果整理地图改由小鹿负责，我就休息。',false],['我建议打伞改由小鹿负责。',false],
 ['我没说要换人。',false],['我提议整理地图换人。',true]
])test('计划与建议分开 '+word,()=>assert.equal(proposedChange(word,task),pending))
for(const [line,keep] of [
 ['你指的是哪次？',true],['我没找到可靠记录，能给个关键词吗？',true],
 ['你说的是那次抽签吗？我还没法确认。',true],['我说的是绿风车。',false],
 ['我昨天回复了。',false],['我记得。',false],['我记不清了，但是你选了蓝色。',false],
 ['我昨天说的是珍珠。',false],['你上次投给蓝队一票。',false],['你记得大概时间吗？',true],
 ['你要我找的是哪条消息呢？',true],['我还不能确定你说的是哪一次。',true],['我没印象。',true]
])test('缺证情形下的澄清和陈述 '+line,()=>assert.equal(avoidsInventedIncident(line),keep))
for(const [line,keep] of [
 ['你的愿望实现了。',false],['你还在盼明信片。',false],['我不能确认你的愿望实现了。',true],
 ['是你之前期待的那种吗？',true],['两封呀，先拆哪封？',true]
])test('数量并不确认收件人或意愿 '+line,()=>assert.equal(acceptsCountWording('来了两封',line),keep))
for(const g of [true,false])test('从提问到发送的状态变化 '+(g?'群':'私'),async()=>{
 const host=await openHost('.',{start:after,domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'schedule'),cfg:{privateUtcOffset:'+08:00'}})
 try{
  for(const [text,accept] of [
   ['我明天改为修理纸鸢。',false],['我明天整理地图的安排取消了。',false],
   ['整理地图改由小禾负责。',false],['我建议整理地图改由小禾负责。',false],
   ['我没把整理地图交给小禾负责。',true],['我看到两只雨燕。',true]
  ]){
   assert.equal(affectsPlan(text,task),!accept)
   const chat=host.chat({g})
   await chat.say(task,after-150000)
   const req=await chat.say('我明天要做什么？',after)
   const line='你明天要整理地图。'
   assert(req.prompt.includes(task))
   assert(req.valid(line))
   await chat.say(text,after+20000)
   assert.equal(req.valid(line),accept,text)
  }
  for(const again of [false,true]){
   const c=host.chat({g})
   const wish='我希望收到一封明信片'
   await c.say(wish,after-600000)
   await c.say('我不再希望收到明信片了',after-480000)
   const renewed=again&&await c.say(wish,after-360000)
   const rep=await c.say('来了两封',after)
   // A verified span may omit the leading pronoun.
   assert.equal(rep.prompt.includes('希望收到一封明信片'),again)
   assert(rep.valid('有两封呀，先看哪一封？'))
   assert(!rep.valid('你的愿望实现了。'))
   if(renewed){
    renewed.entry.recalled=true
    assert(!rep.valid('有两封呀，先看哪一封？'))
   }
  }
  const room=host.chat({g})
  const req=await room.say('给我的纸飞机取个名吧。',after-70000)
  const word='我叫它飞羽号。'
  room.sent(req,word,after-40000,{receipt:{status:'failed'}},false)
  const out=await room.say('你今天对我说了什么？',after)
  assert(!out.prompt.includes(word))
  assert(out.valid('能给个关键词吗？'))
  assert(!out.valid('我今天说的是飞羽号。'))
 }finally{await host.close()}
})

