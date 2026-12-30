import {tmpdir as qaTemporaryRoot} from 'node:os'
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {openHost} from './harness.mjs'
import {answerRequest} from '../src/bridge/answer-support.mjs'
import {exchangeRequest,selectExchange} from '../src/bridge/exchange-evidence.mjs'

const choice={
 query:'你说我海报选什么字体来着？',
 text:'我那张海报选哪种字体好？',answer:'选圆体字吧。',
 near:'我的海报选什么底色？',other:'用浅绿。'
}
const extra={
 query:'南岸合唱节彩排前，你额外建议我准备的那件是什么？',
 text:'还有什么适合准备去参加南岸合唱节？',answer:'再添个便携节拍器。',
 near:'南岸合唱节我已经准备好了谱架。',other:'谱架够用了。'
}
for(const item of [choice,extra]){
 const {query,text,answer,near,other}=item
 test('先唯一定位问题，再检查该轮的答复 '+query,()=>{
  assert.equal(answerRequest(query)?.role,'reply')
  const request=exchangeRequest(query)
  const pick=rows=>selectExchange(request,rows)
  const correct={text,answer},adjacent={text:near,answer:other}
  assert.deepEqual(pick([correct,adjacent])?.indices,[0])
  assert.deepEqual(pick([adjacent,correct])?.indices,[1])
  for(const rows of [[adjacent],[{text},adjacent],[correct,{text}],[correct,correct],
   [{text,answer:'我不确定。'}],[{text,answer:'你想用哪一种？'}]])
   assert.equal(pick(rows)?.abstain,true)
 })
}
test('不要用新问题、转述或局部重合作为定位依据',()=>{
 for(const query of ['你说我海报选什么字体好？','你觉得我海报选什么字体合适？','假如你说我海报选什么字体来着？',
  '把「你说我海报选什么字体来着？」翻译成英文。'])
  assert.equal(exchangeRequest(query)?.focus,undefined)
 for(const [item,text] of [[choice,'我的请柬选什么字体？'],[choice,'我的海报印什么字体？'],
  [extra,'还有什么适合准备去参加北岸合唱节？'],[extra,'南岸合唱节还缺什么伴奏？']])
  assert.equal(selectExchange(exchangeRequest(item.query),[{text,answer:item.answer}])?.abstain,true)
})

test('重合的字、不同分句中的动作和另一个时间条件都不能单独指认建议',()=>{
 const pick=(item,text,answer)=>selectExchange(exchangeRequest(item.query),[{text,answer}])
 for(const [item,text,answer] of [
  [choice,choice.text,'我觉得总体不错。'],
  [choice,choice.text,'别选圆体字。'],
  [extra,'还有人准备参加南岸合唱节吗？',extra.answer],
  [extra,'南岸合唱节准备结束了，还有什么节目？',extra.answer],
  [extra,'南岸合唱节散场后还要准备什么？',extra.answer],
  [extra,extra.text,'再准备吧。']
 ])assert.equal(pick(item,text,answer)?.abstain,true,text+answer)
})

test('同一问题可以有不同的口语问法，不能拿别的类别补答案',()=>{
 const req=exchangeRequest('你讲我花圃铺哪种石材来着？')
 const good={text:'我的花圃铺什么石材合适？',answer:'铺些青石板。'}
 const other={text:'我的花圃铺什么底料合适？',answer:'先铺腐殖土。'}
 assert.deepEqual(selectExchange(req,[other,good])?.indices,[1])
 assert.equal(selectExchange(req,[other,{...good,answer:'我想想。'}])?.abstain,true)
})

for(const g of [true,false])test('送达、可见性和发送前复核 '+(g?'群聊':'私聊'),async()=>{
 const host=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||qaTemporaryRoot(),'deliverycore')})
 try{
  for(const item of [choice,extra])for(const state of ['ok','failed','absent','hidden','withdrawn','duplicate','broken',...(g?['peer']:[])]){
   const room=host.chat({g})
   const {text,answer,query,near,other}=item
   const label=state+' '+query
   const ask=(s,meta={})=>room.say(s,Date.now()+12000,meta)
   const peer={senderId:'7312059'}
   if(item===extra)await ask(near)
   const parent=await ask(text,state==='peer'?peer:state==='hidden'?{noMemory:true}:{})
   const reply=room.sent(parent,answer,Date.now()+4000,state==='failed'?{receipt:{status:'failed'}}:{},state!=='absent')
   if(state==='withdrawn')reply.entry.recalled=true
   if(state==='broken')reply.entry.replyLocal=parent.entry.id+100
   if(state==='duplicate')room.sent(await ask(text),'我再想想。')
   if(item===choice)room.sent(await ask(near),other)
   if(g)room.sent(await ask(text,peer),'可以补一盒彩色粉笔。')
   const result=await ask(query,g?{atMe:true}:{})
   assert.equal(result.prompt.includes(answer),state==='ok',label+' '+result.prompt)
   assert(!result.prompt.includes(other)&&!result.prompt.includes('彩色粉笔')&&!result.prompt.includes(near),label)
   if(state==='ok'){
    assert(result.prompt.includes(text)&&result.valid(answer),label)
    ;(g?reply:parent).entry.recalled=true
    assert(!result.valid(answer),label)
   }else{
    assert(!result.valid(answer),label)
    assert(result.valid('你指的是哪一次呀？'),label)
   }
  }
 }finally{await host.close()}
})
