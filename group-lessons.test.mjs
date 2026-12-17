import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryStore } from './src/store.js';
import { retrieveMemory } from './src/retrieval.js';
import { groupLessons } from './src/group-memory.js';

const sunday = new Date(2027, 0, 31, 19).getTime();
const ago = sunday - 15 * 86400000;
test('群聊教学隔周按本人和同一次教学还原，省略主题且有歧义时留空', () => {
  const store = new MemoryStore();
  const group = 'group:371';
  const lines = [
    ['a', '我教你怎么折船：先把纸对折。'], ['b', '我教你怎么折船：先拿红纸。'],
    ['a', '第二步，把两个角折进去。'], ['a', '今天午饭是油条。'],
    ['a', '我教你怎么系鞋带：先交叉。'],
  ];
  const entries = lines.map(([senderId, text], i) => ({ senderId, text, mid: i, ts: ago + 3000 * i }));
  const lessons = groupLessons(entries);
  entries.forEach((entry, turn) => store.add(group, { at: entry.ts, turn: turn + 1, who: entry.senderId, speakerId: entry.senderId, text: entry.text, groupLesson: lessons.get(entry) }));
  const recall = (text, cutoffTurn) => retrieveMemory(store, group, text, { now: sunday, cutoffTurn, speakerId: 'a' });
  assert.deepEqual(recall('上次我怎么教你的？', 4).used.map((e) => e.turn), [1, 3]);
  assert.equal(recall('上次我怎么教你的？', 5).prompt, null);
  assert.deepEqual(recall('还记得我教你的折船吗？', 5).used.map((e) => e.turn), [1, 3]);
});

test('群长期配额先保个人事实，有余量时保留同一次教学的前后步骤', () => {
  const store = new MemoryStore({ maxPerChat: 2, maxArchivedPerChat: 1, groupMemoriesPerMember: 4, groupDurableLimit: 8 });
  const group = 'group:398';
  const write = (turn, text, speakerId, groupLesson) => store.add(group, {
    at: ago + turn * 1000, turn, text, speakerId, who: speakerId, groupLesson,
  });
  const lesson = { topic: '搓绳', session: 'in:a:1' };
  write(1, '先把绳头对齐。', 'a', lesson);
  write(2, '第二步，从左往右搓。', 'a', lesson);
  write(3, '我喜欢喝青茶。', 'b');
  for (let i = 4; i < 45; i++) write(i, '围观消息' + i, 'c');
  const survived = store.eventsForChat(group, { now: sunday });
  assert.deepEqual(survived.filter((e) => e.speakerId === 'a').map((e) => e.turn), [1,2]);
  assert.ok(survived.some((e) => e.speakerId === 'b'));
});

