import test from 'node:test'
import assert from 'node:assert/strict'
import {pairedRequest,partsResult,acceptPieces} from '../src/bridge/question-parts.mjs'
const a='上次我说装手环用的布盒是什么颜色？'
const b='你给木头陀螺推荐了什么涂料？'
const mine={text:'装手环的布盒我想用杏黄色的那个。',answer:'我喜欢灰的。'}
const paired={text:'木头陀螺表面刷点什么涂料？',answer:'薄刷一层透明清漆吧。'}
test('两个问题分别找作者和证据，交换顺序不影响归属',()=>{
 const req=pairedRequest(a+b)
 assert.deepEqual(req.parts.map(p=>p.role),['own','reply'])
 assert.deepEqual(partsResult(req,[paired,mine]).map(x=>x.slot),[1,0])
 assert.deepEqual(partsResult(pairedRequest(b+a),[paired,mine]).map(x=>x.slot),[0,1])
 assert.deepEqual(partsResult(req,[{text:paired.text},mine]).map(x=>x.slot),[1,undefined])
 assert.deepEqual(partsResult(req,[paired,undefined]).map(x=>x.slot),[undefined,0])
})
test('局部缺失保留可答部分，缺失部分不能自行给出具体答案',()=>{
 const parts=partsResult(pairedRequest(a+b),[mine])
 assert.equal(acceptPieces({parts},'布盒是杏黄色的。涂料我还没查到当时的建议。'),true)
 assert.equal(acceptPieces({parts},'布盒是杏黄色的，涂料是蓝漆。'),false)
 assert.equal(acceptPieces({parts},'我没查到，不过我猜是蓝漆。'),false)
})
test('新任务、无关询问、历史顺序及用户隐私不能转为两问',()=>{
 for(const q of ['我想买木头陀螺？你觉得哪个便宜？','你上次提过花瓶吗？你上一条说的什么？','我当时说的密码是什么？你当时说的手机号是什么？',a,'刚刚那条是啥？上上条呢？'])assert.equal(pairedRequest(q),undefined,q)
})
