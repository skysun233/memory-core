// engine/semantic-worker.mjs —— 语义检索的推理线程（2.1.18Extreme · Vulkan 版）
//
// 主线程通过 SharedArrayBuffer + Atomics.wait 同步等待结果：
//   control[0]: 0=等待 1=成功 2=失败
//   payload:    float32 向量区（capacity × dims）
//
// 三种后端：
//   llama —— node-llama-cpp（llama.cpp），优先 Vulkan GPU：
//            Windows/Linux 走 Vulkan（NVIDIA/AMD/Intel 通吃），macOS 走 Metal；
//            显卡初始化失败自动退 CPU（同一个构建内含 CPU 后端）。
//   wasm  —— onnxruntime-web + bge-small-zh-v1.5 q8（旧方案，作为兜底）
//   gateway —— 评测网关 /embeddings（比赛合规路径）
//
// 这里只做推理，不碰记忆库；模型路径/后端类型都在 workerData 里传进来。

import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { root, backend, runtimeEntry, modelPath, modelDir, dims: dimsHint, capacity, gpu, gpuLayers, queryPrefix = '', gateway } = workerData;
const DEFAULT_DIMS = Number(dimsHint) || 512;

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function normalize(vector, dims) {
  const out = new Float32Array(dims);
  let norm = 0;
  for (let i = 0; i < dims; i += 1) {
    const value = Number(vector?.[i]) || 0;
    out[i] = value;
    norm += value * value;
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < dims; i += 1) out[i] /= norm;
  return out;
}

// ── llama.cpp（Vulkan / Metal / CPU）─────────────────────────

async function initLlama() {
  const { getLlama } = await import(pathToFileURL(runtimeEntry).href);
  const attempts = [];
  const gpuPref = String(gpu || 'vulkan').toLowerCase();
  if (gpuPref === 'cpu') attempts.push(false);
  else {
    if (gpuPref !== 'cpu') attempts.push(gpuPref);
    attempts.push('auto', false);
  }
  let lastError = null;
  for (const gpu of attempts) {
    let llama = null;
    try {
      llama = await getLlama({ gpu, build: 'never' });
      const bge = /^bge-large-zh-v1\.5-q8_0\.gguf$/i.test(path.basename(modelPath));
      const model = await llama.loadModel({
        ...(bge ? {metadataOverrides:{tokenizer:{ggml:{bos_token_id:101,eos_token_id:102}}}} : {}),
        modelPath,
        gpuLayers: gpu === false ? 0 : (Number.isFinite(gpuLayers) ? gpuLayers : 99),
      });
      const context = await model.createEmbeddingContext({ contextSize: 512 });
      const dims = Number(model.embeddingVectorSize) || DEFAULT_DIMS;
      const devices = await llama.getGpuDeviceNames().catch(() => []);
      // BERT uses CLS and SEP. The bundled GGUF's generic BOS was PAD (0).
      // Check the runtime's actual framing rather than relying on metadata alone.
      if (bge) {
        const vocab=model.fileInfo.metadata.tokenizer.ggml.tokens;
        if (model.vocabularyType!=='wpm' || vocab[101]!=='[CLS]' || vocab[102]!=='[SEP]'
            || model.tokens.bos!==101 || model.tokens.sep!==102
            || context.calculateInputLength([101,2769,102])!==3
            || model.tokenize('我喜欢吃苹果。',false).join(',')!=='2769,1599,3614,1391,5741,3362,511') {
          throw new Error('BGE 词表或 CLS/SEP 校验失败');
        }
      }
      const embedOne = async (text) => {
        const body=String(text ?? '').normalize('NFC');
        const ids=model.tokenize(body,false,'trimLeadingSpace');
        const sum=new Float32Array(dims);
        // getEmbeddingFor rejects length >= 512, inclusive of special tokens.
        for(let i=0;i<ids.length;i+=509) {
          const input=ids.slice(i,i+509);
          if (bge) {input.unshift(101);input.push(102);}
          const vector=normalize((await context.getEmbeddingFor(input)).vector,dims);
          const weight=Math.min(509,ids.length-i);
          for(let j=0;j<dims;j++) sum[j]+=weight*vector[j];
        }
        return normalize(sum,dims);
      };
      // Initialize GPU kernels before announcing readiness. The first request
      // must have the same latency budget as subsequent interactive queries.
      const probe=await embedOne('我喜欢吃苹果。');
      if (probe.length!==dims || !(Math.abs(Math.hypot(...probe)-1)<.001)) {
        throw new Error('本地向量推理自检失败');
      }
      return {
        kind: 'llama',
        dims,
        gpu: llama.gpu,
        devices,
        async embed(texts) {
          const out = [];
          for (const text of texts) out.push(await embedOne(text));
          return out;
        },
        async dispose() {
          try { await context.dispose(); } catch { /* ignore */ }
          try { await model.dispose(); } catch { /* ignore */ }
          try { await llama.dispose(); } catch { /* ignore */ }
        },
      };
    } catch (error) {
      lastError = error;
      try { await llama?.dispose?.(); } catch { /* ignore */ }
    }
  }
  throw lastError || new Error('llama.cpp 初始化失败');
}

// ── onnxruntime-web（WASM 兜底）─────────────────────────────

async function loadWasmRuntime() {
  const candidates = [
    path.join(root, 'vendor', 'node_modules'),
    path.join(root, 'node_modules'),
  ];
  for (const base of candidates) {
    const ortFile = path.join(base, 'onnxruntime-web', 'dist', 'ort.wasm.min.mjs');
    const tokFile = path.join(base, '@huggingface', 'tokenizers', 'dist', 'tokenizers.mjs');
    if (!fs.existsSync(ortFile) || !fs.existsSync(tokFile)) continue;
    const ort = await import(pathToFileURL(ortFile).href);
    const tokenizers = await import(pathToFileURL(tokFile).href);
    return { ort, Tokenizer: tokenizers.Tokenizer, base };
  }
  throw new Error('找不到 onnxruntime-web / @huggingface/tokenizers');
}

async function initWasm() {
  const { ort, Tokenizer, base } = await loadWasmRuntime();
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = pathToFileURL(path.join(base, 'onnxruntime-web', 'dist') + path.sep).href;
  const tokenizer = new Tokenizer(
    readJson(path.join(modelDir, 'tokenizer.json')),
    readJson(path.join(modelDir, 'tokenizer_config.json'), {}) || {},
  );
  const session = await ort.InferenceSession.create(
    fs.readFileSync(path.join(modelDir, 'onnx', 'model_quantized.onnx')),
    { executionProviders: ['wasm'] },
  );
  const inputNames = new Set(session.inputNames);
  const MAX_LENGTH = 512;
  const normalizeBatch = (texts) => {
    const encoded = texts.map((text) => {
      try {
        return tokenizer.encode(String(text ?? '').slice(0, 4000), { add_special_tokens: true, return_token_type_ids: true });
      } catch {
        return { ids: [], attention_mask: [], token_type_ids: [] };
      }
    });
    const trimmed = encoded.map((item) => ({
      ids: item.ids.slice(0, MAX_LENGTH),
      mask: item.attention_mask.slice(0, MAX_LENGTH),
      types: (item.token_type_ids || item.attention_mask).slice(0, MAX_LENGTH),
    }));
    for (const item of trimmed) {
      if (!item.ids.length) { item.ids = [101, 102]; item.mask = [1, 1]; item.types = [0, 0]; }
    }
    const maxLen = Math.max(...trimmed.map((item) => item.ids.length));
    const ids = []; const mask = []; const types = [];
    for (const item of trimmed) {
      const pad = maxLen - item.ids.length;
      ids.push(...item.ids, ...Array(pad).fill(0));
      mask.push(...item.mask, ...Array(pad).fill(0));
      types.push(...item.types, ...Array(pad).fill(0));
    }
    return { ids, mask, types, shape: [trimmed.length, maxLen] };
  };
  return {
    kind: 'wasm',
    dims: Number(readJson(path.join(modelDir, 'config.json'), {})?.hidden_size) || DEFAULT_DIMS,
    gpu: 'wasm',
    devices: [],
    async embed(texts) {
      const { ids, mask, types, shape } = normalizeBatch(texts);
      const feeds = {
        input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), shape),
        attention_mask: new ort.Tensor('int64', BigInt64Array.from(mask.map(BigInt)), shape),
      };
      if (inputNames.has('token_type_ids')) {
        feeds.token_type_ids = new ort.Tensor('int64', BigInt64Array.from(types.map(BigInt)), shape);
      }
      const output = await session.run(feeds);
      const hidden = output[session.outputNames[0]];
      const data = hidden.data;
      const [n, len, d] = hidden.dims;
      const out = [];
      for (let i = 0; i < n; i += 1) {
        const vector = new Float32Array(d);
        for (let j = 0; j < len; j += 1) {
          if (!mask[i * len + j]) continue;
          const offset = (i * len + j) * d;
          for (let k = 0; k < d; k += 1) vector[k] += data[offset + k];
        }
        out.push(normalize(vector, d));
      }
      return out;
    },
    async dispose() { try { await session.release?.(); } catch { /* ignore */ } },
  };
}

// ── gateway（评测网关 /embeddings）──────────────────────────

async function initGateway() {
  const cfg = gateway || {};
  const baseUrl = String(cfg.baseUrl || '').replace(/\/+$/, '');
  const model = String(cfg.model || '');
  if (!baseUrl || !model) throw new Error('gateway 配置缺少 baseUrl/model');
  const headers = { 'Content-Type': 'application/json', ...(cfg.headers || {}) };
  const request = async (inputs) => {
    const res = await fetch(`${baseUrl}/embeddings`, {
      method: 'POST', headers,
      body: JSON.stringify({ model, input: inputs }),
      signal: AbortSignal.timeout(Number(cfg.timeoutMs) || 120000),
    });
    if (!res.ok) throw new Error(`embedding HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 160)}`);
    const body = await res.json();
    return (Array.isArray(body?.data) ? body.data.sort((a, b) => a.index - b.index) : [])
      .map((row) => Float32Array.from(row.embedding || []));
  };
  // 启动时探测一次维数（1 条短文本，成本可忽略）
  const probe = (await request(['维度探测'])).map((vector) => normalize(vector, vector.length))[0];
  const dims = probe?.length || Number(dimsHint) || 1024;
  return {
    kind: 'gateway',
    dims,
    gpu: 'gateway',
    devices: [],
    async embed(texts) {
      if (!texts.length) return [];
      const vectors = await request(texts.map((text) => String(text ?? '').slice(0, 4000)));
      return vectors.map((vector) => normalize(vector, dims));
    },
    async dispose() { /* nothing to release */ },
  };
}

// ── 生命周期 ────────────────────────────────────────────────

let engine = null;
let dims = DEFAULT_DIMS;

async function init() {
  if (backend === 'llama') engine = await initLlama();
  else if (backend === 'wasm') engine = await initWasm();
  else if (backend === 'gateway') engine = await initGateway();
  else throw new Error(`未知向量后端：${backend}`);
  dims = engine.dims || DEFAULT_DIMS;
}

function fillPayload(vectors, payload) {
  for (let i = 0; i < vectors.length; i += 1) {
    payload.set(vectors[i].subarray(0, dims), i * dims);
  }
}

parentPort.on('message', async (message) => {
  if (!message?.type) return;
  if (message.type === 'embed') {
    const { texts, control, payload } = message;
    if (!Array.isArray(texts) || texts.length > capacity) {
      Atomics.store(control, 0, 2);
      Atomics.notify(control, 0);
      return;
    }
    try {
      fillPayload(await engine.embed(texts), payload);
      Atomics.store(control, 0, 1);
    } catch (error) {
      parentPort.postMessage({ type: 'embed-error', error: String(error?.message || error) });
      Atomics.store(control, 0, 2);
    }
    Atomics.notify(control, 0);
    return;
  }
  if (message.type === 'warm') {
    // 后台批量：把向量算完回传主线程（不阻塞主线程）
    const { texts, ids } = message;
    try {
      const vectors = await engine.embed(texts.slice(0, capacity));
      const buffer = new Float32Array(vectors.length * dims);
      fillPayload(vectors, buffer);
      parentPort.postMessage({ type: 'vectors', ids: ids.slice(0, capacity), data: buffer.buffer }, [buffer.buffer]);
    } catch (error) {
      parentPort.postMessage({ type: 'warm-error', ids, error: String(error?.message || error) });
    }
  }
});

init().then(() => parentPort.postMessage({
  type: 'ready',
  backend: engine?.kind || backend,
  dims,
  gpu: engine?.gpu ?? null,
  devices: engine?.devices ?? [],
  queryPrefix,
})).catch((error) => parentPort.postMessage({ type: 'error', error: String(error?.message || error) }));
