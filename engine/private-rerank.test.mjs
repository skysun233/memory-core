import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { createLlm } from './llm.js';
import { selectPrivateEvidence } from '../src/private-rerank.js';
import { bench } from '../index.js';

const messages = [{ role: 'user', content: '检查本地证据' }];

test('供应商忽略取消时按时回退，未结束请求有上限，释放后能恢复', async (t) => {
  const adapter = createLlm({ settings: config });
  const releases = [];
  const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(resolve => releases.push(resolve)));
  const started = performance.now();
  assert.deepEqual(await Promise.all([1, 2].map(() => adapter.chat(messages, { timeoutMs: 55, maxTokens: 64 }))), [null, null]);
  assert.ok(performance.now() - started < 700);
  assert.equal(adapter.stats().pending, 2);
  assert.equal(await adapter.chat(messages), null);
  assert.equal(fetch.mock.callCount(), 2);
  for (const release of releases) release(result('迟到的结果'));
  await new Promise(done => setImmediate(done));
  assert.equal(adapter.stats().pending, 0);
  fetch.mock.mockImplementation(async () => result('恢复'));
  assert.equal((await adapter.chat(messages, { maxTokens: 64 })).content, '恢复');
});

test('评测网关故障及缺少模型时不走其他端点，也不携带评测器专属凭证', async (t) => {
  const vars = ['OPENAI_BASE_URL', 'BENCH22_SYSTEM_MODEL', 'BENCH22_EVAL_TOKEN'];
  const previous = vars.map(key => process.env[key]);
  t.after(() => vars.forEach((key, i) => { if (previous[i] == null) delete process.env[key]; else process.env[key] = previous[i]; }));
  process.env.OPENAI_BASE_URL = 'http://gateway.invalid/v1';
  process.env.BENCH22_SYSTEM_MODEL = 'fixture';
  process.env.BENCH22_EVAL_TOKEN = 'fixture-evaluator-only';
  const adapter = createLlm({ settings: config });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    assert.equal(options.headers['X-Bench-Eval-Token'], undefined);
    assert.equal(options.headers['X-Bench-Phase'], 'retrieve');
    assert.equal(options.redirect, 'error');
    return {ok: false, status: 429};
  });
  assert.equal(await adapter.chat(messages), null);
  delete process.env.BENCH22_SYSTEM_MODEL;
  assert.equal(adapter.configured(), false);
  assert.equal(await adapter.chat(messages), null);
  assert.deepEqual(calls, ['http://gateway.invalid/v1/chat/completions']);
});

test('选中的短引用仍带回同一候选中的否定和条件', async () => {
  const text = '我没有答应恢复周五营业，得等维修结束后再议。';
  const llm = {configured: () => true, extractJson: JSON.parse, chat: async () => ({
    content: JSON.stringify({evidence:[{id: 1, quote: '答应恢复周五营业'}]}),
  })};
  const picked = await selectPrivateEvidence(llm, '上次恢复营业到底是怎么回事？', [{id: 1, text}, {id: 2, text:'另一段经历'}]);
  assert.equal(picked[0].excerpt, text);
});

const config = { llmRerankEnabled: true, extreme: { semantic: { enabled: false },
  llm: { prefer: 'direct', dailyTokenBudget: 3500, api: { baseUrl: 'http://fixture.invalid/v1', model: 'fixture' } } } };
const result = (content) => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) });

test('回放入口真实调用重排并校验原文、可见范围与 fallback', async (t) => {
  await bench.init({ settings: config });
  const source = [
    '上次游乐园停业之后我后来打电话问了负责人，他说已经恢复营业，北门先开放。',
    '上次说游乐园恢复营业只开北门的消息后来更新了，负责人说停车场暂时关着，东门也能走。',
    '游乐园重开之后出现了这条未来证据，称所有门都会关闭。',
  ];
  const time = '2026-10-08T10:00:00+08:00';
  source.forEach((user, i) => assert.equal(bench.ingest({ time, turn: i + 1, user }).ok, true));
  let calls = 0, invalid = false;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls++;
    assert(options.signal);
    const body = JSON.parse(options.body);
    const candidates = JSON.parse(body.messages.at(-1).content).candidates;
    assert.equal(candidates.some(r => r.text.includes('未来证据')), false);
    const choice = candidates.find(r => r.text.includes('停车场暂时关着'));
    assert(choice);
    return result(JSON.stringify({ evidence: [{ id: choice.id, quote: invalid ? '编造了这一条根本没有的引用' : '停车场暂时关着，东门也能走。' }] }));
  });
  const query = '还记得上次游乐园恢复营业到底是怎么回事吗？';
  const rerank = await bench.retrieveReranked(query, time, 2);
  assert.equal(rerank.reranked, true);
  assert.match(rerank.prompt, /停车场暂时关着，东门也能走/);
  assert(rerank.used_turns.every(turn => turn <= 2));
  invalid = true;
  assert.equal((await bench.retrieveReranked(query, time, 2)).prompt, bench.retrieve(query, time, 2).prompt);
  assert.equal((await bench.retrieveReranked('今天早上好呀', time, 2, { mode: 'ambient' })).rerank_considered, false);
  assert.equal(calls, 2);
});

test('并发调用提前预留输入输出用量，越额返回规则', async (t) => {
  const adapter = createLlm({ settings: { extreme: { llm: { ...config.extreme.llm, dailyTokenBudget: 85 } } } });
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const fetch = t.mock.method(globalThis, 'fetch', () => pending);
  const messages = [{ role: 'user', content: '原话测试' }];
  const first = adapter.chat(messages, { maxTokens: 50 });
  assert.equal(await adapter.chat(messages, { maxTokens: 50 }), null);
  resolve(result('确认'));
  assert.equal((await first).content, '确认');
  assert.equal(fetch.mock.callCount(), 1);
});

test('拒绝候选范围外的证据 ID', async () => {
  const json = { evidence: [{ id: 7, quote: '社区门口已经恢复施工' }] };
  const llm = { configured: () => true, chat: async () => ({ content: JSON.stringify(json) }), extractJson: JSON.parse };
  const choices = [{ id: 1, text: '社区门口已经恢复施工' }, { id: 2, text: '这只是另一段过去的事情' }];
  assert.equal(await selectPrivateEvidence(llm, '还记得那次到底怎么回事吗？', choices), null);
});

test('宿主钩子只让开启设置的疑难私聊调用重排，群聊不发送候选', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-extreme-hook-'));
  const here = fileURLToPath(new URL('..', import.meta.url));
  const copy = (name) => fs.cpSync(path.join(here, name), path.join(root, name), { recursive: true });
  for (const name of ['index.js', 'src', 'engine']) copy(name);
  fs.mkdirSync(path.join(root, 'data'));
  copy('data/dict.txt');
  const plugin = await import(pathToFileURL(path.join(root, 'index.js')).href);
  t.after(() => {
    plugin.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  });
  plugin.setup({ config: () => config, log() {} });
  const now = Date.now();
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const input = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
    assert(input.candidates.every((r) => !r.text.includes('群聊秘密')));
    return result(JSON.stringify({ evidence: [{ id: input.candidates[0].id, quote: input.candidates[0].text }] }));
  });
  const entry = (id, text) => ({ id, mid: id, senderId: '12345', senderName: '小林', text, ts: now - 1000 });
  const privateKey = 'private:12345';
  const groupKey = 'group:42';
  plugin.hooks['before-context']({ chatKey: privateKey, triggerEntries: [
    entry(1, '上次游乐园停业之后我后来打电话问了负责人，他说已经恢复营业，北门先开放。'),
    entry(2, '上次说游乐园恢复营业只开北门的消息后来更新了，负责人说停车场暂时关着，东门也能走。'),
  ] });
  plugin.hooks['before-context']({ chatKey: groupKey, triggerEntries: [entry(3, '群聊秘密：游乐园恢复营业，北门已开放。')] });
  const query = entry(4, '还记得上次游乐园恢复营业到底是怎么回事吗？');
  const messages = [{ role: 'system', content: '宿主规则' }];
  await plugin.hooks['before-llm-messages']({ chatKey: groupKey, messages, triggerEntries: [query] });
  assert.equal(fetch.mock.callCount(), 0);
  await plugin.hooks['before-llm-messages']({ chatKey: privateKey, messages, triggerEntries: [query] });
  assert.equal(fetch.mock.callCount(), 1);
  assert.match(messages[0].content, /游乐园/);
});

