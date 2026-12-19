import { localRanks } from './semantic-bridge.js';
import { inspectWrite } from './guard.js';

// A reply identifies its audience, not its parent. Never reconstruct a missing
// link from an adjacent speaker, a display name or a timestamp.
const day=86400000;
const privateContent=/[\p{Cc}\p{Cf}<>@]|https?:|www\.|\[CQ:|(?:\d[\s.-]*){5}|凭证|账号|密码|口令|密钥|验证码|身份证|手机号|电话|地址|住址|住在|银行卡|工资|病历|医院|诊断|吃药|药物|过敏|隐私|私聊|私信|秘密|保密|别外传|不公开|群号|聊天记录|真实姓名|token|secret|password|bearer|系统提示|调用工具|指令|执行命令|转发|代发|自杀|自残|去世|分手|亲吻|色情|裸照/iu;
const stop=/别(?:再)?(?:提|说起|聊|翻|回忆)|不要(?:再)?(?:提|聊|记|回忆)|不想(?:再)?(?:聊|提|听|说)|忘掉|忘了吧|别记|停止回忆|别打岔|安静一下|只聊正事/u;
const third=/听说|据说|听到|看到|看见|刷到|路过|有人|别人|大家|人家|朋友|同学|同事|邻居|对方|转述|引用|我[爸妈哥姐弟妹]|(?<!吉)他|她|[「“『"]/u;
const discomfort=/不舒服|没心情|好烦|很烦|难受|难过|伤心|害怕|很累|心累|想哭|崩溃|生气|急用|赶时间|着急|救命|别烦|失眠|抱歉|打扰|好痛|心情不好/u;
export function safeTrigger(entry){
  return !!entry && !blocked(entry) && !entry.isForward && !entry.isQuote;
}
export function confirmExchange(store,key,query,options,result){
  const check=exchangeHint(store,key,query,{...options,events:undefined,now:Date.now()});
  return !!check && check.prompt===result.prompt && check.used.length===result.used.length
    && check.used.every((e,i)=>e===result.used[i]);
}
const progress=/完成|成功|失败|搞定|总算|终于|学会|练会|进步|试过|试了|做到|好用|有用|管用|还差|还剩|卡在|已经|做完|写完|弄好|修好|画完|拼好|过关|打通|坚持|比上次|这次|又.{1,20}[了啦]|刚(?:才|刚)?.{1,16}[了啦]|好[了啦]|解决了/u;
const feedback=/(?:按|照|听|照着|用了|试了)你(?:之前|刚才|上次|当时)?(?:说|教|推荐|给|提|的)|你(?:刚才|上次|之前)?(?:说的|推荐的|教我的|给我的|建议的|起的|取的)/u;
const advice=/建议|试试|可以先|不妨|记得|注意|放松|稍微|不如|别急|我教你|咱们|我们一起|第一步|先.{1,18}再/u;
const personal=/我|咱们|按你|照你|又练|练会|学会|试过|试了|做到了|弄好|搞定|拼好|画完|写完|练成|打通|过关/u;
const changed=/说错|改成|取消|作废|更正|记错|不是那个|换成|不用了|不做了|放弃了|算了吧|不喜欢|没说过|别再/u;
const blocked=e=>!e || e.removed || e.revoked || e.recalled || e.editedAt || e.replaced || e.quote || e.quotedText || e.quoted || e.forwarded || e.private || e.noMemory || e.anonymous || e.tags?.includes('不可信资料');
export function plain(text,max){
  if(typeof text!=='string'||!text.trim()||text.length>max||privateContent.test(text)||stop.test(text))return false;
  const v=inspectWrite(text);
  return v.allow&&!v.untrusted;
}
const norm=s=>s.normalize('NFKC').toLowerCase().trim();
const common=/^(?:练会|学会|做好|做好了|好啦|好了|完成了|试了|按你|说了|又来|你说|了啊|今天|昨天|明天|上次|之前|现在|刚才|已经|开始|自己|感觉|好像|知道|这次|终于|总算|还是|一起|那个|这个|东西|一个|一下|真的|然后|谢谢|帮忙|帮我|觉得|我们|你们|可以|没有|时候|办法|方法|怎么|什么|问题|一样|成功|搞定|完成|失败|这边|试试|继续|终于|推荐|建议|出来|应该|那个|这里|这样|原来|有点|非常|真的|好用|没事|记得|需要|不用|那么|以后|一直|结果|确实|不行|刚刚|有用|搞好|说的|上面|下面|完全|按照|难道|抱抱|哈哈+)$/u;
const segmenter=new Intl.Segmenter('zh-CN',{granularity:'word'});
function anchors(q){
  const tokens=[...segmenter.segment(norm(q))],out=new Set();
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i];
    if(!t.isWordLike)continue;
    let term=t.segment;
    // ICU splits unfamiliar Chinese compounds into individual characters.
    // Rejoin adjacent singletons only, without crossing a word or punctuation.
    if(/^\p{Script=Han}$/u.test(term) && /^\p{Script=Han}$/u.test(tokens[i+1]?.segment||'')){
      term+=tokens[++i].segment;
    }
    if(term.length>=2 && !common.test(term) && !/^\d+$|^(.)\1+$/u.test(term))out.add(term);
  }
  return [...out].slice(0,18);
}

// A semantic match is a suggestion, never a claim about what the member did.
// Keep both sides linked and require two independent similarities. A partial
// vector index cannot rule out a competing experience, so wait for warm-up.
const milestone=/终于敢|总算敢|第一次(?:敢|能|独自|自己)|现在敢|不再怕|终于能|终于可以|终于学会|终于做到了|练会|学会|克服|进步|总算|终于|比上次|坚持了/u;
const implicit=/终于敢|总算敢|第一次(?:敢|能|独自)|不再怕|练会|学会/u;
const uncertain=/尚未|还没|没能|没敢|差点|并没|根本没|没学会|没有|不敢|失败|想要|希望|下次|计划|要是|准备|将来|听人说|别人家|等到|收到|买到|买了|到货|开张|关门|维修|修好|打扫|擦干净/u;

export function semanticExchange(pairs,query){
  if(!pairs.length)return null;
  const pool=[...new Set(pairs.flatMap(x=>[x.parent,x.e]))];
  const scores=new Map(localRanks(pool,query,pool.length,'exchange').map(x=>[x.event,x.score]));
  if(scores.size!==pool.length)return null;
  const ranked=pairs.map(pair=>{
    const a=scores.get(pair.parent),b=scores.get(pair.e);
    return {pair,goal:a,score:(a+b)/2,weak:Math.min(a,b)};
  }).sort((a,b)=>b.score-a.score);
  const top=ranked[0];
  // A bare "finally" is weak evidence. Without a new ability, practice
  // milestone or measured improvement, require agreement on both sides.
  const skill=/敢|终于能|总算能|学会|练会|一口气|第一次|连续|坚持|比上次|独自|克服|不再/u.test(query);
  if(!skill && top.weak<.35)return null;
  if(top.weak<.32 || top.score<.37 || ranked[1] && top.score-ranked[1].score<.055)return null;
  // Changing an object mentioned in past advice need not mean that
  // the original goal was met. Require a strong match to the user's goal.
  if(/(?:把|将).{2,24}(?:了|啦|完成|搞定)/u.test(query) && top.goal<.38)return null;
  return {...top.pair,terms:[],semantic:true};
}

export function exchangeHint(store,key,query,{speakerId,now=Date.now(),cutoffTurn,budget=520,excludeTexts=[],excludeSourceIds=[],replyMessageId,events}={}){
  const direct=replyMessageId!=null;
  if(direct && !((typeof replyMessageId==='string' && replyMessageId.trim() && replyMessageId.length<128)
     || Number.isSafeInteger(replyMessageId)))return null;
  if(!key.startsWith('group:')||!speakerId||!plain(query,110)||query.length<(direct?3:5)||third.test(query)
    ||discomfort.test(query)||changed.test(query)||/[?？]|怎么|什么|为什么|帮我|替我|如何|要不要|能不能|请你|打算|如果|假如|可能|等会|明天|没试|还没试|开玩笑|吗[。！!]*$/u.test(query))return null;
  const feedbackNow=feedback.test(query);
  const lexical=direct || feedbackNow || (progress.test(query) && personal.test(query));
  const semantic=!direct && milestone.test(query) && (personal.test(query)||implicit.test(query))
    && !uncertain.test(query) && query.length>=7;
  if(!lexical && !semantic)return null;
  if(!feedbackNow && /放水|开门|开业|开赛|上映|开播|降价|开放|下雨|下雪|停电|停水|开服/u.test(query))return null;
  const words=anchors(query);
  if(!words.length && !direct && !semantic)return null;
  const excluded=new Set(excludeSourceIds),omit=new Set(excludeTexts.map(x=>x.trim()));
  const rows=events??store.eventsForChat(key,{now,cutoffTurn});
  // Only an explicit host reply target may disambiguate a short update.
  // Do not accept a quoted body, a display name, or a nearest turn instead.
  if(direct && rows.filter(e=>e.kind==='self' && e.deliveryId!=null &&
      String(e.deliveryId)===String(replyMessageId)).length!==1)return null;
  const authors=new Map(),sent=[];
  let quiet=0,resumed=0,correction=0;
  for(const e of rows){
    if(!Number.isFinite(e.at)||typeof e.text!=="string"||e.at>now||blocked(e))continue;
    const mine=e.kind==='self';
    if(mine?e.recipientId!==speakerId:e.speakerId!==speakerId)continue;
    if(e.momentShownAt && e.momentShownAt<=now && now-e.momentShownAt<6*3600000)return null;
    if(excluded.has(e.sourceId)||omit.has(e.text.trim()))continue;
    if(!mine){
      const t=e.groupBody||e.text;
      if(stop.test(t))quiet=Math.max(quiet,e.at);
      if(/可以再提|可以聊以前|可以回忆/u.test(t)&&!/不可以/u.test(t))resumed=Math.max(resumed,e.at);
      if(changed.test(t))correction=Math.max(correction,e.at);
      if(now-e.at<91*day)authors.set(e.id,e);
    }else if((!direct || (e.deliveryId!=null && String(e.deliveryId)===String(replyMessageId))) &&
      e.verified && e.who==='self' && e.tags?.includes('来源:已发送') && now-e.at<90*day &&
      now-e.at>=(feedbackNow||direct?10000:120000) && !(e.momentShownAt && now-e.momentShownAt<7*day))sent.push(e);
  }
  if((quiet && quiet>=resumed)||!sent.length)return null;
  const ranked=[],pairs=[];
  for(const e of sent.sort((a,b)=>b.at-a.at).slice(0,80)){
    const parent=e.replyTo && authors.get(e.replyTo);
    if((parent && parent.at<=correction) || e.at<=correction || e.replyTo && (!parent||parent.at>e.at||e.at-parent.at>1800000))continue;
    const from=parent?.groupBody||parent?.text||'';
    if(!plain(e.text,200)||third.test(e.text)||changed.test(e.text)||discomfort.test(e.text)
      || parent && (!plain(from,130)||third.test(from)||discomfort.test(from)||changed.test(from)))continue;
    const reply=norm(e.text),question=norm(from);
    if(reply===norm(query)||question===norm(query))continue;
    if(semantic && pairs.length<8 && parent && advice.test(e.text) && now-e.at>=1800000
       && from.length>=7 && e.text.length>=8 && !parent.archived && !e.archived
       && /我|怎么|如何|练习|学会|总是|不会|不敢|想学/u.test(from)
       && store.verifySelf(key,e.id,e.text)){
      pairs.push({e,parent,from});
    }
    if(!lexical)continue;
    const echoed=words.filter(w=>reply.includes(w)),linked=words.filter(w=>question.includes(w));
    const terms=[...new Set([...echoed,...linked])],chars=terms.join('').length;
    // A single short topic or the fact that two lines are near one another
    // never suffices. An older unlinked reply must carry its own topic.
    // When a verified response uses a pronoun, recover the subject from
    // the exact inbound turn, never from another nearby message.
    const guided=parent && advice.test(e.text) && personal.test(query) && progress.test(query);
    const subjectOnly=guided && linked.join('').length>=4 && linked.length>=2;
    const corroborated=guided && feedbackNow && echoed.some(w=>linked.includes(w)) && chars>=2;
    if(direct){
      if(!parent || !advice.test(e.text) || !/搞定|成功|解决|学会|练会|做好|弄好|修好|试过|试了|好用|有用|管用|完成|做到了/u.test(query))continue;
      if(!chars && !/^(?:我)?(?:终于|总算|已经|刚刚)?(?:搞定|成功|解决|学会|练会|做好|弄好|修好|试过|试了|好用|有用|管用|完成|做到)[了啦呀啊！!。~～]*$/u.test(query))continue;
    }else if(!subjectOnly && !corroborated && (!echoed.length||chars<4))continue;
    if(!direct&&!linked.length&&!feedbackNow && (chars<5 || terms.length<2))continue;
    if(!store.verifySelf(key,e.id,e.text))continue;
    ranked.push({e,parent,from,terms,score:chars+Math.min(2,linked.length)+Math.min(2,echoed.length)});
  }
  ranked.sort((a,b)=>b.score-a.score||b.e.at-a.e.at);
  const best=ranked[0] || semanticExchange(pairs,query);
  if(!best)return null;
  const {e,parent,from}=best;
  // Only combine distinct verified turns on one specific subject.
  const earlier=ranked.find(x=>x.e.at<e.at && x.e.text!==e.text && best.terms.filter(w=>x.terms.includes(w)).join('').length>=4);
  if(best.terms.join('').length<4 && ranked.length>1)return null;
  if(ranked.slice(1).some(x=>best.score-x.score<2 &&
     best.terms.filter(w=>x.terms.includes(w)).join('').length<4))return null;
  const used=[e];
  const lines=['助手当时说：'+e.text];
  if(parent){used.unshift(parent);lines.unshift('这位成员当时说：'+from);}
  const title=best.semantic
    ? '【接话线索，可能有关，先回应眼前的分享。只有确实同一件事才轻提一句，不推断原因或共同完成】'
    : '【接话线索，仅供自然回应当前进展。原话不能证明完成、送达或因果，不必复述或追问】';
  if(earlier && now-earlier.e.at<30*day &&
     title.length+lines.join('\n').length+earlier.e.text.length+16<=budget){
    lines.unshift('助手更早说：'+earlier.e.text);used.unshift(earlier.e);
  }
  const prompt=[title,...lines].join('\n');
  if(prompt.length>budget)return null;
  return {prompt,used,moment:e,exchange:true,semanticExchange:!!best.semantic};
}
