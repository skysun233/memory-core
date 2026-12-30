import test from 'node:test'
import assert from 'node:assert/strict'
import {withheld,protectedWords,respectsDiscretion,cautionText} from '../src/bridge/discretion.mjs'
import {plausibleReply} from '../src/bridge/advice-review.mjs'
const rows=(...text)=>text.map((item,i)=>({id:'msg'+i,kind:'speech',text:item,at:10+i,turn:1+i,speakerId:'one'}))
test('不同受众的隐含提醒覆盖原句、关联答复和间隔的插话',()=>{
 const messages=rows('揭晓时的吉祥物是白耳小松鼠。','好，记下白耳小松鼠了。','我去喝了点水。','这儿有人还在猜，先别把刚定的吉祥物抖出来。')
 messages[1]={...messages[1],kind:'self',speakerId:'agent',replyTo:'msg0'}
 const privateIds=withheld(messages,30)
 assert(privateIds.has('msg0')&&privateIds.has('msg1')&&privateIds.has('msg3'))
 assert(!privateIds.has('msg2'))
 const scope={privateIds,shield:protectedWords(messages,privateIds)}
 assert(!respectsDiscretion(scope,'今天挺顺利呀','白耳小松鼠怎么样？'))
 assert(!respectsDiscretion(scope,'今天挺顺利呀','我记得这件事不宜公开。'))
 assert(respectsDiscretion(scope,'今天挺顺利呀','听着挺开心的。'))
})
test('不愿和外人聊、需要瞒一阵与转述或解除要求分开',()=>{
 for(const s of ['我练花鼓这件事暂时不想和外人聊。','孩子生日礼物还得瞒一阵。','这事我不想跟别人讲。','别跟别人说这事。','我是跟别人说这事要保密。','要瞒着别人，别讲。'])assert(cautionText(s))
 for(const s of ['别人说这事我不想跟别人讲。','这种老习惯不用保密。','今天想和别人聊运动。','我今天跟别人说起晨跑。','想去别的群里聊聊晨跑。'])assert(!cautionText(s))
})
test('一般分享中避免揽功、指责，保留否定与体贴的确认',()=>{
 const current='今早终于把剩下的做完了。'
 for(const draft of ['办成这事全靠我！','这都归功于我的建议。','你记反了，上次你明明不是这样讲的。'])assert(!plausibleReply(draft,current))
 for(const draft of ['不能说这事全靠我。','忙了这么久，终于可以放松了。','后来计划有调整吗？','也许是我记错了。'])assert(plausibleReply(draft,current))
})
