import { calendarOffset, civilDate } from './civil-time.js';
import { addDays, parseChineseDate } from './date-utils.js';

const numbers = '零〇一二两三四五六七八九十廿卅0-9';
const number = `[${numbers}]{1,3}`;
const day = `(?:初?${number})`;
const month = `(?:正|冬|腊|${number})`;
const fullDate = `(?:\\d{4}年|今年|明年)?\\s*${number}月\\s*${number}[日号]`;
const lunar = `(?:农历|阴历)\\s*(闰?)${month}月\\s*${day}[日号]?|(?:正|冬|腊)月\\s*${day}[日号]?|闰${number}月\\s*${day}[日号]?`;
const festival = `(?:春节|大年初一|大年初二|大年初三|初二|初三)(?:(?:前|后)第?${number}天)?`;
const relativeMonth = `(?:这个月|本月|下个月|下月)\\s*${number}[日号]|(?:这个月|本月|下个月|下月)?(?:月底|月末)`;
const weekday = '(?:周|星期|礼拜)[一二三四五六日天]';
const relativeDate = `(?:下|这|本)(?:个)?(?:${weekday}|周末)|(?<![上下这本每个前昨])(?:${weekday}|周末)|${number}天后|大后天|后天|明天|今天|今晚|明晚`;
const dayWithWeek = `(?<![0-9零〇一二两三四五六七八九十廿卅])${number}[日号](?=\\s*(?:${weekday}|(?:不是)?要?(?:去)?(?:复查|复诊|体检|面试|开会)))`;
const datePattern = new RegExp(`${lunar}|${festival}|${fullDate}|${relativeMonth}|${dayWithWeek}|${relativeDate}`, 'gu');

const clockPattern = new RegExp(
  `(凌晨|早上|上午|中午|下午|晚上)?\\s*(${number})(?:点|时)(?:(半)|(${number})(?:分|(?![${numbers}])(?=到站|出发|出门|开场|起飞|集合|发车|[，。！？,!?]|$)))?|(?<!\\d)([01]?\\d|2[0-3]):([0-5]\\d)(?!\\d)`,
  'u',
);
const anniversary = /生日|纪念日|(?:满|过)[0-9零〇一二两三四五六七八九十百]+(?:周)?岁/;
const arranged = /约(?:好|了|在|定|着)|定在|订在|订了|预约|安排在|说好了|答应|提醒我|到期|截止|得在|要在|计划|打算|记得/;
const confirmed = /约(?:好|了|在|定)|定在|订在|订了|预约|安排在|说好了|答应|提醒我/;
const action = /借给[^，,。！？!?；;]{1,12}|见面|聚餐|吃饭|请[^，。！？!?；;]{1,18}(?:吃|喝)|开会|例会|开庭|开学|考试|出发|回家|提醒|预约|到期|截止|交稿|交(?:付|房租|材料|作业)|寄(?:送|出)|答复|回复|跟进|汇报|解禁|复诊|体检|面试|运动|夜跑|晨跑|锻炼|跑(?:一趟|一圈)|(?:送|还|取)(?:书|件|药|钱|车|工具|钥匙|给|人|到|礼物)|拿回来|(?:预)?存电费|去[^，,。！？!?；;]{1,18}|听课|看电影|买[^，,。！？!?；;]{1,18}/;
const blocked = /如果|假如|不一定|说不定|可能|再说吧|还没(?:定|约)|改天|取消|改期|推迟|不去|不参加|不用提醒|去不了|约不上|不开了|没约|抽空|有空再|再(?:去)?(?:问问|看看|试试)|已(?:经)?(?:完成|办完|交了|结束)|开完了|去过了|去了|做完了|吃完了|来过了/;
const assistantPromise = /(?:到时候|届时)?我(?:[^，。！？!?；;]{0,30})(?:提醒你|帮你|给你发|陪你|带给你)|我(?:替|帮)你记着[^。！？!?；;]{0,24}(?:到时候|届时)(?:提醒你|提你一句)|(?:到时候|届时)(?:提醒你|提你一句)/;
const retracted = /^(?:但|不过)?(?:这事|这次|后来|现在)?(?:已经)?(?:取消了|不去了|不用提醒了|推迟了|约不成了)/;
const earlierReport = /(?:昨天|昨晚|前天|上周)[^，。！？!?]{0,18}(?:说了|答应|约好|提过|提了)/;
const deadline = /(?:前|之前|以前|最迟|最晚)(?:得|要|必须|给|交|发|回)|(?:最迟|最晚)[^，。？！]{0,12}(?:给|交|发|回)|截止/;
const fixedPlan = /(?:约了|约好|说好|定在|预约了)|(?:得|必须).{0,12}(?:交|发|回)|(?:到站|下班|上班前|午休后)(?:就|直接|再)?去[。！!\s]*$/;
const timeOnly = /^(?:凌晨|早上|上午|中午|下午|晚上)?[零〇一二两三四五六七八九十0-9]{1,3}(?:点|时)[^，。！？!?]{0,6}(?:开始|开场|见|到|出发)?$/;
const repayment = /^(?:(?:前|以前|之前)(?:就|一定)?)?还(?:钱|款|我)?(?:\s*(?:T_T|\[[^\]\n]{1,10}\]))?[。！!\s]*$/;
const moneyContext = /借|欠|钱|转账|还款|备忘录/;
const amountClause = /^[0-9零〇一二两三四五六七八九十百千万]+(?:元|块)?$/;
const settledVisit = /(?:我自己|我就|我会|我去|我们)(?:去|再)?跑(?:一|一小)趟/;
const visitTarget = /(?:开不开|营不营业|开门没|有没有开门)/;
const recheck = /(?:约了|约好|预约|备忘录|原来|才想起|想起来|改到|改成)/;
const reopening = /(?:春节|节后|假期后)[^，。！？!?]{0,12}(?:才|再|开始)(?:重新)?(?:开门|开业|营业)/;
const mealPlan = /^(?:\s*(?:周|星期|礼拜)[一二三四五六日天])?[^，。！？!?]{0,4}请[^，。！？!?]{1,18}(?:吃|喝)/;
const pickup = /(?:下班(?:后|了)?|放学后|到时候|就|得|要)(?:直接)?(?:去)?取(?:新)?(?:镜|眼镜|成品|件|衣服|照片|证|报告|配件)/;
const examPlan = /(?:科目[一二三四1-4]|考试|答辩|面试)[^，。！？!?]{0,18}(?:考|开始|举行|进行)(?:了)?[。！!\s]*$/;
const conditionalCheck = /^(?:要是|如果|若)(?:症状)?(?:还)?(?:不退|不消|没好|没缓解)[^。！？!?]{0,14}(?:看医生|去医院|去复查)/;
const requiredMaterial = /(?:要带|需要|得带|交|提交|准备)[^，。！？!?]{0,16}(?:寸(?:照|相片)|证件照|照片|相片|材料|证明|证件)/;
const borrowedTitle = /《[^《》]{1,40}》/;

function returnDetails(sentences, sentenceIndex, earlier, clause) {
  const context = [...sentences.slice(Math.max(0, sentenceIndex - 4), sentenceIndex), ...earlier].join('，').slice(-340);
  const titles = new Set([...context.matchAll(new RegExp(borrowedTitle.source, 'gu'))].map(([title]) => title));
  if (titles.size !== 1) return null;
  const [title] = titles;
  const parts = context.split(/[。！？，,\n]/u);
  const loan = parts.findLast((part) => /借给|借走|借去/.test(part));
  if (!loan) return null;
  const condition = parts.findLast((part) => /(?:每章|每页|每份|每节)[^。！？!?]{0,20}(?:读后感|写|记|标)/.test(part));
  return [title, loan.replace(title, ''), condition, clause].filter(Boolean).join('，');
}

const formatter = new Intl.DateTimeFormat('en-u-ca-chinese', {
  year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC',
});
const chineseDates = new Map();
const legacySchedules = new WeakMap();
// Hong Kong Observatory's published new-year dates (Table 1). ICU can round a midnight new moon to the next day.
// https://www.hko.gov.hk/en/Observatorys-Blog/109092/
const lunarNewYears = [
  [1, 29], [2, 17], [2, 6], [1, 26], [2, 13],
  [2, 3], [1, 23], [2, 11], [1, 31], [2, 19],
];

function numeral(value) {
  const text = String(value).replace(/^初/, '').replace(/^廿/, '二十').replace(/^卅/, '三十');
  if (/^\d+$/.test(text)) return Number(text);
  const digits = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 正: 1, 冬: 11, 腊: 12 };
  const [tens, ones] = text.split('十');
  if (ones !== undefined) return (tens ? digits[tens] : 1) * 10 + (ones ? digits[ones] : 0);
  if (text.length === 1) return digits[text];
  const values = [...text].map((symbol) => digits[symbol]);
  return values.every(Number.isFinite) ? Number(values.join('')) : NaN;
}

function calendarDate(year, month, day) {
  const result = civilDate(year, month - 1, day);
  return result.getFullYear() === year && result.getMonth() === month - 1 && result.getDate() === day
    ? result.getTime() : null;
}

function lunarYearMap(year) {
  if (chineseDates.has(year)) return chineseDates.get(year);
  const map = new Map();
  for (const date = new Date(Date.UTC(year, 0, 1, 12)); date.getUTCFullYear() === year; date.setUTCDate(date.getUTCDate() + 1)) {
    const parts = formatter.formatToParts(date);
    const month = parts.find((part) => part.type === 'month')?.value;
    const day = parts.find((part) => part.type === 'day')?.value;
    if (!month || !day) continue;
    const key = `${month}:${day}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push([date.getUTCMonth() + 1, date.getUTCDate()]);
  }
  chineseDates.set(year, map);
  return map;
}

function nextLunar(month, day, leap, at, offset = 0) {
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 30
    || formatter.resolvedOptions().calendar !== 'chinese') return null;
  const year = civilDate(at).getFullYear();
  const first = civilDate(at).setHours(0, 0, 0, 0);
  const key = `${month}${leap ? 'bis' : ''}:${day}`;
  for (const y of [year, year + 1]) {
    const newYear = month === 1 && day === 1 && !leap ? lunarNewYears[y - 2025] : null;
    const candidates = newYear ? [newYear] : lunarYearMap(y).get(key) || [];
    for (const [month, day] of candidates) {
      const shifted = addDays(calendarDate(y, month, day), offset);
      if (shifted >= first) return shifted;
    }
  }
  return null;
}

function resolveDate(raw, at, repeats) {
  const base = civilDate(at);
  const today = civilDate(at).setHours(0, 0, 0, 0);
  if (/^(?:春节|大年初[一二三]|初[二三])/.test(raw)) {
    const suffix = raw.match(new RegExp(`(前|后)第?(${number})天$`));
    const offset = suffix ? numeral(suffix[2]) * (suffix[1] === '前' ? -1 : 1) : 0;
    // 大年初二/初三 = 正月初一 + 1/2 天
    const dayOffset = { 一: 0, 二: 1, 三: 2 }[raw.match(/初([一二三])$/)?.[1]] ?? 0;
    return nextLunar(1, 1, false, at, offset + dayOffset);
  }
  if (/^(?:农历|阴历|闰|正月|冬月|腊月)/.test(raw)) {
    const parts = raw.match(new RegExp(`(闰?)(${month})月\\s*(${day})`));
    return parts ? nextLunar(numeral(parts[2]), numeral(parts[3]), Boolean(parts[1]), at) : null;
  }
  if (/(?:月底|月末)$/.test(raw)) {
    const skip = /^下/.test(raw) ? 2 : 1;
    return civilDate(base.getFullYear(), base.getMonth() + skip, 0).getTime();
  }
  const sameMonth = raw.match(new RegExp(`^(这个月|本月|下个月|下月)\\s*(${number})[日号]$`));
  if (sameMonth) {
    const target = civilDate(base.getFullYear(), base.getMonth() + Number(sameMonth[1].startsWith('下')), 1);
    return calendarDate(target.getFullYear(), target.getMonth() + 1, numeral(sameMonth[2]));
  }
  const absolute = raw.match(new RegExp(`^(?:(\\d{4})年|(今年|明年))?\\s*(${number})月\\s*(${number})[日号]$`));
  if (absolute) {
    let year = absolute[1] ? Number(absolute[1]) : base.getFullYear() + Number(absolute[2] === '明年');
    const m = numeral(absolute[3]), d = numeral(absolute[4]);
    const result = calendarDate(year, m, d);
    if (repeats && !absolute[1] && !absolute[2] && (result == null || result < today)) {
      for (let attempts = 0; attempts < 4; attempts++) {
        const next = calendarDate(++year, m, d);
        if (next != null) return next;
      }
    }
    return result;
  }
  if (raw === '今晚' || raw === '明晚') return addDays(today, Number(raw === '明晚'));
  if (new RegExp(`^${number}[日号]$`).test(raw)) {
    const value = numeral(raw.slice(0, -1));
    const monthOffset = Number(value < base.getDate());
    const target = civilDate(base.getFullYear(), base.getMonth() + monthOffset, 1);
    return calendarDate(target.getFullYear(), target.getMonth() + 1, value);
  }
  const weekDay = raw.match(/^(下|这|本)?(?:个)?(?:(?:周|星期|礼拜)([一二三四五六日天])|(周末))$/);
  if (weekDay) {
    const [, week, dayName, weekend] = weekDay;
    const current = base.getDay() || 7;
    const target = weekend ? (!week && current === 7 ? 7 : 6) : '一二三四五六日'.indexOf(dayName.replace('天', '日')) + 1;
    const delta = target - current;
    return addDays(today, delta + (week === '下' || (!week && delta < 0) ? 7 : 0));
  }
  const relative = raw.match(new RegExp(`^(${number})天后$`));
  if (relative) return addDays(today, numeral(relative[1]));
  const fallback = parseChineseDate(raw.replace(/(周|星期|礼拜)天$/, '$1日'), at);
  return fallback == null ? null : civilDate(fallback).setHours(0, 0, 0, 0);
}

function timeOf(text, date, token) {
  const match = text.match(clockPattern);
  if (!match) return { dueAt: date, dueHasTime: false };
  const [, period, hourText, half, minuteText, isoHour, isoMinute] = match;
  let hour = numeral(hourText ?? isoHour);
  const minute = half ? 30 : numeral(minuteText ?? isoMinute ?? '0');
  if (hour < 12 && (['下午', '中午', '晚上'].includes(period) || (!period && /晚$/.test(token)))) hour += 12;
  if (hour === 12 && period === '凌晨') hour = 0;
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    return { dueAt: date, dueHasTime: false };
  }
  return { dueAt: civilDate(date).setHours(hour, minute, 0, 0), dueHasTime: true };
}

export function clockMention(text) {
  const match = text.match(clockPattern);
  if (!match || /^(?:多|左右)/.test(text.slice(match.index + match[0].length))) return null;
  const timing = timeOf(match[0], civilDate(2000, 0, 1).getTime(), '');
  if (!timing.dueHasTime) return null;
  const clock = civilDate(timing.dueAt);
  return { text: match[0].trim(), minute: clock.getHours() * 60 + clock.getMinutes(),
    end: match.index + match[0].length };
}

/** Extract bounded, dated commitments from the parts of a message that actually mention them. */
export function extractSchedules(text, at, { assistant = false } = {}) {
  if (!text || !Number.isFinite(at)) return [];
  const currentDay = civilDate(at).setHours(0, 0, 0, 0);
  const result = [];
  const source = String(text).slice(0, 4000)
    .replace(/(翻[^。！？\n]{0,14}(?:备忘录|日历))\s*\n\s*((?:突然)?(?:才)?想起(?:来)?)\s*\n\s*/gu, '$1，$2');
  const sentences = source.match(/[^\n。！？!?；;]+[。！？!?；;]?/gu) || [];
  if (!(assistant ? assistantPromise : /生日|纪念日|岁|约|定|提醒|计划|打算|到期|截止|要|得|去|会|跑|交|解禁|答复|送|复诊|体检|面试|还|请|开业|开门|营业|取|考|答辩|来|快递|包裹|驿站|借给|药|忌口|这(?:段)?期间|攒|存|记个总数|报账|报给/.test(text))) return [];
  for (const [sentenceIndex, sentence] of sentences.entries()) {
    if (/[？?]\s*$/.test(sentence) || /(?:要不要|能不能|什么时候|哪天|哪一?日|几号|吗)[。\s]*$/.test(sentence)) continue;
    // [recur v2] 周期性个人约定（GPT 2.1.20 gate 思想：cancelled/uncertain/ownerSkip/每月N号；
    // 按需投影日期——只在查询问「下一次/何时/怎么盯」时才算日期，其余只给原话）
    if (!assistant && !/[？?]/.test(sentence)) {
      const cancelled = /取消|暂停|作废|不再|不(?:用|打算)再|不(?:存|攒|报账|对账)了|不用(?:再)?(?:报|记|存)/.test(sentence);
      const uncertain = /如果|假如|要是|打算试试|也许|可能|考虑|想不想|要不要|没定|还没|没(?:有)?每|并非|不是每|听说|转述/.test(sentence);
      const ownerSkip = sentence.match(/我(?:妈|爸|哥|姐|妹|弟|同学|对象|姥|奶)[^，。！？!?\n]{0,10}(?:每周|每个月|一个月|一周|每月)/)
        && !/让?我(?:每周|每个月|一周|要|会|得)/.test(sentence);
      const weekly = sentence.match(/(?:每周|每个星期|每个礼拜)([一二三四五六日天])[^。！？!?\n]{0,16}?(?:晚上?|早上?|中午)?\s*([0-9零一二两三四五六七八九十]+)?点?(之?前)?/);
      const monthly = sentence.match(/(?:每月|每个月)([0-9一二两三四五六七八九十]{1,3})(?:日|号)/);
      const agreed = /(?:跟你|跟她|跟他)说好|约好|讲好|老规矩|雷打不动|说定了|固定/.test(sentence);
      const action = sentence.match(/(报给你|报账|记总数|记个总数|报给|存起来|存上|攒|存|转给你|交上|交)/);
      const rate = sentence.match(/(?:一周|每周|每个星期|每个月|每月)([0-9零一二两三四五六七八九十百]+)\s*(?:块|元)?/);
      if (agreed && action && (weekly || monthly || rate) && !cancelled && !uncertain && !ownerSkip) {
        const dowMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 天: 0, 日: 0 };
        let dueAt = at;
        const recur = { dueText: sentence.trim(), dueExpression: weekly ? '每周' + weekly[1] : monthly ? '每月' + monthly[1] + '号' : (rate ? rate[0] : '周期约定'), dueKind: 'recur', dueConfirmed: true };
        if (monthly) {
          recur.recurFreq = 'monthly';
          recur.recurDay = numeral(monthly[1]);
          recur.dueAt = at;
          recur.dueHasTime = false;
        } else if (weekly) {
          recur.recurFreq = 'weekly';
          recur.recurDow = dowMap[weekly[1]] ?? 1;
          if (weekly[2]) {
            const hour = numeral(weekly[2]);
            recur.recurHour = /晚/.test(weekly[0]) && hour < 12 ? hour + 12 : hour;
            recur.recurMinute = 0;
            recur.recurDeadline = weekly[3] === '前';
          }
          const delta = (recur.recurDow - civilDate(at).getDay() + 7) % 7 || 7;
          const base = civilDate(at).setHours(0, 0, 0, 0);
          dueAt = addDays(base, delta);
          if (recur.recurHour != null) dueAt = civilDate(dueAt).setHours(recur.recurHour, recur.recurMinute ?? 0, 0, 0);
          recur.dueAt = dueAt;
          recur.dueHasTime = recur.recurHour != null;
        } else if (rate) {
          recur.recurFreq = 'rate';
          recur.recurAmount = rate[0];
          recur.dueAt = at;
          recur.dueHasTime = false;
        }
        result.push(recur);
      }
    }
    // [intake-window] 从今天起吃十五天中药调肠胃，这期间你别跟我聊辣的——带结束日的忌口/约束窗口
    if (!assistant && !/[？?]/.test(sentence)) {
      const dose = sentence.match(/(?:吃|服)(?:了|上)?([零〇一二两三四五六七八九十百]{1,3}|\d+)天[^。！？!?\n]{0,24}这(?:段)?期间/);
      const taboo = sentence.match(/这(?:段)?期间[^。！？!?\n]{0,10}别(?:跟我聊|跟我提|提|聊|吃|碰|沾)([^，。！！!?\n]+)/);
      if (dose && taboo) {
        const days = numeral(dose[1]);
        if (Number.isFinite(days) && days > 0 && days <= 180) {
          result.push({ dueAt: addDays(at, days), dueHasTime: false, dueText: sentence.trim(),
            dueExpression: `${dose[1]}天`, dueKind: 'intake-window', dueConfirmed: true });
        }
      }
    }
    const clauses = sentence.split(/[，,]/u).map((clause) => clause.trim()).filter(Boolean);
    const promised = assistant && assistantPromise.test(sentence) && !blocked.test(sentence);
    for (const [index, clause] of clauses.entries()) {
      if (blocked.test(clause) && !conditionalCheck.test(clause.replace(datePattern, '').trim())) continue;
      if (/(?:如果|假如|假设|要是|只要)/.test(clauses[index - 1] || '')) continue;
      const dates = [...clause.matchAll(datePattern)];
      for (const date of dates) {
        const token = date[0].trim();
        const before = clause.slice(0, date.index);
        const after = clause.slice(date.index + date[0].length);
        if (/^(?:周|星期|礼拜)/.test(token) && /[0-9零〇一二两三四五六七八九十廿卅][日号]\s*$/.test(before)) continue;
        if (earlierReport.test(before) && /天|晚|周|星期|礼拜/.test(token)) continue;
        const next = clauses[index + 1] || '';
        const previous = clauses[index - 1] || '';
        if (retracted.test(next)) continue;
        const earlier = clauses.slice(Math.max(0, index - 3), index);
        const isRepayment = repayment.test(after) && (moneyContext.test([previous, clause].join(' '))
          || (amountClause.test(previous) && earlier.some((part) => /备忘录|记账|这笔|欠|借/.test(part))));
        const material = !assistant && /^(?:前|之前)(?:要|得)?(?:备好|准备好|交齐|交上|带齐|交|提交)/.test(after)
          && earlier.some((part) => requiredMaterial.test(part)) && /培训|考试|报名|入职|面试|办证|审核|申请/.test(earlier.join('，'));
        const isVisit = settledVisit.test(clause) && visitTarget.test(next)
          && /^(?:这|本|下)(?:个)?(?:周|星期|礼拜)/.test(token);
        const isRecheck = /复查|复诊/.test([clause, previous].join(' ')) && recheck.test(earlier.concat(clause).join('，'));
        const isReopening = reopening.test(clause);
        const isPickup = !assistant && pickup.test(clause);
        // [due-borrow] 快递到驿站/柜：用户自己会去取，属于到点提醒
        const parcelDay = !assistant && /(?:快递|包裹|件)/.test(clause) && /(?:到|放)(?:了)?(?:驿站|快递柜|门卫|物业|代收点)/.test(clause);
        // [due-borrow] 「说这周六还她瑜伽砖」——归还借来的东西
        const returnBorrowed = !assistant && /(?:说|说好|约好)[^。！？!?]{0,12}(?:还|归还)(?:她|他|给)/.test(clause)
          || (!assistant && /借[我了][^。！？!?]{0,20}(?:说|说好)[^。！？!?]{0,10}还/.test(clause));
        // [due-borrow] 「明天我妈又该来送汤了」——固定来访
        const recurringVisit = !assistant && /(?:明天|后天|下周|周[一二三四五六日天])[^。！？!?]{0,12}(?:来|过来)(?:送|看|帮)/.test(clause)
          || (!assistant && /(?:每周|每周一趟|雷打不动)[^。！？!?]{0,10}(?:来|送)/.test(clause) && /明天|后天|周[一二三四五六日天]/.test(clause));
        // [due-borrow] 「大年初二把那本绘本借给桐桐」
        const giftDelivery = !assistant && /借给(?:\S{1,10})/.test(clause);

        const isExam = !assistant && examPlan.test(clause) && !/改|不考|考完|原本/.test(clause);
        const nextSentence = sentences[sentenceIndex + 1] || '';
        const isHosting = !assistant && /^(?:我)?(?:就)?(?:不出去|不出门|会留在|会待在)/.test(after)
          && /^(?:(?:我)?[\p{Script=Han}]{1,10})来(?:送|取|接|见|找|上门)/u.test(nextSentence.trim())
          && !blocked.test(nextSentence);
        const isCheck = !assistant && /天后$/.test(token) && conditionalCheck.test(after)
          && /观察|复查|医生|药店/.test(earlier.join('，'));
        const loanReturn = !assistant && /拿回来|归还|还给我|还书/.test(after)
          ? returnDetails(sentences, sentenceIndex, earlier, clause) : null;
        const isMeal = mealPlan.test(after) && (/(?:下班|直接|说好|说定)/.test(next) || arranged.test(before));
        // [due-borrow] 「周一到周五每天一罐」：一次约定覆盖一周，从下周一开始
        const weekRangeMatch = clause.match(/(?:周|星期|礼拜)([一二三四五六日天])(?:到|至|-)(?:周|星期|礼拜)[一二三四五六日天]/);
        const weekRange = !assistant && Boolean(weekRangeMatch) && /答应|说好|请|承诺|约定/.test(sentence)
          && clause.indexOf(weekRangeMatch[0]) === clause.indexOf((clause.match(/(?:周|星期|礼拜)[一二三四五六日天]/) || [''])[0]);
        // 范围里只取第一天生成提醒（后面的日子由「一周」覆盖，不逐日生成）
        if (weekRange && weekRangeMatch) {
          const firstToken = `${weekRangeMatch[0].slice(0, weekRangeMatch[0].indexOf(weekRangeMatch[1]) + 1)}`;
          // 将 clause 里的日期 token 限定为范围的第一天
          const firstDate = clause.match(new RegExp(`(?:周|星期|礼拜)${weekRangeMatch[1]}`));
          if (firstDate && firstDate[0] !== token) continue;
        }
        const hasFollowThrough = /^(?:\s*(?:周|星期|礼拜)[一二三四五六日天])?\s*请[\p{Script=Han}]{1,8}$/u.test(after)
          && /下班(?:后)?(?:就|直接)去/.test(next);
        // A date by itself can introduce the immediately following clause.
        let description = !action.test(clause) && !anniversary.test(clause) && after.trim().length <= 2
          && action.test(next) && !blocked.test(next) && !next.match(datePattern)
          ? clause + '，' + next : clause;
        const yearly = !assistant && anniversary.test(description) && !/要给|打算|开始|聚会|聚餐|生日局|过生日/.test(description);
        if (yearly && (/(?:生日局|聚会|聚餐|过生日|庆生)/.test(next) || /^(?:他|她)生日/.test(after.trim()))) {
          const context = clauses.slice(Math.max(0, index - 1), index + 3);
          description = context.join('，');
        }
        if (fixedPlan.test(clause) && !action.test(description) && previous && index >= 2) {
          const earlier = clauses[index - 2];
          if (action.test(earlier) || /还没(?:存|交|取|寄|送|还|回)|下班要办/.test(earlier)) {
            description = `${earlier}，${previous}，${clause}`;
          }
        }
        if (isRepayment && previous) description = (amountClause.test(previous) || /备忘录|记账/.test(previous)
          ? earlier.join('，') : previous) + '，' + clause;
        if (material) description = [...earlier, clause].join('，');
        if (isVisit) description = clause + '，' + next;
        if (isExam && earlier.length) description = [...earlier.slice(-2), clause].join('，');
        if (isHosting) description = `${clause.replace(/[。！!]$/, '')}。${nextSentence}`;
        if (isCheck) description = [...earlier.slice(-2), clause].join('，');
        if (loanReturn) description = loanReturn;
        if (isRecheck && !/复查|复诊/.test(clause)) description = previous + '，' + clause;
        if (parcelDay) description = clause;
        if (!loanReturn && (returnBorrowed || giftDelivery || recurringVisit || weekRange)) description = weekRange && previous ? previous + '，' + clause : clause + (next && next.length <= 40 ? '，' + next : '');
        let isPayment = false;
        if (deadline.test(clause) && /交(?:清|齐)?[。！!\s]*$/.test(after)) {
          const context = earlier.slice(-2).join('，');
          if (/账单|费用|费(?:用)?一[年季月]|租金|电费|水费|物业费/.test(context)) {
            isPayment = true;
            description = `${context}，${clause}`;
            const conditions = (clauses.slice(index + 1).length ? clauses.slice(index + 1) : nextSentence.split(/[，,]/u)).slice(0, 2);
            if (conditions.some((part) => /^(?:仅限|只收|只在|工作日)|(?:窗口|服务处|收费处|物业处)(?:在|位于)/.test(part))) {
              description = description.replace(/[。！!]$/, '') + '，' + conditions.join('，');
            }
          }
        }
        if (hasFollowThrough || (isMeal && /下班|直接/.test(next))) description = clause + '，' + next;
        if (description === clause && /^(?:每人|一人|每位|费用|预算|一共|总共|加拍|提前|要带|记得带|余款|尾款)/.test(next)
          && next.length <= 55 && !blocked.test(next) && !next.match(datePattern)) {
          description = clause + '，' + next;
        }
        const isToday = /^(?:今天|今晚)$/.test(token);
        if (assistant && !promised) continue;
        if (isToday && (dates.length > 1 || /刚|收到|发了|回了|想了想|才知道|说了|问了|看见|来看|又发|已经/.test(after))) continue;
        const firm = isRepayment || material || isVisit || isRecheck || isReopening || isMeal || isPickup || isExam || isHosting || isCheck || Boolean(loanReturn) || parcelDay || returnBorrowed || giftDelivery || recurringVisit || weekRange || hasFollowThrough || deadline.test(description)
          || (fixedPlan.test(clause) && (action.test(description) || description !== clause));
        const positive = arranged.test(description) || action.test(after) || firm || promised;
        const promisedVisit = promised && before.trim().length >= 2 && /^\s*(?:就|再)?去[。！!\s]*$/.test(after);
        if (!yearly && (!positive || (!action.test(description) && !firm && !promisedVisit))) continue;
        if (!yearly && /^(?:周末|周[一二三四五六日天]|星期|礼拜)/.test(token) && !firm && !promised && !arranged.test(before)) continue;
        if (!yearly && isToday && !arranged.test(description) && !clockPattern.test(description) && !assistant) continue;
        const dateValue = resolveDate(token, at, yearly);
        if (dateValue == null || dateValue < currentDay) continue;
        const adjacentWeekday = after.match(/^\s*(?:周|星期|礼拜)([一二三四五六日天])/u);
        if (adjacentWeekday && /[日号]$/.test(token)
          && '日一二三四五六'[civilDate(dateValue).getDay()] !== adjacentWeekday[1].replace('天', '日')) continue;
        const timing = timeOf([after, timeOnly.test(next) ? next : '', yearly ? description : ''].join(' '), dateValue, token);
        if (isToday && timing.dueHasTime && timing.dueAt < at - 3600000) continue;
        const addContext = previous && (yearly ? /^[他她]的?生日/.test(description) : !before && /约了|约好/.test(previous));
        const dueText = (addContext ? previous + '，' + description : description).trim().slice(0, 220);
        if (result.some((item) => item.dueAt === timing.dueAt && item.dueText === dueText)) continue;
        result.push({
          ...timing, dueText, dueExpression: token, dueKind: yearly ? 'anniversary' : isReopening ? 'opening' : isRepayment ? 'repayment'
            : isVisit || recurringVisit ? 'visit-check' : isPayment ? 'payment' : isPickup || parcelDay ? 'pickup' : isExam ? 'exam'
              : isHosting ? 'visit' : isCheck ? 'condition-check' : loanReturn ? 'return' : material ? 'materials' : 'commitment',
          dueConfirmed: yearly || promised || confirmed.test(description) || firm
            || (timing.dueHasTime && !/打算|计划/.test(description)),
        });
        if (result.length === 3) return result;
      }
    }
  }
  return result;
}

export function eventSchedules(event) {
  if (Number.isInteger(event.calendarOffset) && Array.isArray(event.schedules)) return event.schedules;
  if (!Array.isArray(event.schedules) && event.dueAt > 0) return [{ dueAt: event.dueAt, dueText: event.text }];
  const offset = calendarOffset();
  const cached = legacySchedules.get(event);
  if (cached && cached.offset === offset) return cached.items;
  const items = extractSchedules(event.text, event.at, { assistant: event.kind === 'self' });
  legacySchedules.set(event, { offset, items });
  return items;
}
