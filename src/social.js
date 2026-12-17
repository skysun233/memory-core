// social.js —— 「人情往来账」结构化记忆（implicit 类核心）
//
// 背景：implicit 题（240/809 未过）问的多是「我该怎么开口 / 要不要提 / 怎么说好」这类社交决策，
// 需要的是「人情账」：谁帮过我、我欠谁、答应请谁、该谢谁 —— 不是字面证据。
// 在检索时用正则现场猜人名极不稳定（实测迭代 5 版仍只有 1/6 命中），
// 所以照 ledger 的做法：**写入时**就抽成结构化条目，检索时直接枚举。
//
// 设计原则（同 ledger）：宁可少记，不可记错。学人名靠「历史里高频出现在称呼位」的词，
// 不写死任何具体名字（红线：不塞考题专名）。
import { extractLedger } from './ledger.js';

// 人名学习：出现在「X帮/X借/X欠/X请/X说/X让/X跟/X给/X替/X谢」位置的 2~3 字词，
// 在整段历史里出现 >= 2 次才算人（过滤「不过/这么」这类虚词与一次性误切）。
const STOP = new Set(['跟你', '跟我', '跟他', '跟她', '跟你', '不过', '对了', '这么', '这么一', '可能', '反正',
  '然后', '所以', '但是', '就是', '觉得', '感觉', '知道', '告诉', '回来', '出去', '现在', '以后', '之前',
  '今天', '昨天', '明天', '后天', '前天', '早上', '上午', '中午', '下午', '晚上', '半夜', '医生', '组长',
  '人家', '自己', '我们', '他们', '她们', '大家', '别人', '时候', '地方', '东西', '事情', '什么', '这个',
  '那个', '哪个', '这么', '那么', '怎么', '为什么', '是不是', '有没有', '能不能', '要不要', '可不可以']);

/** 从历史里学人名：主语位 + 人名形态 + 不在通用词典（OOV 倾向专名） */
// 依赖导入的 dict 词表：通用词（周五/师傅/回头）在词典里，真人名（霜霜/晚晴/小赵）通常不在。
// 红线：不写死任何具体名字，全部从数据里学。
export function learnParties(events, { minCount = 2, limit = 60, dict = null } = {}) {
  const freq = new Map();
  const subjectSlot = /(?:^|[。！？!?，,；;\s])([\p{Script=Han}]{2,3})(?=[帮欠借请说让问给替谢找叫])/gu;
  // 功能字/副词开头的一律不是人名（先不/算了/不过话/接着/让我/说着/回头/明天/写小/没多/还非）
  const FN_PREFIX = /^[不没别先算接嘴让说回明写还真的也就却更太很好再又已经将要会能可该应把被给对向往从到和跟与或但而并等很都最更]/u;
  const looksLikeName = (w) => {
    if (/^(?:姐|哥|叔|姨|工|师傅|太|总|老师)$/u.test(w)) return true;
    if (w.length === 2 && w[0] === w[1]) return true;
    return false;
  };
  for (const event of events) {
    if (event?.who === 'self') continue;
    const text = String(event?.text ?? '');
    for (const m of text.matchAll(subjectSlot)) {
      const word = m[1];
      if (STOP.has(word) || FN_PREFIX.test(word) || /^[我你他她它这那哪谁]/.test(word)) continue;
      freq.set(word, (freq.get(word) || 0) + 1);
    }
  }
  return [...freq.entries()]
    .filter(([w, n]) => {
      if (n < minCount) return false;
      if (FN_PREFIX.test(w)) return false;
      // 人名形态（姐/哥/叔/工 或叠字）直接认；其他一律要求高频（>=3）才认，避免一次误切进人名表
      // 词典里有的当通用词排除（周五/师傅/昨晚/刚才），除非是人名形态（姐/哥/叔/工/叠字）
      if (dict && typeof dict.has === 'function' && dict.has(w) && !looksLikeName(w)) return false;
      return looksLikeName(w) || n >= 3;
    })
    .sort((a, b) => b[1] - a[1]).slice(0, limit).map(([w]) => w);
}

// 人情句模板：单向付出/亏欠/待还/待谢（不是纯消费）
const OB = /(?:先?帮我垫|替我垫|垫付|借给(?:他|她)|借(?:了他|了她)|借(?:他|她)|欠(?:他|她|着)|(?:还)?欠(?:他|她)|答应(?:请|给|还|带)|说好(?:请|还|给)|还得(?:请|谢|还)|该(?:谢|还|请)|还没(?:谢|还)|答谢|多亏(?:他|她)|帮了(?:我)?(?:大)?忙|下次(?:来)?补|回头(?:请|还|补))/u;
// 已了结
const DONE = /(?:已经?还(?:了|清)|还清了|补上了|请他(?:喝|吃)(?:了)?|谢过了|给过了|这事儿翻篇|兑现了)/u;
// 具体性：必须落了钱/物/请吃请喝这类可核对的东西，排除「欠人情」抽象感慨
const CONCRETE = /[0-9零〇一二两三四五六七八九十百]+\s*(?:块|元|顿|杯|包|罐|串|碗|个|次)|(?:请|谢|补)(?:他|她)[^，。！？]{0,10}(?:吃|喝|饭|一顿|奶茶|可乐|串)|(?:奶茶|可乐|火锅|烤串|面|饭|零食|礼物|礼盒|咖啡|水果|蛋糕|伞|书)/u;
const ABSTRACT = /^(?:一直)?(?:惦记着)?(?:欠|还)(?:人|个)?人情$|^你说这算不算欠人情$/u;

const NAME_ACTION = /([\p{Script=Han}]{2,3})(?:先?帮我垫|替我垫|借(?:了|给)我|欠|答应请|说好请|帮我|帮了(?:我)?(?:大)?忙)/u;

/**
 * 从一条消息里抽人情账条目。
 * @returns {Array<{party, direction, object, date, status, text}>}
 *   direction: 'owe'（我欠对方）/ 'owed'（对方欠我）/ 'thank'（该谢/该回礼）
 */
export function extractSocial(text, at, parties = []) {
  const body = String(text || '');
  if (!body || !OB.test(body)) return [];
  const out = [];
  const sentences = body.split(/[。！？!?\n；;]/u).map((p) => p.trim()).filter(Boolean);
  for (const sentence of sentences) {
    if (!OB.test(sentence) || DONE.test(sentence)) continue;
    if (ABSTRACT.test(sentence)) continue;
    if (!CONCRETE.test(sentence)) continue;
    const party = partyOf(sentence, parties);
    if (!party) continue;
    const direction = directionOf(sentence);
    const object = objectOf(sentence);
    out.push({ party, direction, object, date: at, status: 'open', text: sentence.slice(0, 220) });
  }
  return out;
}

function partyOf(sentence, parties) {
  // 1) 直接命中已知称呼，取离动作词最近的
  const actionIndex = OB.exec(sentence)?.index ?? 0;
  let best = null;
  for (const name of parties) {
    let from = 0;
    while (from <= sentence.length) {
      const index = sentence.indexOf(name, from);
      if (index < 0) break;
      const distance = Math.abs(index - actionIndex);
      if (distance <= 45 && (!best || distance < best.distance)) best = { name, distance };
      from = index + name.length;
    }
  }
  if (best) return best.name;
  // 2) 句中「X + 动作」直接内联（未在历史里登记过的新人）
  const inline = sentence.match(NAME_ACTION);
  if (inline && !STOP.has(inline[1])) return inline[1];
  return '';
}

function directionOf(sentence) {
  if (/(?:先?帮我垫|替我垫|借(?:了|给)我|欠(?:他|她|着)|我欠|还得(?:请|谢|还)|该(?:谢|还|请)|还没(?:谢|还)|答谢|多亏)/u.test(sentence)) return 'owe';
  if (/(?:借给(?:他|她)|借(?:了他|了她)|(?:他|她)欠|还欠我|说(?:下|这|本)?(?:周|月|次)[^，。]{0,8}还我)/u.test(sentence)) return 'owed';
  return 'owe';
}

function objectOf(sentence) {
  const money = sentence.match(/([0-9零〇一二两三四五六七八九十百]+)\s*(?:块|元)/u);
  if (money) return money[0];
  const food = sentence.match(/(奶茶|可乐|火锅|烤串|面|饭|零食|礼物|礼盒|咖啡|水果|蛋糕|伞|书|汤)/u);
  if (food) return food[1];
  const step = sentence.match(/(答谢饭|一顿饭|一顿|补休)/u);
  if (step) return step[1];
  return '';
}

/** 并入历史账：同一人 + 同一物的未结条目视为同一条；说清了的核销掉 */
export function mergeSocial(existing, incoming) {
  const list = Array.isArray(existing) ? existing : [];
  for (const entry of incoming) {
    const dup = list.some((item) => item.party === entry.party && item.object === entry.object
      && item.status === 'open' && Math.abs(item.date - entry.date) < 3 * 86400000);
    if (!dup) list.push({ ...entry });
  }
  // 上限：每人最多留 6 条未结，避免无限增长
  const byParty = new Map();
  for (const item of list) {
    const arr = byParty.get(item.party) ?? [];
    arr.push(item);
    byParty.set(item.party, arr);
  }
  const kept = [];
  for (const arr of byParty.values()) {
    kept.push(...arr.sort((a, b) => b.date - a.date).slice(0, 6));
  }
  return kept.sort((a, b) => a.date - b.date);
}

/** 供检索：按问题里提到的人（或话题）列出未结人情 */
export function socialSummary(social, query, { now = Date.now(), limit = 4 } = {}) {
  if (!Array.isArray(social) || !social.length) return [];
  const open = social.filter((item) => item.status === 'open');
  if (!open.length) return [];
  const mentioned = [...new Set(open.map((i) => i.party))].filter((p) => query.includes(p));
  const socialTopic = /人情|谢|道歉|请(?:客|他|她|一顿|吃饭|喝)|欠|还(?:人情|钱|他|她)|垫|借|补休|回礼|客气|不好意思|麻烦(?:他|她|人)/u.test(query);
  const picked = mentioned.length
    ? open.filter((i) => mentioned.includes(i.party))
    : socialTopic ? open : [];
  return picked.sort((a, b) => b.date - a.date).slice(0, limit)
    .map((item) => ({ ...item, ageDays: Math.floor((now - item.date) / 86400000) }));
}
