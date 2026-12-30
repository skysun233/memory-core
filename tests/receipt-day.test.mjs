import {test} from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import {openHost} from './harness.mjs'
import {avoidsInventedIncident} from '../src/bridge/incidents.mjs'
const t=Date.parse('2030-05-02T12:30:00+08:00')
const q='我提到的雪棉，是你昨天告诉我的名字吗？'
for(const [s,want] of [
 ['我昨天说的是雪棉。',false],['我昨天说的好像是雪棉。',false],
 ['我昨天说的不就是雪棉吗？',false],['我昨天说的是雪棉，对吧？',false],
 ['我昨天肯定没说过雪棉。',false],['我记不太清，但昨天说的应该是雪棉。',false],
 ['我昨天说的是不是霜月呀？',false],['我没法确认，会不会是霜月？',false],
 ['你指的是哪一次呀？',true],['我没法确认昨天说的是不是雪棉。',true],
 ['雪棉是你这次提到的，昨天那句我还核对不了。',true],
 ['我这边没找到昨天那句话，能给个关键词吗？',true],
 ['你指的是雪棉吗？',true],['你说的是哪回？',true]
])test('未确认送达的猜测与澄清 '+s,()=>assert.equal(avoidsInventedIncident(s,q),want))
for(const group of [false,true])test('给出名称也需要原始回复、同一天及对应收件人 '+group,async()=>{
 const h=await openHost('.',{start:t-86400000,domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'wording'),cfg:{privateUtcOffset:'+08:00'}})
 try{
  for(const state of ['sent','failed','recalled','wrong','different','repeat',...(group?['other']:[])]){
   const room=h.chat({g:group})
   const at=t-(state==='wrong'?600000:86400000)
   const line='小棉团取名叫'+(state==='different'?'红枣':'雪棉')+'吧。'
   const r=await room.say('给手工小棉团取个名字吧。',at,state==='other'?{senderId:'7456321',senderName:'果冻'}:{})
   const answer=room.sent(r,line,at+3200,state==='failed'?{receipt:{status:'failed'}}:{},state!=='failed')
   if(state==='recalled')answer.entry.recalled=true
   if(state==='repeat'){
    const r2=await room.say('那个手工绣球也想要个名字。',at+300000)
    room.sent(r2,'绣球也叫雪棉。',at+304000)
   }
   const r3=await room.say(q,t)
   assert.equal(r3.prompt.includes(line),state==='sent',state)
   assert(r3.valid('你指的是哪一次呀？'),state)
   assert.equal(r3.valid('我昨天说的是雪棉。'),state==='sent',state)
   if(state==='sent'){
    answer.entry.recalled=true
    assert(!r3.valid('我昨天说的是雪棉。'))
   }
  }
 }finally{await h.close()}
})

