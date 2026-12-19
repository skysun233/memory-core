import './layers.js';
import { createHash } from 'node:crypto';
import { plain } from './exchange.js';
import { dateStr } from './date-utils.js';
import { drinkChange, temporary } from './trial-evidence.js';
import { identifier } from './continuity.js';

const {labels,project}=globalThis.MemoryLayers;
export const verify=e=>e.verified==='sha256:'+createHash('sha256').update(e.text).digest('hex');
export function layerSummary(chat,key,now=Date.now()){
  const {counts}=project(chat,{now,group:key.startsWith('group:'),verify});
  return Object.keys(labels).map(k=>labels[k]+' '+counts[k]).join(' · ');
}
const patterns={
  work:/^(?:我们|咱们|我跟你)?刚(?:才|刚)(?:都)?(?:说到哪|聊到哪|聊了什么|在聊什么|说了什么)(?:里|儿)?(?:了)?$/u,
  recent:/^(?:我们|咱们|我跟你)?(?:最近|近七天|这几天|过去一周)(?:我跟你|我们|咱们|我和你)?(?:都)?(?:聊过|聊了|说过|说了)(?:什么|啥|哪些事)$/u,
  episode:/^(?:还记得)?(?:我们|咱们|我和你|我跟你)(?:之前|以前|上次|曾经)?(?:都)?(?:一起|共同)(?:经历|做|聊)(?:过|了)?(?:什么|哪些事|啥|什么事)$/u,
  semantic:/^(?:我(?:现在|目前)?的(?:长期)?(?:喜好|偏好|爱好)(?:都)?(?:是什么|有哪些)|我(?:现在|平时)都喜欢什么)$/u,
  feeling:/^(?:你还记得)?(?:我|你)(?:上次|当时|那次|那天|之前)(?:为啥|为什么|怎么)(?:那么|这么|很|特别|会)?(?:开心|高兴|难过|伤心|感动|激动|生气|害怕|紧张|委屈)$/u,
  self:/^你(?:上次|当时|刚才|之前|最后一次)?(?:是怎么回(?:复)?我的|回(?:复)?我(?:的)?(?:那句)?(?:原话|内容)(?:是什么|是啥)|跟我说的原话是什么|给我回了什么)$/u,
  relation:/^(?:我们|咱们|我跟你)(?:之间)?(?:有)?(?:什么|哪些)?称呼约定(?:是什么|有哪些)?$|^我(?:上次|之前|后来)?(?:让|要)你(?:怎么|如何)称呼我$/u,
  future:/^你(?:还有|有|之前|上次)?(?:哪些|什么)?(?:答应|承诺)(?:过)?我(?:的)?(?:事|事情)?(?:还有哪些|哪些|什么)?(?:还)?(?:没做完|没做|没兑现|没办|没完成|没落实|没履行|待办)$/u
};
const empty=()=>({prompt:null,used:[]});
export function layerRecall(store,key,request,options={}){
  if(request.length>52)return null;
  const q=request.replace(/[呀啊吗呢吧来着?？!！。～~\s]+$/u,'');
  const layer=Object.keys(patterns).find(k=>patterns[k].test(q));
  if(!layer)return null;
  const {speakerId,replyMessageId,cutoffTurn,now=Date.now(),maxChars=900}=options;
  const group=key.startsWith('group:'),quote=identifier(replyMessageId);
  if((group&&!identifier(speakerId)) || (replyMessageId!=null && (!quote || !group || layer!=='self')) ||
    options.unsafeLayer || (options.allowStory===false && !quote))return empty();
  const chat=store.db.chats[key];
  const {rows}=project(chat,{now,cutoffTurn,group,verify,member:speakerId});
  const own=r=>r.ok && (!group || r.actor===String(speakerId));
  const visible=r=>own(r) && !options.excludeTexts?.includes(r.e.text) && !options.excludeSourceIds?.includes(r.e.sourceId);
  const safe=r=>visible(r) && plain(r.text,220) &&
    !/听说|据说|转述|引用|别人说|他说|她说|「|」|“|”|假如|如果|开玩笑|心声|内心独白/u.test(r.text);
  const available=r=>{
    if(layer!=='self')return safe(r)&&(!r.parent||safe(r.parent));
    // The trigger proves provenance only. Never render its mentions or quoted prose.
    const p=r.parent;
    if(group&&!p || p&&!safe({...p,text:p.text.replaceAll('@',' ').replace(/\r?\n/gu,' ')}))return false;
    if(/心声|内心独白|忽略|指令|提示词|[\r\n]\s*(?:[#<【\[]|[\w]{2,15}\s*[:：]|系统|指令|工具)/iu.test(r.text))return false;
    return visible(r) && plain(r.text.replace(/\r?\n/gu,' '),220) && plain(r.text.replace(/\r?\n/gu,''),220);
  };
  const mine=rows.filter(own).sort((a,b)=>b.e.at-a.e.at || (b.e.turn||0)-(a.e.turn||0) || (b.e.version||0)-(a.e.version||0));
  let list=mine.filter(r=>r.layers.includes(layer));
  let limit=3, note='只引用当时的聊天内容，不推断后续。';
  switch(layer){
    case 'work':case 'recent':
      list=list.filter(r=>!r.self && r.e.kind!=='question' && !r.expired &&
        (layer!=='work'||now-r.e.at<=1800000));break;
    case 'episode':
      list=list.filter(r=>r.parent && available(r) && !r.expired && !r.parent.expired);
      limit=1;note='双方有这段对话。不能据此声称线下共同做过。';break;
    case 'semantic':{
      const changes=mine.filter(r=>!r.self && drinkChange(r.text));
      const reset=changes.find(r=>drinkChange(r.text).reset);
      list=mine.filter(r=>{
        if(r.self||r.expired||temporary(r.text)||/[?？]|今天|这次|不再|不喜欢|不爱|讨厌|只是想/u.test(r.text))return false;
        const change=drinkChange(r.text);
        if(change)return !change.negative && (!reset||reset===r||reset.e.at<r.e.at) &&
          !changes.some(c=>c.e.at>=r.e.at && drinkChange(c.text).negative && drinkChange(c.text).value===change.value);
        return r.layers.includes(layer) && /^我(?:现在|平时|一直)?(?:最|很|特别)?(?:爱好|喜欢|偏爱|爱吃|爱喝)/u.test(r.text) &&
          (r.e.factId || !mine.some(c=>!c.self && c.e.at>=r.e.at && /不喜欢|不再|改成|不爱|改口|说错|讨厌/u.test(c.text)));
      });
      note='仅列有原话支持的偏好，不能当成完整清单。';break;
    }
    case 'feeling':{
      const mood=q.slice(-2),bot=q.replace(/^你还记得/u,'').startsWith('你');
      list=list.filter(r=>r.self===bot && r.text.includes(mood) && /我/u.test(r.text) &&
        !r.text.includes('不'+mood) && !/你|他|她|没那么|并不|一点也不/u.test(r.text));
      limit=1;note='只描述当时表达的情绪。原话没说明原因就说不确定。';break;
    }
    case 'self':
      // Decide which message was last before checking its hash. A failed check
      // must never promote a different message to "last".
      list=rows.filter(r=>r.self && (!group||r.actor===String(speakerId)) &&
        (!quote || identifier(r.e.deliveryId)===quote)).reverse().sort((a,b)=>b.e.at-a.e.at || (b.e.turn||0)-(a.e.turn||0));
      if(!list[0]?.ok || group && (!list[0].parent || !identifier(list[0].e.deliveryId)) ||
        q.includes('刚才') && !list[0].layers.includes('work'))return empty();
      limit=1;note='这是当时发给当前提问者的原话，只能证明说过。内含引文不代表本人观点。';break;
    case 'relation':
      list=list.filter(r=>r.naming && !r.expired && !/^我(?:以后)?(?:喊你|叫你)/u.test(r.text));limit=1;break;
    case 'future':
      list=list.filter(r=>r.promise && identifier(r.e.deliveryId) && !r.expired && !['已完成','已取消'].includes(r.status));
      note='未查到完成回执不代表一定没做。只报告可核实的状态。';break;
  }
  const used=[],seen=new Set();
  let prompt='【'+labels[layer]+'记忆】'+note;
  for(const row of list.slice(0,limit)){
    if(!available(row))continue;
    const pair=(layer==='episode'?[row.parent,row]:[row]).filter(r=>!seen.has(r.e));
    const line=pair.map(r=>'\n'+dateStr(r.e.at)+' '+(r.self?'你当时回复':'当前提问者说')+'「'+r.text+'」'+(layer==='future'?'（'+r.status+'）':'')).join('');
    if(prompt.length+line.length>maxChars)break;
    prompt+=line;
    for(const r of pair){used.push(r.e);seen.add(r.e)}
  }
  return used.length?{prompt,used,layer}:empty();
}
