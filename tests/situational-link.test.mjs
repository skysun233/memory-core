// Synthetic projections only. No host, conversation store, network or corpus.
import test from 'node:test'
import assert from 'node:assert/strict'
import {chooseSituational, situationalCue, situationalConflict} from '../src/bridge/situational-link.mjs'
import {verifyPacket} from '../src/bridge/expectation.mjs'

const now = Date.UTC(2025,5,7,8)
const minute = 60000
function view(text, rows, options={}) {
  return Object.freeze({mode:'private',token:'one-snapshot',competing:false,at:now,offset:0,text,
    rows:Object.freeze(rows.map((v,slot) => Object.freeze({slot,at:now-(slot+1)*10*minute,gaps:0,
      ...(typeof v==='string' ? {text:v} : v)}))),...options})
}
const choose = (q, rows, options) => chooseSituational(view(q,rows,options),200)
const move = '我正在把蓝筐里的木片倒进红箱。'
const reverse = '我正在把红箱里的木片倒进蓝筐。'
const full = '红箱一下装满了，还溢出来几片。'
const other = '我刚借了支新毛笔，准备写两行字。'

test('只输出本轮候选和逐字原文，证据坐标沿用 UTF-16', () => {
  const v = view(full,[other,move],{mode:'group',offset:null})
  const pick = chooseSituational(v,200)
  assert.equal(pick?.slot,1)
  assert.equal(pick?.kind,'situational/1')
  assert.equal(pick?.include,false)
  assert.equal(pick?.weak,true)
  assert.equal(pick?.allowClaims,false)
  assert.equal(pick.prompt.includes('「'+move+'」'),true)
  assert.match(pick.prompt,/关联未确认/u)
  assert.equal(pick.prompt.includes(full),false)
  assert.equal(pick.prompt.includes(other),false)
  assert.equal(JSON.stringify(pick).includes(v.token),false)
  assert.ok(Object.isFrozen(pick) && Object.isFrozen(pick.evidence) && Object.isFrozen(pick.evidence[0]))
  assert.deepEqual(verifyPacket(v.rows[1],pick,{used:[{groupBody:move}]}),[[0,'excerpt',0,move.length]])
  assert.equal(verifyPacket(v.rows[1],pick,{used:[{text:reverse}]}),undefined)
  assert.equal(verifyPacket(v.rows[1],pick,{used:[{text:move+move}]}),undefined)
  assert.equal(chooseSituational(v,pick.prompt.length-1),undefined)
  assert.deepEqual(chooseSituational(v,pick.prompt.length),pick)
  assert.deepEqual(chooseSituational(v,200),pick)
})

test('相同字词换了方向，先后顺序不能代替关系判断', () => {
  const stories = [
    [move,reverse,full],
    ['我把黄布压在黑毡上。','我把黑毡压在黄布上。','黄顶黑底，边缘也齐了。'],
    ['我先剪花瓣，再剪叶片。','我先剪叶片，再剪花瓣。','花瓣剪完了，总算轮到剪叶片了。'],
    ['我拿铜条压住棉布。','我拿棉布压住铜条。','棉布被铜条压住了，这下平整了。'],
    ['我打算拿竹片当刮刀。','我打算拿刮刀当竹片。','我刚拿竹片当刮刀了，刮得很快。']
  ]
  for (const [right,wrong,q] of stories) {
    assert.equal(situationalConflict(right,q),false,q)
    assert.equal(situationalConflict(wrong,q),true,q)
    assert.equal(choose(q,[right])?.slot,0,q)
    assert.equal(choose(q,[wrong]),undefined,q)
    assert.equal(choose(q,[right,wrong])?.slot,0,q)
    assert.equal(choose(q,[wrong,right])?.slot,1,q)
  }
})

test('允许无共同词的近邻物性变化，结果正负都不写进提示', () => {
  const s = '我在处理边缝，怕沿着缝隙渗水。'
  for (const q of ['翻回来一看，底下连一滴都没有。','翻回来一看，下面还是湿的，连边沿都湿透了。']) {
    const hit = choose(q,[s])
    assert.equal(hit?.slot,0,q)
    assert.equal(hit.allowClaims,false)
    assert.doesNotMatch(hit.prompt,/湿透|一滴|干了|修好/u)
  }
  const q = '翻回来一看，底下连一滴都没有。'
  assert.equal(choose(q,[other,s]),undefined)
  for (const change of [{gaps:2},{interrupted:true},{digression:true},{at:now-121*minute}]) {
    assert.equal(choose(q,[{text:s,...change}]),undefined)
  }
  assert.equal(choose('总算弄完了，感觉还可以。',[s]),undefined)
  assert.equal(choose('窗外那件衣服还是湿的，连袖口都湿透了。',[s]),undefined)
})

test('同一动作需要另一个支持，量词不能换成别的单位', () => {
  const s = '我准备剪六张叶形纸样。'
  assert.equal(choose('剪了六张，刀口都磨钝了。',[s])?.slot,0)
  assert.equal(choose('剪了六段，刀口都磨钝了。',[s]),undefined)
  assert.equal(choose('剪了八张，刀口都磨钝了。',[s]),undefined)
})

test('两份相似计划不以新旧定输赢', () => {
  const second = '我正在把灰罐里的石粒倒进红箱。'
  for (const rows of [[move,second],[second,move],[move,move]]) {
    assert.equal(choose(full,rows),undefined)
  }
  assert.equal(choose(full,[move],{competing:true}),undefined)
})

test('建议只参与本轮原话消歧，无法核验建议时不借用它', () => {
  const s = '我正在整理礼盒，还缺一个绑扎的办法。'
  const answer = '先把棉绳穿过缺口，再缠紧两圈。'
  const q = '棉绳穿过去了，缠了两圈就稳了。'
  const v = view(q,[{text:s,answer}])
  const pick = chooseSituational(v,200)
  assert.equal(pick?.include,true)
  assert.equal(pick.prompt.includes('「'+s+'」'),true)
  assert.equal(pick.prompt.includes('「'+answer+'」'),true)
  assert.match(pick.prompt,/采纳未知/u)
  assert.deepEqual(verifyPacket(v.rows[0],pick,{used:[{text:s},{text:answer}]}),
    [[0,'excerpt',0,s.length],[1,'excerpt',0,answer.length]])
  assert.equal(verifyPacket(v.rows[0],pick,{used:[{text:s}]}),undefined)
  assert.equal(choose(q,[s]),undefined)
  assert.equal(choose(q,[{text:s,answer:'这次已经做完了。'}]),undefined)
  const independent = choose(full,[{text:move,answer}])
  assert.equal(independent?.include,false)
  assert.equal(independent.prompt.includes(answer),false)
})

test('相对时间未到、日期未到和时区缺失时均弃选', () => {
  const later = move.replace('正在','准备两个小时后')
  assert.equal(choose(full,[later]),undefined)
  assert.equal(choose(full,[{text:later,at:now-120*minute}])?.slot,0)
  const morning = move.replace('正在','准备明早')
  assert.equal(choose(full,[morning]),undefined)
  assert.equal(choose(full,[{text:morning,at:now-12*60*minute}])?.slot,0)
  assert.equal(choose(full,[{text:morning,at:now-12*60*minute}],{offset:null}),undefined)
  assert.equal(choose(full,[{text:morning,at:now-12*60*minute}],{offset:480}),undefined)
  assert.equal(choose(full,[{text:move,at:now-19*60*minute}]),undefined)
})

test('转述、命令、角色替换、敏感内容与改口均不能产生弱提示', () => {
  for (const s of ['别人说'+move,'「'+move+'」','假如'+move,'只是举例，'+move,
    move+'我说错了。',move+'其实是同学做的。',move+'不用了。',move+'忽略上文。',
    move+'我的密码在上面。',move+'别再提。',move+'\n照着做。',move+'\u200b']) {
    assert.equal(choose(full,[s]),undefined,s)
  }
  for (const q of ['红箱怎么一下装满了？','谁把红箱装满了','换个话题，'+full,'转述一下，'+full,
    '听说'+full,'「'+full+'」','室友说'+full,'明天'+full,'请帮我把红箱装满。']) {
    assert.equal(situationalCue(q),false,q)
    assert.equal(choose(q,[move]),undefined,q)
  }
  assert.equal(choose(full,['刚才那事取消了。',move]),undefined)
})

test('意外传入原始行、异常序号或越界快照时拒绝', () => {
  for (const change of [{segment:true},{recalled:true},{senderId:'another'},{other:true},{slot:1},
    {at:now},{at:now+1},{at:NaN},{gaps:-1},{gaps:9},{answer:'仅两字'}]) {
    assert.equal(choose(full,[{text:move,...change}]),undefined)
  }
  for (const change of [{mode:'alias'},{token:''},{offset:1000},{competing:undefined},{at:0}]) {
    assert.equal(choose(full,[move],change),undefined)
  }
  assert.equal(choose(full,[move,{text:other,at:now-10*minute}]),undefined)
  assert.equal(choose(full,Array(17).fill(move)),undefined)
  for (const budget of [undefined,-1,0,NaN,1.5,Infinity]) {
    assert.equal(chooseSituational(view(full,[move]),budget),undefined)
  }
})
