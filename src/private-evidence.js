import { tokenize } from './tokenizer.js';
import { eventSchedules } from './schedule.js';
import { fullDate, parseChineseDate } from './date-utils.js';
import { calendarOffset, withCalendarOffset } from './civil-time.js';

// Keep the person and the material detail together. A match on a date or a
// conversational phrase alone cannot identify whose story the user means.
const surnames = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦许何吕张孔曹严金魏陶姜谢邹苏潘范彭鲁马方任袁柳唐薛雷贺罗郝安常傅齐顾孟黄萧尹姚邵江林钟徐高夏蔡田杜叶程邓刘曾胡卢丁梁温侯邱董于余陆杨';
const titledName = new RegExp(`[${surnames}](?:阿姨|叔叔|师傅|老师|师父|教练|医生|经理|主任|工|姐|哥|叔|姨|总|队)`, 'u');
const relative = /孙子|孙女|外孙女?|侄女|侄子|外甥女?|女儿|儿子/;
const giftQuery = /带(?:点|些|什么|啥)|送(?:点|些|什么|啥)|买(?:点|些|什么|啥)|挑(?:个|件|点|些|什么)/;
const giftAdvice = /(?:给[他她]|顺手|顺便|最好|记得|可以|不如|要不|建议你|不妨)[^，。！？!?\n]{0,14}(?:带|送|买)(?:一|点|些|包|盒|支|瓶|副|双|条|件|本|个)/;
const personalPreference = /(?:只|特别|最|就)(?:爱|喜欢|吃|喝|用)|不(?:能吃|能喝|爱吃|喜欢)|正缺|缺一|缺个/;
const sensitive = /瞒着|保密|偷偷|悄悄|别[^，。！？!?\n]{0,8}(?:告诉|外说|让.{0,5}知道)|不想让|千万别提/;
const decision = /改(?:报|选|读|学|行|去|成|做)|决定|定下来|确定(?:了|要)|最后选|想通了/;
const topicWords = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const weak = /^(?:怎么|回事|什么|知道|又是|开始|时候|是不是|有点|这样|那里|这里|还是|那个|这个|今天|昨天|之前|三点|自己|好像|突然)$/;

function subjectFor(query) {
  if (giftQuery.test(query)) {
    const match = query.match(/(?:给|替|看望|探望)(?:我)?(爸(?:爸)?|妈(?:妈)?|爷爷|奶奶|外婆|外公|哥哥|姐姐|弟弟|妹妹)(?=带|买|送|挑|选)/);
    if (match) return { names: [match[1].replace(/爸爸|妈妈/u, (s) => s[0])], intent: 'gift' };
  }
  if (/生日|过寿|庆生/.test(query)) {
    const child = query.match(relative)?.[0];
    const adult = query.match(titledName)?.[0] || query.match(/阿姨|叔叔|同事|邻居|老师/)?.[0];
    if (child && adult) return { names: [adult, child], intent: 'birthday' };
  }
  const person = query.match(titledName)?.[0];
  if (person && /打听|追问|东问西问|嘴快|嘴碎|口风|能不能说|要不要告诉|说漏/.test(query)) {
    return { names: [person], intent: 'confidential' };
  }
  if (/(?:跟|和|陪)[^，。！？!?\n]{0,8}(?:聊|谈)|跟.{0,4}说点什么/.test(query)) {
    const child = query.match(/(?:^|[，。！？!?\s])([\p{Script=Han}]{2,3}?)(?:[他她](?:妈|爸)|的(?:妈妈|爸爸))/u)?.[1];
    if (child || person) return { names: [child || person], intent: 'decision' };
  }
  return null;
}

const patterns = { birthday: /生日|过寿|庆生/, gift: giftAdvice, confidential: sensitive, decision };
const validDetail = { birthday: /初[一二三四五六七八九十]|月.{0,4}[号日]|周[一二三四五六日]|岁/, confidential: /因为|生怕|怕|悄悄|预支|欠|借|打算|准备/, decision: decision };

const promiseQuestion = /兑现(?:我的|那个|当时的)?(?:承诺|诺言)|(?:承诺|答应|约好|说好).{0,24}(?:哪天|哪一天|几号|什么时候|什么事|什么来着)|(?:哪天|什么时候).{0,12}(?:兑现|履约)/u;
const directPromise = /(?:^|[，,；;])\s*(?:我)?(?:也|还|已经|刚才|刚刚)?(?:答应了?([\p{Script=Han}]{2,5})|(?:跟|和)([\p{Script=Han}]{2,5})(?:约好|说好)了?)(?=[，,：:])/u;
const promiseDate = /(?:下|这|本)(?:周|星期|礼拜)[一二三四五六日天]|大后天|后天|明天|今天|\d+天后|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]/gu;

function promisedDateEvidence(history, query) {
  if (!promiseQuestion.test(query)) return null;
  const candidates = [];
  for (const event of history) {
    if (event.who === 'self' || event.kind === 'question' || !/答应|约好|说好/u.test(event.text)) continue;
    for (const clause of event.text.split(/(?<=[。！？!?])|\n/u)) {
      const match = clause.match(directPromise);
      const person = match?.[1] || match?.[2];
      if (!person || !query.includes(person) || /如果|假如|要是|听说|当时|上次|去年|前几天|还记得|那天/u.test(clause.slice(0, match.index))) continue;
      const detail = clause.slice(match.index + match[0].length + 1).trim();
      if (!detail || /如果|也许|不一定|可能|能不能|要不要|[？?“”「」]/u.test(detail)) continue;
      const dates = [...detail.matchAll(promiseDate)];
      if (dates.length > 1) continue;
      if (dates.length && (dates[0].index > 14 || /不是|别在|除了|之前说的|原定/u.test(detail.slice(0, dates[0].index)))) continue;
      const expression = dates[0]?.[0];
      const agreedDay = expression && withCalendarOffset(event.calendarOffset ?? calendarOffset(), () => {
        const ts = parseChineseDate(expression.replace(/(周|星期|礼拜)天$/u, '$1日'), event.at);
        return Number.isFinite(ts) ? fullDate(ts) : null;
      });
      if (!agreedDay && !/改天|另约|没(?:有)?(?:说|定).{0,5}(?:哪天|日子|时间|日期)/u.test(detail)) continue;
      const source = clause.slice(match.index).replace(/^[，,；;]\s*/u, '');
      const excerpt = agreedDay ? `（当时约定日期：${agreedDay}）${source}` : `（当时未定日期）${source}`;
      candidates.push({ event, excerpt, person });
    }
  }
  candidates.sort((a, b) => b.event.at - a.event.at || (b.event.turn ?? 0) - (a.event.turn ?? 0));
  const best = candidates[0];
  if (!best || candidates.some((item) => item.person !== best.person)) return null;
  // If the same person later canceled or changed a plan, let broader retrieval
  // show the competing accounts instead of privileging the original promise.
  if (history.some((event) => event.who === best.event.who && event.speakerId === best.event.speakerId
    && (event.at > best.event.at || (event.at === best.event.at && event.turn > best.event.turn))
    && event.text.split(/[。！？!?\n]/u).some((sentence) => sentence.includes(best.person)
      && /取消|改期|改到|推迟|不去了|不用.{0,6}了|已经兑现/u.test(sentence)))) return null;
  const distinct = candidates.filter((item, index) => candidates.findIndex((other) => other.excerpt === item.excerpt) === index);
  if (distinct.length > 2) return null;
  return { intent: 'promise', selected: distinct };
}

const storedBundle = /(?:放|搁|摆|藏|塞)(?:在|到|进)?([\p{Script=Han}]{2,8}?)(?:上|里|旁边|下面)(?:的)?[那这](?:一)?(捆|叠|摞|束|卷|包|箱|盒)/u;
const transfer = /(?:我|后来我)(?:是)?(?:拿|用|把)([\p{Script=Han}]{2,12}?)(?:换的|换了|换成了|送给了|交给了|还给了|寄给了)/u;

function storedItemHistory(history, query) {
  const request = query.match(storedBundle);
  if (!request || !/后来|最后|去哪|去向/u.test(query)) return null;
  const [, location, classifier] = request;
  const sources = history.filter((event) => event.who !== 'self' && event.kind !== 'question');
  const placements = [];
  for (const event of sources) {
    if (!event.text.includes(location) || !event.text.includes(classifier)) continue;
    for (const sentence of event.text.split(/(?<=[。！？!?])|\n/u)) {
      if (!sentence.includes(location) || !sentence.includes(classifier)
        || !new RegExp('(?:放|搁|摆|藏|塞)[^，。！？!?]{0,8}' + location + '(?:上|里|旁边|下面)(?:了|，|。|$)').test(sentence)
        || /[？?]|打算|准备|明天|要不|如果|记得把|要把/u.test(sentence)) continue;
      placements.push({ event, excerpt: sentence.trim() });
    }
  }
  if (!placements.length || new Set(placements.map((p) => p.excerpt)).size !== 1) return null;
  const placed = placements.sort((a, b) => a.event.at - b.event.at)[0];
  const receipts = [];
  for (const event of sources) {
    if (event.at < placed.event.at || event.who !== placed.event.who || event.speakerId !== placed.event.speakerId) continue;
    for (const sentence of event.text.split(/(?<=[。！？!?])|\n/u)) {
      const object = sentence.match(transfer)?.[1];
      if (!object || /如果|要是|听说|打算|[？?]/u.test(sentence) || !placed.event.text.includes(object)
        || !placed.excerpt.includes(object.replace(/^(?:那些|这些|那件|这件|旧|新)/u, ''))) continue;
      const position = event.text.indexOf(sentence);
      const before = event.text.slice(Math.max(0, position - 145), position).trim();
      const preceding = before.split(/\n+/u).at(-1) || '';
      const names = (preceding + sentence).match(new RegExp(titledName.source + '|[老小][' + surnames + ']', 'gu')) || [];
      const placedAt = placed.event.text.indexOf(placed.excerpt);
      const placedContext = placed.event.text.slice(Math.max(0, placedAt - 160), placedAt + placed.excerpt.length);
      if (!names.some((name) => placedContext.includes(name))) continue;
      const related = names.some((name) => preceding.includes(name) && placedContext.includes(name));
      receipts.push({ event, excerpt: (related ? preceding.slice(-108) + ' ' : '') + event.text.slice(position, position + 120).split('\n')[0] });
    }
  }
  if (new Set(receipts.map((r) => r.excerpt)).size > 1) return null;
  return receipts.length ? { intent: 'transfer', selected: [placed, receipts[0]] } : null;
}

export function personalEvidence(history, query) {
  const promise = promisedDateEvidence(history, query);
  if (promise) return promise;
  const item = storedItemHistory(history, query);
  if (item) return item;
  const subject = subjectFor(query);
  if (!subject) return null;
  const { names, intent } = subject;
  const found = [];
  for (const event of history) {
    if (event.who === 'self' && intent !== 'gift') continue;
    const text = event.text;
    if (!names.every((name) => text.includes(name))) continue;
    const paragraphs = text.split(/\n+/u);
    for (const [position, paragraph] of paragraphs.entries()) {
      const preceding = paragraphs[position - 1] || '';
      const giftContinuation = intent === 'gift' && giftAdvice.test(paragraph)
        && names.every((name) => preceding.includes(name)) && /(?:你下次去|顺手给[他她]|给[他她]带)/.test(paragraph)
        && !/(?:我|你)(?:的)?(?:妹|姐|妈|爸|哥|弟|朋友|同事)/.test(paragraph);
      if (!giftContinuation && !names.every((name) => paragraph.includes(name))) continue;
      let index = paragraph.search(patterns[intent]);
      if (index < 0 && intent === 'gift') index = paragraph.search(personalPreference);
      if (index < 0 || intent === 'gift' && /[?？]/.test(paragraph.slice(index, index + 38))) continue;
      const location = Math.max(0, index - 74);
      const excerpt = paragraph.slice(location, location + 175);
      if (!giftContinuation && !names.every((name) => excerpt.includes(name))) continue;
      if (intent === 'gift' && !giftAdvice.test(excerpt)
        && !names.some((name) => new RegExp(name + '[^，。！？!?]{0,8}(?:只|特别|最|就)(?:爱|喜欢|吃|喝|用)').test(excerpt))) continue;
      const score = intent === 'gift' ? (giftAdvice.test(excerpt) ? 3 : 1)
        : 1 + Number(validDetail[intent].test(excerpt)) + Number(intent === 'confidential' && /瞒着|生怕|悄悄/.test(excerpt));
      found.push({ event, excerpt, score });
    }
  }
  found.sort((a, b) => b.score - a.score || b.event.at - a.event.at || (b.event.turn ?? 0) - (a.event.turn ?? 0));
  const used = new Set();
  const selected = found.filter(({ event }) => {
    const key = event.turn ?? event.id;
    if (used.has(key)) return false;
    used.add(key);
    return true;
  }).slice(0, intent === 'decision' || intent === 'gift' ? 1 : 3);
  const first = selected[0];
  if (intent === 'gift' && first?.event.who === 'self' && first.event.turn != null) {
    const account = history.find((item) => item.who !== 'self' && item.turn === first.event.turn
      && names.every((name) => item.text.includes(name)));
    if (account) selected.unshift({ event: account, excerpt: account.text.slice(0, 175) });
  }
  return selected.length ? { intent, selected } : null;
}

export function linkedBookContext(event, limit) {
  const excerpt = event.excerpt ?? event.text;
  if (!/(?:那本|这本|这书|那书|她借|他借)/.test(excerpt) || !/借|拿回来|拿去看|还书/.test(excerpt)
    || /《[^》]+》/.test(excerpt)) return excerpt;
  const fragment = excerpt.replace(/^…|…$/g, '');
  const matchAt = event.text.indexOf(fragment);
  if (matchAt < 0) return excerpt;
  const before = event.text.slice(0, matchAt);
  const titles = [...new Set(before.match(/《[^《》\n]{1,32}》/g) || [])];
  if (titles.length !== 1) return excerpt;
  const paragraphs = before.split(/\n+/u).filter(Boolean);
  const arrival = paragraphs.slice(-3).reverse().map((part) =>
    part.match(/(?:^|[，。！？!?])(?:后来|然后|随后|到了)?(?:上午|中午|下午|傍晚|晚上)?[\p{Script=Han}]{2,4}来(?:电话|串门|作客|做客|看我)/u)?.[0]
  ).find(Boolean);
  const prefix = [titles[0], arrival?.replace(/^[，。！？!?]/, '')].filter(Boolean).join('…') + '…';
  return (prefix + fragment).slice(0, limit);
}

// A correction can be a reply with no topic nouns. Pair it only with a
// nearby, strongly matching turn from the very same exchange.
export function correctedExplanation(history, query) {
  if (!/怎么回事|什么原因|为啥|为什么|怎么(?:又|老是|总是)/.test(query)) return null;
  const terms = [...new Set([...topicWords.segment(query)].filter(({ segment, isWordLike }) =>
    isWordLike && /^[\p{Script=Han}]{2,}$/u.test(segment) && !weak.test(segment)).map(({ segment }) => segment))];
  if (terms.length < 2) return null;
  const events = history.filter((item) => item.who !== 'self').sort((a, b) => a.at - b.at || (a.turn ?? 0) - (b.turn ?? 0));
  const negation = /(?:跟|和|与)[^，。！？!?\n]{1,12}(?:没(?:有)?关系|无关)|并非|不是因为/;
  for (let i = events.length - 1; i >= 0; i--) {
    const correction = events[i];
    if (!negation.test(correction.text) || correction.text.length > 230 || /[？?]/.test(correction.text)) continue;
    for (let j = i; j >= 0 && j >= i - 2; j--) {
      const anchor = events[j];
      if (correction.at - anchor.at > 12 * 60000 || correction.speakerId !== anchor.speakerId) break;
      if (terms.filter((term) => anchor.text.includes(term)).length < Math.max(2, Math.ceil(terms.length * .45))) continue;
      return { correction, anchor };
    }
  }
  return null;
}

// A quoted quantity or date can itself be the mistaken part of the question.
// Use the person and topic to identify their correction independently of it.
// [revise-oral] 口语纠正的高频形态，旧正则一个都不认：
//   ① 「不对，不是八斤半，是九斤二」（否定旧值 + 给新值）← 最常见
//   ② 「说错了，是九斤二」③ 「我记错了，应该是九斤二」
//   旧版只认「说错了」这种不带新值的写法，以及「更正为/应改为」这种书面语。
const revised = /(?:说|记|写|算|填|看)(?:错|岔|反|混)了|更正(?:一下|为|了)|应改为|改成了|以.{1,14}为准|(?:不对|不准确|弄错|搞错)[^。！？!?]{0,14}(?:不是|并不是)|(?:不是|并不是)[^。！？!?]{1,20}(?:是|改为|应为)/u;
const scalar = /(?:[\d零〇两一二三四五六七八九十百千万.点]+|多少|几)\s*(小时|分钟|公斤|厘米|毫米|毫升|千米|公里|元|块|斤|米|升|度|岁|页|号|日|点)/gu;
const calendarValue = /(?:\d|[一二三四五六七八九十])(?:月|[日号]|点)|初[一二三四五六七八九十]|周[一二三四五六日天]/u;
const relativeName = /我(?:爷爷|奶奶|外公|外婆|姥姥|姥爷|爸爸|妈妈|哥哥|姐姐|弟弟|妹妹|爸|妈|姐|哥|弟|妹)/u;
const vagueTopic = /^(?:之前|以前|到底|多少|什么|那个|这个|现在|帮我|帮忙|已经|是不是|写个|日期|日子|来着|记得|提醒|大家|当时|说过|原来|后来|记错|说错|说岔|更正|应该|一下|好像|是不是)$/u;

export function personalScalarCorrection(history, query) {
  const ownerPattern = new RegExp(titledName.source + '|' + relativeName.source, 'gu');
  const owners = [...new Set(query.match(ownerPattern) || [])];
  if (owners.length !== 1) return null;
  const owner = owners[0];
  if (relative.test(query) || new RegExp(owner + '的?(?:爱人|丈夫|妻子|父亲|母亲|家人|孩子)').test(query)) return null;
  const ownedTopic = query.split(owner)[1]?.match(/^的([\p{Script=Han}]{2,8}?)(?=是|有|要|从|改|到|在|为|多少|几|哪|到底|[，。？！!?])/u)?.[1];
  const units = new Set([...query.matchAll(scalar)].map((match) => match[1]));
  const dateQuery = /哪天|哪一天|几号|几月|日期|日子|生日|什么时候|时间/u.test(query);
  if (!units.size && !dateQuery) return null;
  const words = [...new Set([...tokenize(query, 50), ...[...topicWords.segment(query)].filter((p) => p.isWordLike).map((p) => p.segment)])]
    .filter((term) => term.length >= 2 && !owner.includes(term) && !term.includes(owner) && !vagueTopic.test(term)
      && !/^[我你他她的是几个有说]|[了的是过]|[\d零〇两一二三四五六七八九十百千万]/u.test(term));
  if (ownedTopic) words.push(ownedTopic);
  let best = null;
  for (const event of history) {
    if (event.who === 'self' || !event.text.includes(owner) || !revised.test(event.text)) continue;
    for (const paragraph of event.text.split(/\n+/u)) {
      for (const correction of paragraph.matchAll(new RegExp(revised, 'gu'))) {
        const start = Math.max(0, correction.index - 88);
        const excerpt = paragraph.slice(start, start + 175);
        if (!excerpt.includes(owner) || (ownedTopic && !excerpt.includes(ownedTopic))
          || (excerpt.match(ownerPattern) || []).some((name) => name !== owner)
          || relative.test(excerpt) || !words.some((word) => excerpt.includes(word))
          || /[？?]|如果|假设|可能|记不清/u.test(excerpt)) continue;
        const sameUnit = [...excerpt.matchAll(scalar)].some((m) => units.has(m[1]));
        if (!sameUnit && !(dateQuery && calendarValue.test(excerpt))) continue;
        if (!best || event.at > best.event.at || (event.at === best.event.at && event.turn > best.event.turn)) best = { event, excerpt };
      }
    }
  }
  return best;
}

const birthdayPersonless = /^(?:我|你|她|他|大家|别人|谁|那天|今年|往年|时候|自己|当时|已经|以前|生日)$/u;
const calendarType = /公历|阳历|农历|阴历/u;

export function namedBirthdayRecord(history, query) {
  const before = query.match(/^([^。！？!?\n]{2,65}?)生日/u)?.[1];
  const requested = query.match(calendarType)?.[0];
  if (!before || !requested || !/几号|几月|哪天|日期|什么日子|星期几|周几/u.test(query)) return null;
  const subject = before.split(/问起|问到|问|提到|说起|想确认|想知道|查一下|查查|[，。？！\s]/u).at(-1).replace(/的$/u, '');
  const person = subject.match(titledName)?.[0] || (/^[\p{Script=Han}]{2,5}$/u.test(subject) ? subject : null);
  if (!person || person.length < 2 || person.length > 8 || birthdayPersonless.test(person)) return null;
  const records = [];
  for (const event of history) {
    if (event.who === 'self' || !event.text.includes(person) || event.kind === 'question') continue;
    for (const schedule of eventSchedules(event)) {
      if (schedule.dueKind !== 'anniversary' || !schedule.dueConfirmed) continue;
      const source = schedule.dueText;
      const date = schedule.dueExpression;
      const antecedent = source.slice(0, source.indexOf(date)).split(/[。！？!?，、；\n]/u).at(-1);
      if (!antecedent?.includes(person) || !/生日|生辰|满[一二三四五六七八九十百0-9]+岁/u.test(source)) continue;
      const lunar = /农历|阴历|闰|正月|冬月|腊月/u.test(date);
      if (/农历|阴历/u.test(requested) && !lunar) continue;
      records.push({ event, schedule, date, lunar });
    }
  }
  records.sort((a, b) => b.event.at - a.event.at || (b.event.turn ?? 0) - (a.event.turn ?? 0));
  return records[0] ?? null;
}

const priceClaim = /(?:标价|定价|售价|卖|牌子上写(?:着)?)([零〇一二两三四五六七八九十百千万0-9.]{2,12})(?:元|块(?:钱)?)?/u;
const quotedItem = /[这那](?:一)?(?:支|件|个|本|双|副|把|台|辆|块|朵|瓶|盏|只)([\p{Script=Han}]{1,8}?)(?=标价|定价|售价|卖|牌子上写)/u;

export function recordedItemPrice(history, query) {
  const claim = query.match(priceClaim);
  const item = query.match(quotedItem)?.[1];
  if (!claim || !item || !/攒|预算|划算|贵不贵|买得起|差多少|够不够|多少钱/u.test(query)
    || /新(?:标价|售价|价格)|(?:刚才|刚刚|今天)(?:看到|问到|确认)|改价|涨价了|降价了/u.test(query)) return null;
  const recorded = history.filter((event) => event.who !== 'self' && event.kind !== 'question' && event.text.includes(item))
    .sort((a, b) => b.at - a.at || (b.turn ?? 0) - (a.turn ?? 0));
  for (const event of recorded) {
    const paragraph = event.text.split(/(?<=[。！？!?])|\n/u).find((part) => part.includes(item)
      && priceClaim.test(part) && !/如果|假如|要是|听说|估计|猜|[？?]/u.test(part));
    if (!paragraph) continue;
    const start = event.text.indexOf(paragraph);
    return { event, excerpt: event.text.slice(start, start + 175).trim() };
  }
  return null;
}

const repairPrompt = /拉不动|转不动|有点涩|卡(?:顿|住|了)|松动|坏了|漏水|漏气|修一修|要(?:带|备)什么|去看看|修(?:过|好了|完了)/u;
const repairVerb = /修|换|拆|换上|装回|配(?:了|上)|弄好|装好/u;
const wear = /损坏|坏了|拉不动|锈|涩|换|松动|漏水|断了|磨损|老化|卡住|失灵|潮气/u;
const otherRepair = /邻居|隔壁|楼下|同事|她家|他家|顺手去/u;
const repairCommon = /^(?:老太太|最近|顺手|周末|过年|办法|准备|什么|东西|备一备|阳台|客厅|阳台上|我家|我们|我的|看到|看看|不动|有点|她家|拉不动|卡住|好像|对了|上次|时候)$/u;
const repairAmount = /[\d零〇一二两三四五六七八九十百千]+(?:块钱|元|分钟|个钟头|小时)|半个?(?:钟头|小时)/u;

export function priorRepair(history, query) {
  if (!repairPrompt.test(query) || !/修|过来看|去看看|帮.{0,8}看看|去.{0,8}处理|备.{0,6}东西/u.test(query)) return null;
  const words = [...topicWords.segment(query)].filter(({ isWordLike }) => isWordLike);
  const compounds = words.flatMap(({ segment, index }, position) => {
    const next = words[position + 1];
    return segment.length === 1 && next?.segment.length === 1 && next.index === index + 1
      && !/[们我你的在和就又也了它她他家说]/u.test(segment + next.segment) ? [segment + next.segment] : [];
  });
  const terms = [...new Set([...words.map(({ segment }) => segment), ...compounds]
    .filter((word) => /^[\p{Script=Han}]{2,8}$/u.test(word) && !repairCommon.test(word) && !otherRepair.test(word)))];
  const possibilities = [];
  for (const event of history) {
    if (event.who === 'self' || event.kind === 'question' || !repairAmount.test(event.text)) continue;
    const paragraphs = event.text.split(/\n+/u).map((text) => text.trim()).filter(Boolean);
    for (const [position, paragraph] of paragraphs.entries()) {
      const objects = terms.filter((word) => paragraph.includes(word));
      if (!objects.length || !wear.test(paragraph)) continue;
      const work = paragraphs.slice(position, position + 2).join('。');
      if (!repairVerb.test(work) || !repairAmount.test(work) || !/修好了|弄好|换上|装好|顺顺当当|顺溜|已经换/u.test(work)) continue;
      const object = objects.reduce((a, b) => a.length >= b.length ? a : b);
      const subjectTime = paragraph.indexOf(object);
      const lead = paragraph.slice(Math.max(0, subjectTime - 25), subjectTime + 85);
      const workPieces = work.split(/[。！？，,]/u).filter((part) => repairAmount.test(part));
      const diagnosis = paragraphs.slice(position, position + 6).join('。').split(/[。！？，,]/u)
        .find((part) => /(?:原因|潮气|受潮|老化|磨损|没上油|发涩)/u.test(part) && /锈|装|修|轴|螺丝|裂|涂|部件/u.test(part));
      const excerpt = [lead, ...workPieces.slice(0, 3), diagnosis].filter(Boolean).join(' · ');
      possibilities.push({ event, excerpt, rank: object.length + Number(Boolean(diagnosis)) + workPieces.length });
    }
  }
  possibilities.sort((a, b) => b.rank - a.rank || b.event.at - a.event.at);
  const best = possibilities[0];
  return best ? { ...best, other: otherRepair.test(query) } : null;
}
