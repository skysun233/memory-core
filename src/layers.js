// Pure projection shared by the offline viewer and the plugin. No event is modified.
(() => {
  const labels = Object.freeze({work:'工作',recent:'短期',episode:'情景',semantic:'语义',
    feeling:'情感',self:'自我',relation:'关系',future:'前瞻'});
  const colors = Object.freeze({work:'#68ffdc',recent:'#70c8ff',episode:'#bc95ff',semantic:'#ccdfff',
    feeling:'#ff91bc',self:'#ffd176',relation:'#66dfbc',future:'#ffa46e'});
const unsafe = /[?？「」“”『』<>@]|听说|据说|转述|开玩笑|才怪|假如|如果|可能|也许|还没想好|不知道|隐私|别记|保密|不要记|秘密|密钥|验证码|口令|性骚扰|咱们群|我们群/u;
const cancel = /^(?:我)?今天的?(?:主要)?(?:任务|计划|安排)(?:先|临时|已经|全都|都)?(?:取消|作废)(?:了)?$/u;
const plan = /^(?:(?:我的)?(?:计划|任务|安排)(?:改了|有变)[，,]\s*)?(?:我)?今天(?:我)?(?:的?(?:主要|首要)?(?:任务|计划|安排)(?:是|[:：])|(?:主要|重点|优先)(?:是|要)?|(?:就)?改(?:成|为)|(?:打算|准备|计划))\s*(.{2,45})$/u;

// Interpret relative dates at the time the member wrote the message.
function readDayPlan(text,inspectWrite) {
  if (typeof text !== 'string' || unsafe.test(text)) return null;
  const line = text.trim().replace(/[。！!]+$/u, '');
  if (/^(?:我)?明天/u.test(line)) {
    const next = readDayPlan(line.replace('明天','今天'),inspectWrite);
    return next && {...next, offset:1};
  }
  if (cancel.test(line) || /^(?:我)?今天(?:的)?(?:主要)?(?:任务|安排|计划)(?:临时)?取消(?:了)?$/u.test(line)) return { cancelled: true };
  const match = plan.exec(line);
  if (!match) return null;
  const task = match[1].trim();
  // This slot represents a stated plan. Progress, open questions and quoted
  // messages belong to other retrieval paths.
  if (task.length < 2 || /[。！!；;\n\r]|不(?:用|再|做|想)|已经|完成了|做完了|没有|取消|(?:吗|吧|呢)$/u.test(task)) return null;
  const check = inspectWrite?.(line) ?? {allow:true};
  return check.allow && !check.untrusted ? { task } : null;
}

  const day=86400000;
  const hidden=e=>!e || e.removed || e.recalled || e.revoked || e.revokedAt || e.editedAt ||
    e.noMemory || e.private || e.forwarded || e.isForward || e.authorConflict || e.replyConflict ||
    typeof e.text!=='string' || !e.text.trim();
  const sent=e=>Array.isArray(e.tags) && e.tags.includes('来源:已发送') && /^sha256:[a-f0-9]{64}$/.test(e.verified);
  const named=/^(?:你)?(?:以后|下次|今后)?(?:可以)?(?:就)?(?:叫我|喊我|称呼我)|^我(?:以后)?(?:叫你|喊你)|^别(?:再)?叫我/u;
  const feeling=/我(?:今天|当时|现在|那天|真的|好|很|特别|有点|太|真|超|非常|好像|挺|还是|真是|觉得|感到|不){0,5}(?:开心|快乐|害怕|高兴|难过|感动|激动|生气|委屈|伤心|紧张|失落|担心|焦虑|幸福|惊喜|沮丧)/u;
  const promise=/^(?:好[的呀啊]?[,，。 ]*)?我(?:答应你|保证|会|明天|待会儿?|稍后|下次|今晚|一会儿?).{0,12}(?:帮你|给你|发你|提醒你|陪你)/u;
  function unique(map,id,item){
    if(id!=null && id!=='')map.set(String(id),map.has(String(id))?null:item);
  }
  const mood=/开心|高兴|紧张|激动|难过|难受|担心|害怕|委屈|焦虑|生气|伤心|失落|感动|好烦|忐忑|心疼|吓死|兴奋|心累|好累|没底|心慌|松了口气|发愁|崩溃|压力|放心了|安心了|轻松多了|好多了|缓过来了|平静了|释然了|沮丧|骄傲|自豪|放下了|不再怕|不怕了|没那么怕|踏实了|如释重负|平复了|放松了|走出来了/u;
  // A physical reaction can be recalled, but does not by itself establish
  // a specific emotion (e.g. laughing from embarrassment).
  const reaction=/心里|心情|不安|着急|舒坦|舒服|不知所措|无助|郁闷|难熬|烦躁|有点烦|挺烦|好累|真累|很累|累坏|想哭|哭了|眼泪|笑了|笑出|忍不住笑|想笑|哭笑不得|如释重负|心酸|暖心|温暖|纠结|担忧|放下心|踏实|安心/u;
  function expressed(text){
    if(!(mood.test(text)||reaction.test(text)) || /假如|听说|转述|据说|如果|[？?]|开玩笑|[「“]/u.test(text))return false;
    const third=/你|她|他|别人|同事|朋友|爸|妈|哥|姐|弟|妹|大家|同学|孩子|老师|老板|对方|家人/u;
    const clauses=text.split(/[,，。！!；;\n]/u);
    return clauses.some((s,i)=>{
      if(!(mood.test(s)||/不安|着急|郁闷|心酸|无助|担忧|烦躁|有点烦|很累|踏实|安心/u.test(s))||
        /别担心|不用担心|不要|应该|可能会|看起来|让人|会不会|是不是|希望|祝你|替.+开心/u.test(s))return false;
      const before=s.split(mood.test(s)?mood:reaction)[0].trim();
      if(/(?:他|她|别人|有人|同事|朋友|你)说/u.test(s) || /(?:他|她|别人|有人|同事|朋友|你)说[：:]?$/u.test(clauses[i-1]||''))return false;
      if(third.test(before)||/我(?:的)?[\p{L}]{1,6}(?:说|觉得|看着|好像|显得)$/u.test(before))return false;
      if(/我(?:自己)?(?:今天|这次|当时|真的|一直|竟然|突然|就|都|很|特别|有点|挺|太|真|非常|好|觉得|感到|心里|还是|有些|很是|没那么|不|总算|终于|已经|有点儿){0,6}$/u.test(before))return true;
      if(i>0 && third.test(clauses[i-1]))return false;
      if(i>0 && /我/u.test(clauses[i-1]) && !/说|听|别人/u.test(clauses[i-1]) && before.length<=12)return true;
      return /^(?:现在|后来|当时|今天|那天|真的|已经|有点|好|特别|太|很|终于|挺|真|不再|不|还是|更|没那么|其实|心里|突然|可|超|非常|又|还|都|差点|总算|一下子|有点儿|感觉|一下|心里有点|有些|莫名){0,6}$/u.test(before) ||
        (/我/u.test(before) && !/我(?:的)?[^\s，。]{1,6}说/u.test(before));
    });
  }
  function project(chat,{now=Date.now(),group=false,cutoffTurn,verify,viewer=false,member,replay=false}={}){
    const rows=[],ids=new Map(),sources=new Map(),deliveries=new Map(),end=new Map();
    const counts=Object.fromEntries(Object.keys(labels).map(k=>[k,0]));
    const visibleAt=e=>e && !(e.at>now) && (cutoffTurn==null || Number.isInteger(e.turn)&&e.turn<=cutoffTurn);
    for(const e of chat?.events||[]){
      if(!visibleAt(e))continue;
      unique(ids,e.id,e);
      unique(sources,e.sourceId,e);
      if(e.kind==='self')unique(deliveries,e.deliveryId,e);
    }
    for(const chain of Object.values(chat?.facts||{})){
      if(!Array.isArray(chain))continue;
      const starts=cutoffTurn==null?null:new Set(chain.filter(n=>n && ids.get(String(n.eventId))).map(n=>n.validFrom));
      for(const v of chain){
        if(!v?.eventId || !v.validTo || v.validTo>now)continue;
        if(starts && !starts.has(v.validTo))continue;
        end.set(v.eventId,v.validTo);
      }
    }
    const byEvent=new Map(),plans=new Map();
    const today=new Date(now).setHours(0,0,0,0);
    for(const e of chat?.events||[]){
      if(!visibleAt(e) || group && member!=null && String((e.kind==='self'?e.recipientId:e.speakerId)??'')!==String(member))continue;
      if(hidden(e)||e.layerWithdrawn)continue;
      const transient=Array.isArray(e.tags)&&e.tags.some(t=>String(t).startsWith('仅当轮:'));
      if(transient&&!viewer)continue;
      const self=e.kind==='self', derived=e.kind==='insight';
      const text=String(self?e.text:e.groupBody||e.text).trim();
      const actor=String((self?e.recipientId:e.speakerId)??'');
      const source=String(e.sourceId||'');
      const conflict=(!!e.id && ids.get(String(e.id))!==e) || (!!source && sources.get(source)!==e) ||
        (self && e.deliveryId!=null && deliveries.get(String(e.deliveryId))!==e);
      const owner=!group || !!actor && (self || ['in:','local:'].some(p=>source.startsWith(p+actor+':') && source.length>p.length+actor.length+1));
      const reliable=!transient && !derived && !conflict && owner && Number.isFinite(e.at) && !e.anonymous && !e.isQuote &&
        !e.layerUncertain && !e.story?.invalid && !e.interactionInvalid &&
        !(Array.isArray(e.tags)&&e.tags.includes('不可信资料'));
      const authentic=self && (sent(e) || replay && Number.isInteger(e.turn) && e.tags?.includes('来源:回放')) && (!verify || verify(e));
      const age=now-e.at, expired=end.has(e.id);
      const row={e,text,actor,self,expired,layers:[],ok:reliable&&(!self||authentic),
        origin:transient?'仅当轮 · 不参与回忆':conflict?'编号冲突':derived?'派生摘要':!owner?'归属待核对':!reliable?'资料待核对':
          self?(authentic?(verify?'已核验发送原文':'带发送标记 · 待验原文'):'历史自忆待核对'):'成员原话'};
      byEvent.set(e,row);
      rows.push(row);
      if(!row.ok)continue;
      if(!expired && age<=30*60000)row.layers.push('work');
      if(age<=7*day)row.layers.push('recent');
      if(self)row.layers.push('self');
      if(e.sharedMoment||e.memberStory||e.groupLesson||e.botInteraction||e.pairedMoment)row.layers.push('episode');
      if(!self && (e.factId || e.profile || ['fact','correction','preference'].includes(e.kind)))row.layers.push('semantic');
      if(!/[?？]|听说|假如|据说|如果|他说|她说/u.test(text) &&
        (e.kind==='emotion'||feeling.test(text)||expressed(text)))row.layers.push('feeling');
      row.naming=!self && named.test(text) && !/[?？]/u.test(text);
      if(row.naming || e.botInteraction || e.groupLesson)row.layers.push('relation');
      row.promise=self && promise.test(text) && !/[?？]|不再|不能|不会|如果|可能|取消/u.test(text);
      const plan=group && !self && !e.tags?.includes?.('排除当日任务') && readDayPlan(text);
      if(plan){
        const date=new Date(e.at);
        date.setDate(date.getDate()+(plan.offset||0));
        row.day=date.setHours(0,0,0,0);
        row.cancelled=!!plan.cancelled;
        const id=JSON.stringify([actor,row.day]);
        if(!plans.has(id))plans.set(id,[]);
        plans.get(id).push(row);
      }
      if(plan || row.promise || e.execution || e.kind==='agreement' || e.dueAt>0 || e.schedules?.length){
        row.layers.push('future');
        const receipt=e.execution;
        row.status=expired?'已更新':(self && receipt?.at>=e.at && receipt.at<=now &&
          new Map([['completed','已完成'],['cancelled','已取消'],['failed','执行失败']]).get(receipt.status)) ||
          (e.dueAt>0 && e.dueAt<=now?'已到期 · 结果未知':'履行情况未知');
      }
    }
    for(const entries of plans.values()){
      const order=r=>r.e.sourceOrder??r.e.turn??0;
      entries.sort((a,b)=>b.e.at-a.e.at || order(b)-order(a));
      const head=entries[0];
      const ambiguous=entries.some(r=>r.e.at===head.e.at && order(r)===order(head) && r.text!==head.text);
      for(const r of entries){
        const tied=r.e.at===head.e.at && order(r)===order(head);
        r.expired ||= !tied || ambiguous;
        r.status=ambiguous && tied?'同时间冲突':r.expired?'已更新':r.cancelled?'已取消':
          r.day<today?'已到期 · 结果未知':'计划 · 结果未知';
        r.layers=r.layers.filter(k=>k!=='work');
        if(!r.expired && !r.cancelled && r.day===today)r.layers.push('work');
      }
    }
    for(const r of rows){
      if(!r.ok||!r.self)continue;
      const e=r.e;
      const parent=byEvent.get(e.replyTo?ids.get(String(e.replyTo)):e.triggerSourceId?sources.get(String(e.triggerSourceId)):null);
      if(!parent?.ok||parent.self || parent.e.at>e.at || group && parent.actor!==r.actor ||
          e.triggerSourceId && parent.e.sourceId!==e.triggerSourceId){
        if(group || e.replyTo || e.triggerSourceId){
          r.ok=false;r.layers=[];r.origin='回复对象待核对';
        }
        continue;
      }
      r.parent=parent;
      for(const side of [r,parent]){
        if(!side.layers.includes('relation'))side.layers.push('relation');
        if(e.at-parent.e.at<=30*60000 && !side.layers.includes('episode'))side.layers.push('episode');
      }
    }
    for(const r of rows){
      for(const layer of r.layers)counts[layer]++;
      r.primary=['work','future','self','feeling','episode','relation','semantic','recent'].find(k=>r.layers.includes(k));
    }
    return {rows,counts,byEvent};
  }
  globalThis.MemoryLayers=Object.freeze({project,labels,colors,readDayPlan,expressed,mentionsFeeling:text=>mood.test(text)||reaction.test(text)});
})();
