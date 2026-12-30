import test from 'node:test'
import assert from 'node:assert/strict'
import {expectation,updateShape} from '../src/bridge/anticipation.mjs'
const check=(texts,text='终于搞定了。',age=6,flags={})=>{
 const at=2066000000000
 const rows=texts.map((v,slot)=>({slot,at:at-(age+slot)*60000,text:v,gaps:0,...flags}))
 return expectation({text,at,mode:'group',rows,competing:!!flags.competing},180)
}
const report='我正在拼书架，装好就回来报个信。'
const last='我在给礼袋扎蝴蝶结，就差最后两只了。'
for(const word of ['成了','终于搞定了。','总算能休息了！','舒服啦','还是不行'])test('明确等待后续，仍不推断事件 '+word,()=>{
 assert.equal(updateShape(word),'short')
 const p=check([report],word)
 assert.ok(p)
 assert.ok(p.brief&&!p.prompt.includes('书架')&&!p.prompt.includes('蝴蝶结')&&p.prompt.includes('不确定'))
})
test('明确快收尾的活动适用，普通描述不借机变成进展',()=>{
 assert.ok(check([last]))
 for(const s of ['昨天路过街口，发现一家花店。','明天再去修鞋架，应该来得及。','我听说小林就差最后一步了。','我出门买点早餐。','我把水杯换了个位置。'])assert.equal(check([s]),undefined)
})
test('两件事情彼此竞争，时间距离不能替代证据',()=>{
 assert.equal(check([last,report]),undefined)
 assert.equal(check([report,last]),undefined)
 assert.equal(check([last],'成了',90),undefined)
 assert.equal(check([report],'成了',320),undefined)
 assert.equal(check([report],'成了',3,{competing:true}),undefined)
 assert.equal(check([report],'成了',3,{segment:true}),undefined)
})
test('没有材料和新请求均不构造预期',()=>{
 for(const q of ['成了吗？','新闻说他成功了。','我朋友终于搞定了。','帮我检查一下。','这个词到底是什么意思？','请记住我成功了。','如果搞定了就好了。'])assert.equal(check([report],q),undefined)
 assert.equal(check([]),undefined)
})
