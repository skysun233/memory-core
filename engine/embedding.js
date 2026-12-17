// engine/embedding.js —— 2.1.18Extreme 的本地向量引擎（Vulkan GPU 版）
//
// 设计目标：
//   1. 装好即用：模型和运行时随插件分发，不需要 API key、不需要联网；
//   2. 有显卡就用显卡：node-llama-cpp 的 Vulkan 后端在 Windows / Linux 上
//      同时支持 NVIDIA（N卡）、AMD（A卡）、Intel（I卡）—— Vulkan 是跨厂商标准；
//      macOS 用 Metal；显卡不可用时自动退回 CPU（同一个 Vulkan 构建自带 CPU 后端）；
//   3. 最后兜底：如果 Vulkan 运行时/模型缺失，退回随包的 onnxruntime-web（WASM）
//      小模型（bge-small-zh-v1.5 q8），保证任何机器上都有语义检索可用。
//
// 本文件只负责「选后端 + 描述模型位置」，真正的推理在 semantic-worker.mjs 里，
// 避免主线程和 worker 各加载一遍模型（大模型加载一次要 1~4 秒、几百 MB 内存）。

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
    try { if (dir && fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir; } catch { /* ignore */ }
  }
  return '';
}

function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

/** WASM 小模型的元信息（llama GGUF 的维数由 worker 加载后上报）。 */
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
  // 兜底：vendor/llama/models 下第一个 .gguf（方便用户自己换模型）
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

/**
 * 按配置创建 embedding 描述符。
 *
 * settings.extreme.embedding:
 *   { enabled, mode: 'local'|'gateway'|'off', backend: 'auto'|'vulkan'|'wasm',
 *     modelPath, wasmModelDir, gatewayModel, batchSize, maxLength, queryPrefix }
 *
 * 返回对象字段：
 *   backend      'llama' | 'wasm' | 'gateway'
 *   label        给日志/状态用的名字
 *   modelPath    llama 的 GGUF 路径
 *   modelDir     wasm 的模型目录
 *   queryPrefix  查询侧指令前缀（bge 系列推荐）
 *   gateway      gateway 模式的连接信息
 */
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
