// group-borrow.test.mjs —— 借鉴鱼崽记忆模块后新增的群聊检索能力回归测试
// 覆盖：① 复合/带铺垫的偏好抽取 ② 称呼类归属题 ③ 一问一答配对
//       ④ 数字描述找人 ⑤ 泛问时按信息量挑实质陈述 ⑥ 空检索兜底（不再返回空 prompt）
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStore, KIND, WEIGHT } from './src/store.js';
import { retrieveMemory } from './src/retrieval.js';
import { groupPersonalFact } from './src/group-memory.js';
import { infoDensityOf } from './src/info-density.js';

const store = () => new MemoryStore({ file: null, maxPerChat: Infinity, maxArchivedPerChat: Infinity, dailyQuota: Infinity });
const now = Date.parse('2026-11-01T12:00:00+08:00');
const at = (minutes) => now - 60 * 60 * 1000 + minutes * 60000;
const add = (s, key, text, extra = {}) => s.add(key, {
  at: at(extra.minute ?? 0), kind: KIND.STATEMENT, who: '甲', text, weight: WEIGHT.NORMAL, ...extra,
});
const retrieve = (s, key, query, options = {}) => retrieveMemory(s, key, query, { now, ...options });

test('复合偏好与带铺垫的偏好都能抽出来，且不误伤普通陈述', () => {
  const compound = groupPersonalFact('我吃辣但是不吃香菜。', '小李');
  assert.equal(compound?.kind, 'preference');
  assert.equal(compound?.value, '辣');
  assert.equal(compound?.denied, false);

  const prefaced = groupPersonalFact('说到吃，团建要是去农家乐，我不吃辣', '小李');
  assert.equal(prefaced?.kind, 'preference');
  assert.equal(prefaced?.value, '辣');
  assert.equal(prefaced?.denied, true);

  assert.equal(groupPersonalFact('我吃饭了', '小李'), null);
  assert.equal(groupPersonalFact('我可能不吃辣', '小李'), null);
});

test('群聊问「忌口」时复合偏好两条都在，且健康原因一并带出', () => {
  const s = store();
  const key = 'group:1';
  add(s, key, '说到吃，团建要是去农家乐，我不吃辣', { who: '小李', speakerId: 'u_li', minute: 0 });
  add(s, key, '我也不吃香菜', { who: '小李', speakerId: 'u_li', minute: 1 });
  add(s, key, '我胃不好。', { who: '小李', speakerId: 'u_li', minute: 2 });
  const result = retrieve(s, key, '小李有什么忌口？', { speakerId: 'u_other', mode: 'explicit' });
  assert.match(result.prompt || '', /不吃辣/);
  assert.match(result.prompt || '', /香菜/);
  assert.match(result.prompt || '', /胃不好/);
});

test('「谁说以后叫他星星？」能取到称呼约定的原话', () => {
  const s = store();
  const key = 'group:2';
  add(s, key, '以后叫我Marina就行。', { who: 'Marina', speakerId: 'u_sel', minute: 0 });
  add(s, key, '以后叫我星星就行。', { who: '小杉', speakerId: 'u_star', minute: 1 });
  const result = retrieve(s, key, '谁说以后叫他星星？', { speakerId: 'u_other', mode: 'explicit' });
  assert.match(result.prompt || '', /小杉[^\n]*星星/);
  assert.doesNotMatch(result.prompt || '', /Marina/);
});

test('「周四下午谁和谁过PPT？」把提问句和回答一起交给模型', () => {
  const s = store();
  const key = 'group:3';
  add(s, key, '张姐，我周三汇报的 PPT 您看什么时候方便过一遍', { who: '小周', speakerId: 'u_zhou', kind: KIND.QUESTION, minute: 0 });
  add(s, key, '周四下午吧，我周三请假', { who: '张姐', speakerId: 'u_zhang', minute: 1 });
  const result = retrieve(s, key, '周四下午谁和谁过PPT？', { speakerId: 'u_other', mode: 'explicit' });
  assert.match(result.prompt || '', /小周/);
  assert.match(result.prompt || '', /张姐/);
  assert.match(result.prompt || '', /PPT/i);
});

test('「谁净高162穿靴168？」按数字命中介绍句，答出被介绍的人', () => {
  const s = store();
  const key = 'group:4';
  add(s, key, '净高 162cm，穿厚底靴接近 168cm。', { who: '龙娘', speakerId: 'u_long', minute: 0 });
  add(s, key, '梦的种族是猫娘，家猫系。', { who: '龙娘', speakerId: 'u_long', minute: 1 });
  const result = retrieve(s, key, '谁净高162穿靴168？', { speakerId: 'u_other', mode: 'explicit' });
  assert.match(result.prompt || '', /龙娘[^\n]*162/);
});

test('泛问「堂弟今年什么事」按信息量选到高考，而不是「我在路上」', () => {
  const s = store();
  const key = 'group:5';
  add(s, key, '我今年高考，六月份', { who: '堂弟', speakerId: 'u_tang', minute: 0 });
  add(s, key, '晚点回你', { who: '堂弟', speakerId: 'u_tang', minute: 1 });
  add(s, key, '我在路上', { who: '堂弟', speakerId: 'u_tang', minute: 2 });
  add(s, key, '我刚到家', { who: '堂弟', speakerId: 'u_tang', minute: 3 });
  const result = retrieve(s, key, '堂弟今年什么事？', { speakerId: 'u_other', mode: 'explicit' });
  assert.match(result.prompt || '', /高考/);
  assert.doesNotMatch(result.prompt || '', /晚点回你|我在路上/);
});

test('信息量打分：事件句高于社交辞令，纯语气为 0', () => {
  assert.ok(infoDensityOf('我今年高考，六月份') > infoDensityOf('我在路上'));
  assert.ok(infoDensityOf('我今年高考，六月份') > infoDensityOf('晚点回你'));
  assert.equal(infoDensityOf('哈哈'), 0);
  assert.equal(infoDensityOf('收到'), 0);
});

test('群聊检索不再轻易返回空 prompt：无记录时给「查无记录」提示，问自己保持克制', () => {
  const s = store();
  const key = 'group:6';
  add(s, key, '今天天气不错。', { who: '甲', speakerId: 'u_a', minute: 0 });
  add(s, key, '嗯嗯。', { who: '梦', speakerId: 'u_meng', minute: 1 });
  // 问别人的年龄：没有记录 → 明确提示不知道，避免模型面向空白编造
  const other = retrieve(s, key, '梦的年龄是多少？', { speakerId: 'u_b', mode: 'explicit' });
  assert.match(other.prompt || '', /没有|不知道/);
  // 问自己的资料：保持原有克制（不塞提示文字）
  const own = retrieve(s, key, '我生日是哪一天？', { speakerId: 'u_a', mode: 'explicit' });
  assert.equal(own.prompt, null);
});

test('群聊发言人只给昵称时按昵称反查真实 senderId', () => {
  const s = store();
  const key = 'group:7';
  add(s, key, '我不吃海鲜。', {
    who: 'ᝰMarina※', speakerId: '1000000001', kind: KIND.FACT,
    factId: '1000000001:preference:吃:海鲜', factValue: '不喜欢海鲜', weight: WEIGHT.IMPORTANT, minute: 0,
  });
  const result = retrieve(s, key, '我喜欢吃什么？', { speakerId: 'Marina', mode: 'explicit' });
  assert.match(result.prompt || '', /Marina[^\n]*海鲜/);
});

test('「二姑一开始说的是哪天」沿改口链给出最早值', () => {
  const s = store();
  const key = 'group:8';
  add(s, key, '我的生日是八月初五', {
    who: '二姑', speakerId: 'u_gu', kind: KIND.FACT, factId: 'u_gu:birthday', factValue: '八月初五',
    weight: WEIGHT.IMPORTANT, minute: 0,
  });
  add(s, key, '等等，我记错了，是八月初六', { who: '二姑', speakerId: 'u_gu', minute: 1 });
  const result = retrieve(s, key, '二姑一开始说的是哪天？', { speakerId: 'u_other', mode: 'explicit' });
  assert.match(result.prompt || '', /八月初五/);
});
