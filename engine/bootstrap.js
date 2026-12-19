import {createHash} from 'node:crypto'
import fs from 'node:fs';
import path from 'node:path';
import { createInflateRaw } from 'node:zlib';
import { pipeline } from 'node:stream/promises';

const MARKERS = [
  path.join('vendor', 'llama', 'models', 'bge-large-zh-v1.5-q8_0.gguf'),
  path.join('vendor', 'llama', 'node_modules', 'node-llama-cpp', 'dist', 'index.js'),
];
const LEGACY_MARKER = path.join('vendor', 'model', 'onnx', 'model_quantized.onnx');

function readEocd(fd, size) {
  const tailSize = Math.min(size, 22 + 65536);
  const tail = Buffer.alloc(tailSize);
  fs.readSync(fd, tail, 0, tailSize, size - tailSize);
  let eocd = -1;
  for (let i = tailSize - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 zip（找不到 EOCD）');
  return {
    count: tail.readUInt16LE(eocd + 10),
    size: tail.readUInt32LE(eocd + 12),
    offset: tail.readUInt32LE(eocd + 16),
  };
}

function readZipEntries(fd, size) {
  const eocd = readEocd(fd, size);
  const dir = Buffer.alloc(eocd.size);
  fs.readSync(fd, dir, 0, eocd.size, eocd.offset);
  const entries = [];
  let offset = 0;
  for (let index = 0; index < eocd.count; index++) {
    if (dir.readUInt32LE(offset) !== 0x02014b50) throw new Error('zip 中央目录损坏');
    const method = dir.readUInt16LE(offset + 10);
    const compressedSize = dir.readUInt32LE(offset + 20);
    const uncompressedSize = dir.readUInt32LE(offset + 24);
    const nameLength = dir.readUInt16LE(offset + 28);
    const extraLength = dir.readUInt16LE(offset + 30);
    const commentLength = dir.readUInt16LE(offset + 32);
    const localOffset = dir.readUInt32LE(offset + 42);
    const name = dir.toString('utf8', offset + 46, offset + 46 + nameLength);
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function dataOffset(fd, entry) {
  const header = Buffer.alloc(30);
  fs.readSync(fd, header, 0, 30, entry.localOffset);
  if (header.readUInt32LE(0) !== 0x04034b50) throw new Error(`zip 条目损坏：${entry.name}`);
  const nameLength = header.readUInt16LE(26);
  const extraLength = header.readUInt16LE(28);
  return entry.localOffset + 30 + nameLength + extraLength;
}

async function extractEntry(fd, file, entry, dest) {
  const start = dataOffset(fd, entry);
  const end = start + entry.compressedSize - 1;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const read = entry.compressedSize > 0 ? fs.createReadStream(file, { start, end }) : null;
  if (entry.method === 0) {
    if (!read) { fs.writeFileSync(dest, Buffer.alloc(0)); return; }
    await pipeline(read, fs.createWriteStream(dest));
    return;
  }
  if (entry.method === 8) {
    await pipeline(read, createInflateRaw(), fs.createWriteStream(dest));
    return;
  }
  throw new Error(`不支持的 zip 压缩方式 ${entry.method}：${entry.name}`);
}

function markerReady(root) {
  return MARKERS.every((marker) => fs.existsSync(path.join(root, marker)));
}

export async function ensureVendor(root, { log = () => {} } = {}) {
  if (markerReady(root)) return { ok: true, reason: 'already' };
  const pack = path.join(root, 'vendor.zip');
  if (!fs.existsSync(pack)) {

    if (fs.existsSync(path.join(root, LEGACY_MARKER))) return { ok: false, reason: 'legacy-vendor-only' };
    return { ok: false, reason: 'no-pack' };
  }
  const startedAt = Date.now();
  let fd = null;
  try {
    const size = fs.statSync(pack).size;
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(pack)) hash.update(chunk);
    if (hash.digest('hex') !== '3648c5492cd895d1331a5264759d8fb49a74da7fc727de67a351d9b176ea9406') throw Error('运行库校验失败，请使用完整包中的原始 vendor.zip');
    fd = fs.openSync(pack, 'r');
    const entries = readZipEntries(fd, size);
    const vendorRoot = path.resolve(root, 'vendor');
    let files = 0;
    let bytes = 0;
    for (const entry of entries) {
      const name = entry.name.replaceAll('\\', '/');
      if (name.endsWith('/')) continue;
      const dest = path.resolve(root, name);
      if (!dest.startsWith(vendorRoot + path.sep) && dest !== vendorRoot) {
        throw new Error(`vendor.zip 含非法路径：${entry.name}`);
      }
      await extractEntry(fd, pack, entry, dest);
      files += 1;
      bytes += entry.uncompressedSize;
      if (files % 200 === 0) log(`[extreme] 正在解包本地模型：${files}/${entries.length}…`);
    }
    log(`[extreme] 首次运行解包本地模型：${files} 个文件（${(bytes / 1048576).toFixed(0)}MB）→ vendor/，用时 ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
    return { ok: true, reason: 'extracted', files };
  } catch (error) {
    log(`[extreme] vendor.zip 解包失败：${error?.message ?? error}`);
    return { ok: false, reason: String(error?.message || error) };
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch { } }
  }
}

export function vendorReady(root) {
  return markerReady(root);
}
