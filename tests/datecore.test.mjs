import {tmpdir as qaTemporaryRoot} from 'node:os'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {openHost} from './harness.mjs'
import {dateRequest} from '../src/bridge/datecore.mjs'
import {samePeriod} from '../src/bridge/transcript.mjs'
import {withCalendarOffset} from '../src/civil-time.js'

test('自然日按宿主时区倒推，支持闰日和日内时段',()=>{
 for(const offset of [345,-420,0])withCalendarOffset(offset,()=>{
  const at=s=>Date.parse(s+':00Z')-offset*60000
  for(const n of ['两','二','2']){
   const {period}=dateRequest(n+'天前晚上我摘了什么果子？')
   for(const [date,want] of [['02-28T23:59',false],['02-29T17:59',false],['02-29T23:59',true],['03-01T00:01',false]]){
    assert.equal(samePeriod(at('2032-'+date),at('2032-03-02T00:01'),period),want)
   }
  }
 })
 for(const d of ['天前','几十天前','三四天前','九天前昨天','昨天或三天前','0天前','999天前','三天前后','上月和本月']){
  assert.equal(dateRequest(d+'我摘了什么果子？'),undefined,d)
 }
 for(const [n,days] of [['十三',13],['二十六',26],['１０１',101]]){
  assert.equal(dateRequest('我'+n+'天前借了什么书？')?.period.back,days)
 }
})

for(const g of [true,false])test('按本人原句复核日期、动作和撤回 '+(g?'群聊':'私聊'),async()=>{
 const zone=g?'+08:00':'-04:00'
 const at=s=>Date.parse(s+':00'+zone)
 const h=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||qaTemporaryRoot(),'datecore'),cfg:{privateUtcOffset:zone}})
 const now=at('2031-01-02T00:18'),past=at('2030-12-29T23:58')
 const room=()=>h.chat({g})
 const q='四天前我在果园摘了什么果子？'
 const line='我在果园摘了几颗紫红果子。'
 try{
  for(const mode of ['ok','lateEdit','sameDay','wrongPlace','wrongAction','wrongObject','otherDay','withdrawn','blocked','forward','quote','future','edit','missing','duplicate','reply','media','topic',...(g?['peer']:[])]){
   const c=room()
   const flags=({blocked:{noMemory:true},forward:{forwarded:true},peer:{senderId:'8034398'},quote:{quotedText:'旧例'},reply:{replyLocal:1234},media:{imageCount:1},topic:{threadId:'elsewhere'}})[mode]
   const text=({wrongPlace:line.replace('果园','苗圃'),wrongAction:line.replace('摘','看'),wrongObject:line.replace('果子','叶子'),future:'我打算在果园摘几颗紫红果子。'})[mode]||line
   const r=await c.say(text,mode==='otherDay'?past+180000:past,flags,false)
   if(mode==='sameDay')await c.say('我在果园摘了两颗青色果子。',past+1000,{},false)
   if(mode==='withdrawn')r.entry.recalled=true
   if(mode==='edit')await c.say('刚才说错了，那次没摘。',past+180000,{},false)
   if(mode==='missing')c.log.pop()
   if(mode==='duplicate')c.log.push({...r.entry})
   await c.say('我在果园摘了一颗金黄果子。',now-60000,{},false)
   const ans=await c.say(q,now)
   assert.equal(ans.prompt.includes('紫红'),mode==='ok'||mode==='lateEdit',mode+ans.prompt)
   assert.doesNotMatch(ans.prompt,/金黄|青色果子/u)
   if(mode==='ok'||mode==='lateEdit'){
    assert.ok(ans.valid('你说摘了几颗紫红果子。'))
    if(mode==='lateEdit')r.entry.text='改为只路过。'
    else r.entry.recalled=true
    assert.equal(ans.valid('你说摘了几颗紫红果子。'),false)
   }
  }
  for(const [text,expected] of [
   ['我今天在剧院入场，座位是南侧包厢。',true],
   ['我今天在剧院入场，出口是南侧包厢。',false],
   ['我今天在剧院入场，座位编号是南侧包厢。',false],
   ['我在剧院旁边的餐馆，座位是南侧包厢。',false],
   ['我在剧院隔壁入场，座位是南侧包厢。',false],
   ['我昨天在剧院入场，座位是南侧包厢。',false],
   ['我在剧院入场，朋友的座位是南侧包厢。',false],
   ['我在戏院入场，座位是南侧包厢。',false]
  ]){
   const c=room()
   await c.say(text,past,{},false)
   await c.say('我在剧院入场，座位是东侧大厅。',now-30000,{},false)
   const ans=await c.say('4天前那次我在剧院坐哪里？',now)
   assert.equal(ans.prompt.includes('南侧包厢'),expected,text+ans.prompt)
   assert.doesNotMatch(ans.prompt,/东侧大厅/u)
  }
  for(const [question,expected] of [
   ['昨天我挑了什么布料？','靛蓝'],
   ['今天我挑了什么布料？','米黄'],
   ['前天我挑了什么布料？',''],
   ['昨天我买了什么布料？',''],
   ['昨天我挑了什么丝线？','']
  ]){
   const c=room()
   await c.say('我挑了靛蓝布料。',at('2031-01-01T23:59'),{},false)
   await c.say('我挑了米黄布料。',at('2031-01-02T00:00'),{},false)
   const ans=await c.say(question,now)
   assert.deepEqual(ans.prompt.match(/靛蓝|米黄/gu)||[],expected?[expected]:[],question+ans.prompt)
  }
  for(const second of ['我寄给新展馆的是彩灯。','本月我寄给旧展馆的是彩灯。','我从没寄过。']){
   const c=room()
   await c.say('本月我寄给展厅的是纸鹤。',now-600000,{},false)
   await c.say(second,now-120000,{},false)
   const ans=await c.say('本月寄去的那件是什么？',now)
   assert.doesNotMatch(ans.prompt,/纸鹤|彩灯/u)
  }
  for(const text of ['我又绣了朵晚霞。','我又画了朵晚霞。','我没有绣晚霞。','我又绣了朵晚霞吗？']){
   const c=room()
   const old=await c.say('我又绣了朵白莲。',at('2031-01-01T23:59'),{},false)
   old.entry.recalled=true
   await c.say(text,now-200000,{},false)
   const ans=await c.say('过了零点以后我又绣了个什么花样？',now)
   assert.equal(ans.prompt.includes('晚霞'),text==='我又绣了朵晚霞。',ans.prompt)
   assert.doesNotMatch(ans.prompt,/白莲/u)
  }
  for(const extra of ['我又绣了朵红梅。','说错了。','然后我去散步了。']){
   const c=room()
   await c.say('我又绣了朵晚霞。',now-120000,{},false)
   await c.say(extra,now-60000,{},false)
   const ans=await c.say('过了零点以后我又绣了个什么花样？',now)
   assert.doesNotMatch(ans.prompt,/晚霞|红梅/u)
  }
  for(const text of ['本月我寄给展厅的是纸鹤。','本月我借给展厅的是纸鹤。','上月我寄给展厅的是纸鹤。']){
   const c=room()
   const old=await c.say('我寄给展厅的是风车。',past,{},false)
   old.entry.recalled=true
   await c.say(text,now-900000,{},false)
   const ans=await c.say('本月寄去的那件是什么？',now)
   assert.equal(ans.prompt.includes('纸鹤'),text==='本月我寄给展厅的是纸鹤。',ans.prompt)
   assert.doesNotMatch(ans.prompt,/风车/u)
  }
 }finally{await h.close()}
})
