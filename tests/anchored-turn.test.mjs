import test from 'node:test'
import assert from 'node:assert/strict'
import {anchoredQuery,anchoredTurn} from '../src/bridge/anchored-turn.mjs'
const use=(q,words,answers=[],bad=[],mutation=()=>{})=>{
 const records=words.map((text,i)=>({text,id:i+1,at:i+1}))
 const replies=answers.map(id=>({replyTo:id,at:id+.2}))
 mutation(records)
 return anchoredTurn(anchoredQuery(q),{records,replies,usable:e=>!bad.includes(e.id),pair:e=>records.find(x=>x.id===e.replyTo)})
}
const request='我说开始封箱之后、我通知本次结束之前，我说牛皮绳根数的那句原话是什么？'
const middle=['牛皮绳有八根。','开始封箱吧。','牛皮绳剩五根。','本次结束。','牛皮绳补了九根。']
test('时间区间外的相同主题不参与选择',()=>{
 assert.deepEqual(use(request,middle)?.events.map(x=>x.id),[3])
 assert.equal(use(request,middle.slice(1).filter(s=>!s.includes('五'))),undefined)
 assert.equal(use(request,[...middle,middle[1]]),undefined)
 assert.equal(use(request,middle,[],[2]),undefined)
 assert.equal(use(request,middle,[],[],rows=>rows[1].at=4),undefined)
 assert.equal(use(request,middle.map((s,i)=>i===2?'尼龙绳剩五根。':s)),undefined)
})
const asked='我反复问了几次「周末车位好找吗？」，你对我第二次提问的回复是怎么说的？'
const repeat=['周末车位好找吗？','是周六出发吗？','周末车位好找吗？','周末车位好找吗？']
test('先定位第几次提问再找答复，不用后来的答复补空位',()=>{
 assert.deepEqual(use(asked,repeat,[3])?.events.map(x=>x.id||x.replyTo),[3,3])
 assert.equal(use(asked,repeat,[1,4]),undefined)
 assert.equal(use(asked,repeat,[3,3]),undefined)
 assert.equal(use(asked,repeat,[3],[1]),undefined)
 assert.equal(use(asked,['他问周末车位好找吗？',...repeat],[3,4]),undefined)
})
