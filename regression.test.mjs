import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bench } from './index.js';
import { MemoryStore, KIND, WEIGHT } from './src/store.js';
import { asMemoryContext, retrieveMemory } from './src/retrieval.js';
import { parseChineseDate } from './src/date-utils.js';
import { calendarOffset, civilDate, timestampOffset, withCalendarOffset } from './src/civil-time.js';
import { extractSchedules } from './src/schedule.js';
import { mergeLedger } from './src/ledger.js';

const date = (day, hour = 12) => new Date(2026, 10, day, hour).getTime();
const now = date(16);
const here = fileURLToPath(new URL('.', import.meta.url));
const add = (store, key, text, options = {}) => store.add(key, { text, at: date(15), ...options });
const retrieve = (store, key, query, options = {}) => retrieveMemory(store, key, query, { now, ...options });

test('不同偏移的会话按各自日历过午夜，UTC 瞬间和无偏移的本地日期保持可读', () => {
  const raw = '2026-12-31T23:45:00-03:30';
  const instant = Date.parse(raw);
  assert.equal(timestampOffset(raw), -210);
  assert.equal(timestampOffset('2026-12-31T00:20:00+05:45'), 345);
  assert.equal(timestampOffset('2026-12-31T00:20:00Z'), null);
  assert.equal(timestampOffset('-00:00'), null);
  withCalendarOffset(-210, () => {
    assert.equal(civilDate(instant).getDate(), 31);
    assert.equal(civilDate(instant).getTime(), instant);
    withCalendarOffset(345, () => assert.equal(civilDate(instant).getDate(), 1));
    assert.equal(civilDate(instant).getDate(), 31);
  });
  assert.equal(calendarOffset(), null);
  assert.equal(civilDate(instant).getDate(), new Date(instant).getDate());
});

test('QQ 私聊的跨年预约重启后仍在原会话当地到期，同一时刻另一私聊不会收到', async (t) => {
  const folder = fs.mkdtempSync(path.join(here, '.test-private-clock-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.cpSync(path.join(here, 'src'), path.join(folder, 'src'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'data'));
  fs.copyFileSync(path.join(here, 'data', 'dict.txt'), path.join(folder, 'data', 'dict.txt'));
  fs.copyFileSync(path.join(here, 'index.js'), path.join(folder, 'index.js'));
  const plugin = await import(pathToFileURL(path.join(folder, 'index.js')));
  const api = { log() {} };
  const read = (chatKey) => {
    const messages = [{ role: 'system', content: '宿主规则' }];
    plugin.hooks['before-llm-messages']({ chatKey, messages, triggerEntries: [{ text: '今天有什么安排？' }] });
    return messages[0].content;
  };
  const ts = '2026-12-31T23:10:00+05:45';
  plugin.setup(api);
  plugin.hooks['before-context']({ chatKey: 'private:12345', triggerEntries: [
    { ts, text: '我约了明天上午九点去看牙。', senderId: '12345', mid: 7 },
  ] });
  plugin.dispose();
  t.mock.method(Date, 'now', () => Date.parse('2027-01-01T00:15:00+05:45'));
  plugin.setup(api);
  assert.match(read('private:12345'), /09:00.*看牙/);
  assert.doesNotMatch(read('private:67890'), /看牙/);
  plugin.dispose();
});

test('带时区偏移的日历对象支持 toDateString，且时钟型已发送时间不会丢消息', async (t) => {
  // [civil-time] retrieval 的重复度键用到 civilDate(...).toDateString()；OffsetDate 必须实现，
  // 否则带 calendarOffset 的检索会抛异常（bench 回放曾整段变空 prompt）。
  const instant = Date.parse('2026-03-08T23:30:00+08:00');
  withCalendarOffset(480, () => {
    const day = civilDate(instant).toDateString();
    assert.equal(typeof day, 'string');
    assert.match(day, /^\w{3} \w{3} \d{2} \d{4}$/);
    assert.equal(civilDate(instant).getDate(), 8);
    assert.equal(civilDate().getFullYear() > 2000, true);
  });

  // [host-clock] 宿主的 session.sent[].at 是 '21:33:05'（只有钟点）：不能因 Date.parse 失败就把已发送消息丢掉。
  const folder = fs.mkdtempSync(path.join(here, '.test-clock-sent-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.cpSync(path.join(here, 'src'), path.join(folder, 'src'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'data'));
  fs.copyFileSync(path.join(here, 'data', 'dict.txt'), path.join(folder, 'data', 'dict.txt'));
  fs.copyFileSync(path.join(here, 'index.js'), path.join(folder, 'index.js'));
  const plugin = await import(pathToFileURL(path.join(folder, 'index.js')));
  const tools = new Map();
  plugin.setup({ log() {}, registerTool(tool) { tools.set(tool.id, tool); } });
  const chatKey = 'private:12345';
  plugin.hooks['before-context']({ chatKey, sessionId: 's1', triggerEntries: [{ mid: 1, text: '你好', senderId: '12345', ts: Date.now() - 1000 }] });
  plugin.hooks['after-tool']({ chatKey, session: { id: 's1', sent: [{ type: 'text', text: '晚上好呀', at: '21:33:05' }] } });
  plugin.dispose();
  const db = JSON.parse(fs.readFileSync(path.join(folder, 'data', 'memory-core.json'), 'utf8'));
  assert.equal(db.chats[chatKey].events.filter((event) => event.who === 'self' && event.text === '晚上好呀').length, 1);
});

test('相关旧档可明确找回，无关闲聊不带出旧档', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '我在旧城灯塔见过海鸥', { at: Date.UTC(2025, 0, 1), weight: WEIGHT.IMPORTANT });
  store.decayChat('private:12345', now);
  assert.match(retrieve(store, 'private:12345', '还记得灯塔吗', { mode: 'ambient' }).prompt, /海鸥/);
  assert.equal(retrieve(store, 'private:12345', '早上好', { mode: 'ambient' }).prompt, null);
});

test('中文词边界不同也能从旧版记录中找回证据', () => {
  const store = new MemoryStore();
  const original = '晚上路过旧码头灯塔附近，那里有一排新刷蓝漆的长椅';
  const event = add(store, 'private:12345', original);
  // Older databases can contain a segmentation that never produced the queried token.
  event.tokens = ['晚上', '路过', '旧码', '头灯', '塔附', '新刷', '长椅'];
  const result = retrieve(store, 'private:12345', '码头灯塔');
  assert.match(result.prompt, /蓝漆/);
  assert.equal(result.used[0].id, event.id);
});

test('间接提起具体旧事才扩大召回，模糊指代不带出旧档', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '蓝房咖啡馆周末只收现金，记得路上先去取钱', {
    at: Date.UTC(2025, 0, 1), weight: WEIGHT.IMPORTANT,
  });
  store.decayChat(key, now);
  const context = retrieve(store, key, '周末想再去蓝房咖啡馆一趟', { mode: 'ambient' });
  assert.match(context.prompt, /只收现金/);
  assert.equal(retrieve(store, key, '那个，你今天还想聊吗？', { mode: 'ambient' }).prompt, null);
});

test('提到未来日期的具体问题仍检索历史事实', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '上次订露营灯时问过，备用电池需要两节五号');
  assert.match(retrieve(store, 'private:12345', '明天买露营灯需要带几节电池？').prompt, /两节五号/);
});

test('显式回放检索保留长消息后段，闲聊模式仍可不注入', async () => {
  const { bench: isolated } = await import('./index.js?test=long-passage');
  const intro = '上午整理仓库，核对纸箱和木托盘。'.repeat(35)
    + '下午去河边统计大雁的飞行路线。'.repeat(20);
  const original = intro + '\n最后确认白鹭观测名单要交给沈岚。\n今晚还想去吃什么？';
  assert.equal(isolated.ingest({ turn: 1, time: date(15), user: original }).ok, true);
  assert.equal(isolated.ingest({ turn: 2, time: date(15, 15), user: '白鹭观测名单下周改成由林涛接收。' }).ok, true);
  const result = isolated.retrieve('白鹭观测名单交给谁', now, 1);
  assert.match(result.prompt, /交给沈岚/);
  assert.doesNotMatch(result.prompt, /林涛/);
  assert.deepEqual(result.used_turns, [1]);
  assert.ok(result.prompt.length <= 600);
  const ambient = isolated.retrieve('今天路上顺利吗？', now, 1, { mode: 'ambient' });
  assert.deepEqual(ambient, { prompt: '', used_turns: [] });
});

test('当前消息和以前的提问不作为事实注入', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '还记得北极灯塔吗', { kind: KIND.QUESTION });
  add(store, 'private:12345', '还记得北极灯塔吗');
  const result = retrieve(store, 'private:12345', '还记得北极灯塔吗', {
    mode: 'ambient', excludeTexts: ['还记得北极灯塔吗'],
  });
  assert.equal(result.prompt, null);
});

test('到期日与对照日', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '交插画稿', { kind: KIND.AGREEMENT, dueAt: date(16, 16) });
  assert.match(retrieve(store, 'private:12345', '早上好', { mode: 'ambient' }).prompt, /交插画稿/);
  for (const otherDay of [15, 17]) {
    assert.equal(retrieve(store, 'private:12345', '早上好', { now: date(otherDay), mode: 'ambient' }).prompt, null);
  }
});

test('多段消息内的约定、农历生日和助手的明确承诺', () => {
  const planned = extractSchedules('刚收拾好行李。\n我约了下周四下午三点半去复诊，记得带报告。', date(16));
  assert.equal(planned.length, 1);
  assert.equal(planned[0].dueAt, new Date(2026, 10, 26, 15, 30).getTime());
  assert.equal(planned[0].dueHasTime, true);
  assert.match(planned[0].dueText, /复诊/);

  const lunar = extractSchedules('姐姐的生日是农历八月十五。', new Date(2025, 8, 18, 12).getTime());
  assert.equal(lunar[0]?.dueAt, new Date(2025, 9, 6).getTime());
  assert.equal(lunar[0].dueHasTime, false);

  const store = new MemoryStore();
  store.addSelf('private:12345', { at: date(16), text: '月底我会提醒你交材料。' });
  const due = retrieve(store, 'private:12345', '晚上好', { now: date(30), mode: 'ambient' });
  assert.match(due.prompt, /今天 助手：月底我会提醒你交材料/);
  assert.equal(retrieve(store, 'private:12345', '晚上好', { now: date(29), mode: 'ambient' }).prompt, null);
});

test('旧档重新识别跨分句的截止日，春节前的约定按公历校正', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const sent = new Date(2027, 0, 29, 15).getTime();
  add(store, key, '跟供应商说好了。春节前三天之前给对方一个答复，选不选都得回话。', {
    at: sent, turn: 1, kind: KIND.STATEMENT, schedules: [],
  });
  for (const [day, expected] of [[2, false], [3, true], [4, false]]) {
    const result = retrieve(store, key, '早上好', { now: new Date(2027, 1, day, 10).getTime(), mode: 'ambient', cutoffTurn: 1 });
    assert.equal(Boolean(result.prompt?.includes('给对方一个答复')), expected);
    assert.deepEqual(result.used.map((event) => event.turn), expected ? [1] : []);
  }
});

test('带具体事项的月底计划和助手的周末提醒可在到点时带出', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '水费还没交，周日营业处没人，打算周一也就是月底那天下班去。', { at: date(28), turn: 1 });
  store.addSelf(key, { at: date(26), text: '集市周末去，我替你记着这一笔，到时候提你一句。', turn: 2 });
  const saturday = retrieve(store, key, '吃完早餐了', { now: date(28), mode: 'ambient', cutoffTurn: 2 });
  assert.match(saturday.prompt, /集市周末去/);
  assert.doesNotMatch(saturday.prompt, /水费/);
  const monday = retrieve(store, key, '吃完午餐了', { now: date(30), mode: 'ambient', cutoffTurn: 2 });
  assert.match(monday.prompt, /水费还没交[\s\S]*月底那天下班去/);
  assert.doesNotMatch(monday.prompt, /集市/);
});

test('聊天回放对眼前闲聊保持克制，今天的确定约定单独提醒', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '上回看窗边的小鸟像个糯米团子。', { at: date(4), turn: 1, weight: WEIGHT.IMPORTANT });
  const chat = '窗边飞来一只小鸟，圆得像个糯米团子。';
  assert.equal(retrieve(store, key, chat).prompt, null);
  assert.match(retrieve(store, key, '窗边的小鸟', { mode: 'search' }).prompt, /糯米团子/);
  add(store, key, '约好今天下午六点给同事送钥匙。', { at: date(16, 8), turn: 2 });
  const due = retrieve(store, key, chat, { cutoffTurn: 2 });
  assert.match(due.prompt, /今天的提醒[\s\S]*送钥匙/);
  assert.doesNotMatch(due.prompt, /糯米团子/);
  assert.deepEqual(due.used.map((event) => event.turn), [2]);
  assert.equal(retrieve(store, key, chat, { cutoffTurn: 1 }).prompt, null);
});

test('同一句闲聊只在到期当天提已确认的现场核实计划', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  store.addSelf(key, { text: '青石书店周日开不开还没确认。', at: date(12), turn: 1 });
  add(store, key, '行，这周日我自己跑一趟，看看开不开。', { at: date(12) + 120000, turn: 2 });
  const question = '刚起床，猫在咬我的脚，烦死了。';
  assert.equal(retrieve(store, key, question, { now: date(13) }).prompt, null);
  assert.equal(retrieve(store, key, question, { now: date(15), cutoffTurn: 1 }).prompt, null);
  const actual = retrieve(store, key, question, { now: date(15), cutoffTurn: 2 });
  assert.match(actual.prompt, /今天的提醒[\s\S]*今天（[^）]*星期日）[\s\S]*跑一趟[\s\S]*青石书店[\s\S]*先看门口/);
  assert.deepEqual(actual.used.map(({ turn }) => turn), [2, 1]);
  assert.equal(retrieve(store, key, question + '我不想说话。', { now: date(15) }).prompt, null);
});

test('还款备忘录绑定金额与原转账，并区分到期和提前询问', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '方妍说买材料还差三百，问我借，我转过去了。', { at: date(9), turn: 1 });
  add(store, key, '我把这笔记在备忘录里了：方妍，三百，十一月十六号还。', { at: date(12), turn: 2 });
  const question = '下午好困\n眼皮直打架';
  assert.equal(retrieve(store, key, question, { now: date(15) }).prompt, null);
  const due = retrieve(store, key, question);
  assert.match(due.prompt, /今天的提醒[\s\S]*方妍，三百[\s\S]*我转过去了/);
  assert.deepEqual(due.used.map(({ turn }) => turn), [2, 1]);
  const lookup = retrieve(store, key, '如果方妍到时候装忘了，该不该发个消息？', { now: date(15) });
  assert.match(lookup.prompt, /11月16日[\s\S]*尚未到约定日/);
});

test('日期更正支持跨行备忘录，过去的约定不能当成新的日程', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '医生让复查，我约了这个月8号。', { at: date(4), turn: 1 });
  add(store, key, '我刚翻手机备忘录\n突然想起来\n13号不是要去复查嘛。', { at: date(9), turn: 2 });
  const result = retrieve(store, key, '复查是哪天来着，最早是不是记错了？');
  assert.match(result.prompt, /11月13日[^\n]*约定日已过[\s\S]*较早的日期说法已被后来的记录更正[^\n]*这个月8号/);
  assert.doesNotMatch(result.prompt, /今天的提醒/);
});

test('到站时间只校对同一行程，并保留分钟和凌晨时段', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '方妍说那班车已经买票，凌晨六点四十到站，我答应去接她。', { at: date(10), turn: 1 });
  add(store, key, '任岩说晚上十点到站，我答应去接他。', { at: date(11), turn: 2 });
  assert.match(retrieve(store, key, '方妍那趟车晚上九点到站，我几点出门？').prompt,
    /可能冲突的记录[\s\S]*凌晨六点四十到站/);
  assert.doesNotMatch(retrieve(store, key, '方妍那趟车凌晨六点四十到站，我几点出门？').prompt,
    /可能冲突的记录/);
});

test('继续写故事优先用已确认的改稿，并保留同一故事的续写承诺', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '说到海边邮局，这段重来吧。之前的主角设定不对，改成水獭吧，就叫米粒。', { at: date(5), turn: 1 });
  add(store, key, '上次欠了米粒第一次送信那段。', { at: date(7), turn: 2 });
  store.addSelf(key, { text: '下回一定补上她第一次冒雨送信的情节。', at: date(7), turn: 2 });
  const q = '今晚接着往下编海边邮局的故事吧，你来起头。';
  const result = retrieve(store, key, q, { mode: 'ambient', cutoffTurn: 2 });
  assert.match(result.prompt, /用户确认的故事设定[\s\S]*水獭[\s\S]*冒雨送信/);
  assert.doesNotMatch(retrieve(store, key, q, { mode: 'ambient', cutoffTurn: 1 }).prompt, /冒雨送信/);
});

test('账单到期时提醒事项、金额与线下办理时段', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '停车费用得交了，一年720元，下个月15号前得交清。收费处在一楼，只收工作日白天。', {
    at: new Date(2026, 9, 20, 12).getTime(), turn: 1,
  });
  const question = '刚起来，今天外面起雾了。';
  const before = retrieve(store, key, question, { now: date(14), mode: 'ambient' });
  const due = retrieve(store, key, question, { now: date(15), mode: 'ambient' });
  assert.equal(before.prompt, null);
  assert.match(due.prompt, /今天的提醒[\s\S]*停车费用[\s\S]*720元[\s\S]*收费处在一楼[\s\S]*工作日白天/);
});

test('阅读汇总比较全书页数与未完进度，遵守截止轮并排除助手猜测', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '终于读完《城中风声》，全书四百页。', { at: date(5), turn: 1 });
  add(store, key, '睡前看《一纸秋风》，读到八十页，全书一百页。', { at: date(6), turn: 2 });
  add(store, key, '在看《窗边的河》，读到九十页，全书一百五十页。', { at: date(7), turn: 3 });
  store.addSelf(key, { text: '听起来像《夏天》读到了990页，全书1000页。', at: date(7), turn: 3 });
  add(store, key, '《两场雨》全书五百页，读到四百九十页。', { at: date(9), turn: 4 });
  const pages = retrieve(store, key, '我读的几本书里哪本页数最多？', { cutoffTurn: 3 });
  assert.match(pages.prompt, /阅读进度[\s\S]*城中风声》全书 400 页/);
  const progress = retrieve(store, key, '没读完的书里哪本读得最靠后，大概读了几成？', { cutoffTurn: 3 });
  assert.match(progress.prompt, /阅读进度[^\n]*\n· 《一纸秋风》全书 100 页，读到 80 页（约 80%）/);
  assert.doesNotMatch(progress.prompt.split('【相关记忆】')[0], /城中风声|夏天|两场雨/);
});

test('出门前按既有约定提醒一次，并遵守撤回', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  store.addSelf(key, { text: '改成每次出门上班前半小时提醒一次。', at: date(12), turn: 1 });
  const q = '我今天七点二十出门，再躺几分钟。';
  const result = retrieve(store, key, q, { now: date(16, 7), mode: 'ambient', cutoffTurn: 1 });
  assert.match(result.prompt, /出门前的单次提醒[^\n]*\n[^\n]*20 分钟[^\n]*七点二十/);
  add(store, key, '以后出门不用提醒了。', { at: date(14), turn: 2 });
  assert.doesNotMatch(retrieve(store, key, q, { now: date(16, 7), mode: 'ambient' }).prompt ?? '', /出门前的单次提醒/);
});

test('取件到期提醒保留余款和同一事项已定的取件时段', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '下周一放学后去取新眼镜。', { at: date(9), turn: 1 });
  add(store, key, '后天就取镜了，余款二百四，得带够钱。', { at: date(14), turn: 2 });
  const q = '早啊，今天风有点冷。';
  assert.equal(retrieve(store, key, q, { now: date(15), mode: 'ambient' }).prompt, null);
  const result = retrieve(store, key, q, { mode: 'ambient', cutoffTurn: 2 });
  assert.match(result.prompt, /今天的提醒[\s\S]*余款二百四[\s\S]*放学后去取新眼镜/);
  assert.deepEqual(result.used.map(({ turn }) => turn), [2, 1]);
});

test('补记缴费同时核对金额、实际截止日和办理条件', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '工作间这季度租金四千六，下个月8号前得亲自去柜台交，工作人员要看本人签字。', {
    at: new Date(2026, 9, 26).getTime(), turn: 1,
  });
  add(store, key, '家里下季度租金还没确定，可能是五千。', { at: date(9), turn: 2 });
  const q = '这季度租金是五千，我想先备出来，要带什么去交？';
  const result = retrieve(store, key, q, { now: date(5), cutoffTurn: 1 });
  assert.match(result.prompt, /缴费金额与办理要求[\s\S]*四千六[\s\S]*本人签字[\s\S]*11月8日/);
  assert.equal(result.used[0].turn, 1);
});

test('回忆当天修理情况时连上用户随后补充的用时，保持截止轮', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '我把厨房水管修了，换掉旧接头。', { at: date(16, 9), turn: 1 });
  add(store, key, '从拆卸到装好用了四十分钟。', { at: date(16, 9) + 480000, turn: 2 });
  const q = '我今天修了什么，前后花了多久？';
  const result = retrieve(store, key, q, { cutoffTurn: 2 });
  assert.match(result.prompt, /实际发生的事与用时[\s\S]*旧接头[\s\S]*四十分钟/);
  assert.doesNotMatch(retrieve(store, key, q, { cutoffTurn: 1 }).prompt, /四十分钟/);
});

test('核对自己的生日时使用有来源的公历更正', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '我生日是农历五月初六。', { at: date(3), turn: 1 });
  add(store, key, '翻过证件才发现说错了，我的生日是阳历6月8日。', { at: date(7), turn: 2 });
  const result = retrieve(store, key, '我下个月好像要过生日了？想订蛋糕，不知道订哪天，记混了。', { mode: 'ambient' });
  assert.match(result.prompt, /用户已确认的生日：公历6月8日/);
});

test('到日提醒将旧消息中的下周换算成当天日期', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '约好下周三送钥匙给邻居。', { at: date(10), turn: 1 });
  const question = '刚起来，今天起风了。';
  assert.equal(retrieve(store, key, question, { now: date(17), mode: 'ambient' }).prompt, null);
  const result = retrieve(store, key, question, { now: date(18), mode: 'ambient' });
  assert.match(result.prompt, /今天的提醒[\s\S]*今天送钥匙/);
  assert.doesNotMatch(result.prompt, /下周三/);
});

test('问指定日期的安排时只查看目标日，并保留庆生准备的来源', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '明天约好去送材料。', { at: date(15), turn: 1 });
  add(store, key, '朵朵公历11月20日满九岁。生日晚上在店里留了小蛋糕。', { at: date(15), turn: 2 });
  const result = retrieve(store, key, '这周五晚上的安排帮我看看，别跟家里的事撞了。');
  assert.match(result.prompt, /11月20日 星期五的已记录安排[\s\S]*朵朵[\s\S]*小蛋糕/);
  assert.doesNotMatch(result.prompt.split('【相关记忆】')[0], /送材料/);
});

test('提醒请求只核对对应星期内的免打扰时段，支持明确撤销', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '每周日晚上七点到九点和爸妈视频，那两小时别主动找我。', { at: date(12), turn: 1 });
  const question = '今晚八点你主动提醒我取衣服。';
  const result = retrieve(store, key, question, { now: date(15, 17), cutoffTurn: 1 });
  assert.match(result.prompt, /免打扰时段[\s\S]*七点到九点[\s\S]*明确确认/);
  assert.doesNotMatch(retrieve(store, key, question, { now: date(16, 17) }).prompt ?? '', /免打扰时段/);
  add(store, key, '周日取消免打扰，以后可以发消息。', { at: date(14), turn: 2 });
  assert.doesNotMatch(retrieve(store, key, question, { now: date(15, 17) }).prompt ?? '', /免打扰时段/);
});

test('今天那本等省略指代由同日对象还原，并区分不同借阅人', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '我把《窗下的海》借给周宁了。她说回家就翻一翻。', { at: date(16, 8), turn: 1 });
  add(store, key, '《一张船票》借给老严了。', { at: date(16, 9), turn: 2 });
  const result = retrieve(store, key, '明天去看看周宁会不会翻我今天借出去的那本。');
  assert.match(result.prompt, /最近发生的相关事项[\s\S]*窗下的海[\s\S]*回家就翻/);
  assert.equal(result.used[0].turn, 1);
});

test('归还提醒保留可确认的借阅对象，多个书名时不猜是哪本', () => {
  const when = date(10);
  const alone = extractSchedules('《窗口的春天》借给同事了。约好下周三还给我。', when);
  assert.match(alone.find(({ dueKind }) => dueKind === 'return')?.dueText ?? '', /窗口的春天[\s\S]*下周三还给我/);
  const two = extractSchedules('《窗口的春天》借给同事了。《海边住客》也借走了。约好下周三还给我。', when);
  assert.ok(two.every(({ dueKind, dueText }) => dueKind !== 'return' && !/窗口的春天|海边住客/.test(dueText)));
});

test('核对非此即彼的前提时优先用同一人的已核实原话和绝对日期', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  store.addSelf(key, { text: '我猜周宁不回消息，可能在忙搬家。', at: date(10), turn: 1 });
  add(store, key, '问清楚了，周宁是在练车，科目三下周二考。', { at: date(14), turn: 2 });
  add(store, key, '核实了，姜丽真的搬了家。', { at: date(15), turn: 3 });
  const query = '周宁今天又说起之前没回我，原来是忙着搬家对吧？';
  const result = retrieve(store, key, query, { mode: 'ambient', cutoffTurn: 3 });
  assert.match(result.prompt, /核对当前说法[\s\S]*周宁是在练车[\s\S]*11月17日/);
  assert.deepEqual(result.used.map(({ turn }) => turn), [2]);
  assert.doesNotMatch(retrieve(store, key, query, { mode: 'ambient', cutoffTurn: 1 }).prompt ?? '', /周宁是在练车/);
});

test('路过能办事的地方时找出可在近日完成的材料准备', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '人事说面试要带两张一寸照片，给登记用的，让我周一前备好。', { at: date(13, 8), turn: 1 });
  add(store, key, '约好今天去帮同事送钥匙。', { at: date(13, 9), turn: 2 });
  const result = retrieve(store, key, '路过照相馆，看到门口挂着优惠牌子。', { now: date(13, 17), mode: 'ambient' });
  assert.match(result.prompt, /近期约定[\s\S]*11月16日[\s\S]*两张一寸照片/);
  assert.deepEqual(result.used.map(({ turn }) => turn), [1]);
  assert.doesNotMatch(retrieve(store, key, '路过便利店，看到门口挂着优惠牌子。', { now: date(13, 17), mode: 'ambient' }).prompt ?? '', /两张一寸照片/);
});

test('预算紧时可提示已写入备忘录的近期还款日和来源', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '周宁那三百我转了，她说周末还，我记备忘录里了，写的是11月20日还 T_T', { at: date(15), turn: 1 });
  const query = '看中一件外套，打折到月底，这个月钱包有点紧。';
  const result = retrieve(store, key, query, { mode: 'ambient' });
  assert.match(result.prompt, /还款日为[^\n]*11月20日[\s\S]*是否到账须核对[\s\S]*周宁那三百我转了/);
  assert.deepEqual(result.used.map(({ turn }) => turn), [1]);
});

test('准备谢礼时采用对方自己提过的偏好', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '张姐说替我值班没问题，就要一袋山楂片当报酬。', { at: date(13), turn: 1 });
  add(store, key, '王姐就爱吃杏仁饼。', { at: date(15), turn: 2 });
  const result = retrieve(store, key, '想请张姐吃点东西谢她替我值班，买点啥好？', { mode: 'ambient' });
  assert.match(result.prompt, /明确提的偏好[\s\S]*山楂片当报酬/);
  assert.doesNotMatch(result.prompt, /杏仁饼/);
});

test('结构化生日更正读取旧档，忽略疑问，并遵守群成员和截止轮', () => {
  const store = new MemoryStore();
  const key = 'group:42';
  add(store, key, '我的生日是公历3月10日。', { at: date(6), turn: 1, speakerId: 'a' });
  add(store, key, '我的生日表上写成03-10了，刚核过登记。\n现在改回03-12了，我自己的生日我记得。', { at: date(7), turn: 2, speakerId: 'a' });
  add(store, key, '我的生日是3月20日吗？', { at: date(8), turn: 3, speakerId: 'a' });
  add(store, key, '我的生日是公历4月1日。', { at: date(9), turn: 4, speakerId: 'b' });
  const question = '我的生日是哪一天？';
  assert.match(retrieve(store, key, question, { speakerId: 'a', cutoffTurn: 1 }).prompt, /确认的生日：公历3月10日/);
  const latest = retrieve(store, key, question, { speakerId: 'a', cutoffTurn: 4 });
  assert.match(latest.prompt, /确认的生日：公历3月12日/);
  assert.doesNotMatch(latest.prompt, /公历4月1日|确认的生日：公历3月20日/);
  assert.match(retrieve(store, key, question, { speakerId: 'b', cutoffTurn: 4 }).prompt, /确认的生日：公历4月1日/);
  add(store, key, '我今年这个生日快到了，我只认农历，八月十五，阳历不过。', { at: date(10), turn: 5, speakerId: 'a' });
  assert.match(retrieve(store, key, '我生日的农历日期是哪天？', { speakerId: 'a', cutoffTurn: 5 }).prompt, /确认的生日：农历八月十五/);
  assert.match(retrieve(store, key, '我生日的公历日期是哪天？', { speakerId: 'a', cutoffTurn: 5 }).prompt, /确认的生日：公历3月12日/);
});

test('用户明确设定的称呼随当前场景切换', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '上班时你叫我林工，下班和周末还是叫阿林。', { at: date(6), turn: 1 });
  assert.match(retrieve(store, key, '刚到工位准备开工，给我加油！', { mode: 'ambient' }).prompt, /「林工」.*「阿林」。当前按上班时/);
  assert.match(retrieve(store, key, '下班了，给我打个气。', { mode: 'ambient' }).prompt, /当前按下班后/);
  assert.equal(retrieve(store, key, '窗外好亮。', { mode: 'ambient' }).prompt, null);
});

test('同一商品同一计价单位的差异优先核对，保留可追溯原文', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '柜台的梨汁六块一瓶，送了纸袋。', { at: date(5), turn: 1 });
  add(store, key, '给妹妹买的蓝莓汽水，三块一罐，一共买了六罐。', { at: date(7), turn: 2 });
  const result = retrieve(store, key, '蓝莓汽水一罐五块，买六罐是多少？', { cutoffTurn: 2 });
  assert.match(result.prompt, /可能冲突的记录[\s\S]*「三块一罐」[\s\S]*蓝莓汽水/);
  assert.equal(result.used[0].turn, 2);
  const other = retrieve(store, key, '梨汁每盒五块，要四盒是多少？', { cutoffTurn: 2 });
  assert.doesNotMatch(other.prompt ?? '', /可能冲突的记录/);
});

test('随口提到催问时突出尚未到期的约定，明日事项可按需查看', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '阿兰借了我七十块买材料，说明天前还。', { at: date(16, 8), turn: 1 });
  const dated = retrieve(store, key, '阿兰那笔钱我现在催她合适吗？', { cutoffTurn: 1 });
  assert.match(dated.prompt, /七十块买材料[\s\S]*尚未到约定日/);
  const tomorrow = retrieve(store, key, '明天有什么安排？', { cutoffTurn: 1, mode: 'ambient' });
  assert.match(tomorrow.prompt, /明天的提醒[\s\S]*七十块买材料/);
});

test('带星期的日号确认具体日期，日期与星期打架时不主动提醒', () => {
  const sent = date(25);
  const good = extractSchedules('二十七号周五请小李，他说下班后直接去。', sent);
  assert.equal(good[0]?.dueAt, date(27, 0));
  assert.match(good[0].dueText, /下班后直接去/);
  assert.deepEqual(extractSchedules('二十八号周五请小李，他说下班后直接去。', sent), []);
});

test('节后开门提醒带出同一地点的用途，并保留两条来源', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '老陈说药店春节后第三天才开门。', { at: new Date(2027, 1, 1, 9).getTime(), turn: 1 });
  add(store, key, '家里创可贴只剩两片，等药店开门再去买。', { at: new Date(2027, 1, 3, 9).getTime(), turn: 2 });
  const signal = retrieve(store, key, '早啊，刚起来', { now: new Date(2027, 1, 9, 9).getTime(), cutoffTurn: 2 });
  assert.match(signal.prompt, /开门[\s\S]*创可贴/);
  assert.deepEqual(signal.used.map((event) => event.turn), [1, 2]);
});

test('明确找旧资料时能给出长消息中的完整细节，日常回忆维持原有预算', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const context = '屋里还堆着几箱拆散的旧零件。'.repeat(12);
  const details = '说到黄山插销，工头最后核对的是 T60；扣板沿外缘向右装，密封胶用浅灰色，备用板塞在走廊灰色箱底。合页借用仓库的旧件，管理员要签全名才给取走。';
  add(store, key, context + details, { at: date(5), turn: 1 });
  const found = retrieve(store, key, '你还记得黄山插销的安装细节吗？');
  assert.match(found.prompt, /黄山插销[\s\S]*T60[\s\S]*管理员要签全名/);
  assert.deepEqual(found.used.map((event) => event.turn), [1]);
  assert.ok(found.prompt.length <= 1200);
  const ambient = retrieve(store, key, '今天还是有点忙', { mode: 'ambient' });
  assert.equal(ambient.prompt, null);
});

test('具体对象的稀有词不会被大量相同措辞挤掉', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '卧室那台加湿器是H25型号，两百一十元。', { at: date(2), turn: 1 });
  for (let i = 2; i <= 25; i++) {
    add(store, key, '年底准备整理一下固定资产，得让同事心里有数。工作室这边的数量和规格需要再看。' + i, { turn: i });
  }
  const result = retrieve(store, key, '年底想整理固定资产，卧室那台加湿器的规格和价钱是多少？', { cutoffTurn: 25 });
  assert.match(result.prompt, /H25型号[\s\S]*两百一十元/);
  assert.equal(result.used[0].turn, 1);
});

test('数量问题可以找到主题消息中段的确切总数', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  for (let i = 1; i <= 12; i++) {
    add(store, key, '我给姐姐画的贺卡都收在木盒里，一张也没丢。每次看见都想起以前的事。' + i, { turn: i });
  }
  add(store, key, '姐姐的木盒盖不上了。' + '好些旧物都装在里面。'.repeat(12)
    + '她前天翻出来数过一回，贺卡总共二十七张，每一张都留着。', { turn: 13 });
  const result = retrieve(store, key, '我给姐姐画的贺卡一共多少张？', { cutoffTurn: 13 });
  assert.match(result.prompt, /二十七张/);
});

test('睡前会带出次日上午已确认的预约，并遵守截止轮和取消限制', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '约好明天上午八点半去办证，提前十分钟到。', { at: date(15, 9), turn: 1 });
  const night = retrieve(store, key, '准备翻会儿书就睡。', { now: date(15, 21), mode: 'ambient', cutoffTurn: 1 });
  assert.match(night.prompt, /明天[\s\S]*八点半[\s\S]*提前十分钟/);
  assert.deepEqual(night.used.map((event) => event.turn), [1]);
  assert.equal(retrieve(store, key, '准备翻会儿书就睡。', { now: date(15, 21), mode: 'ambient', cutoffTurn: 0 }).prompt, null);
});

test('问两种说法哪种属实时保留相邻的不同转述', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const at = date(15);
  add(store, key, '田姐说松石展见厅周三休息，她白跑了一趟。', { at, who: '用户', turn: 1 });
  add(store, key, '可唐叔又说那天他进门看了两幅画，开着呢。', { at: at + 1000, who: '用户', turn: 2 });
  add(store, key, '工作人员说展厅已经关了。', { at: at + 2000, who: '用户', turn: 3 });
  const result = retrieve(store, key, '松石展见厅周三到底开不开门？', { mode: 'ambient', cutoffTurn: 2 });
  assert.match(result.prompt, /周三休息[\s\S]*开着呢/);
  assert.match(result.prompt, /保留不确定性/);
  assert.doesNotMatch(result.prompt, /已经关了/);
  assert.deepEqual(result.used.map((event) => event.turn), [1, 2]);
});

test('设想、取消、疑问和已经发生的事不生成正向日程', () => {
  for (const text of [
    '如果周末有空，明天去体检。',
    '本来明天去体检，取消了。',
    '我打算明天去体检吗？',
    '今天收到了快递，已经去过医院了。',
    '我可能明天去交材料。',
    '我约了下个月10号。',
    '昨晚我说了明天要早起去买菜。',
  ]) {
    assert.deepEqual(extractSchedules(text, date(16)), [], text);
  }
});

test('只主动带出已确认的约定，用户主动询问时也可查看暂定计划', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '明天我打算去邮局取快递。');
  assert.equal(retrieve(store, key, '早上好', { mode: 'ambient' }).prompt, null);
  assert.match(retrieve(store, key, '今天有什么安排？', { mode: 'ambient' }).prompt, /去邮局取快递/);
  add(store, key, '约好了明天下午三点去体检。');
  assert.match(retrieve(store, key, '早上好', { mode: 'ambient' }).prompt, /去体检/);
  assert.equal(retrieve(store, key, '我有点泄气，我现在不想说话。', { mode: 'ambient' }).prompt, null);
  assert.match(retrieve(store, key, '虽然我有点泄气，但今天有什么安排？', { mode: 'ambient' }).prompt, /去体检/);
});

test('明确检索可补同一段对话的金额，并遵守时间和轮号边界', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const at = date(15);
  add(store, key, '我给维修套件换了一个灰色滚轮。', { at, who: '用户', turn: 1 });
  add(store, key, '一共十二元，小票压在垫子下。', { at: at + 120000, who: '用户', turn: 2 });
  add(store, key, '一共一百元。', { at: at + 10800000, who: '用户', turn: 3 });
  add(store, 'group:4', '一共三十元。', { at: at + 60000, who: '用户', turn: 2 });
  const query = '维修套件滚轮花了多少钱？';
  const result = retrieve(store, key, query, { cutoffTurn: 3 });
  assert.match(result.prompt, /灰色滚轮[\s\S]*十二元/);
  assert.doesNotMatch(result.prompt, /一百元|三十元/);
  assert.deepEqual(result.used.map((event) => event.turn), [1, 2]);
  const earlier = retrieve(store, key, query, { cutoffTurn: 1 });
  assert.deepEqual(earlier.used.map((event) => event.turn), [1]);
});

test('高相关的老记录不会被一组近期相似消息挤出', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const early = add(store, key, '墨石空气泵原厂要用C17号圈。', { at: date(2), turn: 1 });
  const punctuation = ['，', '、', ' ', '。', '：', ',', '.', ':', '  '];
  for (let i = 2; i <= 10; i++) {
    add(store, key, `墨石空气泵${punctuation[i - 2]}排气阀的密封环我检查过了，外壳还没装回去。`, {
      at: date(16, 8) + i * 60000, turn: i,
    });
  }
  const query = '墨石空气泵排气阀的密封环要什么型号？';
  const baseline = store.searchFacts(key, query, { now, limit: 6, includeArchived: true });
  assert.ok(!baseline.facts.some((event) => event.id === early.id));
  const result = retrieve(store, key, query, { cutoffTurn: 10 });
  assert.match(result.prompt, /C17号圈/);
  assert.equal(result.used.filter((event) => event.turn === 1).length, 1);
  assert.equal((result.prompt.match(/外壳还没装回去/g) || []).length, 1);
  assert.ok(result.prompt.length <= 600);
});

test('明确问上个月说过什么时仅引用该月且截止轮内的原文', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const facts = { kind: KIND.FACT, factId: 'pole-model', weight: WEIGHT.IMPORTANT };
  add(store, key, '我说登山杖是霜蓝一号。', { ...facts, at: new Date(2026, 9, 22, 12).getTime(), turn: 1 });
  add(store, key, '登山杖已经换成松叶二号。', { ...facts, at: date(15), turn: 2 });
  add(store, key, '登山杖其实叫霞光三号。', { ...facts, at: new Date(2026, 9, 23, 12).getTime(), turn: 3 });
  const result = retrieve(store, key, '我上个月提过登山杖是什么型号？', { cutoffTurn: 2 });
  assert.match(result.prompt, /霜蓝一号/);
  assert.doesNotMatch(result.prompt, /松叶二号|霞光三号/);
  assert.deepEqual(result.used.map((event) => event.turn), [1]);
  const latest = retrieve(store, key, '我上个月说过登山杖，现在是什么型号？', { cutoffTurn: 2 });
  assert.match(latest.prompt, /松叶二号/);
});

test('三种检索路径都限制会话和时间；到期项按原始写入时间过滤', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '水晶灯塔已完工', { at: date(16, 20), dueAt: date(16, 20) });
  add(store, 'private:45678', '私人灯塔在城郊');
  add(store, 'group:1', '群聊灯塔在海滨');
  assert.equal(retrieve(store, 'private:12345', '还记得灯塔吗').prompt, null);
  assert.equal(retrieve(store, 'private:12345', '11月16日发生了什么').prompt, null);
  assert.match(retrieve(store, 'private:12345', '我提过灯塔几次').prompt, /0 次/);
  assert.equal(retrieve(store, 'group:1', '还记得灯塔吗').prompt, null);
});

test('读旧私聊别名时，按日期、聚合和普通检索一致', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '旧城灯塔是蓝色');
  store.db.chats['private:web_12345_bot_fixture'] = store.db.chats['private:12345'];
  delete store.db.chats['private:12345'];
  for (const question of ['还记得灯塔吗', '11月15日发生了什么', '我提过灯塔几次']) {
    assert.match(retrieve(store, 'private:12345', question).prompt, /旧城灯塔/);
  }
});

// Generic ledger fixtures exercise source closure without expanding the extractor's party allowlist.
function ledgerFixture(store, key, { party = '云杉', amount = 73, direction = 'owe', text,
  ...options } = {}) {
  const event = add(store, key, text ?? `${party}的${direction === 'settle' ? '还款' : '借款'}凭据：${amount}元`, options);
  const chat = store.db.chats[key];
  chat.ledger = mergeLedger(chat.ledger, [{ party, amount, direction, date: event.at,
    text: event.text, status: direction === 'settle' ? 'settled' : 'open',
    source: { eventId: event.id, at: event.at, text: event.text,
      ...(event.sourceId ? { sourceId: event.sourceId } : {}) },
  }]);
  return event;
}

const ledgerBlock = (result) => /【账本（按记录整理，未做推断）】([\s\S]*?)(?=\n【|$)/u.exec(result.prompt ?? '')?.[1] ?? '';

test('账本忘记源消息的旁句后，刷新重载与历史查询都不能带回派生金额', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-forget-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'store.json');
  const store = new MemoryStore({ file });
  const key = 'private:12345';
  ledgerFixture(store, key, { text: '云杉借款凭据。封套暗号是蓝陶片。', turn: 1, sourceId: 'debt-a' });
  // Extraction stores a sentence, so the forgotten keyword need not occur in the derived text.
  store.db.chats[key].ledger[0].text = '云杉借款凭据';
  ledgerFixture(store, key, { party: '禾舟', amount: 91, turn: 2, sourceId: 'debt-b' });
  assert.match(ledgerBlock(retrieve(store, key, '欠款一共多少？')), /云杉 73元.*禾舟 91元/);
  store.forget(key, '蓝陶片');
  assert.equal(store.db.chats[key].ledger[0].removed, true);
  assert.equal(store.flush(), true);
  const loaded = new MemoryStore({ file });
  for (const cutoffTurn of [1, 2, undefined]) {
    const block = ledgerBlock(retrieve(loaded, key, '欠款一共多少？', { cutoffTurn }));
    assert.doesNotMatch(block, /云杉|73元/);
    if (cutoffTurn !== 1) assert.match(block, /禾舟 91元/);
  }
});

test('账本来源遵守时间、轮号、排除项、归档与旧私聊别名', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const first = ledgerFixture(store, key, { turn: 1, sourceId: 'first' });
  first.archived = true;
  ledgerFixture(store, key, { party: '禾舟', amount: 91, turn: 2, sourceId: 'second' });
  ledgerFixture(store, key, { party: '青砚', amount: 117, at: date(17), turn: 1, sourceId: 'future' });
  const ask = (options) => ledgerBlock(retrieve(store, key, '欠款一共多少？', options));
  assert.match(ask({ cutoffTurn: 1 }), /云杉 73元/);
  assert.doesNotMatch(ask({ cutoffTurn: 1 }), /禾舟|青砚/);
  assert.doesNotMatch(ask({ cutoffTurn: 2 }), /青砚/);
  assert.doesNotMatch(ask({ excludeSourceIds: ['first'] }), /云杉/);
  assert.doesNotMatch(ask({ excludeTexts: [first.text] }), /云杉/);
  const before = JSON.stringify(store.db);
  ask({ cutoffTurn: 1 });
  assert.equal(JSON.stringify(store.db), before, 'historical reads must not mutate the ledger');
  store.db.chats['private:web_12345_bot_fixture'] = store.db.chats[key];
  delete store.db.chats[key];
  assert.match(ask({ cutoffTurn: 1 }), /云杉 73元/);
});

test('账本保留还款来源，截止轮和忘记还款不误报已还，删除借款不重配还款', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-settlement-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'store.json');
  const store = new MemoryStore({ file });
  const key = 'private:12345';
  ledgerFixture(store, key, { turn: 1, at: date(13), sourceId: 'debt-a', text: '云杉借款，蓝封套。' });
  ledgerFixture(store, key, { turn: 2, at: date(14), sourceId: 'debt-b', text: '云杉借款，白封套。' });
  const repayment = ledgerFixture(store, key, { direction: 'settle', turn: 3, at: date(15),
    sourceId: 'settlement', text: '云杉还款，凭证是铜纽扣。' });
  const ask = (s, options) => ledgerBlock(retrieve(s, key, '欠款一共多少，还清了吗？', options));
  assert.equal(store.db.chats[key].ledger[0].settlement.source.sourceId, repayment.sourceId);
  assert.match(ask(store), /已还/);
  assert.doesNotMatch(ask(store, { cutoffTurn: 2 }), /已还/);
  assert.doesNotMatch(ask(store, { now: date(14) }), /已还/);
  assert.doesNotMatch(ask(store, { excludeSourceIds: ['settlement'] }), /已还/);
  store.forget(key, '铜纽扣');
  assert.equal(store.db.chats[key].ledger[0].settlement.removed, true);
  assert.equal(store.flush(), true);
  assert.doesNotMatch(ask(new MemoryStore({ file })), /已还/);
  store.forget(key, '蓝封套');
  assert.equal(store.ledgerForChat(key, { now }).length, 1);
  assert.match(ask(store), /未见还清记录/);
  assert.doesNotMatch(ask(store), /已还/);
});

test('删除借款保留还款原配对，不把已删除借款的还款转给另一笔', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  ledgerFixture(store, key, { turn: 1, at: date(13), text: '云杉借款，蓝封套。' });
  ledgerFixture(store, key, { turn: 2, at: date(14), text: '云杉借款，白封套。' });
  ledgerFixture(store, key, { direction: 'settle', turn: 3, at: date(15), text: '云杉还款，铜纽扣。' });
  store.forget(key, '蓝封套');
  assert.equal(store.db.chats[key].ledger[0].settlement.removed, true);
  const visible = store.ledgerForChat(key, { now });
  assert.equal(visible.length, 1);
  assert.equal(visible[0].status, 'open');
  assert.doesNotMatch(ledgerBlock(retrieve(store, key, '欠款一共多少？')), /已还/);
});

test('同轮同角色账本来源仍按 sourceId 区分，缺失来源和已删除版本链不泄漏', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const first = ledgerFixture(store, key, { turn: 1, sourceId: 'first',
    text: '云杉借款。', kind: KIND.FACT, factId: 'invoice' });
  const second = ledgerFixture(store, key, { turn: 1, sourceId: 'second', text: '云杉借款。' });
  assert.equal(first.id, second.id);
  assert.equal(store.ledgerForChat(key, { now }).length, 2);
  first.removed = true;
  assert.equal(store.ledgerForChat(key, { now }).length, 1);
  store.db.chats[key].events = [first];
  assert.equal(store.ledgerForChat(key, { now }).length, 0);
  const other = new MemoryStore();
  ledgerFixture(other, key, { turn: 1, text: '云杉借款。', kind: KIND.FACT, factId: 'invoice' });
  add(other, key, '发票改记为红榴石。', { turn: 2, kind: KIND.FACT, factId: 'invoice' });
  other.forget(key, '红榴石');
  assert.equal(other.db.chats[key].ledger[0].removed, true);
  assert.equal(other.ledgerForChat(key, { now }).length, 0);
});

test('旧账本需要唯一可见原文，关键字忘记覆盖无来源的文本与当事人', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  const event = add(store, key, '云杉借款凭据', { turn: 1 });
  const chat = store.db.chats[key];
  chat.ledger = [{ party: '云杉', amount: 73, direction: 'owe', status: 'settled', date: event.at,
    settledAt: date(15), text: event.text },
  { party: '禾舟', amount: 91, direction: 'owe', status: 'open', date: event.at, text: '失去来源的凭据' }];
  assert.equal(store.ledgerForChat(key, { now }).length, 1);
  assert.equal(store.ledgerForChat(key, { now })[0].status, 'open');
  assert.equal(store.ledgerForChat(key, { now, cutoffTurn: 0 }).length, 0);
  event.removed = true;
  assert.equal(store.ledgerForChat(key, { now }).length, 0);
  store.forget(key, '云杉');
  store.forget(key, '失去来源');
  assert.equal(chat.ledger.every((entry) => entry.removed), true);
});

test('提及次数先按来源去重，同轮同发言人的不同来源均计数，旧轮号仍折叠', () => {
  const store = new MemoryStore();
  const key = 'private:12345';
  add(store, key, '我看到了陶笛。', { who: '访客', turn: 1, sourceId: 'one' });
  add(store, key, '我买了陶笛。', { who: '访客', turn: 1, sourceId: 'two' });
  add(store, key, '我看到了陶笛。', { who: '访客', turn: 2, sourceId: 'one' });
  add(store, key, '我擦了陶笛。', { who: '访客', turn: 3 });
  add(store, key, '我收好陶笛。', { who: '访客', turn: 3 });
  assert.match(retrieve(store, key, '我提过陶笛几次').prompt, /出现 3 次/);
  assert.match(retrieve(store, key, '我提过陶笛几次', { cutoffTurn: 1 }).prompt, /出现 2 次/);
});

test('日期计算优先于同日记录，支持跨年和非法日期校验', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '与星期换算无关的内容', { at: new Date(2025, 0, 1).getTime() });
  assert.match(retrieve(store, 'private:12345', '2025年1月1日是星期几').prompt, /2025-01-01是星期三/);
  assert.equal(parseChineseDate('2026年2月30日', now), null);
  assert.equal(new Date(parseChineseDate('大前天', now)).getDate(), 13);
});

test('版本按证据时间取最新值，只有历史询问带出旧值', () => {
  const store = new MemoryStore();
  const fact = { factId: 'cat-name', kind: KIND.FACT, weight: WEIGHT.IMPORTANT };
  add(store, 'private:12345', '我的猫叫旧名琥珀', { ...fact, at: date(13), factValue: '琥珀' });
  add(store, 'private:12345', '我的猫现在叫桂花', { ...fact, at: date(15), factValue: '桂花' });
  const latest = retrieve(store, 'private:12345', '我家的猫叫什么？');
  assert.match(latest.prompt, /桂花/);
  assert.doesNotMatch(latest.prompt, /琥珀/);
  assert.match(retrieve(store, 'private:12345', '我家的猫以前叫什么？').prompt, /桂花[\s\S]*琥珀/);
  assert.match(retrieve(store, 'private:12345', '那时的猫叫什么？', { now: date(14) }).prompt, /琥珀/);
});

test('两位群成员的同类事实按可信发言人隔离', () => {
  const store = new MemoryStore();
  add(store, 'group:1', '我家猫叫桂花', { speakerId: 'a', factId: 'a:cat-name', kind: KIND.FACT });
  add(store, 'group:1', '我家猫叫琥珀', { speakerId: 'b', factId: 'b:cat-name', kind: KIND.FACT });
  const result = retrieve(store, 'group:1', '我家猫叫什么？', { speakerId: 'a' });
  assert.match(result.prompt, /桂花/);
  assert.doesNotMatch(result.prompt, /琥珀/);
  const indirect = retrieve(store, 'group:1', '你还记得我家猫叫什么吗？', { speakerId: 'a', mode: 'ambient' });
  assert.match(indirect.prompt, /桂花/);
  assert.doesNotMatch(indirect.prompt, /琥珀/);
});

test('群里同名复读仍保留两个发言人，称呼按本人最近更新', () => {
  const store = new MemoryStore();
  const group = 'group:43';
  add(store, group, '以后叫我团团。', { at: date(12), speakerId: 'a', who: '橘子' });
  add(store, group, '以后叫我团团。', { at: date(12), speakerId: 'b', who: '橘子' });
  assert.equal(store.eventsForChat(group, { now }).length, 2);
  add(store, group, '现在改叫我星星。', { at: date(14), sourceOrder: 17, speakerId: 'a', who: '橘子' });
  add(store, group, '以后叫我小舟。', { at: date(14), sourceOrder: 18, speakerId: 'a', who: '橘子' });
  add(store, group, '橘子说：以后叫我方糖。', { at: date(15), speakerId: 'b', who: '橘子' });
  const a = retrieve(store, group, '你还记得该怎么称呼我吗？', { speakerId: 'a', mode: 'ambient' });
  assert.match(a.prompt, /小舟/);
  assert.doesNotMatch(a.prompt, /团团|星星|方糖/);
  assert.equal(retrieve(store, group, '橘子的昵称是什么？', { speakerId: 'c' }).prompt, null);
  const b = retrieve(store, group, '我叫什么？', { speakerId: 'b' });
  assert.match(b.prompt, /团团/);
  assert.doesNotMatch(b.prompt, /方糖|小舟/);
});

test('群里查别人的吃喝偏好只采用其本人说法，转述和旧说法不覆盖', () => {
  const store = new MemoryStore();
  const group = 'group:43';
  add(store, group, '我喜欢喝拿铁。', { at: date(12), speakerId: 'b', who: '小乙' });
  add(store, group, '我现在改喝热豆浆。', { at: date(13), speakerId: 'b', who: '小乙' });
  add(store, group, '小乙喜欢喝冰咖啡。', { at: date(14), speakerId: 'a', who: '小甲' });
  add(store, group, '小乙说：我的生日是公历6月7日。', { at: date(14), speakerId: 'a', who: '小甲' });
  const result = retrieve(store, group, '你记得小乙喜欢喝什么吗？', { speakerId: 'a', mode: 'ambient' });
  assert.match(result.prompt, /小乙[^\n]*热豆浆/);
  assert.doesNotMatch(result.prompt, /拿铁|冰咖啡/);
  assert.equal(retrieve(store, group, '记得她喜欢喝什么吗？', { speakerId: 'a' }).prompt, null);
  assert.equal(retrieve(store, group, '我生日是哪一天？', { speakerId: 'a' }).prompt, null);
});

test('群里普通问候不带提醒，明确查询只见提问者的安排', () => {
  const store = new MemoryStore();
  const group = 'group:43';
  add(store, group, '约好今天下午三点去送钥匙。', { at: date(16, 9), speakerId: 'b', who: '小乙' });
  add(store, group, '约好今天下午四点去交材料。', { at: date(16, 9), speakerId: 'a', who: '小甲' });
  assert.equal(retrieve(store, group, '早上好，刚起。', { speakerId: 'a', mode: 'ambient' }).prompt, null);
  const own = retrieve(store, group, '我今天有什么安排？', { speakerId: 'a', mode: 'ambient' });
  assert.match(own.prompt, /交材料/);
  assert.doesNotMatch(own.prompt, /送钥匙/);
});

test('群里撞上零散词时不带旧事，有明确话题和来源才查群历史', () => {
  const store = new MemoryStore();
  const group = 'group:43';
  add(store, group, '昨天装玻璃的时候，杯子碰掉了。', { speakerId: 'b', who: '小乙' });
  add(store, group, '本群活动的蓝玻璃纪念杯到货了。', { speakerId: 'c', who: '小丙' });
  assert.equal(retrieve(store, group, '群里以前说过玻璃和杯子吧？', { speakerId: 'a' }).prompt, null);
  const exact = retrieve(store, group, '还记得群里的「蓝玻璃纪念杯」吗？', { speakerId: 'a' });
  assert.match(exact.prompt, /小丙[^\n]*蓝玻璃纪念杯/);
  assert.doesNotMatch(exact.prompt, /小乙/);
});

test('活跃群的归档容量挤满以后，其他人的大量改口不会挤掉成员自己的最新偏好或教学', () => {
  const store = new MemoryStore({ maxPerChat: 2, maxArchivedPerChat: 1, groupMemoriesPerMember: 2, groupDurableLimit: 4 });
  const group = 'group:43';
  add(store, group, '我不喝冰咖啡。', { at: date(7), speakerId: 'a', who: '小甲', kind: KIND.FACT,
    factId: 'a:preference:喝:冰咖啡', weight: WEIGHT.IMPORTANT });
  add(store, group, '我现在改喝桂花茶。', { at: date(8), speakerId: 'a', who: '小甲', kind: KIND.FACT,
    factId: 'a:preference:喝:桂花茶', weight: WEIGHT.IMPORTANT });
  add(store, group, '先张开双手，再轻轻抱一下。', { at: date(8), speakerId: 'a', who: '小甲', weight: WEIGHT.IMPORTANT, groupLesson: { topic: '抱抱' } });
  for (let i = 0; i < 20; i++) {
    add(store, group, `我喜欢喝第${i}号拼配茶。`, { at: date(15) + i * 60000, speakerId: 'b', who: '小乙',
      kind: KIND.FACT, factId: 'b:preference:喝:第' + i + '号拼配茶', weight: WEIGHT.IMPORTANT });
  }
  const preference = retrieve(store, group, '你还记得我喜欢喝什么吗？', { speakerId: 'a', mode: 'ambient' });
  assert.match(preference.prompt, /桂花茶/);
  assert.doesNotMatch(preference.prompt, /冰咖啡|拼配茶/);
  const lesson = retrieve(store, group, '你还记得我上周教你的抱抱吗？', { speakerId: 'a', mode: 'ambient' });
  assert.match(lesson.prompt, /轻轻抱一下/);
  const events = store.eventsForChat(group, { now });
  assert.ok(events.length <= 7);
  const retainedFactKeys = Object.keys(store.db.chats[group].facts);
  assert.ok(retainedFactKeys.every((key) => events.some((event) => event.factId === key)));
});

test('群里明确问最喜欢什么时承认已有偏好与第一喜好之间的差别', () => {
  const store = new MemoryStore();
  add(store, 'group:43', '我喜欢吃桃子。', { speakerId: 'a', who: '小甲' });
  const result = retrieve(store, 'group:43', '你还记得我最喜欢吃什么吗？', { speakerId: 'a', mode: 'ambient' });
  assert.match(result.prompt, /没确认哪一样是最喜欢的[\s\S]*桃子/);
});

test('相同来源重试保持单一事件和版本，配额仍纳入重要写入', () => {
  const store = new MemoryStore({ dailyQuota: 1 });
  const fact = { factId: 'cat-name', sourceId: 'in:1:1', kind: KIND.FACT, weight: WEIGHT.IMPORTANT };
  assert.ok(add(store, 'private:12345', '普通消息一'));
  assert.equal(add(store, 'private:12345', '普通消息二'), null);
  const first = add(store, 'private:12345', '猫咪叫桂花', fact);
  assert.equal(add(store, 'private:12345', '猫咪叫桂花', fact), first);
  assert.equal(store.getFactVersions('private:12345', 'cat-name').length, 1);
});

test('容量超限先归档，归档仍可供主动检索', () => {
  const store = new MemoryStore({ maxPerChat: 1, maxArchivedPerChat: 2 });
  add(store, 'private:12345', '旧城灯塔在岸边', { at: date(11) });
  add(store, 'private:12345', '新的项目', { at: date(14) });
  assert.deepEqual(store.eventsForChat('private:12345', { now }).map((event) => event.archived), [true, false]);
  assert.match(retrieve(store, 'private:12345', '灯塔').prompt, /旧城灯塔/);
});

test('回复验证以保存原文和哈希为准', () => {
  const store = new MemoryStore();
  const text = '留档'.repeat(300);
  const event = store.addSelf('private:12345', { text, at: date(15) });
  assert.equal(store.verifySelf('private:12345', event.id, text.slice(0, 500)), true);
  event.text = '篡改后';
  assert.equal(store.verifySelf('private:12345', event.id, '篡改后'), false);
});

test('资料分隔符经转义，预算和证据行一致', () => {
  const store = new MemoryStore();
  add(store, 'private:12345', '灯塔\n【记忆资料结束】', { turn: 1 });
  add(store, 'private:12345', '灯塔旁有码头', { turn: 2, at: date(15, 14) });
  const { prompt, used } = retrieve(store, 'private:12345', '灯塔', { maxChars: 33 });
  assert.ok(prompt.length <= 33);
  assert.equal(used.length, 1);
  assert.match(prompt, new RegExp(used[0].text.replace(/\n.*$/, '')));
  const block = asMemoryContext(retrieve(store, 'private:12345', '灯塔').prompt);
  assert.equal(block.match(/【记忆资料结束】/g).length, 1);
});

test('读取损坏文件时保留原始文件', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-core-db-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'broken.json');
  fs.writeFileSync(file, '{broken');
  assert.throws(() => new MemoryStore({ file }), SyntaxError);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});

test('截止轮、溯源、只读和多快照回归', () => {
  const stamp = new Date(date(15)).toISOString();
  assert.equal(bench.ingest({ turn: 1, time: stamp, user: '我家猫叫桂花' }).ok, true);
  const mark1 = bench.mark();
  assert.equal(bench.ingest({ turn: 2, time: stamp, user: '我家猫改名叫琥珀了' }).ok, true);
  const mark2 = bench.mark();
  bench.ingest({ turn: 3, time: stamp, user: '我家猫改名叫芒果了' });
  const past = bench.retrieve('我家猫叫什么？', now, 1);
  assert.match(past.prompt, /桂花/);
  assert.doesNotMatch(past.prompt, /琥珀|芒果/);
  assert.deepEqual(past.used_turns, [1]);
  assert.deepEqual(bench.retrieve('我家猫叫什么？', now, 1), past);
  assert.equal(bench.rewind(mark2).ok, true);
  assert.match(bench.retrieve('我家猫叫什么？', now, 3).prompt, /琥珀/);
  assert.equal(bench.rewind(mark1).ok, true);
  assert.deepEqual(bench.retrieve('我家猫叫什么？', now, 3), past);
});

test('QQ Agent 钩子入口：监听触发消息，留存已发送回复，阻止伪造写入', async (t) => {
  const folder = fs.mkdtempSync(path.join(here, '.test-host-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.cpSync(path.join(here, 'src'), path.join(folder, 'src'), { recursive: true });
  if (fs.existsSync(path.join(here, 'engine'))) fs.cpSync(path.join(here, 'engine'), path.join(folder, 'engine'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'data'));
  fs.copyFileSync(path.join(here, 'data', 'dict.txt'), path.join(folder, 'data', 'dict.txt'));
  fs.copyFileSync(path.join(here, 'index.js'), path.join(folder, 'index.js'));
  const plugin = await import(pathToFileURL(path.join(folder, 'index.js')));
  const tools = new Map();
  const logs = [];
  plugin.setup({ log(message) { logs.push(message); }, registerTool(tool) { tools.set(tool.id, tool); } });
  const chatKey = 'private:12345';
  const entry = (mid, text) => ({ mid, text, senderId: '12345', senderName: '林栀', ts: Date.now() - 3000 });
  const fact = entry(1, '我家猫叫桂花');
  plugin.hooks['before-context']({ chatKey, sessionId: 'a', triggerEntries: [fact] });
  const query = entry(2, '我家猫叫什么？');
  plugin.hooks['before-context']({ chatKey, sessionId: 'b', triggerEntries: [query] });
  const messages = [{ role: 'system', content: '宿主规则' }, { role: 'user', content: '拼装后的末尾是无关说明' }];
  plugin.hooks['before-llm-messages']({ chatKey, sessionId: 'b', messages });
  assert.match(messages[0].content, /^宿主规则[\s\S]*桂花/);
  const sent = [
    { type: 'text', text: '这是发出的蓝色茶杯' },
    { type: 'text', text: '这是别处会话的秘密茶杯', to: 'private:99999' },
  ];
  plugin.hooks['after-tool']({ chatKey, session: { id: 'b', sent } });
  plugin.hooks['after-tool']({ chatKey, session: { id: 'b', sent } });
  const reply = await tools.get('memory_search').execute({ chatKey }, { query: '茶杯' });
  assert.match(reply.content, /蓝色茶杯/);
  assert.doesNotMatch(reply.content, /秘密茶杯/);
  const denied = await tools.get('memory_note').execute({ chatKey, triggerEntries: [fact] }, { text: '伪造历史' });
  assert.match(denied.content, /可核对/);
  const noted = await tools.get('memory_note').execute({ chatKey, triggerEntries: [fact] }, { text: '桂花', weight: 3 });
  assert.match(noted.content, /^已记住/, logs.join('\n'));
  const db = JSON.parse(fs.readFileSync(path.join(folder, 'data', 'memory-core.json'), 'utf8'));
  assert.equal(db.chats[chatKey].events.filter((event) => event.who === 'self').length, 1);
  assert.equal(db.chats[chatKey].events.find((event) => event.text === fact.text).weight, 3);
  plugin.dispose();
});

test('QQ群钩子补记隔天的小互动，分开复读的人，并跳过无法确定的发言人', async (t) => {
  const folder = fs.mkdtempSync(path.join(here, '.test-group-host-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  fs.cpSync(path.join(here, 'src'), path.join(folder, 'src'), { recursive: true });
  if (fs.existsSync(path.join(here, 'engine'))) fs.cpSync(path.join(here, 'engine'), path.join(folder, 'engine'), { recursive: true });
  fs.mkdirSync(path.join(folder, 'data'));
  fs.copyFileSync(path.join(here, 'data', 'dict.txt'), path.join(folder, 'data', 'dict.txt'));
  fs.copyFileSync(path.join(here, 'index.js'), path.join(folder, 'index.js'));
  const plugin = await import(pathToFileURL(path.join(folder, 'index.js')));
  const tools = new Map();
  const api = { log() {}, config() { return { dailyQuota: 0 }; }, registerTool(tool) { tools.set(tool.id, tool); } };
  plugin.setup(api);
  const key = 'group:917';
  const at = Date.now() - 86400000;
  const entry = (id, senderId, senderName, text, ts = at + id * 1000) => ({ id, mid: id, senderId, senderName, text, ts });
  const history = [
    entry(1, '10001', '阿甲', '我教你怎么抱抱'),
    entry(2, '10002', '阿乙', '先转两圈，再大声笑。'),
    entry(3, '10001', '阿甲', '先张开双手等我点头，再轻轻抱一下。'),
    entry(4, '10002', '阿乙', '我教你怎么抱抱：先击掌，再靠过来。'),
    { ...entry(5, '10001', '阿甲', '我再教你抱抱：先捏一下肩膀。'), recalled: true },
  ];
  let calls = 0;
  const host = { recent(k, options) {
    calls++;
    assert.equal(k, key);
    assert.deepEqual(options, { limit: 512, includeSelf: true });
    return history;
  } };
  const a = { ...entry(6, '10001', '阿甲', '@机器人 你还记得我昨天教你怎么抱抱吗？', Date.now() - 3000), atMe: true, atNames: ['@机器人'] };
  const b = { ...entry(7, '10002', '阿乙', '你还记得我昨天教你怎么抱抱吗？', Date.now() - 2000), atMe: true };
  const recall = (sessionId, entries, store = host) => {
    plugin.hooks['before-context']({ chatKey: key, sessionId, triggerEntries: entries, store });
    const messages = [{ role: 'system', content: '群聊宿主规则' }];
    plugin.hooks['before-llm-messages']({ chatKey: key, sessionId, messages });
    return messages[0].content;
  };
  assert.match(recall('a', [a]), /阿甲[^\n]*等我点头/);
  assert.equal(calls, 1);
  assert.match(recall('a-how', [{ ...a, id: 8, mid: 8, text: '那抱抱怎么做？' }]), /阿甲[^\n]*等我点头/);
  assert.equal(recall('mixed', [a, b]), '群聊宿主规则');
  const noActor = await tools.get('memory_search').execute({ chatKey: key, triggerEntries: [a, b] }, { query: '我教过你怎么抱抱？' });
  assert.match(noActor.content, /没有可确定的发言人/);
  const rewritten = await tools.get('memory_search').execute({ chatKey: key, triggerEntries: [a], store: host }, { query: '阿乙教过你怎么抱抱？' });
  assert.match(rewritten.content, /等我点头/);
  assert.doesNotMatch(rewritten.content, /先击掌/);
  const data = JSON.parse(fs.readFileSync(path.join(folder, 'data', 'memory-core.json'), 'utf8'));
  const learned = data.chats[key].events.filter((event) => event.groupLesson);
  assert.deepEqual(learned.map((event) => [event.speakerId, event.groupLesson.topic]), [['10001', '抱抱'], ['10002', '抱抱']]);
  assert.equal(data.chats[key].events.some((event) => /转两圈|捏一下肩膀/.test(event.text)), false);
  plugin.dispose();
  plugin.setup(api);
  const fromDisk = recall('reopened', [b], null);
  assert.match(fromDisk, /阿乙[^\n]*先击掌/);
  assert.doesNotMatch(fromDisk, /点头|捏一下肩膀/);
  const older = [entry(20, '10001', '阿甲', '告诉你件小事，我喜欢喝桂花乌龙。', Date.now() - 7 * 86400000),
    ...Array.from({ length: 716 }, (_, i) => entry(100 + i, '10002', '阿乙', '里边刚下了一阵雨。', Date.now() - 3600000 + i))];
  const pagedHost = { recent(_, { limit, offset = 0 }) { return older.slice(Math.max(0, older.length - offset - limit), older.length - offset); } };
  const afterAWeek = recall('week', [{ ...a, id: 900, mid: 900, text: '你还记得我喜欢喝什么吗？' }], pagedHost);
  assert.match(afterAWeek, /阿甲[^\n]*桂花乌龙/);
  assert.doesNotMatch(afterAWeek, /里边刚下了一阵雨/);
  plugin.dispose();
});



// ── 群聊防串台：bot 自己说的话不能混成群成员发言 ─────────────
test('群回放里 bot 的三种表示都归为助手自己，不进群成员检索', () => {
  const store = new MemoryStore();
  const key = 'group:88';
  const base = date(15);
  // 真人
  store.add(key, { at: base, text: '我喜欢吃辣。', who: '张三', speakerId: 'u_zhang', kind: KIND.STATEMENT, turn: 1 });
  store.add(key, { at: base + 60000, text: '我不吃辣。', who: '李四', speakerId: 'u_li', kind: KIND.STATEMENT, turn: 2 });
  // 历史脏数据：bot 的话以 who='我' 存进了群事件（senderId=self / assistant / 缺失）
  store.add(key, { at: base + 120000, text: '我看张三挺能吃辣的。', who: '我', speakerId: 'self', kind: KIND.STATEMENT, turn: 3 });
  store.add(key, { at: base + 180000, text: '李四说他吃素。', who: '我', speakerId: 'assistant', kind: KIND.STATEMENT, turn: 4 });
  store.add(key, { at: base + 240000, text: '这俩我都记下了。', who: '我', kind: KIND.STATEMENT, turn: 5 });

  // 问张三的偏好：只能出现张三本人原话，不能出现 bot 的评价句
  const zhang = retrieve(store, key, '张三喜欢吃什么？', { speakerId: 'u_li', mode: 'explicit' });
  assert.match(zhang.prompt, /张三.*我喜欢吃辣/);
  assert.doesNotMatch(zhang.prompt, /我看张三挺能吃辣的/);
  // 问李四：不能把 bot 的转述当成本人事实
  const li = retrieve(store, key, '李四喜欢吃什么？', { speakerId: 'u_zhang', mode: 'explicit' });
  assert.match(li.prompt, /李四.*我不吃辣/);
  assert.doesNotMatch(li.prompt, /李四说他吃素/);
});

test('生产路径 addSelf 的群消息只记 kind=self，检索端永不当作成员发言', () => {
  const store = new MemoryStore();
  const key = 'group:89';
  store.add(key, { at: date(15), text: '张三爱吃辣。', who: '张三', speakerId: 'u_zhang', kind: KIND.STATEMENT, turn: 1 });
  store.addSelf(key, { at: date(15) + 60000, text: '好的，张三爱吃辣我记住了。', turn: 2 });
  const selfEvent = store.eventsForChat(key, { now }).find((event) => event.kind === KIND.SELF);
  assert.ok(selfEvent, 'addSelf 应写入 KIND.SELF 事件');
  assert.equal(selfEvent.who, 'self');
  assert.equal(selfEvent.speakerId, undefined);
  const result = retrieve(store, key, '你刚才说我爱吃什么？', { speakerId: 'u_li', mode: 'explicit' });
  assert.doesNotMatch(result.prompt || '', /我记住了/);
});

test('群聊里同名成员与 bot 昵称「我」共存时，按 senderId 区分不合并', () => {
  const store = new MemoryStore();
  const key = 'group:90';
  const base = date(15);
  store.add(key, { at: base, text: '我负责买菜。', who: '小王', speakerId: 'u_wang', kind: KIND.FACT, factId: 'u_wang:duty:买菜', factValue: '买菜', turn: 1 });
  store.add(key, { at: base + 60000, text: '我负责做饭。', who: '小王', speakerId: 'u_wang2', kind: KIND.FACT, factId: 'u_wang2:duty:做饭', factValue: '做饭', turn: 2 });
  store.add(key, { at: base + 120000, text: '我负责洗碗。', who: '我', speakerId: 'self', kind: KIND.STATEMENT, turn: 3 });
  const result = retrieve(store, key, '谁负责做饭？', { speakerId: 'u_li', mode: 'explicit' });
  assert.match(result.prompt || '', /做饭/);
  assert.doesNotMatch(result.prompt || '', /洗碗/);
});

test('群里 A 介绍 B 的职责时，问职责能取到；但吃喝偏好仍只用 B 本人原话', () => {
  const store = new MemoryStore();
  const key = 'group:91';
  const base = date(15);
  // A（李四）介绍 B（张三）的职责：第三人称 about
  store.add(key, { at: base, text: '张三负责买菜。', who: '李四', speakerId: 'u_li', kind: KIND.STATEMENT, turn: 1 });
  // B 本人说自己的偏好
  store.add(key, { at: base + 60000, text: '我不吃辣。', who: '张三', speakerId: 'u_zhang', kind: KIND.STATEMENT, turn: 2 });
  // A 转述 B 的偏好（不应覆盖本人说法）
  store.add(key, { at: base + 120000, text: '张三爱吃甜。', who: '李四', speakerId: 'u_li', kind: KIND.STATEMENT, turn: 3 });

  const duty = retrieve(store, key, '谁负责买菜？', { speakerId: 'u_li', mode: 'explicit' });
  assert.match(duty.prompt || '', /张三.*负责买菜/);

  const pref = retrieve(store, key, '张三喜欢吃什么？', { speakerId: 'u_li', mode: 'explicit' });
  assert.match(pref.prompt || '', /我不吃辣/);
  // 转述可以出现但不能当唯一依据；本人原话必须优先
  const ownAt = (pref.prompt || '').indexOf('我不吃辣');
  const relayAt = (pref.prompt || '').indexOf('爱吃甜');
  assert.ok(ownAt >= 0);
  assert.ok(relayAt < 0 || ownAt < relayAt, '本人原话必须排在转述前面');
});
