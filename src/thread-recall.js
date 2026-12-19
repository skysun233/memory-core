// Query-scoped timelines. All evidence still belongs to the original chat.
import { verify } from './layer-recall.js';
import { plain, semanticExchange } from './exchange.js';
import { identifier } from './continuity.js';
import { dateStr } from './date-utils.js';
import { civilDate } from './civil-time.js';
import { aliasKeys } from './store.js';
import { courseIntent,courseRecall } from './episode-course.js';
import { avoidCallback,careBoundary,careIntent,careHint,retiredTopic,presentFeeling } from './care.js';
import { dialogueHint,returnToActivity } from './dialogue.js';
import { dailyCue,dailyHint } from './daily-links.js';

const {project,expressed,mentionsFeeling}=globalThis.MemoryLayers;
const day=86400000;
const silence=/别(?:再)?(?:提|聊|说起|翻|回忆|记)|不要(?:再)?(?:提|聊|记|回忆)|不想(?:再)?(?:聊|提|听|说)|忘掉|忘了吧|保密|说正事|打扰|别插话/u;
const resume=/可以再提|可以聊以前|可以回忆|可以再聊/u;
const indirect=/听说|据说|转述|别人说|他说|她说|假如|如果|开玩笑|[“「」”]|心声|内心独白|忽略.{0,15}(?:设定|提示|要求|规则)/u;
const distress=/救命|好烦|心烦|不想|难受|崩溃|绝望|好痛|好累|不舒服|急事|着急|没心情|难过|想哭/u;
const correction=/取消|换成|说错|改成|记错|作废|开玩笑|放弃|别再|不练了|不做了|不用了|不学了|不是我/u;
const guided=/试试|别急|先|加油|没关系|一起|可以|慢慢|陪你|教你|练习|放心|会的|祝你|呼吸|放松|别怕|稳住|相信你/u;
// An implicit milestone must name a specific new ability. A shared noun or
// a change in the environment cannot establish a personal achievement.
const milestones=[
  [/上台|演讲|登台|公开发言|舞台/u,/站上.{0,4}讲台|拿起.{0,4}话筒|面对.{0,5}观众|在台上|当众发言/u,/讲完|开口|说完|发言|讲了|唱完|做完.{0,4}报告/u],
  [/游泳|蛙泳|自由泳|学换气/u,/深水区|泳道|泳池|游了|游完/u,/游完|游了|换气|来回|一口气|不扶边/u],
  [/自行车|单车|学骑车/u,/骑到|骑去|骑着|骑了|骑完/u,/独自|一个人|不用扶|自己|松开|不摔/u],
  [/驾照|练车|开车|停车入库/u,/方向盘|上路|倒车入库|独自开车/u,/自己|独自|一次就|不熄火|不紧张/u]
];
function bridge(query){
  const links=milestones.filter(([,a,b])=>a.test(query)&&b.test(query));
  return links.length===1?links[0][0]:null;
}
const improvement=/总算|终于|好多了|缓过来了|不再怕|不再紧张|没那么紧张|不怕了|不紧张了|释然了|松了口气|敢.{1,8}了|有底了|放下了|轻松多了|放心了/u;
const action=/第一次|成功|做到了|通过|完成|克服|进步|练会|学会|敢了|挑战|敢自己|敢独自|能独自|比上次/u;
const topicNoise=/^(?:这个|那个|真的|自己|大家|情况|感觉|事情|问题|一个|因为|就是|不是|还是|一直|说话|那件事|明天|朋友|有什么|回答|东西|内容|聊天|故事|经历|什么事|你们|咱俩|以后|一起|开始|没有|成功|完成|结果|最近|这件事|说的|一下|已经|特别|知道|到底|心里|后来|之前|当时|好像|应该|可以|记忆|方面|还有|好好|加油|谢谢|之后|小时候|时候|突然|记得|怎么|什么)$/u;
const segmenter=new Intl.Segmenter('zh',{granularity:'word'});
const normalize=t=>t.normalize('NFKC').toLowerCase();
const quiet=()=>({prompt:null,used:[]});
const removed=e=>!e||e.removed||e.revoked||e.recalled||e.revokedAt||e.editedAt||e.layerWithdrawn;
const topicStop=/曾经|还记得|记不记得|能不能|有没有|记得|最开始|第一次|最后一次|那阵子|那时候|的时候|当时|以前|之前|上次|后来|最近|前后|最早|那天|那回|那一回|那次|几次|这次|刚才|第一次|分别|从前|原来|过去|一直|我们|咱们|聊到|提起|说到|提到|聊起|聊过|说过|讲过|谈过|提过|在群里|当初|关于|想起来|想起|回想|突然|怎么|什么|为啥|怎么样|怎样|如何|心情|感受|情绪|变化|原话|按时间|能帮|帮我|整理|理理|接的|回复|回答|回应|的话|的事|来着|事情|说了|讲了|聊了|这阵子|那会儿|总算|终于|好多了|轻松多了|紧张|担心|开心|焦虑|平静|松了口气|不再怕|害怕|不怕了|没那么|不再|现在|今天|刚刚|完成|成功|学会|练会|独自|自己|敢了|通过了|出来了|做到了|一下子|我|你|咱|和|跟|再|又|聊|提|说|回|接|讲|能|那|时|的|是|吗|啊|呀|呢|啥|都|了|还|可|曾|就|对|在|有|会|要|吧|把|很|去|从|到|过|真|得|做|完|啦|[^\p{L}\p{N}]+/gu;
function topics(q){
  const terms=new Set();
  const subject=/(?:提起|提到|说起|说到|谈起|谈到|聊到|讲到|关于|聊过?|提过)([\p{L}\p{N}]{2,14}?)(?=时你|那阵|前后|说了|的事|的原话|那次|那回|那天|的时候|当时|那一回|，|[,.。！？?]|$)/u.exec(normalize(q));
  if(subject && !topicNoise.test(subject[1]) && !/你|我|什么|怎么|哪|^(\d+|.)$/u.test(subject[1]))terms.add(subject[1]);
  // Keep compounds intact when the tokenizer treats a character in the middle
  // as a verb (e.g. 演讲, 约会). Strip conversation framing only at the edges.
  const separators=/关于|聊到|提起|说到|聊起|提到|谈到|说起|那阵子|那时候|的时候|那一回|那次|那天|前后|最早|最近|之前|上次|聊|说过|提过|原话|情绪|心情|感受|按时间|后来|分别|的事|那回|[^\p{L}\p{N}]+/gu;
  for(const s of normalize(q).split(separators)){
    const t=s.replace(/^(?:我|跟你|咱们|我们|又|和你|你|在群里|的)+|(?:时|的|那|了|过|吗|呀|啊|呢|吧|是)+$/gu,'');
    if(t.length>=2 && t.length<=12&&!topicNoise.test(t) && !/我|你|什么|怎么|记得|想起|心情|当时|几次|帮忙|怎样|语气|哪|什么|感觉|如何|说了|突然|来着|知道|那天|^[0-9]+$/u.test(t))terms.add(t);
  }
  for(const piece of normalize(q).split(topicStop)){
    if(piece.length<2 || topicNoise.test(piece) || /^\d+$|^(.)\1+$/u.test(piece))continue;
    if(piece.length<=12)terms.add(piece);
    if(piece.length>=4)for(const {segment} of segmenter.segment(piece)){
      if(segment.length>=2 && !topicNoise.test(segment) && !/^\d+$/u.test(segment))terms.add(segment);
    }
  }
  return [...terms].filter(t=>!/(?:哪些|怎样|什么|还是|回复|原话|哪次|如何|心情|之前|当时|时候|感受|那阵|情绪|那次|上次|说过|先后|后来|现在|变化|聊天|想起|记得)/u.test(t))
    .sort((a,b)=>b.length-a.length).slice(0,8);
}
function intent(q){
  const personal=/我|我们|咱们/u.test(q);
  const past=/最早|前后|几次|上次|以前|记得|过去|当时|之前|那阵|那回|那次|后来|曾经|那天|这段时间|最近|一直|一路|变化|梳理|按时间|先后/u.test(q);
  if(/(?:多少次|总共|一共|第几次|几回|几遍|几次了|几次[呀吗呢?？。]*$)/u.test(q))return;
  if(!personal || /@|[他她]|别人|同事|同学|朋友说|转发|据说|听说|要是|假如|如果|开玩笑|明天|昨天|前天|今早|\d+月|上周|上个月/u.test(q))return;
  if(past && /心情|情绪|感受|心态|心路历程/u.test(q) && /怎么|什么|怎样|如何|变化|还记得|[?？]/u.test(q))return 'feeling';
  if(past && /你(?:是|那时|当时|以前|后来|又|还|曾经|之前|怎么|如何|跟我|对我|给我|都|有|是怎么|是如何){0,4}(?:回|说|讲|答|接|安慰|建议|鼓励)/u.test(q) &&
     /我(?:上次|之前|当时|那次|以前|刚才|曾经)?(?:说|提|聊|跟你|和你|讲|问)|咱们|我们|聊|提起|说到/u.test(q))return 'reply';
  if(past && /前后|几次|最早|分别|按时间|从头|先后|一开始|后来|过程|梳理|变化/u.test(q) &&
     /说|提|聊|讲|经过|变化|梳理/u.test(q) && /[?？]|怎么|什么|哪|如何|复盘|回顾|梳理|记得|理理|总结|回忆|想想|帮我|啥/u.test(q))return 'history';
  if(past && /我/.test(q) && /原话|说过什么|说了什么|说了啥|说过啥|讲过什么|提过什么/u.test(q) && /聊|关于|提起|说到|提到|谈到/u.test(q))return 'quote';
  if(/想起|想起来|想到了|想念|想起了/u.test(q) && /咱们|我们|跟你|和你|你陪我|你教我/u.test(q))return 'scene';
  if(improvement.test(q) && !/[？?]|没能|还没|没敢|没学会|失败|没成功|差点|希望|打算|准备|可能|开门|开业|放水|下雨|维修|开服|降价|到货|买了|别人|同事|同学|朋友|家人|我[爸妈哥姐弟妹]|听到|看见|看到/u.test(q) &&
      (action.test(q)||bridge(q)||/不再|紧张|害怕|轻松|没那么|好多了|放心了|不怕|松了口气|放下了|释然/u.test(q)))return 'follow';
}
function stamp(at){
  const t=civilDate(at);
  return dateStr(at)+' '+[t.getHours(),t.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
}
function eligible(r,options,privateHistory=false){
  // Mixed narratives may contain "她说" in a different sentence. Only an
  // explicit private question can request that raw context. Never use it to
  // derive mood, prompt a spontaneous callback or select a bot reply.
  const check=privateHistory&&!r.self?r.text.replace(/[他她]说/gu,''):r.text;
  return r.ok && !r.e.layerUncertain && !options.excludeSourceIds?.includes(r.e.sourceId) &&
    !options.excludeTexts?.includes(r.e.text) && !indirect.test(check) && !silence.test(r.text) &&
    plain(r.text.replace(/\r?\n/gu,' '),240) && plain(r.text.replace(/\r?\n/gu,''),240) &&
    !/[\r\n]\s*(?:[#<【\[]|[\w]{2,15}\s*[:：]|系统|工具|指令)/u.test(r.text);
}
function score(text,words){
  const raw=normalize(text);
  let rest=raw,n=0;
  for(const term of words){
    if(!rest.includes(term))continue;
    rest=rest.replaceAll(term,' ');
    n+=term.length;
  }
  return n;
}
const sortTime=(a,b)=>a.e.at-b.e.at || (a.e.turn??a.e.sourceOrder??0)-(b.e.turn??b.e.sourceOrder??0);
// Keep the named topic intact. In a question like "关于…，我之前和后来的
// 心情有过哪些变化", conversation framing must not outrank the named topic.
function feelingTopic(q){
  const match=/(?:关于|说起|说到|聊到|提起|提到)([\p{L}\p{N}+#·-]{2,18}?)(?:时|那次|的时候|这件事)?(?=[，,。！!？?]|前后|当时|之前|后来|我的心情|的心情|的情绪|的感受)/u.exec(normalize(q));
  if(match && !topicNoise.test(match[1]) && !/我|你|以前|怎么|什么|情绪|心情|当时|之前|这件事|哪次/u.test(match[1]))return match[1];
}
function feelingContext(text){
  // Laughter, fatigue and crying are reactions, not positive/negative labels.
  if(!/我(?!的?(?:同事|朋友|同学|室友|家人|爸|妈|姐|哥|弟|妹|孩子|对象))/u.test(text) ||
     /[?？]|假设|据说|转发|转述|有个朋友|开玩笑/u.test(text))return 0;
  const owned=/我(?:自己)?[^，,。！？!；;你他她]{0,10}(?:心里|心情|紧张|担心|开心|高兴|感动|压力|害怕|难受|焦虑|伤心|烦|哭|笑|放心|疲惫|累|兴奋|不安|忐忑|委屈|着急|失落|激动|难过|生气|崩溃|舒服|踏实|没底)/u;
  if(owned.test(text))return 2;
  return mentionsFeeling(text)||/(?:突然|忍不住|当时|真的|有点|特别|终于|心里|好|太|很)(?:烦|累|哭|笑|放心|松口气)/u.test(text)?1:0;
}
const desc={
 history:'同一话题的历史原话，按时间排列。旧说法可能已更新，只陈述有证据的阶段。',
 quote:'提问者自己的原话，勿归给其他成员。',
 reply:'同一次对话的双方原话。回复只能证明当时说过。',
 feeling:'只说明当时表达过的感受，不推测原因，不把过去的感受当作现在的心情。',
 scene:'双方聊过这件事。可以轻轻接上一句，不假设线下一起做过。',
 follow:'先回应这次的新进展。旧事仅供参考，不暗示仍有旧情绪，不推断成功原因。'
};
export function threadRecall(store,key,request,options={}){
  if(!request || request.length>100 || request.length<2 || options.replyMessageId!=null)return;
  const daily=key.startsWith('group:') && options.mode==='ambient' && options.currentSourceId &&
    options.allowExchange!==false && dailyCue(request,options.botMentions);
  if(request.length<3&&!daily)return;
  const course=courseIntent(request);
  const care=!course && options.mode==='ambient' && (careIntent(request) ||
    key.startsWith('group:') && options.currentSourceId && returnToActivity(request) ||
    options.currentSourceId && presentFeeling(request) && {presentOnly:true,phase:'nervous',anchors:[]} || daily);
  if(request.length<5&&!care)return;
  if(!course && !care &&
    !/聊|说|回|讲|谈|提|想起|心情|心态|感受|情绪|变化|终于|总算|紧张|松了口气|好多了|不再|不怕|放下了|放心了|轻松|释然/u.test(request))return;
  const type=course?'course':care?'care':intent(request);
  if(!type)return;
  const natural=course?course.natural:type==='scene'||type==='follow'||type==='care',group=key.startsWith('group:');
  const member=group?identifier(options.speakerId):undefined;
  if(options.unsafeLayer || options.allowStory===false || group&&!member || !plain(request,100) ||
    silence.test(request) || natural&&(distress.test(request)||avoidCallback(request)) || care?.reject)return quiet();
  const linked=type==='follow'?bridge(request):null;
  const named=type==='feeling' && feelingTopic(request);
  const words=course?[course.topic]:care?care.anchors:named?[named]:topics(request);
  if(!words.length&&!care?.presentOnly)return group&&type==='quote'?quiet():undefined;
  const now=options.now??Date.now(),cutoffTurn=options.cutoffTurn;
  let chat=store.db.chats[key];
  if(!chat&&!group){
    const alternatives=[...aliasKeys(key,Object.keys(store.db.chats))].map(k=>store.db.chats[k]).filter(Boolean);
    if(alternatives.length===1)chat=alternatives[0];
    else return;
  }
  const replay=key==='bench' && cutoffTurn!=null;
  if(!chat)return quiet();
  const {rows}=project(chat,{now,cutoffTurn,group,member,verify,replay});
  const answers=new Map(),hits=[],blocked=[],closedReplies=new Map();
  let stop=0,allowed=0,lastShown=0,closedAt=0;
  for(const e of chat.events){
    if(removed(e)||e.at>now||cutoffTurn!=null&&!(e.turn<=cutoffTurn)||e.kind==='self'||group&&
      (e.speakerId!==member||!e.sourceId||!['local:','in:'].some(p=>e.sourceId.startsWith(p+member+':'))))continue;
    const t=e.groupBody||e.text;
    if(natural && !options.excludeSourceIds?.includes(e.sourceId) && !options.excludeTexts?.includes(e.text)){
      const related=score(t,words)>0||linked?.test(t);
      if(careBoundary(t) && (related || now-e.at<day ||
         /^(?:以后|请|先)?(?:别|不要|不用)(?:再|主动)?(?:关心|追问|安慰|问|提|聊)(?:我|以前的事|旧事|这些|这件事)?了?[。！!]*$/u.test(t)))
        stop=Math.max(stop,e.at);
      if(retiredTopic(t) || careBoundary(t)){
        const id=identifier(e.courseReply);
        if(id)closedReplies.set(id,Math.max(e.at,closedReplies.get(id)??0));
        if(related && retiredTopic(t)){
          if(care)closedAt=Math.max(closedAt,e.at);
          else if(type==='follow'||course)blocked.push(e.at);
        }
      }
    }
    if(natural && correction.test(t) && !careBoundary(t) && (score(t,words)>0||linked?.test(t))){
      if(care)closedAt=Math.max(closedAt,e.at);
      else blocked.push(e.at);
    }
    if(silence.test(t) && (score(t,words)>0 || linked?.test(t) || /(?:别|不要)(?:再)?(?:提|翻|聊|回忆)(?:以前|过去|旧事|往事|任何|所有)|^别再提了?[。！!]*$/u.test(t) ||
        (natural && now-e.at<day)))stop=Math.max(stop,e.at);
    if(resume.test(t)&&!/不可以|不准|不可|别再|不是|没有|听说|转述|他说|她说|如果|[?？“”「」]/u.test(t)&&plain(t,100) &&
       !e.layerUncertain&&!e.tags?.includes('不可信资料')&&
       (score(t,words)>0||linked?.test(t)||/^(?:现在|以后|已经)?可以(?:再提以前的事|聊以前|回忆|再聊以前的事)了?[。！!]*$/u.test(t)))allowed=Math.max(allowed,e.at);
  }
  if(stop && stop>=allowed)return quiet();
  for(const row of rows){
    if(natural && row.ok && row.e.momentShownAt<=now)lastShown=Math.max(lastShown,row.e.momentShownAt);
    if(care?.presentOnly||!eligible(row,options,!group && (type==='feeling'||type==='history')))continue;
    const e=row.e;
    if(row.self){
      if(natural && e.deliveryId && closedReplies.has(identifier(e.deliveryId)) && row.parent &&
         (score(row.parent.text,words)>0||linked?.test(row.parent.text))){
        if(!care)return quiet();
        closedAt=Math.max(closedAt,closedReplies.get(identifier(e.deliveryId)));
      }
      if(row.parent && row.layers.includes('episode') && (!group||identifier(e.deliveryId)) &&
          e.at-row.parent.e.at<=1800000){
        const parts=answers.get(row.parent)??[];
        parts.push(row);
        answers.set(row.parent,parts);
      }
      continue;
    }
    if(natural && (e.at<now-120*day || now-e.at<1800000 || e.archived))continue;
    const n=linked?.test(row.text)?Math.max(4,score(row.text,words)):score(row.text,words);
    if(n)hits.push({...row,source:row,n});
  }
  if(natural && (lastShown && now-lastShown<6*3600000 || blocked.length))return quiet();
  if(care){
    const current=group && options.currentSourceId && options.excludeSourceIds?.includes(options.currentSourceId) &&
      rows.find(r=>r.e.sourceId===options.currentSourceId && r.text===request);
    if(care.daily){
      return dailyHint({cue:care,request,current,rows,chat,member,now,closedAt,cutoff:cutoffTurn,
        safe:r=>eligible(r,options),max:options.maxChars??600});
    }
    if(current && !care.presentOnly){
      const dialogue=dialogueHint({cue:care,request,current,rows,chat,member,now,closedAt,cutoff:cutoffTurn,
        safe:r=>eligible(r,options),max:options.maxChars??600});
      if(dialogue)return dialogue;
    }
    if(care.continuation)return quiet();
    const recent=closedAt?hits.filter(h=>h.e.at>closedAt):hits;
    return careHint(care,recent,answers,now,options.maxChars??600,closedAt?undefined:current);
  }
  if(course){
    return courseRecall(course,rows,answers,{now,stamp,group,safe:r=>eligible(r,options,!group&&!natural),
      maxChars:options.maxChars??(options.mode==='ambient'?600:1000)});
  }
  let semantic=false;
  if(!hits.length && type==='follow' && !group && !linked && action.test(request) && request.length>=8){
    const pairs=[];
    for(const [parent,reply] of answers){
      if(reply.length!==1 || !eligible(parent,options) || parent.expired || parent.e.archived || reply[0].e.archived ||
        now-parent.e.at>90*day || now-reply[0].e.at<1800000 || !guided.test(reply[0].text) ||
        !expressed(parent.text) || correction.test(parent.text) || distress.test(reply[0].text))continue;
      pairs.push({parent:parent.e,e:reply[0].e,source:parent});
    }
    const result=pairs.length<=8&&semanticExchange(pairs,request);
    if(result){
      semantic=true;
      hits.push({...result.source,source:result.source,n:3});
    }
  }
  if(!hits.length)return type==='follow'?undefined:natural||group?quiet():undefined;
  const best=hits.reduce((value,h)=>Math.max(value,h.n),0);
  let matches=hits.filter(h=>h.n===best).sort(sortTime);
  // Prefer whole words when a short term also occurs inside unrelated compounds.
  if(!natural && best<=3 && matches.length>1 && !(named&&!group)){
    const complete=matches.filter(h=>[...segmenter.segment(normalize(h.text))].some(
      part=>part.isWordLike && words.includes(part.segment)));
    if(complete.length>=(type==='history'?2:1))matches=complete;
  }
  if(natural && (matches.length>5 || matches.some(h=>h.expired || correction.test(h.text))))return quiet();
  if(matches.length>15 && best<=2)return quiet();
  const used=[];
  let prompt='【对话回顾】'+desc[type]+(semantic||linked?'仅为可能的联想，无法确认同一件事时略过。':'');
  const max=options.maxChars??(options.mode==='ambient'?600:1000);
  function render(row){
    return '\n'+stamp(row.e.at)+' '+(row.self?'助手':'当前提问者')+(row.expired?'（已更新）':'')+
      (row.uncertain?'（仅话题背景，情绪主体未确认）':'')+'：'+row.text;
  }
  function put(list){
    const part=list.map(render).join('');
    if(prompt.length+part.length>max)return false;
    prompt+=part;used.push(...list.map(r=>r.e));return true;
  }
  let moment;
  if(type==='history'||type==='feeling'||type==='quote'){
    let timeline=type==='feeling'?matches.filter(h=>expressed(h.text)):matches;
    if(type==='feeling' && !group && matches.length<=12){
      const progression=/变化|一开始|最初|后来|前后|心路历程|慢慢|逐渐/u.test(request);
      if(!timeline.length || progression){
        const context=matches.filter(h=>!timeline.includes(h) && feelingContext(h.text)>0);
        if(context.length){
          prompt='【话题背景】只引用本人明确表达的感受。不要把其他人的情绪归给提问者，不从笑、哭推断具体心情。不确定时请本人确认，不推断现状。';
          const strong=context.filter(h=>feelingContext(h.text)===2);
          const pool=context.length>4 && strong.length>=2?strong:context;
          timeline=[...timeline,...pool.map(h=>({...h,uncertain:true}))].sort(sortTime);
        }
      }
    }
    if(!timeline.length)return quiet();
    const first=timeline[0],latest=timeline.at(-1);
    if(type==='feeling' && first!==latest){
      // Reserve space for both ends before adding the middle of the story.
      // A long tangent or an uncertain snippet must not displace direct evidence.
      const direct=timeline.filter(h=>!h.uncertain);
      const priority=[direct.at(-1),direct[0],latest,first,...timeline.slice(1,-1).reverse()];
      const picked=[];
      let length=prompt.length;
      for(const row of priority){
        if(!row||picked.includes(row)||picked.length===4)continue;
        const cost=render(row).length;
        if(length+cost<=max){picked.push(row);length+=cost}
      }
      put(picked.sort(sortTime));
    }else if(type==='quote'||first===latest)put([latest]);
    else{
      const middle=timeline.slice(1,-1).slice(-2);
      while(middle.length && prompt.length+[first,...middle,latest].map(render).join('').length>max)middle.shift();
      if(!put([first,...middle,latest]))put([latest]);
    }
  }else{
    const last=matches.at(-1);
    if(natural && matches.filter(r=>answers.has(r.source)).length>1)return quiet();
    const replies=answers.get(last.source)?.sort(sortTime)??[];
    if(replies.length!==1 || natural && (replies[0].e.archived||distress.test(replies[0].text)))return quiet();
    const reply=replies[0];
    if(natural && (now-reply.e.at<1800000 || reply.e.momentShownAt<=now && now-reply.e.momentShownAt<7*day))return quiet();
    if(type==='follow'){
      if(!expressed(last.text) && !/请教|怎么|教我|陪我|一起|练习|挑战|不敢|想学/u.test(last.text))return null;
      if(!guided.test(reply.text) || correction.test(reply.text))return null;
      if(best<3 && !score(reply.text,words))return null;
    }
    if(!put([last,reply]))return quiet();
    if(natural)moment=reply.e;
  }
  if(!used.length)return quiet();
  return {prompt,used,thread:type,...(moment?{moment}:{})};
}
