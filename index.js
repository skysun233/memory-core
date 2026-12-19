import {addDays,dateStr} from './src/date-utils.js';
import { layerSummary } from './src/layer-recall.js';
import { eventSignal } from './src/episode-course.js';
import { careBoundary,retiredTopic } from './src/care.js';
import { dialogueUpdate } from './src/dialogue.js';
import { threadRecall } from './src/thread-recall.js';
import { identifier, agreesWithTarget, binding, conversationAdvice, interaction, mediaRecall, updateMedia, recordSentMedia, applyExecution } from './src/continuity.js';
export { conversationAdvice } from './src/continuity.js';
import { createHmac, randomBytes } from 'node:crypto';
import { authored, temporary, drinkChange, sentStatus } from './src/trial-evidence.js';
import { directedTopic, memberStory, pairedMoment, sharedMoment } from './src/shared-moments.js';
import { selectPrivateEvidence } from './src/private-rerank.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryStore, KIND, WEIGHT, normalizeKey } from './src/store.js';
import { ensureDict } from './src/tokenizer.js';
import { extractSchedules } from './src/schedule.js';
import { extractProfile } from './src/facts.js';
import { ownDayPlanHistory, readDayPlan } from './src/group-day-plan.js';
import { groupLessons, groupPersonalFact, groupScope, groupSourceId, groupText, isOwnGroupProfile, isPlaceholderOnly } from './src/group-memory.js';
import { AMBIENT_CHARS, RECALL_CHARS, asMemoryContext, formatTime, isRecallQuestion, retrieveMemory, smartRetrieve } from './src/retrieval.js';
import { migrateFromEmotionFeedback } from './src/migrate.js';
import { inspectWrite } from './src/guard.js';
import { timestampOffset, withCalendarOffset } from './src/civil-time.js';
import { setSemanticProvider } from './src/semantic-bridge.js';

// [extreme] engine/ 只在极致版里存在（带 vendor 模型）。Elite 版没有这个目录，
// 用动态 import 包一层，缺失时静默降级——两个版本共用同一份 index.js 也不会互相拖垮。
let extremeEngine = null;
async function loadExtremeEngine() {
  if (extremeEngine !== null) return extremeEngine;
  try {
    extremeEngine = await import('./engine/semantic.js');
  } catch {
    extremeEngine = false;
  }
  return extremeEngine;
}

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MEMORY_FILE = path.join(ROOT, 'data', 'memory-core.json');

let store = null;
let charBudget = AMBIENT_CHARS;
let recallBudget = RECALL_CHARS;
const MAX_TEXT_LENGTH = 4000;
let setupGeneration = 0, privateReranker = null, benchReranker = null;
const triggers = new Map();
const audiences = new Map();
const sentStates = new Map();
const trialFile=path.join(ROOT,'data','memory-trial.json');
let trial=null, trialTimer, trialSalt;
let dailyLog;
let relationshipOptions={};
function trialRef(key,event){
  if(!trial||!event?.id)return '';
  return createHmac('sha256',trialSalt).update(JSON.stringify([key,event.id])).digest('hex').slice(0,10);
}
function flushTracked(){
  const ok=store.flush();
  if(trial)recordTrial('落盘',{state:ok?'保存成功':'保存失败'});
}
function saveTrial(){
  clearTimeout(trialTimer);
  trialTimer=null;
  if(!trial)return;
  try{
    const stats=extremeEngine?.semanticStats?.();
    const snapshot={...trial,updated:Date.now(),ready:!!stats?.ready,timeout:stats?.queries?.timedOut||0,pending:stats?.pending||0};
    fs.mkdirSync(path.dirname(trialFile),{recursive:true});
    fs.writeFileSync(trialFile+'.tmp',JSON.stringify(snapshot),{mode:0o600});
    fs.renameSync(trialFile+'.tmp',trialFile);
  }catch{trial=null;}
}
function recordTrial(stage,fields){
  if(!trial)return;
  trial.rows.push({stage,...fields});
  if(trial.rows.length>80)trial.rows.shift();
  trialTimer??=setTimeout(saveTrial,500).unref();
}


const questionPattern = /[？?]|吗[。！!\s]*$|什么|怎么|为什么|哪天|哪里|哪儿|多少|几次|是谁|是不是|有没有|记不记得/;
const reportedAnswer = /[，,][^，,。！？!?]{0,18}(?:答道|回了句|回答说|摆摆手说|回我说|说(?:没有|不是|有的|不行))[^，,。！？!?]*/;
// [pet-name] 真实聊天里介绍宠物极少说「我的猫叫XX」这种书面整句，常见三种形态：
//   ① 「我养了只猫叫毛豆」② 「我有只橘猫，叫毛豆」③ 「我养了只猫叫毛豆，两岁半，是个橘猫」
// 旧正则要求「我」紧跟「猫/狗」且整句以名字结尾，以上全被丢弃——宠物名字是私聊最高频的
// 结构性事实之一，漏了会直接表现为「问猫叫什么都不记得」。
// 做法：开头放宽到「我(家/的)?(养|有)了?(只)?…猫」，名字允许跟补充说明（遇逗号/句号截断）。
function petNamePattern(kind) {
  const pet = kind === 'cat' ? '(?:猫咪|猫)' : '(?:狗狗|狗)';
  // 名字后面允许跟「，两岁半」这类补充，但不能跨句。
  // 逗号容忍：真实聊天常说「我养了只猫，叫毛豆」「养了只猫，叫毛豆」（省主语）。
  // [pet-rename] 改名最常见的主语是「旧名字」而不是「我猫」：「毛豆改名叫团团了」
  // 「毛豆现在叫团团」。旧正则要求句首是「我+猫」，这类全漏——改名后仍在用旧名回答。
  // 用 (?:旧名) 作为可选前缀，配合已有分支，覆盖三种主语形态。
  return new RegExp(`^(?:我(?:家|的)?)?(?:[^，。！？、；\\n]{1,8}?)?(?:(?:养|有)了?(?:一?只|一?个)?[^，。！？、；\\n]{0,8}?${pet}|我(?:家|的)?${pet})[，,]?(?:原来|现在|平时|一般)?(?:改名叫|改叫|名字?叫|叫做?|的名字是|叫)\\s*([^，。！？、；\\n]{1,16}?)(?:了)?(?:[，,。！!]|$)`, 'u');
}
// [pet-rename-any] 纯改名句：「毛豆改名叫团团」「毛豆现在叫团团了」。
// 主语是旧宠物名，句中不含「猫/狗」二字，无法从 petNamePattern 判断是猫还是狗；
// 由调用方先查已存的 cat-name/dog-name 决定归属。
const PET_RENAME = /^(?:我家)?([\p{Script=Han}A-Za-z0-9·]{1,8}?)(?:现在|以后|从今以后)?(?:改名叫|改叫|改成了|名字改成|叫成|就叫)\s*([\p{Script=Han}A-Za-z0-9·]{1,8}?)(?:了)?(?:[，,。！!]|$)/u;
const slots = [
  ['cat-name', petNamePattern('cat')],
  ['dog-name', petNamePattern('dog')],
  ['name', /^我(?:的名字是|改名叫|叫)\s*([^，。！？、；\n]+?)(?:了)?[。！!\s]*$/],
  ['birthday', /^我(?:的)?生日(?:是|在)\s*([^，。！？、；\n]+)[。！!\s]*$/],
  ['home', /^我(?:现在|搬家后)?住在\s*([^，。！？、；\n]+?)(?:了)?[。！!\s]*$/],
];

function describeInbound(text, at, identity, includeProfile = true) {
  const sentences = text.split(/(?<=[。！？!?])|\n/u).map((part) => part.trim()).filter(Boolean);
  const schedules = extractSchedules(text, at);
  const profile = includeProfile ? extractProfile(text.slice(0, MAX_TEXT_LENGTH)) : {};
  const timing = { schedules, dueAt: schedules[0]?.dueAt ?? 0, ...(Object.keys(profile).length ? { profile } : {}) };
  if (profile.birthday || profile.address) {
    const slot = profile.birthday ? 'birthday' : 'work-address';
    return {
      ...timing, kind: KIND.FACT, weight: profile.birthday ? WEIGHT.SCAR : WEIGHT.IMPORTANT,
      ...(identity ? {
        factId: `${identity}:${slot}`,
        factValue: profile.birthday ?? `上班时叫${profile.address.work}，下班后叫${profile.address.off}`,
      } : {}),
      tags: ['个人事实'],
    };
  }
  if (!schedules.length && sentences.every((part) => questionPattern.test(part) && !reportedAnswer.test(part))) {
    return { ...timing, kind: KIND.QUESTION };
  }
  for (const [slot, pattern] of slots) {
    const match = pattern.exec(text);
    if (!match || !match[1].trim() || match[1].length > 48) continue;
    const value = match[1].trim();
    // Historical assertions still describe an older state, not a current update.
    if (/^我(?:的|家)?(?:猫咪?|狗狗?)原来/.test(text)) break;
    return {
      ...timing, kind: KIND.FACT, weight: slot === 'cat-name' || slot === 'dog-name' ? WEIGHT.IMPORTANT : WEIGHT.SCAR,
      ...(identity ? { factId: `${identity}:${slot}`, factValue: value } : {}),
      tags: ['个人事实'],
    };
  }
  if (schedules.length) {
    return { ...timing, kind: KIND.AGREEMENT, weight: WEIGHT.IMPORTANT, tags: ['约定'] };
  }
  // [pref-degree] 口语必带程度副词：「我特别爱吃辣」「我超喜欢火锅」。
  // [pref-connector] 真实聊天句子常带转折/递进连接词开头：「但是我特别爱吃辣」「不过我喜欢清淡」
  //   「而且我超讨厌香菜」「另外我爱喝美式」。旧正则用 ^我 锚定，这类句子全被丢弃——
  //   用户几乎不会每句都从「我」开始说。
  // 做法：允许若干连接词前缀，但要求其后紧跟「我」，避免把「他喜欢」误判成用户自己的偏好。
  const PREF_CONNECTOR = '^(?:但是|但|不过|可是|然而|而且|并且|另外|还有|其实|说实话|讲真的|对了|然后|所以|就)?';
  // PREF_SELF 分两路：
  //   ① 带明确情感词（喜欢/讨厌/爱吃…），允许前面有「不/再也不」表示否定偏好
  //   ② 「我不吃X/我不喝X」这类忌口，只在否定词存在时才成立（避免「我吃饭了」误判）
  const PREF_SELF = '\\s*(?:我(?:也|都|还|就)?(?:现在|以后|最近|一直|从来|平时|一向|本来|之前)?(?:特别|超|非常|十分|极其|相当|真的|真心|巨|蛮|挺|比较|有点|稍微)?(?:最)?(?:不|再也不)?(?:喜欢|讨厌|偏好|爱吃|爱喝|爱看|爱玩|就想|想吃|想喝)\\s*[^。\\s]'
    + '|我(?:也|都|还|就)?(?:现在|以后|最近|一直|从来|平时|一向)?不(?:吃|喝|碰|沾)[^。\\s])';
  if (new RegExp(PREF_CONNECTOR + PREF_SELF, 'u').test(text)) {
    return { ...timing, kind: KIND.PREFERENCE, weight: WEIGHT.IMPORTANT, tags: ['偏好'] };
  }
  if (/^(?:我(?:今天|昨天|前天|刚刚|刚)?|(?:昨天|今天|\d{1,2}月\d{1,2}[日号])我)(?:去了|买了|吃了|看了|玩了|完成了|参加了|拿到了|搬了|换了|见到了|遇到了|收到了)\s*./.test(text)) {
    return { ...timing, kind: KIND.FACT, weight: WEIGHT.IMPORTANT, tags: ['经历'] };
  }
  return { ...timing, kind: KIND.STATEMENT };
}

function rememberInbound(target, chatKey, entry, turn, minimumWeight, groupLesson, deferGroupTrim = false) {
  // A retraction can arrive without text. Invalidate the derived story even
  // when the host no longer supplies the original message.
  if(entry && !entry.self && (entry.mid!=null || entry.id!=null)){
    const previous=target.eventBySource(chatKey,groupSourceId(entry));
    if(previous && (entry.recalled || entry.revoked || entry.revokedAt || entry.editedAt || entry.noMemory)){
      previous.layerWithdrawn=true;
    }
    if(previous?.botInteraction && (entry.recalled || entry.revoked || entry.revokedAt || entry.editedAt || entry.noMemory)){
      delete previous.botInteraction;
      previous.interactionInvalid=true;
    }
    if (previous && (entry.recalled || entry.revoked || entry.revokedAt || entry.editedAt)
        && readDayPlan(previous.groupBody ?? previous.text)) {
      if (!previous.tags.includes('排除当日任务')) previous.tags.push('排除当日任务');
      return previous;
    }
    if(previous?.story && (!safeTrigger(entry)||entry.authorConflict||entry.replyConflict||entry.revokedAt||
       (entry.replyMessageId!=null && String(entry.replyMessageId)!==previous.story.parent)||
       (entry.text && authored(entry)!==previous.text))){
      previous.story.invalid=true;
      return previous;
    }
    if(previous?.layerWithdrawn)return previous;
  }
  if (typeof entry?.text !== 'string' || !entry.text.trim()) return null;
  if (chatKey.startsWith('group:')) return writeInbound(target, chatKey, entry, turn, minimumWeight, groupLesson, deferGroupTrim);
  // [civil-time] 私聊按消息自带的时区偏移（或该会话最近一次的偏移）解释日历日。
  const parsedTs = entry.ts == null ? undefined : timeValue(entry.ts);
  const offset = timestampOffset(entry.ts) ?? target.privateOffset?.(chatKey, Number.isFinite(parsedTs) ? parsedTs : undefined);
  return withCalendarOffset(offset, () => writeInbound(target, chatKey, entry, turn, minimumWeight));
}

function writeInbound(target, chatKey, entry, turn, minimumWeight, groupLesson, deferGroupTrim = false) {
  if (typeof entry?.text !== 'string' || !entry.text.trim()) return null;
  const text = entry.self ? entry.text.trim() : authored(entry);
  if(!text || entry.recalled || entry.revoked || entry.noMemory===true)return null;
  if(text!==entry.text)entry={...entry,text};
  // 与 2.1.17 一致：时间戳缺失/非法时退回当前时间，不能因为解析失败把消息丢了。
  const parsedAt = entry.ts == null ? Date.now() : timeValue(entry.ts);
  const at = Number.isFinite(parsedAt) ? parsedAt : Date.now();
  const speakerId = String(entry.senderId ?? '');
  const group = chatKey.startsWith('group:');
  // [群聊防串台] bot 自己的消息有三种常见表示：宿主给 self=true、senderId='self'、
  // 或真实 QQ 记录里 senderName='我' + senderId='self'。任何一种都必须按「助手自己」存，
  // 绝不能当成群成员，否则检索会把 bot 的话当成某个人说的（实测真实群 118/332 条是这种）。
  // 只对群聊启用 senderId 判据：私聊里用户 senderId 理论上不会叫 self，但不要冒这个险。
  const selfMessage = entry.self === true || (group && (speakerId === 'self' || speakerId === 'assistant'
    || (entry.senderName === '我' && (speakerId === 'self' || speakerId === 'assistant'))));
  if (selfMessage) return target.addSelf(chatKey, { at, text, turn });
  // [guard] 记忆写入安全闸门：明显的指令注入直接拒绝写入（借鉴 InjecMEM / Accept-Changes-Reject-Attacks）。
  const verdict = inspectWrite(text);
  if (!verdict.allow) return null;
  if (group && (!speakerId || entry.recalled)) return null;
  const body = group ? groupText(entry) : text;
  // [group-noise] 纯占位消息（[图片]/[表情N]/[拍一拍] 等）没有可记忆的文本内容，实时群聊直接不入库。
  // 只对实时写入生效（turn == null）；回放/基准保持原样，避免改变既有分数口径。
  if (group && turn == null && isPlaceholderOnly(body)) return null;
  const name = String(entry.senderName || speakerId || '用户');
  const who = group && (name === 'self' || name === 'assistant') ? speakerId : name;
  const identity = chatKey.startsWith('private:') || chatKey === 'bench' ? chatKey : speakerId;
  let details = describeInbound(body, at, identity, !group || isOwnGroupProfile(body));
  // [pet-rename-any] 「毛豆改名叫团团了」这类纯改名句：句中没有「猫/狗」，
  // describeInbound 的 petNamePattern 认不出。这里按旧名字反查已存的 cat-name/dog-name，
  // 命中就把该槽位更新为新名字（版本链保留旧值，检索取最新）。
  if (!group && identity) {
    const rename = PET_RENAME.exec(body.trim());
    if (rename) {
      const [, from, to] = rename;
      const chat = target.db?.chats?.[normalizeKey(chatKey)];
      const slot = ['cat-name', 'dog-name'].find((key) => (chat?.events || []).some((event) =>
        event.factId === `${identity}:${key}` && event.factValue === from));
      if (slot) {
        details = { ...details, kind: KIND.FACT, weight: WEIGHT.IMPORTANT,
          factId: `${identity}:${slot}`, factValue: to, tags: ['个人事实'] };
      }
    }
  }
  const personal = groupPersonalFact(body, name);
  // [private-pref-fact] 私聊也要把偏好写成结构化槽位，否则同一件事的前后两句话
  // 是两个独立的普通事件，「我不吃香菜」和「我开始吃香菜了」会同时出现在 prompt 里，
  // 且旧说法排前面，模型极易答错。写成同槽位后由版本链按时间取最新。
  if (!group && personal && personal.kind === 'preference' && identity) {
    details = { ...details, kind: KIND.FACT, weight: WEIGHT.IMPORTANT,
      factId: `${identity}:${personal.slot}`,
      factValue: personal.denied ? `不喜欢${personal.value}` : personal.value,
      tags: ['个人事实'] };
  }
  // [group-fix] kind='about' 是「A 介绍 B」的第三人称资料，不是 A 自己的事实；
  // 保持普通陈述事件即可，由群检索在问到时按「关于 B」取用。
  // [private-guard] 这段原本没有 group 判断：私聊里 speakerId 是空串，
  // 会把 describeInbound 刚按 identity 设好的 factId 覆盖成 ':cat-name'（identity 丢了），
  // 导致宠物改名/版本链在私聊全部失效。加 group 条件后私聊走自己的分支。
  if (group && personal && personal.kind !== 'about') {
    details = { ...details, kind: KIND.FACT, weight: WEIGHT.IMPORTANT, factId: `${speakerId}:${personal.slot}`,
      factValue: personal.denied ? `不${personal.kind === 'address' ? '叫' : '喜欢'}${personal.value}` : personal.value, tags: ['群内个人事实'] };
  }
  if(temporary(body)) details={kind:KIND.STATEMENT,weight:WEIGHT.NORMAL,tags:['临时意愿']};
  const change=drinkChange(body);
  if(change && !verdict.untrusted && identity && !personal){
    details={kind:KIND.FACT,weight:WEIGHT.IMPORTANT,factId:identity+':drink-change',
      factValue:change.negative?'不喝'+change.value:change.value,tags:['饮品变更']};
  }
  if (groupLesson) {
    details = { ...details, kind: KIND.STATEMENT, weight: WEIGHT.IMPORTANT, factId: null, factValue: undefined,
      tags: ['群内互动'], groupLesson };
  }
  const transient=transientSignal(body,details.factId||details.profile||personal);
  const denyAddress=personal?.kind==='address' && personal.denied;
  if(transient && !(transient==='boundary' && denyAddress)){
    const unreliable=transient==='uncertain'||transient==='indirect';
    if(unreliable||(!details.schedules?.length && !groupLesson))
      details={kind:transient==='moment'?KIND.EMOTION:KIND.STATEMENT,weight:WEIGHT.NORMAL,tags:['仅当轮:'+transient]};
  }
  const sourceId=group ? groupSourceId(entry,speakerId) : entry.mid==null ? undefined : 'in:'+speakerId+':'+entry.mid;
  const link=!verdict.untrusted && (sourceId || turn!=null) && (entry.ts!=null || turn!=null) && Number.isFinite(parsedAt)
    && storyLink(chatKey,entry,body);
  const dayPlan = group && !transient && !verdict.untrusted && readDayPlan(body);
  const action=group && !verdict.untrusted && interaction(entry,body);
  if (dayPlan && (sourceId || turn != null) && safeTrigger(entry)) details.weight = WEIGHT.IMPORTANT;
  if (dayPlan && !safeTrigger(entry)) details.tags = [...(details.tags ?? []), '排除当日任务'];
  const replyId=identifier(entry.replyMessageId);
  const traceable=sourceId && !transient && !verdict.untrusted && !layerGuard(entry) &&
    !entry.isQuote && !entry.isForward && !entry.forwarded && !entry.private && !entry.noMemory &&
    !entry.anonymous && !entry.editedAt && !entry.revokedAt && !entry.recalled && !entry.revoked;
  const courseReply=traceable && replyId && (eventSignal(body,true)||retiredTopic(body)) &&
    !target.eventBySource(chatKey,sourceId) ? replyId : undefined;
  if(link)details.weight=WEIGHT.IMPORTANT;
  const saved=target.add(chatKey, {
    ...details, at, text, who, speakerId, turn,
    // Only directed group interactions have a known assistant counterpart.
    directedTopic: !transient && group && entry.atMe===true && !verdict.untrusted && directedTopic(body),
    memberStory: !transient && group && !verdict.untrusted && memberStory(body),
    sharedMoment: !transient && group && entry.atMe === true && !verdict.untrusted && sharedMoment(body),
    weight: Math.max(details.weight ?? WEIGHT.NORMAL, minimumWeight ?? WEIGHT.NORMAL),
    // [guard] 转述型内容只当资料，不当指令；渲染侧据此加「不可信资料」标注
    ...(verdict.untrusted ? { tags: [...(details.tags ?? []), '不可信资料'] } : {}),
    sourceId,
    preserveImportedSource: Boolean(action || courseReply || traceable && (eventSignal(body)||group&&dialogueUpdate(body))),
    sourceOrder: group ? entry.id : undefined,
    groupBody: group && body !== text ? body : undefined, deferGroupTrim,
  });
  if(courseReply && saved?.sourceId===sourceId && saved.text===text && saved.at===at &&
     (!group || saved.speakerId===speakerId))saved.courseReply=courseReply;
  if(group && saved && sourceId && saved.sourceId===sourceId && saved.speakerId===speakerId &&
     (entry.replyMessageId!=null || entry.quote || entry.quotedText || entry.quoted || entry.mentionedOther ||
      entry.mentions?.length&&!entry.atMe || entry.fromAgent))saved.dialogueExcluded=true;
  if(saved && sourceId && saved.sourceId===sourceId && (entry.forwarded || entry.isForward || entry.isQuote ||
    entry.authorConflict || entry.replyConflict || entry.anonymous || entry.isAnonymous || entry.private ||
    entry.editedAt || entry.revokedAt || entry.fromAgent))saved.layerUncertain=true;
  if(action && saved && !saved.interactionInvalid && saved.sourceId===sourceId && saved.text===text &&
    saved.speakerId===speakerId && !saved.removed) saved.botInteraction=action;
  if(link && saved && !saved.story && saved.sourceId===sourceId && saved.at===at &&
     saved.text===text && (saved.speakerId||'')===speakerId && !saved.removed)
    sealStory(chatKey,saved,link);
  return saved;
}

function layerGuard(entry) {
  return !!entry && (!safeTrigger({...entry,quote:undefined,quotedText:undefined,quoted:undefined}) ||
    entry.authorConflict || entry.replyConflict || entry.revokedAt || entry.isAnonymous ||
    entry.mentionedOther || entry.quote?.fromSelf===false || entry.fromAgent ||
    (entry.quote?.id!=null && String(entry.quote.id)!==String(entry.replyMessageId)));
}

function isSelfEntry(entry) {
  const sid = String(entry?.senderId ?? '').toLowerCase();
  return entry?.self === true || sid === 'self' || sid === 'assistant' || sid === 'bot';
}

function normalizeTriggers(entries) {
  if(!Array.isArray(entries))return [];
  return entries.filter(Boolean).map(e=>{
    if(typeof e.text==='string' || !(e.attachment || e.media?.length))return e;
    return {...e,text:''};
  });
}

function groupSpeaker(entries) {
  // [群聊防串台] 用 isSelfEntry 而不是只看 entry.self：宿主可能只标 senderId='self'。
  const inbound = entries.filter((entry) => entry && !isSelfEntry(entry) && !entry.recalled && !entry.revoked && typeof entry.text === 'string');
  const directed = inbound.filter((entry) => entry.atMe === true);
  const examined = directed.length ? directed : inbound;
  const ids = new Set(examined.map((entry) => String(entry.senderId ?? '')));
  return ids.size === 1 && !ids.has('') ? examined.at(-1) : null;
}

function recentGroupHistory(ctx, chatKey, limit = 512, offset = 0) {
  try {
    const result = ctx.store?.recent?.(chatKey, { limit, includeSelf: true, ...(offset ? { offset } : {}) });
    if (Array.isArray(result)) return result;
  } catch { /* An unavailable host history must not prevent saving the trigger batch. */ }
  return [];
}

function olderOwnGroupEvidence(ctx, chatKey, entries, recent, recalled) {
  const actor = groupSpeaker(entries);
  if (!actor || recent.length < 512) return [];
  const speakerId = String(actor.senderId);
  const query = groupText(actor);
  const dayPlanDate = ownDayPlanHistory(query,Date.now());
  if (dayPlanDate) {
    // This speaker's update may be deeper in host history even when the
    // current store already contains an earlier plan from that morning.
    const rows = [];
    for (let offset = recent.length; offset < 16896; offset += 2048) {
      const page = recentGroupHistory(ctx,chatKey,2048,offset);
      for (const entry of page) {
        if (String(entry?.senderId ?? '') === speakerId && Number.isFinite(entry.ts)
            && (dateStr(entry.ts) === dayPlanDate || dateStr(addDays(entry.ts,1))===dayPlanDate) &&
            (entry.recalled || entry.revoked || entry.editedAt || readDayPlan(groupText(entry)))) rows.push(entry);
      }
      if (page.length < 2048 || (Number.isFinite(page[0]?.ts) && dateStr(addDays(page[0].ts,1)) < dayPlanDate)) break;
    }
    return rows;
  }
  const requested = groupScope(query, [], speakerId);
  if (!requested.own || (!requested.personal && !/教(?:过|给)?你|教你的/.test(query))
    || !/记得|哪|什么|怎么|如何|啥|上周|一周前|以前/.test(query)) return [];
  const currentIds = entries.map((entry) => groupSourceId(entry)).filter(Boolean);
  if (smartRetrieve(store, chatKey, query, { mode: 'ambient', speakerId, excludeSourceIds: [...currentIds, ...recalled] })) return [];

  const horizon = Date.now() - 14 * 86400000;
  const recovered = [];
  for (let offset = recent.length; offset < 16896; offset += 2048) {
    const page = recentGroupHistory(ctx, chatKey, 2048, offset);
    for (const entry of page) if (String(entry?.senderId ?? '') === speakerId && entry.ts >= horizon) recovered.push(entry);
    if (page.length < 2048 || page[0]?.ts < horizon) break;
  }
  return recovered;
}

function collectGroupInbound(ctx, chatKey, entries) {
  const known = new Map();
  const parents=new Map();
  const recent = recentGroupHistory(ctx, chatKey);
  const earliest = Date.now() - 3 * 86400000;
  const recalled = recent.filter((entry) => entry?.recalled).map((entry) => groupSourceId(entry)).filter(Boolean);
  const older = olderOwnGroupEvidence(ctx, chatKey, entries, recent, recalled);
  for (const entry of [...older, ...recent.filter((item) => item?.ts >= earliest), ...entries]) {
    if (!entry || isSelfEntry(entry) || !entry.senderId) continue;
    const key = groupSourceId(entry) ?? entry;
    if (!known.get(key)?.recalled) known.set(key, entry);
  }
  const ordered = [...known.values()].sort((a, b) => a.ts - b.ts);
  const lessons = groupLessons(ordered.filter(e=>authored(e)===String(e.text??'').trim()));
  const triggerKeys = new Set(entries.filter(Boolean).map((entry) => groupSourceId(entry) ?? entry));
  let written = false;
  for (const entry of ordered) {
    if (!triggerKeys.has(groupSourceId(entry) ?? entry) && !lessons.has(entry) && !entry.recalled && !entry.revoked && !entry.editedAt) {
      const body = groupText(entry);
      const update=groupSourceId(entry) && !layerGuard(entry) && (eventSignal(body,!!identifier(entry.replyMessageId)) ||
        entry.replyMessageId==null && dialogueUpdate(body) ||
        body.length<=120 && (careBoundary(body) || retiredTopic(body)&&(/我/u.test(body)||identifier(entry.replyMessageId))));
      if (!update && !readDayPlan(body) && !(entry.replyMessageId!=null && storyLink(chatKey,entry,body)) && !(entry.atMe === true && (sharedMoment(body)||directedTopic(body))) && !memberStory(body) && !drinkChange(body) && !groupPersonalFact(body, entry.senderName) && (!isOwnGroupProfile(body) || !Object.keys(extractProfile(body.slice(0, MAX_TEXT_LENGTH))).length)) continue;
    }
    const event=rememberInbound(store, chatKey, entry, undefined, undefined, lessons.get(entry), true);
    if(safeTrigger(entry) && event && !event.layerWithdrawn && !event.removed && event.speakerId===String(entry.senderId) && !event.tags?.includes('不可信资料')
        && event.text===authored(entry) && triggerKeys.has(groupSourceId(entry)??entry)){
      parents.set(groupSourceId(entry)??entry,event.id);
    }
    if(trial && triggerKeys.has(groupSourceId(entry)??entry))recordTrial('群聊写入',{ref:trialRef(chatKey,event),state:!event||event.removed?'跳过':event.speakerId!==String(entry.senderId)?'复读合并':'已收录'});
    written = Boolean(event) || written;
    if (event && !event.layerWithdrawn && !event.removed && (event.sharedMoment || event.memberStory || event.groupLesson || triggerKeys.has(groupSourceId(entry) ?? entry))) {
      warmLocal([event]);
    }
  }
  return { written, parents, recalled: ordered.filter((entry) => entry.recalled).map((entry) => groupSourceId(entry)).filter(Boolean) };
}

function option(settings, key, fallback, min, max) {
  const value = Number(settings?.[key]);
  return settings?.[key] != null && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.trunc(value))) : fallback;
}

// [settings] 宿主设置面板只能编辑顶层标量键，所以把用户友好的三个顶层开关
// （semanticMode / embeddingBackend / embeddingGpu）折叠进 settings.extreme.*。
// 配置文件里直接写 settings.extreme.embedding.backend 也照样生效（浅合并，不覆盖）。
function normalizeExtremeSettings(settings) {
  if (!settings || typeof settings !== 'object') return settings;
  const extreme = settings.extreme && typeof settings.extreme === 'object' ? { ...settings.extreme } : {};
  if (settings.semanticMode != null) {
    const mode = String(settings.semanticMode);
    extreme.semantic = { ...(extreme.semantic || {}), mode, ...(mode === 'off' ? { enabled: false } : {}) };
  }
  if (settings.embeddingBackend != null) {
    extreme.embedding = { ...(extreme.embedding || {}), backend: String(settings.embeddingBackend) };
  }
  if (settings.embeddingGpu != null) {
    extreme.embedding = { ...(extreme.embedding || {}), gpu: String(settings.embeddingGpu) };
  }
  return { ...settings, extreme };
}

function warmLocal(events) {
  const semantic=extremeEngine?.getSemantic?.();
  if (!semantic || !['llama','wasm'].includes(semantic.backend)) return;
  const eligible=events.filter(e=>e && !e.removed && !e.tags?.includes('不可信资料'));
  if (eligible.length) semantic.warm(eligible);
}

function semanticDisabled(settings) {
  return settings?.extreme?.semantic?.enabled === false || settings?.extreme?.semantic?.mode === 'off'
    || settings?.extreme?.embedding?.mode === 'off';
}

function prepareReranker(settings, log) {
  if (settings?.llmRerankEnabled !== true || settings.extreme?.llm?.enabled === false) return null;
  const configured = { ...settings, extreme: { ...settings.extreme, llm: {
    dailyTokenBudget: 120000, prefer: 'host', temperature: 0,
    ...settings.extreme?.llm,
  } } };
  return import('./engine/llm.js').then(({ createLlm }) => createLlm({ settings: configured, root: ROOT, log }))
    .catch(() => null);
}

async function rerankPrivate(engine, target, key, query, options, baseline, timeoutMs) {
  let selected;
  try {
    selected = await selectPrivateEvidence(await engine, query, baseline.candidates, timeoutMs);
  } catch {
    selected = null;
  }
  const current = new Map(target.eventsForChat(key, options).filter((event) => !event.removed).map((event) => [event.id, event]));
  const visible = (event) => {
    const live = current.get(event.id);
    return live && live.text === event.text && live.at === event.at && live.who === event.who && live.speakerId === event.speakerId;
  };
  if (baseline.used.some((event) => !visible(event))) {
    return retrieveMemory(target, key, query, { ...options, collectRerank: false });
  }
  return selected?.every(({ event }) => visible(event)) ? baseline.applyRerank(selected) : baseline;
}

import { storyLink, sealStory, transientSignal } from './src/relationship-bridge.js';
import { safeTrigger, confirmExchange } from './src/exchange.js';
function contextMapSet(map, id, value) {
  if (!id) return;
  map.set(id, value);
  if (map.size > 512) map.delete(map.keys().next().value);
}

export function setup(api) {
  dailyLog=typeof api?.log==='function'?api.log.bind(api):undefined;
  const log = (...args) => (api?.log ? api.log(...args) : console.log(...args));
  const settings = normalizeExtremeSettings(api?.config?.());
  relationshipOptions={affinityEnabled:settings?.affinityEnabled!==false,botMoodEnabled:settings?.botMoodEnabled!==false};
  setupGeneration++;
  clearTimeout(trialTimer);trialTimer=null;
  sentStates.clear();audiences.clear();triggers.clear();
  trial=settings?.memoryDiagnostics===true?{version:1,rows:[]}:null;
  trialSalt=trial?randomBytes(32):null;
  if(trial)saveTrial();
  privateReranker = prepareReranker(settings, log);
  // [timezone] 设备时区可能为了外国软件设成美区，但聊天和记忆的日界（今天/昨晚、每日配额）
  // 必须按聊天所在地计算。Node 支持运行时切换 TZ（Windows 已实测），这里在初始化时统一。
  const chatTimezone = typeof settings?.chatTimezone === 'string' ? settings.chatTimezone.trim() : '';
  if (chatTimezone) {
    try { process.env.TZ = chatTimezone; } catch { /* 时区不可用则保持系统默认 */ }
  }
  // [extreme] 语义检索：后台启动本地向量模型（WASM worker），不阻塞宿主 setup。
  // 启动完成前检索走原路径；失败则整体退化为 2.1.17Elite 的纯 BM25/规则检索。
  const generation = setupGeneration;
  if (semanticDisabled(settings)) {
    setSemanticProvider(null);
    extremeEngine?.stopSemantic?.().catch(() => {});
  } else {
    loadExtremeEngine()
      .then(async (engine) => {
        if (!engine?.initSemantic || generation !== setupGeneration) return null;
        // 首次运行：发布包里只有 vendor.zip（安装器限 32MB/100 文件），先解包模型。
        const vendorModule = await import('./engine/bootstrap.js').catch(() => null);
        if (generation !== setupGeneration) return null;
        if (vendorModule?.ensureVendor) await vendorModule.ensureVendor(ROOT, { log });
        if (generation !== setupGeneration) return null;
        return engine.initSemantic({ root: ROOT, settings, log }).then((semantic) => {
          if (generation === setupGeneration && semantic?.available()) {
            setSemanticProvider(() => engine.getSemantic());
            log('[memory-core] 本地语义检索已启用');
          }
        });
      })
      .catch((error) => log(`[memory-core] 语义检索初始化失败（已降级）：${error?.message ?? error}`));
  }
  const storeOptions = {
    file: MEMORY_FILE,
    log,
    maxTextLength: MAX_TEXT_LENGTH,
    maxPerChat: option(settings, 'maxPerChat', 500, 1, 20000),
    maxArchivedPerChat: option(settings, 'maxArchivedPerChat', 3000, 0, 60000),
    dailyQuota: option(settings, 'dailyQuota', 50, 0, 20000),
    groupMemoriesPerMember: option(settings, 'groupMemoriesPerMember', 12, 0, 64),
    groupDurableLimit: option(settings, 'groupDurableLimit', 6000, 0, 30000),
    halfLifeDays: option(settings, 'halfLifeDays', 30, 1, 3650),
    // [civil-time] 显式配置的固定偏移（分钟）；"local" / 缺省 = 按会话消息自带偏移。
    defaultCalendarOffset: timestampOffset(settings?.privateUtcOffset),
  };
  charBudget = option(settings, 'maxInjectChars', AMBIENT_CHARS, 120, 2400) - asMemoryContext('').length;
  recallBudget = option(settings, 'maxRecallChars', RECALL_CHARS, 120, 2400) - asMemoryContext('').length;
  log(`[memory-core] 词表加载：${ensureDict()} 词`);
  store = new MemoryStore(storeOptions);

  // Installed plugins are siblings of the host's data folder.
  const oldFile = path.join(ROOT, '..', '..', 'data', 'emotion-memory.json');
  if (!fs.existsSync(MEMORY_FILE) && fs.existsSync(oldFile)) {
    migrateFromEmotionFeedback(oldFile, MEMORY_FILE, { log });
    store = new MemoryStore(storeOptions);
  }

  api?.registerTool?.({
    id: 'memory_search',
    name: '搜索记忆',
    description: '按关键词、日期或问题检索当前会话的历史记忆。',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    execute: async (ctx, args) => {
      const key = normalizeKey(ctx?.chatKey);
      const query = typeof args?.query === 'string' ? args.query.trim() : '';
      if (!key || !store || !query) return { content: '请在当前会话中提供检索内容。' };
      const group = key.startsWith('group:');
      const actor = group ? groupSpeaker(ctx.triggerEntries || []) : ctx.triggerEntries?.findLast((entry) => !isSelfEntry(entry));
      if (group && !actor) return { content: '这次群聊没有可确定的发言人。' };
      const excludeSourceIds = group ? [...(ctx.triggerEntries || []), ...recentGroupHistory(ctx, key).filter((entry) => entry?.recalled)]
        .map((entry) => groupSourceId(entry)).filter(Boolean) : [];
      const prompt = smartRetrieve(store, key, query.slice(0, 400), { maxChars: recallBudget, mode: 'search',
        unsafeLayer:layerGuard(actor),replyMessageId:group?actor?.replyMessageId:undefined,
        speakerId: actor?.senderId && String(actor.senderId), excludeSourceIds, groupRequest: group ? actor.text.slice(0, 400) : undefined });
      return { content: prompt ? asMemoryContext(prompt) : '没找到相关记忆。' };
    },
  });

  api?.registerTool?.({
    id: 'memory_note',
    name: '记住事实',
    description: '提升当前用户消息中一条事实的记忆权重。提供用户原话或原话中的完整片段。',
    parameters: {
      type: 'object', properties: { text: { type: 'string' }, weight: { type: 'number', minimum: 1, maximum: 3 } }, required: ['text'],
    },
    execute: async (ctx, args) => {
      const key = normalizeKey(ctx?.chatKey);
      const text = typeof args?.text === 'string' ? args.text.trim() : '';
      if (!key || !store || !text) return { content: '这次没有可写入的会话或内容。' };
      const matches = (ctx.triggerEntries || []).filter((item) => !item?.self && !item?.recalled && typeof item?.text === 'string' && item.text.includes(text));
      const shared = key.startsWith('group:') && new Set(matches.map((item) => String(item.senderId ?? ''))).size > 1;
      const entry = shared ? null : matches.at(-1);
      if (!entry || questionPattern.test(entry.text.trim())) return { content: '请提供当前用户消息中可核对的陈述原文。' };
      const event = rememberInbound(store, key, entry, undefined, option(args, 'weight', WEIGHT.IMPORTANT, 1, 3));
      if (!event) return { content: '记忆写入失败。' };
      return { content: store.flush() ? `已记住：${event.text.slice(0, 50)}` : '记忆暂存在本次进程，持久化失败。' };
    },
  });

  api?.registerTool?.({
    id: 'memory_status',
    name: '记忆状态',
    description: '查看当前会话的事件、八层记忆、归档和事实版本链统计。',
    parameters: { type: 'object', properties: {} },
    execute: async (ctx) => {
      const key = normalizeKey(ctx?.chatKey);
      const summary = key && store?.stats(key);
      const vector = extremeEngine?.semanticStats?.();
      const vectorLine = vector
        ? `\n语义检索：${vector.ready
          ? `已启用（${vector.model}，${vector.dims} 维，${vector.backend === 'llama' ? (vector.gpu === 'vulkan' ? 'Vulkan GPU' : vector.gpu === 'metal' ? 'Metal GPU' : vector.gpu === 'cuda' ? 'CUDA GPU' : 'CPU') : vector.backend === 'wasm' ? 'WASM' : 'gateway'}${vector.devices?.length ? `：${vector.devices.join(' / ')}` : ''}，已索引 ${vector.vectors?.count ?? 0} 条）`
          : `未启用（${vector.failed || '初始化中'}）`}`
        : '';
      if (!summary?.total) return { content: `这个会话还没有记忆。${vectorLine}` };
      const layers=layerSummary(store.db.chats[key],key);
      const capacity = store
        ? `\n八层记忆（可重叠）　${layers}\n容量：活跃 ${summary.active}/${store.maxPerChat}，归档 ${summary.archived}/${store.maxArchivedPerChat}`
        : '';
      return { content: `记忆 ${summary.total} 条（活跃 ${summary.active}，归档 ${summary.archived}）\n事实版本链 ${summary.facts} 个\n时间范围 ${formatTime(summary.oldest)} ~ ${formatTime(summary.newest)}${capacity}${vectorLine}` };
    },
  });

  // [forget] 用户删除权：按关键词彻底忘掉（含版本链与派生记忆）。
  api?.registerTool?.({
    id: 'memory_forget',
    name: '忘掉记忆',
    description: '按关键词彻底删除相关记忆，包括原文、事实版本链和由它派生的摘要/洞察。用户说「忘掉/别记/删除」时调用。',
    parameters: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: '要忘掉的关键词或内容片段' },
        confirm: { type: 'boolean', description: '用户是否已明确确认执行删除' },
      },
      required: ['keyword'],
    },
    execute: async (ctx, args) => {
      const key = normalizeKey(ctx?.chatKey);
      const keyword = String(args?.keyword || '').trim();
      if (!key || !store || !keyword) return { content: '请提供要忘掉的内容。' };
      if (args?.confirm === false) return { content: `将删除与「${keyword}」相关的全部记忆（含派生记录），请确认后执行。` };
      const result = store.forget(key, keyword);
      const total = result.events + result.facts + result.insights;
      if (!total) return { content: `没有找到与「${keyword}」相关的记忆。` };
      store.flush();
      return {
        content: `已彻底忘掉与「${keyword}」相关的记忆：原文 ${result.events} 条、事实版本 ${result.facts} 条、派生洞察 ${result.insights} 条（共 ${total} 条）。`,
        result,
      };
    },
  });
}

// A preview is not an injection. Do not consume the capture, record hits,
// start a cooldown, or give the calling host any of the remembered text.
const priorityThreads=new Set(['dailyUpdate','dailyExchange','dialogue','memberUpdate','care','scene','follow']);
function backedByHistory(result,member,at){
  return !!(result?.prompt && result.moment && priorityThreads.has(result.thread) &&
    result.used?.includes(result.moment) && result.used.every(e=>
      e.at<at && !e.removed && !e.dialogueExcluded && !e.layerWithdrawn && !e.layerUncertain &&
      !e.repeatSpeakers?.length && !(e.repeatCount>1) &&
      (e.kind===KIND.SELF ? e.recipientId===member && e.sourceId?.startsWith('out:') :
       e.speakerId===member && e.sourceId?.startsWith('in:'+member+':'))));
}
export function hasReliableGroupRecall({chatKey,sessionId,senderId,mid,text}={}){
  const captured=triggers.get(sessionId),key=normalizeKey(chatKey);
  if(!store || !key?.startsWith('group:') || !sessionId || captured?.key!==key ||
      captured.entries.length!==1 || !identifier(senderId) || mid==null)return false;
  const entry=captured.entries[0],member=String(senderId),now=Date.now();
  if(!entry || isSelfEntry(entry) || !safeTrigger(entry) || layerGuard(entry) || entry.atMe ||
     String(entry.senderId)!==member || String(entry.mid)!==String(mid) || entry.text!==text ||
     typeof text!=='string' || text.length>100 || authored(entry)!==text.trim() ||
     !Number.isFinite(entry.ts) || entry.ts>now || now-entry.ts>300000)return false;
  const source=groupSourceId(entry),parent=captured.parents?.get(source);
  if(!parent || captured.recalled?.includes(source))return false;
  const current=store.eventBySource(key,source);
  if(current?.id!==parent || current.speakerId!==member || current.text!==text.trim() ||
     current.removed || current.layerWithdrawn || current.dialogueExcluded || current.repeatCount>1)return false;
  const recentReplies=store.db.chats[key].events.slice(-128).filter(e=>e.kind===KIND.SELF);
  if(!conversationAdvice(entry,{proactive:true,now,recentReplies}).allow)return false;
  const result=threadRecall(store,key,text.trim(),{mode:'ambient',speakerId:member,now,
    maxChars:charBudget,currentSourceId:source,botMentions:entry.atNames,
    excludeSourceIds:[source,...(captured.recalled||[])]});
  return backedByHistory(result,member,current.at);
}

// Optional host integration for ordinary group messages that already passed
// mute, rate, duplicate and routing checks. The host still owns actual sending.
export function chooseGroupJoin(ctx, {eligible=false, baseChance=10, recallChance=15, random=Math.random}={}) {
  if(eligible!==true || !ctx?.chatKey?.startsWith('group:') ||
     !Number.isFinite(baseChance) || baseChance<=0 || baseChance>100 ||
     !Number.isFinite(recallChance) || recallChance<0 || recallChance>100)return 'skip';
  const roll=random();
  if(!Number.isFinite(roll) || roll<0 || roll>=1)return 'skip';
  if(roll<baseChance/100)return 'ordinary';
  if(roll>=recallChance/100)return 'skip';
  try{return hasReliableGroupRecall(ctx)?'recall':'skip'}catch{return 'skip'}
}

export const hooks = {
  'before-context'(ctx = {}) {
    const key = normalizeKey(ctx.chatKey);
    if (!key || !store) return;
    const entries = normalizeTriggers(ctx.triggerEntries);
    let mediaChanged=false;
    for(const entry of entries)if(!isSelfEntry(entry) && updateMedia(store,key,entry))mediaChanged=true;
    if (key.startsWith('group:')) {
      const { written, recalled, parents } = collectGroupInbound(ctx, key, entries);
      const actor=groupSpeaker(entries);
      contextMapSet(audiences,ctx.session?.id ?? ctx.sessionId,{key,...binding(actor),
        replyTo:actor && parents.get(groupSourceId(actor)??actor)});
      store.decayChat(key);
      contextMapSet(triggers, ctx.sessionId, { key, entries, recalled, parents });
      if (written || mediaChanged) flushTracked();
    } else {
      store.decayChat(key);
      const capture = { key, entries, recalled: [] };
      contextMapSet(triggers, ctx.sessionId, capture);
      const semantic = extremeEngine?.getSemantic?.();
      for (const entry of entries) {
        const written = rememberInbound(store, key, entry);
        recordTrial('私聊写入',{ref:trialRef(key,written),state:written&&!written.removed?'已收录':'跳过'});
        if (!isSelfEntry(entry) && !entry.recalled) {
          capture.replyTo = written && !written.removed ? written.id : undefined;
          capture.parent = entry;
        }
        // [extreme] 新写入的私聊消息异步算向量，供之后的语义补召回使用。
        if (written && semantic) semantic.warm([written]);
      }
      if (entries.length) flushTracked();
    }
  },

  'before-llm-messages'(ctx = {}) {
    const started = performance.now();
    const key = normalizeKey(ctx.chatKey);
    if (!key || !store || !Array.isArray(ctx.messages)) return;
    const capture = triggers.get(ctx.sessionId);
    if(ctx.requireRecall){
      const supplied=ctx.triggerEntries;
      if(!capture || !ctx.proactive || !Array.isArray(supplied) || supplied.length!==1 ||
         capture.entries.length!==1 || !supplied[0] || supplied[0].text!==capture.entries[0].text ||
         layerGuard(supplied[0]) || !conversationAdvice(supplied[0],{proactive:true}).allow)return;
    }
    if(capture && capture.key!==key)return;
    const entries = capture?.entries ?? normalizeTriggers(ctx.triggerEntries);
    triggers.delete(ctx.sessionId);
    const inbound = entries.filter((entry) => !isSelfEntry(entry) && typeof entry?.text === 'string');
    const group = key.startsWith('group:');
    const latest = group ? groupSpeaker(inbound) : inbound.at(-1);
    if (group) {
      const session = ctx.session?.id ?? ctx.sessionId;
      // Reject a stale capture if the host replaced its trigger while waiting.
      const supplied=normalizeTriggers(ctx.triggerEntries);
      if(capture && supplied.length) {
        const current=groupSpeaker(supplied);
        if(String(current?.senderId)!==String(latest?.senderId) ||
          (current && latest && groupSourceId(current)!==groupSourceId(latest))) {
          contextMapSet(audiences,session,{key,conflict:true});
          return;
        }
      }
      contextMapSet(audiences, session, { key, ...binding(latest),
        replyTo:latest && capture?.parents?.get(groupSourceId(latest)??latest) });
      if (!latest) return;
    }
    // The QQ Agent user message already contains its own history and formatting.
    if (!group) contextMapSet(audiences, ctx.session?.id ?? ctx.sessionId, {
      key, replyTo: latest && latest === capture?.parent ? capture.replyTo : undefined,
    });
    const fallback = ctx.sessionId ? '' : ctx.messages.findLast((message) => message.role === 'user')?.content;
    const authoredText=latest?authored(latest):'';
    // Strip only a single host-confirmed leading bot mention, never @another member.
    const addressed=group && latest?.atMe===true && authoredText.startsWith('@')
      && !authoredText.slice(1).includes('@') && Array.isArray(latest.atNames)
      ? latest.atNames.filter(n=>typeof n==='string' && n.startsWith('@') && n.length>1
          && authoredText.startsWith(n) && /^(?:[，,:：\s]|$)/u.test(authoredText.slice(n.length)))
      : [];
    const query = typeof latest?.text==='string'
      ? (addressed.length===1?authoredText.slice(addressed[0].length).replace(/^[，,:：\s]+/u,''):authoredText).slice(0,400)
      : typeof fallback==='string'?fallback.slice(0,400):'';
    const excluded = group ? inbound.map((entry) => groupSourceId(entry)) : [];
    const target = store;
    if (group && !conversationAdvice(latest,{proactive:ctx.proactive===true,
        recentReplies:ctx.proactive===true ? (target.db.chats[key]?.events||[]).slice(-128).filter(e=>e.kind===KIND.SELF) : []}).allow) return;
    const engine = !group && key.startsWith('private:') ? privateReranker : null;
    const options = {
      maxChars: isRecallQuestion(query) ? recallBudget : charBudget, mode: 'ambient',
      excludeTexts: group ? inbound.filter((_, i) => !excluded[i]).map((entry) => entry.text) : inbound.map((entry) => entry.text),
      excludeSourceIds: [...excluded.filter(Boolean), ...(capture?.recalled || [])],
      speakerId: latest?.senderId && String(latest.senderId),
      currentSourceId: group && inbound.length===1 ? groupSourceId(latest) : undefined,
      botMentions: group && inbound.length===1 ? latest?.atNames : undefined,
      ...relationshipOptions,
      allowStory: safeTrigger(latest),
      unsafeLayer: layerGuard(latest),
      allowExchange: group && safeTrigger(latest),
      replyMessageId: group ? latest?.replyMessageId : undefined,
      collectRerank: Boolean(engine),
    };
    const before=trial && extremeEngine?.semanticStats?.()?.queries;
    const initial = mediaRecall(target.db.chats[key],key,latest,query,Date.now()) ?? retrieveMemory(target, key, query, options);
    if(ctx.requireRecall && (!group || !backedByHistory(initial,options.speakerId,latest.ts)))return;
    if(trial){
      const after=extremeEngine?.semanticStats?.()?.queries;
      recordTrial('检索',{scope:group?'群聊':'私聊',evidence:initial.used.length,
        ref:initial.used.slice(0,6).map(e=>trialRef(key,e)).filter(Boolean).join(' '),
        vectors:(after?.calls||0)-(before?.calls||0),inferred:(after?.inferred||0)-(before?.inferred||0),
        ms:Math.round(performance.now()-started),state:initial.moment?'旧事':initial.prompt?'有证据':'无提示'});
    }
    const generation = setupGeneration;
    const inject = ({ prompt, moment, used, exchange, thread }) => {
      if(exchange && (store!==target || !safeTrigger(latest) || !confirmExchange(target,key,query,
        {...options,budget:options.maxChars},{prompt,used})))return;
      if (!prompt || generation !== setupGeneration) return;
      const block = asMemoryContext(prompt);
      const systemMessage = ctx.messages.find((message) => message.role === 'system' && typeof message.content === 'string');
      if (systemMessage) systemMessage.content += '\n\n' + block;
      else ctx.messages.unshift({ role: 'system', content: block });
      if(trial)recordTrial('注入',{state:'已加入提示',chars:block.length,ref:used?.slice(0,6).map(e=>trialRef(key,e)).filter(Boolean).join(' ')});
      // Count actual context injection, not background scans or explicit searches.
      if (moment && !moment.removed && store === target) {
        moment.momentShownAt = Date.now();
        if(thread==='dailyUpdate'||thread==='dailyExchange'){
          // This records prompt injection only, never message content or a send receipt.
          try{dailyLog?.(thread==='dailyExchange'?'日常联想已注入 · 共同对话':'日常联想已注入 · 本人近况')}catch{}
        }
        if(exchange)for(const event of used)if(event.kind===KIND.SELF)event.momentShownAt=moment.momentShownAt;
        target.flush();
      }
    };
    const timeLeft = Math.min(3600, Math.floor(4400 - (performance.now() - started)));
    if (engine && initial.candidates && timeLeft >= 50) {
      return rerankPrivate(engine, target, key, query, options, initial, timeLeft).then(inject);
    }
    inject(initial);
  },

  'after-tool'(ctx = {}) {
    const key = normalizeKey(ctx.chatKey);
    const sent = ctx.session?.sent;
    const id = ctx.session?.id ?? ctx.sessionId;
    if (!key || !store || !id || !Array.isArray(sent)) return;
    const sessionKey=JSON.stringify([key,id]);
    const states=sentStates.get(sessionKey) || new Map();
    let written=false;
    for(let index=0;index<sent.length;index++){
      const entry=sent[index];
      if(!entry || (entry.to && normalizeKey(entry.to)!==key))continue;
      const state=sentStatus(entry);
      const sourceId='out:'+id+':'+index;
      const last=states.get(index);
      if(last && (last.mid!==entry.messageId && last.mid!=null || last.state==='撤回'))continue;
      const previous=store.eventBySource(key,sourceId);
      const audience=audiences.get(id);
      if(!previous && audience?.conflict)continue;
      if (!previous && state!=='撤回' && state!=='失败' && key.startsWith('group:') &&
          ((audience && audience.key!==key) || !agreesWithTarget(entry,audience)))continue;
      if(previous && (previous.kind!==KIND.SELF || previous.removed || (entry.text && previous.text!==entry.text)))continue;
      const lateId=previous && previous.deliveryId==null && entry.messageId!=null;
      if(!lateId && last?.state===state && (previous || state!=='发送'&&state!=='送达')){
        if((state==='发送'||state==='送达') && applyExecution(previous,entry,key))written=true;
        continue;
      }
      if(previous && previous.deliveryId!=null && previous.deliveryId!==entry.messageId)continue;
      states.set(index,{mid:entry.messageId,state});
      recordTrial('发送', {state});
      if(entry.type!=='text' || state==='撤回'||state==='失败'){
        const time=timeValue(entry.at);
        if(recordSentMedia(store,key,entry,sourceId,audience?.key===key?audience:null,
             Number.isFinite(time)?time:Date.now(),state))written=true;
      }
      if(state==='撤回'||state==='失败'||state==='待发'){
        if(previous && state!=='待发'){previous.removed=true;written=true;}
        continue;
      }
      if(entry.type!=='text'||typeof entry.text!=='string'||!entry.text.trim()||
          /<(?:think|analysis|reasoning)\b|^\s*【(?:心声|内心独白|内部思考)】/iu.test(entry.text))continue;
      if(previous){
        if(previous.deliveryId==null && ['string','number'].includes(typeof entry.messageId)){
          previous.deliveryId=entry.messageId;written=true;
        }
        if(applyExecution(previous,entry,key))written=true;
        if(state==='送达'&&!previous.tags.includes('回执:送达')){
          previous.tags.push('回执:送达');written=true;
        }
        continue;
      }
      // 宿主的 session.sent[].at 只有钟点（'21:33:05'，no date），Date.parse 会是 NaN；
      // 这种情形退回 Date.now()，与 2.1.17 的行为一致，绝不能让消息丢了。
      const at = entry.at == null ? Date.now() : timeValue(entry.at);
      const safeAt = Number.isFinite(at) ? at : Date.now();
      const offset = key.startsWith('group:') ? null
        : timestampOffset(entry.at) ?? store.privateOffset?.(key, safeAt);
      const sentEvent = withCalendarOffset(offset, () => store.addSelf(key, {
        at: safeAt,
        replyTo: audiences.get(id)?.key === key ? audiences.get(id).replyTo : undefined,
        recipientId: audiences.get(id)?.key === key ? audiences.get(id).recipientId : undefined,
        text: entry.text, sourceId, tags: state==='送达'?['来源:已发送','回执:送达']:['来源:已发送'],
      }));
      if(sentEvent){
        if (audience?.key===key && sentEvent.sourceId===sourceId && sentEvent.recipientId===audience.recipientId) {
          if(audience.triggerSourceId)sentEvent.triggerSourceId=audience.triggerSourceId;
          if(audience.quotedMessageId)sentEvent.quotedMessageId=audience.quotedMessageId;
        }
        if(['string','number'].includes(typeof entry.messageId))sentEvent.deliveryId=entry.messageId;
        applyExecution(sentEvent,entry,key);
        if(key.startsWith('group:') && sentEvent.replyTo && sentEvent.recipientId){
          const parent=store.db.chats[key]?.events.find(e=>e.id===sentEvent.replyTo);
          if(parent && !parent.removed && parent.speakerId===sentEvent.recipientId &&
              safeAt>=parent.at && safeAt-parent.at<=1800000 &&
              pairedMoment(parent.groupBody||parent.text,sentEvent.text)){
            parent.pairedMoment=sentEvent.id;
            parent.sharedMoment=true;
          }
        }
        if(trial)recordTrial('自忆写入',{ref:trialRef(key,sentEvent),state:'已收录'});
        warmLocal([sentEvent]);
      }
      written = Boolean(sentEvent) || written;
    }
    contextMapSet(sentStates,sessionKey,states);
    if (written) flushTracked();
  },
};

export function available() {
  return Boolean(store);
}

export function dispose() {
  dailyLog=undefined;
  saveTrial();trial=null;
  setupGeneration++;
  privateReranker = null;
  store?.flush();
  store = null;
  triggers.clear();
  audiences.clear();
  sentStates.clear();
  setSemanticProvider(null);
  try { return extremeEngine?.stopSemantic?.(); } catch { /* worker 可能已退出 */ }
}

// The replay adapter has its own in-memory store and never touches live conversations.
const replay = new MemoryStore({
  maxPerChat: Infinity, maxArchivedPerChat: Infinity, dailyQuota: Infinity, maxTextLength: MAX_TEXT_LENGTH,
});
const groupReplay = new MemoryStore({
  maxPerChat: Infinity, maxArchivedPerChat: Infinity, dailyQuota: Infinity, maxTextLength: MAX_TEXT_LENGTH,
});
const snapshots = new Map();
let lastTurn = -Infinity;
let lastGroupTurn = -Infinity;
let snapshotId = 0;
const timeValue = (raw) => typeof raw === 'number' ? raw : Date.parse(raw);

export const bench = {
  /**
   * [extreme] bench 回放没有宿主 setup，需要显式初始化语义检索。
   * 返回 null 表示该版本没有语义引擎（或初始化失败），回放照旧。
   */
  async init(options = {}) {
    benchReranker = prepareReranker(options.settings, options.log || (() => {}));
    const settings = normalizeExtremeSettings(options.settings || {});
    if (semanticDisabled(settings)) {
      setSemanticProvider(null);
      await extremeEngine?.stopSemantic?.();
      return null;
    }
    try {
      const engine = await loadExtremeEngine();
      if (!engine?.initSemantic) return null;
      const vendorModule = await import('./engine/bootstrap.js').catch(() => null);
      if (vendorModule?.ensureVendor) await vendorModule.ensureVendor(ROOT, { log: options.log || (() => {}) });
      const semantic = await engine.initSemantic({ root: ROOT, settings, log: options.log || (() => {}) });
      setSemanticProvider(() => engine.getSemantic());
      return engine.semanticStats();
    } catch {
      return null;
    }
  },

  /** [extreme] 等后台向量队列清空（回放桥在检索前调用）。 */
  async flushVectors() {
    const engine = await loadExtremeEngine();
    const semantic = engine?.getSemantic?.();
    if (!semantic) return null;
    return semantic.flush();
  },

  vectorStats() {
    return extremeEngine?.semanticStats?.() || null;
  },

  ingest(turn) {
    const at = timeValue(turn?.time);
    const number = turn?.turn;
    if (!Number.isFinite(at) || !Number.isInteger(number) || number <= lastTurn) return { ok: false };
    replay.decayChat('bench', at);
    const event = rememberInbound(replay, 'bench', { ts: turn.time, text: turn.user }, number);
    const reply=turn.assistant && rememberInbound(replay, 'bench', { ts: turn.time, text: turn.assistant, self: true }, number);
    // A history row supplies the two sides of one recorded conversation turn.
    // This is not a delivery receipt. Never infer a parent from adjacency.
    if(reply && event && event.turn===number && reply.turn===number && event.kind!==KIND.SELF){
      reply.replyTo=event.id;
      reply.tags.push('来源:回放');
    }
    const semantic = extremeEngine?.getSemantic?.();
    if (semantic && (event || reply)) {
      // 回放是紧循环：后台队列追不上，直接同步算这一条的向量（回放写入耗时与在线查询分开统计）。
      semantic.embedNow([event,reply].filter(Boolean));
    }
    lastTurn = number;
    return { ok: true, event: Boolean(event) };
  },

  async retrieveReranked(question, now, cutoffTurn, { mode = 'explicit', timeoutMs } = {}) {
    const at = timeValue(now);
    if (!Number.isFinite(at)) return { prompt: '', used_turns: [] };
    const options = { now: at, cutoffTurn, mode, calendarOffset: timestampOffset(now), collectRerank: Boolean(benchReranker) };
    const initial = retrieveMemory(replay, 'bench', question, options);
    const { prompt, used } = benchReranker && initial.candidates
      ? await rerankPrivate(benchReranker, replay, 'bench', question, options, initial, timeoutMs) : initial;
    return { prompt: prompt || '', used_turns: [...new Set(used.map((event) => event.turn))].sort((a, b) => a - b),
      rerank_considered: Boolean(initial.candidates), reranked: prompt !== initial.prompt };
  },

  retrieve(question, now, cutoffTurn, { mode = 'explicit' } = {}) {
    const at = timeValue(now);
    if (!Number.isFinite(at)) return { prompt: '', used_turns: [] };
    const { prompt, used } = retrieveMemory(replay, 'bench', question, { now: at, cutoffTurn, mode, calendarOffset: timestampOffset(now) });
    return { prompt: prompt || '', used_turns: [...new Set(used.map((event) => event.turn))].sort((a, b) => a - b) };
  },

  // [group-bench] 群聊回放：真实 QQ 群是多人交错，需要带 senderId/senderName 写入，
  // 并按发言人身份检索。与私聊 bench 完全隔离（用独立的 groupReplay 实例），不影响生产逻辑。
  ingestGroup(turn) {
    const at = timeValue(turn?.time);
    const number = turn?.turn;
    const senderId = String(turn?.senderId ?? '');
    if (!Number.isFinite(at) || !Number.isInteger(number) || !senderId) return { ok: false };
    groupReplay.decayChat('group:bench', at);
    const groupEvent=rememberInbound(groupReplay, 'group:bench', {
      ...turn, ts: at, text: turn.user, quote:turn.quote, quotedText:turn.quotedText, senderId, senderName: turn.senderName || senderId, self: turn.self === true, atMe: turn.atMe === true,
    }, number);
    const reply=turn.assistant && !turn.self && groupReplay.addSelf('group:bench', { at, text: turn.assistant, turn: number, recipientId: senderId, replyTo: safeTrigger(turn) && groupEvent?.speakerId===senderId ? groupEvent.id : undefined, tags: ['来源:已发送'] });
    if(reply && turn.assistantMessageId!=null)reply.deliveryId=turn.assistantMessageId;
    const local=extremeEngine?.getSemantic?.();
    if (local && ['llama','wasm'].includes(local.backend)) local.embedNow([groupEvent,reply].filter(Boolean));
    lastGroupTurn = number;
    return { ok: true };
  },

  retrieveGroup(question, now, cutoffTurn, askerId, { mode = 'explicit' } = {}) {
    const at = timeValue(now);
    if (!Number.isFinite(at)) return { prompt: '', used_turns: [] };
    const { prompt, used } = retrieveMemory(groupReplay, 'group:bench', question, {
      now: at, cutoffTurn, mode, speakerId: String(askerId || ''),
    });
    return { prompt: prompt || '', used_turns: [...new Set(used.map((event) => event.turn))].sort((a, b) => a - b) };
  },

  // [group-bench] 调试：返回群回放实例的事件摘要（只读，不参与生产）
  debugGroup() {
    const chat = groupReplay.db.chats['group:bench'];
    return (chat?.events || []).map((e) => ({ turn: e.turn, who: e.who, sid: e.speakerId,
      kind: e.kind, factId: e.factId, factValue: e.factValue, archived: e.archived, removed: e.removed, text: e.text.slice(0, 30) }));
  },
  debugRetrieve(question, now, cutoffTurn, askerId, opts = {}) {
    const at = timeValue(now);
    const out = retrieveMemory(groupReplay, 'group:bench', question, { now: at, cutoffTurn, ...opts, speakerId: String(askerId || '') });
    return { prompt: out.prompt, used: out.used?.length ?? 0 };
  },
  mark() {
    const token = ++snapshotId;
    snapshots.set(token, { chat: structuredClone(replay.db.chats.bench), lastTurn,
      groupChat: structuredClone(groupReplay.db.chats['group:bench']), lastGroupTurn });
    return token;
  },

  rewind(token) {
    const snapshot = snapshots.get(token);
    if (!snapshot) return { ok: false };
    if (snapshot.chat) replay.db.chats.bench = structuredClone(snapshot.chat);
    else replay.clearChat('bench');
    lastTurn = snapshot.lastTurn;
    if (snapshot.groupChat) groupReplay.db.chats['group:bench'] = structuredClone(snapshot.groupChat);
    else groupReplay.clearChat('group:bench');
    lastGroupTurn = snapshot.lastGroupTurn ?? -Infinity;
    for (const id of snapshots.keys()) if (id >= token) snapshots.delete(id);
    return { ok: true };
  },
};

