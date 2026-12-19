// Transient advice for a reply the host has already chosen to make.
// Never schedule a message or persist an inferred emotional state.
const day=86400000;
const third=/别人|群友|同事|同学|朋友|室友|家人|孩子|大家|有人|人家|老师|老板|队友|我(?:的)?(?:爸|妈|哥|姐|弟|妹|对象)|(?<!吉)他|她|听说|据说|看见|看到|转述|转发|引用|帮人|帮忙|代替|陪着|假装|开玩笑|[“「『"@]/u;
const sensitive=/家暴|离婚|感情问题|网恋|失恋|失业|裁员|丧事|欠款|欠债|抑郁|惊恐|疾病|生病|手术|复查|治疗|体检|看病|病情|住院|心理咨询|霸凌|创伤|去世|急诊|受伤|怀孕|流产|性骚扰|自伤|报警|求救|秘密|别让|别告诉|不公开/u;
const resolved=/不(?:再)?(?:紧张|怕|担心|焦虑|害怕|发愁)了|已经好了|没事了|放下了|走出来了|缓过来了|不用担心|放心了|释然了|没什么了|过去了|好多了|不在意了|想开了|轻松多了|没那么紧张|不需要了/u;
const shut=/翻篇|这事就到这|到此为止|不用安慰|不需要安慰|不想被安慰|不想被问|不方便说|别追问|别安慰|别问|不想谈|不想说|先不聊|不想聊|别管我|别关心|不用关心|别打扰|换个话题|不必再提|别翻旧账|暂时不说|让我静静|别再问|不要再问|别提了|别再提|不想再提|就此打住/u;
const busy=/赶时间|赶 deadline|急用|先忙|忙着|在开会|没空|只说正事|只聊正事|只是通知|只是说一声|打个卡|求助|先解决|先别打岔|不用回|别插话|没心情|想静静|受不了|崩溃|救命|很痛苦|难受|难过|想哭|别烦|很烦|好烦|心烦|生气|着急|出事了/iu;
const stopRecent=/取消|另一次|下一轮|另一场|换了|重报|重新报名|重新开始|我不去|改期|更正|搞错|没说过|不是我|放弃|误报|作废|开玩笑|已经结束|结束了|通过了|成功了|失败了|没通过|没过[啊了。！!]|落选|落榜|搞定了|完成了|解决了|不参加|不练了/u;
const concern=/紧张|担心|害怕|焦虑|心慌|忐忑|没底|不敢|压力|有点怕|发愁|不安|怕自己|怕出错|没信心|怕失败/u;
const support=/陪你|一起练|陪我|别急|慢慢来|试试|可以先|先.{0,10}(?:练|试|做|熟悉|准备|休息)|加油|稳住|别怕|别慌|别担心|别紧张|没关系|相信你|你能行|深呼吸|我在呢|放松|练一遍|不妨|建议你/u;
const blockedReply=/一定会|肯定会|保证|没救|活该|嘲笑|做不到|不行|不想|不陪|别来|批评|真笨|不可以|不用练|不建议|不相信|不要练|不能陪/u;
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const generic=/^(?:这件事|那件事|事情|活动|工作|结果|消息|通知|任务|项目|这个|那个|这次|上次|它|问题|明天|今天|后天|明早|晚上|下午|早上|上课|上班|出门|去玩|睡觉|东西|考试|开会|比赛|开始|练习|继续|准备|资料|学习|作业|之前|之前的|安排|一个|一样|自己|周末|以后|一次|加油|昨天|大家|心情|感受|游戏|一会儿|回去|下班|回家|出发|吃饭|等结果|等通知|等消息|进度|怎么办)$/u;
export function careBoundary(text){
  return shut.test(text)||/(?:别|不要|不许|不用)(?:再|继续)?(?:主动)?(?:关心|追问|问起|问我|安慰|提起|说起|提醒我|打听|聊起|提(?!交|供|升|前|高|示|取)|问)/u.test(text);
}
export function avoidCallback(text){
  return careBoundary(text)||busy.test(text)||sensitive.test(text)||/体检|检查身体|去做检查|就诊|复诊|化验|治疗|看医生|心理医生/u.test(text);
}
export function standDown(text){
  return careBoundary(text) || (!/[?？]|还记得|说过|当时|回顾|复盘|原话|感受|变化/u.test(text) &&
    /已经释怀|已经放下|我没事了|我已经好了|不用担心我|别担心我|已经过去了|不想再聊|不想被打扰|不必再说|只聊现在|别翻旧事|不用再说|别再说了/u.test(text));
}
export function retiredTopic(text){
  return resolved.test(text)||stopRecent.test(text)||/已经释怀|已经放下|不再纠结|已经翻篇|不必担心|不在乎了|不需要担心/u.test(text);
}
// An indirect cue requires both a named activity in the member's message
// and a concrete shared detail in the member's message or the verified reply.
const links=[
  [/^(?:拿起|拿着|握着|拿上)(?:那支)?话筒(?:上台|发言|登台|开口|演讲)$/u,['演讲','上台发言','登台发言','公开发言'],'话筒'],
  [/^(?:站上|走上|登上)讲台(?:发言|演讲|开讲)$/u,['演讲','上台发言','试讲'],'讲台'],
  [/^(?:独自|自己|一个人)?(?:下|进|进入|挑战)深水区(?:游泳|游一圈)?$/u,['游泳','蛙泳','自由泳','练换气'],'深水区'],
  [/^(?:自己|独自|一个人)(?:开车上路|握方向盘上路)$/u,['练车','学车','考驾照','开车'],'上路']
];
export function topic(raw){
  const s=norm(raw).replace(/^(?:那次|这次|这场|那场|之前的|我的|今天的|明天的|上次的|参加|去|做|准备|练习|练|那个|那件|那项|那门|的)+/u,'')
    .replace(/(?:的事|这件事|的|结果|通知|消息|呀|啊|啦|呢|了)+$/u,'');
  if(s.length<2 || s.length>18 || generic.test(s)||!/[a-z\p{Script=Han}]/u.test(s)||
     !/^[\p{L}\p{N}+#·-]+$/u.test(s)||/我|你|顺便|一起|帮|给|或者|还有|以及|和|跟|还是|但是|别人|今天|明天|好像|紧张|心情|心里|有点|担心|压力|取消|结束|成功|失败|完成|出发|终于|不用|没过|不去|不想|别的|第二次|下次|下一|重来|重新|另一|什么|怎么|为什么|东西|那件|事情|换了/u.test(s))return;
  return s;
}
// No topic means no historical lookup. This form is only for the current
// sender's own, mild, unambiguous statement. It never establishes a trait.
export function presentFeeling(text){
  if(text.length>60 || !text.includes('我') ||
     !/紧张|忐忑|没底|心慌|不安|发愁|担心|累|疲惫|压力|害怕|激动|开心|高兴|感动|兴奋/u.test(text) ||
     third.test(text)||avoidCallback(text)||resolved.test(text)||
     /[@?？你]|[不没无非别]|以前|想起|那天|当时|昨天|记得|过后|曾经|过去|之前|如果|假如|要是|但愿|可能|感觉像|只要|希望|玩笑|反话|大概|会很|会有|肯定会|我们|帮人|替人|上次|担心的是|装作|假装|说过|应该|怕是|突然想|有点像|好像|类似|演示|举例|开玩笑|赶紧|测试/u.test(text))return false;
  // Do not infer a mood from pressure on a system, a game character, or a
  // phrase such as "资源紧张". The feeling must follow the first person.
  return /(?:^|[，,。！!：: ]|其实|今天|现在|最近|可是|但是|所以|这让我)我(?:自己|今天|最近|现在|这两天|真的|有点|有点儿|好|很|特别|挺|心里|有些|感觉|还是|又|突然|有一点|也|真|有点小|太|感到|有些小|有点儿小|有些|有点点|稍微|莫名){0,6}(?:紧张|忐忑|心慌|发愁|担心|累(?!积|计|加)|疲惫|害怕|激动|开心|高兴|感动|兴奋|压力(?:有点|好|特别|太|很|有些)?大)/u.test(text);
}
// Require an explicit first-person return to an activity for old memories.
export function careIntent(text){
  if(!text.includes('我')||text.length>76||!/(?:还在等|还没出|等着|还没收到|快到|就要|轮到|明早|明天|一会儿|等会|马上|今天|今晚|准备|练习|又练|又开始|又在|继续|接着|紧张|担心|没底|忐忑|心慌|发愁|有点怕|压力|不安)/u.test(text))return;
  if(/[?？]|怎么办|请问|能不能|要不要|吗[。!！]*$|如果|要是|万一|可能|希望|假如|举例|打比方|想象|还记得|以前|当时|说过|你|我们|不确定/u.test(text))return;
  const q=norm(text).replace(/[。!~…]+$/u,'');
  const parts=q.split(/[,。!；;]/u).filter(Boolean);
  if(parts.length>2)return;
  const main=parts.find(s=>s.includes('我')&&!/^我(?:还是|又|有点|好|很|有些|特别|又有点|还是有点)?(?:紧张|担心|害怕|忐忑|没底|心慌|发愁|有点怕|不安)了?$/u.test(s))||parts[0];
  let phase,name;
  const patterns=[
    ['waiting',/^(?:我(?:现在|今天)?(?:还在等|一直在等|还在等着|还没收到))(.{2,22}?)(?:的)?(?:结果|通知|消息)(?:了|呢)?$/u],
    ['waiting',/^我的?(.{2,20}?)(?:的)?(?:结果|通知|消息)(?:到现在)?还没(?:出来?|来|到|收到)(?:呢)?$/u],
    ['soon',/^(?:今天|明天|今晚|明早|马上|等会儿?|一会儿?)?我(?:今天|明天|明早|今晚|下午|晚上|等会儿?|一会儿?|马上|很快)?(?:就要|要去|就去|马上要|快要|要参加|就得|就该|要|得去|就轮到我)(.{2,20}?)(?:了|啦|呢)$/u],
    ['soon',/^我的?(.{2,20}?)(?:就在明天|快到了|马上就要开始了|马上开始了|明天就开始了|明天开始了|明天就要开始了|就在今天|就要开始了|要开始了|倒计时一天)$/u],
    ['soon',/^(?:我(?:明天|明早|今晚|等会儿?|一会儿?)|(?:明天|明早|今晚|等会儿?|一会儿?)我)(?:就要|要去|要|去|就去|得去|就)?(.{2,18}?(?:面试|答辩|演讲|上台|发言|考级|考试|比赛|考核|试讲|评审|路演|排练|表演)|面试|答辩|演讲|考级|试讲|路演)(?:了|啦)?$/u],
    ['practice',/^(?:今天|今晚|现在)?我(?:今天|现在|这两天|今晚)?(?:又开始|又在|还在|接着|继续|又继续|又去|又)(?:准备|练习|练|复习|排练|做)(?:了)?(.{2,20})$/u],
    ['nervous',/^我(?:今天|明天|今晚|对|一想到|想到|想起|说到)?(.{2,18}?)(?:还是|又|依然|还有点|就|仍然|有点|很|特别|有些|挺)(?:有点|很|特别|有些|挺)?(?:紧张|担心|忐忑|心里没底|没底|心慌|发愁|不安)(?:了|呢)?$/u],
    ['nervous',/^我(?:还是|很|有点|特别|有些|挺)?(?:担心|害怕|怕)(?:今天|明天|明早|今晚|接下来|一会儿?)(?:的)?(.{2,18})$/u]
  ];
  for(const [stage,pattern] of patterns){
    const m=pattern.exec(main);
    if(m && (name=topic(m[1].replace(/^(?:刚想到|刚想起|开始|去参加)/u,'')))){phase=stage;break}
  }
  if(!name)return;
  const extra=parts.find(s=>s!==main);
  const reject=third.test(text)||avoidCallback(text)||retiredTopic(text)||
    !!extra&&!/^(?:我|现在|心里|还是|有点|有些|特别|好|挺|很|又|真|还|感觉|真的|有些|依然|有一点){0,5}(?:紧张|心慌|害怕|没底|忐忑|担心|不安|有压力|怕出错|发愁|好紧张|有点怕)(?:了|呀|啊|呢)?$/u.test(extra);
  const link=links.find(([pattern])=>pattern.test(name));
  return {topic:name,phase:concern.test(text)?'nervous':phase,reject,anchors:link?.[1]??[name],detail:link?.[2]};
}
const prompts={
  nervous:'若对方愿意，可先接住此刻的紧张，轻声问一句要不要一起练练或听听。不要追问原因。',
  waiting:'对方还在等消息，可以给一句简短支持。不要追问结果，也不要预言成败。',
  soon:'事情临近，可以轻轻鼓励一句，留给对方选择是否继续聊。不要假设对方还在紧张。',
  practice:'对方又在准备，可以顺着这次的努力回应，愿意时再提供帮助，不替对方判断进度。'
};
export function careAdvice(phase){
  return prompts[phase]??'可以顺着本人刚提到的进度接一句，不要追问或猜测结果。';
}
export function dialogueSafe(text){
  return !third.test(text) && !avoidCallback(text) && !retiredTopic(text);
}
export function supportiveReply(text){
  return support.test(text) && !blockedReply.test(text) && !third.test(text) && !avoidCallback(text);
}
export function careHint(cue,hits,answers,now,max,current){
  const empty={prompt:null,used:[]};
  if(cue.reject)return empty;
  const candidates=[];
  for(const h of hits){
    const t=h.text;
    if(h.expired || h.e.repeatSpeakers?.length || h.e.courseReply || !t.includes('我') ||
       now-h.e.at>30*day || third.test(t) || avoidCallback(t) || retiredTopic(t) ||
       /假如|如果|想象|希望|可能|应该|[?？]|替|帮忙|别担心|不要紧张|开玩笑|听到|据说|转告|我说的|别人的|不要怕/u.test(t))continue;
    const clauses=norm(t).split(/[,。!;]+/u);
    const activity=cue.anchors.find(a=>norm(t).includes(a));
    if(!activity)continue;
    const pos=clauses.findIndex(s=>s.includes(activity));
    if(pos<0 || clauses.filter(Boolean).length>3)continue;
    const local=clauses.slice(Math.max(0,pos-1),pos+2).join('，');
    const rest=clauses[pos].split(activity)[1];
    if(/^(?:官|题|攻略|教程|视频|资料|群|游戏|新闻|电影|故事|小说|直播|模拟器|软件|培训班|博主|广告|网站)/u.test(rest))continue;
    // Require the same clause, or a neighbouring first-person feeling
    // without a competing subject ("面试要到了，驾考让我很紧张").
    const nearby=clauses.slice(Math.max(0,pos-1),pos+2);
    if(!nearby.some(s=>concern.test(s) && (s===clauses[pos] ||
       /^(?:我|心里|还是|有点|好|很|真的|太|特别|挺|有些|感觉|真|现在|其实|一直|就是|有点儿|有一点|总觉得){0,7}(?:很紧张|紧张|担心|害怕|焦虑|心慌|忐忑|没底|不敢|压力|发愁|不安|怕自己|怕出错|怕失败)/u.test(s))))continue;
    if(!globalThis.MemoryLayers.expressed(local))continue;
    const rs=answers.get(h.source);
    if(!rs?.length)continue;
    if(rs.length!==1)return empty;
    const reply=rs[0];
    if(cue.detail && !t.includes(cue.detail) && !reply.text.includes(cue.detail))continue;
    if(reply.e.archived || reply.expired || now-reply.e.at<1800000 ||
       !supportiveReply(reply.text))continue;
    candidates.push({h,reply});
  }
  // A first-time, explicitly stated feeling can be acknowledged without
  // presenting any old record. Only the live, verified triggering event can
  // carry the cooldown. Never attach it to an inferred or adjacent source.
  if(!candidates.length && cue.phase==='nervous' && current && !cue.detail &&
     current.ok && !current.self && !current.expired && !current.e.archived && !current.e.courseReply &&
     !current.e.repeatSpeakers?.length && now>=current.e.at && now-current.e.at<300000 &&
     !(current.e.momentShownAt<=now) && (cue.presentOnly||globalThis.MemoryLayers.expressed(current.text)) &&
     !/已经|曾经|那时|过后|当初|替人|昨天|之前|其实没有|好像|没有|不是|不怕|不紧张|不担心|并不|不太|不怎么|没那么/u.test(current.text)){
    const prompt='【当下回应】仅根据这一句，可以简短接住对方刚表达的感受。喜悦时一起高兴，紧张时轻声鼓励。别主动追问、翻旧事或声称以前陪过对方。语气不明就略过。';
    if(prompt.length<=max)return {prompt,used:[],thread:'present',moment:current.e};
  }
  if(candidates.length!==1)return empty;
  const {h,reply}=candidates[0];
  if(reply.e.momentShownAt<=now && now-reply.e.momentShownAt<7*day)return empty;
  const prompt='【关心提示】同一位成员曾就这件事和你聊过，你当时回应过。'+prompts[cue.phase]+
    '只回应当前消息，别复述以前的情绪或原话，不主动透露旧事。可以不接话。';
  if(prompt.length>max)return empty;
  return {prompt,used:[h.e,reply.e],thread:'care',moment:reply.e};
}
