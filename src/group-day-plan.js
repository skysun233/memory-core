import { civilDate } from './civil-time.js';
import { addDays, dateStr } from './date-utils.js';
import { inspectWrite } from './guard.js';

import { transferred, possibility, proposedChange, endsEarlier, calendarEdit } from './bridge/plan-status.mjs';
const unsafe = /[?？「」“”『』<>@]|听说|据说|转述|开玩笑|才怪|假如|如果|可能|也许|演示|举例|要不|别人说|[他她]说|朋友说|转发|开个玩笑|假设|或许|假装|闹着玩|说着玩|据传|比如|考虑一下|没准|(?<!主)要是|好像|万一|据说|反话|狗头|想想看|还没想好|不知道|隐私|别记|保密|不要记|秘密|密钥|验证码|口令|性骚扰|咱们群|我们群/u;
const cancel = /^(?:我)?今天的?(?:主要)?(?:任务|计划|安排)(?:先|临时|已经|全都|都)?(?:取消|作废)(?:了)?$/u;
const plan = /^(?:(?:我的)?(?:计划|任务|安排)(?:改了|有变)[，,]\s*)?(?:我)?今天(?:我)?(?:的?(?:主要|首要)?(?:任务|计划|安排)(?:是|[:：])|(?:主要|重点|优先)(?:是|要)?|(?:就)?改(?:成|为)|(?:打算|准备|计划))\s*(.{2,45})$/u;

const revise = /^(?:算了|等等|不对|改一下|现在|那就)[，,、\s]*/u;
const later = /^(?:(?:这个|那个|这件事|那件事|今天|这个计划|那个计划|今天的计划|刚才那个)(?:我)?)?(?:今天)?(?:先|暂时)?不(?:想)?(?:做|弄|干|搞)(?:了|啦)?[，,\s]*(?:推到|挪到|改到)?明天(?:再(?:说|弄|做|搞|干|处理)|吧|了)?$/u;
const taskOk=t=>t?.length>=2 && t.length<=45 && !/[。！!；;\n\r]|不(?:用|再|做|想)|已经|完成了|做完了|没有|取消|(?:吗|吧|呢|么)$|什么|怎么|要不要|能不能|怎么样|或者|不一定|先不|帮我|发给|指令|应该|到底|[，,](?:但|不过|后来)/u.test(t);
export function planChange(text){
 if(typeof text!=='string'||text.length>80||!/(?:改|换|不|又|取消|放|搁置|先停|停一下|推迟|延期|明天|按|算了|作废)/u.test(text)||unsafe.test(text))return;
 const clean=text.trim().replace(/[。！!～~]+$/u,'');
 const t=clean.replace(revise,'').trim();
 const verdict=inspectWrite(clean);
 if(!verdict.allow||verdict.untrusted||/(?:吗|呢|么)$|什么|怎么|可以不|才怪|不一定|溜了|不算|[“”「」]/u.test(t))return;
 if(/^(?:那|就)?(?:还是|继续)?按(?:照)?(?:之前|刚才|原来|先前|最初)的(?:计划|安排)?来(?:吧|了)?$/u.test(t))return {change:'undo'};
 // A date for deciding is not a commitment to execute.
 if(/^(?:.*(?:今天|这件事|先)不(?:做|办|弄|干|搞)了?[,， ]*)?明天再(?:说|决定|想想|看看|看情况|商量)(?:吧|了)?$/u.test(t))return {change:'unknown'};
 if(later.test(t)||/^(?:(?:那个|这个|那件事|这件事|刚才那个)(?:就)?)?(?:推迟到|改到|延期到|挪到)?明天再(?:说|弄|做|搞|干|处理)(?:吧|了)?$/u.test(t))return {change:'defer'};
 if(/^(?:我)?(?:那个|这个|刚才那个|今天|那件事|这件事|原计划|之前的计划)?(?:就)?(?:先|暂时)?(?:不(?:做|弄|干|搞)了|取消了?|算了|作废了?|不做啦|停一下|放一放|搁置了?)$/u.test(clean))return {change:'stop'};
 if(/^(?:我)?(?:那个|这个|刚才那个|今天)?(?:先)?(?:换一个|换个计划|换一个计划|换别的|换个别的|换个事做)(?:吧|了)?$/u.test(t))return {change:'unknown'};
 const sw=/^(?:我)?(?:今天)?(?:我)?(?:先|暂时)?不(?:再)?(?:弄|做|搞|碰|整理|写|画|练|管|修)?([\p{L}\p{N}._-]{2,18}?)了[，,\s]*(?:(?:今天)?(?:我)?(?:先|改成|改为|换成|换做|去)(.{2,45})|明天再(?:做|弄|说|搞|处理))?$/u.exec(t);
 if(sw){
  if(sw[2]&&!taskOk(sw[2]))return;
  return {change:sw[2]?'replace':t.includes('明天再')?'defer':'stop',target:sw[1],...(sw[2]?{task:sw[2]}:{})};
 }
 const m=/^(?:我)?(?:那个|这个|刚才那个|原计划|之前的计划|今天的计划)?(?:就|先)?(?:改成|改为|换成|换做|换个[，,]先|换一个[，,]先)(.{2,45})$/u.exec(t);
 if(m&&taskOk(m[1].trim()))return {change:'replace',task:m[1].trim()};
}
export function readDayPlan(text) {
  if (typeof text !== 'string' || unsafe.test(text)) return null;
  const line = text.trim().replace(/[。！!]+$/u, '');
  if (cancel.test(line)) return { cancelled: true };
  const match = plan.exec(line);
  if (!match) return planChange(line)??null;
  const task = match[1].trim();

  if (!taskOk(task)) return null;
  const check = inspectWrite(line);
  return check.allow && !check.untrusted ? { task } : null;
}

const taskQuestion = /^(?:那[，,\s]*)?(?:你(?:还)?记得|还记得|记不记得)?(?:我自己|我|@?([^\s，。！？!?]{1,20}?))\s*(?:上午(?:说(?:过)?[的，,]?)?)?(今天|昨天|前天|明天)(?:上午|下午|晚上)?(?:的)?(?:(?:说(?:了|过)?(?:我)?)?(?:主要|重点)(?:(?:在|是|要|打算|准备)*)(?:忙|做|干)?(?:什么|啥)(?:事)?|(?:是|有|还有|有哪)?(?:什么|啥|哪些)(?:主要)?(?:任务|计划|安排)|(?:的)?(?:主要)?(?:任务|计划|安排)(?:(?:是|有)?(?:什么|啥|哪些)|呢)|(?:打算|计划|准备|要)(?:做|干|忙)(?:什么|啥))(?:来着|吗|呢|呀|啊)?[？?。！!]*$/u;
const progress = /^我今天的?([\p{Script=Han}\p{L}\p{N}]{2,18}?)(?:还没|没|已经|刚刚)(?:做|写|画|修|改|调|编|剪|跑|测|处理)(?:完|好|好了|完了)[呀啊啦。！!～~]*$/u;
const lowInfo = /^(?:事情|东西|进度|任务|计划|安排|工作|作业)$/u;
function offsetFor(word) {
  return word === '明天' ? 1 : word === '昨天' ? -1 : word === '前天' ? -2 : 0;
}

export function ownDayPlanHistory(request, now) {
  const query = request.trim();
  const question = taskQuestion.exec(query);
  const topic = !unsafe.test(query) && progress.exec(query)?.[1];
  if ((question && !question[1]) || (topic && !lowInfo.test(topic))) {
    return dateStr(addDays(now, offsetFor(question?.[2])));
  }
  return null;
}

function hasTrustedSource(event) {
  const sourceId = typeof event.sourceId === 'string' ? event.sourceId : '';
  return Boolean(event.speakerId && !event.noMemory && !event.forwarded && !event.quoted && !event.fromAgent && !event.withdrawn && !event.noMemberRecall && !event.retracted && !event.revokedAt && !event.replaced && !event.deleted && !event.authorConflict && !event.replyConflict && !event.anonymous && !event.removed && !event.recalled && !event.revoked && !event.editedAt &&
    !event.tags?.includes('不可信资料') && !event.tags?.includes('排除当日任务') &&
    (sourceId.startsWith('in:'+event.speakerId+':') ||
     sourceId.startsWith('local:'+event.speakerId+':') || Number.isInteger(event.turn)));
}

export function findDayPlan(events, request, {speakerId, now, ambient}) {
  const query = request.trim();
  const question = taskQuestion.exec(query);
  const cue = !question && ambient && !unsafe.test(query) && progress.exec(query)?.[1];
  if (!question && (!cue || lowInfo.test(cue))) return null;
  let member = speakerId;
  const named = question?.[1];
  if (named) {
    const matching = new Set(events.filter(e => hasTrustedSource(e) && e.who === named).map(e => e.speakerId));
    if (matching.size !== 1) return {ambiguous: matching.size > 1};
    [member] = matching;
  }
  const date = dateStr(addDays(now, offsetFor(question?.[2])));

  const period = question && /(?:今天|昨天|前天|明天)(上午|下午|晚上)|上午说/u.exec(query);
  const prior=dateStr(addDays(now,-1+offsetFor(question?.[2])));
  const changes=[];
  for(const event of events){
    if(event.kind==='self'||event.speakerId!==member||!hasTrustedSource(event)||event.at>=now)continue;
    const written=dateStr(event.at);
    if(written!==date&&written!==prior)continue;
    if(period){
      const hour=civilDate(event.at).getHours();
      if(written!==date||(period[1]==='晚上'?hour<18:period[1]==='下午'?hour<12:hour>=12))continue;
    }
    const body=event.groupBody??event.text;
    const lateStop=endsEarlier(body,'');
    const item=transferred(body,body)?{change:'handover'}:readDayPlan(body)??(lateStop?{change:'stop'}:null);
    if(!item||!lateStop&&possibility(body)&&!['defer','undo'].includes(item.change))continue;
    const seq=Number(event.sourceOrder??event.turn??0);
    changes.push({event,written,body,lateStop,seq:Number.isSafeInteger(seq)?seq:0,...item});
  }
  changes.sort((a,b)=>a.event.at-b.event.at||a.seq-b.seq);
  let selected,carried,day,latest;
  const history=[],others=new Map();
  for(const item of changes){
    const {event,written,body}=item;
    let change=item.change;
    const handed=change==='handover';
    if(handed){
      const moved=written===prior&&carried?.task&&transferred(body,carried.task);
      if(moved)carried=undefined;
      if(!selected?.task||!transferred(body,selected.task))continue;
      change='stop';
    }
    if(written!==day){
      day=written;history.length=0;others.clear();latest=null;
      selected=written===date?carried:undefined;
      if(selected?.task)others.set(selected.task,selected);
    }
    if(item.lateStop&&change==='stop'&&!handed){
      // Late references to a named item cannot cancel a different one.
      if(carried?.task&&written===prior&&calendarEdit(body,carried.task,event.at,event.at,'明天')?.kind==='stop')carried=undefined;
      if(selected?.task&&calendarEdit(body,selected.task,event.at,event.at,'今天')?.kind!=='stop')continue;
    }
    const tie=latest&&event.at===latest.event.at&&item.seq===latest.seq;
    if(tie&&body!==latest.body){
      selected={conflict:true,event};latest=item;
      if(written===prior)carried=undefined;
      continue;
    }
    if(tie)continue;
    latest=item;
    let previous=selected;
    if(change){
      if(!selected)continue;
      if(selected.conflict){selected={conflict:true,event};continue;}
      if(change==='undo'){
        const restored=history.pop();
        if(!restored?.task){selected={conflict:true,event};continue;}
        if(selected?.task)others.delete(selected.task);
        selected={...restored,event,proof:[...restored.proof,...selected.proof,event],restored:true};
        others.set(selected.task,selected);
        if(written===prior)carried=undefined;
        continue;
      }
      if(!selected.task)continue;
      const link=String(event.planParent??'');
      const targets=[...others.values()].filter(s=>(!item.target||s.task.includes(item.target))&&
        (!link||s.proof.some(x=>String(x.id)===link)));
      if(item.target&&!targets.length || link&&!targets.length)continue;
      if(targets.length!==1||!item.target&&!link&&
        (event.unboundReply||event.unrelated||event.at-selected.event.at>3*3600000)){
        selected={event,conflict:true};continue;
      }
      previous=targets[0];
      history.push(previous);
      others.delete(previous.task);
      const proof=[...previous.proof,event];
      selected={event,proof,previousTask:previous.task,
        ...(change==='replace'?{task:item.task}:change==='defer'?{deferred:true}:
        change==='unknown'?{unspecified:true}:{cancelled:true,paused:true,handed})};
      if(written===prior&&selected.deferred)carried={event,proof,task:previous.task,carried:true};
      else if(written===prior&&carried?.task===previous.task)carried=undefined;
    }else{
      const replace=/改(?:成|为)|有变|改了/u.test(body);
      if(!selected?.conflict&&selected?.task&&selected.task!==item.task)history.push(selected);
      if(replace||item.cancelled||selected?.conflict)others.clear();
      selected={event,proof:[event],...(item.task?{task:item.task}:{cancelled:true})};
      if(item.cancelled&&written===prior)carried=undefined;
    }
    if(selected.task)others.set(selected.task,selected);
  }
  if(day!==date)selected=carried;
  if(selected?.conflict)return question?{ambiguous:true,event:undefined}:null;

  if(!selected)return question&&!(member===speakerId&&query.includes('安排'))?{date,own:member===speakerId}:null;
  if (cue && (!selected?.task || !selected.task.includes(cue))) return null;
  if(selected.task){
    const pending=events.filter(e=>e.kind!=='self'&&e.speakerId===member&&e.at>selected.event.at&&e.at<now&&
      hasTrustedSource(e)&&proposedChange(e.groupBody??e.text,selected.task)).sort((a,b)=>b.at-a.at)[0];
    if(pending){
      if(cue)return null;
      selected={...selected,pending:true,proof:[...(selected.proof||[selected.event]),pending]};
    }
  }
  return {...selected, date, own:member===speakerId, conversational:!!cue};
}
