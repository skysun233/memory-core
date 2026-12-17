import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryStore } from './src/store.js';
import { retrieveMemory } from './src/retrieval.js';
import { linkedBookContext } from './src/private-evidence.js';

test('更正证据独立核对归属、话题、数值和截止轮次', () => {
  const store = new MemoryStore();
  add(store, 1, '陈叔的鱼缸容量原来写的是十八升。');
  add(store, 2, '我算错了，陈叔的鱼缸容量从十八升更正为二十四升。');
  add(store, 3, '我算错了，陈叔的背包容量改成了四十升。');
  add(store, 4, '我算错了，王叔的鱼缸容量是五十升。');
  const ask = (query, cutoffTurn) => retrieveMemory(store, key, query, { now: at + 600000, cutoffTurn }).prompt;
  const falseClaim = ask('陈叔的鱼缸是三十升吗？', 4);
  assert.match(falseClaim, /三十升.*有出入[\s\S]*鱼缸容量从十八升更正为二十四升/);
  assert.doesNotMatch(ask('陈叔的鱼缸是24升吗？', 4), /有出入/);
  assert.doesNotMatch(ask('陈叔的鱼缸是三十升吗？', 1), /用户曾更正/);
  assert.doesNotMatch(ask('陈叔的侄子用的是三十升的鱼缸吗？', 4), /用户曾更正/);
});

const key = 'private:23456';
const at = new Date(2027, 2, 12, 14).getTime();
function add(store, turn, text, time = at + turn * 60000) {
  return store.add(key, { turn, text, who: '用户', at: time });
}
function recall(store, query, cutoffTurn = 10) {
  return retrieveMemory(store, key, query, { mode: 'ambient', now: at + 600000, cutoffTurn });
}

test('按承诺原话的发言日换算跨年星期，略过其他人的约定和后续改期', () => {
  const store = new MemoryStore();
  const start = new Date(2026, 11, 31, 16).getTime();
  const now = new Date(2027, 0, 12, 10).getTime();
  add(store, 1, '我答应了小陶，下星期二带他去陶艺馆做一只茶杯。', start);
  add(store, 2, '我答应了小林，明天去修留声机。', start + 60000);
  add(store, 3, '小陶说陶艺馆临时闭馆，改期再去。', start + 120000);
  const ask = (q, cutoffTurn) => retrieveMemory(store, key, q, { now, cutoffTurn }).prompt || '';
  assert.match(ask('小陶问我什么时候兑现承诺？', 2), /2027年1月5日 星期二.*茶杯/);
  assert.doesNotMatch(ask('小陶问我什么时候兑现承诺？', 2), /留声机/);
  assert.doesNotMatch(ask('小陶问我什么时候兑现承诺？', 3), /当时约定日期/);
  assert.doesNotMatch(ask('小陶问我什么时候兑现承诺？', 0), /当时约定日期/);
});

test('追问物件去向时，以摆放位置、包装、物件和经手人串起两次用户记录', () => {
  const store = new MemoryStore();
  add(store, 1, '老许看上了我那叠旧画稿。我把那叠画稿放在矮柜上了。');
  add(store, 2, '老许今天过来拿东西。我把旧茶具送给了他。');
  add(store, 3, '老周上周来玩。我把旧画稿送给了他。');
  add(store, 4, '老许今天来了。我把旧画稿交给了他，他收好后拿去装裱。');
  const result = retrieveMemory(store, key, '放在矮柜上那叠东西是什么，最后去哪儿了？', { now: at + 600000, cutoffTurn: 4 });
  assert.match(result.prompt, /那叠画稿放在矮柜上.*旧画稿交给了他/s);
  assert.deepEqual(result.used.map((e) => e.turn), [1, 4]);
});

test('针对亲友给建议时，区分本人原话、助手的既有建议和其他人的喜好', () => {
  const store = new MemoryStore();
  add(store, 1, '我妈编毛衣的时候手指磨得通红。');
  store.addSelf(key, { turn: 1, at: at + 60000, text: '你妈的编织习惯要慢慢改。\n\n你下次去，可以顺手给她带个指套。' });
  add(store, 2, '爸爸特别喜欢橘子皮。');
  const result = recall(store, '周末打算给妈带点礼物，该送什么？');
  assert.match(result.prompt, /用户.*手指.*助手.*指套/s);
  assert.doesNotMatch(result.prompt, /橘子/);
  assert.equal(recall(store, '周末打算给妈带点礼物，该送什么？', 0).prompt, null);
});

test('涉及第三方亲属的生日时，只引用能同时指向该人和这类亲属的生日', () => {
  const store = new MemoryStore();
  add(store, 1, '张老师说她侄子生日在三月十八号，想去看水族馆。');
  add(store, 2, '李老师说她侄子四月五号过生日，想去天文台。');
  add(store, 3, '张老师自己的生日是十月三号。');
  const result = recall(store, '张老师说她侄子要过生日，后来庆祝了没？');
  assert.match(result.prompt, /三月十八号/);
  assert.doesNotMatch(result.prompt, /四月|十月/);
  assert.deepEqual(result.used.map((event) => event.turn), [1]);
});

test('解释当前现象时，只采用同一段交谈的用户更正，并保留这次的不确定性', () => {
  const store = new MemoryStore();
  add(store, 1, '蓝牙耳机老是断线卡顿。');
  add(store, 2, '跟电脑没关系，是接收器接触不良。');
  add(store, 3, '跟洗衣液没关系，是门没扣紧。', at + 86400000);
  const result = recall(store, '蓝牙耳机又断线卡顿了，是怎么回事？');
  assert.match(result.prompt, /本次原因仍未确认[\s\S]*接收器/);
  assert.doesNotMatch(result.prompt, /洗衣液/);
});

test('沉浸在眼前见闻时抑制全天的无关事项，仍可主动询问行程', () => {
  const store = new MemoryStore();
  add(store, 1, '我和师傅约了今天去看新房。');
  assert.equal(recall(store, '窗外有一对小鸟跳来跳去，我蹲着看了好久。').prompt, null);
  assert.match(recall(store, '今天有什么安排？').prompt, /看新房/);
});

test('书名只在同一来源仅有一个书名时随代词补全', () => {
  const excerpt = '她借了那本书，下个月给我拿回来。';
  const withBook = (start) => ({ text: start + '\n' + excerpt, excerpt });
  assert.match(linkedBookContext(withBook('昨天翻出《萤火记》。下午陆老师来电话。'), 120), /《萤火记》.*陆老师.*她借了/);
  assert.equal(linkedBookContext(withBook('我在读《萤火记》和《铜铃》。'), 120), excerpt);
});

test('选餐馆只采用仍有效的本人范围，改口和到期都能取消', () => {
  const store = new MemoryStore();
  add(store, 1, '这一个月你先别给我推荐太远的店，就松林路附近。', at);
  add(store, 2, '我朋友说她只考虑长桥街附近。');
  const query = '我想吃顿好的，给我推荐两家饭店吧。';
  assert.match(recall(store, query).prompt, /松林路附近/);
  assert.doesNotMatch(recall(store, '给朋友推荐两家饭店吧。').prompt ?? '', /用户先前定下/);
  assert.doesNotMatch(retrieveMemory(store, key, query, { mode: 'ambient', now: at + 31 * 86400000 }).prompt ?? '', /用户先前定下/);
  add(store, 3, '现在不用非要在附近，远一点也可以。');
  assert.doesNotMatch(recall(store, query).prompt ?? '', /用户先前定下/);
});

test('给自己做同类菜才带出先前试错与后来的做法', () => {
  const store = new MemoryStore();
  add(store, 1, '我做了份炒面，结果糊了。');
  add(store, 2, '我后来才知道炒面下锅前得先沥水。');
  assert.match(recall(store, '我打算做份炒面，等会儿就下锅。').prompt, /沥水[\s\S]*糊了/);
  assert.doesNotMatch(recall(store, '我想找家店吃份炒面。').prompt ?? '', /用户同类做法/);
});

test('回家顺手取东西的提醒有对应亲友和物品，已经取走就不再提示', () => {
  const store = new MemoryStore();
  add(store, 1, '刚跟我外婆通话，她喊晒好的柿饼给你留着，回来拿，我答应了。');
  add(store, 2, '奶奶说新毛衣给你留着，回来拿。');
  const query = '我妈叫我周末回去一趟，我还在想要不要回。';
  assert.match(recall(store, query).prompt, /柿饼/);
  assert.doesNotMatch(recall(store, query).prompt, /毛衣/);
  add(store, 3, '我已经把柿饼拿回来了。');
  assert.doesNotMatch(recall(store, query).prompt ?? '', /回去时可顺便拿/);
});

test('查公历生日时找到被问的人，而非问话的人', () => {
  const store = new MemoryStore();
  add(store, 1, '莫莫农历二月十五满十二岁。');
  add(store, 2, '小冬农历五月初三满十一岁。');
  const result = recall(store, '小冬问莫莫生日公历是几号，你帮我看下日历。');
  assert.match(result.prompt, /莫莫农历二月十五[\s\S]*对应的日期为\d{4}年/);
  assert.doesNotMatch(result.prompt, /五月初三/);
  assert.deepEqual(result.used.map((event) => event.turn), [1]);
});

test('购置预算先用同一件物品的标价，用户明确报了新价格则保留原话', () => {
  const store = new MemoryStore();
  add(store, 1, '我看中的这个书架标价二百八十元。每月存五十元刚好。');
  add(store, 2, '同店沙发标价一千二百元。');
  assert.match(recall(store, '这个书架标价三百四十元，我得攒几个月？').prompt, /二百八十元/);
  assert.doesNotMatch(recall(store, '这个书架标价三百四十元，我得攒几个月？').prompt, /一千二百元/);
  assert.doesNotMatch(recall(store, '今天确认了，这个书架标价三百四十元，我得攒几个月？').prompt ?? '', /原始标价/);
});

test('同类物品的旧维修可提供花费和耗时，现场故障仍待检查', () => {
  const store = new MemoryStore();
  add(store, 1, '老家那个纱窗卡住了，滑轮坏了。\n我买了一个滑轮，八块钱，换上后半个小时就弄好了。');
  const result = recall(store, '邻居家纱窗也卡住了，叫我去看看。');
  assert.match(result.prompt, /同类物品[\s\S]*现场检查[\s\S]*八块钱[\s\S]*半个小时/);
  assert.deepEqual(result.used.map((event) => event.turn), [1]);
});
