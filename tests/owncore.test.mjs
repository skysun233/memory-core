import {tmpdir as qaTemporaryRoot} from 'node:os'
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {openHost} from './harness.mjs'

const peer={senderId:'8739012'} // The host deliberately gives both speakers the same display name.
const sample=(name,run)=>test(name,async()=>{
  const host=await openHost('.',{domain:path.join(process.env.QA_SCRATCH||qaTemporaryRoot(),'owncore-')})
  try {
    const room=(g=true)=>{
      const h=host.chat({g})
      const say=(s,extra={},show=true)=>h.say(s,host.advance(12000),extra,show)
      return {...h,say,wait:host.advance}
    }
    await run(room)
  } finally {await host.close()}
})

const reading='滑轨我测出来是四十厘米，怎么裁比较好？'
const lookup='我量的滑轨长度那条还在吗？'
sample('本人报数独立于后续答复，草稿只依赖本人原文',async room=>{
  const h=room(false)
  const src=await h.say(reading)
  const first=h.sent(src,'用黄色粉笔画线。')
  const next=await h.say('照着做了，桌面不够宽怎么办？')
  h.sent(next,'挪到长凳旁边。').entry.recalled=true
  const result=await h.say(lookup)
  assert.match(result.prompt,/四十厘米/)
  assert.doesNotMatch(result.prompt,/长凳|粉笔|桌面/)
  assert.ok(result.valid('你当时报的是四十厘米。'))
  first.entry.recalled=true
  assert.ok(result.valid('你当时报的是四十厘米。'))
  src.entry.recalled=true
  assert.equal(result.valid('你当时报的是四十厘米。'),false)
})

sample('别的量、提问、答复、被撤原文和后来的冲突不能充当本人读数',async room=>{
  for(const [line,patch,extra] of [
    ['横杆我量出来是八十厘米。'],['滑轨我量出来是八十厘米吗？'],
    ['滑轨我没量过。'],[reading,{recalled:true}],[reading,{noMemory:true}],
    [reading,null,'刚才报错了。'],[reading,null,'滑轨我重新量了，是三十厘米。']
  ]){
    const h=room(false)
    const s=await h.say(line)
    h.sent(s,'滑轨是八十厘米。')
    Object.assign(s.entry,patch)
    if(extra)await h.say(extra,{authorConflict:true},false)
    assert.doesNotMatch((await h.say(lookup)).prompt,/四十厘米|八十厘米|三十厘米/,line)
  }
})

const more='我又摘了一篮青杏。'
const addQ='我接着又摘的那篮水果是什么？'
sample('前条及引用不能替代独立补充，撤回补充后复核失效',async room=>{
  const h=room()
  const prior=await h.say('我从田里摘了红樱桃。')
  const src=await h.say(more)
  await h.say('红樱桃留给我吧。',{...peer,replyLocal:prior.entry.id,
    replyMessageId:prior.entry.mid,replyTargetId:h.user})
  prior.entry.recalled=true
  const result=await h.say(addQ,{atMe:true})
  assert.match(result.prompt,/青杏/)
  assert.doesNotMatch(result.prompt,/红樱桃/)
  assert.ok(result.valid('你又摘了一篮青杏。'))
  src.entry.recalled=true
  assert.equal(result.valid('你又摘了一篮青杏。'),false)
})

sample('只有代词、不同动作、转述、竞争补充或后续撤回时不补全',async room=>{
  for(const lines of [
    ['我又摘了那个。'],['我又买了一篮青杏。'],['她说我又摘了一篮青杏。'],
    [more,'我还摘了一篮杨梅。'],[more,'我又摘了一篮杨梅。']
  ]){
    const h=room()
    for(const s of lines){
      const x=await h.say(s)
      if(s.startsWith('我又摘了一篮杨'))x.entry.recalled=true
    }
    await h.say('我又摘了一篮枇杷。',peer)
    assert.doesNotMatch((await h.say(addQ,{atMe:true})).prompt,/青杏|杨梅|枇杷|摘了那个/,lines.join(''))
  }
})

sample('长问句必须匹配本人补充的动作、数量和具体量词',async room=>{
  const question='我随后补借的那两本外文读物是什么？'
  for(const [line,ok] of [
    ['我还借了两本航海日志。',true],['我还借了三本航海日志。',false],
    ['我还借了两盒航海日志。',false],['我还买了两本航海日志。',false],
    ['我还借了两本航海日志吗？',false],['我还借了两本同款。',false]
  ]){
    const h=room()
    await h.say(line)
    await h.say('我还借了两本诗选。',peer)
    const result=await h.say(question,{atMe:true})
    assert.equal(/航海日志|同款/.test(result.prompt),ok,line)
    assert.doesNotMatch(result.prompt,/诗选/)
    if(ok){
      assert.ok(result.valid('你提到了航海日志。'))
      await h.say('不对，刚才报错了。',{authorConflict:true},false)
      assert.equal(result.valid('你提到了航海日志。'),false)
    }
  }
})

sample('后报的值不可见时拒绝退回先前读数',async room=>{
  for(const extra of [{authorConflict:true},{recalled:true},{forwarded:true},{}]){
    const h=room(false)
    await h.say('滑轨我量出来是五十厘米。')
    const correction=await h.say('滑轨我量出来是八十厘米。',{},false)
    Object.assign(correction.entry,extra)
    assert.doesNotMatch((await h.say(lookup)).prompt,/五十厘米|八十厘米/)
  }
})

sample('宿主历史有未编号的本人更正或重复消息标识时不能确定唯一来源',async room=>{
  for(const duplicate of [true,false]){
    const h=room(false)
    const {entry}=await h.say('滑轨我量出来是七十厘米。')
    h.log.push({...entry,mid:duplicate?entry.mid:undefined,id:entry.id+700,
      ts:h.wait(1000),text:'我刚才说反了。'})
    assert.doesNotMatch((await h.say(lookup)).prompt,/七十厘米/)
  }
})

const who='画展分组，我本人画的是谁来着？'
const mine='我画的是吹笛的少年。'
sample('同名插话时只取本人同谓语的明确宾语',async room=>{
  const h=room()
  await h.say('画展分组时我画了海边的渔夫。',peer)
  const s=await h.say(mine)
  await h.say('渔夫的草图呢？',peer)
  h.wait(160000)
  const result=await h.say(who)
  assert.match(result.prompt,/吹笛的少年/)
  assert.doesNotMatch(result.prompt,/渔夫/)
  assert.ok(result.valid('你画的是吹笛的少年。'))
  s.entry.authorConflict=true
  assert.equal(result.valid('你画的是吹笛的少年。'),false)
})

sample('省略不跨作者、会话、失效来源或歧义',async room=>{
  for(const extra of [peer,{forwarded:true},{authorConflict:true},{noMemory:true},{replyLocal:93},{quoted:true}]){
    const h=room()
    await h.say(mine,extra)
    assert.doesNotMatch((await h.say(who)).prompt,/吹笛的少年/,JSON.stringify(extra))
  }
  for(const other of ['我画的是牧羊人。','记错了，我没画。']){
    const h=room()
    await h.say(mine)
    await h.say(other)
    assert.doesNotMatch((await h.say(who)).prompt,/吹笛的少年|牧羊人/)
  }
  const h=room()
  await h.say(mine)
  assert.doesNotMatch((await room().say(who)).prompt,/吹笛的少年/)
  h.wait(3600000)
  assert.doesNotMatch((await h.say(who)).prompt,/吹笛的少年/)
})
