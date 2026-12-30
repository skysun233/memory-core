import test from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {openHost} from './harness.mjs'

for(const g of [true,false])test('先划分改口前后，再确认请求的发言人和送达轮次 '+(g?'群聊':'私聊'),async()=>{
 const anchor=Date.parse('2028-06-16T14:30:00+08:00')
 const host=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||tmpdir(),'revision-order')})
 try {
  for(const withdrawn of [false,true])for(const k of ['before','after','author']){
   const chat=host.chat({g})
   const a=await chat.say('插花放哪个位置？',anchor-360000)
   chat.sent(a,'我觉得插花放玄关合适。',anchor-356000)
   const b=await chat.say('后来我把插花改到阳台了，你再看看呢？',anchor-180000)
   const answer=chat.sent(b,'那就放阳台吧。',anchor-176000)
   if(withdrawn)answer.entry.recalled=true
   const request=k==='before'?'插花那件事我改口之前，你最早是怎么回答我的？':
     k==='after'?'我改口以后，你当时怎么回答的？':'我后来改口那句原话是什么？'
   const q=await chat.say(request,anchor)
   assert.equal(q.prompt.includes('玄关'),k==='before')
   assert.equal(q.prompt.includes('那就放阳台吧'),k==='after'&&!withdrawn)
   assert.equal(q.prompt.includes('改到阳台'),k==='author'||k==='after'&&!withdrawn)
   if(k==='before')assert(!q.valid('我记得当时的答复是那就放阳台吧。'))
   if(k==='after')assert(!q.valid('我记得当时的答复是我觉得插花放玄关合适。'))
   if(k==='after'&&!withdrawn){
    assert(q.valid('我记得当时的答复是那就放阳台吧。'))
    answer.entry.recalled=true
    assert(!q.valid('我记得当时的答复是那就放阳台吧。'))
   }
  }
 }finally{await host.close()}
})
test('同一动词不足以证明类别相同，同一物体也可能有不同量纲',async()=>{
 const host=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||tmpdir(),'units')})
 try {
  for(const [statement,ask,forbidden] of [
    ['我又印了三张船票。','我随后又印的那三张奖状是什么？','船票'],
    ['鱼池我量出来是三米。','我量的鱼池容量那条还在吗？','三米']
  ]){
   const h=host.chat({g:true})
   await h.say(statement,host.advance(20000))
   const q=await h.say(ask,host.advance(20000))
   assert(!q.prompt.includes(forbidden))
  }
 }finally{await host.close()}
})
