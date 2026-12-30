// Fictional role and identity controls.
import test from 'node:test'
import assert from 'node:assert/strict'
import {groupSourceId} from '../src/group-memory.js'
import {policy,canUse} from '../src/bridge/preferences.mjs'
import {good} from '../src/bridge/continuity.mjs'
import {groupAudience} from '../src/bridge/turn.mjs'
import {memberRecall} from '../src/bridge/recall.mjs'
import {referenceFocus,acceptReference} from '../src/bridge/references.mjs'
import {currentTextOnly} from '../src/bridge/utterance.mjs'

function probe(lines) {
  const key='group:fiction'
  const rows=lines.map((line,i)=>{
    const [senderId,text,replyMessageId]=typeof line==='string'?['A',line]:line
    return {chatKey:key,id:i+1,mid:'fake'+i,senderId,text,replyMessageId,
      ts:Date.UTC(2025,2,2,6)+i*10000,atMe:i===lines.length-1}
  })
  const actor=rows.at(-1),q=actor.text
  const events=rows.map(r=>({id:'e'+r.id,sourceId:groupSourceId(r),speakerId:r.senderId,
    at:r.ts,text:r.text,episodeSource:canUse(r)&&good(r),tags:[]}))
  const store={db:{chats:{[key]:{events}}},eventBySource:(k,s)=>k===key&&events.find(e=>e.sourceId===s)}
  const ctx={chatKey:key,triggerEntries:[actor],assistantNames:['助手'],store:{recent:k=>k===key?rows:[]}}
  const scope=policy(store,key,actor.senderId,actor.ts)
  const route=groupAudience(ctx)
  assert.equal(route,'direct')
  assert.equal(currentTextOnly(actor,q),false)
  const result=memberRecall(store,key,actor,q,scope,ctx,1200,{preferences:true,course:true,daily:true})
    ||referenceFocus(ctx,actor,store,key,scope,route)
  return result
}
function check(label,actual,expected){
  assert.equal(actual,expected,label)
}
test('饮品限定 | 仅一条绿茶证据',()=>{
  const query=type=>probe(['我喜欢喝绿茶','我喜欢喝哪种'+type+'？'])
  assert.match(query('茶')?.prompt??'',/我喜欢喝绿茶/u)
  assert.ok(!query('咖啡')?.prompt)
  check('果汁问题不应引用绿茶',!!query('果汁')?.prompt,false)
})
test('宠物 | 同一动作，互换施受者及替换物种',()=>{
  const ask=(line,animal='猫')=>probe(['我家猫叫栗豆',line,'我家'+animal+'咬了谁？'])
  assert.match(ask('栗豆咬了团酥')?.prompt??'',/栗豆咬了团酥/u)
  check('栗豆是受事',!!ask('团酥咬了栗豆')?.prompt,false)
  check('猫不能证明狗的行为',!!ask('栗豆咬了团酥','狗')?.prompt,false)
})
test('外部助手 | 同义改写及跨分句否定',()=>{
  const ref=probe(['朋友的助手负责优化了这段程序，你怎么看？'])
  assert.equal(ref?.kind,'external')
  assert.equal(acceptReference(ref,'这是另一位助手的工作。'),true)
  for(const draft of ['我负责做并行优化。','我负责做并发优化。','这段程序我改了。','原稿不是我写的，但这段程序我改了。']){
    check(draft,acceptReference(ref,draft),false)
  }
})
test('主持资格 | 只改变否定及回答者',()=>{
  const q='铜钟是不是空的？'
  const ask=(start,who='B')=>probe([['B',start],['C',q],[who,'是','fake1'],q])
  assert.equal(ask('海龟汤是我来主持')?.kind,'puzzle')
  assert.notEqual(ask('海龟汤是我来主持','D')?.kind,'puzzle')
  check('否认主持不应生成裁定',ask('海龟汤不是我来主持')?.kind==='puzzle',false)
})

test('饮品中的限定词和指代不因时态放宽',()=>{
 const ask=(drink,kind)=>probe(['我以前喜欢喝绿茶','我现在喜欢喝'+drink,'我现在喜欢喝什么'+kind+'呀？'])
 for(const [drink,kind,other] of [['苹果汁','果汁','茶'],['红茶','红茶','绿茶'],['摩卡咖啡','咖啡','豆浆'],['芝麻糊','芝麻糊','红糖水']]){
  assert.ok(ask(drink,kind)?.prompt?.includes(drink))
  assert.ok(!ask(drink,other)?.prompt)
 }
})
test('同名和施事不明时不做归因',()=>{
 const named=(action,q)=>probe(['我家猫叫晨雾','我家狗叫绒球',action,q])?.prompt
 assert.ok(named('晨雾抓了小白','我家猫抓了谁？')?.includes('抓了小白'))
 assert.ok(!named('晨雾被小白抓了','我家猫抓了谁？'))
 assert.ok(named('晨雾被小白抓了','我家猫被谁抓了？')?.includes('被小白抓了'))
 assert.ok(named('晨雾把小白抓了','我家猫把谁抓了？')?.includes('把小白抓了'))
 assert.ok(!named('晨雾抓了小白','谁抓了我家猫？'))
 assert.ok(named('小白抓了晨雾','谁抓了我家猫？')?.includes('小白抓了晨雾'))
 assert.ok(!named('小白把绒球抓了','我家狗抓了谁？'))
 assert.ok(!named('绒球没有抓小白','我家狗抓了谁？'))
 assert.ok(!named('有人说晨雾抓了小白','我家猫抓了谁？'))
 assert.ok(!probe(['我家猫叫春分','我家狗叫春分','春分抓了小白','我家猫抓了谁？'])?.prompt)
})
test('外部工作归属按分句核对',()=>{
 const ref={kind:'external'}
 for(const x of ['不是我做的','这段程序是对方写的，我觉得设计挺好。','我没有参与优化。','我可以帮你看看。'])assert.equal(acceptReference(ref,x),true,x)
 for(const x of ['不是我做的，不过我负责完成优化。','这个是我亲自写的。','我没有参与设计但这段是我写的。','后来我维护过它。'])assert.equal(acceptReference(ref,x),false,x)
})

