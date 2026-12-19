import { extractLedger } from './ledger.js';

const STOP = new Set(['跟你', '跟我', '跟他', '跟她', '跟你', '不过', '对了', '这么', '这么一', '可能', '反正',
  '然后', '所以', '但是', '就是', '觉得', '感觉', '知道', '告诉', '回来', '出去', '现在', '以后', '之前',
  '今天', '昨天', '明天', '后天', '前天', '早上', '上午', '中午', '下午', '晚上', '半夜', '医生', '组长',
  '人家', '自己', '我们', '他们', '她们', '大家', '别人', '时候', '地方', '东西', '事情', '什么', '这个',
  '那个', '哪个', '这么', '那么', '怎么', '为什么', '是不是', '有没有', '能不能', '要不要', '可不可以']);

export function learnParties(events, { minCount = 2, limit = 60, dict = null } = {}) {
  const freq = new Map();
  const subjectSlot = /(?:^|[。！？!?，,；;\s])([\p{Script=Han}]{2,3})(?=[帮欠借请说让问给替谢找叫])/gu;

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

      if (dict && typeof dict.has === 'function' && dict.has(w) && !looksLikeName(w)) return false;
      return looksLikeName(w) || n >= 3;
    })
    .sort((a, b) => b[1] - a[1]).slice(0, limit).map(([w]) => w);
}

const OB = /(?:先?帮我垫|替我垫|垫付|借给(?:他|她)|借(?:了他|了她)|借(?:他|她)|欠(?:他|她|着)|(?:还)?欠(?:他|她)|答应(?:请|给|还|带)|说好(?:请|还|给)|还得(?:请|谢|还)|该(?:谢|还|请)|还没(?:谢|还)|答谢|多亏(?:他|她)|帮了(?:我)?(?:大)?忙|下次(?:来)?补|回头(?:请|还|补))/u;

const DONE = /(?:已经?还(?:了|清)|还清了|补上了|请他(?:喝|吃)(?:了)?|谢过了|给过了|这事儿翻篇|兑现了)/u;

const CONCRETE = /[0-9零〇一二两三四五六七八九十百]+\s*(?:块|元|顿|杯|包|罐|串|碗|个|次)|(?:请|谢|补)(?:他|她)[^，。！？]{0,10}(?:吃|喝|饭|一顿|奶茶|可乐|串)|(?:奶茶|可乐|火锅|烤串|面|饭|零食|礼物|礼盒|咖啡|水果|蛋糕|伞|书)/u;
const ABSTRACT = /^(?:一直)?(?:惦记着)?(?:欠|还)(?:人|个)?人情$|^你说这算不算欠人情$/u;

const NAME_ACTION = /([\p{Script=Han}]{2,3})(?:先?帮我垫|替我垫|借(?:了|给)我|欠|答应请|说好请|帮我|帮了(?:我)?(?:大)?忙)/u;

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

export function mergeSocial(existing, incoming) {
  const list = Array.isArray(existing) ? existing : [];
  for (const entry of incoming) {
    const dup = list.some((item) => item.party === entry.party && item.object === entry.object
      && item.status === 'open' && Math.abs(item.date - entry.date) < 3 * 86400000);
    if (!dup) list.push({ ...entry });
  }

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
