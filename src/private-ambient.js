import { civilDate } from './civil-time.js';
import { addDays } from './date-utils.js';
import { KIND } from './store.js';

const foodRequest = /(?:推荐|推荐下|推|找|挑|选|想去|去哪)[^，。！？!?\n]{0,16}(?:家(?:店|餐馆|馆子)|饭店|餐馆|馆子|面馆|小吃店|吃饭的地方)|(?:有|哪)(?:啥|什么|家)[^，。！？!?\n]{0,9}(?:饭馆|餐馆|好吃)|点(?:什么|啥)菜/u;
const outOfTownRequest = /(?:就想|打算|准备|指定|特地|必须)(?:去|到)[^，。！？!?\n]{2,14}(?:那边|市区|外地|远一点)|(?:不必|不用|不需要|别再)(?:只|非要)[^，。！？!?\n]{0,18}(?:附近|周边|这边)|这次[^，。！？!?\n]{0,8}(?:可以|想)去远一点/u;
const place = /(?:只考虑|只推荐|只看|只在|就选|就找|就|尽量在)[「“]?([\p{Script=Han}0-9]{2,12}?)[」”]?(?:附近|周边|这片|一带|这一带)/u;
const locality = /给我(?:推|推荐|找)|不要(?:推|推荐|找)|别(?:给我)?(?:推|推荐|找)|我(?:自己)?(?:想|希望|只想|只去|只在|不去|不想去)|(?:饭店|餐馆|饭馆|面馆|馆子|吃的店)[^。！？!?\n]{0,8}(?:都只|最好|只在|就选)/u;
const releaseLocation = /^(?:我)?(?:搬走了|搬了家|换了住处|搬到.{1,14}了)|(?:以后|现在|这几天)[^。！？!?\n]{0,10}(?:不用|不必|不再|可以不用)[^。！？!?\n]{0,12}(?:附近|周边|太远)|(?:以后|现在)[^。！？!?\n]{0,10}(?:远一点也可以|远点也行|远些也行)/u;
const diet = /^(?:对了[，,\s]*)?我(?:现在|平时|一向|以后|向来)?(?:不吃|不爱吃|不能吃|忌口|只吃|最爱吃|最喜欢吃|喜欢吃|更爱吃|爱吃|口味偏|口味比较)[^，。！？!?\n]{1,22}[。！!]?$/u;
const selfFoodChoice = /想(?:点|吃|试)|帮我|我选|我点|我(?:的|平时)?(?:胃口|口味|忌口)|给我/u;
const otherPerson = /(?:给|帮|替)(?:朋友|同事|孩子|小孩|邻居|她|他|爸|妈)[^。！？!?\n]{0,12}(?:挑|选|推荐|买|点|找)/u;
const unknown = /如果|假如|假设|要是|可能|说不准|听说|有人说|转述|是不是|要不要|[？?]/u;
const ingredient = /香菜|葱|蒜|辣|花生|海鲜|贝类|鱼|肉|豆|坚果|乳糖|奶|蛋|麸质|甜|清淡|咸|油|素|生冷/u;
const userEvidence = (event) => event.who !== 'self' && event.kind !== KIND.QUESTION;
const orderNewest = (a, b) => b.at - a.at || (b.turn ?? 0) - (a.turn ?? 0);

function relativeExpiration(text, at) {
  if (/(?:这一个月|接下来一个月|未来一个月|这一个月里)/u.test(text)) return addDays(at, 30);
  if (/(?:这一周|这一个星期|接下来一周|接下来一个星期|未来一周)/u.test(text)) return addDays(at, 7);
  if (/(?:本月|这个月|这月)/u.test(text)) {
    const d = civilDate(at);
    return civilDate(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  }
  const duration = text.match(/(?:接下来|之后|未来|这)(\d{1,2})\s*(天|周)/u);
  return duration ? addDays(at, Number(duration[1]) * (duration[2] === '周' ? 7 : 1)) : Infinity;
}

/** Apply first-person, current constraints to a related decision in private chat. */
export function relatedFoodPreferences(history, query, now) {
  const restaurants = foodRequest.test(query);
  const personalFood = /吃什么|吃啥|点什么|点啥|推荐[^，。！？!?\n]{0,10}(?:菜|口味)|挑[^，。！？!?\n]{0,8}(?:吃的|菜)|想吃点[^，。！？!?\n]{1,18}怎么选/u.test(query);
  if ((!restaurants && !personalFood) || otherPerson.test(query)) return [];
  const data = history.filter(userEvidence).sort(orderNewest);
  let locationOpen = restaurants && !outOfTownRequest.test(query);
  let tasteOpen = selfFoodChoice.test(query) || personalFood;
  const matches = [];
  for (const event of data) {
    if (!locationOpen && !tasteOpen) break;
    if (locationOpen && releaseLocation.test(event.text)) locationOpen = false;
    const clauses = event.text.split(/(?<=[。！？!?])|\n/u).map((part) => part.trim());
    for (const excerpt of clauses) {
      if (unknown.test(excerpt)) continue;
      if (locationOpen && locality.test(excerpt) && place.test(excerpt)
        && /推|店|馆子|吃饭|餐厅|下馆子/u.test(excerpt)) {
        // Once the latest instruction is expired, do not fall back to an older location.
        locationOpen = false;
        if (now < relativeExpiration(excerpt, event.at)) matches.push({ event, excerpt, kind: 'locality' });
      }
      if (tasteOpen && diet.test(excerpt) && ingredient.test(excerpt)
        && (!ingredient.test(query) || [...query.matchAll(new RegExp(ingredient, 'gu'))].some(([word]) => excerpt.includes(word)))) {
        tasteOpen = false;
        matches.push({ event, excerpt, kind: 'taste' });
      }
    }
  }
  return matches.sort((a, b) => Number(b.kind === 'locality') - Number(a.kind === 'locality'));
}

const cooking = /(?:想|打算|准备|马上|一会儿|不如|我)(?:做|弄|炒|煮|蒸|烤)|(?:自己|怎么|先|再)(?:做|炒|煮|蒸|烤)|下锅|锅里|食材|刚(?:蒸|煮)好/u;
const cookingFamily = /炒饭|炒面|面条|煎蛋|饺子|馄饨|包子|馒头|煮粥|烤肉|焖饭|沙拉|炖汤|面包|蛋糕|锅贴|煮面/u;
const lesson = /后来才知道|这才知道|学会了|弄明白了|吸取教训|后来看了(?:教程|做法)|下次(?:记得|应该|得|要)|诀窍是|试过几次/u;
const error = /做砸了|糊了|煮坏了|烧焦|炒成了?|煮成了?|烤焦|不熟|太咸|太硬|失败了|翻车/u;
const negativeTask = /(?:给|帮)(?:爸|妈|朋友|同事|小孩|孩子|客人)[^。！？!?\n]{0,12}(?:做饭|做菜)|不想做|没有要做/u;

/** Only recall a technique if the user's own earlier trial concerned the same dish family. */
export function priorCookingTrial(history, query) {
  const dish = query.match(cookingFamily)?.[0];
  if (!dish || !cooking.test(query) || negativeTask.test(query)) return [];
  const source = history.filter((event) => userEvidence(event) && event.text.includes(dish)).sort(orderNewest);
  const material = source.flatMap((event) => event.text.split(/(?<=[。！？!?])|\n/u)
    .filter((excerpt) => excerpt.includes(dish) && !unknown.test(excerpt)).map((excerpt) => ({ event, excerpt })));
  const corrected = material.find(({ excerpt }) => lesson.test(excerpt) && /我|我当时|上次/u.test(excerpt));
  if (!corrected) return [];
  const previous = material.find(({ event, excerpt }) => event.at < corrected.event.at && error.test(excerpt)
    && /我|做了(?:个|份|碗)|做饭|自己/u.test(excerpt));
  return previous ? [corrected, previous] : [corrected];
}

const relatives = /姥姥|外婆|姥爷|外公|奶奶|爷爷|妈妈|老妈|妈|爸爸|老爸|爸/u;
const relativeCircle = {
  姥姥: ['姥姥', '外婆'], 外婆: ['姥姥', '外婆'], 姥爷: ['姥爷', '外公'], 外公: ['姥爷', '外公'],
  奶奶: ['奶奶'], 爷爷: ['爷爷'], 妈妈: ['妈妈', '老妈', '妈', '外婆', '姥姥', '外公', '姥爷'],
  爸爸: ['爸爸', '老爸', '爸', '爷爷', '奶奶'],
};
const familyCall = /(?:回家|回去|回老家|回一趟|回趟家)/u;
const familyParcel = /([\p{Script=Han}]{2,15}?)(?:给|替)(?:你|我)(?:先|还)?留着[，,\s]*(?:等(?:我|你))?(?:回[来去]|回家)(?:了再|就)?(?:拿|取)/u;
const itemWords = new Intl.Segmenter('zh-CN', { granularity: 'word' });

export function pendingFamilyPickup(history, query, now) {
  if (!familyCall.test(query) || !/要不要|让我|叫我|打算|想回|回不回|准备回/u.test(query)
    || /不(?:想|愿意)回|别再提|是她家还是我家/u.test(query)) return null;
  const named = query.match(relatives)?.[0];
  if (!named) return null;
  const circle = relativeCircle[named] || relativeCircle[named.endsWith('妈') ? '妈妈' : '爸爸'];
  const candidates = history.filter((event) => userEvidence(event) && now - event.at < 45 * 86400000).sort(orderNewest);
  for (const event of candidates) {
    for (const excerpt of event.text.split(/(?<=[。！？!?])|\n/u)) {
      const people = [...new Set(excerpt.match(new RegExp(relatives, 'gu')) ?? [])];
      const [relative] = people;
      const parcel = excerpt.match(familyParcel);
      if (people.length !== 1 || !circle.includes(relative) || !parcel
        || !/说|跟我讲|问我|喊|发.{0,8}消息/u.test(excerpt) || unknown.test(excerpt)) continue;
      const description = parcel[1].split(/说|喊|告诉我/u).at(-1).replace(/^(?:把|那份|那包)/u, '');
      const words = [...itemWords.segment(description)].filter(({ isWordLike }) => isWordLike);
      const last = words.at(-1)?.segment;
      const tail = last?.length === 1 ? words.slice(-2).map(({ segment }) => segment).join('') : last;
      if (description.length < 2 || candidates.some((later) => later.at > event.at
        && (later.text.includes(description) || tail && later.text.includes(tail))
        && /拿回来了|已经拿|已收到|拿到了|收到了|不用拿|吃完了/u.test(later.text)
        && !/还没拿|没收到|没拿到|如果|要是|[？?]/u.test(later.text))) continue;
      return { event, excerpt };
    }
  }
  return null;
}
