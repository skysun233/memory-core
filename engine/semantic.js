import path from 'node:path';
import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { characterFence } from '../src/semantic-bridge.js';
import { VectorIndex } from './vector-store.js';
import { createEmbedder, cosine } from './embedding.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIMS_FALLBACK = 512;
const CAPACITY = 64;

const WARM_BATCH = 1;
const MAX_PENDING = 256;

function vectorKey(event) {
  const text = String(event?.text || '');
  return createHash('sha1').update(text).digest('hex').slice(0, 16);
}

export class SemanticService {
  constructor({ root, runtimeRoot = root, settings = {}, log = () => {} } = {}) {
    this.root = root;
    this.runtimeRoot = runtimeRoot;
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
    this.warmChecks = new Map();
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
      this.embedder = createEmbedder({ root: this.runtimeRoot, settings: this.settings, log: this.log });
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

        execArgv: [],
        workerData: {
          root: this.runtimeRoot,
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
      this.tokenizer = ready?.tokenizer ?? null;
      this.han = ready?.han ? new Set(ready.han) : null;
      if(this.tokenizer){
        const t=this.tokenizer;
        this.log(t.verified
          ? '[extreme] BGE 分词自检通过，词表 '+t.count+'，CLS 101、SEP 102 各一次，单位向量正常。已核实的兼容提示 '+t.eos+' 条结束标记、'+t.space+' 条解码前导空格。'
          : '[extreme] BGE 分词输入检查通过，当前模型或解码行为与已核实版本不同，原警告保留。');
      }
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
    this.warmChecks.clear();
    this.queryCache.clear();
  }

  #onMessage(message) {
    if (message?.type === 'embed-error') {
      this.lastError = message.error;
      return;
    }
    if (message?.type === 'warm-error') {
      for (const id of message.ids || []) { this.queued.delete(id); this.warmChecks.delete(id); }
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
        if (!this.#stillVisible(ids[i])) continue;
        this.index.put(ids[i], flat.subarray(i * this.dims, (i + 1) * this.dims));
        this.warmed += 1;
      }
      if (this.warmed && this.warmed % 512 === 0) this.index.save();
    } catch (error) {
      this.log(`[extreme] 向量回写失败：${error?.message ?? error}`);
    }
    for (const id of ids) { this.queued.delete(id); this.warmChecks.delete(id); }
    this.inflight = Math.max(0, this.inflight - ids.length);
    this.#drain();
  }

  #stillVisible(key) {
    const guard=this.warmChecks.get(key);
    if (!guard) return true;
    try { return guard()===true; } catch { return false; }
  }

  hasVector(event) {
    const key=vectorKey(event);
    return this.queued.has(key)||!!this.index?.has(key);
  }

  #drain() {
    if (!this.ready) return;
    while (this.inflight < WARM_BATCH && this.warmQueue.length) {
      const chunk = this.warmQueue.splice(0, WARM_BATCH).filter(event=>{
        const key=vectorKey(event);
        if(this.#stillVisible(key))return true;
        this.queued.delete(key);this.warmChecks.delete(key);
        return false;
      });
      const texts = chunk.map((event) => (event.text || '').slice(0, 4000));
      const ids = chunk.map((event) => vectorKey(event));
      if (!texts.length) continue;
      this.inflight += chunk.length;
      this.worker.postMessage({ type: 'warm', texts, ids });
    }
  }

  warm(events,guard) {
    if (!this.ready || !Array.isArray(events)) return 0;
    let added = 0;
    for (const event of events) {
      if (!event?.id) continue;
      const key = vectorKey(event);
      if (this.index.has(key) || this.queued.has(key)) continue;
      if (this.queued.size>=MAX_PENDING) break;
      this.queued.add(key);
      if(typeof guard==='function')this.warmChecks.set(key,guard);
      this.warmQueue.push({id:event.id,text:event.text});
      added += 1;
    }
    if (added) this.#drain();
    return added;
  }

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

  async flush(timeoutMs = 120000) {
    const startedAt = Date.now();
    while ((this.warmQueue.length || this.inflight) && Date.now() - startedAt < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    this.index.save();
    return { warmed: this.warmed, pending: this.warmQueue.length + this.inflight };
  }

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

  async embedAsync(texts) {
    return this.embedSync(texts);
  }

  // Only for explicit, already scoped requests. Recent rows can be in the
  // background queue or may have arrived before setup finished. Rank a small
  // incomplete pool in one bounded WASM batch. It never changes the persisted
  // index, never opens an alternative provider and never returns half a pool.
  explicitCandidates(events, query, limit = 48) {
    if (!this.ready || this.backend!=='wasm' || !this.index || !Array.isArray(events) ||
        !events.length || events.length>48 || typeof query!=='string' || !query.trim() ||
        query.length>128 || /[“”「」『』"‘’]/u.test(query) || Date.now()<this.retryAfter) return [];
    const fence=characterFence(query,this.han);
    const cold=[], rows=[];
    for (const event of events) {
      if (!event?.id || typeof event.text!=='string' || !event.text || (fence&&!fence(event))) return [];
      const key=vectorKey(event);
      if (this.index.has(key)) rows.push({event,vector:this.index.get(key)});
      else {
        rows.push({event,offset:cold.length+1});
        cold.push(event.text);
      }
    }
    if (!cold.length) return this.vectorCandidates(events,query,limit);
    if (cold.length>6 || cold.reduce((n,t)=>n+t.length,0)>560) {
      // Preserve the normal asynchronous catch-up for larger batches. A
      // partly ranked result must not be used for an explicit recollection.
      if (this.warmQueue.length<128) this.warm(rows.filter(r=>r.offset).slice(-16).map(r=>r.event));
      return [];
    }
    this.queryStats.calls++;
    const texts=[this.queryPrefix?this.queryPrefix+query:query,...cold];
    const scores=this.embedSync(texts,235);
    if (!scores || scores.length!==texts.length || scores.some(x=>x?.length!==this.dims)) {
      this.retryAfter=Date.now()+2000;
      return [];
    }
    this.queryStats.inferred++;
    this.noteRanking('explicitBatch',cold.length);
    const ranks=rows.map(({event,vector,offset})=>({event,score:cosine(scores[0],vector??scores[offset])}));
    if (!ranks.every(x=>Number.isFinite(x.score))) return [];
    return ranks.sort((a,b)=>b.score-a.score).slice(0,limit).map((x,rank)=>({...x,rank}));
  }

  vectorCandidates(events, query, limit = 100) {
    if (!this.ready || !Array.isArray(events) || !events.length || this.backend==='gateway') return [];
    this.queryStats.calls++;
    const ready = [], missing = [],matches=characterFence(query,this.han);
    for (const event of events) {
      if (!event?.id||matches&&!matches(event)) continue;
      const key=vectorKey(event);
      if (this.index.has(key)) ready.push({event,key});
      else if(!this.queued.has(key)) missing.push(event);
    }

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
      tokenizer: this.tokenizer ? {...this.tokenizer} : null,
      dims: this.dims,
      warmed: this.warmed,
      pending: this.warmQueue.length + this.inflight,
      vectors: this.index?.stats() || null,
    };
  }

  async stop() {
    try { this.index?.save(); } catch { }
    const worker=this.worker;
    this.worker=null;
    this.#unavailable(this.failed || 'stopped');
    try { await worker?.terminate(); } catch { }
  }
}

let singleton = null;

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
