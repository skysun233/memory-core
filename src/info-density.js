// info-density.js —— 一条记忆"值不值得被想起"的信息量打分（0~1）
//
// 借鉴鱼崽记忆模块（memory-unified）的 info-density 思路：
// 库里大量「好 那再来一次」「嘻嘻」这类零碎短句，和
// 「C103 放映《朝花夕誓》」在检索里平起平坐，是排序问题的根。
// 这里给每条文本算一个信息量分数，写入/检索时作为轻微加成，
// **只做小幅乘子，不改变 BM25/相关性主导的结构**。
const RE = {
  number: /[0-9０-９]+/,
  quoted: /[《「『“"][^》」』”"]{1,20}[》」』”"]/,
  latin: /[A-Za-z]{2,}/,
  speaker: /[\u4e00-\u9fa5]{2,4}(说|讲|问|提|喊|叫)/,
  promise: /(答应|约定|说好|记住|别忘了|提醒|下次|以后|不许|不能|别忘)/,
  place: /(在|去|到)([\u4e00-\u9fa5A-Za-z0-9]{2,10})(教室|楼|街|路|店|馆|厅|场|家|群|空间)/,
  timePoint: /([0-9]{1,2}[点:：][0-9]{0,2}|上午|下午|晚上|早上|中午|凌晨|周末|明天|昨天|今天|下个?月|上个?月)/,
  filler: /^[\s，。！？、~～…·—\-]*(好|嗯|哦|诶|欸|啊|呀|吧|呢|嘛|哈|嘿|嘻|呜|唔|咦|唉|喔|噢|ok|OK|好嘞|好呀|好吧|那|就|行)+[\s，。！？、~～…·—\-]*$/,
  negate: /(别|不许|不准|不能|不要|不可以|禁止|讨厌|不喜欢|受不了|免谈|再说了|纠正)/,
  subject: /(吃|喝|玩|看|唱|听|喜欢|爱吃|小鱼干|奶茶|烤串|面|饭|歌|番|电影|游戏|表情包|头像|梗)/,
  // [group-borrow] 事件/人生节点词：家长里短的群聊里，真正值得记的是这类消息，
  // 而不是「晚点回你」「我在路上」。鱼崽原版的 subject 只覆盖吃喝玩乐，中文群聊要补事件类。
  event: /(高考|中考|考试|上大学|毕业|开学|放假|结婚|订婚|离婚|生(?:孩子|病)|住院|手术|搬家|买房|装修|拆迁|退休|升职|加薪|跳槽|找工作|面试|入职|离职|出差|旅游|生日|满月|过年|春节|中秋|国庆)/,
  // 聊天里的零信息社交辞令（整句几乎只有这些）
  empty: /^(?:晚点回你|回头问问|回头说|这个我(?:回头)?查查|这个我也不清楚|我也不说|我也不懂|我在路上|我刚到家|刚吃完饭|你们定就行|收到|好的|嗯|行|哈哈|笑死|有道理|确实|在吗|吃了吗|是啊|对啊|好呀|可以|没问题|辛苦了|谢谢|不客气|我先忙了|先这样)[。！!\s]*$/,
};

export function infoDensityOf(text) {
  const s = String(text ?? '').trim();
  if (!s) return 0;
  if (RE.filler.test(s) || RE.empty.test(s)) return 0;
  let score = 0;
  if (RE.quoted.test(s)) score += 0.30;
  if (RE.number.test(s)) score += 0.28;
  if (RE.promise.test(s)) score += 0.26;
  if (RE.place.test(s)) score += 0.22;
  if (RE.timePoint.test(s)) score += 0.20;
  if (RE.speaker.test(s)) score += 0.16;
  if (RE.latin.test(s) && !/^[a-z]+$/.test(s)) score += 0.14;
  if (RE.negate.test(s)) score += 0.26;
  if (RE.subject.test(s)) score += 0.12;
  if (RE.event.test(s)) score += 0.30;
  const len = [...s].length;
  if (len >= 12 && len <= 90) score += 0.10;
  else if (len < 8) score -= 0.15;
  else if (len > 200) score -= 0.10;
  const clauses = (s.match(/[，,、；;]/g) || []).length;
  if (clauses >= 1 && clauses <= 4) score += 0.06;
  return Math.max(0, Math.min(1, score));
}

export const infoOf = infoDensityOf;
