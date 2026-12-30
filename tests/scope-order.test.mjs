import test from 'node:test'
import assert from 'node:assert/strict'
import {memberRecall} from '../src/bridge/recall.mjs'
import {markSource,policy,canUse} from '../src/bridge/preferences.mjs'
import {currentTextOnly} from '../src/bridge/utterance.mjs'
import {watchEvidence,absorbWithdrawals,pendingStatus} from '../src/bridge/evidence.mjs'
import {good} from '../src/bridge/continuity.mjs'
import {groupSourceId} from '../src/group-memory.js'
import {inspectWrite} from '../src/guard.js'

// No host, file store or dictionary. A row is [minutes ago, input, reply, withdrawal, delay].
const noon=Date.parse('2026-10-14T13:30:00+08:00'), key='group:fiction', user='fiction'
function run(rows,q,now){
 const events=[],live=[],sent=new Map()
 const store={db:{chats:{[key]:{events}}},flush(){},
  eventBySource:(k,id)=>k===key&&events.find(x=>x.sourceId===id),
  verifySelf:(k,id,s)=>k===key&&sent.get(id)===s}
 const ctx={chatKey:key,store:{recent:k=>k===key?live:[]}}
 function add([age,text,answer,revoke,delay=2000]){
  const ts=now-age*60000,id=live.length+1
  const row={id,mid:'m'+id,senderId:user,ts,text,chatKey:key,atMe:true}
  live.push(row)
  const e={id:'e'+id,sourceId:groupSourceId(row),sourceOrder:id,speakerId:user,text,at:ts,
    kind:'user',tags:[],episodeSource:good(row)&&canUse(row)&&!inspectWrite(text).untrusted}
  events.push(e)
  markSource(e,row,key)
  if(revoke==='input')row.recalled=true
  if(answer){
   const mid='a'+id,at=ts+delay
   live.push({id:id+1,mid,chatKey:key,senderId:'self',self:true,ts:at,text:answer,replyLocal:id,recalled:revoke==='reply'})
   const r={id:'r'+id,kind:'self',sourceId:'out:'+mid,deliveryId:mid,replyTo:e.id,recipientId:user,
    confirmedPair:true,verified:'sha256:fixture',tags:['回执:送达'],text:answer,at}
   sent.set(r.id,answer)
   events.push(r)
  }
  return row
 }
 for(const r of rows)add(r)
 const actor=add([0,q])
 ctx.triggerEntries=[actor]
 absorbWithdrawals(store,key,live)
 const scope=policy(store,key,user,now)
 if(currentTextOnly(actor,q)||pendingStatus(store,key,actor,q,scope,ctx))return ''
 const out=memberRecall(store,key,actor,q,scope,ctx,1800,{course:true,preferences:true,daily:true})
 if(!out?.prompt)return ''
 const check=watchEvidence(store,key,ctx,out.used,out.extendedProof)
 assert.ok(check(ctx,true)&&check(ctx))
 return out.prompt
}
// Independent fictional regression. Original and amended facts are
// checked separately. Explicit corrections must never return the old fact.
function probe(name,rows,q,expected,control=false,now=noon){
 test('同词与范围 '+name,()=>{
  const original=Date.now
  Date.now=()=>now
  try{
   const prompt=run(rows,q,now)
   if(name==='D8'){
    assert.doesNotMatch(prompt,/Python/u)
    if(prompt)assert.match(prompt,/Rust/u)
    return
   }
   assert.ok(expected?prompt.includes(expected):!prompt,q+' '+prompt)
   if(name==='D7')assert.doesNotMatch(prompt,/Python/u)
  }finally{Date.now=original}
 })
}
const duo=[[35,'青枫项目的封面要用银线。','配白纸。'],[10,'红杉项目的封面要用铜线。','配黑纸。']]
const last='我最后一次说「封面」时你是怎么回复我的？'
probe('C1',duo,'我第一次说「封面」时你是怎么回复我的？','配白纸',true)
probe('C2',duo,last,'配黑纸',true)
for(const mode of ['input','reply'])probe('C3-'+mode,[duo[0],[...duo[1],mode]],last,'',true)
probe('C4',[[811,'我想买一盏青瓷灯。','去南街看看。',null,120000]],'昨天我说「青瓷灯」时你是怎么回复我的？','去南街',true)
probe('C5',[[181*1440,'青枫项目还差雕花。']],'青枫项目还差什么？','',true)
probe('A1',duo,'我在青枫项目最后一次说「封面」时你是怎么回复我的？','配白纸')
probe('A2',duo,'我在红杉项目第一次说「封面」的原话是什么？','铜线')
probe('A3',duo,'我说「封面」时你怎么回复我的？不要第一次。','配黑纸')
probe('A4',duo.map(([n,t,a])=>[n,t.replace(/^(..)项目/u,'项目$1'),a]),'我第一次提到项目红杉的封面时你怎么回复我的？','配黑纸')
probe('A5',[[45,'青枫封面怎么装订？','用棉绳。'],[8,'青枫封面已经装好了。','真漂亮。']],'我最后一次问「青枫封面」时你是怎么回复我的？','用棉绳')
const ask='封面颜色怎么选？',before='我问「封面颜色怎么选」那次，你怎么回我的？'
const same=[[45,ask,'选淡紫色。'],[8,ask]]
const lookup='我最后一次问封面颜色怎么选时，你怎么回复我的？'
probe('B1',same,lookup,'')
probe('B2',[same[0],[8,ask,'选金色。','input']],lookup,'')
probe('B3',[same[0],[8,ask,'选金色。','reply']],lookup,'')
probe('B4',[[180,'红杉项目的封面颜色怎么选？','选松绿。'],[1,'我问青枫项目的封面颜色怎么选那次，你怎么回我的？']],'上午那次。','')
probe('B5',[[15,'这次做的是红杉项目，不是青枫项目。'],[14,ask,'用墨绿。'],[1,before]],'前面提到青枫项目那次。','')
probe('B6',[[15,'我在做红杉项目。'],[14,ask,'用墨绿。'],[1,before]],'前面提到红杉项目那次。','用墨绿')
const progress='青枫项目还差什么？',item=[30,'青枫项目还差描边。']
probe('D1',[[32,'青枫项目已完成。'],[8,'红杉项目还差装订。']],progress,'')
probe('D2',[item,[5,'青枫项目已经全部完成了。']],progress,'')
probe('D3',[item,[5,'青枫项目改成只需上色，描边已完成。']],progress,'')
probe('D4',[item,[5,'青枫项目原计划已作废。']],progress,'')
probe('D5',[item,[5,'青枫项目原计划已过期。']],progress,'')
probe('D6',[[32,'我用 Python 写红杉项目。']],'青枫项目用什么语言写的？','')
probe('D7',[[32,'我用 Python 写青枫项目。'],[8,'青枫项目改用 Rust 了。']],'青枫项目现在用什么语言写的？','Rust')
probe('D8',[[32,'我用 Python 写青枫项目。'],[8,'更正，青枫项目改用 Rust 了。']],'青枫项目现在用什么语言写的？','')
probe('E1',[[1445,'我想买蓝色风筝。','用竹架。'],[5,'我想买红色风筝。','用木架。'],[1,'我说「风筝」时你怎么回我的？']],'昨天那次。','用竹架')
probe('E2',[[1445,'我想买蓝色风筝。','用竹架。'],[6,'我说「风筝」时你怎么回我的？']],'昨天那次。','')
const midnight=Date.parse('2026-10-15T00:01:00+08:00')
const days=[[1561,ask,'选湖蓝。'],[121,ask,'选杏黄。']]
probe('F1',[...days,[2,before]],'昨天那次。','选杏黄',false,midnight)
probe('F2',[...days,[0.5,before]],'昨天那次。','选杏黄',false,midnight)
probe('F3',[...days,[2,before]],'今天那次。','',false,midnight)
probe('F4',[...days,[2,'我说「封面颜色」时你怎么回我的？']],'昨天那次。','选杏黄',false,midnight)
probe('G1',[same[0],[8,ask,null,'input']],lookup,'')
probe('G2',[same[0],[8,ask,'选金色。']],lookup,'选金色')
probe('G3',same,'我最后一次问「封面颜色」时你怎么回复我的？','')
probe('G4',[[30,'青枫项目选哪张纸？','用白纸。'],[10,'红杉项目选哪张纸？','用黑纸。','input']],'我最后一次问「选哪张纸」时你怎么回复我的？','')
probe('G5',[[30,'青枫项目选哪张纸？','用白纸。'],[10,'红杉项目选哪张纸？','用黑纸。','input']],'我最后一次问项目选哪张纸时你怎么回复我的？','')
probe('G6',[[30,'青枫项目选哪张纸？','用白纸。'],[10,'红杉项目选哪张纸？','用黑纸。','input']],'我最后一次问青枫项目选哪张纸时你怎么回复我的？','用白纸')
const full='我最后一次问封面颜色怎么选时，你回复我的原话是什么？'
probe('H1',same,full,'')
probe('H2',[same[0],[8,ask,null,'input']],full,'')
probe('H3',[same[0],[8,'去哪买风筝？','去南街。']],lookup,'选淡紫色')

