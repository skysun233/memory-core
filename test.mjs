// test.mjs —— memory-core 冒烟测试
// 目标：核心引擎 8 项全通 → 再跑迁移 → 再验端到端

import { MemoryStore, KIND, WEIGHT, normalizeKey, aliasKeys } from './src/store.js';
import { tokenize, similarity, bm25, ensureDict, segment } from './src/tokenizer.js';
import { formatMemoryBlock, formatTime, formatRelative, shouldInject } from './src/retrieval.js';


const results = [];
const ok = (name, pass, note = '') => { results.push({ name, pass }); console.log(`${pass ? '✅' : '❌'} ${name}${note ? ' — ' + note : ''}`); };

// ── 1. 分词器 ──
ensureDict();
const seg1 = segment('今天天气真好');
ok('分词器基本功能', seg1.length > 0, seg1.join('+'));

const tokens1 = tokenize('我喜欢吃火锅和烧烤');
ok('tokenize 去停用词', !tokens1.includes('我') && !tokens1.includes('和'), tokens1.join(', '));

const tokens2 = tokenize('我去了车站');
ok('词表分词不拆"车站"', tokens2.includes('车站'), tokens2.join(', '));

// ── 2. 键归一化 ──
const k1 = normalizeKey('private:web_1000000003_bot_qa_abcdef1234567890');
ok('键归一化 web→QQ', k1 === 'private:1000000003', k1);

const k2 = normalizeKey('group:web_g_abcdef0123456789:ch_general');
ok('群键不变', k2 === 'group:web_g_abcdef0123456789:ch_general', k2);

const aliases = aliasKeys('private:1000000003', ['private:1000000003', 'private:web_1000000003_bot_qa_abcd', 'group:123']);
ok('别名展开含 web 键', aliases.has('private:web_1000000003_bot_qa_abcd'), [...aliases].join(', '));

// ── 3. 存储引擎 ──
const store = new MemoryStore({ maxPerChat: 100 });

const e1 = store.add('test:1', { kind: KIND.STATEMENT, who: '小明', text: '我今天去了动物园，看到了大熊猫', weight: WEIGHT.NORMAL });
ok('写入事件', !!e1 && e1.text.includes('大熊猫'));

const e2 = store.add('test:1', { kind: KIND.AGREEMENT, who: '小明', text: '明天下午三点开会', weight: WEIGHT.IMPORTANT, dueAt: Date.now() + 86400000 });
ok('约定事件带 dueAt', e2?.dueAt > 0);

const e3 = store.addSelf('test:1', { text: '好的，明天见' });
ok('bot 自说自话写入', e3?.kind === KIND.SELF && e3?.verified !== null);

// 去重
const e1dup = store.add('test:1', { kind: KIND.STATEMENT, who: '小明', text: '我今天去了动物园，看到了大熊猫', weight: WEIGHT.NORMAL });
ok('60 秒内去重', e1dup?.id === e1?.id);

// ── 5. 检索（在衰减之前测，避免事件被归档）──
const results1 = store.searchFacts('test:1', '动物园 大熊猫', { limit: 5, now: Date.now() });
ok('检索命中', results1.facts.length > 0, `命中 ${results1.facts.length} 条`);

const results2 = store.searchFacts('test:1', '明天 开会', { limit: 5, now: Date.now() });
ok('约定到期检索', results2.due.length > 0 || results2.facts.length > 0);

// 跨键搜索（别名）
const results3 = store.searchFacts('test:1', '动物园', { limit: 5, now: Date.now(), allKeys: ['test:1', 'test:web_alias'] });
ok('跨键搜索不报错', true);

// ── 6. 遗忘曲线 ──
store.decayChat('test:1', Date.now() + 30 * 86400000); // 30 天后
const after30 = store.db.chats['test:1']?.events?.find((e) => e.id === e1?.id);
const freshness30 = after30?.freshness ?? 1;
ok('30 天后鲜活度下降', freshness30 < 1, `freshness=${freshness30.toFixed(2)}`);

store.decayChat('test:1', Date.now() + 365 * 86400000); // 1 年后
const after365 = store.db.chats['test:1']?.events?.find((e) => e.id === e1?.id);
ok('1 年后鲜活度更低', (after365?.freshness ?? 0) < freshness30, `freshness=${after365?.freshness?.toFixed(2)}`);

// ── 7. 版本链与矛盾检测 ──
store.add('test:1', { kind: KIND.FACT, who: '小明', text: '我家猫叫咪咪', weight: WEIGHT.IMPORTANT, factId: 'f_cat_name' });
store.add('test:1', { kind: KIND.FACT, who: '小明', text: '我家猫改名叫小白了', weight: WEIGHT.IMPORTANT, factId: 'f_cat_name' });
const versions = store.getFactVersions('test:1', 'f_cat_name');
ok('版本链记录两个版本', versions.length === 2);

const contradiction = store.detectContradiction('test:1', 'f_cat_name');
ok('矛盾检测', !!contradiction, contradiction?.message?.slice(0, 30));

// ── 8. 防污染 ──
const selfEvent = store.addSelf('test:1', { text: '我明天会带礼物给你' });
ok('自说自话校验通过', store.verifySelf('test:1', selfEvent.id, '我明天会带礼物给你'));
ok('篡改检测失败', !store.verifySelf('test:1', selfEvent.id, '我明天不带礼物'));

// ── 9. 格式化 ──
const block = formatMemoryBlock(results1, { now: Date.now(), maxChars: 400 });
ok('格式化输出非空', !!block && block.includes('记得'), block?.slice(0, 40));

const t1 = formatTime(Date.now() - 86400000, Date.now());
ok('时间格式化', t1 === '昨天', t1);

const t2 = formatRelative(Date.now() - 3600000, Date.now());
ok('相对时间', t2.includes('小时'), t2);

ok('克制判断', shouldInject(results1, '动物园') === true);


// ── 汇总 ──
const failed = results.filter((r) => !r.pass);
console.log(`\n汇总：${results.length - failed.length}/${results.length} 通过`);
process.exit(failed.length ? 1 : 0);

