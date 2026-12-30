import test from 'node:test'
import assert from 'node:assert/strict'
import {exchangeRequest as ask, selectExchange as select} from '../src/bridge/exchange-evidence.mjs'
const issue='活动手册那张路线图，你当时建议我用什么做标记？'
const a={text:'活动手册的路线图太密，拿什么来标出集合点呢？',answer:'画一枚脚印在边上就行。'}
const b={text:'报名页得标出填错的格子。你有什么好主意？',answer:'红笔圈出。'}
test('按主题核对原话与收件人，不能用本人的提问证明助手给过建议',()=>{
 const req=ask(issue)
 assert.equal(req?.isReply,true)
 assert.deepEqual(select(req,[a,b])?.indices,[0])
 assert.equal(select(req,[{text:a.text},b])?.abstain,true)
 assert.equal(select(req,[b]),undefined)
})
test('相同对象但无区分线索需要消歧',()=>{
 const req=ask(issue)
 assert.equal(select(req,[a,{...a,answer:'贴个小圆点。'}])?.abstain,true)
})
test('新任务与隐私信息不进入历史检索',()=>{
 for(const q of ['如果让我写一句话，怎么说好？','你觉得我应该用什么来给照片做边框？','帮我想一个爆笑的词语，你会给什么建议？','你的登录密码之前设成什么了？'])assert.equal(ask(q),undefined)
})
