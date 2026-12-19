// Read-time evidence only. Other speakers may veto a match but never supply
// a missing subject, a missing reply or details to the rendered hint.
import {careAdvice,dialogueSafe,supportiveReply,topic} from './care.js';
import {identifier} from './continuity.js';

const day=86400000, minute=60000;
const norm=t=>t.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const bare=t=>norm(t).replace(/[\p{P}\p{S}]+/gu,'');
const unsure=/要是|假如|如果|也许|可能|打比方|我替|我帮|我陪|听到|听人|别人|说我|玩梗|看到|剧情|假装|转告|猜测|转发|假设|帮忙|冒充|模仿|复读|举例|不是我|不关我的事|根据|据称|似乎|提到过|(?:据|传)说|[?？@「」“”]|吗[。！!]*$/u;
const first=/我(?!们|的?(?:同事|家人|同桌|同学|朋友|室友|老板|老师|对象|邻居|队友|兄弟|姐妹|爸|妈|哥|姐|弟|妹))/u;
const start=/准备|报名|练习|我在|正在|打算|想学|计划|调试|搭建|遇到|搞不定|卡在|卡住|紧张|担心|发愁|不敢|没底|忐忑|压力|不会|做不来|还没|请教|教教我/u;
const action=/练了|练习了|演练了|试了|试过|测试了|试着|排练了|调了|改了|改过|换成了|写了|做了|搭了|跑了|装了|画了|学了|学会了|修了|整理了|做了一半|已经开始|练到|练完|做到|进展|有进步|有用|有效|奏效|好多了|顺利多了|有底了|轻松多了|有信心了|好些了|能跑了|能用了|还在等|等通知|还在练|还在调试|还没出结果/u;
const credit=/(?:按|照|按照|照着|听|用了)你(?:上次|之前|那天|刚才|刚刚|教我|建议我|给我|推荐|说|教|的)|你(?:上次|之前|那天|刚才|刚刚)?(?:教我|给我|说的|建议的|推荐的|提的)/u;
const nudge=/再试|试试|试着|建议|不妨|可以|记得|先|练|别急|一起|加油|慢慢|改成|换成|办法/u;
const neg=/并没|没试|没有|没照|不按|不听|没按|没用|没练|不想|不练|打算试|准备试|下次试|说错|搞错|还没试|没开始|不一定|只是想|不需要|没打算|没采用|没听|没学|压根没|完全没|根本没|不打算|不用|不必|不建议|不能用/u;
const blocked=e=>e.dialogueExcluded||e.courseReply||e.quotedMessageId||e.quote||e.quoted||e.replyMessageId!=null||
  e.fromAgent||e.mentionedOther||e.isAnonymous||e.repeatSpeakers?.length||e.repeatCount>1||e.archived||e.replaced;
const generic=/^(?:写代码|做作业|写作业|做项目|做任务|打游戏|做游戏|代码|插件|服务器|朋友|通知|电脑|模型|比赛|今天的事|刚刚|这个|那个|今天|学习|工作|那个东西|老问题|原来的|这东西|这件事|这玩意|之前的|一下|昨天的|自己的|这个问题|这件事情|打算|尝试|明天的事|手头的事)$/u;
export function dialogueUpdate(text){
  return typeof text==='string' && text.length<=112 && first.test(text) && (action.test(text)||credit.test(text)) &&
    !neg.test(text)&&!unsure.test(text)&&dialogueSafe(text);
}

// Restrict additional cues to first-person resumptions with an explicit topic.
export function returnToActivity(text){
  if(text.length>54 || !/我/u.test(text)||!dialogueSafe(text)||unsure.test(text)||neg.test(text))return;
  const m=/^(?:今天|今晚|刚刚|现在)?我(?:今天|最近|这两天|刚刚|现在|今晚)?(?:又开始|又在|还在|继续|接着|重新在|又回来|又去)(?:调试|折腾|写|修|做|搞|练习|练|画|搭建|研究|整理|排练|改|准备)(?:那个|上次的|之前的|我的)?([\p{L}\p{N}+#·-]{3,20}?)(?:了|啦|呢)?[。!！~～]*$/u.exec(text);
  if(!m)return;
  const name=topic(m[1]);
  if(!name||name.length<3||generic.test(name))return;
  return {topic:name,anchors:[name],phase:'practice',continuation:true};
}

const segmenter=new Intl.Segmenter('zh-CN',{granularity:'word'});
const filler=/^(?:现在|今天|那天|上次|当时|刚才|刚刚|还是|已经|终于|开始|自己|我们|之前|方法|办法|建议|回答|那个|一样|然后|东西|这个|按照|记得|试试|试了|练习|做了|一点|加油|可以|问题|一起|不要|不妨|先试|慢慢|一下|三遍|一遍|一次|两次|几个|时候|有用|成功|真的|确实|结果|谢谢|继续|准备|大家|东西|没有|担心|紧张|感觉|好像|应该|一下子|的话|这样|那个|说的|有点|一个|需要|不用|比如|直接|给我|回复|建议你|不仅|别急|注意|时间|流程|最后|一下吧|怎么|有些|你的|我的|帮助|打算|可能|后来|没事|其实|特别|试一下|试一试|怎么样|知道|这个方法)$/u;
// Require a detail in the response that was absent from the original topic.
// "谢谢你，我试了" alone cannot identify a shared experience.
function detail(reply,update,opening){
  const words=new Set();
  const a=norm(reply),b=norm(update),c=norm(opening);
  for(const {segment:s,isWordLike} of segmenter.segment(a)){
    if(!isWordLike||s.length<2||filler.test(s)||/^\d+$|^(.)\1+$/u.test(s)||!b.includes(s)||c.includes(s))continue;
    words.add(s);
  }
  const keys=[...words].sort((x,y)=>y.length-x.length);
  if(keys[0]?.length>=3)return [keys[0]];
  if(keys.length>=2)return keys.slice(0,2);
  if(keys.length===1){
    const i=a.indexOf(keys[0]);
    if(i>=2){
      const phrase=a.slice(i-2,i+2);
      if(/^(?:对着|握着|拿着|使用|打开|关掉|换成|调整|检查|设置|添加|修改|关掉|改成|装上|放入|换上)/u.test(phrase)&&b.includes(phrase))return [phrase];
    }
  }
  return [];
}

function about(t,name){
  const line=norm(t);
  const pos=line.indexOf(name);
  if(pos<0)return false;
  const tail=line.slice(pos+name.length);
  return !/^(?:官|题|教程|攻略|视频|新闻|直播|软件|模拟器|群聊|图片|表情包|电影|小说|故事|广告|培训班|博主|网站|素材)/u.test(tail) &&
    line.split(/[,。!;]+/u).some((s,i,all)=>s.includes(name)&&
      (first.test(s) || i>0 && first.test(all[i-1]) && /^(?:关于|至于|那个|这次|还是)/u.test(s)));
}
function competition(events,member,from,to,anchors,details,echoes,cutoff){
  for(const e of events){
    if(!e||e.at<from||e.at>to||cutoff!=null&&!(e.turn<=cutoff)||e.removed||e.revoked||e.layerWithdrawn||e.recalled)continue;
    const self=e.kind==='self';
    if((self?e.recipientId:e.speakerId)===member)continue;
    const t=e.groupBody||e.text;
    if(typeof t!=='string')continue;
    const line=norm(t);
    if(echoes.has(bare(t))||details.length&&details.every(k=>line.includes(k)))return true;
    if(anchors.some(a=>line.includes(a)) && (self||first.test(t)||credit.test(t)))return true;
  }
  return false;
}
const empty=()=>({prompt:null,used:[]});
export function dialogueHint({cue,request,current,rows,chat,member,now,closedAt,cutoff,safe,max}){
  if(!current || cue.presentOnly || cue.detail || cue.reject || !member)return;
  if(!current.ok || current.self || current.expired || blocked(current.e) ||
     current.e.at>now || now-current.e.at>5*minute || !first.test(request) || unsure.test(request))return empty();
  const name=cue.topic;
  if(!name||generic.test(name)||!about(request,name))return;
  const eligible=rows.filter(r=>r.ok && !r.expired && !blocked(r.e) && r.e.at>closedAt &&
    now-r.e.at>=30*minute && now-r.e.at<=30*day && r.text.length<=160 && safe(r));
  const people=eligible.filter(r=>!r.self && r.actor===member && first.test(r.text)&&
    dialogueSafe(r.text) && !unsure.test(r.text) && !neg.test(r.text));
  const starts=people.filter(r=>about(r.text,name)&&start.test(r.text));
  if(!starts.length)return;
  if(starts.length>10)return empty();
  const messages=people.filter(r=>action.test(r.text));
  const shared=[],personal=[];
  for(const a of starts){
    const replies=eligible.filter(r=>r.self && r.parent===a && r.actor===member &&
      r.e.at>=a.e.at && r.e.at-a.e.at<=15*minute && r.e.sourceId?.startsWith('out:') &&
      (identifier(r.e.deliveryId)||r.e.triggerSourceId===a.e.sourceId) &&
      (supportiveReply(r.text)||nudge.test(r.text)&&dialogueSafe(r.text)) && !neg.test(r.text));
    const later=messages.filter(m=>m.e.at>a.e.at&&m.e.at-a.e.at<=7*day && bare(m.text)!==bare(a.text));
    for(const m of later){
      const named=about(m.text,name);
      if(named&&!credit.test(m.text)&&name.length>=3&&m.e.at-a.e.at>=10*minute &&
         !/你/u.test(m.text+a.text))personal.push({a,m,keys:[]});
      if(replies.length!==1||replies[0].e.at>=m.e.at)continue;
      const bot=replies[0];
      const keys=credit.test(m.text)?detail(bot.text,m.text,a.text):[];
      if(credit.test(m.text)?!keys.length:!named||name.length<3)continue;
      if(!named&&m.e.at-bot.e.at>day)continue;
      shared.push({a,m,bot,keys});
    }
  }
  const candidates=shared.length?shared:personal;
  if(!candidates.length)return;
  // Multiple follow-ups to the same opening are fine. Competing openings
  // cannot be resolved by the timestamp of the nearest message.
  if(new Set(candidates.map(x=>x.a)).size!==1)return empty();
  const {a,m,bot,keys}=candidates.sort((x,y)=>y.m.e.at-x.m.e.at)[0];
  const used=bot?[a.e,bot.e,m.e]:[a.e,m.e];
  if(used.some(e=>e.momentShownAt<=now && now-e.momentShownAt<7*day))return empty();
  const echoes=new Set([bare(a.text),bare(m.text),bare(request)]);
  if(competition(chat.events,member,a.e.at-2*minute,m.e.at+2*minute,cue.anchors,keys,echoes,cutoff) ||
     competition(chat.events,member,current.e.at-3*minute,current.e.at,cue.anchors,[],echoes,cutoff))return empty();
  const prompt=(bot?'【共同对话】同一成员先前说过这件事，你回应过，对方后来也反馈了进展。不能据此说你们一起完成了事情。':
    '【本人近况】这位成员自己多次谈到这件事。不能声称你参与过、提过建议或知道结果。')+
    careAdvice(cue.phase)+'只围绕这次的分享，不提旧情绪、他人或历史原话。没有合适的话可以略过。';
  if(prompt.length>max)return empty();
  return {prompt,used,thread:bot?'dialogue':'memberUpdate',moment:bot?.e??m.e};
}
