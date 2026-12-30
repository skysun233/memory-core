import { legacyIdentity } from './legacy-identity.js';
import { calendarOffset, civilDate } from './civil-time.js';

import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { tokenize, bm25, expandTokens, sentenceTokens } from './tokenizer.js';
import { rankPassages } from './search.js';
import { durableGroupSlot, groupPersonalFact } from './group-memory.js';
import { eventSchedules, extractSchedules } from './schedule.js';
import { infoDensityOf } from './info-density.js';
import { extractLedger, forgetLedger, mergeLedger, visibleLedger } from './ledger.js';
import { extractSocial, learnParties, mergeSocial } from './social.js';
import { ensureDict } from './tokenizer.js';

const transientTags=tags=>Array.isArray(tags) && tags.some(t=>typeof t==='string' && t.startsWith('仅当轮:'));

export function normalizeKey(chatKey) {
  const s = String(chatKey || '');
  if (Object.hasOwn(Object.prototype, s)) return '';
  const m = s.match(/^private:web_(\d{5,15})_bot_/);
  return m ? `private:${m[1]}` : s;
}

export function aliasKeys(chatKey, allKeys = []) {
  const norm = normalizeKey(chatKey);
  const set = new Set([norm]);

  if (/^private:\d{5,15}$/.test(norm)) {
    const qq = norm.slice(8);
    for (const k of allKeys) {
      if (k.startsWith(`private:web_${qq}_bot_`)) set.add(k);
    }
  }
  return set;
}

export const KIND = {
  STATEMENT: 'statement',
  QUESTION: 'question',
  AGREEMENT: 'agreement',
  PREFERENCE: 'preference',
  FACT: 'fact',
  EMOTION: 'emotion',
  CORRECTION: 'correction',
  INSIGHT: 'insight',
  SELF: 'self',
};

export const WEIGHT = {
  SCAR: 3,
  IMPORTANT: 2,
  NORMAL: 1,
  TRIVIAL: 0,
};

const DECAY = {
  halfLifeDays: 30,
  minFreshness: 0.05,
  scarBoost: 0.5,
  hitBoost: 0.15,
  maxHitBoost: 0.6,
};

const BUDGET = {
  maxPerChat: 500,
  maxArchivedPerChat: 3000,
  dailyQuota: 50,
  groupMemoriesPerMember: 12,
  groupDurableLimit: 6000,
};

function newestGroupEvent(a, b) {
  return b.at - a.at || (b.sourceOrder ?? b.turn ?? 0) - (a.sourceOrder ?? a.turn ?? 0);
}

const ECHO_WINDOW_MS = 10 * 60 * 1000;

function findEchoTarget(events, { body, at }) {
  const scan = Math.min(events.length, 240);
  for (let i = events.length - 1, seen = 0; i >= 0 && seen < scan; i--, seen++) {
    const event = events[i];
    if (!event || event.archived || event.removed) continue;
    if (event.text !== body || event.factId || event.groupLesson || event.sharedMoment || event.memberStory || event.directedTopic) continue;
    if (event.weight > WEIGHT.NORMAL) continue;
    if (event.kind !== KIND.STATEMENT && event.kind !== KIND.EMOTION) continue;
    const last = event.lastRepeatAt ?? event.at;
    if (at < last || at - last > ECHO_WINDOW_MS) continue;
    return event;
  }
  return null;
}

// Intentions can become true again. A later, separately identified
// statement by its author after an explicit change is a new source,
// even when its words match a recent group echo. No inferred state is
// persisted and a different speaker's repetition is still an echo.
function restatedAfterChange(events, earlier, speakerId, sourceId, at, body) {
  if (!speakerId || !sourceId || !earlier.sourceId || earlier.speakerId !== speakerId ||
      earlier.sourceId === sourceId || !Number.isSafeInteger(at) || earlier.at >= at ||
      !/(?:我|本人|自己).{0,10}(?:想|要|希望|等|准备|决定|计划|打算|盼|期待|安排|负责|会去|会来|来做|得去|愿意)/u.test(body)) return false;
  const since = Math.max(earlier.at, earlier.lastRepeatAt ?? earlier.at);
  return events.slice(-240).some((e) => e && e.sourceId && e.speakerId === speakerId &&
    e.at > since && e.at < at && !e.archived && !e.removed &&
    /(?:不再|不要|不想|不希望|不准备|不打算|不期待|不等|不盼|取消|算了|暂停|暂缓|先停|放弃|作废|改成|改用|换成|换了|改主意|还是别|撤销|交给|转交|改由|推迟|延期)/u.test(e.groupBody ?? e.text));
}

function groupRetention(events, perMember, limit) {
  if (perMember < 1 || limit < 1) return new Set();
  const members = new Map();
  for (const event of events) {
    const slot = durableGroupSlot(event);
    if (!slot) continue;
    if (!members.has(event.speakerId)) members.set(event.speakerId, new Map());
    const timeline = members.get(event.speakerId);
    const older = timeline.get(slot);
    if (!older || newestGroupEvent(event, older) <= 0) timeline.set(slot, event);
  }
  const slots = [...members.values()].map((records) => [...records.values()].sort(newestGroupEvent).slice(0, perMember));
  const selected = new Set();
  for (let round = 0; round < perMember && selected.size < limit; round++) {
    const layer = slots.map((records) => records[round]).filter(Boolean);
    if (!layer.length) break;
    for (const event of layer.sort(newestGroupEvent).slice(0, limit - selected.size)) selected.add(event);
  }

  const sessions = new Map();
  const counts = new Map();
  for (const event of selected) {
    counts.set(event.speakerId, (counts.get(event.speakerId) ?? 0) + 1);
    if (event.groupLesson?.session) {
      if (!sessions.has(event.speakerId)) sessions.set(event.speakerId, new Set());
      sessions.get(event.speakerId).add(event.groupLesson.session);
    }
  }
  if (sessions.size && selected.size < limit) {
    const steps = events.filter((event) => !selected.has(event) && sessions.get(event.speakerId)?.has(event.groupLesson?.session));
    for (const event of steps.sort(newestGroupEvent)) {
      if (selected.size >= limit) break;
      if (counts.get(event.speakerId) >= perMember) continue;
      selected.add(event);
      counts.set(event.speakerId, counts.get(event.speakerId) + 1);
    }
  }

  if (selected.size < limit) {
    const moments = new Map();
    for (const e of events) {
      if ((!e.sharedMoment && !e.memberStory) || !e.speakerId || e.removed || selected.has(e)) continue;
      if (!moments.has(e.speakerId)) moments.set(e.speakerId, []);
      moments.get(e.speakerId).push(e);
    }
    const layers = [...moments].map(([id, list]) =>
      list.sort((a,b)=>Number(!!b.sharedMoment)-Number(!!a.sharedMoment)||newestGroupEvent(a,b)).slice(0, Math.max(0, Math.min(6, perMember - (counts.get(id) || 0)))));
    for (let i = 0; i < 6 && selected.size < limit; i++) {
      const layer = layers.map(items => items[i]).filter(Boolean).sort(newestGroupEvent);
      if (!layer.length) break;
      for (const e of layer.slice(0, limit - selected.size)) selected.add(e);
    }
  }
  return selected;
}

function factVersion(event) {
  return { text: event.text, kinds: [], score: event.weight, tokens: event.tokens, at: event.at,
    recordedAt: event.recordedAt ?? null,
    validFrom: event.at,
    validTo: null,
    version: event.version, eventId: event.id, ...(event.factValue ? { factValue: event.factValue } : {}) };
}

function countTerms(index, event) {
  for (const term of event.tokens ?? []) {
    if (!Object.hasOwn(index, term)) Object.defineProperty(index, term, {
      value: { count: 0, maxWeight: 0, lastAt: 0 }, enumerable: true, writable: true, configurable: true,
    });
    index[term].count++;
    index[term].maxWeight = Math.max(index[term].maxWeight, event.weight);
    index[term].lastAt = event.at;
  }
}

const BM25_OPTIONS = {
  k1: Number.isFinite(Number(process.env.MC_BM25_K1)) ? Number(process.env.MC_BM25_K1) : 1.5,
  b: Number.isFinite(Number(process.env.MC_BM25_B)) ? Number(process.env.MC_BM25_B) : 0.75,
};

function freshnessAt(event, now, halfLifeDays) {
  const ageDays = Math.max(0, now - event.at) / 86400000;
  const boost = 1 + Math.min(DECAY.maxHitBoost, (event.hits || 0) * DECAY.hitBoost);
  const rate = Math.LN2 / halfLifeDays * (event.weight >= WEIGHT.SCAR ? DECAY.scarBoost : 1);
  return Math.min(1, Math.max(DECAY.minFreshness, Math.exp(-ageDays * rate) * boost));
}

function selfHash(text) {
  return 'sha256:' + createHash('sha256').update(text).digest('hex');
}

const INDEX = Symbol('memory-core-index');

function bucketKey(kind, factId, text) {
  return `${kind}\u0000${factId || ''}\u0000${text}`;
}

function trimMargin(limit) {
  const size = Number(limit);
  return Number.isFinite(size) && size >= 200 ? Math.max(16, Math.ceil(size * 0.02)) : 0;
}

function chatIndex(chat) {
  if (chat[INDEX]) return chat[INDEX];
  const index = {
    bySource: new Map(), byText: new Map(), daily: new Map(),
    activeCount: 0, archivedCount: 0, activeSoft: 0, archivedSoft: 0,
  };
  Object.defineProperty(chat, INDEX, { value: index, enumerable: false, writable: true, configurable: true });
  for (const event of chat.events || []) {
    if (event.sourceId) index.bySource.set(event.sourceId, event);
    if (event.turn == null) {
      const key = bucketKey(event.kind, event.factId, event.text);
      let list = index.byText.get(key);
      if (!list) index.byText.set(key, list = []);
      list.push(event);
    }
    const soft = event.weight < WEIGHT.SCAR;
    if (event.archived) {
      index.archivedCount += 1;
      if (soft) index.archivedSoft += 1;
    } else {
      index.activeCount += 1;
      if (soft) index.activeSoft += 1;
    }
  }

  for (const event of chat.events || []) {
    if (event.weight > WEIGHT.NORMAL) continue;
    const day = civilDate(event.at);
    const dayStart = day.setHours(0, 0, 0, 0);
    index.daily.set(dayStart, (index.daily.get(dayStart) || 0) + 1);
  }
  return index;
}

function reindexChat(chat) {
  delete chat[INDEX];
  return chatIndex(chat);
}

function indexEvent(chat, event) {
  const index = chatIndex(chat);
  if (event.sourceId) index.bySource.set(event.sourceId, event);
  if (event.turn == null) {
    const key = bucketKey(event.kind, event.factId, event.text);
    let list = index.byText.get(key);
    if (!list) index.byText.set(key, list = []);
    list.push(event);
  }
  const soft = event.weight < WEIGHT.SCAR;
  if (event.archived) {
    index.archivedCount += 1;
    if (soft) index.archivedSoft += 1;
  } else {
    index.activeCount += 1;
    if (soft) index.activeSoft += 1;
  }
}

export class MemoryStore {
  constructor({
    file, maxPerChat = BUDGET.maxPerChat, maxArchivedPerChat = BUDGET.maxArchivedPerChat,
    dailyQuota = BUDGET.dailyQuota, halfLifeDays = DECAY.halfLifeDays, maxTextLength = 500, log = () => {},
    groupMemoriesPerMember = BUDGET.groupMemoriesPerMember, groupDurableLimit = BUDGET.groupDurableLimit,
    defaultCalendarOffset = null,
  } = {}) {
    this.file = file;
    this.maxPerChat = maxPerChat;
    this.maxArchivedPerChat = maxArchivedPerChat;
    this.dailyQuota = dailyQuota;
    this.halfLifeDays = halfLifeDays;
    this.maxTextLength = maxTextLength;
    this.log = log;
    this.groupMemoriesPerMember = groupMemoriesPerMember;
    this.groupDurableLimit = groupDurableLimit;
    this.defaultCalendarOffset = defaultCalendarOffset;
    this.db = this.#load();
  }

  #load() {
    try {
      if (!this.file) return { version: 2, chats: {}, meta: { version: 2 } };
      const raw = fs.readFileSync(this.file, 'utf8').replace(/^﻿/, '');
      const db = JSON.parse(raw);
      if (!db?.chats || typeof db.chats !== 'object' || Array.isArray(db.chats)) throw new Error('存储缺少有效的 chats');
      if (db.version === 2) return db;
      if (db.version > 2) throw new Error(`不支持的存储版本 ${db.version}`);

      return this.#migrateV1(db);
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 2, chats: {}, meta: { version: 2 } };
      throw error;
    }
  }

  #migrateV1(oldDb) {
    const db = { version: 2, chats: {}, meta: { version: 2, migratedFrom: 1 } };
    for (const [oldKey, chat] of Object.entries(oldDb.chats || {})) {
      const newKey = normalizeKey(oldKey);
      if (!newKey) continue;
      if (!db.chats[newKey]) {
        db.chats[newKey] = { events: [], facts: {}, terms: {}, meta: { createdAt: Date.now(), updatedAt: Date.now(), eventCount: 0 } };
      }
      const target = db.chats[newKey];
      for (const item of (chat.items || [])) {
        const event = {
          id: item.id || `e${item.ts?.toString(36) || '0'}${Math.random().toString(36).slice(2, 6)}`,
          at: Number(item.ts) || Date.now(),
          kind: item.kind === 'agreement' ? KIND.AGREEMENT : (item.who === 'self' ? KIND.SELF : KIND.STATEMENT),
          ...legacyIdentity(newKey,item),
          who: String(item.who || ''),
          text: String(item.text || '').slice(0, 500),
          tokens: tokenize(item.text || '', 60),
          weight: item.weight >= 0.8 ? WEIGHT.SCAR : item.weight >= 0.45 ? WEIGHT.IMPORTANT : WEIGHT.NORMAL,
          freshness: Number(item.strength) || 1,
          hits: Number(item.hits) || 0,
          lastHitAt: Number(item.lastHitAt) || 0,
          tags: item.tags || [],
          factId: null,
          version: 1,
          dueAt: Number(item.dueAt) || 0,
          verified: null,
          archived: Boolean(item.archived),
        };
        target.events.push(event);

        if (Array.isArray(item.facts) && item.facts.length) {
          for (const f of item.facts) {
            const fid = `f_${event.id}`;
            if (!target.facts[fid]) target.facts[fid] = [];
            target.facts[fid].push({
              text: String(f.text || '').slice(0, 300),
              kinds: f.kinds || [],
              score: Number(f.score) || 0,
              tokens: f.tk || [],
              at: event.at,
              version: target.facts[fid].length + 1,
            });
            event.factId = fid;
          }
        }
      }

      for (const [term, stat] of Object.entries(chat.terms || {})) {
        target.terms[term] = { count: stat.count || 0, maxWeight: stat.maxWeight || 0, lastAt: stat.lastAt || 0 };
      }
      target.meta.eventCount = target.events.length;
    }
    this.log(`[store] v1→v2 迁移完成：${Object.keys(db.chats).length} 个会话`);
    return db;
  }

  flush() {
    if (!this.file) return true;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db), 'utf8');
      fs.renameSync(tmp, this.file);
      return true;
    } catch (e) {
      this.log(`[store] 持久化失败：${e.message}`);
      return false;
    }
  }

  add(chatKey, {
    at = Date.now(), kind = KIND.STATEMENT, who = '', text = '', weight = WEIGHT.NORMAL,
    tags = [], factId = null, factValue, dueAt = 0, schedules, profile, verified = null, turn, sourceId, recipientId, replyTo, speakerId, groupLesson, groupBody, sourceOrder, sharedMoment = false, memberStory = false, directedTopic=false,
    deferGroupTrim = false, preserveImportedSource = false,
  } = {}) {
    const key = normalizeKey(chatKey);
    if (!key || typeof text !== 'string' || !text.trim() || !Number.isFinite(at)) return null;
    if (!this.db.chats[key]) {
      this.db.chats[key] = { events: [], facts: {}, terms: {}, ledger: [], meta: { createdAt: at, updatedAt: at, eventCount: 0 } };
    }
    const chat = this.db.chats[key];

    const body = text.slice(0, this.maxTextLength);
    const group = key.startsWith('group:');
    const index = chatIndex(chat);

    let dup = null;
    if (turn == null) {
      if (sourceId) {
        const hit = index.bySource.get(sourceId);
        if (hit && (group || hit.kind === kind)) dup = hit;
      }
      if (!dup) {
        const bucket = index.byText.get(bucketKey(kind, factId, body));
        if (bucket) {
          for (const e of bucket) {
            if (sourceId && e.sourceId) continue;
            const sameSpeaker = group && (e.speakerId || speakerId) ? e.speakerId === speakerId : e.who === who;
            if (sameSpeaker && Math.abs(e.at - at) < 60000) { dup = e; break; }
          }
        }
      }
    }
    if (dup) {
      if (weight > dup.weight) dup.weight = weight;
      if (sharedMoment && group && !dup.removed && dup.speakerId === speakerId && dup.text === body) dup.sharedMoment = true;
      if (group && groupBody && !dup.groupBody && dup.speakerId === speakerId) dup.groupBody = groupBody.slice(0, this.maxTextLength);
      if (groupLesson && !dup.groupLesson && dup.speakerId === speakerId) {
        dup.groupLesson = groupLesson;
        if (dup.kind === KIND.QUESTION) dup.kind = KIND.STATEMENT;
      }
      return dup;
    }

    if (group && !transientTags(tags) && !(preserveImportedSource && sourceId && speakerId) && turn == null && !factId && !groupLesson && !sharedMoment && !memberStory && !directedTopic && weight <= WEIGHT.NORMAL
      && (kind === KIND.STATEMENT || kind === KIND.EMOTION) && !groupPersonalFact(body, who)
      && !/我(?:来|先|准备|已|已经|正在|要|打算|没|还没|刚|刚刚|在)?(?:画|做|写|修|编|剪|负责|垫|付|完成|交付|发给|提交)/u.test(body)) {
      const echo = findEchoTarget(chat.events, { body, at });
      if (echo && !restatedAfterChange(chat.events, echo, speakerId, sourceId, at, body)) {
        echo.repeatCount = (echo.repeatCount ?? 1) + 1;
        echo.lastRepeatAt = at;
        if (speakerId && speakerId !== echo.speakerId) {
          const speakers = echo.repeatSpeakers ?? (echo.repeatSpeakers = []);
          if (!speakers.some((item) => item.id === speakerId) && speakers.length < 24) {
            speakers.push({ id: speakerId, who: who || speakerId });
          }
        }
        chat.meta.updatedAt = at;
        return echo;
      }
    }

    if (Number.isFinite(this.dailyQuota) && weight <= WEIGHT.NORMAL) {
      const day = civilDate(at);
      const dayStart = day.setHours(0, 0, 0, 0);

      const counts = index.daily;
      const todayCount = counts.get(dayStart) || 0;
      if (todayCount >= this.dailyQuota) return null;
    }

    if (factId && Object.hasOwn(Object.prototype, factId)) factId = null;
    const tokens = tokenize(body, 60);
    const event = {
      id: turn == null ? randomUUID() : `turn:${turn}:${kind === KIND.SELF ? 'assistant' : 'user'}`,
      at, kind, who,
      text: body,
      tokens, weight,

      sentences: sentenceTokens(body),

      info: infoDensityOf(body),
      freshness: 1,
      hits: 0,
      lastHitAt: 0,
      tags: [...tags].slice(0, 14),
      factId, version: 1,
      dueAt,

      recordedAt: Date.now(),
      ...(Array.isArray(schedules) ? { schedules } : {}),
      ...(profile ? { profile } : {}),
      verified,
      archived: false,
      ...(turn == null ? {} : { turn }),
      ...(sourceId ? { sourceId } : {}),
      ...(kind === KIND.SELF && replyTo ? { replyTo } : {}),
      ...(kind === KIND.SELF && recipientId ? { recipientId: String(recipientId) } : {}),
      ...(group && Number.isSafeInteger(sourceOrder) ? { sourceOrder } : {}),
      ...(speakerId ? { speakerId } : {}),
      ...(group && speakerId && directedTopic ? {directedTopic:true} : {}),
      ...(group && speakerId && memberStory ? { memberStory:true } : {}),
      ...(group && speakerId && sharedMoment ? { sharedMoment: true } : {}),
      ...(group && speakerId && groupLesson ? { groupLesson } : {}),
      ...(group && speakerId && groupBody ? { groupBody: groupBody.slice(0, this.maxTextLength) } : {}),
      ...(factValue ? { factValue } : {}),
    };

    if (factId && kind === KIND.FACT) {
      if (!chat.facts[factId]) chat.facts[factId] = [];
      const versions = chat.facts[factId];
      event.version = group ? (versions.at(-1)?.version ?? versions.length) + 1 : versions.length + 1;

      const previous = versions.at(-1);
      if (previous && !previous.validTo) previous.validTo = at;
      versions.push(factVersion(event));

      event.op = previous ? 'UPDATE' : 'ADD';
    }

    chat.events.push(event);
    indexEvent(chat, event);

    const offset = calendarOffset();
    if (!group && offset != null) {
      event.calendarOffset = offset;
      if (at >= (chat.meta.calendarUpdatedAt ?? -Infinity)) {
        chat.meta.calendarOffset = offset;
        chat.meta.calendarUpdatedAt = at;
      }
    }
    if (weight <= WEIGHT.NORMAL && Number.isFinite(this.dailyQuota)) {
      const day = civilDate(at);
      const dayStart = day.setHours(0, 0, 0, 0);
      const counts = index.daily;
      counts.set(dayStart, (counts.get(dayStart) || 0) + 1);
      if (counts.size > 8) {
        const keep = [...counts.keys()].sort((a, b) => b - a).slice(0, 4);
        for (const key of [...counts.keys()]) if (!keep.includes(key)) counts.delete(key);
      }
    }
    chat.meta.eventCount = chat.events.length;
    chat.meta.updatedAt = at;

    countTerms(chat.terms, event);

    if (!group && kind !== KIND.SELF && kind !== KIND.QUESTION && !transientTags(event.tags) && !event.tags.includes("不可信资料")) {
      const entries = extractLedger(body, at).map((entry) => ({ ...entry,
        source: { eventId: event.id, at: event.at, text: event.text,
          ...(event.sourceId ? { sourceId: event.sourceId } : {}) },
      }));
      if (entries.length) chat.ledger = mergeLedger(chat.ledger, entries);

    }

    if (!group || !deferGroupTrim) this.#trimChat(chat, group);

    return event;
  }

  #trimGroup(chat) {
    const index = chatIndex(chat);
    const margin = trimMargin(this.maxPerChat);
    const archiveMargin = trimMargin(this.maxArchivedPerChat);
    if ((index.activeCount <= this.maxPerChat + margin || index.activeSoft === 0)
      && (index.archivedSoft <= this.maxArchivedPerChat + archiveMargin || index.archivedSoft === 0)) return;
    const active = chat.events.filter((event) => !event.archived);
    const priority = (a, b) => b.weight - a.weight || newestGroupEvent(a, b);
    if (active.length > this.maxPerChat) {
      for (const event of active.sort(priority).slice(this.maxPerChat)) {
        if (event.archived) continue;
        event.archived = true; index.activeCount -= 1; index.archivedCount += 1;
        if (event.weight < WEIGHT.SCAR) { index.activeSoft -= 1; index.archivedSoft += 1; }
      }
    }
    const archived = chat.events.filter((event) => event.archived);
    if (archived.length <= this.maxArchivedPerChat) return;
    const retained = groupRetention(chat.events, this.groupMemoriesPerMember, this.groupDurableLimit);
    // A low-weight control may outlive the material it protects.
    const overflow = archived.filter((event) => !retained.has(event) && !event.memberBoundary &&
      !event.tags?.includes('仅当轮:boundary'));
    if (overflow.length <= this.maxArchivedPerChat) return;
    const evicted = new Set(overflow.sort(priority).slice(this.maxArchivedPerChat));
    chat.events = chat.events.filter((event) => !evicted.has(event));
    reindexChat(chat);
    chat.facts = {};
    chat.terms = {};
    for (const event of chat.events) {
      if (event.kind === KIND.FACT && event.factId && !Object.hasOwn(Object.prototype, event.factId)) {
        (chat.facts[event.factId] ??= []).push(factVersion(event));
      }
      countTerms(chat.terms, event);
    }
    chat.meta.eventCount = chat.events.length;
  }

  #trimChat(chat, group = false) {
    if (group) {
      this.#trimGroup(chat);
      return;
    }
    const index = chatIndex(chat);

    const margin = trimMargin(this.maxPerChat);
    const archiveMargin = trimMargin(this.maxArchivedPerChat);
    if ((index.activeCount <= this.maxPerChat + margin || index.activeSoft === 0)
      && (index.archivedSoft <= this.maxArchivedPerChat + archiveMargin || index.archivedSoft === 0)) return;
    const priority = (a, b) => b.weight - a.weight || b.at - a.at;
    if (index.activeCount > this.maxPerChat && index.activeSoft > 0) {
      const active = chat.events.filter((event) => !event.archived);
      for (const event of active.sort(priority).slice(this.maxPerChat)) {
        if (event.weight >= WEIGHT.SCAR || event.archived) continue;
        event.archived = true;
        index.activeCount -= 1;
        index.archivedCount += 1;
        index.activeSoft -= 1;
        index.archivedSoft += 1;
      }
    }
    if (index.archivedSoft > this.maxArchivedPerChat + archiveMargin) {
      const archived = chat.events.filter((event) => event.archived && event.weight < WEIGHT.SCAR);
      if (archived.length > this.maxArchivedPerChat) {
        const evicted = new Set(archived.sort(priority).slice(this.maxArchivedPerChat));
        chat.events = chat.events.filter((event) => !evicted.has(event));
        reindexChat(chat);
      }
    }
    chat.meta.eventCount = chat.events.length;
  }

  decayChat(chatKey, now = Date.now()) {
    const key = normalizeKey(chatKey);
    const chat = this.db.chats[key];
    if (!chat) return;
    const index = chatIndex(chat);

    for (const e of chat.events) {
      if (e.archived) continue;
      e.freshness = freshnessAt(e, now, this.halfLifeDays);

      if (e.freshness < 0.08 && e.weight < WEIGHT.SCAR) {
        e.archived = true;
        index.activeCount -= 1;
        index.archivedCount += 1;
        index.activeSoft -= 1;
        index.archivedSoft += 1;
      }
    }
    this.#trimChat(chat, key.startsWith('group:'));
  }

  privateOffset(chatKey, now = Infinity, cutoffTurn) {
    if (this.defaultCalendarOffset != null) return this.defaultCalendarOffset;
    const chat = this.db.chats[normalizeKey(chatKey)];
    if (chat?.meta?.calendarOffset == null) return null;
    if (cutoffTurn == null && chat.meta.calendarUpdatedAt <= now) return chat.meta.calendarOffset;
    let latest;
    for (const event of chat.events) {
      if (event.calendarOffset == null || event.at > now || (cutoffTurn != null && !(event.turn <= cutoffTurn))) continue;
      if (!latest || event.at >= latest.at) latest = event;
    }
    return latest?.calendarOffset ?? null;
  }

  eventsForChat(chatKey, { now = Date.now(), minTs = -Infinity, maxTs = now, cutoffTurn, allKeys = [] } = {}) {
    if (!normalizeKey(chatKey)) return [];
    const keys = aliasKeys(chatKey, allKeys.length ? allKeys : Object.keys(this.db.chats));
    const cutoff = Math.min(now, maxTs);
    return [...keys].flatMap((key) => this.db.chats[key]?.events || []).filter((event) =>
      !transientTags(event.tags) &&
      event.at >= minTs && event.at <= cutoff && (cutoffTurn == null || (Number.isInteger(event.turn) && event.turn <= cutoffTurn))
    );
  }

  ledgerForChat(chatKey, { now = Date.now(), cutoffTurn, excludeTexts = [], excludeSourceIds = [] } = {}) {
    const excluded = new Set(excludeTexts.flatMap((text) => {
      const original = text.trim();
      return [original, original.slice(0, this.maxTextLength), original.slice(0, 500)];
    }));
    const excludedIds = new Set(excludeSourceIds);
    const visible = this.eventsForChat(chatKey, { now, cutoffTurn }).filter((event) =>
      !event.removed && !excluded.has(event.text.trim()) && !excludedIds.has(event.sourceId));
    return [...aliasKeys(chatKey, Object.keys(this.db.chats))].flatMap((key) => {
      const chat = this.db.chats[key];
      return chat ? visibleLedger(chat.ledger, chat.events, visible, now) : [];
    });
  }

  searchFacts(chatKey, query, {
    limit = 10, now = Date.now(), minTs = -Infinity, maxTs = now, cutoffTurn, allKeys = [],
    includeArchived = false, minDueAt = now - 86400000, maxDueAt = now + 172800000,
    excludeTexts = [], includeQuestions = true, speakerId, excerptChars = 100, requireAnchor = false, archiveBefore,
    includeLexical = true, includeSelf = true,
  } = {}) {
    const events = this.eventsForChat(chatKey, { now, minTs, maxTs, cutoffTurn, allKeys })
      .filter((event) => !event.removed && (!speakerId || event.speakerId === speakerId));
    const excluded = new Set(excludeTexts.flatMap((text) => {
      const original = text.trim();
      return [original, original.slice(0, this.maxTextLength), original.slice(0, 500)];
    }));
    const assistantRecall = /你(?:答应过|答应我的|承诺过|上次说会|说过会)/.test(query);

    const selfEligible = (event) => includeSelf || event.kind !== KIND.SELF || assistantRecall;

    const candidates = (includeLexical ? events : [])
      .filter((event) => !event.removed && (includeArchived || !event.archived) && !excluded.has(event.text.trim())
        && (includeQuestions || event.kind !== KIND.QUESTION) && selfEligible(event))
      .map((event) => {
        const freshness = freshnessAt(event, now, this.halfLifeDays);

        const info = Number.isFinite(event.info) ? event.info : 1;
        return {
          event,
          tokens: event.tokens || tokenize(event.text),
          sentences: event.sentences,
          weight: (includeArchived
            ? (.83 + .17 * freshness) * (1 + event.weight * .07) * (event.who === 'self' ? (assistantRecall ? 1.35 : .87) : 1)
            : (.35 + .65 * freshness) * (1 + event.weight * .3)) * (.95 + .1 * info),
        };
      });

    const ranked = includeArchived
      ? rankPassages(query, candidates, excerptChars, { requireAnchor, archiveBefore })
      : bm25(expandTokens(tokenize(query, 40)), candidates, BM25_OPTIONS);

    const byRecency = (a, b) => b.at - a.at || (b.turn ?? 0) - (a.turn ?? 0);
    ranked.sort((a, b) => b.score - a.score || byRecency(candidates[a.index].event, candidates[b.index].event));

    const topScore = ranked[0]?.score ?? 0;
    const gate = Math.max(0, Math.min(topScore * 0.12, topScore - 0.8));
    const facts = [];
    const seen = new Set();
    for (const { index, score, excerpt } of ranked) {
      if (facts.length >= limit) break;
      if (topScore > 1 && score < gate) continue;
      const event = candidates[index].event;
      const key = JSON.stringify([event.kind, chatKey.startsWith('group:') ? event.speakerId ?? event.who : event.who, event.text]);
      if (seen.has(key)) continue;
      seen.add(key);
      facts.push({ ...event, score, ...(excerpt ? { excerpt } : {}) });
    }

    const recents = candidates.map(({ event }) => event).sort(byRecency).slice(0, 6);
    const archive = archiveBefore == null ? [] : ranked.filter((result) => result.archive)
      .sort((a, b) => b.archive.score - a.archive.score || b.score - a.score).slice(0, 12)
      .map((result) => ({
        ...candidates[result.index].event, score: result.score, excerpt: result.archive.excerpt,
      }));
    const history = events.filter((event) => !excluded.has(event.text.trim()));
    const due = history.flatMap((event) => eventSchedules(event)
      .filter((item) => {

        const end = item.dueHasTime === false ? civilDate(item.dueAt).setHours(23, 59, 59, 999) : item.dueAt;
        return item.dueAt >= minDueAt && end < maxDueAt;
      })
      .map((item) => ({ ...event, ...item })));
    due.sort((a, b) => Number(a.dueConfirmed === false) - Number(b.dueConfirmed === false)
      || a.dueAt - b.dueAt || byRecency(a, b));
    return { facts, recents, archive, due: due.slice(0, 8), events: history };
  }

  getFactVersions(chatKey, factId) {
    const key = normalizeKey(chatKey);
    return this.db.chats[key]?.facts?.[factId] || [];
  }

  detectContradiction(chatKey, factId) {
    const versions = this.getFactVersions(chatKey, factId);
    if (versions.length <= 1) return null;
    const latest = versions[versions.length - 1];
    const previous = versions.slice(0, -1).reverse().find((version) =>
      (version.factValue ?? version.text) !== (latest.factValue ?? latest.text)
    );
    return previous ? { previous, latest, message: `这件事有两个版本：「${previous.text}」和「${latest.text}」` } : null;
  }

  verifySelf(chatKey, eventId, expectedText) {
    const key = normalizeKey(chatKey);
    const chat = this.db.chats[key];
    if (!chat) return false;
    const event = chat.events.find((e) => e.id === eventId);
    if (event?.kind !== KIND.SELF || event.text !== expectedText) return false;
    if (!event.verified) return true;
    if (!event.verified.startsWith('sha256:')) {
      let hash = 0;
      for (let i = 0; i < event.text.length; i++) hash = ((hash << 5) - hash + event.text.charCodeAt(i)) | 0;
      return event.verified === hash.toString(36);
    }
    return event.verified === selfHash(event.text);
  }

  eventBySource(chatKey,id){
    const chat=this.db.chats[normalizeKey(chatKey)];
    return chat && chatIndex(chat).bySource.get(id);
  }

  addSelf(chatKey, { at = Date.now(), text = '', tags = [], turn, sourceId, recipientId, replyTo } = {}) {
    if (typeof text !== 'string' || !text.trim()) return null;
    const body = text.slice(0, this.maxTextLength);
    const schedules = extractSchedules(body, at, { assistant: true });
    return this.add(chatKey, {
      at, kind: KIND.SELF, who: 'self', text: body, weight: WEIGHT.NORMAL,
      schedules, dueAt: schedules[0]?.dueAt ?? 0, tags, verified: selfHash(body), turn, sourceId, recipientId, replyTo,
    });
  }

  forget(chatKey, keyword) {
    const key = normalizeKey(chatKey);
    const kw = String(keyword || '').trim();
    if (!key || !kw) return { events: 0, facts: 0, insights: 0, tokens: 0 };
    const chats = [...aliasKeys(key, Object.keys(this.db.chats))].map((alias) => this.db.chats[alias]).filter(Boolean);
    const needle = kw.normalize('NFKC').toLowerCase();
    const hit = (text) => String(text || '').normalize('NFKC').toLowerCase().includes(needle);
    let events = 0, facts = 0, insights = 0;
    for (const chat of chats) {
      const index = chatIndex(chat);
      const affectedFactIds = new Set();

      for (const event of chat.events) {
        if (!hit(event.text)) continue;
        if (event.kind === KIND.INSIGHT) { insights++; } else { events++; }
        if (!event.archived) {
          index.activeCount -= 1; index.archivedCount += 1;
          if (event.weight < WEIGHT.SCAR) { index.activeSoft -= 1; index.archivedSoft += 1; }
        }
        event.removed = true;
        event.archived = true;
        event.deletedAt = Date.now();
        event.forgetReason = 'user-request';
        if (event.factId) affectedFactIds.add(event.factId);
      }

      for (const [factId, versions] of Object.entries(chat.facts || {})) {
        const related = affectedFactIds.has(factId) || versions.some((version) => hit(version.text) || hit(version.factValue));
        if (!related) continue;
        for (const version of versions) {
          if (!version.removed) { version.removed = true; version.deletedAt = Date.now(); facts++; }
        }

        for (const event of chat.events) {
          if (event.factId === factId && !event.removed) {
            event.removed = true; event.archived = true; events++;
          }
        }
      }

      for (const event of chat.events) {
        if (event.removed) continue;
        if (event.kind === KIND.INSIGHT && hit(event.text)) { event.removed = true; event.archived = true; insights++; }
      }
      forgetLedger(chat.ledger, chat.events, hit);

      for (const term of Object.keys(chat.terms || {})) {
        if (hit(term)) delete chat.terms[term];
      }

      reindexChat(chat);
    }
    return { events, facts, insights, tokens: 0 };
  }

  isRemoved(event) {
    return Boolean(event?.removed);
  }

  stats(chatKey) {
    const key = normalizeKey(chatKey);
    if (!key) return null;
    const chats = [...aliasKeys(key, Object.keys(this.db.chats))].map((alias) => this.db.chats[alias]).filter(Boolean);
    if (chats.length === 0) return null;
    const events = chats.flatMap((chat) => chat.events);
    const active = events.filter((event) => !event.archived).length;
    const times = events.map((event) => event.at);
    return {
      total: events.length,
      active,
      archived: events.length - active,
      facts: new Set(chats.flatMap((chat) => Object.keys(chat.facts))).size,
      terms: new Set(chats.flatMap((chat) => Object.keys(chat.terms))).size,
      oldest: times.length ? Math.min(...times) : 0,
      newest: times.length ? Math.max(...times) : 0,
    };
  }

  listChats() {
    return Object.entries(this.db.chats).map(([key, chat]) => ({
      key,
      normalized: normalizeKey(key),
      eventCount: chat.meta?.eventCount || chat.events.length,
      updatedAt: chat.meta?.updatedAt || 0,
    }));
  }

  clearChat(chatKey) {
    const key = normalizeKey(chatKey);
    delete this.db.chats[key];
  }

  reset() {
    this.db = { version: 2, chats: {}, meta: { version: 2 } };
    this.flush();
  }
}
