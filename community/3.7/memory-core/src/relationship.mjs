import {createHash} from 'node:crypto';
const day=86400000;
const id=x=>typeof x==='string'&&/^[\p{L}\p{N}_.:-]{1,100}$/u.test(x);
const scopeKeys=['tenant','kind','room','speaker','agent'];
const validAt=x=>Number.isSafeInteger(x)&&x>0&&x<8640000000000000;
const redacted=/口令|账号|手机号|电话|邮箱|验证码|密码|密钥|证件|住址|地址|号码|隐私|保密|私聊|别记|不要记|别外传|token|secret|https?|@|\d{5}|[\p{Cc}\p{Cf}]/iu;
const indirect=/转发|引用|转述|复读|听说|据说|他说|她说|有人说|替我|替他|据传|["“”「」『』]|^(?:他说|她说|他们|我们群)/u;
const tentative=/如果|假设|假如|要是|除非|可能|也许|大概|似乎|好像|听起来|我猜|说不定|没准|[?？]|(?:吗|呢|吧|么)[。！!～~]*$/u;
const play=/开玩笑|开个玩笑|逗你|反话|玩梗|整活|才怪|演一下|假装|举例|打个比方|做梦|[（(]狗头[）)]/u;
const moment=/今天先|暂时|刚才|气死|烦死|一时|这会儿|心情|难过|生气|不开心|好烦|委屈|不喜欢你|讨厌你|不理你|别理我|想静静|贴贴|抱抱|么么|撒娇/u;
const denied=r=>r.revoked||r.recalled||r.revokedAt||r.editedAt||r.removed||r.replaced||r.quoted||
 r.forwarded||r.anonymous||r.authorConflict||r.replyConflict||r.private||r.archived;
export function signal(text){
 if(typeof text!=='string'||!text.trim()||text.length>180||redacted.test(text))return 'excluded';
 if(indirect.test(text))return 'indirect';

 if(/(?:别再|不要再|以后别|以后不要|不许|请不要|别叫我|不要叫我|别这样|请停止)/u.test(text))return 'boundary';
 if(play.test(text)||tentative.test(text))return 'uncertain';
 if(moment.test(text))return 'moment';
 return 'neutral';
}
const milestones=[
 ['初识',/^(?:今天|那天)?(?:我们俩?|咱俩|咱们俩?)(?:是)?(?:第一次见面|第一次聊天|初次见面|第一次认识)(?:了)?$/u],
 ['共同经历',/^(?:我们俩?|咱俩|咱们俩?)(?:今天|昨天|终于)?一起(?:完成了|做完了|整理了|画完了|写完了)([\p{L}\p{N} _.-]{2,36})$/u],
 ['共同经历',/^(?:我们俩?|咱俩|咱们俩?|我和你|你和我)(?:一起|一块)(?:折|做|画|搭|拼|写|编|拍|烤|种)(?:了|的)(?:一[艘个只架张本幅条])?([\p{L}\p{N} _.-]{2,22}?(?:取名|起名|名|名字)叫[\p{L}\p{N}_.-]{2,16})$/u],
 ['共同经历',/^(?:上回|上次|那次)([\p{L}\p{N} _.-]{2,28})[，,]\s*(?:咱俩|咱们|我们俩?)(?:磨了好久|忙了好久|一起折腾了好久)(?:才|终于)(?:弄完|做好|做完|整理完)(?:啦|了)?$/u],
 ['感谢',/^多亏(?:有)?你[，,]\s*([\p{L}\p{N} _.-]{2,24}?)(?:总算|终于)(?:整理完|搞定|做好|完成|做完|修好|画完)(?:啦|了)$/u],
 ['感谢',/^(?:谢谢你|多谢你|感谢你)(?:帮我|陪我)([\p{L}\p{N} _.-]{2,36})$/u],
 ['约定',/^(?:我们俩?|咱俩|咱们俩?)(?:说好|约好)(?:了)?(?:下次|明天|下周)?一起([\p{L}\p{N} _.-]{2,36})$/u]
];
export function milestone(text){
 if(signal(text)!=='neutral')return;
 const clean=text.trim().replace(/[。！!]+$/u,'');
 for(const [type,p] of milestones){
  const m=p.exec(clean);
  if(!m||m[1]&&!m[1].trim())continue;
  if(/不是|并没|没有|没做|没完成|别|说错|失败|但|不算|不过|一半|说过|后来|取消|放弃|忘掉|撤销|[他她]/u.test(m[1]||''))return;
  return {type,detail:m[1]?.trim()||type};
 }
}
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function relationship(options){
 const {read,authorize,verify,clock=Date.now}=options;
 const scope=Object.freeze(Object.fromEntries(scopeKeys.map(k=>[k,options[k]])));
 if(!Object.values(scope).every(id)||!['group','private'].includes(scope.kind)||![read,authorize,verify,clock].every(f=>typeof f==='function'))throw Error('缺少可信范围或来源');
 function scan(){
  if(authorize(scope,'read')!==true)throw Error();
  const now=clock(),rows=read(scope);
  if(!Array.isArray(rows)||!validAt(now))throw Error();
  const visible=new Map(),blocked=new Set();
  for(const r of rows){
   if(!r||r.kind!==scope.kind||r.room!==scope.room||r.tenant!==scope.tenant||!id(r.id))continue;
   if(blocked.has(r.id))continue;
   const old=visible.get(r.id);
   if(denied(r)||!id(r.author)||!validAt(r.at)||r.at>now||r.replyTo!=null&&!id(r.replyTo)||
     old&&['text','at','author','role','replyTo','recipient'].some(k=>old[k]!==r[k])){
    visible.delete(r.id);blocked.add(r.id);continue;
   }
   visible.set(r.id,Object.freeze({...r}));
  }
  const points=[],stats={unverified:0,unlinked:0,incidental:0,repeated:0,old:0};
  for(const r of visible.values()){
   if(r.self||r.fromAgent||r.quoteId!=null||r.author!==scope.speaker||r.role!=='human')continue;
   if(verify(scope,r)!==true){stats.unverified++;continue;}
   const item=milestone(r.text);
   if(!item){stats.incidental++;continue;}

   if(r.replyTo!=null||scope.kind==='group'){
    const parent=visible.get(r.replyTo);
    if(!parent||parent.role!=='assistant'||parent.author!==scope.agent||parent.recipient!==scope.speaker||
       parent.at>=r.at||r.at-parent.at>7*day||parent.confirmed!==true||verify(scope,parent)!==true){
     stats.unlinked++;continue;
    }
   }else if(r.recipient!==scope.agent){stats.unlinked++;continue;}
   const pinned=options.isPinned?.(scope,r)===true;
   points.push({id:r.id,replyTo:r.replyTo,...item,at:r.at,pinned,key:hash([r.id,r.at,r.text,r.replyTo])});
  }
  points.sort((a,b)=>b.at-a.at||a.key.localeCompare(b.key));
  const seen=new Set(),compact=[];
  for(const p of points){
   const tag=JSON.stringify([p.type,p.detail,Math.floor((p.at+28800000)/day)]);
   if(seen.has(tag)&&!p.pinned){stats.repeated++;continue;}
   seen.add(tag);
   if(now-p.at>90*day&&!p.pinned&&p.type==='感谢')stats.old++;
   compact.push(p);
  }
  if(authorize(scope,'read')!==true)throw Error();
  return {compact,stats,now};
 }
 function inspect({historical=false,limit=6,affinity=false,selection}={}){
  try{
   if(!Number.isSafeInteger(limit)||limit<1||limit>30||typeof historical!=='boolean')throw Error();
   const {compact,stats,now}=scan();
   let items=compact.filter(p=>historical||p.pinned||p.type!=='感谢'||now-p.at<=90*day);
   if(!historical)items.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.at-a.at);
   if(selection==='最早'||selection==='初识'){
    items=items.filter(p=>selection==='初识'?p.type==='初识':p.type==='共同经历'||p.type==='感谢').sort((a,b)=>a.at-b.at)
   }
   if(selection==='难忘')items.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Number(b.type==='共同经历')-Number(a.type==='共同经历')||b.at-a.at)

   const days=new Set();
   const selected=affinity ? compact.filter(p=>{
     const date=Math.floor((p.at+28800000)/day);
     if(now-p.at>90*day||!['感谢','共同经历'].includes(p.type)||days.has(date))return false;
     days.add(date);return true;
   }).slice(0,10) : items.slice(0,limit);
   const entries=selected.map(({type,detail,at,pinned})=>({type,detail,at,pinned,source:'本人当时的说法'}));
   const version=hash(selected);
   return {reason:selected.length?'matched':'no_match',entries,stats,version,ids:selected.flatMap(p=>[p.id,p.replyTo].filter(Boolean))};
  }catch{return {reason:'unavailable',entries:[]};}
 }
 function answer(text,onSelected){
  if(!['回忆 我们的故事','回忆 我们的历史'].includes(text))return null;
  const historical=text.endsWith('历史');
  const a=inspect({historical}),b=inspect({historical});
  if(!b.entries.length||a.version!==b.version)return '暂时没有能核实的共同记录。';
  onSelected?.(b.ids);
  return '按你在本会话当时的说法，'+b.entries.sort((x,y)=>x.at-y.at).map(r=>
   new Date(r.at+28800000).toISOString().slice(0,10)+'  '+r.type+(r.detail===r.type?'':' · '+r.detail)).join('\n');
 }
 return Object.freeze({inspect,answer});
}
