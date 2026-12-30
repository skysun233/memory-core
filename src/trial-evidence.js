import { inspectWrite } from './guard.js';
import { civilDate } from './civil-time.js';

export const temporary = s => /^(?:我)?(?:今天|今晚|今早|这次|一会儿|这顿|这回|现在就|刚刚)(?:我)?(?:只|特别|突然|有点|就)?(?:想要?[吃喝]|不想[吃喝]|要[吃喝]|不吃|不喝|喝了|吃了|来一杯)/u.test(s);
export function authored(entry) {
  let text=String(entry.text??'').trim();
  const quote=entry.quote?.text ?? entry.quotedText;
  if(typeof quote==='string' && quote.trim() && text.startsWith(quote.trim())) {
    const rest=text.slice(quote.trim().length);
    if(!rest || /^[\s：:]/u.test(rest)) text=rest.replace(/^[\s：:]+/u,'');
  }

  return text.split(/\r?\n/u).filter(line=>!/^\s*(?:>|》|引用[：:]|\[引用[^\]]*\]|【引用[^】]*】|回复.{1,24}[：:]\s*[「“"])/u.test(line)).join('\n').trim();
}

export function drinkChange(s) {
  if(temporary(s) || /[?？]|听说|如果|可能|打算|想喝|想试|据说|说我|假如|也喜欢|偶尔/u.test(s))return null;
  const correction=/^(?:我)?(?:改主意了|改口了?|改变主意了|刚才说错了|说错了|纠正一下|更正一下|更正)[，,：:\s]+(?:我)?/u
  const corrected=correction.test(s)
  if(corrected)s='我'+s.replace(correction,'')
  const m=/^我(?:现在|已经|后来|以后|一直|平时|最近|从今以后|现在已经)?(改喝|改成喝|换成喝|只喝|最喜欢喝|最爱喝|爱喝|喜欢喝|不喝|不再喝|不喜欢喝|开始喜欢喝|最喜欢|喜欢|改成)([\p{L}]{1,12}?)(?:了|啦|哦)?[。！!]*$/u.exec(s);
  if(!m || !/(?:茶|咖啡|牛奶|可乐|果汁|豆浆|汽水|乌龙|龙井|普洱|拿铁|美式|白开水|酸奶|柠檬水|苏打水)$/u.test(m[2]))return null;
  return {value:m[2],negative:m[1].startsWith('不'),reset:corrected||/改|换|只喝|最/.test(m[1])};
}

const blank={prompt:null,used:[]};
export function preferenceAnswer(events,q,now,budget){
  if(!/(?:喜欢喝|爱喝|改喝|平时喝|喝什么|喝啥|喝哪|喝的是什么|喝的是啥)/u.test(q)
    || !/什么|啥|哪|怎么变/u.test(q) || /今天想|想喝|明天|打算|建议|推荐|给我买|你喜欢|他|她|爸|妈|朋友|一起/u.test(q))return null;
  const month=/(?:([0-9]{4})年)?(1[0-2]|[1-9]|十一|十二|十|[一二三四五六七八九])月/u.exec(q);
  const monthNo=month && (Number(month[2])||' 一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ').indexOf(month[2]));
  const past=/以前|曾经|原来|最初|一开始|过去|之前/u.test(q);
  const changes=[];
  for(const e of events){
    if(e.removed || e.who==='self' || e.kind==='question' || e.tags?.includes('不可信资料'))continue;
    const t=e.groupBody||e.text;
    const change=drinkChange(t);
    if(!change)continue;
    const check=inspectWrite(t);
    if(!check.allow||check.untrusted) continue;
    changes.push({e,...change});
  }
  if(!changes.length)return null;
  changes.sort((a,b)=>a.e.at-b.e.at || (a.e.turn||0)-(b.e.turn||0));
  let rows=changes;
  if(month){
    const year=Number(month[1]||civilDate(now).getFullYear());
    rows=changes.filter(({e})=>{const d=civilDate(e.at);return d.getFullYear()===year && d.getMonth()+1===monthNo});
  }else if(past){
    rows=/最初|一开始/u.test(q)?changes.slice(0,1):changes.slice(0,-1);
    if(changes.length===1)rows=changes;
  }else{
    const active=new Map();
    for(const item of changes){
      if(item.reset)active.clear();
      if(item.negative && item.value==='茶')for(const key of active.keys())if(/茶$|乌龙|龙井|普洱/u.test(key))active.delete(key);
      active.set(item.value,item);
    }
    rows=[...active.values()].sort((a,b)=>a.e.at-b.e.at);
  }
  if(/茶/u.test(q)) rows=rows.filter(x=>/茶$|乌龙|龙井|普洱/u.test(x.value));
  if(!rows.length)return blank;
  const title=past||month?'【历史饮品原话，仅代表当时】':'【最近有效的饮品表述，注意否定】';
  const used=[],lines=[];
  let size=title.length;
  for(const {e} of rows.slice(-5).reverse()){
    const date=civilDate(e.at);
    const line='· '+date.getFullYear()+'年'+(date.getMonth()+1)+'月'+date.getDate()+'日 '+(e.speakerId?e.who:'用户')+'：'+(e.groupBody||e.text);
    if(size+line.length+1>budget)break;
    size+=line.length+1;lines.unshift(line);used.unshift(e);
  }
  return used.length?{prompt:[title,...lines].join('\n'),used}:blank;
}

export function sentStatus(entry){
  const ack=entry.receipt
  if(ack?.recalled||ack?.withdrawn||ack?.revoked||ack?.revokedAt||ack?.deleted||
     ['revoked','withdrawn','recalled','retracted','deleted'].includes(ack?.status)||
     ['withdrawn','recalled','retracted','deleted'].includes(entry.status))return '撤回'
  if(ack?.failed||ack?.success===false||ack?.ok===false||['failed','error'].includes(ack?.status))return '失败'
  if(entry.recalled||entry.revoked||entry.revokedAt||entry.withdrawn||entry.retracted||entry.status==='revoked')return '撤回';
  if(entry.draft||entry.pending||['draft','pending','queued','sending'].includes(entry.status))return '待发';
  if(entry.failed||entry.ok===false||entry.success===false||['failed','error'].includes(entry.status))return '失败';
  const receipt=entry.receipt;
  if(['string','number'].includes(typeof entry.messageId) && receipt?.messageId!=null && String(entry.messageId).trim() && String(receipt?.messageId??'')===String(entry.messageId)
    && receipt.status==='delivered' && receipt.success!==false && (!receipt.to || receipt.to===entry.to))return '送达';
  return '发送';
}

export function actionEvidence(events,q,owner){
  const payer=/^(?:上次|之前|那次|这次)?([\p{L}\d]{2,12}?)(?:的)?(?:钱|费用|款|费)?(?:是)?谁(?:先)?(?:垫付|垫|付款|付钱|付)(?:的|了)?[？?。]*$/u.exec(q);
  const progress=/^(.{1,15}?)(?:的)?(?:准备|打算|说要|有没|有没有|已经)?(画|做|写|编|修|剪)(?:完|好|完了|好了)?(?:了)?(.{2,14}?)(?:了)?(?:吗|没|没有)[？?。]*$/u.exec(q);
  if(!payer && (!progress||!owner))return null;
  const topic=payer?payer[1]:progress[3];
  const matches=[];
  for(const e of events){
    if(!e.speakerId || e.removed || e.tags?.includes('不可信资料') || (!payer && e.speakerId!==owner))continue;
    const t=e.groupBody||e.text;
    if(!t.includes(topic)||t.length>110||/听说|据说|[他她]说|如果|假如|[?？「“”」"：:>]|转述|引用/u.test(t))continue;
    const check=inspectWrite(t);
    if(!check.allow||check.untrusted)continue;
    const compact=t.replace(/的|[，,\s]/gu,'');
    if(payer){
      const pos=compact.indexOf(topic);
      if(pos!==0 || !/^(?:钱|费用|款|费)?我(?:来|已经|刚才|先|来先|先来)?(?:垫付|垫|付钱|付了|付款)/u.test(compact.slice(topic.length)))continue;
    }else if(!compact.includes(progress[2]) || !/^我(?:已|已经|准备|打算|要|还没|没|正在|刚刚|刚|在)?(?:画|做|写|编|修|剪)/u.test(compact))continue;
    matches.push(e);
  }
  if(!matches.length)return blank;
  if(new Set(matches.map(e=>e.speakerId)).size!==1)return blank;
  const event=matches.sort((a,b)=>b.at-a.at||(b.turn||0)-(a.turn||0))[0];
  if(events.some(x=>x.at>event.at && (x.groupBody||x.text).includes(topic) && /改由|取消|不用|换人|不垫|记错|说错|作废/u.test(x.text)))return blank;
  return {event,title:payer?'【本人付款表述，认领不等于已支付】':'【本人进度原话，计划不等于完成】'};
}
