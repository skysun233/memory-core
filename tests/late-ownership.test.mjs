import test from 'node:test'
import assert from 'node:assert/strict'
import {dutyUpdate} from '../src/bridge/plan-status.mjs'
import {sceneRelation} from '../src/bridge/scene-purpose.mjs'

test('本人不再能承担原分工，疑问、转述与其他分工分开处理',()=>{
 const task='布置花台'
 for(const s of ['行程变了，布置花台我不能负责了，得换人。','我没法继续负责布置花台了。','布置花台我也无法接手了。'])
   assert.equal(dutyUpdate(s,task),'left')
 for(const s of ['我不能负责布置花台吗？','不是说我不能负责布置花台。','他跟我提到布置花台我不能负责了。','布置花台我负责，浇水我不能负责了。'])
   assert.notEqual(dutyUpdate(s,task),'left')
})
test('送修后取回与另问维护方法分别处理',()=>{
 const src='我把坏掉的落地钟送去街角维修了。'
 assert.equal(sceneRelation('落地钟修好了，刚刚取回来。',src),'supported')
 assert.equal(sceneRelation('请问落地钟怎么保养？',src),'different')
})

