// Read-only authorization and snapshot proof for ordinary flat-host turns.
// No independent storage or sending. Never use assistant prose as evidence.
import {createHash} from 'node:crypto'
import {blockedOrigin, suppressed, recallControl} from '../boundaries.js'
import {groupSourceId, groupText} from '../group-memory.js'
import {authored} from '../trial-evidence.js'
import {good, publicWords, work, same, historyRows, indexFor, checkPair} from './continuity.mjs'
import {canUse, command, policy} from './preferences.mjs'
import {agrees, sourceMid, plainMember} from './evidence.mjs'
import {groupAudience, groupReplyPlan, turnStamp, evidenceType} from './turn.mjs'
import {avoidCallback} from './daily.mjs'
import {roomCall} from './address.mjs'
import {currentTextOnly} from './utterance.mjs'
import {localConstraint,transitionCue} from './transitions.mjs'
import {compactResult,statedHistory} from './expectation.mjs'
import {allowBackdrop,recognizeScene} from './backdrop.mjs'
import {updateShape,backgroundRow,ellipticRow,ellipticResult} from './anticipation.mjs'
import {neutralTurn, safeStatement} from './progress-safety.mjs'
import {priorStatement,reportStatement,suggestion,tangent,contextFragment,sceneAside} from './aside.mjs'

const hour = 3600000
const routeOK = route => ['open', 'name', 'direct'].includes(route)
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const id = r => String(r?.mid ?? r?.messageId ?? '')
const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const validId = x => Number.isSafeInteger(x) || typeof x === 'string' && !!x.trim() && x.length <= 160
const allowed = (s, gap = false) => typeof s === 'string' && !!s.trim() && s.length <= 140 &&
  publicWords(s) && !work(s) && !avoidCallback(s) && (!evidenceType(s) || gap && evidenceType(s) === '即兴感叹' || gap === 2 && tangent(s)) && !command(s) && !recallControl(s)

const bodyOf = (r, group) => group ? groupText(r) : authored(r)
const channel = (key, by) => key.startsWith('group:') && key.length > 6 ? 'group' :
  key === 'private:' + by && /^[\p{L}\p{N}_-]{1,96}$/u.test(by) &&
  !/^web_\d+_bot_/u.test(by) ? 'private' : ''
function inbound(r, key, by, group, gap = false) {
  if (!r || r.chatKey !== key || !same(r.senderId, by) || !validId(r.mid) ||
      !Number.isSafeInteger(r.ts) || r.ts <= 0 || r.self || !good(r) || blockedOrigin(r) ||
      !plainMember(r) || !canUse(r) || r.threadId != null || r.memoryOwner != null ||
      r.manualTest || r.displayOnly || r.forwardResId || r.archived || r.metadata ||
      r.muted || r.silent || r.noReply || r.dialogueExcluded || r.layerWithdrawn || r.layerUncertain ||
      r.reply || r.replyLocal != null || r.replyMessageId != null || r.replyTargetId != null ||
      r.quoteBy != null || r.quoteId != null || r.quotedMessageId != null ||
      r.media?.length || r.images?.length || r.imageCount || r.imageUnavailable ||
      r.attachments?.length || r.attachment || r.workImage || r.referencedImage ||
      r.mentions?.length || r.atQqs?.length || r.mentionedOther ||
      r.hasExplicitMentions && r.atMe !== true) return false
  if (!group && (r.atNames?.length || r.hasExplicitMentions || r.addressedElsewhere)) return false
  return typeof r.text === 'string' && r.text.trim() === authored(r) && allowed(bodyOf(r, group), gap)
}

// Only strip an explicit mention after the host identified its single target.
// A plain assistant name is address syntax, never an author identifier.
function words(r, ctx, group) {
  const s = bodyOf(r, group).replace(/^[,，:：\s]+/u, '')
  if (r.atNames?.length) {
    const name = r.atNames[0]
    if (r.atMe !== true || r.atNames.length !== 1 || typeof name !== 'string' ||
        !name.startsWith('@') || !r.text.trim().startsWith(name) ||
        !/^[,，:：\s]/u.test(r.text.trim().slice(name.length))) return ''
  }
  return (roomCall(ctx, s)?.body ?? s).trim()
}

function usable(store, key, scope, idx, e, by, count, group, gap = false) {
  const mid = sourceMid(e)
  if (!mid || !e?.id || e.kind === 'self' || e.speakerId !== by ||
      e.episodeSource !== true || !good(e) || blockedOrigin(e) || e.archived ||
      e.dialogueExcluded || e.layerWithdrawn || e.layerUncertain || e.memberBoundary ||
      e.threadId != null || e.memoryOwner != null || e.replyTo != null || e.quotedMessageId != null ||
      !gap && (e.repeatCount > 1 || e.repeatSpeakers?.length) || e.responseGapAt ||
      e.tags?.some(t => String(t).startsWith('仅当轮:') && !(gap && t === '仅当轮:moment')) ||
      !Number.isSafeInteger(e.at) || e.at <= scope.view.floor ||
      count.get(e.sourceId) !== 1 || idx.ids.get(e.id) !== e ||
      store.eventBySource(key, e.sourceId) !== e || suppressed(store, key, e.sourceId) ||
      !scope.visible(e) || scope.view.limits.blocks(e.groupBody ?? e.text)) return
  const matches = idx.live.get(mid)
  if (matches?.length !== 1) return
  const r = matches[0]
  if (!inbound(r, key, by, group, gap) || !agrees(e, r) || r.ts !== e.at ||
      groupSourceId(r) !== e.sourceId || (group ? e.groupBody ?? e.text : e.text) !== bodyOf(r, group) ||
      !group && e.groupBody != null || group && e.sourceOrder != null && !same(e.sourceOrder, r.id)) return
  return r
}

function audience(ctx, actor, rows) {
  const local = {...ctx, triggerEntries:[actor], store:{recent:key => key === ctx.chatKey ? rows : []}}
  const value = groupAudience(local, rows)
  if (value === 'name' && !groupReplyPlan(local).protectName) return 'unknown'
  return value
}

// Foreign authors can veto an echo or a competing exchange, never add weight.
function competition(rows, key, by, at, text) {
  const foreign = rows.filter(r => !r.self && !same(r.senderId, by) && r.chatKey === key &&
    Number.isSafeInteger(r.ts) && r.ts <= at && typeof r.text === 'string' &&
    !blockedOrigin(r) && good(r) && plainMember(r))
  const normalized = foreign.map(r => ({at:r.ts, text:norm(groupText(r))}))
  const duplicate = (word, time) => {
    const key = norm(word)
    return normalized.some(r => Math.abs(time - r.at) <= 180000 && r.text === key)
  }
  // If someone else has just asked about the same object, a short
  // update may be an answer to them. Such a question can veto a weak
  // association; neither its content nor its sender enters the ranker.
  const body=norm(text)
  const sameObject = r => {
    if(!r || at-r.ts>90000 || !/[?？]|吗|呢|谁的|咋样|怎么|有没有|好没|弄好了没|搞定了没|(?:行|开|好|动|到|上|下|得|去|来|完|懂|清|顺|成|起来|出来|得了|得动|得开|得住|得下)(?:不|没|吗|么)[！!。~～]*$/u.test(r.text))return false
    const other=norm(groupText(r))
    if(other.length<3||body.length<4)return false
    for(let n=0;n<body.length-2;n++){
      const word=body.slice(n,n+3)
      if(other.includes(word)&&!/[这那我你他她了有也吗能没是就还的挺不在个样前后过要说都一什怎时]/u.test(word))return true
    }
    return false
  }
  const competing = foreign.some(r => at - r.ts <= 90000 && (sameObject(r)||same(r.replyTargetId, by) ||
    /你.{0,18}(?:出来|完了|结束|到你|轮到|结果|通知|好了|了没|回来|找到|拿到|到哪|搞定|干嘛|了[吗嘛])/u.test(r.text)))
  return {echo:duplicate(text, at), duplicate, competing}
}

// A verified answer may make a short update intelligible, but even a
// signed receipt can't turn a suggestion into a fact about the speaker.
function priorSuggestion(store,key,idx,event,r,by,scope,at) {
  const related=idx.events.filter(e=>e.kind==='self'&&e.replyTo===event.id)
  if(related.length!==1)return
  const e=related[0]
  if(checkPair(store,key,idx,e,by,scope,at)!==event || e.at>=at || e.at<=scope.view.floor ||
    e.archived || blockedOrigin(e) || !allowed(e.text) || !suggestion(e.text) ||
    e.threadId!=null || e.memoryOwner!=null || e.layerWithdrawn || e.layerUncertain ||
    e.manualTest || e.dialogueExcluded || e.memberBoundary || e.responseGapAt ||
    e.tags?.some(t=>String(t).startsWith('仅当轮:')) || e.media?.length ||
    e.photos?.length || e.photoLink || e.images?.length || scope.view.limits.blocks(e.text) ||
    store.eventBySource(key,e.sourceId)!==e) return
  const matches=idx.live.get(String(e.deliveryId))
  if(matches?.length!==1)return
  const a=matches[0]
  if(a?.chatKey!==key || !a.self || !agrees(e,a,event) || a.ts!==e.at ||
    a.threadId!=null || a.memoryOwner!=null || a.metadata || a.referencedImage || a.reply ||
    a.layerWithdrawn || a.layerUncertain || a.noReply || a.muted || a.silent ||
    a.recalled || a.archived || a.manualTest || a.displayOnly || a.dialogueExcluded ||
    a.media?.length || a.images?.length || a.mentions?.length || a.attachments?.length ||
    a.replyLocal==null&&!a.replyMessageId ||
    a.replyLocal!=null&&!same(a.replyLocal,r.id) ||
    a.replyMessageId!=null&&!same(a.replyMessageId,r.mid) ||
    a.replyTargetId!=null&&!same(a.replyTargetId,by))return
  return {e,a}
}

// An intervening question is allowed to veto an ambiguous continuation.
// Neither its wording nor its author can increase the ranking of a turn.
// Only a narrow follow-up to the original object avoids this veto.
function switchesSubject(row,source){
 const s=typeof row.text==='string'?row.text.trim():''
 if(!s||!/[?？]|(?<!好|头|前|后|少|这|那|最初|刚才|一连|没)几[个封份条件张场次只本段辆]|多少|怎么样|怎么了|哪[种个位]|(?:好吗|吗|没|了么|不)[!！。~～]*$/u.test(s))return false
 if(/(?:换|说到|另外|别的|那边|那里|另一|还想问|谁|别人|[他她]|不是|无关)/u.test(s))return true
 const previous=statedHistory(source),tag=previous?.evidence.find(x=>x.role==='counted')
 if(tag){
   const item=source.slice(tag.start,tag.end)
   return item.length<2||!s.includes(item)||!/(?:几|多少|还有|收到|有了|等到|来)/u.test(s)
 }
 return true
}
function prepare(store, key, actor, query, scope, ctx, flags, route, contextOnly = false) {
  const backdrop=contextOnly==='context'
  if(backdrop&&flags?.preferences!==true)return
  const waiting=backdrop||contextOnly==='waiting'
  if (!actor || !validId(actor.senderId) || !validId(key)) return
  const by = String(actor.senderId), at = actor.ts, mode = channel(key, by)
  const group = mode === 'group'
  const trigger = ctx.triggerEntries?.[0]
  if (!mode || flags?.daily !== true || flags.course !== true || ctx.chatKey !== key ||
      ctx.triggerEntries?.length !== 1 || !validId(ctx.sessionId) || ctx.orchestrator != null ||
      ctx.cfg?.memory?.globalEnabled === false || ctx.cfg?.memory?.recall3Enabled === false ||
      ctx.windowMemory38 || ctx.threadId != null || typeof ctx.readSubjectScope === 'function' ||
      ctx.memoryOwner != null || ctx.session?.memoryOwner != null || ctx.session?.chatKey != null ||
      ctx.session?.id != null && !same(ctx.session.id, ctx.sessionId) || ctx.proactive || ctx.reminder ||
      (group ? !routeOK(route) : route !== 'private' || ctx.userId != null && !same(ctx.userId, by)) ||
      !scope?.view || scope.view.muted || scope.view.disabled || !scope.stamp ||
      scope.view.limits.all || scope.view.limits.topics.length || scope.view.limits.blocks(query) ||
      !allowed(query) || currentTextOnly(actor, query) || at > Date.now() || Date.now() - at > 300000 ||
      !inbound(actor, key, by, group) || !inbound(trigger, key, by, group) ||
      turnStamp(actor) !== turnStamp(trigger) || !sameIdIfGiven(actor, trigger)) return
  const text = words(actor, ctx, group)
  const waitingRow=waiting&&ellipticResult(text)?ellipticRow:backgroundRow
  const permitted = backdrop?allowBackdrop:waiting?waitingRow:contextOnly ? value=>priorStatement(value)||!!statedHistory(value)||!!localConstraint(value) : safeStatement
  if (!text || text !== (roomCall(ctx, query)?.body ?? query).trim() ||
      (!waiting&&neutralTurn(text)) || !(backdrop?recognizeScene(text):waiting ? updateShape(text) : contextOnly ? reportStatement(text)||compactResult(text)||transitionCue(text) : permitted(text))) return

  const rows = historyRows(ctx, key)
  if (!rows?.length || rows.length > 512 || group && audience(ctx, actor, rows) !== route) return
  const veto = group && competition(rows, key, by, at, text)
  if (veto?.echo) return
  const idx = indexFor(store, key, rows)
  const current = store.eventBySource(key, groupSourceId(actor))
  const horizon = (backdrop ? 7 * 24 : 72) * hour
  const counts = new Map(), own = [], prefix = 'in:' + by + ':'
  for (const e of idx.events) {
    if (e.sourceId?.startsWith(prefix)) counts.set(e.sourceId, (counts.get(e.sourceId) || 0) + 1)
    if (e === current || e.kind === 'self' || !same(e.speakerId, by)) continue
    if (!Number.isSafeInteger(e.at) || e.at >= at) return
    if (at - e.at <= horizon) own.push({at:e.at, e})
  }
  const live = usable(store, key, scope, idx, current, by, counts, group)
  if (!live || turnStamp(live) !== turnStamp(actor) || current.at !== at ||
      !sameIdIfGiven(live, actor) || current.text !== authored(actor)) return
  for (const r of rows) {
    if (r.self || !same(r.senderId, by) || id(r) === id(actor)) continue
    if (!Number.isSafeInteger(r.ts) || r.ts >= at) return
    if (at - r.ts > horizon) continue
    const e = store.eventBySource(key, groupSourceId(r))
    if (!e || e.at !== r.ts || !same(e.speakerId, by)) own.push({at:r.ts, raw:r})
  }
  const offset = group ? null : store.privateOffset?.(key, at) ?? null
  if (offset != null && (!Number.isInteger(offset) || Math.abs(offset) > 840)) return
  own.sort((a,b) => b.at - a.at)
  const prior = [], proof = [], stored = new Map(), paired = new Map()
  let gaps = 0, digression = false
  for (let i = 0; i < Math.min(own.length, 32) && prior.length < 16; i++) {
    const {at:when, e, raw} = own[i]
    if (own[i+1]?.at === when || when <= scope.view.floor) break
    const priorText = e ? (e.groupBody ?? e.text) : raw?.text
    const gap = neutralTurn(priorText) ? 1 : contextOnly && e && tangent(priorText) ? 2 :
      contextOnly && e && sceneAside(priorText) && !permitted(priorText) ? 3 : 0
    const r = e ? usable(store, key, scope, idx, e, by, counts, group, gap) : raw
    if (!r || group && !routeOK(audience(ctx, r, rows))) break
    // A host-only acknowledgment may be passed over but cannot become a source.
    // Its exact live row is bound to this proof just like a stored filler.
    if (!e && (!gap || !inbound(r, key, by, group, true) || idx.live.get(id(r))?.length !== 1 ||
        counts.has(groupSourceId(r)) || suppressed(store, key, groupSourceId(r)) ||
        scope.view.limits.blocks(bodyOf(r, group)))) break
    const body = words(r, ctx, group)
    if (!body || !allowed(body, gap) || currentTextOnly(r, body)) break
    if (gap === 1 && neutralTurn(body) || gap === 2 && tangent(body) || gap === 3 && sceneAside(body)) {
      if (++gaps > 8) break
      if (gap >= 2) digression = true
      proof.push(['gap', gap, e?.id, r.id, turnStamp(r)])
      continue
    }
    const fragment=contextOnly&&!waiting&&!permitted(body)?contextFragment(body):null
    if (!e || !fragment&&!permitted(body) || veto && veto.duplicate(e.groupBody ?? e.text, when) ||
        e.momentShownAt != null && (e.momentShownAt > at || at - e.momentShownAt < 7 * 24 * hour)) break
    const slot = prior.length
    stored.set(slot, e)
    proof.push([slot, e.id, e.sourceId, e.version, r.id, turnStamp(r)])
    const extra=contextOnly&&!waiting&&!fragment&&priorSuggestion(store,key,idx,e,r,by,scope,at)
    if(extra){
      const {e:response,a}=extra
      paired.set(slot,response)
      proof.push(['pair',slot,response.id,response.sourceId,response.version,response.at,response.replyTo,
        response.deliveryId,response.verified,a.id,a.replyLocal,a.recipientId,turnStamp(a)])
    }
    const interrupted=contextOnly&&group&&rows.some(x=>!x.self&&!same(x.senderId,by)&&x.chatKey===key&&
      Number.isSafeInteger(x.ts)&&x.ts>=when&&x.ts<=at)
    if(interrupted)proof.push(['speaker-changed',slot])
    // The latest speaker may be replying to the assistant. An older,
    // independent source cannot disambiguate that conversation for us.
    if(contextOnly&&rows.some(x=>x.self&&x.chatKey===key&&Number.isSafeInteger(x.ts)&&
      x.ts>when&&x.ts<at&&at-x.ts<=30*60000&&switchesSubject(x,body)))break
    prior.push(Object.freeze({slot, text:fragment||body, at:when, gaps,...(digression?{digression:true}:{}),...(interrupted?{interrupted:true}:{}),...(fragment?{segment:true}:{}),...(extra?{answer:extra.e.text}:{})}))
    gaps = 0
  }
  if (!prior.length) return
  const competing = !!veto?.competing
  const token = hash([contextOnly, key, by, ctx.sessionId, ctx.selfId, ctx.companionId, route, offset,
    scope.stamp, turnStamp(live), live.id, current.id, text, competing, proof])
  const view = Object.freeze({token, mode, at, offset, text, competing, rows:Object.freeze(prior)})
  // The worker receives only view. References are resolved locally from this
  // invocation's own map. Always rebuild inside resolve() on draft review.
  function bind(ticket, slots, weak = true, include = false) {
    if (ticket !== token || weak && competing || !Array.isArray(slots) ||
        slots.length < 1 || slots.length > 2 || slots.some(x => !stored.has(x)) ||
        new Set(slots).size !== slots.length) return
    const used = slots.map(slot => stored.get(slot)).sort((a,b) => a.at - b.at)
    if(include){
      if(!contextOnly||slots.length!==1||!paired.has(slots[0]))return
      used.push(paired.get(slots[0]))
    }
    return {used, proof:hash([token, slots, weak, include])}
  }
  return Object.freeze({view, bind})
}

function sameIdIfGiven(a,b) {
  return a.id == null && b.id == null || same(a.id,b.id)
}

// No language recognizer or semantic score is required to construct the pool.
export function progressPool(store, key, actor, query, scope, ctx, flags, route, contextOnly = false) {
  try { return prepare(store, key, actor, query, scope, ctx, flags, route, contextOnly) }
  catch { return undefined }
}

// A local semantic worker can return an in-turn slot, never an event. This
// re-reads live rows after scoring. It proves membership, not semantic relevance.
// It is still necessary to run the host's normal pinContext and draft checks.
export function recheckProgressChoice(store, key, actor, query, scope, ctx, flags, route, choice, contextOnly = false) {
  try {
    if (!choice || typeof choice.token !== 'string' || !Number.isSafeInteger(choice.slot) ||
        choice.slot < 0 || choice.slot >= 16 || !actor?.senderId || !scope?.stamp ||
        !validId(key) || ctx?.chatKey !== key || actor.chatKey !== key ||
        !channel(key, String(actor.senderId)) || flags?.daily !== true || flags?.course !== true ||
        ctx.orchestrator != null || ctx.windowMemory38 || ctx.threadId != null ||
        typeof ctx.readSubjectScope === 'function' || actor.memoryOwner != null || actor.threadId != null) return
    const fresh = policy(store, key, actor.senderId)
    if (fresh.stamp !== scope.stamp || fresh.view?.disabled || fresh.view?.muted ||
        fresh.view?.limits?.all || fresh.view?.limits?.topics?.length) return
    // Preserve stricter caller restrictions. Never replace them with a broader view.
    const current = {...scope, visible:e => scope.visible(e) && fresh.visible(e)}
    const pool = progressPool(store, key, actor, query, current, ctx, flags, route, contextOnly)
    return pool?.bind(choice.token, [choice.slot], true, contextOnly && choice.include === true)
  } catch { return undefined }
}
