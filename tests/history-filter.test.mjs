import test from 'node:test'
import assert from 'node:assert/strict'
import {createHistoryFilter} from '../src/bridge/history-filter.mjs'

const token=(ref,revision='r1')=>({ref,revision})
const node=(name,source=[],kind='original')=>({
 ...token(name),kind,parents:source.map(v=>token(v)),eligible:true,complete:true,restricted:false
})
function example(){
 const sources=[
  node('A'),node('B'),node('C',['A'],'reply'),node('D',['B','C'],'summary'),
  node('E',['A'],'quotation'),node('F',['D'],'card'),node('G',['B'],'fragment')
 ]
 return {version:1,turnToken:'turn1',scope:'room1',policyStamp:'v2',authorized:true,
   complete:true,sources,items:sources.map(r=>token(r.ref)),cache:null}
}
const use=plan=>({complete:true,positions:plan.allow.slice(),cache:plan.cache})
function setup(protectedFirst=true){
 const s=example()
 s.sources[0].restricted=protectedFirst
 const f=createHistoryFilter(()=>structuredClone(s))
 const p=f.prepare()
 return {s,f,p}
}
test('受限原话所派生的答复、摘录、汇总、卡片全部排除，独立材料继续可用',()=>{
 const {s,f,p}=setup()
 assert.deepEqual(p.allow,[1,6])
 assert(f.verify(p,use(p)))
 assert(f.verify(p,use(p)))
 assert(!f.verify({...p},use(p)))
 assert.equal(p.cache,'none')
 assert(Object.isFrozen(p)&&Object.isFrozen(p.allow))
 const second=createHistoryFilter(()=>s)
 assert(!second.verify(p,use(p)))
 assert.deepEqual(Object.keys(p).sort(),['allow','cache','status','version'])
})
test('候选在组装前后改变时，原下标不能继续使用',async t=>{
 for(const [name,edit]of Object.entries({
  order:s=>s.items.reverse(), turn:s=>s.turnToken='next', scope:s=>s.scope='other',
  grant:s=>s.authorized=false, snapshot:s=>s.complete=false,
  policy:s=>s.policyStamp='new', copy:s=>s.items.push(token('x')),
  protect:s=>s.sources[1].restricted=true, parent:s=>s.sources[1].revision='latest',
  revoked:s=>s.sources[1].eligible=false, edit:s=>s.items[0].revision='r2'
 }))await t.test(name,()=>{
  const {s,f,p}=setup()
  const old=structuredClone(s)
  edit(s)
  assert(!f.verify(p,use(p)))
  Object.assign(s,old)
  assert(!f.verify(p,use(p)))
 })
})
test('少报、多用、漏报和乱序的历史均不能核验',()=>{
 for(const changed of [{positions:[1]},{positions:[1,0,6]},{positions:[6,1]},
     {positions:new Array(2)},{cache:'reuse'},{complete:false}]){
  const {f,p}=setup()
  assert(!f.verify(p,{...use(p),...changed}))
 }
})
test('禁用过的缓存不能在下一轮原样带回',()=>{
 const {s,f}=setup(false)
 s.cache={revision:'old',complete:true,scope:s.scope,policyStamp:s.policyStamp,items:s.items.slice(0,3)}
 assert.equal(f.prepare().cache,'reuse')
 s.sources[0].restricted=true
 assert.equal(f.prepare().cache,'fresh')
 s.turnToken='turn3'
 assert.equal(f.prepare().cache,'fresh')
 s.cache.items=[token('B')];s.cache.revision='clean'
 const next=f.prepare()
 assert.equal(next.cache,'reuse')
 assert(f.verify(next,use(next)))
 s.cache.revision='differentCache'
 assert(!f.verify(next,use(next)))
 for(const delta of [{scope:'other'},{policyStamp:'old'},{complete:false},
   {items:[token('G')]},{items:[]},{items:[token('B','old')]}]){
  const cs=createHistoryFilter(()=>({...s,cache:{...s.cache,...delta}}))
  assert.equal(cs.prepare().cache,'fresh')
 }
})
test('丢了来源、不完整、版本过期、循环、错误类型的派生不作为原话',()=>{
 for(const altered of [
  {parents:[]},{parents:[token('X')]},{parents:[token('D')]},
  {parents:[token('A','earlier')]},{complete:false},{kind:'other'},
  {kind:'original'},{restricted:undefined},{eligible:undefined}]){
  const {s,f}=setup(false)
  Object.assign(s.sources[2],altered)
  const chosen=f.prepare()
  assert.deepEqual(chosen.allow,[0,1,4,6])
 }
})
test('不可用时不默认放行，拒绝重复身份和缺少版本的快照',()=>{
 for(const change of [
  s=>s.sources.push(s.sources[1]),s=>s.items.push(s.items[0]),s=>s.authorized=false,
  s=>s.items[1].revision='',s=>delete s.turnToken,s=>s.version=3,s=>s.complete=false,
  s=>delete s.sources[0],s=>s.policyStamp='  ',s=>s.scope='',s=>s.items.length=5000]){
  const {s,f}=setup()
  change(s)
  const p=f.prepare()
  assert.deepEqual(p.allow,[])
  assert(['isolated','unavailable'].includes(p.status))
  assert(!f.verify(p,use(p)))
 }
 const unavailable=createHistoryFilter(()=>{throw Error('unavailable')}).prepare()
 assert.equal(unavailable.status,'unavailable')
})
test('来源表顺序无关，实际拼装顺序仍须绑定。旧版本与其他合法材料可以并存',()=>{
 const {s,f,p}=setup(false)
 s.sources.reverse()
 assert(f.verify(p,use(p)))
 s.sources.push({...node('A'),revision:'old',restricted:true})
 const plan=f.prepare()
 assert.equal(plan.status,'filtered')
 assert.deepEqual(plan.allow,[0,1,2,3,4,5,6])
 s.sources.find(r=>r.ref==='E').parents=[token('A','old')]
 assert.deepEqual(f.prepare().allow,[0,1,2,3,5,6])
 s.cache={complete:true,revision:'prev',scope:s.scope,policyStamp:s.policyStamp,items:[{ref:'A'}]}
 const current=f.prepare()
 assert.equal(current.cache,'fresh')
 assert.equal(current.status,'filtered')
})
test('深度上限独立于遍历顺序',()=>{
 const {s,f}=setup(false)
 s.sources=[node('0')]
 for(let i=1;i<=130;i++)s.sources.push(node(String(i),[String(i-1)],'quotation'))
 s.items=['130','129','128','1'].map(name=>token(name))
 assert.deepEqual(f.prepare().allow,[2,3])
 s.items.reverse()
 assert.deepEqual(f.prepare().allow,[0,1])
})
