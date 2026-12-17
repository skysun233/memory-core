import { civilDate } from './civil-time.js';
// date-utils.js —— 日期运算（比赛 date_key / date_math 场景）
//
// 解决问题："X 是星期几"、"距今多少天"、"农历初几"等日期计算。
// 纯 JS 实现，不装依赖。

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 时间戳 → 星期几 */
export function weekday(ts) {
  return WEEKDAYS[civilDate(ts).getDay()];
}

/** 时间戳 → "YYYY-MM-DD" */
export function dateStr(ts) {
  const d = civilDate(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 时间戳 → "YYYY年M月D日 星期X" */
export function fullDate(ts) {
  const d = civilDate(ts);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 星期${weekday(ts)}`;
}

/** 两个时间戳之间差几天 */
export function daysBetween(ts1, ts2) {
  const d1 = civilDate(ts1); d1.setHours(0, 0, 0, 0);
  const d2 = civilDate(ts2); d2.setHours(0, 0, 0, 0);
  return Math.round((d2 - d1) / 86400000);
}

/** N 天后/前的时间戳 */
export function addDays(ts, days) {
  const date = civilDate(ts);
  return date.setDate(date.getDate() + days);
}

/** Return the calendar range of an explicit reference to when something was said. */
export function historicalSpeechRange(question, now) {
  const text = String(question || '');
  if (/(?:现在|如今|目前)(?:呢|又|还|是|怎样|怎么样|叫什么|怎么说)/.test(text)) return null;
  const match = text.match(/(上(?:个)?月|上周|上星期|去年|前年)(?:的?时候)?(?:我|你|我们)?(?:跟你|和你|跟我|和我)?(?:还|曾经|好像|是不是)?(?:说|提|聊|讲|问|答应|承诺)/);
  if (!match) return null;
  const period = match[1];
  const date = civilDate(now);
  const year = date.getFullYear();
  if (period === '去年' || period === '前年') {
    const offset = period === '去年' ? 1 : 2;
    return [civilDate(year - offset, 0, 1).getTime(), civilDate(year - offset + 1, 0, 1).getTime()];
  }
  if (period.endsWith('月')) {
    const month = date.getMonth();
    return [civilDate(year, month - 1, 1).getTime(), civilDate(year, month, 1).getTime()];
  }
  const midnight = date.setHours(0, 0, 0, 0);
  const monday = addDays(midnight, -((date.getDay() + 6) % 7));
  return [addDays(monday, -7), monday];
}

/** 解析中文日期描述 → 时间戳（简化版，覆盖常见场景） */
export function parseChineseDate(text, baseTs = Date.now()) {
  const s = String(text || '');
  const base = civilDate(baseTs);

  // 今天/昨天/明天/后天/大后天
  const dayOffsets = { '大后天': 3, '后天': 2, '明天': 1, '今天': 0, '昨天': -1, '大前天': -3, '前天': -2 };
  for (const [word, offset] of Object.entries(dayOffsets)) {
    if (s.includes(word)) {
      return addDays(baseTs, offset);
    }
  }

  // X 天前 / X 天后
  const dayMatch = s.match(/(\d+)\s*天(前|后)/);
  if (dayMatch) {
    const n = Number(dayMatch[1]);
    return addDays(baseTs, dayMatch[2] === '后' ? n : -n);
  }

  // X 周前 / X 周后
  const weekMatch = s.match(/(\d+)\s*(?:周|星期|礼拜)(前|后)/);
  if (weekMatch) {
    const n = Number(weekMatch[1]) * 7;
    return addDays(baseTs, weekMatch[2] === '后' ? n : -n);
  }

  // 上周X / 这周X / 下周X
  const weekDayMatch = s.match(/(上|这|本|下)(?:周|星期|礼拜)([一二三四五六日])/);
  if (weekDayMatch) {
    const targetDay = '一二三四五六日'.indexOf(weekDayMatch[2]) + 1;
    const currentDay = base.getDay() || 7;
    let diff = targetDay - currentDay;
    if (weekDayMatch[1] === '上') diff -= 7;
    else if (weekDayMatch[1] === '下') diff += 7;
    return addDays(baseTs, diff);
  }

  const nextMonth = s.match(/下(?:个)?月\s*(\d{1,2})\s*[日号]/);
  if (nextMonth) {
    const next = civilDate(base.getFullYear(), base.getMonth() + 1, 1);
    return calendarDate(next.getFullYear(), next.getMonth() + 1, Number(nextMonth[1]));
  }

  const md = s.match(/(?:(\d{4})\s*年\s*|(去年|今年|明年)\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
  if (md) {
    const year = md[1] ? Number(md[1]) : base.getFullYear() + ({ 去年: -1, 明年: 1 }[md[2]] || 0);
    return calendarDate(year, Number(md[3]), Number(md[4]));
  }
  return null;
}

function calendarDate(year, month, day) {
  const date = civilDate(0);
  date.setFullYear(year, month - 1, day);
  date.setHours(0, 0, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date.getTime() : null;
}
/** 判断日期描述里的日期是否和某个时间戳是同一天 */
export function isSameDay(dateText, ts) {
  const parsed = parseChineseDate(dateText, ts);
  if (parsed == null) return false;
  const d1 = civilDate(parsed);
  const d2 = civilDate(ts);
  return d1.getFullYear() === d2.getFullYear()
    && d1.getMonth() === d2.getMonth()
    && d1.getDate() === d2.getDate();
}

/** 生成日期运算的答案文本 */
export function answerDateQuestion(question, candidateTs, now = Date.now()) {
  const s = String(question);

  if (/星期几|周几|礼拜几/.test(s)) {
    return `${dateStr(candidateTs)}是星期${weekday(candidateTs)}`;
  }
  if (/多少天|几天/.test(s)) {
    const days = daysBetween(candidateTs, now);
    if (days === 0) return `${dateStr(candidateTs)}就是今天`;
    return `${dateStr(candidateTs)}是 ${Math.abs(days)} 天${days > 0 ? '前' : '后'}`;
  }
  return fullDate(candidateTs);
}

