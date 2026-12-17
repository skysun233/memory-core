// aggregate.js —— 聚合计数（比赛 aggregate 场景）
//
// 解决问题："我说过几次想吃火锅"、"我提过几次大肥鱼"、"这个月聊了几次工作"
// 思路：搜索相关事件 → 按主题/关键词分组 → 统计次数和时间分布

import { tokenize, similarity } from './tokenizer.js';

/**
 * 统计某个话题被提及的次数
 * @param {Array} events - 事件列表
 * @param {string} topic - 话题关键词
 * @returns { count, events: [], firstAt, lastAt, timespan }
 */
export function countMentions(events, topic) {
  const topicTokens = tokenize(topic, 10);
  if (!topicTokens.length) return { count: 0, events: [], firstAt: 0, lastAt: 0, timespan: '' };

  const matching = [];
  for (const e of events) {
    if (e.archived) continue;
    const eTokens = e.tokens || tokenize(e.text, 40);
    const sim = similarity(topicTokens, eTokens);
    // 也检查文本包含
    const contains = (e.text || '').includes(topic);
    if (sim > 0.15 || contains) {
      matching.push({ ...e, _score: sim + (contains ? 0.5 : 0) });
    }
  }

  matching.sort((a, b) => a.at - b.at); // 按时间排序

  const firstAt = matching[0]?.at || 0;
  const lastAt = matching[matching.length - 1]?.at || 0;

  return {
    count: matching.length,
    events: matching,
    firstAt,
    lastAt,
    timespan: matching.length > 1 ? formatTimespan(firstAt, lastAt) : '',
  };
}

/**
 * 按话题分组统计
 * @param {Array} events - 事件列表
 * @param {Array<string>} topics - 话题列表
 * @returns { [{topic, count, firstAt, lastAt}] }
 */
export function countByTopics(events, topics) {
  return topics.map((topic) => {
    const result = countMentions(events, topic);
    return { topic, ...result };
  }).filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
}

/**
 * 自动聚类：从事件中提取高频话题
 * @param {Array} events
 * @param {number} topN
 * @returns { [{term, count, weight}] }
 */
export function topTopics(events, topN = 5) {
  const termCounts = {};
  for (const e of events) {
    if (e.archived) continue;
    for (const t of (e.tokens || [])) {
      if (t.length < 2) continue;
      if (!termCounts[t]) termCounts[t] = { count: 0, totalWeight: 0 };
      termCounts[t].count++;
      termCounts[t].totalWeight += e.weight || 1;
    }
  }
  return Object.entries(termCounts)
    .map(([term, stat]) => ({ term, count: stat.count, weight: stat.totalWeight / stat.count }))
    .filter((t) => t.count >= 2) // 至少出现 2 次
    .sort((a, b) => b.count - a.count)
    .slice(0, topN);
}

/**
 * 生成聚合答案文本
 */
export function formatAggregate(topic, result) {
  if (!result.count) return `关于「${topic}」，没找到相关记录`;

  const lines = [`关于「${topic}」，一共提到 ${result.count} 次：`];
  for (const e of result.events.slice(0, 5)) {
    const d = new Date(e.at);
    const dateStr = `${d.getMonth() + 1}月${d.getDate()}日`;
    lines.push(`· ${dateStr} ${e.who || '对方'}：${(e.text || '').slice(0, 50)}`);
  }
  if (result.count > 5) lines.push(`…还有 ${result.count - 5} 条`);

  if (result.firstAt && result.lastAt) {
    const d1 = new Date(result.firstAt);
    const d2 = new Date(result.lastAt);
    if (result.firstAt !== result.lastAt) {
      lines.push(`时间跨度：${d1.getMonth() + 1}月${d1.getDate()}日 ~ ${d2.getMonth() + 1}月${d2.getDate()}日`);
    }
  }

  return lines.join('\n');
}

function formatTimespan(ts1, ts2) {
  const days = Math.round((ts2 - ts1) / 86400000);
  if (days < 1) return '同一天';
  if (days < 30) return `${days} 天内`;
  return `${Math.round(days / 30)} 个月内`;
}

/**
 * 判断问题是否是聚合类（"几次"、"多少次"、"说过什么"）
 */
export function isAggregateQuery(question) {
  const s = String(question || '');
  return /几次|多少次|说过什么|提过什么|聊过什么|讲过什么|哪些次|一共|总共|统计|总结|概括/.test(s);
}
