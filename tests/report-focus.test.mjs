import test from 'node:test'
import assert from 'node:assert/strict'
import {reportCollision} from '../src/bridge/ambient-purpose.mjs'
import {foundSomethingElse} from '../src/bridge/situational-link.mjs'

test('同一定位线索对应多个物件，叙述、明确问句和单一候选要分开',()=>{
 const rows=[{text:'《夜航》这盘磁带听到第27段就没声了'},{groupBody:'《潮起》播放到27段有杂音'}]
 assert(reportCollision('放到27突然清晰了，终于知道是谁在唱了。',rows))
 assert(!reportCollision('放到27突然清晰了，终于知道是谁在唱了。',rows.slice(0,1)))
 assert(!reportCollision('放到27突然清晰了，终于知道是谁在唱了。',[rows[0],rows[0]]))
 assert(!reportCollision('《潮起》放到27，终于知道是谁在唱了。',rows))
 assert(!reportCollision('我想知道27段是谁在唱，你记得吗？',rows))
})
test('发现旧失物不一定在汇报之前的计划，仍保留明确提及原目标的语境',()=>{
 const goal='我要拉开画架旁边那层遮光帘，看看画面有没有色差'
 assert(foundSomethingElse(goal,'拉开帘子一看，居然发现丢了很久的钥匙扣。'))
 assert(!foundSomethingElse(goal,'拉开帘子一看，发现画面有点偏红。'))
 assert(!foundSomethingElse(goal,'拉开帘子一看，发现画架上有之前不见的色卡。'))
})
