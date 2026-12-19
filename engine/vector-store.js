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
    this.events = new Map();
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
