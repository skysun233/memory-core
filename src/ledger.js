const NUMBER_DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_NUM = '[零〇一二两三四五六七八九十百千万]{1,8}';
const AR_NUM = '\\d{1,7}(?:\\.\\d+)?';
const NUM = `(?:${AR_NUM}|${CN_NUM})`;
function chineseValue(text) {
  const normalized = String(text || '').replace(/两/g, '二').replace(/〇/g, '零');
  if (!normalized) return null;
  if (!/[十百千万]/.test(normalized)) {
    if (![...normalized].every((char) => Object.hasOwn(NUMBER_DIGITS, char))) return null;
    return Number([...normalized].map((char) => NUMBER_DIGITS[char]).join(''));
  }
  let total = 0;
  let section = 0;
  let digit = 0;
  let seenUnit = false;
  for (const char of normalized) {
    if (char === '万') { section = (section + digit) * 10000; total += section; section = 0; digit = 0; seenUnit = true; }
    else if (char === '千') { section += (digit || 1) * 1000; digit = 0; seenUnit = true; }
    else if (char === '百') { section += (digit || 1) * 100; digit = 0; seenUnit = true; }
    else if (char === '十') { section += (digit || 1) * 10; digit = 0; seenUnit = true; }
    else if (Object.hasOwn(NUMBER_DIGITS, char)) { digit = NUMBER_DIGITS[char]; }
    else return null;
  }
  return seenUnit ? total + section + digit : null;
}

export function amountValue(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const normalized = text.replace(/两/g, '二').replace(/〇/g, '零');
  if (/[十百千万]/.test(normalized)) {
    const trailing = /[十百千万]([一二三四五六七八九])$/.exec(normalized);
    if (trailing) {
      const head = chineseValue(normalized.slice(0, -1));
      if (head == null) return null;
      const prev = normalized.at(-2);
      const unit = prev === '十' ? 1 : prev === '百' ? 10 : prev === '千' ? 100 : 1000;
      return head + Number(NUMBER_DIGITS[trailing[1]]) * unit;
    }
    return chineseValue(normalized);
  }
  return chineseValue(normalized);
}

const person = '\\s*@?([\\p{Script=Han}]{2,5}?|[a-zA-Z][a-zA-Z_]{1,19})\\s*';
const value = '\\s*(' + NUM + ')\\s*(块钱|块|元)?(?=$|钱$|了$|下周|约好|说好)';
const prefix = '^(?:今天|昨天|前天|刚刚|刚才|上次|当天|后来|已经|又|才|就|还|刚|先|这次|这回|上周|之前|上个月){0,3}';
const roles = [
  ['lend', '(?:我)?借给' + person + '了?'],
  ['lend', person + '(?:又|刚|之前)?(?:找|问|跟|向)我借了?'],
  ['owe', '(?:我)?(?:还)?欠了?' + person],
  ['owe', '我(?:跟|向|找|问)' + person + '借了?'],
  ['owe', person + '(?:先)?(?:帮|替|给)我垫(?:付)?了?'],
  ['settle', '(?:我)?(?:还给|还了|转了|补给|还清了?)' + person + '了?', 'owe'],
  ['settle', person + '(?:已经)?(?:还给我|还了我|还我|转给我)了?', 'lend'],
].map(([direction, pattern, closes]) => ({ direction, closes, re: new RegExp(prefix + pattern + value, 'u') }));

function ledgerSentences(text) {
  return text.split(/[。！？!?\n；;]/u).map((part) => part.trim()).filter(Boolean);
}

function dueHintOf(sentence) {
  return /(?:说好|约好|说|答应)?(?:下|这|本)?(?:周|星期|礼拜)[一二三四五六日天]/u.exec(sentence)?.[0]
    ?? /(?:月底|月末|春节前|过年前|下个月|下星期|下周)/u.exec(sentence)?.[0]
    ?? '';
}

export function extractLedger(text, at) {
  const body = String(text || '');
  if (!/[借欠垫还转补]/u.test(body) || /[?？]|如果|假如|假设|比如|打算|准备|听说|据说|并非|不是|没(?:有)?(?:借|欠|还)|[“「『"‘]|说[，,:：]/u.test(body)) return [];
  const entries = [];
  for (const sentence of ledgerSentences(body)) {
    for (const part of sentence.split(/[，,]/u)) {
      const clause = part.trim().replace(/^我(?:昨天|今天|之前|已经|刚刚|刚才|刚|又|先|当天就)/u, '我');
      for (const { direction, closes, re } of roles) {
        const hit = re.exec(clause);
        if (!hit) continue;
        const [, party, raw, unit] = hit;
        if (/我|自己|别人|对方|朋友们|他们|她们|有人|大家|同事们|^了|[先刚又也给了]$|准备|明天|下周|没|不|可能|要是|计划|[和与或]/u.test(party)) continue;
        const amount = amountValue(raw);
        if (!Number.isFinite(amount) || amount <= 0 || (!unit && amount < 10)) continue;
        entries.push({ party, amount, rawAmount: raw + (unit || ''), direction, closes, date: at,
          status: closes ? 'settled' : 'open', dueHint: dueHintOf(sentence), text: sentence.slice(0, 220) });
        break;
      }
    }
  }
  return entries;
}

export function mergeLedger(existing, incoming) {
  const ledger = Array.isArray(existing) ? existing : [];
  for (const entry of incoming) {
    if (entry.direction === 'settle') {
      const open = ledger.find((item) => item.status === 'open' && !item.removed && !item.settlement
        && (!entry.closes || entry.closes === item.direction)
        && item.party === entry.party && item.date <= entry.date
        && (item.direction === 'lend' || item.direction === 'owe')
        && Math.abs(item.amount - entry.amount) < 0.01);
      if (open) {

        open.settlement = { source: entry.source, date: entry.date, text: entry.text };
      }
      continue;
    }

    const duplicate = ledger.some((item) => item.party === entry.party && item.amount === entry.amount
      && item.direction === entry.direction && !item.removed
      && (entry.source || item.source
        ? Boolean(entry.source && item.source && JSON.stringify(item.source) === JSON.stringify(entry.source))
        : Math.abs(item.date - entry.date) < 60000));
    if (duplicate) continue;
    ledger.push({ ...entry });
  }
  return ledger;
}

function ledgerSource(entry, events) {
  const matches = events.filter((event) => entry.source
    ? event.id === entry.source.eventId && event.at === entry.source.at
      && event.text === entry.source.text && (!entry.source.sourceId || event.sourceId === entry.source.sourceId)
    : event.at === entry.date && ledgerSentences(String(event.text || ''))
      .some((sentence) => sentence.slice(0, 220) === entry.text));
  return matches.length === 1 ? matches[0] : null;
}

export function forgetLedger(ledger, events, hit) {
  for (const entry of ledger || []) {
    if (hit(entry.text) || hit(entry.party) || ledgerSource(entry, events)?.removed) entry.removed = true;
    const settlement = entry.settlement;
    if (settlement && (entry.removed || hit(settlement.text) || hit(entry.party)
      || ledgerSource(settlement, events)?.removed)) settlement.removed = true;
  }
}

export function visibleLedger(ledger, events, visibleEvents, now = Date.now()) {
  const visible = new Set(visibleEvents.filter((event) => !event.removed));
  const result = [];
  for (const entry of ledger || []) {
    if (entry.removed || !Number.isFinite(entry.date) || entry.date > now) continue;
    const source = ledgerSource(entry, events);
    if (!source || !visible.has(source)) continue;
    const settlement = entry.settlement;
    const settled = settlement && !settlement.removed && settlement.date <= now
      && visible.has(ledgerSource(settlement, events));

    result.push({ ...entry, status: settled ? 'settled' : 'open',
      settledAt: settled ? settlement.date : undefined });
  }
  return result;
}

function money(value) {
  return Number.isInteger(value) ? `${value}元` : `${value.toFixed(2)}元`;
}

function day(ts) {
  const date = new Date(ts);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

export function ledgerSummary(ledger, now = Date.now()) {
  if (!Array.isArray(ledger) || !ledger.length) return [];
  const sorted = [...ledger].sort((a, b) => a.date - b.date);
  const lend = sorted.filter((item) => item.direction === 'lend');
  const owe = sorted.filter((item) => item.direction === 'owe');
  const lines = [];
  if (lend.length) {
    lines.push(`借出去的（共 ${lend.length} 笔）：` + lend.map((item) =>
      `${item.party} ${money(item.amount)}（${day(item.date)}${item.status === 'settled' ? '，已还' : '，未见还款记录'}）`).join('；'));
  }
  if (owe.length) {
    lines.push(`欠别人的（共 ${owe.length} 笔）：` + owe.map((item) =>
      `${item.party} ${money(item.amount)}（${day(item.date)}${item.status === 'settled' ? '，已还' : '，未见还清记录'}）`).join('；'));
  }
  const lendOpen = lend.filter((item) => item.status !== 'settled');
  const oweOpen = owe.filter((item) => item.status !== 'settled');
  if (lendOpen.length) lines.push(`借出去未还合计：${money(lendOpen.reduce((sum, item) => sum + item.amount, 0))}`);
  if (oweOpen.length) lines.push(`欠别人未还合计：${money(oweOpen.reduce((sum, item) => sum + item.amount, 0))}`);
  return lines;
}

export function isLedgerQuestion(query) {
  const text = String(query || '');
  if (!/(?:借|欠|账|还|钱|元|块)/.test(text)) return false;
  return /一共|总共|合计|几笔|几回|哪笔|哪一笔|哪几笔|最小|最大|哪边|多少|还清|清了|盘账|算算/.test(text);
}
