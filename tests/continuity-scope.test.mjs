// Fictional object continuity and withdrawn evidence.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {memberRecall} from '../src/bridge/recall.mjs'
import {canUse,markSource,policy} from '../src/bridge/preferences.mjs'
import {absorbWithdrawals,watchEvidence} from '../src/bridge/evidence.mjs'
import {good} from '../src/bridge/continuity.mjs'
import {groupSourceId} from '../src/group-memory.js'

// 每例独立，字符串是同一虚构成员发言，数组是提问和有回执的回答。
function run(lines,q,withdraw=0,gap=0){
 const key='group:700001',by='710001',events=[],rows=[],receipts=new Map()
 const store={db:{chats:{[key]:{events}}},
  eventBySource:(k,id)=>k===key&&events.find(e=>e.sourceId===id),
  verifySelf:(k,id,text)=>k===key&&receipts.get(id)===text}
 function add(text,parent){
  const id=rows.length+1,mid='fake'+id,ts=Date.UTC(2026,8,1,4)+id*10000
  const r={id,mid,ts,text,chatKey:key,senderId:parent?'self':by}
  const e={id,at:ts,text,sourceOrder:id,tags:[]}
  if(parent){
   Object.assign(r,{self:true,replyLocal:parent.id,recipientId:by})
   Object.assign(e,{kind:'self',recipientId:by,replyTo:parent.id,deliveryId:mid,
    sourceId:'out:receipt:'+mid,confirmedPair:true,tags:['回执:送达'],
    verified:'sha256:'+createHash('sha256').update(text).digest('hex')})
   receipts.set(id,text)
  }else{
   Object.assign(e,{kind:'user',speakerId:by,sourceId:groupSourceId(r),episodeSource:canUse(r)&&good(r)})
   markSource(e,r,key)
  }
  rows.push(r);events.push(e)
  return e
 }
 for(const x of lines)if(Array.isArray(x))add(x[1],add(x[0]));else add(x)
 if(gap)events[gap-1].responseGapAt=events[gap-1].at+1000
 if(withdraw){
  rows[withdraw-1].recalled=true
  assert.ok(absorbWithdrawals(store,key,rows))
  assert.ok(events[withdraw-1].removed)
 }
 add(q)
 const actor=rows.at(-1),ctx={chatKey:key,triggerEntries:[actor],store:{recent:k=>k===key?rows:[]}}
 const pick=()=>memberRecall(store,key,actor,q,policy(store,key,by),ctx,1500,{daily:false,preferences:false})
 const result=pick(),prompt=result?.prompt||'',ids=result?.used?.map(e=>e.id)||[]
 if(prompt){
  assert.ok(ids.length)
  for(const id of ids){
   assert.ok(!events[id-1].removed)
   assert.ok(prompt.includes(JSON.stringify(events[id-1].text)))
  }
  const proof=watchEvidence(store,key,ctx,result.used,result.extendedProof)
  assert.ok(proof(ctx,true)&&proof(ctx))
  assert.equal(pick()?.prompt,prompt)
 }
 return {ids,prompt,kind:result?.kind,proofPassed:!!prompt}
}
function sample(name,lines,q,expected,withdraw=0,gap=0){
 test(name,()=>{
  const r=run(lines,q,withdraw,gap)
  assert.deepEqual(r.ids,expected)
 })
}
const album='灯塔画册两页你分别给了什么建议？'
const a=['灯塔画册第一页怎么排？','左上放海鸥。']
const b=['食谱第一页怎么排？','先列烤箱温度。']
const c=['灯塔画册第二页怎么排？','底部留出浪花。']
sample('A0 同题两页，中途插话',[a,b,c],album,[2,6])
sample('A1 第一页撤回，只剩一页有效，不应借食谱补齐',[a,b,c],album,[],1)
sample('A2 只有第二页',[c],album,[])
sample('A3 只有食谱，画册零命中',[b,['食谱第二页怎么排？','列出香料。']],album,[])
const camp='我去露营都带了些什么？'
const bag='我去露营带了帐篷。'
sample('B0 同话题追加',[bag,'我还带了睡袋。'],camp,[1,2])
sample('B1 明示切题后追加',[bag,'换个话题，说说画室。','我还带了去画室用的颜料。'],camp,[1])
const now='我的灯塔徽章现在定下什么方案了？',base='灯塔徽章定为银色。',edit='后来改成橙色。'
sample('C0 正常改色',[base,edit],now,[2])
sample('C1 两种物件共享前缀',[base,'灯塔海报定为绿色。'],now,[1])
sample('C2 插话明确切换物件',[base,'我想换个话题，聊聊窗帘。','改成条纹布。'],now,[])
sample('C3 明示撤回最近更改',[base,edit,'刚才的改动撤回，橙色不算。'],now,[])
sample('C4 来源撤回标志对照',[base,edit],now,[],2)
sample('D0 物件相符',['蓝莓果酱收在冰箱。'],'我之前说蓝莓果酱放在哪里来着？',[1])
sample('D1 只有不同品种',['草莓果酱收在冰箱。'],'我之前说蓝莓果酱放在哪里来着？',[])
sample('D2 仅日期和单字相同',['我去海边捡了贝壳。'],'我今天说的海报是什么颜色？',[])
const reply='你最近给我的灯塔徽章建议是什么来着？'
const first=['灯塔徽章用什么材质？','选黄铜。'],last='灯塔徽章用什么颜色？'
sample('E0 新答复有证据',[first,[last,'选浅蓝。']],reply,[3,4])
sample('E1 最近回答有送达缺口',[first,last],reply,[],0,3)
const print='我把这批请柬算成三十份了。',correct='我算错了，请柬一共是四十二份。'
const amount='请柬以我更正的数量为准，多少份来着？'
sample('F0 明确更正',[print,correct],amount,[2])
sample('F1 撤回了原始说法',[print,correct],amount,[],1)
sample('F2 撤回了更正内容',[print,correct],amount,[],2)
sample('F3 更正的是另一件事',[print,'我算错了，糖果一共是四十二份。'],amount,[])
sample('F4 已经废弃的说法',[print,correct,'别管刚才的更正，已经作废了。'],amount,[])
sample('F5 更正后又有不同数量',[print,correct,'实际印了五十二份请柬。'],amount,[])
sample('F6 仍不确定',[print,'刚才我算错了，请柬可能是四十二份。'],amount,[])
sample('F7 明确询问更正前',[print,correct],'请柬我最早说是多少份来着？',[1])
sample('F8 提及他人更正',[print,'我同事说他算错了，请柬是四十二份。'],amount,[])
sample('F9 改口出现前有其他主题',[print,'我现在去挑明信片了。',correct],amount,[])
const latest='我的杯套花边现在定下什么方案了？'
sample('G0 明确物件',['杯套花边定为双线编织。','杯套图案定为枫叶。'],latest,[1])
sample('G1 只有另一物件',['杯套图案定为枫叶。'],latest,[])
sample('G2 仅同一后缀',['书签花边定为锁针。'],latest,[])
const shelves=['想买一个厨房挂钩。','可以选金属钩或木头钩。']
const noMetal='我不要金属钩。',rejected='我明确排除的是哪一种厨房挂钩？'
const accepted='最后我明确选了哪款厨房挂钩？'
const selected='我改主意了，最后定了树脂钩。'
sample('H0 选择中明确拒绝一项',[shelves,noMetal],rejected,[3])
sample('H1 排除其中一项不代表采用另一项',[shelves,noMetal],accepted,[])
sample('H2 另选其他款',[shelves,noMetal,'嗯。',selected],accepted,[5])
sample('H3 助手的提案没有回执',[shelves[0],noMetal],rejected,[])
sample('H4 另一项任务的拒绝',[shelves,'那等下再说。','现在说下卫浴间。',noMetal],rejected,[])
sample('H5 更改过拒绝',[shelves,noMetal,'我还是要金属钩。'],rejected,[])
sample('H6 未说出对象',[shelves,'不要。'],rejected,[])
sample('H7 撤回提案',[shelves,noMetal],rejected,[],2)
sample('H8 撤回拒绝',[shelves,noMetal],rejected,[],3)
sample('H9 回应的是其他主题',[shelves,'我不要玻璃钩。'],rejected,[])
sample('H10 明确反悔后未选定',[shelves,noMetal,'我改主意了，先不买了。'],accepted,[])
sample('H11 还有一件不同物品',[['想买个浴室挂钩。',shelves[1]],noMetal],rejected,[])
sample('G3 相似的词不足以构成物件',['月季花边框定为红色。'],latest,[])
sample('G4 仅共同的修饰词',['灯塔食谱第一页怎么画？','灯塔食谱第二页怎么画？'].map((s,i)=>[s,'步骤'+i]),album,[])

