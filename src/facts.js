const explicitBirthday = /(?:我的?生日|我自己的生日)\s*(?:是|在|改成|改回)?\s*(农历|阴历|公历|阳历)?\s*/u;
const ownBirthday = /我的?生日|我自己的生日|我只认(?:农历|阴历)|我(?:过|的)这个生日|我(?:是|也是)(?:农历|阴历|公历|阳历)/u;
const preferredCalendar = /(?:我(?:只认|只过|只按)|我自己那个[，,]\s*只认)\s*(农历|阴历|公历|阳历)[，,、:：\s]*/u;
const dateValue = /(?:(\d{1,2})\s*(?:月|[-/])\s*(\d{1,2})\s*[日号]?|(?:正|冬|腊|[一二三四五六七八九十]{1,3})月(?:初?[一二三四五六七八九十廿卅]{1,3})[日号]?)/u;
const correction = /(?:现在|实际|正确的|后来|已经)?\s*(?:改回|更正为|实际是|正确的是|应该是|才是)\s*/gu;
const weakClaim = /(?:好像|大概|可能|不确定|如果|要是|听说|假设|未必)/u;
const alias = '[\\p{Script=Han}a-zA-Z0-9·_-]{1,12}';
const workAlias = new RegExp(`(?:上班(?:时间|时|的时候)?|工作时)[^，。；！？\\n]{0,12}?(?:叫我|喊我|称呼我)\\s*[「“"]?(${alias})(?=[」”"\\s，。；！？!?,、]|$)`, 'u');
const offAlias = new RegExp(`(?:下了?班(?:后)?|非工作时间|周末)[^，。；！？\\n]{0,16}?(?:叫(?:回|我)?|喊(?:回|我)?|称呼我)\\s*[「“"]?(${alias})(?=[」”"\\s，。；！？!?,、]|$)`, 'u');
const cache = new WeakMap();

function birthdayDate(text, calendar) {
  const match = text.match(new RegExp(`^${dateValue.source}`, 'u'));
  if (!match) return null;
  const lunar = /农历|阴历/.test(calendar ?? '');
  const prefix = lunar ? '农历' : !match[1] ? '' : '公历';
  if (!match[1]) return prefix + match[0];
  const month = Number(match[1]), day = Number(match[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || (lunar && day > 30)) return null;
  const date = new Date(2000, month - 1, day);
  if (!lunar && date.getMonth() !== month - 1) return null;
  return `${prefix}${month}月${day}日`;
}

export function extractProfile(text) {
  const body = text.normalize('NFKC');
  const facts = {};
  if (ownBirthday.test(body)) {
    const clauses = body.split(/(?<=[。！？!?；;])|\n/u);
    for (const clause of clauses) {
      if (weakClaim.test(clause) || /[？?]|(?:吗|么|对不对|是不是)[。\s]*$/.test(clause)) continue;
      const direct = explicitBirthday.exec(clause);
      if (direct) {
        const value = birthdayDate(clause.slice(direct.index + direct[0].length), direct[1]);
        if (value) facts.birthday = value;
      }
      const preferred = preferredCalendar.exec(clause);
      if (preferred && /生日/.test(body)) {
        const value = birthdayDate(clause.slice(preferred.index + preferred[0].length), preferred[1]);
        if (value) facts.birthday = value;
      }
    }
    // A form or reminder can say both dates. Only use the explicitly corrected one.
    if (/生日[^。！？!?；;]{0,18}(?:写成|填成|写错|记错|纠正)|我(?:的|自己(?:的)?)生日/.test(body)) {
      for (const match of body.matchAll(correction)) {
        const before = body.slice(Math.max(0, match.index - 60), match.index);
        const assertion = before.split(/[。！？!?；;\n]/u).at(-1);
        if (!/生日|出生/.test(before) || weakClaim.test(assertion)) continue;
        const after = body.slice(match.index + match[0].length);
        if (/^[^。；;\n]*[？?]|^[^。；;\n]*(?:吗|么)[。\s]*$/.test(after)) continue;
        const calendar = /^(农历|阴历|公历|阳历)\s*/.exec(after);
        const value = birthdayDate(calendar ? after.slice(calendar[0].length) : after, calendar?.[1]);
        if (value) facts.birthday = value;
      }
    }
  }
  // [birthday-index] 「我是阳历4月17」「我生日是阳历4月17」这类无「生日」二字的自述
  {
    const direct = body.match(/(?:我|本人)(?:的)?(?:生日)?\s*(?:是|在|过)?\s*(阳历|公历|农历|阴历)\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/u);
    if (direct) {
      const calendar = direct[1];
      const month = Number(direct[2]);
      const day = Number(direct[3]);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        facts.birthday = `${/农历|阴历/.test(calendar) ? '农历' : '公历'}${month}月${day}日`;
      }
    }
  }
  const work = workAlias.exec(body)?.[1];
  const off = offAlias.exec(body)?.[1];
  if (work && off && work !== off && !/[?？]|(?:如果|要是)[^。！？!?]{0,18}(?:上班|下班)/.test(body)) {
    facts.address = { work, off };
  }
  return facts;
}

export function eventProfile(event) {
  if (event.who === 'self') return {};
  if (!cache.has(event)) cache.set(event, event.profile ?? extractProfile(event.text));
  return cache.get(event);
}
