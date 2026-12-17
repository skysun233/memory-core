import { civilDate } from './civil-time.js';
import { addDays, dateStr } from './date-utils.js';
import { inspectWrite } from './guard.js';

const unsafe = /[?？「」“”『』<>@]|听说|据说|转述|开玩笑|才怪|假如|如果|可能|也许|还没想好|不知道|隐私|别记|保密|不要记|秘密|密钥|验证码|口令|性骚扰|咱们群|我们群/u;
const cancel = /^(?:我)?今天的?(?:主要)?(?:任务|计划|安排)(?:先|临时|已经|全都|都)?(?:取消|作废)(?:了)?$/u;
const plan = /^(?:(?:我的)?(?:计划|任务|安排)(?:改了|有变)[，,]\s*)?(?:我)?今天(?:我)?(?:的?(?:主要|首要)?(?:任务|计划|安排)(?:是|[:：])|(?:主要|重点|优先)(?:是|要)?|(?:就)?改(?:成|为)|(?:打算|准备|计划))\s*(.{2,45})$/u;

// Interpret relative dates at the time the member wrote the message.
export function readDayPlan(text) {
  if (typeof text !== 'string' || unsafe.test(text)) return null;
  const line = text.trim().replace(/[。！!]+$/u, '');
  if (cancel.test(line)) return { cancelled: true };
  const match = plan.exec(line);
  if (!match) return null;
  const task = match[1].trim();
  // This slot represents a stated plan. Progress, open questions and quoted
  // messages belong to other retrieval paths.
  if (task.length < 2 || /[。！!；;\n\r]|不(?:用|再|做|想)|已经|完成了|做完了|没有|取消|(?:吗|吧|呢)$/u.test(task)) return null;
  const check = inspectWrite(line);
  return check.allow && !check.untrusted ? { task } : null;
}

const taskQuestion = /^(?:那[，,\s]*)?(?:你(?:还)?记得|还记得|记不记得)?(?:我自己|我|@?([^\s，。！？!?]{1,20}?))\s*(?:上午(?:说(?:过)?[的，,]?)?)?(今天|昨天|前天)(?:上午|下午)?(?:的)?(?:(?:说(?:了|过)?(?:我)?)?(?:主要|重点)(?:(?:在|是|要|打算|准备)*)(?:忙|做|干)?(?:什么|啥)(?:事)?|(?:是|有|还有|有哪)?(?:什么|啥|哪些)(?:主要)?(?:任务|计划)|(?:的)?(?:主要)?(?:任务|计划)(?:(?:是|有)?(?:什么|啥|哪些)|呢)|(?:打算|计划|准备|要)(?:做|干|忙)(?:什么|啥))(?:来着|吗|呢|呀|啊)?[？?。！!]*$/u;
const progress = /^我今天的?([\p{Script=Han}\p{L}\p{N}]{2,18}?)(?:还没|没|已经|刚刚)(?:做|写|画|修|改|调|编|剪|跑|测|处理)(?:完|好|好了|完了)[呀啊啦。！!～~]*$/u;
const lowInfo = /^(?:事情|东西|进度|任务|计划|安排|工作|作业)$/u;
function offsetFor(word) {
  return word === '昨天' ? -1 : word === '前天' ? -2 : 0;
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
  return Boolean(event.speakerId && !event.removed && !event.recalled && !event.revoked && !event.editedAt &&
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
  // An explicit morning/afternoon qualifier asks about that point in the
  // history, so a later correction must stay outside its evidence.
  const period = question && /(?:今天|昨天|前天)(上午|下午)|上午说/u.exec(query);
  let selected;
  for (const event of events) {
    if (event.speakerId !== member || !hasTrustedSource(event) || dateStr(event.at) !== date) continue;
    if (period) {
      const hour = civilDate(event.at).getHours();
      if ((period[1] === '下午') !== (hour >= 12)) continue;
    }
    const item = readDayPlan(event.groupBody ?? event.text);
    if (!item) continue;
    if (!selected || event.at > selected.event.at ||
        (event.at === selected.event.at && (event.sourceOrder ?? event.turn ?? 0) >
          (selected.event.sourceOrder ?? selected.event.turn ?? 0))) selected = {event,...item};
    else if (event.at === selected.event.at && (event.sourceOrder ?? event.turn ?? 0) ===
             (selected.event.sourceOrder ?? selected.event.turn ?? 0) &&
             (item.task !== selected.task || item.cancelled !== selected.cancelled)) selected.conflict = true;
  }
  if (selected?.conflict) return question ? {ambiguous:true} : null;
  if (cue && (!selected?.task || !selected.task.includes(cue))) return null;
  return {...selected, date, own:member===speakerId, conversational:!!cue};
}
