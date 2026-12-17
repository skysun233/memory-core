import { expandTokens, tokenize } from './tokenizer.js';

const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const sentenceSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'sentence' });
const wordPattern = /[\p{L}\p{N}]/u;
const common = new Set((
  '这个 那个 这些 那些 什么 怎么 怎么说 怎样 为什么 多少 哪个 哪些 哪天 有没有 是不是 记不清 记得 还记得 ' +
  '想起 帮我 你说 我说 觉得 知道 应该 需要 时候 东西 事情 这次 那次 上次 上回 之前 以前 当时 现在 ' +
  '今天 昨天 明天 后天 前天 最近 上周 今年 去年 明年 一下 一点 有没有 不知道 一个 一会儿 ' +
  '自己 他们 她们 我们 你们 一直 一共 总共 然后 后来 挺好 不错 觉得 我想 我去 想去 可以 能不能 ' +
  '我该 我想 这事 你说 我跟 那回 这回 那晚 不知道 知道 怎么办 帮帮我 怎么回 该怎么 这个事 到底 刚才 ' +
  '心里 有数 一共 到现在 打算 整理 统计 数量 想问 时候 现在 之前 这边 那边 觉得 想要 合适 比较 当时 反应 谁装 ' +
  '固定 资产 规格 价钱 哪里 什么样 网上 睡前 一部 翻到 合集 页面 下载 挑选 选哪 那副 请问'
).split(' '));
const grammaticalEdge = /^[我你他她它的了吗呢吧把给想要说问又都跟和是对不个就再还也这那]|[我你他她它的了吗呢吧把给想要说问又都跟和是对不个就再还也这那]$/;
const cached = new WeakMap();

function normalized(text) {
  return text.normalize('NFKC').toLocaleLowerCase('zh-CN');
}

function makeTerm(text, weight, queryText) {
  const start = queryText.indexOf(text);
  const range = { start, end: start + text.length };
  if (/^[a-z0-9]+$/.test(text)) {
    const regex = new RegExp(`(?<![a-z0-9])${text}(?![a-z0-9])`);
    return { text, weight, ...range, matches: (body) => regex.test(body) };
  }
  return { text, weight, ...range, matches: (body) => body.includes(text) };
}

function queryTerms(query) {
  const text = normalized(String(query || '').slice(0, 400))
    .replace(/([停断借还开关换])(?:过|了)([电门钱书胎])/g, '$1$2')
    .replace(/心里有数|画到一半|到现在|统计一下|整理一下|先帮我|你先帮我|我想先|免得|给我打个气|得填进去|顺序捋一下|按顺序/g, ' ')
    .replace(/(?:我想|我要|我打算)(?:在|用)[^，。！？!?]{1,10}(?:把|将)/g, ' ')
    .replace(/(?:的(?:日子|日期|时间))?(?:\s*标出来)?[，,\s]*(?:是|到底是)?(?:哪[一]?天|哪[个一]?日|几月几号)[？?。\s]*$/u, ' ')
    .replace(/(?:还记不记得|还记得|有没有|是不是|我记不清|你觉得|你说要不要|我在想怎么|你帮我|怎么算|怎么说|叫什么|什么来着|发生了什么|我该怎么回(?:他|她)?|我该怎么办|我想知道|帮我想想|我想听听你的意见|我自己都有点糊涂了|标出来|帮上什么|那条规矩|帮我写完整|记到[^，。！？!?]{1,8}里|(?:前阵子|之前|以前|上次)(?:[^，。！？!?]{0,6})(?:提过一嘴|跟我说过))/g, ' ');
  const focused = text.match(/(?:^|[。！？!?\n])\s*(?:说到|说起|聊到|回到|重点是)([^。！？!?\n]{6,120})/u)?.[1];
  const terms = new Map();
  const add = (term, weight) => {
    if (term.length < 2 || term.length > 28 || !wordPattern.test(term) || common.has(term)) return;
    if (/^[一二三四五六七八九十几多少]+(?:个|部|件|本|份|封|页|块|次)$/.test(term)) return;
    if (grammaticalEdge.test(term)) weight = Math.min(weight, .28);
    if (focused) weight *= focused.includes(term) ? 1.2 : .42;
    terms.set(term, Math.max(weight, terms.get(term) || 0));
  };
  const words = [...segmenter.segment(text)].filter((part) => part.isWordLike).map((part) => part.segment);
  for (const word of words) add(word, 1);
  for (const token of tokenize(text, 40)) add(token, .88);
  for (const [run] of text.matchAll(/\p{Script=Han}+/gu)) {
    for (let offset = 0; offset + 1 < run.length; offset++) {
      const pair = run.slice(offset, offset + 2);
      add(pair, grammaticalEdge.test(pair) ? .24 : .5);
      if (offset + 2 < run.length) {
        const triplet = run.slice(offset, offset + 3);
        add(triplet, grammaticalEdge.test(triplet) ? .4 : .76);
      }
    }
  }
  for (const token of expandTokens([...terms.keys()])) if (!terms.has(token)) add(normalized(token), .57);
  if (/毕业.*工作|工作经历|做过.*工作|职业经历/.test(query)) {
    for (const token of expandTokens(['工作经历'])) add(normalized(token), .8);
  }
  const phrase = text.trim().replace(/[？?。！!吗呢\s]+$/, '');
  if (/^[\p{L}\p{N}]{2,12}$/u.test(phrase)) add(phrase, 1.35);
  const core = new Set();
  for (const match of text.matchAll(/(?:这|那)(?:一)?(副|台|本|支|套|件|盏|辆|条|瓶)([\p{L}\p{N}]{1,12})/gu)) {
    const phrase = match[2].split(/到底|究竟|具体|后来|当时|现在|怎么|什么|[的我你他她它是，,。！？!?]/u)[0];
    const body = phrase.length === 1 ? match[1] + phrase : phrase;
    if (body.length >= 2 && body.length <= 8) {
      add(body, 1.3);
      core.add(body);
    }
  }
  for (const match of text.matchAll(/[《「“]([^》」”]{2,20})[》」”]/gu)) {
    add(match[1], 1.3);
    core.add(match[1]);
  }
  for (const term of terms.keys()) {
    if (text.includes(term + '这块') || text.includes(term + '这方面')) core.add(term);
  }
  for (const term of [...core]) {
    if ([...core].some((other) => other !== term && other.includes(term))) core.delete(term);
  }
  return [...terms].sort((a, b) => b[1] - a[1]).slice(0, 70)
    .map(([term, weight]) => ({ ...makeTerm(term, weight, text), word: words.includes(term), core: core.has(term) }));
}

function passages(event, excerptChars) {
  const saved = cached.get(event);
  if (saved?.text === event.text && saved.excerptChars === excerptChars) return saved;
  const text = event.text;
  const parts = [];
  const pushWindow = (start, end) => {
    const excerpt = text.slice(start, end).trim();
    if (!excerpt) return;
    const lead = text.slice(start, end).length - text.slice(start, end).trimStart().length;
    const s = start + lead;
    parts.push({ excerpt, normalized: normalized(excerpt), start: s, end: s + excerpt.length });
  };
  // [secom] 主题分段：长文先按段落/句子边界切成语义连贯的块，再在块内滑窗。
  // 全程只用原文下标，绝不拼接改写（否则 excerpt 与原文对不上，渲染会变成省略号）。
  if (text.length > excerptChars * 1.6) {
    const boundaries = [];
    const paragraphRe = /[^\n]+/gu;
    for (const match of text.matchAll(paragraphRe)) {
      boundaries.push([match.index, match.index + match[0].length]);
    }
    for (const [pStart, pEnd] of boundaries) {
      const length = pEnd - pStart;
      if (length <= excerptChars * 1.25) { pushWindow(pStart, pEnd); continue; }
      // 过长段落按句号切
      let cursor = pStart;
      const segment = text.slice(pStart, pEnd);
      for (const m of segment.matchAll(/[^。！？!?；;]*[。！？!?；;]?/gu)) {
        if (!m[0]) continue;
        const segStart = pStart + m.index;
        const segEnd = segStart + m[0].length;
        if (segEnd - cursor >= excerptChars * 1.25 && cursor < segStart) {
          pushWindow(cursor, segStart);
          cursor = segStart;
        }
      }
      if (cursor < pEnd) pushWindow(cursor, pEnd);
    }
  }
  if (!parts.length) {
    const size = excerptChars;
    const stride = Math.max(20, size - 35);
    for (let start = 0; start < text.length; start += stride) {
      const end = Math.min(text.length, start + size);
      pushWindow(start, end);
      if (end === text.length) break;
    }
  }
  const data = { text, excerptChars, normalized: normalized(text), parts };
  cached.set(event, data);
  return data;
}

function scorePassages(matches, parts, values, intent) {
  let best = null;
  let bestScore = 0;
  const last = parts.length - 1;
  for (const [i, part] of parts.entries()) {
    let score = 0;
    let strongest = 0;
    const covered = [];
    const ordered = [...matches].sort((a, b) => values.get(b) - values.get(a));
    for (const term of ordered) {
      if (!term.matches(part.normalized)) continue;
      const value = values.get(term);
      if (term.start >= 0 && covered.some((range) => term.start < range.end && range.start < term.end)) continue;
      if (term.start >= 0) covered.push(term);
      score += value;
      strongest = Math.max(strongest, value);
    }
    score = score * .73 + strongest * .65;
    if (intent?.test(part.excerpt)) {
      score += 10;
      if (/一共|总共|总计|合计|数过|数了|数出|统计/.test(part.excerpt)) score += 24;
    }
    if (matches.some((term) => term.core && term.matches(part.normalized))) score += 15;
    // On a tie, keep the shorter final window.
    if (score > bestScore || (score === bestScore && i === last && part.excerpt.length < best?.excerpt.length)) {
      best = part;
      bestScore = score;
    }
  }
  return { best, bestScore };
}

function queryAnchors(query, terms, counts, values, size) {
  const text = normalized(query);
  const offsets = terms.filter((term) => term.weight >= .5 && !grammaticalEdge.test(term.text)
    && counts.get(term) > 0 && counts.get(term) <= Math.max(2, size * .14))
    .map((term) => ({
      term, start: text.indexOf(term.text),
      quality: values.get(term) * (1 + Math.min(5, term.text.length - 2) * .18),
    }))
    .filter(({ start }) => start >= 0)
    .sort((a, b) => b.quality - a.quality || a.start - b.start);
  const chosen = [];
  for (const option of offsets) {
    const end = option.start + option.term.text.length;
    if (chosen.some((item) => option.start < item.end && item.start < end)) continue;
    chosen.push({ ...option, end });
    if (chosen.length === 5) break;
  }
  return chosen.map(({ term }) => term);
}

function excerptFrom(part, length) {
  const prefix = part.start > 0 ? '…' : '';
  const suffix = part.end < length ? '…' : '';
  return prefix + part.excerpt + suffix;
}

function contextualExcerpt(part, text, length) {
  if (length <= 110 || text.length <= length) return excerptFrom(part, text.length);
  // Spend spare characters on the clause that contains the match, including its attribution.
  const punctuation = /[。！？!?；;，,\n]/u;
  let start = part.start;
  let end = part.end;
  const left = Math.max(0, start - 20);
  const right = Math.min(text.length, end + 20);
  for (let offset = start; offset > left; offset--) {
    if (!punctuation.test(text[offset - 1])) continue;
    start = offset;
    break;
  }
  for (let offset = end; offset < right; offset++) {
    if (!punctuation.test(text[offset - 1])) continue;
    end = offset;
    break;
  }
  if (end - start > length + 18) return excerptFrom(part, text.length);
  return excerptFrom({ start, end, excerpt: text.slice(start, end).trim() }, text.length);
}

/** Expand a ranked match to complete source sentences while staying in the same paragraph. */
export function sentenceExcerpt(event, limit) {
  const excerpt = event.excerpt ?? event.text;
  if (event.text.length <= limit) return event.text;
  const fragment = excerpt.replace(/^…|…$/g, '');
  const start = event.text.indexOf(fragment);
  if (start < 0) return excerpt;
  const end = start + fragment.length;
  const left = event.text.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = event.text.indexOf('\n', end);
  const right = nextBreak < 0 ? event.text.length : nextBreak;
  const paragraph = event.text.slice(left, right);
  const sentences = [...sentenceSegmenter.segment(paragraph)];
  const first = sentences.findIndex(({ index, segment }) => left + index + segment.length > start);
  if (first < 0) return excerpt;
  let last = first;
  while (last + 1 < sentences.length && left + sentences[last + 1].index < end) last++;
  if (last - first >= 3) return excerpt;
  const sentenceEnd = ({ index, segment }) => index + segment.length;
  const from = sentences[first].index;
  let through = sentenceEnd(sentences[last]);
  if (through - from > limit - 2) return excerpt;
  if (last + 1 < sentences.length && last - first < 2 && sentenceEnd(sentences[last + 1]) - from <= limit - 2) {
    through = sentenceEnd(sentences[last + 1]);
  }
  return excerptFrom({ start: left + from, end: left + through, excerpt: paragraph.slice(from, through).trim() }, event.text.length);
}

/**
 * Rank passages using dictionary words, overlapping CJK substrings and
 * same-corpus document frequencies. Preserve the event as their source.
 */
export function rankPassages(query, candidates, excerptChars, { requireAnchor = false, archiveBefore } = {}) {
  const terms = queryTerms(query);
  if (!terms.length || !candidates.length) return [];
  const counts = new Map(terms.map((term) => [term, 0]));
  const matches = [];
  for (const [index, { event }] of candidates.entries()) {
    const indexed = passages(event, excerptChars > 110 && event.text.length > excerptChars ? excerptChars - 18 : excerptChars);
    const first = terms.filter((term) => term.matches(indexed.normalized));
    if (!first.length) continue;
    for (const term of first) counts.set(term, counts.get(term) + 1);
    matches.push({ index, first, indexed });
  }
  const size = candidates.length;
  const values = new Map(terms.map((term) => {
    const count = counts.get(term);
    return [term, term.weight * (term.word ? 1.35 : 1) * Math.min(5.3, Math.log1p((size - count + .5) / (count + .5)))];
  }));
  const focus = queryAnchors(query, terms, counts, values, size);
  const unit = query.match(/(?:多少|几)\s*(封|本|次|个|元|块|天|页|斤|罐|瓶|件|张|条|位|人|份|米|厘米|小时|分钟)/)?.[1];
  const intent = unit ? new RegExp(`[0-9零〇一二两三四五六七八九十百千万]+\\s*${unit}`) : null;
  const ranked = [];
  for (const { index, first, indexed } of matches) {
    const { best, bestScore } = scorePassages(first, indexed.parts, values, intent);
    if (!best) continue;
    if (requireAnchor) {
      const anchors = first.filter((term) => term.weight >= .5 && !grammaticalEdge.test(term.text)
        && counts.get(term) <= Math.max(2, size * .12) && term.matches(best.normalized));
      const connected = anchors.some((term) => term.text.length >= 3) || anchors.length >= 2;
      if (!connected) continue;
    }
    const total = first.reduce((sum, term) => sum + values.get(term), 0);
    const source = candidates[index];
    const extra = Math.min(bestScore * .5, Math.max(0, total - bestScore)) * .18;
    const anchorValues = focus.map((term) => values.get(term));
    const anchorTotal = anchorValues.reduce((sum, value) => sum + value, 0);
    const matchedAnchors = focus.filter((term) => term.matches(best.normalized))
      .reduce((sum, term) => sum + values.get(term), 0);
    const specificity = anchorTotal ? .4 + .6 * Math.sqrt(matchedAnchors / anchorTotal) : 1;
    const numeric = intent?.test(best.excerpt);
    const topical = numeric && first.some((term) => term.weight >= .5 && !grammaticalEdge.test(term.text));
    const coreMatch = first.some((term) => term.core);
    const coreWeight = terms.some((term) => term.core) ? (coreMatch ? 1.8 : .3) : 1;
    const score = (bestScore + extra) * source.weight * (topical || coreMatch ? Math.max(.85, specificity) : specificity) * coreWeight;
    const result = { index, score, excerpt: contextualExcerpt(best, indexed.text, excerptChars) };
    if (focus.length && archiveBefore != null && source.event.at < archiveBefore) {
      const anchors = focus.filter((term) => first.includes(term));
      const focused = anchors.length ? scorePassages(anchors, indexed.parts, values) : null;
      if (focused?.best) {
        result.archive = {
          score: focused.bestScore * source.weight + score * .19,
          excerpt: contextualExcerpt(focused.best, indexed.text, excerptChars),
        };
      }
    }
    ranked.push(result);
  }
  return ranked;
}
