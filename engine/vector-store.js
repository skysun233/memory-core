// engine/vector-store.js —— 事件向量索引（2.1.18Extreme）
//
// 为什么单独存一份，而不是把向量塞进 memory-core.json：
//   1. 记忆库是用户资产，向量只是派生数据；分文件坏了可以整份删掉重建，不动记忆；
//   2. memory-core.json 每次 flush 全量重写，塞进 512 维向量会让文件膨胀十倍；
//   3. 换模型时只清向量文件，不需要迁移记忆。
//
// 存储格式（data/memory-core-vectors.json）：
//   {
//     "version": 1,
//     "model": "bge-small-zh-v1.5",   // 模型变了整份失效
//     "dims": 512,
//     "quantized": "int8",             // 归一化后 int8 量化：512 维 ≈ 683 base64 字符
//     "events": { "<eventId>": "<base64 int8>" },
//     "meta": { "createdAt": 0, "updatedAt": 0, "count": 0, "modelDir": "..." }
//   }
//
// 增量：只给新事件算向量；事件被淘汰时下次保存顺手清理。
// 量化：向量已 L2 归一化，分量 ∈ [-1,1]，q = round(v*127)；
//       两个量化向量的余弦 ≈ dot(q1,q2) / (127^2)，误差 < 1e-2，对召回排序足够。

import fs from 'node:fs';
import path from 'node:path';

const VERSION = 1;
const SCALE = 127;

function readJson(file, fallback) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(file, value) {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(value), 'utf8');
  fs.renameSync(tmp, file);
}

export function quantize(vector) {
  const out = new Int8Array(vector.length);
  for (let i = 0; i < vector.length; i += 1) {
    const value = Math.max(-1, Math.min(1, Number(vector[i]) || 0));
    out[i] = Math.round(value * SCALE);
  }
  return Buffer.from(out.buffer, out.byteOffset, out.byteLength).toString('base64');
}

export function dequantize(base64) {
  const raw = Buffer.from(String(base64 || ''), 'base64');
  const out = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    const byte = raw[i];
    out[i] = (byte > 127 ? byte - 256 : byte) / SCALE;
  }
  return out;
}

/** 量化向量余弦：点积 / 127²。 */
export function quantizedCosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum / (SCALE * SCALE);
}

export class VectorIndex {
  constructor({ file, model = '', dims = 0, log = () => {} } = {}) {
    this.file = file;
    this.log = log;
    this.model = model;
    this.dims = dims;
    this.events = new Map();      // eventId -> base64 int8
    this.dirty = false;
    this.loaded = false;
    this.meta = {};
  }

  load() {
    if (this.loaded) return this;
    this.loaded = true;
    const data = readJson(this.file, null);
    if (!data || data.version !== VERSION) return this;
    if (String(data.model || '') !== String(this.model || '') || Number(data.dims) !== Number(this.dims)) {
      this.log(`[extreme] 向量索引模型不匹配（${data.model}/${data.dims} → ${this.model}/${this.dims}），重建`);
      this.events = new Map();
      this.dirty = true;
      return this;
    }
    this.events = new Map(Object.entries(data.events || {}));
    this.meta = data.meta || {};
    return this;
  }

  has(eventId) { return this.events.has(String(eventId)); }

  get(eventId) {
    const raw = this.events.get(String(eventId));
    if (!raw) return null;
    if (!this.cache) this.cache = new Map();
    let vector = this.cache.get(String(eventId));
    if (!vector) {
      vector = dequantize(raw);
      if (this.cache.size > 20000) this.cache.clear();
      this.cache.set(String(eventId), vector);
    }
    return vector;
  }

  put(eventId, vector) {
    this.events.set(String(eventId), quantize(vector));
    if (!this.cache) this.cache = new Map();
    this.cache.set(String(eventId), Float32Array.from(vector));
    this.dirty = true;
  }

  /** 清理已不存在的事件（事件被裁剪/删除后索引不该留垃圾）。 */
  prune(aliveIds) {
    const alive = aliveIds instanceof Set ? aliveIds : new Set(aliveIds || []);
    let removed = 0;
    for (const id of [...this.events.keys()]) {
      if (!alive.has(id)) { this.events.delete(id); removed += 1; }
    }
    if (removed) this.dirty = true;
    return removed;
  }

  save() {
    if (!this.dirty) return false;
    const now = Date.now();
    const meta = {
      ...this.meta,
      createdAt: this.meta.createdAt || now,
      updatedAt: now,
      count: this.events.size,
    };
    try {
      writeJsonAtomic(this.file, {
        version: VERSION,
        model: this.model,
        dims: this.dims,
        quantized: 'int8',
        events: Object.fromEntries(this.events),
        meta,
      });
      this.meta = meta;
      this.dirty = false;
      return true;
    } catch (error) {
      this.log(`[extreme] 向量索引保存失败：${error?.message ?? error}`);
      return false;
    }
  }

  stats() {
    return { count: this.events.size, model: this.model, dims: this.dims, updatedAt: this.meta.updatedAt || 0 };
  }
}
