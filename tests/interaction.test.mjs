// Synthetic end-to-end regressions. No account, host service or vendor files.
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import {openHost} from './harness.mjs'
import {groundedWording} from '../src/bridge/advice-review.mjs'
import {rankAssociation} from '../src/bridge/association.mjs'
import {verifyPacket} from '../src/bridge/expectation.mjs'
const t=Date.parse('2026-10-14T18:25:00+08:00')
const help='【可能的前情】'
const neutral='听到啦。'
for(const [pass,examples] of [
 [true,['我可没说你采纳了建议。','不能说明是那个办法起了作用。','你试过那个办法吗？','先放一放，等想试的时候再说。','安静了不少呀！','我不确定，不妨看看别的原因。']],
 [false,['你还真用上了我那招。','你采纳了我的建议。','我没说你采纳了建议，可还是我的办法管用。','你没用我那个办法。','看来你把我的话听进去了。','肯定是你听了我之前的话。','你按我的法子试过了。','果然是我的办法起作用了。','看来还是我那个办法好使。','我没替你办，不过那个办法肯定是我教你的才有效。','你从来就不喜欢这个。','你一直是个害怕失败的人。']]
])for(const draft of examples)test('建议、采纳和否定的作用域 '+draft,()=>assert.equal(groundedWording(draft),pass))
const item='我把青瓷盖碗的把手粘回去了，准备试一试'
const current='刚用青瓷盖碗泡了一轮，把手终于稳了！'
for(const n of [1,3,9,10,11,12,16])for(const at of [1,25])test('独立来源在长短窗口内一致 '+n+' / '+at,()=>{
 const x={text:item,at:t-600000}
 const other=Array.from({length:n-1},(_,k)=>({text:'我在给书架上的漫画编索引',at:t-at*3600000-100*k}))
 const pick=rows=>rankAssociation({text:current,at:t,rows:rows.map((r,slot)=>({...r,slot})),mode:'group',competing:false})
 assert.equal(pick([x,...other])?.slot,0)
 assert.equal(pick([...other,x])?.slot,n-1)
 assert.equal(pick([{...x,at:t-20*3600000},...other]),undefined)
 assert.equal(pick([x,{text:'我昨天和今天都在研究青瓷盖碗的保养',at:t-420000},...other]),undefined)
})
test('原文片段必须能唯一定位到已核实事件',()=>{
 const row={text:'我有点担心时间不够',answer:'可以先排一下顺序'}
 const e={source:'history',role:'content',start:5,end:9}
 const about=used=>verifyPacket(row,{evidence:[e]},{used})
 assert.deepEqual(about([{text:'助手，'+row.text}]),[[0,'content',8,12]])
 assert.equal(about([{text:row.text+row.text}]),undefined)
 assert.equal(about([{text:row.text.replace('担心','在意')}]),undefined)
 for(const patch of [{start:-1},{end:1000},{end:3},{source:'other'},{source:'advice'}]){
  assert.equal(verifyPacket(row,{evidence:[{...e,...patch}]},{used:[row]}),undefined)
 }
})
const trials=[
 ['我希望至少收到一条回信','今天一条都没有',true],
 ['我希望这次一条广告都别来','今天一条都没有',true],
 ['我希望收到一封邮件','只来了一封',true],
 ['我就怕上台忘词','结果真忘词了',true],
 ['我担心时间不够','今天时间倒是足够了。',true],
 ['我不怕忘词了，我怕冷场','结果冷场了',true],
 ['我这木头抽屉总是卡住','现在木头抽屉一拉就开了',true],
 ['我的木头抽屉拉不开','现在木头抽屉一拉就开了',true],
 ['我把拉链试了半天，怎么都拉不上','这回总算拉上了。',true],
 ['我这只工具箱的搭扣试了好几次，一直扣不住。','这次总算扣住了。',true],
 ['我订的那间小屋最多能坐八个人','今晚来了十个人。',true],
 ['我量了左边的木板，还差三毫米','现在只差一毫米了。',true],
 ['我希望至少收到一条回信','我说的是资料夹里的标签，一条都没有',false],
 ['我希望收到一条转账消息','一条都没有',false],
 ['我担心时间不够','天气好了，我到楼下走了一圈。',false],
 ['我怕忘词','结果小林忘词了',false],
 ['我怕忘词','结果班长忘词了',false],
 ['我怕忘词','结果我表弟忘词了',false],
 ['我怕忘词','结果忘词的是小林',false],
 ['我不怕忘词了，我怕冷场','结果忘词了',false],
 ['我这只工具箱一直扣不住','另外那只倒是扣住了。',false],
 ['我的箱子还在维修铺，师傅刚才说扣不住。','总算扣住了。',false],
 ['我这只工具箱一直扣不住','这次总算知道为什么扣不住了。',false],
 ['我试了半天一直装不下','同事那里终于装下了',false],
 ['我订的那间小屋最多能坐八个人','今天只差一毫米了。',false],
 ['我量了左边的木板，还差三毫米','现在只差一厘米了。',false],
 ['我量了左边的木板，还差三毫米','现在只差一毫米了。',false,'另一块板子还差五毫米。'],
 ['我用装饼干的罐子种了一株紫薯','我刚尝了自己做的紫薯饼干，酥酥的',false],
 ['我在给那艘旧帆船清理粘住的亮片纸','我折的亮片纸帆船终于能浮起来了',false],
 ['我希望能收到一封回信','来了两封',false,'我等的是明信片'],
 ['我希望能收到一封回信','来了两封',false,null,'今天来了几封投诉信？'],
 ['我希望能收到一封回信','来了两封',true,null,'今天收到几封回信？'],
 ['我怕忘词，怎么办？','结果真忘词了',true,null,'可以把头几个字写在手心']
]
for(const g of [true,false])test('同一套日常回放 '+(g?'群聊':'私聊'),async tcase=>{
 const h=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'interaction')})
 try{
  for(const [i,[history,ask,want,mid,reply]] of trials.entries()){
   await tcase.test('说话人、指向和当前作用域 '+i,async()=>{
    const c=h.chat({g,prefix:'link'+i})
    const old=await c.say(history,t-720000)
    const a=reply?c.sent(old,reply,t-715000):null
    if(mid)await c.say(mid,t-300000)
    const q=await c.say(ask,t)
    assert.equal(q.prompt.includes(help),want)
    if(!want)return
    assert.ok(q.valid(neutral))
    assert.ok(!q.valid('你还真用上了我那招。'))
    if(a&&history.includes('怎么办')){
     a.entry.recalled=true
     assert.ok(!q.valid(neutral))
    }else{
     old.entry.recalled=true
     assert.ok(!q.valid(neutral))
    }
   })
  }
  await tcase.test('历史所有权、权限和后续修改',async()=>{
   for(const kind of ['edit','recall','mute','other']){
    if(!g&&kind==='other')continue
    const c=h.chat({g,prefix:'policy'+kind})
    const before=await c.say(trials[0][0],t-800000,kind==='other'?{senderId:'80400312'}:kind==='mute'?{noMemory:true}:{})
    if(kind==='recall')before.entry.recalled=true
    const q=await c.say(trials[0][1],t)
    if(kind==='edit'){
     assert.ok(q.prompt.includes(help)&&q.valid(neutral))
     before.entry.text='我又改主意了'
     assert.equal(q.valid(neutral),false)
    }else assert.ok(!q.prompt.includes(help))
   }
  })
 }finally{await h.close()}
})

