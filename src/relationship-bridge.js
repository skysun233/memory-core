import {createHash} from 'node:crypto';
import {signal,milestone,relationship} from './relationship.mjs';
import {safeTrigger} from './exchange.js';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validId=x=>Number.isSafeInteger(x) || (typeof x==='string' && /^[\p{L}\p{N}_.:-]{1,128}$/u.test(x));
const distress=/气死|烦死|心情(?:很)?(?:差|不好)|难过|生气|不开心|好烦|委屈|讨厌你|不理你|别理我|想静静|心累|想哭|伤心/u;

export function quietNow(text){
  return signal(text)==='boundary' || (distress.test(text) &&
    !/还记得|上次|那天|以前|当时|回忆|为什么|怎么哄|不再生气|不生气了/u.test(text));
}

export function transientSignal(text,profile){
  const state=signal(text);
  if(state==='boundary')return 'boundary';
  if(state==='uncertain' && /开玩笑|开个玩笑|逗你|反话|玩梗|整活|才怪|假装|狗头/u.test(text))return state;
  if(state==='moment' && (distress.test(text)||/不喜欢你(?:了)?[。！!]*$/.test(text)))return state;
  if(profile && ['moment','indirect','uncertain'].includes(state))return state;
}

function proof(key,e,link){
  return digest([key,e.id,e.sourceId,e.at,e.speakerId,e.text,e.groupBody,link.parent,link.pinned]);
}
export function storyLink(key,entry,body){
  if(!milestone(body)||!safeTrigger(entry)||entry.isAnonymous||entry.noMemory||entry.replyConflict||entry.authorConflict||
     entry.quoteId!=null||entry.revokedAt||entry.archived||entry.fromAgent||entry.removed)return;
  const parent=entry.replyMessageId;
  if((parent!=null || key.startsWith('group:')) && !validId(parent))return;
  if(entry.mid!=null ? !validId(entry.mid) : entry.id!=null && !validId(entry.id))return;
  return {parent:parent==null?null:String(parent),pinned:entry.memoryPinned===true};
}
export function sealStory(key,e,link){
  e.story={...link,proof:proof(key,e,link)};
}

export function storyRecall(store,key,question,options){
  const command=/^回忆\s*我们的(故事|历史)[。？?]?$/u.exec(String(question||'').trim());
  const query=String(question||'').trim();
  const affinity=options.affinityEnabled===true && /^(?:你对我的好感度(?:是多少|有多少)?|查询我的好感度|我们的好感度)[？?。]*$/u.test(query);
  if(!command && !affinity && options.botMoodEnabled!==true)return;
  const group=key.startsWith('group:'), now=options.now??Date.now();
  const speaker=String(options.speakerId??'');
  const unavailable={prompt:'暂时没有能核实的共同记录。',used:[]};
  if((group && !speaker)||options.allowStory===false)return command||affinity?unavailable:undefined;
  if(!command && !affinity)return moodRecall(store,key,query,options,now,speaker);
  const scope={tenant:'local',kind:group?'group':'private',room:digest(key),agent:'assistant',
    speaker:digest(group?speaker:key)};
  const chat=store.db.chats[key];
  const visible=e=>e.at<=now && (options.cutoffTurn==null || e.turn<=options.cutoffTurn);
  const refs=new Map();
  function read(){
    refs.clear();
    const rows=[], sent=new Map();
    for(const e of chat.events){
      if(!visible(e)||e.kind!=='self'||!validId(e.deliveryId))continue;
      const mid=String(e.deliveryId);
      sent.set(mid,sent.has(mid)?null:e);
    }
    for(const e of chat.events){
      if(!e.story||e.story.invalid||!visible(e)||!safeTrigger(e)||e.archived||e.revokedAt||e.replyConflict||e.authorConflict||
        ((group || (speaker && e.speakerId)) && e.speakerId!==speaker)||options.excludeSourceIds?.includes(e.sourceId)||
        options.excludeTexts?.includes(e.text)||e.story.proof!==proof(key,e,e.story))continue;
      const parent=sent.get(e.story.parent);
      if(group||e.story.parent!=null){
        if(!parent||!safeTrigger(parent)||parent.archived||parent.revokedAt||
           parent.recipientId!==speaker||!parent.verified||!parent.tags?.includes('来源:已发送')||
           options.excludeSourceIds?.includes(parent.sourceId)||!store.verifySelf(key,parent.id,parent.text))continue;
        refs.set(parent.id,parent);
        rows.push({...scope,id:parent.id,author:scope.agent,role:'assistant',at:parent.at,text:parent.text,
          recipient:scope.speaker,confirmed:true});
      }
      refs.set(e.id,e);
      rows.push({...scope,id:e.id,author:scope.speaker,role:'human',at:e.at,text:e.groupBody||e.text,
        replyTo:parent?.id,recipient:scope.agent});
    }
    return rows;
  }
  const api=relationship({...scope,clock:()=>now,read,
    authorize:()=>!!chat && store.db.chats[key]===chat,
    verify:(_,row)=>refs.has(row.id),isPinned:(_,row)=>refs.get(row.id)?.story?.pinned===true});
  if(affinity){
    const a=api.inspect({affinity:true}),b=api.inspect({affinity:true});
    if(!b.entries.length||a.version!==b.version)return unavailable;
    const count=b.entries.length;
    return {prompt:'近90天可核实的共同经历或感谢共涉及'+count+'天。好感度参考值 '+(count*10)+'/100，仅表示互动熟悉程度，不代表真实感情。',
      used:[...new Set(b.ids)].map(id=>refs.get(id)).filter(Boolean)};
  }
  if(command&&['最早','初识','难忘'].includes(options.selection)){
    const selected={selection:options.selection,historical:true,limit:1};
    const first=api.inspect(selected),last=api.inspect(selected);
    if(!first.entries.length||first.version!==last.version)return unavailable;
    const e=last.entries[0],when=new Date(e.at+28800000).toISOString().slice(0,10);
    const detail=e.detail===e.type?'我们初次见面':e.detail;
    const prompt=(options.selection==='难忘'?'我想起了这件事。':'我能核对到的最早一条记录是 ')+when+
      (e.type==='感谢'?'，你当时特意跟我道了谢，提到了「':e.type==='约定'?'，你提到我们的约定是「':'，你当时提到「')+
      detail+'」。'+(options.selection==='难忘'?'':'更早有没有过，我还不能确定。');
    return {prompt,used:[...new Set(last.ids)].map(id=>refs.get(id)).filter(Boolean)};
  }
  const used=[];
  const prompt=api.answer('回忆 我们的'+command[1],ids=>{
    for(const id of new Set(ids))if(refs.has(id))used.push(refs.get(id));
  });
  if(prompt.length>(options.maxChars??Infinity))return unavailable;
  return {prompt,used};
}

function moodRecall(store,key,query,options,now,speaker){
  const ask=/^(?:你|你现在|你今天)(?:的)?心情(?:怎么样|如何|好吗|好不好)[呀啊嘛]?[？?。!！]*$/u.test(query);
  if(!ask && !/^(?:早安|晚安|你好呀|早上好|晚上好)[~～呀啊!！。]*$/u.test(query))return;
  const rows=store.db.chats[key]?.events||[];
  let latest,feeling;
  for(const e of rows){
    if(e.kind!=='self'||!safeTrigger(e)||e.archived||e.revokedAt||e.at>now||now-e.at>=10800000||
       (options.cutoffTurn!=null && !(e.turn<=options.cutoffTurn))||
       (key.startsWith('group:') && e.recipientId!==speaker)||!e.verified||!e.tags?.includes('来源:已发送')||
       options.excludeSourceIds?.includes(e.sourceId))continue;
    const m=/^我(?:今天|现在|刚刚)?(?:心情)?(?:有点|很|真|好|特别|挺)?(开心|高兴|兴奋|平静|放松|疲惫|累|难过|沮丧|不开心|紧张|生气|好多了)(?:了|呀|啊|啦)?[。！!～~]*$/u.exec(e.text.trim());
    if(!m||latest?.at>e.at||!store.verifySelf(key,e.id,e.text))continue;
    feeling=latest?.at===e.at && feeling!==m[1]?null:m[1];
    latest=e;
  }
  if(!latest||!feeling||feeling==='好多了')return;
  const intensity=now-latest.at<3600000?'近期':'已淡化';
  return {prompt:'助手自己'+intensity+'的心情表达：'+feeling+'。仅供语气参考，不能据此推断对方的心情或原因。',used:[latest]};
}
