import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import {openHost} from './harness.mjs'
import {activeDuty,dutyUpdate,reviewDecision} from '../src/bridge/plan-status.mjs'
const start=Date.parse('2031-03-10T11:43:00+08:00')
const role='幕布升降', claim='我来负责幕布升降。', offer='我建议幕布升降改由冬青负责。'
const give='幕布升降已转交给冬青负责。',take='我接手幕布升降。',question='谁负责幕布升降？'
for(const [sentence,state] of [
 [claim,'claim'],[take,'claim'],[offer,'pending'],[give,'left'],
 ['幕布升降原本是我负责。',undefined],['有人提议幕布升降由我负责。',undefined],
 ['他替我答应了我负责幕布升降。',undefined],['听说我负责幕布升降。',undefined],
 ['春草要求我负责幕布升降，我拒绝了。',undefined],['幕布升降谁负责？',undefined],
 ['幕布升降这事我已退出。','left'],['我昨天看见了幕布升降。',undefined],
 ['幕布升降尚未完成。',undefined],['幕布升降快要完成。',undefined],
 ['我不再负责幕布升降。','left'],['我来负责幕布清洁。',undefined],
 ['我只是照着念，“我负责幕布升降”。',undefined]
])test('本人表态 '+sentence,()=>assert.equal(dutyUpdate(sentence,role),state))
const people=[['7600121','春草'],['7600122','冬青'],['7600123','云朵']]
function utter(i,s,order=1){
 const [speakerId,who]=people[i]
 return {at:start+order*9000,kind:'statement',sourceId:'in:'+speakerId+':'+order,speakerId,who,text:s}
}
test('同名、同一时间冲突与旁人的转述',()=>{
 const hit=utter(0,claim)
 const update=utter(1,take,3)
 assert(!activeDuty([hit,update],role,start+40000))
 assert(!activeDuty([hit,utter(0,give)],role,start+40000))
 assert.equal(activeDuty([hit,{...update,forwarded:true}],role,start+40000).label,'春草')
 assert.equal(activeDuty([hit,{...utter(1,'是这样。',3),who:'春草'}],role,start+40000).label,'')
 assert.equal(activeDuty([hit,utter(0,give,2),update],role,start+40000).label,'冬青')
 assert.equal(activeDuty([hit,utter(1,give,2)],role,start+40000).label,'春草')
})
for(const [line,ok] of [
 ['春草目前仍负责幕布升降。',true],['冬青目前仍负责幕布升降。',false],
 ['幕布升降由冬青负责。',false],['今天幕布升降是春草负责。',true],
 ['幕布升降的负责人是冬青。',false],['目前还不能确认。',true],
 ['你负责幕布升降。',false],['请问你是否负责幕布升降？',true]
])test('明确分工与名字 '+line,()=>assert.equal(reviewDecision({kind:'duty',title:role,label:'春草',who:people[0][0]},line),ok))
test('新消息只否定已变化的结论，旧分工不出现在迟到的生成请求中',async()=>{
 const host=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'holders'),start})
 try {
  for(const beforeGeneration of [false,true])for(const kind of ['leave','other','ack','compete','quiet']){
   const room=host.chat()
   function say(i,s,run=true){
    const [senderId,senderName]=people[i]
    return room.say(s,host.advance(4000),{senderId,senderName},run)
   }
   await say(0,claim)
   const q=await say(2,question,!beforeGeneration)
   if(kind==='leave')await say(0,'幕布升降我正式退出了。')
   if(kind==='other')await say(1,'幕布升降我不做了。')
   if(kind==='ack')await say(0,'幕布升降快要完成了。')
   if(kind==='compete')await say(1,take)
   if(kind==='quiet')await say(2,'先别回复。')
   if(beforeGeneration)await host.api.hooks['before-llm-messages'](q.ctx)
   const expect=kind==='other'||kind==='ack'
   if(beforeGeneration)assert.equal(q.ctx.messages.some(m=>m.content.includes(claim)),expect,kind)
   assert.equal(q.valid('春草目前仍负责幕布升降。'),expect,kind)
   assert(!q.valid('冬青目前仍负责幕布升降。'))
  }
 }finally{await host.close()}
})
for(const review of [true,false])for(const group of [true,false])test('可选复核不能绕开被动提醒的范围 '+review+' '+group,async()=>{
 const h=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'passive'),start,cfg:{groupReplyReview:review}})
 try{
  for(const line of ['我的桦木笔盒打不开','最近手头有点紧，桦木笔盒先留着','我还在还车贷，桦木笔盒先留着']){
   const c=h.chat({g:group})
   await c.say(line,start)
   const r=await c.say('那个桦木笔盒适合贴花吗？',start+120000)
   assert(!r.prompt.includes(line))
   assert(r.valid('可以用小一点的贴花试试。'))
  }
 }finally{await h.close()}
})

