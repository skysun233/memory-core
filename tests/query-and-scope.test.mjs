import {test} from 'node:test'
import assert from 'node:assert/strict'
import {acceptMissingAnswer} from '../src/bridge/answer-support.mjs'
const question='前天你给我那辆会转圈的玩具车起过什么名字？'
test('线索的追问可以跨逗号，仍不能借追问塞进未说过的名字',()=>{
 for(const text of ['没法确认我当时给玩具车起了什么名字。还记得相关的词，或者大概时间吗？','你还记得当时大概几点聊的，或者有什么关键词吗？','我还没找准那次的记录。你有原文吗？','我怕把下半句记串了。可以发给我一段原文吗？'])assert.ok(acceptMissingAnswer(question,text),text)
 for(const text of ['我记得叫圆圆。','我不确定是不是叫小风车。','我没找到。你还记得关键词，或者就是飞轮吗？','我没找到。我当时起的名字是飞鱼吧？','我记不太清到底是青柠还是蓝鲸了。','还记得时间，或者当时你说的就是小风车吗？','我记不清了，但肯定是小旋风。'])assert.equal(acceptMissingAnswer(question,text),false,text)
})
test('口头不确定不能代替来源',()=>{
 assert.equal(acceptMissingAnswer(question,'记得关键词吗？对了，我早就帮你选好了叫树叶。'),false)
 assert.equal(acceptMissingAnswer(question,'我不知道它是不是小鱼，但是你说过就叫贝壳。'),false)
 assert.equal(acceptMissingAnswer(question,'还记得时间，或者能把原文发我吗？'),true)
})
