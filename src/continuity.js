import { createHash } from 'node:crypto';
import { inspectWrite } from './guard.js';
import { dateStr } from './date-utils.js';
import { groupSourceId } from './group-memory.js';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const identifier = value => (typeof value==='string' || Number.isSafeInteger(value))
  && /^[\p{L}\p{N}_:./+-]{1,160}$/u.test(String(value)) ? String(value) : '';
const withdrawn = x => x.recalled || x.revoked || x.revokedAt || x.editedAt || x.removed;
const restricted = x => withdrawn(x) || x.noMemory || x.private || x.forwarded || x.isForward ||
  x.anonymous || x.isAnonymous || x.authorConflict || x.replyConflict || x.isQuote;
const silence = /别(?:再)?(?:提|聊|说起|回忆|插话|接话)|不要(?:再)?(?:提|记|回忆|接话)|别打扰|不想聊|别回|想静静|保密|别记/u;

// The host owns scheduling. This filter controls unsolicited memory hints only.
export function conversationAdvice(entry, {now=Date.now(), recentReplies=[], proactive=false}={}) {
  if (!entry || restricted(entry) || !identifier(entry.senderId)) return {allow:false,reason:'identity'};
  if (silence.test(entry.text)) return {allow:false,reason:'quiet'};
  if (entry.atMe===true && !entry.mentionedOther) return {allow:true,reason:'direct'};
  if (entry.mentions?.length || entry.mentionedOther || entry.quote?.fromSelf===false ||
      (proactive && (entry.replyMessageId!=null || entry.quote || entry.fromAgent))) return {allow:false,reason:'other'};
  if (proactive && /急事|难受|难过|救命|心烦|好烦|不舒服|没心情|生气/u.test(entry.text))
    return {allow:false,reason:'distress'};
  if (proactive && recentReplies.some(e=>e.recipientId===String(entry.senderId) &&
      !withdrawn(e) && e.at<=now && now-e.at<60000)) return {allow:false,reason:'recent'};
  return {allow:true,reason:'eligible'};
}

// Only the transport's structured IDs are accepted. Quoted prose has no authority.
export function binding(entry) {
  if (!entry || restricted(entry)) return {};
  const sender=identifier(entry.senderId), mid=identifier(entry.mid ?? entry.id);
  if (!sender) return {};
  const source=mid ? groupSourceId(entry,sender) : undefined;
  const quoted=identifier(entry.replyMessageId ?? entry.quote?.id);
  return {recipientId:sender,triggerSourceId:source,
    ...(quoted ? {quotedMessageId:quoted} : {})};
}
export function agreesWithTarget(entry, audience) {
  if (!audience) return entry.recipientId==null && entry.replyMessageId==null;
  if (entry.recipientId!=null && (!audience.recipientId || String(entry.recipientId)!==audience.recipientId)) return false;
  if (entry.replyMessageId!=null && (!audience.triggerSourceId ||
      audience.triggerSourceId!=='in:'+audience.recipientId+':'+identifier(entry.replyMessageId))) return false;
  return true;
}

export function recordSentMedia(store,key,entry,sourceId,audience,at,state){
  const chat=store.db.chats[key];
  const refs=chat?.sentMedia;
  const old=refs?.find(r=>r.sourceId===sourceId);
  if (old && entry.messageId!=null && old.deliveryId!==String(entry.messageId))return false;
  if(state==='失败'||state==='撤回'){
    if(!old)return false;
    chat.sentMedia=refs.filter(r=>r!==old);
    return true;
  }
  const deliveryId=identifier(entry.messageId);
  if(!deliveryId || !['发送','送达'].includes(state) || !['image','sticker','face','emoji'].includes(entry.type) ||
      old || refs?.some(r=>r.deliveryId===deliveryId) || (key.startsWith('group:') && !audience?.recipientId))return false;
  const rows=store.ensureChat(key,at).sentMedia??=[];
  const {recipientId,triggerSourceId}=audience??{};
  rows.push({at,sourceId,deliveryId,type:entry.type,recipientId,triggerSourceId});
  if(rows.length>512)rows.shift();
  return true;
}

// A bounded media index outside events, facts, semantic embeddings and full-text search.
// No URLs, file paths, base64 data or image descriptions from untrusted senders.
export function mediaRef(key, entry) {
  if(!entry || restricted(entry) || entry.fromAgent || entry.self || !identifier(entry.senderId) ||
      !identifier(entry.mid ?? entry.id) || !Number.isFinite(entry.ts))return;
  const file=entry.attachment ?? (Array.isArray(entry.media)?entry.media[0]:null);
  const kind=file?.kind ?? file?.type ?? entry.type;
  const type=/^(?:image|sticker|emoji|face)$/u.test(kind)?kind:
    /^\[(?:图片|表情\d*)\]$/u.test(entry.text)?(entry.text==='[图片]'?'image':'sticker'):null;
  if(!type)return;
  let sha=file?.sha256 ?? entry.sha256;
  if(file?.bytes instanceof Uint8Array && file.bytes.length && file.bytes.length<=8*1024*1024)sha=digest(file.bytes);
  const hash=typeof sha==='string' && /^[0-9a-f]{64}$/i.test(sha) ? digest(JSON.stringify([key,String(entry.senderId),sha.toLowerCase()])) : null;
  return {sourceId:groupSourceId(entry),speakerId:String(entry.senderId),at:entry.ts,type,...(hash?{hash}:{})};
}
export function updateMedia(store,key,entry) {
  if (!entry || entry.self || !identifier(entry.senderId))return false;
  let chat=store.db.chats[key];
  const source=groupSourceId(entry);
  if(withdrawn(entry) || entry.noMemory) {
    const old=chat?.mediaRefs;
    if(!old?.some(r=>r.sourceId===source))return false;
    chat.mediaRefs=old.filter(r=>r.sourceId!==source);
    return true;
  }
  const ref=mediaRef(key,entry);
  if(!ref)return false;
  chat=store.ensureChat(key,ref.at);
  const refs=chat.mediaRefs??=[];
  if(refs.some(r=>r.sourceId===source))return false;
  refs.push(ref);
  if(refs.length>512)refs.splice(0,refs.length-512);
  return true;
}
export function mediaRecall(chat,key,entry,query,now) {
  if(!/(?:这张|这个|这幅|这图).{0,12}(?:发过|见过|记得|哪天|上次)|(?:上次|以前|之前|记得).{0,12}(?:这张|这个表情|这图)/u.test(query))return null;
  const current=mediaRef(key,entry);
  if(!current?.hash)return null;
  const prior=chat?.mediaRefs?.filter(r=>r.hash===current.hash && r.speakerId===current.speakerId &&
    r.sourceId!==current.sourceId && r.at<current.at && r.at<=now).sort((a,b)=>b.at-a.at)[0];
  return {prompt:prior?'当前发言者在'+dateStr(prior.at)+'发过相同文件。只能确认文件相同，不能推断内容或作者。':null,used:[]};
}

const gestures=[
  ['掖被角',/掖(?:了掖|好|了|的)?(?:你的?)?被角/u],
  ['盖翅膀',/(?:翅膀.{0,4}盖|盖.{0,5}翅膀)/u],
  ['摸头',/摸(?:了摸|摸|过|了)?(?:你的?)?(?:小脑袋|脑袋|头)/u],
  ['拥抱',/抱(?:了抱|住了|过|了|抱|一下)?你|给你.{0,3}抱抱|拥抱你/u],
  ['击掌',/和你击掌|跟你击掌/u]
];
const safe = t => {
  const verdict=inspectWrite(t);
  return verdict.allow && !verdict.untrusted && !silence.test(t) && !/[<>@\n]|密码|秘密|私聊|转述|听说|假如|要是|如果|别人|可能|不确定|并没|没给|没有|不曾|据说|[「“”」]/u.test(t);
};
export function interaction(entry,body) {
  if (!entry.atMe || restricted(entry) || entry.fromAgent || entry.quote || entry.quotedText ||
      entry.mentionedOther || entry.mentions?.length>1 || !identifier(entry.senderId) ||
      !identifier(entry.mid ?? entry.id) || !safe(body) || body.length>44 || !body.includes('你') ||
      !/^(?:我)?(?:刚才|刚刚|那天|昨天|今天|又)?(?:我)?(?:给你|帮你|替你|把翅膀|用翅膀|摸|抱|和你|跟你|拥抱)/u.test(body) ||
      /[?？吗吧]|打算|准备|不|别|想|要|再说|他|她|明天|等会|下次|没/u.test(body))return;
  const hit=gestures.filter(([,re])=>re.test(body));
  if(hit.length===1)return hit[0][0];
}
const empty=()=>({prompt:null,used:[]});
export function interactionRecall(events,request,speaker,now) {
  if (!/谁|哪位|我(?:有没|是不是|给你|上次)/u.test(request) || !safe(request))return null;
  const match=gestures.filter(([,re])=>re.test(request));
  if(match.length!==1)return null;
  const action=match[0][0], own=!/谁|哪位/u.test(request);
  if(/今天|昨天|前天|明天|上周|上个月|\d+月|星期/u.test(request))return null;
  const hits=events.filter(e=>e.botInteraction===action && !withdrawn(e) && e.at<now &&
    !e.tags?.includes('不可信资料') && e.speakerId && (!own || e.speakerId===speaker) &&
    e.sourceId?.startsWith('in:'+e.speakerId+':') && safe(e.groupBody||e.text));
  if(!hits.length)return null;
  const ids=new Set(hits.map(e=>e.speakerId));
  if(ids.size!==1)return empty();
  const last=hits.sort((a,b)=>b.at-a.at)[0];
  const name=last.who;
  if(!own && (!name || name===last.speakerId || !/^[\p{L}\p{N}_·-]{1,24}$/u.test(name) || /^\d+$/u.test(name) || !safe(name) ||
    events.some(e=>!withdrawn(e)&&e.who===name&&e.speakerId!==last.speakerId)))return empty();
  return {prompt:dateStr(last.at)+'，'+(own?'当前发言者':name)+'在群里对你表达了「'+action+'」这个互动。仅指聊天中的互动。',used:[last]};
}

// Only a separate, trusted host callback can attest to performing a task.
export function applyExecution(event,entry,key) {
  const receipt=entry.actionReceipt;
  if(!event || event.removed || !receipt || receipt.verified!==true ||
      !identifier(receipt.actionId) || !identifier(event.deliveryId) ||
      String(receipt.messageId)!==String(event.deliveryId) || receipt.chatKey!==key ||
      !['completed','failed','cancelled'].includes(receipt.status) ||
      (key.startsWith('group:') && (!event.recipientId || String(receipt.recipientId)!==event.recipientId)) ||
      !Number.isSafeInteger(receipt.at) || receipt.at<event.at || receipt.at>Date.now() ||
      (event.execution && (receipt.at<=event.execution.at || event.execution.actionId!==String(receipt.actionId))))return false;
  event.execution={actionId:String(receipt.actionId),status:receipt.status,at:receipt.at};
  return true;
}

// Delivery of text is evidence of a promise, never proof that the promised task ran.
export function promiseRecall(events,request,member,now) {
  if(!/^(?:还记得|记得)?你(?:上次|之前|刚才|最后一次)?(?:答应|承诺)(?:过)?(?:我)?(?:的)?(?:那件事|那事|的事|事)?(?:是什么|什么|啥|做完|兑现|完成|办到|做了|发了)(?:了|没有|没|吗|来着|呢|呀|啊|[?？。！!])*$/u.test(request) || !safe(request))return null;
  const rows=events.filter(e=>e.kind==='self' && !withdrawn(e) && e.at<=now && e.deliveryId!=null &&
    (!member || e.recipientId===member) && e.tags?.includes('来源:已发送') &&
    e.verified==='sha256:'+digest(e.text) && e.text.length<120 && safe(e.text) &&
    !/[?？]|账号|手机号|电话|地址|隐私|身份证|token|https?:|[0-9]{5}/iu.test(e.text) &&
    /^(?:好[的呀啊]?[,，。 ]*)?我(?:答应你|保证|会|明天|待会儿?|稍后|下次|今晚|一会儿?).{0,12}(?:帮你|给你|发你|提醒你|陪你)/u.test(e.text))
    .sort((a,b)=>b.at-a.at);
  if(!rows.length)return null;
  const row=rows[0];
  const status=row.execution?.at<=now && ({completed:'已完成',failed:'执行失败',cancelled:'已取消'})[row.execution.status];
  return {prompt:dateStr(row.at)+' 你当时说过「'+row.text+'」。'+
    (status?'宿主已核验这项任务的执行回执，状态为'+status+'。':'此记录只能证明承诺过，履行情况需另查执行结果。'),used:[row]};
}
