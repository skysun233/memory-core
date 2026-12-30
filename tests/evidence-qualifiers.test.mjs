import test from 'node:test'
import assert from 'node:assert/strict'
import {extractQualifiers,qualifyEvidence,resolveQualifiers} from '../src/bridge/evidence-qualifiers.mjs'

// These are already-scoped author turns. Each row changes just one detail.
const compare=(query,yes,no,opts={})=>{
  const info=extractQualifiers(query,opts)
  assert.equal(qualifyEvidence(info,yes).status,'support',query)
  assert.notEqual(qualifyEvidence(info,no,{semantic:.99}).status,'support',query)
  assert.equal(resolveQualifiers(info,[no,yes]),1,query)
  assert.equal(resolveQualifiers(info,[yes,no]),0,query)
}

test('保留完整名称、物件类别及相邻修饰词',()=>{
  compare('我刚说把琥珀色手电收哪儿了？','琥珀色手电收进工具柜了。','银色手电收进工具柜了。')
  compare('我给「浮声」展板定了什么底色？','「浮声」展板的底色定成草绿了。','「浮声」横幅的底色定成草绿了。')
  compare('我把羊绒披肩搬到东侧的那句原话是什么？','我把羊绒披肩搬到东侧。','我把棉布披肩搬到东侧。')
  compare('我说哑光的风扇收哪儿了？','哑光风扇收在储藏柜。','哑光托盘和亮面风扇都收在储藏柜。')
})

test('数值要与同一句中的对象绑定',()=>{
  compare('我说青缎装了几卷？','素绸装了七卷，青缎装了五卷。','素绸装了七卷，青缎已经入库。')
  compare('我说早班装7箱，晚班装9箱的那句原话呢？','早班装七箱，晚班装九箱。','晚班装七箱，早班装九箱。')
  compare('我说水杉种子每袋17颗、每盒6袋那条原话呢？',
    '水杉种子每袋17颗，每盒6袋。','水杉种子每包17颗，每盒6袋。')
})

test('询问确定值时，不拿草案或其他尺度代答',()=>{
  compare('短杆直径最终是多少？','短杆直径最终确认了，十八毫米。','短杆直径暂定十八毫米。')
  compare('短杆直径最终是多少？','短杆直径最终确认了，十八毫米。','短杆半径最终确认了，十八毫米。')
  compare('我说西侧夜场排在什么时候？','西侧夜场定在周六。','西侧夜场还没定，周六只是备选。')
})

test('保留版本、型号、时分和引文中的数字格式',()=>{
  compare('我说塔钟 X-42 Pro 的铃声那句原文呢？','塔钟 X-42 Pro 的铃声。','塔钟 X-42 Pro+ 的铃声。')
  compare('我问海图 6.12.0 能否缩放那次，你怎么回的？',
    '海图 6.12.0 能缩放吗？','海图 6.12.00 能缩放吗？')
  compare('我说西关 08:04 集合那句原文呢？','西关08:04集合。','西关08:40集合。')
  compare('我写“合计 7.00 元”那条原话是什么？','合计7.00元，收齐了。','合计7.0元，收齐了。')
})

test('允许明确的换算，数字不能脱离单位',()=>{
  compare('我说把测距仪调到0.6米那句原话呢？','把测距仪调到60厘米。','把测距仪调到0.6厘米。')
  compare('我说岩洞探访30分钟的那条原话呢？','岩洞探访半小时。','岩洞探访半天。')
})

test('否定和比较方向跟随动作，不借用邻句的否定词',()=>{
  compare('我说别把花车搬上石桥的那句原话呢？','花车别搬上石桥，沿河走。','花车搬上石桥，别沿河走。')
  compare('我说长途巴士比专线晚到的那句原话呢？','长途巴士比专线晚到。','长途巴士比专线早到。')
})

test('先判断原话是否唯一，不能用排序分数消除重复',()=>{
  const info=extractQualifiers('我问后山缆车能不能加两排座位那次，你怎么回的？')
  const rows=['后山缆车能加2排座位吗？','后山缆车能加两排座位吗？']
  assert.equal(resolveQualifiers(info,rows.slice(0,1)),0)
  assert.equal(resolveQualifiers(info,rows,{scores:[.99,.03]}),null)
  assert.equal(qualifyEvidence(info,'后山缆车能加两排座位。').status,'unrelated')
  assert.equal(resolveQualifiers(info,['气象站有哪里的地图？'],{scores:[1]}),null)
})

test('缺乏可核实内容时返回未定，不回传候选正文',()=>{
  const info=extractQualifiers('那句怎么说的？')
  assert.notEqual(qualifyEvidence(info,'晚会改期。',{semantic:1}).status,'support')
  assert.deepEqual(qualifyEvidence(null,'临时样例。'),{status:'unknown',reason:'input'})
  assert.equal(resolveQualifiers(info,[]),null)
})

test('换说法仍需独立线索，分数不完整、接近或极性不符时不补答',()=>{
  const info=extractQualifiers('我说云台开机时反复重启那句原话呢？')
  const lines=['云台启动后总重启。','播放器下周送修。']
  assert.equal(resolveQualifiers(info,lines,{scores:[.9,.2]}),0)
  assert.equal(resolveQualifiers(info,lines,{scores:[.9]}),null)
  assert.equal(resolveQualifiers(info,lines,{scores:[.9,.89]}),null)
  assert.equal(qualifyEvidence(info,'云台启动后并没重启。',{semantic:.95}).status,'conflict')
})

test('不能截掉失效候选再选另一条',()=>{
  const info=extractQualifiers('我说西关 08:04 集合那句原文呢？')
  const source='西关08:04集合。'
  assert.equal(resolveQualifiers(info,[source,'']),null)
  assert.equal(resolveQualifiers(info,[source,source.repeat(100)]),null)
})
