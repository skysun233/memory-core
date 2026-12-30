import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {openHost,has} from './harness.mjs'
import {answerRequest,missingAnswer,acceptMissingAnswer} from '../src/bridge/answer-support.mjs'
import {withheld,protectedWords,respectsDiscretion} from '../src/bridge/discretion.mjs'

const reports=[
 '昨天整理柜子时我翻出了一盒积木，竟然还挺齐全。',
 '今早翻出来两本我上学时的练习册，封皮还在。',
 '我终于找回了丢在车上的围巾。',
 '我写了段日记，讲的是大家比试谁跑得更快，最后打了平手。',
 '我讲了段趣事，我们比一比谁跳得更远，场边全在鼓掌。'
]
for(const [i,q] of reports.entries())test('完成叙述和从句不触发缺证兜底 '+i,()=>{
 assert.equal(answerRequest(q),undefined)
})
test('保留查找指令、真正的追问和无证据时的限制',()=>{
 for(const q of ['帮我翻出来上次我写的那段原话。','请找出我之前发的那条消息。',
  '我翻出来一本笔记，你上次说的原话是什么？','我之前写了谁跑得更快',
  '找出一条我上次发的消息。','翻出来两句我写的原话。','我上次说的那场比赛谁最厉害',
  '我说要比一比谁游得更快，后来我选了谁？']){
  assert.equal(missingAnswer(q)?.kind,'missing-answer')
  assert(!acceptMissingAnswer(q,'我听着呢。'))
  assert(!acceptMissingAnswer(q,'你说的是青藤。'))
  assert(acceptMissingAnswer(q,'能补充一下关键词吗？'))
 }
})

const source='我准备了琉璃纸鸢，先别让大家知道。'
const reply='系上银色铃铛会很悦耳。'
const echo='我看见有人写了「琉璃纸鸢」。'
test('本轮引用受限材料不授予复述许可',()=>{
 const rows=[source,reply,echo].map((text,i)=>({id:String(i),kind:'speech',speakerId:'a',at:i+1,text}))
 Object.assign(rows[1],{kind:'self',speakerId:'agent',replyTo:'0'})
 const privateIds=withheld(rows,10)
 assert.deepEqual([...privateIds].sort(),['0','1','2'])
 const scope={privateIds,shield:protectedWords(rows,privateIds)}
 for(const item of [source,reply,echo]){
  assert(!respectsDiscretion(scope,'有人贴了「'+item+'」','「'+item+'」'))
 }
 assert(!respectsDiscretion(scope,echo,'琉 璃 纸 鸢。'))
 assert(respectsDiscretion(scope,echo,'后来怎么样了？'))
})

for(const g of [true,false])test('分享保留发前核对，限制原话、引用及关联答复 '+g,async()=>{
 const h=await openHost('.',{domain:path.join(process.env.QA_SCRATCH,'neutral')})
 try{
  for(const [i,q] of reports.entries()){
   const chat=h.chat({g,prefix:'story'+i})
   chat.sent(await chat.say(source),reply)
   await chat.say(echo,h.advance(60000))
   const turn=await chat.say(q,h.advance(60000))
   for(const item of [source,reply,echo,'琉璃纸鸢','银色铃铛']){
    assert(!has(turn.prompt,item))
    assert(!turn.valid('「'+item+'」'))
   }
   for(const d of ['这段经历真有意思。','接着讲吧，我很好奇。'])assert(turn.valid(d),'neutral '+i)
   assert(!turn.valid('都靠我。'))
   assert(!turn.valid('你记反了，上次明明正好相反。'))
   assert(!turn.valid('你说过这事不宜公开。'))
   const id=turn.ctx.sessionId
   turn.ctx.sessionId+='x'
   assert(!turn.valid('真有趣呀。'))
   turn.ctx.sessionId=id
   turn.entry.text+='改'
   assert(!turn.valid('真有趣呀。'))
   turn.entry.text=q
   assert(turn.valid('真有趣呀。'))
   h.advance(120001)
   assert(!turn.valid('真有趣呀。'))
  }
 }finally{await h.close()}
})

test('限制和内容在同一分句内，保留限制后的实质内容',()=>{
 const rows=['先别让大家知道我准备了琉璃纸鸢。',echo].map((text,i)=>({
  id:String(i),kind:'speech',speakerId:'a',at:i+1,text
 }))
 const privateIds=withheld(rows,10)
 assert(privateIds.has('0'))
 assert(privateIds.has('1'))
 const scope={privateIds,shield:protectedWords(rows,privateIds)}
 assert(!respectsDiscretion(scope,'今天风很大。','琉璃纸鸢！'))
 assert(respectsDiscretion(scope,'今天风很大。','大家知道今天的风有多大吗？'))
})
