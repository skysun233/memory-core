import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import {openHost,has} from './harness.mjs'
import {chooseBackdrop} from '../src/bridge/backdrop.mjs'
import {sceneRelation,incidentalScene} from '../src/bridge/scene-purpose.mjs'

const prior='我一直想买个手摇磨豆机，特别喜欢自己慢慢磨出来的香气。'
const distant=4*24*60
const pick=(text,history=prior)=>chooseBackdrop({text,at:distant*60000,rows:[
 {slot:0,at:0,text:history,gaps:0}
]},500)

test('重复的长名词不能充当两个独立细节',()=>{
 const q='那个手摇磨豆机旁边，放着另一台手摇磨豆机。'
 assert.equal(sceneRelation(q,prior),'unknown')
 assert.equal(pick(q),undefined)
 assert.equal(incidentalScene(q,prior,distant),true)
 assert.equal(incidentalScene('之前提过的手摇磨豆机是什么样的？',prior,distant),false)
})

test('观察到现场人物动作与换成他人的计划分开判断',()=>{
 assert.equal(sceneRelation('天幕拉开了，她又从侧边走了出来。','我最盼着今晚能看到新节目。'),'unknown')
 assert.equal(sceneRelation('去商店逛了一圈，她又买了手摇磨豆机。',prior),'different')
})

test('同目标可以只共享一个短词，也能靠独立细节互证',()=>{
 assert.ok(pick('店员刚把两把竹扇递给我了。','我一直想挑把竹扇带去散步。'))
 assert.ok(pick('手摇磨豆机终于到了，马上试一试。'))
 assert.ok(pick('今天刚用手摇磨豆机磨了两杯，满屋子都是香气。'))
 assert.ok(pick('朋友陪我买到手摇磨豆机了。'))
})

test('第三方、换用途、报道、比喻、同名与另问操作不回填，近远和群私都覆盖',async()=>{
 const host=await openHost(fileURLToPath(new URL('../',import.meta.url)),
   {domain:path.join(process.env.QA_SCRATCH||os.tmpdir(),'purpose')})
 const time=Date.UTC(2026,4,7,10)
 const checks=[
  '同事刚买到手摇磨豆机，早上带来办公室了。',
  '朋友的手摇磨豆机到货了，给我看了照片。',
  '那个手摇磨豆机的螺丝用多大扳手？',
  '我把手摇磨豆机改成笔筒了，桌上终于整齐了。',
  '新闻里报道手摇磨豆机销量已经翻倍了。',
  '整条街就像一台手摇磨豆机，轰隆隆地响了起来。',
  '我刚拿到手摇磨豆机模型，挺逼真的。',
  '新开了一家叫手摇磨豆机的旅馆，今天开始了试营业。'
 ]
 try{
  for(const g of [true,false])for(const age of [16,distant]){
   for(const ask of checks){
    const chat=host.chat({g})
    await chat.say(prior,time-age*60000)
    assert.ok(!has((await chat.say(ask,time)).prompt,'慢慢磨出来的香气'),ask)
   }
   const chat=host.chat({g})
   const source=await chat.say(prior,time-age*60000)
   const result=await chat.say('店里手摇磨豆机只剩最后一台了，刚好轮到我。',time)
   assert.ok(has(result.prompt,prior))
   source.entry.recalled=true
   assert.equal(result.valid('嗯，我在听。'),false)
  }
 }finally{await host.close()}
})
