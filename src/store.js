import { legacyIdentity } from './legacy-identity.js';
import { calendarOffset, civilDate } from './civil-time.js';
// store.js —— memory-core 核心存储引擎
//
// 设计目标（综合比赛要求 + B站开源仓库的借鉴）：
//   1. 统一键：写入时归一化，私聊 web 键/QQ 键自动折叠（治本，不靠读取时补丁）
//   2. 结构化事件：每条记忆是 {at, kind, fact, feel, weight, ...}，不是原始消息
//   3. 版本链：事实改了旧版本不消失，支持"改口"/"真实变化"场景
//   4. 防污染：bot 自己说的话逐字校验，摘要不允许篡改原意
//   5. 遗忘曲线：Ebbinghaus 衰减 + 鲜活度（半衰期可配），不删只淡
//   6. 预算管理：每类记忆有字符上限，w3 疤级永不淘汰
//   7. 确定性：同输入必同输出（比赛可复现），随机数用种子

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

// ── 键归一化 ────────────────────────────────────────────────
// 治本方案：写入时统一，不等读取时补丁

/** 私聊键归一化：private:web_<QQ>_bot_<hash> → private:<QQ> */
const transientTags=tags=>Array.isArray(tags) && tags.some(t=>typeof t==='string' && t.startsWith('仅当轮:'));

export function normalizeKey(chatKey) {
  const s = String(chatKey || '');
  if (Object.hasOwn(Object.prototype, s)) return '';
  const m = s.match(/^private:web_(\d{5,15})_bot_/);
  return m ? `private:${m[1]}` : s;
}

/** 键别名展开：给定一个键，返回所有可能的同人键 */
export function aliasKeys(chatKey, allKeys = []) {
  const norm = normalizeKey(chatKey);
  const set = new Set([norm]);
  // 如果是 QQ 键，也搜 web 键
  if (/^private:\d{5,15}$/.test(norm)) {
    const qq = norm.slice(8);
    for (const k of allKeys) {
      if (k.startsWith(`private:web_${qq}_bot_`)) set.add(k);
    }
  }
  return set;
}

// ── 事件类型 ────────────────────────────────────────────────
export const KIND = {
  STATEMENT: 'statement',     // 普通陈述
  QUESTION: 'question',       // 提问
  AGREEMENT: 'agreement',     // 约定/承诺（带到期日）
  PREFERENCE: 'preference',   // 偏好/边界
  FACT: 'fact',               // 事实（带版本链）
  EMOTION: 'emotion',         // 情绪表达
  CORRECTION: 'correction',   // 纠错/改口
  INSIGHT: 'insight',         // 反思/摘要/洞察（派生记忆）
  SELF: 'self',               // bot 自己说的话（防污染保护）
};

// ── 权重等级 ────────────────────────────────────────────────
export const WEIGHT = {
  SCAR: 3,      // 疤级：永不淘汰（重大事件/约定/边界）
  IMPORTANT: 2, // 重要：慢衰减
  NORMAL: 1,    // 普通：正常衰减
  TRIVIAL: 0,   // 琐碎：快衰减，优先淘汰
};

// ── 遗忘曲线参数 ────────────────────────────────────────────
const DECAY = {
  halfLifeDays: 30,     // 半衰期（天）：30 天后鲜活度降到 50%
  minFreshness: 0.05,   // 最低鲜活度：永远保留一点点
  scarBoost: 0.5,       // w3 疤级衰减减半
  hitBoost: 0.15,       // 每次被回忆到，衰减减慢 15%
  maxHitBoost: 0.6,     // 最多减慢 60%
};

// ── 预算管理 ────────────────────────────────────────────────
const BUDGET = {
  maxPerChat: 500,        // 每个会话的活跃记录上限
  maxArchivedPerChat: 3000,
  dailyQuota: 50,         // 每天最多写入多少条（防膨胀）
  groupMemoriesPerMember: 12,
  groupDurableLimit: 6000,
};

function newestGroupEvent(a, b) {
  return b.at - a.at || (b.sourceOrder ?? b.turn ?? 0) - (a.sourceOrder ?? a.turn ?? 0);
}

// [group-echo] 群聊复读窗口：同一句话在 10 分钟内的重复（无论同一个人刷屏还是多人接龙）
// 折叠成一条事件，只累加 repeatCount / repeatSpeakers，不再各占一条存储与配额。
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
  // Use spare capacity for the preceding steps of a retained lesson, after allocating each member's distinct facts.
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
  // Allocate only spare capacity, round-robin, after facts and lesson steps.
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
    validFrom: event.at,        // [bitemporal] 事实上生效的时间
    validTo: null,              // [bitemporal] 被下一版本取代时回填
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

// BM25 参数（实验期可用 MC_BM25_K1 / MC_BM25_B 环境变量覆盖做扫参；默认标准值）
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

// ── 存储结构 ────────────────────────────────────────────────
//
// db = {
//   version: 2,
//   chats: {
//     [chatKey]: {
//       events: [Event],        // 有序事件列表（按时间）
//       facts: { [factId]: FactVersion[] },  // 版本链
//       terms: { [term]: TermStat },          // 词频统计
//       meta: { createdAt, updatedAt, eventCount },
//     }
//   },
//   meta: { version, migratedFrom }
// }
//
// Event = {
//   id,           // 'e' + timestamp36 + random4
//   at,           // epoch ms
//   kind,         // KIND.*
//   who,          // 发言人
//   text,         // 有长度上限的原文
//   tokens,       // tokenize(text) 的结果
//   weight,       // WEIGHT.*
//   freshness,    // 0~1 鲜活度（遗忘曲线）
//   hits,         // 被回忆次数
//   lastHitAt,    // 最后被回忆时间
//   tags,         // ['人:xxx', '话题:xxx', '情绪:xxx', ...]
//   factId,       // 关联的版本链 ID（kind=FACT 时）
//   version,      // 在版本链中的版本号（从 1 开始）
//   dueAt,        // 到期时间（kind=AGREEMENT 时）
//   verified,     // 防污染校验（kind=SELF 时：原始哈希）
//   archived,     // 是否已归档（不删只标记）
// }

function selfHash(text) {
  return 'sha256:' + createHash('sha256').update(text).digest('hex');
}

// ── 大容量会话的内部索引（2.1.18Extreme 扩容）────────────────
//
// add() 原来是「每写一条都全表扫一次查重」= O(n²)：2 千条 57ms 能忍，
// 3 万条要 11 秒、6 万条 66 秒——扩容量之前必须先治这个。
// 这里给每个会话挂几个**不可枚举**的索引（JSON 不会持久化）：
//   _bySource  sourceId -> event（重试幂等）
//   _byText    who|kind|factId|text -> event[]（无 sourceId 的旧路径查重）
//   _daily     当日普通权重写入计数（dailyQuota 不再全表扫）
// 索引在加载/裁剪/回放 rewind 后按需重建，保持与 chat.events 一致。
const INDEX = Symbol('memory-core-index');

function bucketKey(kind, factId, text) {
  return `${kind}\u0000${factId || ''}\u0000${text}`;
}

/** 大批量裁剪的缓冲量：容量越大，批越大（摊销排序成本）；小容量逐条精确。 */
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
  // 每日配额计数：只统计「普通权重」事件（与 add() 的口径一致）。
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

  // ── 加载/持久化 ──────────────────────────────────────────

  #load() {
    try {
      if (!this.file) return { version: 2, chats: {}, meta: { version: 2 } };
      const raw = fs.readFileSync(this.file, 'utf8').replace(/^﻿/, '');
      const db = JSON.parse(raw);
      if (!db?.chats || typeof db.chats !== 'object' || Array.isArray(db.chats)) throw new Error('存储缺少有效的 chats');
      if (db.version === 2) return db;
      if (db.version > 2) throw new Error(`不支持的存储版本 ${db.version}`);
      // v1 → v2 迁移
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
          tokens: tokenize(item.text || '', 60),  // 用新分词器重新分词，不用旧 bigram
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
        // 版本链：facts 数组里的条目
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
      // 词频统计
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

  // ── 写入 ──────────────────────────────────────────────────

  ensureChat(chatKey, at) {
    const key = normalizeKey(chatKey);
    if (!key) throw new Error('缺少会话');
    return this.db.chats[key] ??= { events: [], facts: {}, terms: {}, ledger: [], meta: { createdAt: at, updatedAt: at, eventCount: 0 } };
  }

  /** 写入一条事件。返回创建/更新的 event 对象。 */
  add(chatKey, {
    at = Date.now(), kind = KIND.STATEMENT, who = '', text = '', weight = WEIGHT.NORMAL,
    tags = [], factId = null, factValue, dueAt = 0, schedules, profile, verified = null, turn, sourceId, recipientId, replyTo, speakerId, groupLesson, groupBody, sourceOrder, sharedMoment = false, memberStory = false, directedTopic=false,
    deferGroupTrim = false, preserveImportedSource = false,
  } = {}) {
    const key = normalizeKey(chatKey);
    if (!key || typeof text !== 'string' || !text.trim() || !Number.isFinite(at)) return null;
    const chat = this.ensureChat(key,at);

    const body = text.slice(0, this.maxTextLength);
    const group = key.startsWith('group:');
    const index = chatIndex(chat);

    // 查重走索引：sourceId 精确命中 O(1)，旧路径按 kind|factId|text 分桶后再比发言人/时间。
    // 语义与旧实现完全一致（见下方注释），但不再每条都全表扫。
    // 已知来源标识用于重试幂等。历史数据仍可用文本与时间去重。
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
            if (sourceId && e.sourceId) continue; // 来源不同，旧实现也不会走文本分支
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

    // [group-echo] 实时群聊复读折叠：同句在短窗口内重复时只保留首条，
    // 累加次数与发言人名单；个人事实/约定/教学/重要事件绝不折叠。
    if (group && !transientTags(tags) && !(preserveImportedSource && sourceId && speakerId) && turn == null && !factId && !groupLesson && !sharedMoment && !memberStory && !directedTopic && weight <= WEIGHT.NORMAL
      && (kind === KIND.STATEMENT || kind === KIND.EMOTION) && !groupPersonalFact(body, who)
      && !/我(?:来|先|准备|已|已经|正在|要|打算|没|还没|刚|刚刚|在)?(?:画|做|写|修|编|剪|负责|垫|付|完成|交付|发给|提交)/u.test(body)) {
      const echo = findEchoTarget(chat.events, { body, at });
      if (echo) {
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
      // 配额按「自然日」计数：用索引里的每日计数器，不再全表扫（3 万条时原来每条要多花 1~2ms）。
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
      // [sentence-index] 分句 tokens：长消息里关键事实被稀释时的补充召回（短消息返回空数组）
      sentences: sentenceTokens(body),
      // [info-density] 借鉴鱼崽：存下信息量（0~1），检索时作小幅乘子，让「我今年高考」压过「我在路上」。
      info: infoDensityOf(body),
      freshness: 1,
      hits: 0,
      lastHitAt: 0,
      tags: [...tags].slice(0, 14),
      factId, version: 1,
      dueAt,
      // [bitemporal] DISCERN 式双时间：recorded_at = 这条记录被系统写入的时间，
      // 与 at（事情实际发生的时间）分开；两者不同才能区分「当时说的」和「后来改口的」。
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

    // 版本链：如果是事实类事件，同时更新版本链
    if (factId && kind === KIND.FACT) {
      if (!chat.facts[factId]) chat.facts[factId] = [];
      const versions = chat.facts[factId];
      event.version = group ? (versions.at(-1)?.version ?? versions.length) + 1 : versions.length + 1;
      // [bitemporal] 新版本写入时，把上一版本的 validTo 回填为「这条新记录生效的时间」
      const previous = versions.at(-1);
      if (previous && !previous.validTo) previous.validTo = at;
      versions.push(factVersion(event));
      // [mem0-op] 显式写入操作：用户改口/更新记 UPDATE，新事实记 ADD，重复记 NOOP（在 dup 分支返回）
      event.op = previous ? 'UPDATE' : 'ADD';
    }

    chat.events.push(event);
    indexEvent(chat, event);
    // [civil-time] 记录写入时的会话日历时区偏移，供后续按「当地日」重算日期与到期。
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

    // 词频统计
    countTerms(chat.terms, event);

    // [ledger] 账本抽取：借/欠/垫/还的金额条目在写入时就结构化，
    // 聚合类问题（一共多少、哪笔最小、哪边大）不再依赖相似度检索。
    if (!group && kind !== KIND.SELF && kind !== KIND.QUESTION && !transientTags(event.tags) && !event.tags.includes("不可信资料")) {
      const entries = extractLedger(body, at).map((entry) => ({ ...entry,
        source: { eventId: event.id, at: event.at, text: event.text,
          ...(event.sourceId ? { sourceId: event.sourceId } : {}) },
      }));
      if (entries.length) chat.ledger = mergeLedger(chat.ledger, entries);
      // [social-rollback] 人情账抽取暂停：姓名学习不稳（「晚晴先」「我还饭」），
      // 实测让 hitAny12 46→45、自然榜 N0 误触发。保留 social.js 待重做。
      // const parties = learnParties(chat.events, { dict: ensureDict() });
      // const social = extractSocial(body, at, parties);
      // if (social.length) chat.social = mergeSocial(chat.social, social);
    }

    // 预算裁剪（w3 疤级保留）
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
    const overflow = archived.filter((event) => !retained.has(event));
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
    // 大容量时分批裁剪：容量 1 万时每新增 200 条才排一次序（摊薄到每次写入 <0.1ms）。
    // 小容量（测试/低配）保持逐条精确裁剪，语义不变。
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

  // ── 遗忘曲线 ──────────────────────────────────────────────

  /** 对某个会话的所有事件应用 Ebbinghaus 衰减 */
  decayChat(chatKey, now = Date.now()) {
    const key = normalizeKey(chatKey);
    const chat = this.db.chats[key];
    if (!chat) return;
    const index = chatIndex(chat);

    for (const e of chat.events) {
      if (e.archived) continue;
      e.freshness = freshnessAt(e, now, this.halfLifeDays);

      // 归档条件：鲜活度过低 且 非疤级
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

  // ── 检索 ──────────────────────────────────────────────────

  /** [civil-time] 取某个私聊会话在某时刻（或截止轮）适用的日历偏移（分钟）。 */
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

  /** 同一会话及其旧键，按事件时间和评测轮号裁出可见历史。 */
  eventsForChat(chatKey, { now = Date.now(), minTs = -Infinity, maxTs = now, cutoffTurn, allKeys = [] } = {}) {
    if (!normalizeKey(chatKey)) return [];
    const keys = aliasKeys(chatKey, allKeys.length ? allKeys : Object.keys(this.db.chats));
    const cutoff = Math.min(now, maxTs);
    return [...keys].flatMap((key) => this.db.chats[key]?.events || []).filter((event) =>
      !transientTags(event.tags) &&
      event.at >= minTs && event.at <= cutoff && (cutoffTurn == null || (Number.isInteger(event.turn) && event.turn <= cutoffTurn))
    );
  }

  /** Ledger uses the same canonical visibility window as ordinary evidence. */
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
    // [tuned] 从第三方 memory-plugin-v3 借鉴的克制机制：
    // 默认不把助手自己说过的话（KIND.SELF）当作事实证据复用 —— 只有用户明确在问「你答应过我什么」时才放行。
    // memory_search 这类显式搜索工具传 includeSelf:true，保持原行为（用户主动找话时应该找得到）。
    const selfEligible = (event) => includeSelf || event.kind !== KIND.SELF || assistantRecall;
    // [forget] 用户显式删除的内容（含派生）永远不进检索，即使 includeArchived=true。
    const candidates = (includeLexical ? events : [])
      .filter((event) => !event.removed && (includeArchived || !event.archived) && !excluded.has(event.text.trim())
        && (includeQuestions || event.kind !== KIND.QUESTION) && selfEligible(event))
      .map((event) => {
        const freshness = freshnessAt(event, now, this.halfLifeDays);
        // [info-density] 信息量真正乘进主排序（0.85~1.15）：「我今年高考」压过「嗯好的」这类低信息句。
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
    // [relevance-gate] 相关性硬门槛（借鉴 Generative Agents 三因子 + MemCredit 的「相关≠有用」）：
    // 分数只反映相关性×权重，与「近期性」无关；低于 top 分一定比例的直接丢弃，
    // 避免「近期但无关」的闲聊压过真正相关的旧事实。
    const topScore = ranked[0]?.score ?? 0;
    const gate = Math.max(0, Math.min(topScore * 0.12, topScore - 0.8));
    const facts = [];
    const seen = new Set();
    for (const { index, score, excerpt } of ranked) {
      if (facts.length >= limit) break;
      if (topScore > 1 && score < gate) continue;   // 有明显强命中时，弱相关不再陪跑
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
        // 全天事件（dueHasTime=false）的 dueAt 可能带残留时刻（如 09:00），按「当天末尾」参与窗口比较，
        // 否则「七天后复查」这类到期会被 [今天00:00, 明天00:00) 的窗口缝隙漏掉。
        const end = item.dueHasTime === false ? civilDate(item.dueAt).setHours(23, 59, 59, 999) : item.dueAt;
        return item.dueAt >= minDueAt && end < maxDueAt;
      })
      .map((item) => ({ ...event, ...item })));
    due.sort((a, b) => Number(a.dueConfirmed === false) - Number(b.dueConfirmed === false)
      || a.dueAt - b.dueAt || byRecency(a, b));
    return { facts, recents, archive, due: due.slice(0, 8), events: history };
  }
  /** 版本链查询：获取某个事实的所有版本（旧版本不消失） */
  getFactVersions(chatKey, factId) {
    const key = normalizeKey(chatKey);
    return this.db.chats[key]?.facts?.[factId] || [];
  }

  /** 矛盾检测：同一事实链里有没有两个不同版本 */
  detectContradiction(chatKey, factId) {
    const versions = this.getFactVersions(chatKey, factId);
    if (versions.length <= 1) return null;
    const latest = versions[versions.length - 1];
    const previous = versions.slice(0, -1).reverse().find((version) =>
      (version.factValue ?? version.text) !== (latest.factValue ?? latest.text)
    );
    return previous ? { previous, latest, message: `这件事有两个版本：「${previous.text}」和「${latest.text}」` } : null;
  }

  // ── 防污染 ────────────────────────────────────────────────

  /** 校验 bot 自己说的话有没有被篡改 */
  verifySelf(chatKey, eventId, expectedText) {
    const key = normalizeKey(chatKey);
    const chat = this.db.chats[key];
    if (!chat) return false;
    const event = chat.events.find((e) => e.id === eventId);
    if (event?.kind !== KIND.SELF || event.text !== expectedText) return false;
    if (!event.verified) return true; // 兼容迁移前的历史原文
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
  // ── 遗忘与删除（借鉴 LinEra：删除必须穿透派生记忆）──────────
  //
  // 用户说「忘掉 X」时，只删原文不够：版本链里的 factVersion、
  // 由该事件派生的其他事件（同一 factId 链）、以及包含关键词的摘要/洞察
  // 都可能把内容再带回上下文。这里全部标 removed，并在检索端硬过滤。

  /**
   * 按关键词彻底删除相关记忆（含派生）。
   * @returns {{events:number, facts:number, insights:number, tokens:number}} 删除计数
   */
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
      // 1) 原文事件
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
      // 2) 版本链（含同链的所有版本，避免旧值残留）
      for (const [factId, versions] of Object.entries(chat.facts || {})) {
        const related = affectedFactIds.has(factId) || versions.some((version) => hit(version.text) || hit(version.factValue));
        if (!related) continue;
        for (const version of versions) {
          if (!version.removed) { version.removed = true; version.deletedAt = Date.now(); facts++; }
        }
        // 同链事件一并删除
        for (const event of chat.events) {
          if (event.factId === factId && !event.removed) {
            event.removed = true; event.archived = true; events++;
          }
        }
      }
      // 3) 派生：包含关键词的摘要/洞察/反思
      for (const event of chat.events) {
        if (event.removed) continue;
        if (event.kind === KIND.INSIGHT && hit(event.text)) { event.removed = true; event.archived = true; insights++; }
      }
      forgetLedger(chat.ledger, chat.events, hit);
      // 4) 词项索引里清掉对应 term 计数（避免检索池被污染）
      for (const term of Object.keys(chat.terms || {})) {
        if (hit(term)) delete chat.terms[term];
      }
      // 批量改过 archived 标记：重建内部索引，保证计数与事件一致。
      reindexChat(chat);
    }
    return { events, facts, insights, tokens: 0 };
  }

  /** 是否被用户显式删除（检索端用） */
  isRemoved(event) {
    return Boolean(event?.removed);
  }

  /** 获取会话统计 */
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

  /** 列出所有会话键 */
  listChats() {
    return Object.entries(this.db.chats).map(([key, chat]) => ({
      key,
      normalized: normalizeKey(key),
      eventCount: chat.meta?.eventCount || chat.events.length,
      updatedAt: chat.meta?.updatedAt || 0,
    }));
  }

  /** 清空某个会话（测试用） */
  clearChat(chatKey) {
    const key = normalizeKey(chatKey);
    delete this.db.chats[key];
  }

  /** 全量重置（测试用） */
  reset() {
    this.db = { version: 2, chats: {}, meta: { version: 2 } };
    this.flush();
  }
}

