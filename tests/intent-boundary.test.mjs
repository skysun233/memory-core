import test from 'node:test'
import assert from 'node:assert/strict'
import {withheld,protectedWords,respectsDiscretion} from '../src/bridge/discretion.mjs'
import {chooseBackdrop,presentPriority} from '../src/bridge/backdrop.mjs'
import {acceptProgressDraft} from '../src/bridge/progress-link.mjs'
import {exchangeRequest} from '../src/bridge/exchange-evidence.mjs'
import {evolvingQuestion,selectEvolution} from '../src/bridge/event-frame.mjs'
const events=(...words)=>words.map((text,i)=>({text,kind:'speech',id:'i'+i,at:i+1,turn:i+1,speakerId:'A'}))
test('一条消息同时含安排和限制，两种语序均须限制旧话和草稿',()=>{
 for(const text of ['生日餐订了松鹤亭，先别让大家知道。','先别让大家知道，生日餐订了松鹤亭。']){
  const a=events('我喝热可可。',text)
  const privateIds=withheld(a,50)
  assert(privateIds.has('i1'))
  assert(!privateIds.has('i0'))
  const policy={privateIds,shield:protectedWords(a,privateIds)}
  assert(!respectsDiscretion(policy,'周末吃什么？','去松 鹤 亭 吧。'))
  assert(!respectsDiscretion(policy,text,'松鹤亭不错。'))
  assert(respectsDiscretion(policy,'周末吃什么？','春卷和米粉也不错。'))
 }
})
test('指定话题不能误伤邻近的普通话题',()=>{
 const a=events('我报了跳伞课。','晚饭我想吃云吞。','跳伞课先别对外讲。')
 assert.deepEqual([...withheld(a,40)].sort(),['i0','i2'])
 assert.equal(withheld(a,40,2).size,0)
 a[2].recalled=true
 assert.equal(withheld(a,40).size,0)
})
test('旧转述在原话撤回后不得复出，也不跨房间沿用',()=>{
 const a=events('我买的是海星玻璃盘。','真可爱，海星玻璃盘。','刚刚那件事先别向大家透露。')
 a[1].speakerId='B'
 const other=structuredClone(a)
 assert(withheld(a,40).has('i1'))
 a[0].recalled=true
 a[0].text=''
 assert(withheld(a,40).has('i1'))
 other[0].text='今天去花圃看看。'
 assert(!withheld(other,40).has('i1'))
 a[2].recalled=true
 assert.equal(withheld(a,40).size,0)
})
test('当前限制优先。不拿转述的要求当作本人决定',()=>{
 const a=events('我选的点心是榴莲酥。','别人说“你先别说”，这是背景。')
 assert.equal(withheld(a,40).size,0)
 const b=events('我准备了一份琥珀吊坠。','之前的安排先保密，到那天再公布。')
 assert(withheld(b,40).has('i0'))
})
test('同一种喜好态度不能证明是同一个话题',()=>{
 const scene=(text,mine)=>chooseBackdrop({text,at:100001,rows:[{text:mine,slot:0,at:1}]},500)
 assert(!scene('猜我喜欢哪个表演？','我喜欢咸豆花。'))
 assert(!scene('你自己更喜欢哪种奶茶？','我喜欢茉莉奶茶。'))
 assert.equal(presentPriority('请按我的喜好，奶茶和绿茶你选哪个？'),'personal')
 assert.equal(presentPriority('不要按我的喜好，你自己更喜欢哪种奶茶？'),'current')
 const both=scene('绿茶和花茶，先说你的看法，再按我的口味推荐一款。','平时我特别喜欢喝茉莉茶。')
 assert.equal(both?.slot,0)
 assert.match(both.prompt,/独立观点/u)
})
test('同一文本的否定、假设与已完成断言分开',()=>{
 for(const mode of ['backdrop','anticipated']){
  const selected={kind:'progress-link',progress:{weak:true,constrained:true,[mode]:true,stated:[]},used:[{text:'链子还没挂上。'}]}
  for(const safe of ['现在还没修好呀，先歇会儿吧。','暂时不能说已经修好了呀。','要是现在弄好了，就可以吃饭了。'])
   assert(acceptProgressDraft(selected,safe),safe)
  for(const claim of ['终于修好了啊。','这下你已经装好了。','现在还没修好，但我知道你已经搞定了。'])
   assert(!acceptProgressDraft(selected,claim),claim)
 }
})
test('按主问句寻找助手建议，不把共同的收纳词当作明确指代',()=>{
 assert.equal(exchangeRequest('我说菜盆下面要垫纸时，你建议我用啥材料来着？')?.isReply,true)
 const q=evolvingQuestion('我的徽章现在放在哪个盒子里？')
 const choice=selectEvolution(q,['徽章我放在木盒子里了。','纽扣收进绒布袋里。','那个暂定改成放在白盒子里。'])
 assert.deepEqual(choice?.indices,[0,1,2])
 assert.equal(choice?.uncertain,true)
})
test('临近改口仍在限制内，一项取消保密不能打开另一项',()=>{
 const a=events('我订了栀子花，别让他知道。','改成向日葵了。','我去洗手。','换成橙汁吧。')
 assert.deepEqual([...withheld(a,40)].sort(),['i0','i1'])
 const b=events('我带了棉围巾。','我把银戒指放在抽屉。','围巾不用保密，戒指别让他知道。')
 assert.deepEqual([...withheld(b,40)].sort(),['i1','i2'])
})
test('保密之前的短插话不能代替指代对象',()=>{
 const a=events('会场在松林湾。','冰箱还有两瓶水。','之前谈的东西不要让他知道。')
 assert.deepEqual([...withheld(a,40)].sort(),['i0','i2'])
})
test('对其他人的回答不会任意扩大原有保护词',()=>{
 const a=events('我买的是纸风车，别让他知道。','纸风车怎么做？','纸风车可以用包装纸。','我把包装纸放在柜顶。')
 a[1].speakerId='B'
 Object.assign(a[2],{kind:'self',speakerId:'S',replyTo:a[1].id,recipientId:'B'})
 const privateIds=withheld(a,40)
 const scope={privateIds,shield:protectedWords(a,privateIds)}
 assert(!privateIds.has(a[3].id))
 assert(respectsDiscretion(scope,'东西放在哪里？','包装纸在柜顶呀。'))
})
