// Fictional language cases. No platform, persistent store, clock or file fixtures.
import test from 'node:test'
import assert from 'node:assert/strict'
import {answerRequest,missingAnswer,acceptMissingAnswer} from '../src/bridge/answer-support.mjs'

for(const [role,questions] of [
 ['own',[
  '我上次跟你说想学的那套手势叫什么来着？',
  '上回我说过要先拿哪一盒？',
  '我给练习曲起的名字，你还记得吗？',
  '大家分配台前工作时，我自己揽了哪件？',
  '我刚刚那条消息的原话是什么？',
  '你还记得我之前怎么形容那场霜吗？'
 ]],
 ['reply',[
  '关于换乘，我上次问你以后，你回我的原话是什么？',
  '你给我那条答复的后半句是什么？',
  '你以前给我写过一句招呼，原文怎么说？',
  '当初轮到你出主意，你建议先做什么？',
  '试演的时候，你最后选的哪一个？',
  '我这次说的「云栈」，是你昨天告诉我的名字吗？',
  '把你上一次回复我的内容念一遍。'
 ]],
 ['unknown',['前一条的原话是什么？','上回聊的那句怎么说来着？']]
])for(const q of questions)test('追问者和原发言人 '+q,()=>{
 assert.equal(answerRequest(q)?.role,role)
 const selection=missingAnswer(q)
 assert.equal(selection.kind,'missing-answer')
 assert.equal(selection.isolate,true)
 assert.deepEqual(selection.used,[])
 assert.equal(selection.prompt,undefined)
 assert.ok(!selection.hint.includes(q))
})

for(const q of [
 '你说怎么修比较划算？','你建议我给窗台放什么？','我昨天买了个新架子，今天怎么安装？',
 '你刚才写的那句顺口吗？','我刚才说的只是一个例子，现在帮我写个通知好吗？',
 '上周我提的那个节目，接下来怎么改？','之前提过的诗句，帮我续写一段。',
 '如果我说那是旧版，你会怎么回我？','把「我上次讲了什么？」翻译成英文。',
 '「你之前发的是什么？」这句的标点对吗？','他问我上次选了什么，怎么回更礼貌？',
 '不用回忆我昨天说的，给我想个新句子。','我上次交的稿子刚收到回复。','还记得我吗？',
 '/查 我上次说了什么？',null,42,'','字'.repeat(401)
])test('无独立追问 '+String(q).slice(0,40),()=>{
 assert.equal(answerRequest(q),undefined)
 assert.equal(missingAnswer(q),undefined)
})

const query='之前你为展览提的标题，我只记得「云栈」，原话是什么？'
test('缺证兜底不能越过既有决定或增添证据',()=>{
 for(const x of [
  {kind:'current'},{kind:'send-status'},{kind:'progress-link'},{kind:'quiet',plan:[]},
  {kind:'uncertain',schedule:{}},{kind:'uncertain',prompt:'说明'},
  {kind:'reply',used:[{id:1}]},{kind:'own',used:[{id:2}]},{used:[]}
 ])assert.equal(missingAnswer(query,x),undefined)
 const x=Object.freeze({kind:'uncertain',isolate:true})
 assert.equal(missingAnswer(query,x)?.kind,'missing-answer')
 assert.equal(acceptMissingAnswer(query),true)
})

for(const draft of [
 '我没找到你说的那一条。','我不确定。能给个关键词吗？','你指的是哪次？',
 '我记不清了。','我还不能确认昨天说的是不是云栈。','你是指「云栈」吗？',
 '你还记得大概时间吗？','可以把原文贴过来吗？','标题我没法核对，你还有截图吗？',
 '上次那条回复有没有送到你那儿，我没法核实。','当时的答复我这里没有记录。',
 '能补充一下上下文吗？','你想让我重新拟一个标题吗？','需要我现在再帮你想一版吗？',
 '我没法确认以前的说法。要是你愿意，我可以重新比较两个版本。'
])test('允许求证和另提帮助 '+draft,()=>assert.equal(acceptMissingAnswer(query,draft),true))

for(const draft of [
 '云栈呀。','我说的就是云栈。','我昨天肯定没说过云栈。','已经发给你了。','我记得。',
 '叫风筝桥。','「风筝桥」是你自己取的。','别按我上次写的风筝桥印刷。',
 '哪有那么复杂，就继续用原来的吧。','我没找到记录，但是先把风筝桥印上。',
 '我没法确认我当时有没有推荐风筝桥。','我不能保证是风筝桥。','风筝桥我也说不准。',
 '我只记得开头是风。','我不是推荐过风筝桥吗？','风筝桥不是你起的吗？',
 '你还记得我上次提的风筝桥是哪天吗？','你能把我提的风筝桥再贴一遍吗？',
 '我不确定。你指的是「风筝桥」吗？','我不知道，会不会是风筝桥？',
 '我没法确认。\n我选的是紫色。','能给个关键词吗？你说的就是白色。',
 '能再贴一下原文吗？我\u200b当时说的是荧光蓝。','只有一句，紫色。','',42
])test('否定、猜测、反问及安排不能代替证据 '+draft,()=>{
 assert.equal(acceptMissingAnswer(query,draft),false)
})

test('问题带来的词只供澄清，重复调用不改变结论',()=>{
 for(const word of ['流沙','秋渡','玉荫','P-41']){
  const q='「'+word+'」是你昨天提过的名字吗？'
  const clarify='你指的是「'+word+'」吗？'
  assert.equal(acceptMissingAnswer(q,clarify),true)
  assert.equal(acceptMissingAnswer(query,clarify),false)
  assert.equal(acceptMissingAnswer(q,'就是「'+word+'」。'),false)
  assert.equal(acceptMissingAnswer(q,clarify),true)
 }
})
