import { legacyIdentity } from './legacy-identity.js';

import fs from 'node:fs';
import { MemoryStore, KIND, WEIGHT, normalizeKey } from './store.js';

export function migrateFromEmotionFeedback(sourceFile, targetFile, { log = console.log } = {}) {
  log(`[migrate] 读取旧数据：${sourceFile}`);
  const raw = JSON.parse(fs.readFileSync(sourceFile, 'utf8').replace(/^﻿/, ''));
  const oldChats = raw.chats || raw;

  const store = new MemoryStore({ file: targetFile, maxPerChat: 500, log: () => {} });
  let totalMigrated = 0;
  let totalSkipped = 0;
  const keyMapping = {};

  for (const [oldKey, chat] of Object.entries(oldChats)) {
    const newKey = normalizeKey(oldKey);
    if (oldKey !== newKey) keyMapping[oldKey] = newKey;

    const items = chat?.items || [];
    log(`[migrate] ${oldKey} → ${newKey}：${items.length} 条`);

    for (const item of items) {
      const text = String(item.text || '').trim();
      if (!text) { totalSkipped++; continue; }

      let weight = WEIGHT.NORMAL;
      if (item.weight >= 0.8 || item.tier === 'permanent') weight = WEIGHT.SCAR;
      else if (item.weight >= 0.45 || item.tier === 'long') weight = WEIGHT.IMPORTANT;
      else if (item.weight < 0.2) weight = WEIGHT.TRIVIAL;

      let kind = KIND.STATEMENT;
      if (item.who === 'self') kind = KIND.SELF;
      else if (item.kind === 'agreement' || item.dueAt) kind = KIND.AGREEMENT;
      else if (item.kind === 'positive' || item.kind === 'negative') kind = KIND.EMOTION;

      const event = store.add(newKey, {
        at: Number(item.ts) || Date.now(),
        kind,
        ...legacyIdentity(newKey,item), preserveImportedSource:true,
        who: String(item.who || ''),
        text,
        weight,
        tags: item.tags || [],
        dueAt: Number(item.dueAt) || 0,
      });

      if (event) totalMigrated++;
      else totalSkipped++;
    }
  }

  store.flush();

  log(`[migrate] 迁移完成：${totalMigrated} 条写入，${totalSkipped} 条跳过`);
  if (Object.keys(keyMapping).length) {
    log(`[migrate] 键归一化映射：`);
    for (const [old, nw] of Object.entries(keyMapping)) {
      log(`  ${old} → ${nw}`);
    }
  }

  for (const chat of store.listChats()) {
    const s = store.stats(chat.key);
    log(`  ${chat.key}：${s.total} 条（活跃 ${s.active}，归档 ${s.archived}，版本链 ${s.facts}）`);
  }

  return { totalMigrated, totalSkipped, keyMapping };
}
