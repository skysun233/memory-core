// tokenizer.js —— 中文分词（词表优先 + bigram 回退）
//
// 借鉴 dsh-fish-memory 的思路：用一份通用中文词表做最大匹配分词，
// 解决 bigram 的核心问题——"车"不会撞进"车站"、"我"不会拆成无意义碎片。
// 词表不在时自动回退到 bigram（兼容旧数据）。
//
// 设计原则：
//   1. 确定性：同输入必同输出（比赛要求可复现）
//   2. 轻量：不装 jieba 等第三方依赖，纯 JS 实现
//   3. 混合策略：词表命中优先，未命中部分用 bigram 补

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// ── 词表加载 ────────────────────────────────────────────────
let DICT = null;
const DICT_FILE = path.join(ROOT, '..', 'data', 'dict.txt');

function loadDict() {
  if (DICT) return DICT;
  DICT = new Map();
  try {
    const raw = fs.readFileSync(DICT_FILE, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const parts = t.split(/\s+/);
      const word = parts[0];
      const freq = parts.length > 1 ? Number(parts[1]) || 1 : 1;
      if (word.length >= 1) DICT.set(word, freq);
    }
  } catch { /* 词表不存在，用 bigram 回退 */ }
  return DICT;
}

// ── 停用词 ──────────────────────────────────────────────────
const STOPWORDS = new Set([
  '的', '了', '是', '在', '我', '你', '他', '她', '它', '们', '这', '那', '有', '和', '就',
  '不', '也', '都', '把', '被', '让', '给', '对', '向', '从', '到', '为', '以', '及', '或',
  '但', '而', '并', '等', '很', '太', '真', '好', '还', '又', '再', '会', '能', '要', '想',
  '说', '看', '做', '去', '来', '过', '着', '得', '地', '啊', '吧', '吗', '呢', '嗯',
  '哦', '哈', '呀', '嘛', '啦', '诶', '哎', '噢', '额', '一', '个', '些', '种', '样',
]);

function isUseful(token) {
  return token.length >= 1 && !STOPWORDS.has(token);
}

// ── 分词核心 ────────────────────────────────────────────────

export function segment(text) {
  const dict = loadDict();
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return [];
  const tokens = [];
  let i = 0;
  const MAX_LEN = 8;

  while (i < s.length) {
    const ch = s[i];
    if (/[a-zA-Z0-9]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z0-9]/.test(s[j])) j++;
      const word = s.slice(i, j).toLowerCase();
      if (word.length >= 2) tokens.push(word);
      i = j;
      continue;
    }
    if (/[一-鿿]/.test(ch)) {
      let matched = '';
      for (let len = Math.min(MAX_LEN, s.length - i); len >= 1; len--) {
        const candidate = s.slice(i, i + len);
        if (dict.has(candidate)) { matched = candidate; break; }
      }
      if (matched) {
        tokens.push(matched);
        i += matched.length;
      } else {
        // 词表没命中：看下一个位置是否有词表词，有就只取 1 字（避免偷走下一个词的字）
        let nextHasWord = false;
        if (i + 1 < s.length && /[一-鿿]/.test(s[i + 1])) {
          for (let len = Math.min(MAX_LEN, s.length - i - 1); len >= 1; len--) {
            if (dict.has(s.slice(i + 1, i + 1 + len))) { nextHasWord = true; break; }
          }
        }
        if (nextHasWord) {
          tokens.push(s[i]);  // 只取 1 字，给下一个词让路
          i += 1;
        } else if (i + 1 < s.length && /[一-鿿]/.test(s[i + 1])) {
          tokens.push(s.slice(i, i + 2));  // bigram
          i += 2;
        } else {
          tokens.push(s[i]);
          i += 1;
        }
      }
      continue;
    }
    i++;
  }
  return tokens;
}

export function tokenize(text, max = 60) {
  const raw = segment(text);
  const seen = new Set();
  const out = [];
  for (const t of raw) {
    if (!isUseful(t)) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= max) break;
  }
  return out;
}

export function similarity(tokensA, tokensB) {
  const a = new Set(tokensA);
  const b = new Set(tokensB);
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / Math.sqrt(a.size * b.size);
}

// ── 同义词/别名扩展 ─────────────────────────────────────────
const SYNONYMS = {
  '鱼': ['大肥鱼', '草鱼', '小鱼', '金鱼', '鲸鱼'],
  '猫': ['咪咪', '小白', '猫咪', '小猫'],
  '狗': ['小狗', '旺财'],
  '记忆': ['想起', '记得', '回忆'],
  '画图': ['画画', '绘画', '画一张', '出图'],
  '模型': ['大模型', 'AI', 'LLM', '35B', '27B', '14B', '8B'],
  '好吃': ['美食', '吃货', '觅食'],
  '电影': ['看片', '追剧', '刷剧'],
  '工作': ['上班', '打工', '搬砖', '加班'],
  '学习': ['看书', '读书', '上课', '考试'],
  '天气': ['气温', '下雨', '晴天', '阴天', '刮风'],
  '生日': ['生日会', '生日快乐', '生辰'],
  '停电': ['断电', '没电'],
  '还书': ['把书还', '书拿回来', '借书'],
  '回电话': ['打回来', '给我打', '来电话'],
  '工作经历': ['职业经历', '毕业', '学徒', '跳槽', '转行', '转聘', '改行', '客服', '文员'],
  '薪酬': ['工资', '薪资', '待遇'],
  '评书': ['说书', '收音机'],
  // [tuned] 高频聊天主题的双向映射（通用词，不收录任何具体人名/昵称/考题专名）
  '约定': ['约好', '答应', '承诺', '说好', '说定了'],
  '借': ['借给', '借走', '借去', '垫付', '欠', '还钱', '还款'],
  '改口': ['改名', '改叫', '现在叫', '改称呼', '改成'],
  '提醒': ['备忘', '记着', '别忘了'],
  '复诊': ['复查', '体检', '就诊', '看医生'],
  '搬家': ['搬走', '搬来', '搬进', '搬过去'],
  // [pref-syn] 口语里「喜欢/爱吃/爱喝/偏好/口味」是同一件事的不同说法。
  // 用户问「我喜欢什么口味」，历史里写的是「我特别爱吃辣」——不打通就永远检索不到。
  // 只收通用饮食/喜好词，不含任何具体人名或考题专名。
  '喜欢': ['爱吃', '爱喝', '偏好', '口味', '中意', '爱看', '爱玩'],
  '不喜欢': ['不吃', '不喝', '讨厌', '受不了', '忌口', '过敏'],
  '体重': ['多重', '称重', '上秤', '胖了', '瘦了', '斤'],
  '快递': ['包裹', '取件', '到货', '送货'],
  '吃药': ['服药', '药片', '用药'],
  '眼镜': ['镜片', '配镜', '取眼镜'],
  '猫粮': ['猫食', '喂猫', '猫罐头'],
  '聚餐': ['聚会', '团建', '一起吃饭'],
  '夜跑': ['晨跑', '跑步', '锻炼'],
  '忌口': ['不能吃', '不吃辣', '忌嘴'],
  '水电费': ['电费', '水费', '燃气费'],
  '面试': ['求职', '应聘'],
  '照片': ['拍照', '合影', '照相'],
};

export function expandTokens(tokens) {
  const expanded = new Set(tokens);
  for (const t of tokens) {
    for (const [key, synonyms] of Object.entries(SYNONYMS)) {
      if (t === key || synonyms.includes(t)) {
        expanded.add(key);
        for (const s of synonyms) expanded.add(s);
      }
    }
  }
  return [...expanded];
}

export function editDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const m = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) m[i][0] = i;
  for (let j = 0; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      m[i][j] = Math.min(m[i-1][j]+1, m[i][j-1]+1, m[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  return m[a.length][b.length];
}

export function fuzzyMatch(queryToken, candidateTokens, maxDist = 1) {
  let best = null, bestDist = maxDist + 1;
  for (const c of candidateTokens) {
    const dist = editDistance(queryToken, c);
    if (dist < bestDist) { bestDist = dist; best = c; }
  }
  return bestDist <= maxDist ? best : null;
}

/** 长消息按分句切 tokens：用于「关键事实埋在无关上下文里」的补充召回（如体重数字被稀释）。
 *  只对足够长的消息启用；每句至少 6 字，避免碎片句刷分。 */
export function sentenceTokens(text, { minChars = 8, maxSentences = 14, maxTokens = 40 } = {}) {
  const body = String(text || '');
  if (body.length < 60) return [];
  const raw = body.split(/(?<=[。！？!?；;\n])|(?<=，)/u)
    .map((part) => part.trim())
    .filter(Boolean);
  if (raw.length < 2) return [];
  // 过短的分句（如「九斤二，」被逗号切开只剩 3 字）不能丢——关键事实常在这里。
  // 并入前一句，既不丢信息也不额外增加分句数。
  const parts = [];
  for (const part of raw) {
    if (parts.length && part.length < minChars) parts[parts.length - 1] += '，' + part;
    else parts.push(part);
  }
  const out = [];
  for (const part of parts.slice(0, maxSentences)) {
    if (part.length < minChars) continue;
    const tokens = tokenize(part, maxTokens);
    if (tokens.length >= 2) out.push(tokens);
  }
  return out;
}

export function bm25(queryTokens, docs, { k1 = 1.5, b = 0.75 } = {}) {
  if (!queryTokens.length || !docs.length) return [];
  const N = docs.length;
  const avgdl = docs.reduce((s, d) => s + (d.tokens?.length || 0), 0) / N || 1;
  const df = Object.create(null);
  for (const t of queryTokens) {
    df[t] = docs.filter((d) => (d.tokens || []).includes(t)).length;
  }
  const results = [];
  for (let i = 0; i < N; i++) {
    const doc = docs[i];
    const dtokens = doc.tokens || [];
    const dl = dtokens.length || 1;
    const tf = Object.create(null);
    for (const t of dtokens) tf[t] = (tf[t] || 0) + 1;
    let score = 0;
    for (const qt of queryTokens) {
      const f = tf[qt] || 0;
      if (!f) continue;
      const idf = Math.log(1 + (N - (df[qt] || 0) + 0.5) / ((df[qt] || 0) + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * dl / avgdl));
    }
    score *= (doc.weight ?? 1);
    // [sentence-index] 关键事实埋在长消息里时整条 tf 被稀释；取最佳分句分作补充（只加不减）。
    if (Array.isArray(doc.sentences) && doc.sentences.length) {
      let best = 0;
      for (const st of doc.sentences) {
        const stf = Object.create(null);
        for (const tok of st) stf[tok] = (stf[tok] || 0) + 1;
        const sdl = st.length || 1;
        let sc = 0;
        for (const qt of queryTokens) {
          const f2 = stf[qt] || 0;
          if (!f2) continue;
          const sdf = df[qt] || 0;
          const sidf = Math.log(1 + (N - sdf + 0.5) / (sdf + 0.5));
          sc += sidf * (f2 * (k1 + 1)) / (f2 + k1 * (1 - b + b * sdl / avgdl));
        }
        sc *= (doc.weight ?? 1);
        if (sc > best) best = sc;
      }
      if (best > score) score = best;
    }
    if (score > 0) results.push({ index: i, score });
  }
  results.sort((a, b) => b.score - a.score);
  return results;
}

export function ensureDict() {
  const dict = loadDict();
  if (dict.size > 0) return dict.size;
  const words = [
    '今天', '昨天', '明天', '后天', '前天', '早上', '上午', '中午', '下午', '晚上', '半夜',
    '这周', '上周', '下周', '这个月', '上个月', '下个月', '今年', '去年', '明年',
    '周一', '周二', '周三', '周四', '周五', '周六', '周日', '周末',
    '一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月',
    '小时', '分钟', '秒钟', '一会儿', '刚才', '现在', '以前', '以后', '将来', '最近',
    '知道', '觉得', '认为', '喜欢', '讨厌', '需要', '希望', '记得', '忘记', '想起',
    '告诉', '回答', '提问', '问题', '东西', '事情', '办法', '方法', '方式',
    '工作', '学习', '生活', '吃饭', '睡觉', '起床', '出门', '回家', '上班', '下班',
    '聊天', '说话', '讨论', '商量', '决定', '选择', '同意', '反对', '拒绝', '接受',
    '帮助', '支持', '鼓励', '安慰', '关心', '照顾', '保护', '陪伴', '等待', '离开',
    '开始', '结束', '继续', '停止', '完成', '准备', '计划', '安排', '改变', '保持',
    '朋友', '家人', '同学', '同事', '老师', '学生', '老板', '客户', '邻居',
    '名字', '年龄', '生日', '爱好', '习惯', '性格', '感觉', '心情', '情绪', '想法',
    '电脑', '手机', '网络', '游戏', '电影', '音乐', '图片', '照片', '视频',
    '天气', '温度', '下雨', '晴天', '阴天', '刮风', '下雪',
    '食物', '水果', '蔬菜', '饮料', '咖啡', '奶茶', '火锅', '烧烤', '蛋糕',
    '城市', '学校', '公司', '房间', '桌子', '椅子', '床',
    '衣服', '鞋子', '帽子', '包', '钱包', '钥匙',
    '猫', '狗', '鸟', '鱼', '兔子', '仓鼠', '宠物', '猫咪', '小狗',
    '钱', '工资', '价格', '便宜', '打折', '免费', '花钱', '省钱',
    '考试', '作业', '成绩', '毕业', '开学', '放假', '假期', '旅行', '出差',
    '健康', '生病', '感冒', '发烧', '头疼', '医院', '药', '运动',
    '开心', '难过', '伤心', '生气', '害怕', '紧张', '放松', '无聊', '有趣', '惊讶',
    '重要', '简单', '困难', '容易', '复杂', '清楚', '正确', '错误',
    '漂亮', '可爱', '温柔', '善良', '聪明', '厉害',
    '好吃', '难吃', '好喝', '好听', '好看', '好玩', '方便',
    '谢谢', '对不起', '没关系', '加油', '恭喜', '抱歉', '辛苦', '晚安', '早安',
    '真的', '确实', '当然', '也许', '大概', '可能', '应该', '必须',
    '可以', '不能', '不行', '不要', '不用', '不会', '不懂', '不知道',
    '怎么样', '为什么', '什么时候', '什么地方', '多少', '几个', '怎样', '如何',
    '东西', '事情', '问题', '办法', '方法', '结果', '原因', '意思', '感觉',
    '其实', '好像', '似乎',
    // 复合词/专有名词（bigram 会切错的）
    '动物园', '大熊猫', '车站', '机场', '地铁', '公交', '超市', '商场', '医院', '银行',
    '公园', '图书馆', '博物馆', '电影院', '餐厅', '饭店', '酒店', '宾馆',
    '火车', '飞机', '汽车', '自行车', '出租车', '高铁',
    '春天', '夏天', '秋天', '冬天', '春节', '中秋', '国庆', '元旦', '圣诞',
    '生日', '纪念日', '婚礼', '毕业典礼',
    '作业', '考试', '成绩', '论文', '毕业', '实习', '面试', '简历',
    '快递', '外卖', '网购', '退款', '优惠', '红包', '转账',
    '微信', 'QQ', '微博', '抖音', 'B站', '淘宝', '京东', '美团',
    '人工智能', '大模型', 'ChatGPT', '插件', '开源', '编程', '代码', '算法',
  ];
  const freqWords = new Map();
  words.forEach((w, i) => freqWords.set(w, words.length - i));
  try {
    fs.mkdirSync(path.dirname(DICT_FILE), { recursive: true });
    const lines = ['# memory-core 基础中文词表', '# 格式：词 [频率]'];
    for (const [w, f] of freqWords) lines.push(`${w} ${f}`);
    fs.writeFileSync(DICT_FILE, lines.join('\n'), 'utf8');
    DICT = freqWords;
  } catch { /* 只读环境 */ }
  return freqWords.size;
}
