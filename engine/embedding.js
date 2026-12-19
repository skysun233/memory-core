import fs from 'node:fs';
import path from 'node:path';

const LLAMA_MODEL_HINTS = [
  'vendor/llama/models/bge-large-zh-v1.5-q8_0.gguf',
  'vendor/llama/models/bge-large-zh-q8.gguf',
  'vendor/llama/models/bge-m3-Q8_0.gguf',
  'models/bge-large-zh-v1.5-q8_0.gguf',
  'models/model.gguf',
];
const WASM_MODEL_DIRS = ['vendor/model', 'models/bge-small-zh-v1.5', 'models'];

function existsFile(file) {
  try { return Boolean(file) && fs.statSync(file).isFile(); } catch { return false; }
}

function firstExistingFile(candidates) {
  for (const file of candidates) if (file && existsFile(file)) return file;
  return '';
}

function firstExistingDir(candidates) {
  for (const dir of candidates) {
    try { if (dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir; } catch { }
  }
  return '';
}

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export function modelInfo(modelDir) {
  const config = readJson(path.join(modelDir, 'config.json'), {}) || {};
  const name = String(config._name_or_path || path.basename(modelDir) || 'local-embedding').split('/').pop();
  const dims = Number(config.hidden_size) || 0;
  return { name, dims };
}

function findLlamaRuntime(root) {
  return firstExistingFile([
    path.join(root, 'vendor', 'llama', 'node_modules', 'node-llama-cpp', 'dist', 'index.js'),
    path.join(root, 'node_modules', 'node-llama-cpp', 'dist', 'index.js'),
  ]);
}

function findLlamaModel(root, cfg) {
  if (cfg.modelPath) {
    const custom = path.isAbsolute(cfg.modelPath) ? cfg.modelPath : path.resolve(root, cfg.modelPath);
    if (existsFile(custom)) return custom;
  }
  const hints = LLAMA_MODEL_HINTS.map((item) => path.join(root, item));
  const found = firstExistingFile(hints);
  if (found) return found;

  const dir = firstExistingDir([path.join(root, 'vendor', 'llama', 'models'), path.join(root, 'models')]);
  if (!dir) return '';
  try {
    const files = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith('.gguf')).sort();
    return files.length ? path.join(dir, files[0]) : '';
  } catch { return ''; }
}

function findWasmModelDir(root, cfg) {
  if (cfg.wasmModelDir) {
    const custom = path.isAbsolute(cfg.wasmModelDir) ? cfg.wasmModelDir : path.resolve(root, cfg.wasmModelDir);
    if (fs.existsSync(path.join(custom, 'tokenizer.json'))) return custom;
  }
  for (const dir of WASM_MODEL_DIRS.map((item) => path.join(root, item))) {
    if (fs.existsSync(path.join(dir, 'tokenizer.json'))
      && fs.existsSync(path.join(dir, 'onnx', 'model_quantized.onnx'))) return dir;
  }
  return '';
}

function hasWasmRuntime(root) {
  const bases = [path.join(root, 'vendor', 'node_modules'), path.join(root, 'node_modules')];
  return bases.some((base) => existsFile(path.join(base, 'onnxruntime-web', 'dist', 'ort.wasm.min.mjs'))
    && existsFile(path.join(base, '@huggingface', 'tokenizers', 'dist', 'tokenizers.mjs')));
}

export function createEmbedder({ root, settings = {}, log = () => {} } = {}) {
  const cfg = settings?.extreme?.embedding && typeof settings.extreme.embedding === 'object' ? settings.extreme.embedding : {};
  const mode = String(cfg.mode || (cfg.enabled === false ? 'off' : 'local')).toLowerCase();
  if (mode === 'off') return null;

  if (mode === 'gateway') {
    const baseUrl = String(process.env.OPENAI_BASE_URL || cfg.baseUrl || '').trim();
    const model = String(cfg.gatewayModel || '').trim();
    if (!baseUrl || !model) {
      log('[extreme] gateway 向量模式缺少 OPENAI_BASE_URL 或 gatewayModel，回退关闭');
      return null;
    }
    const headers = {};
    for (const [env, header] of [
      ['BENCH22_RUN', 'X-Bench-Run'], ['BENCH22_SYSTEM', 'X-Bench-System'],
      ['BENCH22_PHASE', 'X-Bench-Phase'], ['BENCH22_TAG', 'X-Bench-Tag'],
    ]) if (process.env[env]) headers[header] = process.env[env];
    return {
      backend: 'gateway',
      label: `gateway:${model}`,
      name: model,
      dimsHint: 0,
      queryPrefix: String(cfg.queryPrefix || ''),
      gateway: { baseUrl: baseUrl.replace(/\/+$/, ''), model, headers, timeoutMs: Number(cfg.timeoutMs) || 120000 },
      available: () => true,
    };
  }

  const backendPref = String(cfg.backend || 'auto').toLowerCase();
  const llamaEntry = findLlamaRuntime(root);
  const llamaModel = findLlamaModel(root, cfg);
  const wasmDir = findWasmModelDir(root, cfg);
  const wasmReady = Boolean(wasmDir) && hasWasmRuntime(root);

  if (backendPref !== 'wasm' && llamaEntry && llamaModel) {
    return {
      backend: 'llama',
      label: `llama.cpp Vulkan（${path.basename(llamaModel)}）`,
      name: path.basename(llamaModel).replace(/\.gguf$/i, ''),
      modelPath: llamaModel,
      runtimeEntry: llamaEntry,
      dimsHint: 0,
      queryPrefix: String(cfg.queryPrefix ?? '为这个句子生成表示以用于检索相关文章：'),
      available: () => true,
    };
  }

  if (backendPref === 'vulkan' && (!llamaEntry || !llamaModel)) {
    log('[extreme] 未找到 Vulkan 运行时/GGUF 模型，尝试回退 WASM');
  }

  if (wasmReady) {
    const info = modelInfo(wasmDir);
    return {
      backend: 'wasm',
      label: `onnxruntime-web（${info.name || 'local'}）`,
      name: info.name || 'bge-small-zh-v1.5',
      modelDir: wasmDir,
      dimsHint: info.dims || 512,
      queryPrefix: String(cfg.queryPrefix || ''),
      available: () => true,
    };
  }

  log('[extreme] 未找到可用的本地向量模型/运行时，向量检索关闭');
  return null;
}

export function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}
