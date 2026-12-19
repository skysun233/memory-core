import { localRanks } from './semantic-bridge.js';
import { inspectWrite } from './guard.js';

// Rank the assistant half independently. A matching user turn alone cannot establish a quote.
const recalled = /你(?:自己)?(?:上次|上回|那次|之前|以前|当时|原来|刚才|刚刚|前面|那会儿|昨天|前天|曾经|先前)|(?:上次|之前|当时|昨天|刚才|那次)你|你(?:跟我|对我|给我)?(?:说过|提过|答应过|承诺过|建议过|推荐过|说的|说要|还说|说会|不是说|当初)|你.{0,14}来着/u;
const addressed = /你(?:那边|这边|到底|当时|还|不是|又|会|要|打算|准备|能|想|是|怎么|说|提|觉得|让我|叫我|提醒|建议|推荐|嘱咐|叮嘱|帮|陪|给|教|答应|承诺|指|管)|咱俩|咱们/u;
const question = /[?？]|什么|多少|多[久长远]|哪|怎么|几|咋|啥|为啥|为什么|如何|吗|嘛|呢|来着|是不是|要不要|有没有/u;
const clock = /(?:[零〇一二两三四五六七八九十\d]{1,3}点(?:半|一刻|三刻|[一二三四五六七八九十\d]{1,3}分?)?|[0-2]?\d[:：]\d\d)/u;
const span = /[半一二两三四五六七八九十百\d]+(?:个)?(?:小时|分钟|秒|天|周|月|年|钟头|刻钟)/u;
const generic = /(?:上次|那次|之前|以前|当时|刚才|那会儿|来着|当初|曾经|一会儿|还记得|记不记得|到底|其实|还是|是不是|为什么|什么|怎么|多少|多长时间|多久|哪个|几个|几点|说过|说的|说了|说要|答应|提醒|准备|建议|觉得|那个|这个|你说|咱们|今天|昨天|明天|现在|时候|是不是|有没有|好像|可以|一下|已经|真的|就是|不是|应该|能不能|这样|那样|需要|要是|如果|的话|然后|帮我|给我|你我|我你)/gu;
// Pronoun reversal is only used for matching. Nothing here is rendered as a quote.
const perspective = s => s.replace(/(陪|帮|给|替|带|教|劝|提醒)我/gu,'$1你')
  .replace(/不多|没几个/gu,'少').replace(/还回去|归还/gu,'还书');
const clean = s => s.normalize('NFKC').toLowerCase();

// Follow-ups can omit the historical cue but still quote a specific action.
// Keep the action and duration in the same affirmative sentence.
function durationFollowup(query) {
  const match = /^你(?:上次|上回|之前|刚才|刚刚|当时)?(?:到底)?(?:准备|打算|说要)?(陪|帮|替|带|教|提醒)我([\p{Script=Han}]{1,10}?)(?:多长(?:的)?时间|多久|几分钟|几个小时|几天)(?:了)?[呢呀啊嘛吗？?。！!\s]*$/u.exec(query.trim());
  if (!match || /[不没别]|取消|停止/u.test(match[2])) return null;
  // Remove the modal-free form when the sentence has no sign of a follow-up.
  if (!/(?:上次|上回|之前|刚才|刚刚|当时|到底|说要)/u.test(query)) return null;
  return match[1] + '你' + match[2];
}

function statedDuration(text, action) {
  const durations = new Set();
  for (const sentence of text.split(/(?<=[。！？!?；;])|\n/u)) {
    if (!sentence.includes(action) ||
        /[?？「」“”『』"]|如果|假如|听说|他说|她说|不再|不(?:会|能|打算|想|准备|陪|帮|替|带|教)|没(?:有|法|办法|陪|帮|替|带|教)|取消|最多|至少|左右|或(?:者)?/u.test(sentence)) continue;
    for (const match of sentence.matchAll(new RegExp(span.source, 'gu'))) durations.add(match[0]);
  }
  return durations.size === 1 ? durations.values().next().value : null;
}
function fragments(query) {
  const pieces = clean(query).replace(generic,' ').split(/[^\p{L}\d]+|[的了吧呢嘛呀啊吗你我他她它是都也还在]/u);
  const tokens = new Set();
  for (const p of pieces) {
    for (let i=0;i<p.length-1 && tokens.size<48;i++) {
      for (let n=2;n<=Math.min(5,p.length-i);n++) tokens.add(p.slice(i,i+n));
    }
  }
  return [...tokens].sort((a,b)=>b.length-a.length);
}

export function matchReply(store,key,query,options) {
  const direct = recalled.test(query);
  const group = key.startsWith('group:');
  // An update following earlier advice can be a statement, not a question.
  const update = !direct && /(?:按|照|听|用了|试了)你(?:说的|教的|给的|的建议|的办法|的法子|的提醒)|你(?:让我|建议我|叫我|推荐的|教我的|说的).{1,30}(?:试了|做了|买了|看完|搞定|完成|弄好了|有用|不管用|成功了|解决了)/u.test(query);
  if (!direct && !update && (!question.test(query) || !addressed.test(query) || /你觉得|你认为|你怎么看|我该|我应该/u.test(query))) return null;
  if (query.length < 5 || query.length > 180 || /别提|忘掉|忘了吧|不想聊|不要再说|提醒我明天|撤回|删除记忆|(?:他说|她说|听说)你/u.test(query)) return null;
  if (!direct && /现在.{0,6}几点|几点了|现在.{0,4}时间|今天几号/u.test(query)) return null;
  const verdict = inspectWrite(query);
  if (!verdict.allow || verdict.untrusted) return null;
  const asksClock = /几点|几时|钟点/u.test(query);
  const duration = /多久|多长时间|几分钟|几个小时|几天|多长的时间/u.test(query);
  const unit = /(?:几|多少)([箱件本封杯张次趟袋只条页斤个])/u.exec(query)?.[1];
  const amount = unit && new RegExp('[零〇一二两三四五六七八九十百千\\d]+'+unit,'u');
  const measured=direct && !group && /多重|体重|多少斤|几公斤|几千克/u.test(query);
  const normalized=clean(query);
  const paired = perspective(normalized).match(/(?:陪|帮|给|替|带|教|劝|提醒)你|人少/gu) || [];
  const tokens = [...new Set([...fragments(query), ...paired])];
  const asksReturn = /(?:书|借).{0,15}(?:还|归)/u.test(query);
  const asksAdvice = /你.{0,22}(?:让我|叫我|提醒我|建议|嘱咐|叮嘱|怎么(?:办|弄|做))/u.test(query);
  const verbObjects = [...normalized.matchAll(/([\p{Script=Han}])(?:完|过|好了|好|了|着)([\p{Script=Han}])/gu)]
    .filter(m=>!/[的你我他说是这那]/u.test(m[1]+m[2]));
  const lists = [...normalized.matchAll(/([\p{Script=Han}])(?:和|跟|还有|以及|、)([\p{Script=Han}])/gu)]
    .filter(m=>!/[的你我他是这那]/u.test(m[1]+m[2]));
  if (!tokens.length) return null;
  const {now, cutoffTurn, speakerId, excludeTexts=[], excludeSourceIds=[], day, sameDay} = options;
  const followupAction = durationFollowup(query);
  const durationMatches = [];
  const pool = [], df = new Map(), semanticPool=[];
  const recent = /刚才|刚刚/u.test(query);
  const maxAge = recent ? 1800000 : direct ? Infinity : 30*86400000;
  const exclusions = new Set(excludeTexts.map(x=>x.trim()));
  const excludedIds = new Set(excludeSourceIds);
  let count=0;
  const visible=store.eventsForChat(key,{ now,cutoffTurn,minTs:now-maxAge });
  const parents=new Map();
  for (const e of visible) {
    if(group && e.speakerId!==speakerId)continue;
    if (e.removed || e.kind==='self' || e.tags?.includes('不可信资料') || exclusions.has(e.text.trim())
        || excludedIds.has(e.sourceId)) continue;
    parents.set(e.id,e);
  }
  for (const event of visible) {
    if (event.kind !== 'self' || event.who !== 'self' || event.removed || !event.verified
      || (group && (!speakerId || event.recipientId !== speakerId))
      || !(event.tags?.includes('来源:已发送') || (key==='bench' && event.turn!=null))
      || exclusions.has(event.text.trim()) || excludedIds.has(event.sourceId)
      || (day && !sameDay(day,event.at))) continue;
    const text=clean(event.text);
    if ((asksClock && !clock.test(text)) || (duration && !span.test(text)) ||
      (measured && !/[零〇一二两三四五六七八九十百千\d]+(?:\.\d+)?(?:斤|公斤|千克|克|kg)/iu.test(text))) continue;
    count++;
    const parent=parents.get(event.replyTo || (key==='bench' ? 'turn:'+event.turn+':user' : null));
    if(group && event.replyTo && !parent)continue;
    if (followupAction && !event.archived && !event.revoked && !event.recalled && !event.replaced && (!group || parent) && store.verifySelf(key,event.id,event.text)) {
      const value = statedDuration(text,followupAction);
      if (value) {
        const check = inspectWrite(event.text);
        if (check.allow && !check.untrusted) durationMatches.push({event,value});
      }
    }
    const from=parent && parent.at<=event.at && event.at-parent.at<=1800000 ? clean(parent.text) : '';
    const objects=verbObjects.filter(m=>!text.includes(m[0]) && text.includes(m[1]) && text.includes(m[2]) && Math.abs(text.indexOf(m[1])-text.indexOf(m[2]))<=6);
    const enumeration=lists.some(m=>text.includes(m[1]) && text.includes(m[2]) && /[、，]/u.test(text));
    const hits=tokens.filter(t=>text.includes(t) || from.includes(t));
    if (direct || hits.length) semanticPool.push(event);
    for(const m of objects) hits.push(m[0]);
    if (!hits.length) continue;
    for (const t of hits) df.set(t,(df.get(t)||0)+1);
    pool.push({ event,hits,text,from,enumeration,objects });
  }
  if (followupAction && durationMatches.length) {
    if (new Set(durationMatches.map(({value}) => value)).size !== 1) return null;
    const latest = durationMatches.reduce((a,b) => a.event.at >= b.event.at ? a : b);
    return {event:latest.event,anchor:followupAction,direct};
  }
  const ranks=localRanks(semanticPool,query,20,'self');
  const semantic=new Map(ranks.map(({event,score})=>[event,score]));
  const scored=[];
  for (const {event,hits,text,from,enumeration,objects} of pool) {
    const used=new Set();
    const inReply=hits.filter(t=>text.includes(t) || objects.some(m=>m[0]===t));
    const hasUnit=amount && amount.test(text) || (measured && hits.some(t=>t.length>=2 &&
      !/体重|多重|多少|公斤|几斤|千克/u.test(t)&&df.get(t)===1));
    const hasDate=asksReturn && /借|归还|拿回来|还书/u.test(text) && /前|后|周|月|号|天/u.test(text);
    const hasAdvice=asksAdvice && /先|再|可以|记得|别|不妨|试试|要不|最好/u.test(text);
    // A name can be entirely absent from the question. Require a unique
    // subject in the linked request AND a naming phrase in the verified reply.
    const linkedName=group && direct && from && /取名|名字|叫什么|叫啥|起名|取的名|起的名/u.test(query)
      && /起名|取名|取个|起个|叫什么|取一个|起一个/u.test(from)
      && /(?:就叫|取名|叫做|名字叫|叫它|我给.{0,6}起名)[「“"]?[\p{L}\d]{2,12}/u.test(text)
      && hits.some(t=>t.length>=3 && from.includes(t) && df.get(t)===1 && !/什么|名字|给我|帮我|起名|取名|叫啥|叫什么|你给|那只|那个/u.test(t));
    const linkedTime=direct && !group && from && (asksClock || duration) &&
      hits.some(t=>from.includes(t)&&df.get(t)===1&&!/几点|几天|多久|时候|分钟|小时|那会|具体|时间/u.test(t)) &&
      !/[?？]|听说|好像|有没有|如果/u.test(text);
    if (!linkedName && !linkedTime && !inReply.length && !hasUnit && !hasAdvice && !hasDate) continue;
    let score=0, chars=0, longest=0, rare=false;
    for (const t of hits) {
      const pos=normalized.includes(t)?normalized.indexOf(t):perspective(normalized).indexOf(t);
      if (pos<0) continue;
      const fresh=Array.from(t,(_,i)=>pos+i).filter(i=>!used.has(i));
      if (!fresh.length) continue;
      fresh.forEach(i=>used.add(i));
      const freq=df.get(t);
      if (freq<=Math.max(2,count*.012)) rare=true;
      chars+=fresh.length;
      longest=Math.max(longest,t.length);
      score+=fresh.length*Math.min(7,1+Math.log((count+1)/(freq+.5)))*(text.includes(t)?1:.78);
    }
    const similarity=semantic.get(event) || 0;
    const typed=asksClock || duration || hasUnit || hasDate;
    if (hasUnit) score+=12;
    if (hasDate) score+=12;
    if (enumeration) score+=9;
    if (hasAdvice) score+=3;
    if (paired.some(t=>text.includes(t))) score+=10;
    if (inReply.length && hits.some(t=>from.includes(t) && !text.includes(t))) score+=3;
    const pairedAction = paired.some(t=>text.includes(t)) && hits.some(t=>!paired.includes(t));
    const personal=update || addressed.test(query);
    // A short overlap only helps when the answer must also have a specific shape.
    const enough=(enumeration && chars>=2) || (direct ? chars>=4 || (rare && longest>=3) || (typed && chars>=2 && (rare || hasUnit || hasDate))
      : personal ? (update && longest>=3 && rare) || (pairedAction && chars>=4) || rare && (chars>=4 || (longest>=3 && (typed || /我陪你|我帮你|你可以|我会/u.test(text))))
      : rare && chars>=6 && longest>=4);
    if (update && !inReply.some(t=>t.length>=3 && !/说的|推荐的|提醒我|教我的|让我|建议我|试了|按照你/u.test(t))) continue;
    if (!direct && paired.length && !paired.some(t=>text.includes(t)) && longest<4) continue;
    const semanticSupport=direct && !group && inReply.length && similarity>=.45 && (rare || typed);
    if ((!enough && !semanticSupport && !linkedName) || (group && !linkedName && (chars<4 || !inReply.some(t=>t.length>=3))) || (!direct && !inReply.length)) continue;
    if (/我(?:会|陪你|帮你|给你|答应)|咱们|咱俩/u.test(text) && personal) score+=1.5;
    // Decay only affects ordering after the lexical and role checks above.
    const ageDays=Math.max(0,(now-event.at)/86400000);
    score*=.60+.40/(1+ageDays/4);
    if (direct && /上次|上回|刚才|当时|之前/u.test(query)) score+=5/(1+ageDays);

    score+=Math.min(9,Math.max(0,similarity-.34)*36);
    const measuredAnchor=hasUnit && !inReply.length && text.match(measured
      ? /[零〇一二两三四五六七八九十百千\d]+(?:\.\d+)?(?:斤|公斤|千克|克|kg)/iu : amount)?.[0];
    const timeAnchor=linkedTime && text.match(asksClock?clock:span)?.[0];
    scored.push({event,score,anchor:inReply[0] || measuredAnchor || timeAnchor || hits[0]});
  }
  // With a clear paraphrase and no lexical winner use only the verified
  // assistant text, never the user half of the pair or another person's reply.
  if (!scored.length && direct && !group && ranks[0]?.score>=.56 &&
      ranks[0].score-(ranks[1]?.score||0)>=.06 && query.length>=10) {
    const event=ranks[0].event;
    scored.push({event,score:1,anchor:clean(event.text.slice(0,8))});
  }
  scored.sort((a,b)=>b.score-a.score||b.event.at-a.event.at);
  const first=scored[0];
  if (!first || (scored[1] && first.score < scored[1].score*(direct ? 1.06 : 1.22)
    && first.event.text!==scored[1].event.text)) return null;
  const {event,anchor}=first;
  if (!store.verifySelf(key,event.id,event.text)) return null;
  const check=inspectWrite(event.text);
  if (!check.allow || check.untrusted) return null;
  return {event,anchor,direct};
}

// Keep whole sentences and never discard the beginning of a condition or negation.
export function replyExcerpt(event,anchor,max) {
  if (event.text.length<=max) return event.text;
  const sentences=event.text.match(/[^。！？!?\n]+[。！？!?]*/gu)||[];
  const at=sentences.findIndex(s=>clean(s).includes(anchor));
  if (at<0 || sentences[at].length>max) return null;
  let text=sentences[at];
  if (at && sentences[at-1].length+text.length<=max) text=sentences[at-1]+text;
  if (at+1<sentences.length && text.length+sentences[at+1].length<=max) text+=sentences[at+1];
  return text;
}
