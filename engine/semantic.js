// engine/semantic.js —— 本地语义检索服务（2.1.18Extreme · Vulkan 版）
//
// 为什么用 worker：
//   插件的检索链路是同步的（retrieveMemory 返回对象，宿主 hook 直接拼 prompt），
//   但推理是异步的。查询向量（1 条）用 Atomics.wait 同步取回，耗时取决于设备；
//   历史事件的向量则走异步后台队列（warm），不阻塞写入、不阻塞检索——
//   检索时有多少用多少，没有向量的老事件继续走 BM25。
//
// 后端选择（engine/embedding.js）：
//   llama  —— node-llama-cpp + Vulkan（N卡/A卡/i卡通吃；macOS Metal；失败退 CPU）
//   wasm   —— onnxruntime-web 兜底（旧的小模型）
//   gateway—— 评测网关税合规路径
//
// 降级：worker 起不来 / 模型缺失 / 非 Node 环境 → available() 返回 false，
//      检索层完全走原来的 BM25 规则，行为与 2.1.17Elite 一致。

import path from 'node:path';
import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VectorIndex } from './vector-store.js';
import { createEmbedder, cosine } from './embedding.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIMS_FALLBACK = 512;
const CAPACITY = 64;
// Keep interactive queries behind at most one local background inference.
const WARM_BATCH = 1;
const MAX_PENDING = 256;

/**
 * 向量索引键：按「文本内容」寻址（sha1 前 16 位）。
 * 原因：回放/bench 的事件 id 是 turn:N:user，不同人物（M01/M02）和不同次运行会撞车；
 * 而向量只取决于文本本身，内容寻址天然去重，重复句只算一次。
 */
function vectorKey(event) {
  const text = String(event?.text || '');
  return createHash('sha1').update(text).digest('hex').slice(0, 16);
}

export class SemanticService {
  constructor({ root, settings = {}, log = () => {} } = {}) {
    this.root = root;
    this.log = log;
    this.settings = settings;
    this.embedder = null;
    this.worker = null;
    this.control = null;
    this.payload = null;
    this.ready = false;
    this.failed = '';
    this.modelName = '';
    this.backend = '';
    this.gpu = '';
    this.devices = [];
    this.queryPrefix = '';
    this.dims = 0;
    this.started = false;
    this.index = null;
    this.warmQueue = [];
    this.queued = new Set();
    this.inflight = 0;
    this.warmed = 0;
    this.queryCache = new Map();
    this.retryAfter = 0;
    this.queryStats = { calls:0, inferred:0, cacheHits:0, timedOut:0 };
    this.rankingStats = {};
    this.gatewayQueue = Promise.resolve();
  }

  async start() {
    if (this.started) return this.ready;
    this.started = true;
    const cfg = this.settings?.extreme?.semantic && typeof this.settings.extreme.semantic === 'object' ? this.settings.extreme.semantic : {};
    if (cfg.enabled === false) { this.failed = 'disabled'; return false; }
    try {
      this.embedder = createEmbedder({ root: this.root, settings: this.settings, log: this.log });
      if (!this.embedder) { this.failed = 'no-embedder'; return false; }
      this.modelName = (this.embedder.name || 'local') + (this.embedder.backend === 'llama' ? ':token-v2' : '');
      this.backend = this.embedder.backend;
      this.queryPrefix = this.embedder.queryPrefix || '';
      this.dims = Number(this.embedder.dimsHint) || (this.backend === 'wasm' ? DIMS_FALLBACK : 1024);
      this.index = new VectorIndex({
        file: path.join(this.root, 'data', 'memory-core-vectors.json'),
        model: this.modelName,
        dims: this.dims,
        log: this.log,
      }).load();
      this.control = new Int32Array(new SharedArrayBuffer(4));
      this.payload = new Float32Array(new SharedArrayBuffer(this.dims * 4 * CAPACITY));
      const gpuConfig = this.settings?.extreme?.embedding?.gpu;
      this.worker = new Worker(pathToFileURL(path.join(HERE, 'semantic-worker.mjs')), {
        // 宿主/测试可能用 --input-type=module 启动主进程；worker 以文件加载，不能继承该参数。
        execArgv: [],
        workerData: {
          root: this.root,
          backend: this.backend,
          runtimeEntry: this.embedder.runtimeEntry || '',
          modelPath: this.embedder.modelPath || '',
          modelDir: this.embedder.modelDir || '',
          dims: this.dims,
          capacity: CAPACITY,
          gpu: gpuConfig == null ? 'vulkan' : gpuConfig,
          gpuLayers: this.settings?.extreme?.embedding?.gpuLayers,
          queryPrefix: this.queryPrefix,
          gateway: this.embedder.gateway || null,
        },
      });
      const worker=this.worker;
      worker.on('message', message => { if (this.worker===worker) this.#onMessage(message); });
      worker.on('error', error => {
        if (this.worker===worker) this.#unavailable(error);
      });
      worker.once('exit', code => {
        if (this.worker===worker && this.ready) this.#unavailable(new Error('worker exit '+code));
      });
      const ready = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('worker 启动超时')), 120000);
        worker.once('exit', code => { clearTimeout(timer); reject(new Error('worker exit '+code)); });
        worker.once('message', (message) => {
          if (message?.type === 'ready') {
            clearTimeout(timer);
            resolve(message);
          }
          if (message?.type === 'error') {
            clearTimeout(timer);
            reject(new Error(message.error));
          }
        });
        this.worker.once('error', (error) => { clearTimeout(timer); reject(error); });
      });
      // llama 的维数由模型决定（bge-large 是 1024，bge-small 是 512）。若与初始分配不同，
      // 重新分配缓冲区并重建索引（索引本身按 dims 失效重建）。
      if (Number(ready?.dims) && Number(ready.dims) !== this.dims) {
        this.dims = Number(ready.dims);
        this.payload = new Float32Array(new SharedArrayBuffer(this.dims * 4 * CAPACITY));
        this.index = new VectorIndex({
          file: path.join(this.root, 'data', 'memory-core-vectors.json'),
          model: this.modelName, dims: this.dims, log: this.log,
        }).load();
      }
      if (worker!==this.worker || this.failed) throw new Error(this.failed || 'worker stopped');
      this.gpu = ready?.gpu === false || ready?.gpu === 'false' ? 'cpu' : String(ready?.gpu ?? '');
      this.devices = Array.isArray(ready?.devices) ? ready.devices : [];
      this.ready = true;
      const gpuText = this.backend === 'llama'
        ? `llama.cpp ${this.gpu === 'vulkan' ? 'Vulkan' : this.gpu === 'metal' ? 'Metal' : this.gpu === 'cuda' ? 'CUDA' : 'CPU'}`
        : 'WASM';
      const deviceText = this.devices.length ? `，显卡：${this.devices.join(' / ')}` : '';
      this.log(`[extreme] 语义检索就绪：${this.modelName}（${this.dims} 维，${gpuText}${deviceText}）`);
      return true;
    } catch (error) {
      this.#unavailable(error);
      const worker=this.worker;
      this.worker=null;
      await worker?.terminate().catch(()=>{});
      this.log(`[extreme] 语义检索不可用：${this.failed}`);
      return false;
    }
  }

  available() { return this.ready; }

  #unavailable(error) {
    this.ready=false;
    this.failed=String(error?.message || error);
    this.inflight=0;
    this.warmQueue.length=0;
    this.queued.clear();
    this.queryCache.clear();
  }

  #onMessage(message) {
    if (message?.type === 'embed-error') {
      this.lastError = message.error;
      return;
    }
    if (message?.type === 'warm-error') {
      for (const id of message.ids || []) this.queued.delete(id);
      this.inflight=Math.max(0,this.inflight-(message.ids?.length || 0));
      this.lastError=message.error;
      this.#drain();
      return;
    }
    if (message?.type !== 'vectors') return;
    const { ids, data } = message;
    try {
      const flat = new Float32Array(data);
      for (let i = 0; i < ids.length; i += 1) {
        this.index.put(ids[i], flat.subarray(i * this.dims, (i + 1) * this.dims));
        this.warmed += 1;
      }
      if (this.warmed % 512 === 0) this.index.save();
    } catch (error) {
      this.log(`[extreme] 向量回写失败：${error?.message ?? error}`);
    }
    for (const id of ids) this.queued.delete(id);
    this.inflight = Math.max(0, this.inflight - ids.length);
    this.#drain();
  }

  #drain() {
    if (!this.ready) return;
    while (this.inflight < WARM_BATCH && this.warmQueue.length) {
      const chunk = this.warmQueue.splice(0, WARM_BATCH);
      const texts = chunk.map((event) => (event.text || '').slice(0, 4000));
      const ids = chunk.map((event) => vectorKey(event));
      if (!texts.length) break;
      this.inflight += chunk.length;
      this.worker.postMessage({ type: 'warm', texts, ids });
    }
  }

  /** 把事件加入后台向量队列（幂等，已索引/已排队的跳过）。 */
  warm(events) {
    if (!this.ready || !Array.isArray(events)) return 0;
    let added = 0;
    for (const event of events) {
      if (!event?.id) continue;
      const key = vectorKey(event);
      if (this.index.has(key) || this.queued.has(key)) continue;
      if (this.queued.size>=MAX_PENDING) break;
      this.queued.add(key);
      this.warmQueue.push(event);
      added += 1;
    }
    if (added) this.#drain();
    return added;
  }

  /** 同步向量化一批事件并写入索引（bench 回放用：保证检索时向量齐全）。 */
  embedNow(events) {
    if (!this.ready || !Array.isArray(events) || !events.length) return 0;
    const missing = [];
    for (const event of events) {
      if (!event?.id) continue;
      if (!this.index.has(vectorKey(event))) missing.push(event);
    }
    if (!missing.length) return 0;
    const vectors = this.embedSync(missing.map((event) => (event.text || '').slice(0, 4000)));
    if (!vectors) return 0;
    for (let i = 0; i < missing.length; i += 1) this.index.put(vectorKey(missing[i]), vectors[i]);
    return missing.length;
  }

  /** 等后台队列清空（回放/测试用；生产不调用）。 */
  async flush(timeoutMs = 120000) {
    const startedAt = Date.now();
    while ((this.warmQueue.length || this.inflight) && Date.now() - startedAt < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    this.index.save();
    return { warmed: this.warmed, pending: this.warmQueue.length + this.inflight };
  }

  /** 同步向量化查询（只用于 query 单条/少量）。gateway 模式不可同步，返回 null。 */
  embedSync(texts, timeoutMs=120000) {
    if (!this.ready) return null;
    if (this.backend === 'gateway') return null;
    const list = (Array.isArray(texts) ? texts : [texts]).map((text) => String(text ?? ''));
    const out = [];
    for (let start = 0; start < list.length; start += CAPACITY) {
      const chunk = list.slice(start, start + CAPACITY);
      Atomics.store(this.control, 0, 0);
      this.worker.postMessage({ type: 'embed', texts: chunk, control: this.control, payload: this.payload });
      const status = Atomics.wait(this.control, 0, 0, timeoutMs);
      if (status === 'timed-out') {
        // Late writes belong to this request, never reuse its buffers.
        this.queryStats.timedOut++;
        this.control = new Int32Array(new SharedArrayBuffer(4));
        this.payload = new Float32Array(new SharedArrayBuffer(this.dims * 4 * CAPACITY));
      }
      if (status === 'timed-out' || Atomics.load(this.control, 0) !== 1) {
        this.log(`[extreme] 同步向量化超时或失败${this.lastError ? `：${this.lastError}` : ''}`);
        return null;
      }
      for (let i = 0; i < chunk.length; i += 1) {
        out.push(Float32Array.from(this.payload.subarray(i * this.dims, (i + 1) * this.dims)));
      }
    }
    return out;
  }

  /** 异步向量化（供外部批量用）。非 gateway 时等同同步。 */
  async embedAsync(texts) {
    return this.embedSync(texts);
  }

  /** 向量补召回：只用已就绪的向量；没有的排进后台队列，下次可用。返回 [{event, score}]。 */
  vectorCandidates(events, query, limit = 100) {
    if (!this.ready || !Array.isArray(events) || !events.length || this.backend==='gateway') return [];
    this.queryStats.calls++;
    const ready = [], missing = [];
    for (const event of events) {
      if (!event?.id) continue;
      const key=vectorKey(event);
      if (this.index.has(key)) ready.push({event,key});
      else if(!this.queued.has(key)) missing.push(event);
    }
    // A busy group should never block the current query behind its whole archive.
    let queryVector;
    if(ready.length && Date.now()>=this.retryAfter) {
      const input=this.queryPrefix ? this.queryPrefix + query : query;
      const cacheKey=vectorKey({text:input});
      const cached=this.queryCache.get(cacheKey);
      if(cached && Date.now()-cached.at<5000) {
        queryVector=cached.vector;
        this.queryStats.cacheHits++;
      } else {
        queryVector=this.embedSync([input],450)?.[0];
        if(!queryVector) this.retryAfter=Date.now()+2000;
        if(queryVector) {
          this.queryStats.inferred++;
          if(this.queryCache.size>=12)this.queryCache.delete(this.queryCache.keys().next().value);
          this.queryCache.set(cacheKey,{at:Date.now(),vector:queryVector});
        }
      }
    }
    if (missing.length && this.warmQueue.length<128) this.warm(missing.slice(-16));
    if (!queryVector) return [];
    return ready
      .map(({event,key}) => ({ event, score: cosine(queryVector, this.index.get(key)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((item, rank) => ({ ...item, rank }));
  }

  noteRanking(path, n) {
    const key = n ? path : path + 'Cold';
    this.rankingStats[key]=(this.rankingStats[key]||0)+1;
  }

  stats() {
    return {
      ready: this.ready,
      queries: {...this.queryStats},
      rankings: {...this.rankingStats},
      failed: this.failed,
      model: this.modelName,
      backend: this.backend,
      gpu: this.gpu,
      devices: this.devices,
      dims: this.dims,
      warmed: this.warmed,
      pending: this.warmQueue.length + this.inflight,
      vectors: this.index?.stats() || null,
    };
  }

  async stop() {
    try { this.index?.save(); } catch { /* ignore */ }
    const worker=this.worker;
    this.worker=null;
    this.#unavailable(this.failed || 'stopped');
    try { await worker?.terminate(); } catch { /* ignore */ }
  }
}

let singleton = null;

/** 初始化全局语义服务（index.js setup 调用）。幂等。 */
export async function initSemantic({ root, settings = {}, log = () => {} } = {}) {
  if (singleton) return singleton;
  singleton = new SemanticService({ root, settings, log });
  await singleton.start();
  return singleton;
}

export function getSemantic() {
  return singleton && singleton.available() ? singleton : null;
}

export function semanticStats() {
  return singleton?.stats() || null;
}

export async function stopSemantic() {
  const previous = singleton;
  singleton = null;
  if (previous) await previous.stop();
}
