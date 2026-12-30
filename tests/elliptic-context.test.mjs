import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {openHost} from './harness.mjs'
import {expectation,ellipticResult} from '../src/bridge/anticipation.mjs'

const at=Date.parse('2026-09-03T12:25:00+08:00')
const pending='我正在修八音盒，修好就回来跟你说一声。'
const second='我在装落地灯，只剩底座了。'
const resolved='落地灯装好了。'
const current='可算弄好了！'
const choose=(history,text=current)=>expectation({text,at,rows:history.slice().reverse()
 .map((text,slot)=>({text,slot,gaps:0,at:at-(slot+1)*180000}))},200)

test('短结果须有唯一目标，较近或较强的目标均不能胜出',()=>{
 for(const history of [[pending,second],[second,pending],
   [pending,'我在修钟'],['我在修红色台灯，只差一步了','我在修蓝色台灯，只差一步了'],
   ['我正在写游记，同时还在画插画，只剩结尾了。'],
   ['我在写游记，我也在画插画，只剩一笔了。']]){
  assert.equal(choose(history),undefined,history.join('/'))
 }
 assert.equal(choose([pending,second,resolved])?.slot,2)
 assert.equal(choose([pending,second,'台历装好了。']),undefined)
 assert.equal(choose([pending,'八音盒修好了。']),undefined)
 assert.equal(choose([resolved,pending])?.slot,0)
 assert.equal(choose([pending,'我准备下个月再装落地灯，装好再报信。']),undefined)
})
test('未开始、转述、已收尾以及仅描述外观均不产生接话依据',()=>{
 for(const s of ['等有空再写游记，只差末尾一段。','我准备下个月再开始练篆刻，到时回来报个信。',
  '等周三才开始做，做好回来报个信。','我在想等放假再修，修好就回来告诉你。',
  '八音盒的铜片是金色的，光线下很好看。','我刚把八音盒修好了。','邻居说他在做壁挂，做好会回来报信。',
  '我在装模型，最后那片也装好了。','我刚去看了一眼，还是觉得很喜欢。']){
  assert.equal(choose([s]),undefined,s)
 }
 for(const text of ['搞定了没？','花盆摆好了。','我说错了，其实还没开始。','刚才你说了什么？'])
  assert.equal(ellipticResult(text),false)
})
test('重复试验保留当前尝试，不把别的困难合成同一件事',()=>{
 const b='刚调了一遍，水车还是转不动。'
 assert.equal(choose(['水车一直转不动，试了好几回。',b])?.slot,0)
 assert.equal(choose(['挂锁一直打不开，试了好几回。',b]),undefined)
})
test('口语语气变化保留同一约定，答复不引述原句',()=>{
 for(const q of ['我终于做完了。','弄好啦','这下成咯','收工！']){
  const p=choose([pending],q)
  assert.equal(p?.slot,0,q)
  assert.ok(p.brief&&!p.prompt.includes('八音盒'))
 }
})
for(const g of [false,true])test('宿主重查实际依据及消歧行 '+g,async()=>{
 const host=await openHost('.',{domain:path.join(process.env.QA_SCRATCH,'elliptic')})
 try{
  let n=0
  async function replay(history,query=current){
   const chat=host.chat({g,prefix:'synthetic'+ ++n})
   const entries=[]
   for(const [i,s] of history.entries())entries.push((await chat.say(s,at-(history.length-i)*180000)).entry)
   return {entries,q:await chat.say(query,at)}
  }
  const answer='辛苦啦，歇口气吧。'
  for(const history of [[pending,second],[pending,'我刚才说错了，先不修了。'],
    ['我打算下周日才动手做那本纪念册，到时候再回来报信。']]){
   const {q}=await replay(history)
   assert.doesNotMatch(q.prompt,/可能的前情|本人近况线索|同一发言人此前原话|八音盒|落地灯|纪念册/)
   assert.ok(q.valid(answer))
  }
  for(const [history,index] of [[[pending,'今天的晚霞特别漂亮。'],0],[[pending,second,resolved],2],
   [[pending,second,resolved],0]]){
   const {entries,q}=await replay(history)
   assert.match(q.prompt,/稍后再聊进展/)
   assert.ok(q.valid(answer))
   assert.ok(!q.valid('都是听我的建议才弄好的。'))
   entries[index].recalled=true
   assert.ok(!q.valid(answer))
  }
  const {entries,q}=await replay([pending])
  assert.match(q.prompt,/稍后再聊进展/)
  entries[0].text='我正在修座钟，修好就回来跟你说一声。'
  assert.ok(!q.valid(answer))
 }finally{await host.close()}
})
