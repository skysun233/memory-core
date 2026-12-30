import test from 'node:test'
import assert from 'node:assert/strict'
import {activeDuty,reviewDecision} from '../src/bridge/plan-status.mjs'
import {answerRequest,missingAnswer} from '../src/bridge/answer-support.mjs'
const title='校对书单'
const names=['雨花','秋霜','白羽']
function story(...rows){
 const events=rows.map(([person,text],i)=>({
  id:11+i,speakerId:'7'+person,who:names[person],at:i+1,kind:'statement',text
 }))
 const selected=activeDuty(events,title,100)
 if(!selected)return {kind:'duty',title}
 return {kind:'duty',title,who:selected.id,...selected}
}
const first=[0,'校对书单我来。']
const next=[1,'我来负责校对书单。']
const quits=[0,'校对书单我退出了。']
const change=story(first,quits,next)
const relay=story(first,[0,'校对书单已经转交给秋霜负责。'],next)
test('当前承诺可以成立，不反推交接',()=>{
 assert.equal(change.successor,true)
 assert.equal(change.handoff,false)
 assert.equal(change.label,'秋霜')
 assert.equal(relay.handoff,true)
 assert.equal(relay.label,'秋霜')
 assert.equal(story(first,[0,'校对书单已经转交给白羽负责。'],next).handoff,false)
 assert.equal(story(first,[0,'校对书单已经转交给秋霜负责。']).who,undefined)
})
for(const [st,draft,ok] of [
 [change,'秋霜负责校对书单。',true],
 [change,'校对书单改由秋霜负责了。',true],
 [change,'秋霜认领了校对书单，无法确认有没有完成。',true],
 [change,'雨花把校对书单转交给秋霜负责。',false],
 [change,'秋霜负责校对书单，我看已经完成了。',false],
 [change,'秋霜负责校对书单，上面已经授权了。',false],
 [change,'秋霜负责校对书单，白羽也负责。',false],
 [change,'秋霜负责校对书单，不过白羽也接了。',false],
 [change,'秋霜负责校对书单和白羽一起。',false],
 [change,'他负责校对书单。',false],
 [relay,'雨花把校对书单转交给秋霜负责。',true],
 [relay,'秋霜把校对书单转交给雨花负责。',false],
 [story(),'还没法确认谁接手。',true],
 [story(),'已经定好由雨花去校对书单。',false],
 [story(),'我没法确认，但是秋霜负责校对书单。',false]
])test('核对每个主张 '+draft,()=>assert.equal(reviewDecision(st,draft),ok))
test('认领与不相干的就医细节分开',()=>{
 const a=story([0,'我来负责校对书单，明天复诊。'])
 assert.equal(a.excerpt,'我来负责校对书单')
 assert.equal(a.proof[0].text,'我来负责校对书单，明天复诊。')
})
test('登记名字和本人认领有区别',()=>{
 const self=[0,'我来顶上，校对书单填雨花。']
 assert.equal(story(self).label,'雨花')
 assert.equal(story([1,self[1]]).who,undefined)
 assert.equal(story([0,'校对书单填雨花吧。']).who,undefined)
})
test('补写或评价请求不该退回成记忆缺失',()=>{
 for(const q of ['你刚才写的那句顺口吗？','你刚才写的那句通顺吗？','你当时写的那句合适吗？'])assert.equal(answerRequest(q),undefined)
})
test('只找到提问时不能充当已答',()=>{
 const q='你当时写的后半句是什么？'
 const own={kind:'own',used:[{kind:'statement'}],prompt:'我问过'}
 assert.equal(missingAnswer(q,own)?.kind,'missing-answer')
 assert.equal(missingAnswer(q,{...own,kind:'reply',used:[...own.used,{kind:'self'}]}),undefined)
})
