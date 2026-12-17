import test from 'node:test';
import assert from 'node:assert/strict';
import {relationship,milestone,signal} from './src/relationship.mjs';
const day=86400000,now=1900000000000;
const scope={tenant:'test',room:'lake',kind:'group',agent:'dragon',speaker:'dawn'};
const parent={...scope,id:'parent',role:'assistant',author:'dragon',recipient:'dawn',text:'今天画什么',confirmed:true,at:now-30000};
const message={...scope,id:'a',author:'dawn',role:'human',name:'晴天',replyTo:'parent',text:'我们一起完成了夏日手册',at:now-15000};
const use=(rows,o={})=>relationship({...scope,clock:()=>now,read:()=>rows,verify:()=>true,authorize:()=>true,...o});
test('关系只按同一会话中本人对助手的明确回复核实，不借昵称和相邻发言',()=>{
 const rows=[parent,message];
 assert.match(use(rows).answer('回忆 我们的故事'),/当时的说法.*夏日手册/);
 for(const extra of [{author:'other'},{replyTo:undefined},{room:'other'},{kind:'private'},{at:parent.at},{role:'assistant'},{quoted:true},{forwarded:true},{anonymous:true},{revoked:true},{replyConflict:true}]){
  assert.deepEqual(use([parent,{...message,...extra}]).inspect().entries,[]);
 }
 for(const extra of [{author:'other'},{recipient:'other'},{confirmed:false},{room:'other'},{revokedAt:now},{role:'human'}]){
  assert.deepEqual(use([{...parent,...extra},message]).inspect().entries,[]);
 }
 assert.equal(use(rows).answer('贴贴'),null);
 assert.equal(use(rows).answer('回忆 其他人的故事'),null);
});
test('拒绝、情绪和玩笑不生成稳定画像，明确称呼仍能保存',()=>{
 assert.equal(signal('请不要再这么叫我'),'boundary');
 assert.equal(signal('今天心情不好'),'moment');
 assert.equal(signal('你帮我完成了吗？'),'uncertain');
 for(const text of ['开个玩笑','我不喜欢你了','我们一起完成了海报才怪','谢谢你帮我做海报但没做完','我们一起完成了试卷吗','听说我们一起完成了海报','我们一起完成了她的练习','我们一起完成了作业（狗头）','我喜欢喝茶才怪','以后叫我讨厌你','我喜欢喝咖啡开个玩笑']){
  assert.equal(milestone(text),undefined,text);
 }
});
test('同日消息降重，老感谢从默认提示淡出，固定记录、历史和约定可回查',()=>{
 const msg=(n,text,ago)=>({...message,kind:'private',id:String(n),replyTo:undefined,recipient:'dragon',at:now-ago*day-n,text});
 const rows=[msg(1,'谢谢你帮我整理溪谷照片',130),msg(2,'我们约好下次一起画画',130),
  msg(3,'我们一起画完了风筝',5),msg(4,'我们一起画完了风筝',5)];
 const api=use(rows,{kind:'private'});
 const review=api.inspect();
 assert.equal(review.stats.repeated,1);assert.equal(review.stats.old,1);
 assert.doesNotMatch(api.answer('回忆 我们的故事'),/溪谷/);
 assert.match(api.answer('回忆 我们的故事'),/画画/);
 assert.match(api.answer('回忆 我们的历史'),/溪谷/);
 assert.equal(use(rows,{kind:'private',isPinned:(_,r)=>r.id==='1'}).inspect().entries[0].detail,'整理溪谷照片');
 assert.equal(rows.length,4);
});
test('临发前撤回与权限变化、同号冲突、来源核验失败',()=>{
 const rows=[parent,message];
 let n=0;
 assert.doesNotMatch(use(rows,{read:()=>++n===1?rows:[parent]}).answer('回忆 我们的故事'),/夏日/);
 assert.deepEqual(use([...rows,{...message,author:'other'}]).inspect().entries,[]);
 assert.deepEqual(use(rows,{verify:(_,r)=>r.role!=='assistant'}).inspect().entries,[]);
 assert.deepEqual(use(rows,{authorize:()=>Promise.resolve(true)}).inspect().entries,[]);
});
