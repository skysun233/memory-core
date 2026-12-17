import { temporary } from './trial-evidence.js';
import { tokenize } from './tokenizer.js';

const textKey = (text) => String(text ?? '').normalize('NFKC').trim().toLowerCase();
const uncertainty = /[?？]|(?:要是|如果|好像|可能|听说|有人说|据说|开玩笑|大概)|(?:吗|么|是不是)[。！!\s]*$/u;
const reported = /(?:[他她]说|说过|说了|转述|原话|引用)[：:]|^[「『“"【]/u;
const lessonStart = /^(?:今天|这次|以后)?(?:我来|我再|我|让我来)?(?:重新|再)?教(?:会|给)?(?:你|机器人|bot)(?:学)?(?:一下|怎么|如何)?([^：:，,。！？!?\n]{1,20})(?:[：:，,。\n]\s*([\s\S]{3,}))?$/iu;
const lessonStep = /^(?:正确(?:做法|姿势)是|口令是|记住|先|第[一二三四五六七八九十0-9]+步|然后|接着|最后|再|要先|用|把|得)[^。！？!?]{2,}/u;
const instructive = /先|再|然后|要|就|步骤|轻轻|慢慢|最后|双手|张开|伸开|打开|转动|放在|叫作|意思是/u;
const cleanTopic = (value) => value.trim().replace(/^(?:一个|个|一招)/u,'').replace(/^(?:要|该)(?:怎么|如何)|(?:的(?:方法|做法|办法|姿势)|这一招|吧)$/gu, '').trim();

/** [group-fix] QQ 昵称常带装饰符或括号别名：「ᝰMarina※」「星河示例（小杉）」。
 *  提问只会用其中一段，必须按别名匹配，否则永远解析不到成员。 */
export function groupNameMatch(query, name) {
  const full = String(name ?? '').trim();
  if (!full || full === '用户' || full === '发言人' || full === '我') return false;
  if (query.includes(full)) return true;
  const core = full.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  if (core && core !== full && query.includes(core)) return true;
  const parts = full.match(/[\p{Script=Han}A-Za-z0-9]{2,}/gu) || [];
  return parts.some((part) => part !== full && query.includes(part));
}

export function groupSourceId(entry, speakerId = String(entry?.senderId ?? '')) {
  if (entry?.mid != null) return `in:${speakerId}:${entry.mid}`;
  return entry?.id == null ? undefined : `local:${speakerId}:${entry.id}`;
}

export function groupText(entry) {
  let text = String(entry?.text ?? '').trim();
  for (const mention of Array.isArray(entry?.atNames) ? entry.atNames : []) {
    if (typeof mention === 'string' && mention.startsWith('@') && text.startsWith(mention)) text = text.slice(mention.length).trimStart();
  }
  return text;
}

// [group-noise] 纯占位消息：图片/表情/语音/拍一拍等只有宿主生成的标记，没有可记忆的文本内容。
// 只认「整条都是占位符」的形式；像「[图片] 这张拍得真好」这类带人写内容的不在此列。
const placeholderOnly = new RegExp([
  String.raw`^\[(?:图片|表情\d*|语音|视频|文件|动画表情|红包|转账|位置|链接|名片|聊天记录|收藏)\]$`,
  String.raw`^\[(?:拍一拍|小程序|音乐|视频号|游戏)\][\s\S]*$`,
  String.raw`^\[CQ:[^\]]+\]$`,
  String.raw`^拍一拍[^\n]{0,60}?拍了拍[^\n]{0,40}?$`,
].join('|'), 'u');

export function isPlaceholderOnly(text) {
  const body = String(text ?? '').trim();
  return Boolean(body) && placeholderOnly.test(body);
}

/** Keep an instruction even if an unrelated member speaks between the introduction and the steps. */
export function groupLessons(entries) {
  const pending = new Map();
  const lessons = new Map();
  for (const entry of entries) {
    const speakerId = String(entry?.senderId ?? '');
    if (!speakerId || entry.self || entry.recalled || !Number.isFinite(entry.ts)) continue;
    const text = groupText(entry);
    const prior = pending.get(speakerId);
    pending.delete(speakerId);
    if (!text || uncertainty.test(text) || reported.test(text)) continue;
    const start = text.match(lessonStart);
    if (start) {
      const topic = cleanTopic(start[1]);
      if (!topic || !/[\p{Script=Han}a-z]/iu.test(topic)) continue;
      const lesson = { topic, session: groupSourceId(entry) ?? String(entry.ts) };
      pending.set(speakerId, { lesson, at: entry.ts });
      if (start[2] && instructive.test(start[2])) lessons.set(entry, lesson);
    } else if (prior && entry.ts >= prior.at && entry.ts - prior.at <= 120000 && lessonStep.test(text)) {
      lessons.set(entry, prior.lesson);
      pending.set(speakerId, prior);
    }
  }
  return lessons;
}

export function groupPersonalFact(text, speakerName = '') {
  const raw = String(text ?? '').trim();
  // [group-borrow] 条件句里也常有确定的个人偏好（「团建要是去农家乐，我不吃辣」）。
  // 只要存在一个以「我」开头、带饮食/喜好动词的肯定子句，就不按「假设/不确定」丢弃。
  if (temporary(raw)) return null;
  const certainSelf = raw.split(/[。！!；;\n，,]/).some((part) => /^我[^。！？!?\n]{0,14}(?:吃|喝|用|看|玩|听|喜欢|讨厌|不爱)/u.test(part.trim()));
  if ((uncertainty.test(raw) && !certainSelf) || reported.test(raw)) return null;
  let line = raw.replace(/^(?:对了|也|还有|另外|顺便|跟你说(?:件(?:事|小事))?|告诉你(?:件(?:事|小事))?|我想让你记一下)[，,：:\s]*/u, '')
    .replace(/^(?:那|那我|那就|好|行|嗯)[，,]?\s*/u, '');
  // [group-fix] 长辈/角色群常用第三人称自称：「爷爷爱吃肉」「梦讨厌吵闹」。
  // 只有说话人就是这个名字时才剥掉名字按第一人称解析，避免把别人的话记到本人头上。
  const selfName = String(speakerName ?? '').trim();
  // 无主语的补充陈述（"还讨厌被从背后拍肩""湿掉的尾巴也别碰"）默认是说话人自己的补充，
  // 群里接话时极常见，不能因为省略「我」就丢掉。
  if (/^(?:还|也|都|就)?(?:讨厌|不喜欢|受不了|烦)/u.test(line)) {
    const value = line.replace(/^(?:还|也|都|就)?(?:讨厌|不喜欢|受不了|烦)(?:被)?/u, '').trim();
    if (value) return { kind: 'state', slot: `state:dislike:${textKey(value)}`, value: `讨厌${value}`, denied: true };
  }
  const bare = /^([^，。！？、；\n]{1,12}?)(?:也)?(?:别碰|不要碰|不能碰)(?:[。！!\s]*)$/u.exec(line);
  if (bare && bare[1].length >= 2) {
    return { kind: 'state', slot: `state:avoid:${textKey(bare[1])}`, value: `别碰${bare[1]}`, denied: true };
  }
  // 他人介绍（"梦的种族是猫娘"）：主语是某个群成员，不是说话人自己。
  // 只在主语不是「我/你/他/她」等代词、且明确带属性谓语时成立。
  // [relative-fact] 群聊高频：「老王女儿今年上小学一年级」「小李老婆是护士」。
  // 主语是「成员名+亲属」，谓语是「是/上/在/有/做」这类。旧清单只认喜欢/生日/负责……
  // 完全没有亲属维度，导致「问某人家里情况」永远查不到。
  const relativeSubject = /^([\p{Script=Han}A-Za-z0-9·]{1,4}?)(?:的)?(女儿|儿子|老婆|老公|媳妇|丈夫|妻子|爱人|孩子|儿子|闺女|爸|妈|父亲|母亲|哥哥|姐姐|弟弟|妹妹)/u.exec(line);
  if (relativeSubject && !/我|你|他|她|它|咱|这|那|大家|我们|你们|他们|谁|哪|什么|怎么|多少/u.test(relativeSubject[1])
    && relativeSubject[1] !== selfName) {
    return { kind: 'about', slot: `about:${textKey(relativeSubject[1] + relativeSubject[2])}`,
      value: line.trim(), denied: false, subject: relativeSubject[1], relative: relativeSubject[2] };
  }
  // [self-relative] 本人说家人情况：「我女儿今年上小学一年级」「我老婆是护士」。
  // 归属是说话人自己（family:女儿），与上面「他人介绍」区分开，检索时问「我的女儿」能取到。
  const selfRelative = /^我(?:的)?(女儿|儿子|老婆|老公|媳妇|丈夫|妻子|爱人|孩子|闺女|爸|妈|父亲|母亲|哥哥|姐姐|弟弟|妹妹)/u.exec(line);
  if (selfRelative) {
    const rest = line.slice(selfRelative[0].length).trim();
    if (rest) {
      return { kind: 'about', slot: `about:我${selfRelative[1]}`,
        value: line.trim(), denied: false, subject: selfName || '我', relative: selfRelative[1], selfFamily: true };
    }
  }
  const thirdName = /^([\p{Script=Han}A-Za-z0-9·]{1,4}?)(?:也|都|还|就|现在|以后|最近|一直|从来|平时|一向|本来|之前)?(?:的)?(喜欢|爱吃|爱喝|不吃|不喜欢|讨厌|生日|种族|身高|特长|年龄|活动时段|作息|负责|分管)/u.exec(line);
  if (thirdName && !/我|你|他|她|它|咱|这|那|大家|我们|你们|他们|可能|好像|大概|也许|或许|应该|谁|哪|什么|怎么|多少/u.test(thirdName[1])
    && thirdName[1] !== selfName) {
    return { kind: 'about', slot: `about:${textKey(thirdName[1])}`, value: line.trim(), denied: false, subject: thirdName[1] };
  }
  if (selfName && line.startsWith(selfName)) {
    const rest = line.slice(selfName.length).replace(/^[，,：:\s]+/u, '');
    if (/^(?:也|都|还|就|现在|以后|最近|一直|从来|平时|一向|本来|之前)?(?:喜欢|爱吃|爱喝|不吃|不喜欢|讨厌|生日|是|负责|分管|管|时间|一般)/u.test(rest)) line = `我${rest}`;
  }
  // [group-fix] 生日改口链：「等等，我记错了，是八月初六」「不对，是八月初六」。
  // 旧实现完全不认这种更正句，导致「二姑生日到底哪天」永远拿到最初的错值。
  const correction = /^(?:等等|不对|错了|说错|记错|更正|改口|重说)[^。！？!?\n]{0,12}?(?:是|改成|应为|其实是)\s*([^，。！？、；\n]{1,24})/u.exec(line);
  if (correction) return { kind: 'correction', slot: 'correction', value: correction[1].trim(), denied: false };
  const rename = /^(?:以后|现在|从今(?:以后|往后)?|今天起|在群里|这群里|改成|改|请|就|都|再|别|不要|不用|别再|不要再|还是|可以|麻烦){0,5}(?:叫|喊|称呼)我\s*[「“"']?([\p{Script=Han}\w·-]{1,12}?)[」”"']?(?:了|吧|就行|就好|谢谢)?[。！!\s]*$/u.exec(line);
  if (rename) return { kind: 'address', slot: 'address', value: rename[1], denied: /别|不要|不用/.test(line.slice(0, rename.index + line.indexOf('我'))) };
  const pet = /^我(?:的|家)?(猫咪?|狗狗?)(?:现在|以后)?(?:改名叫|改叫|叫做?|的名字是)\s*([^，。！？、；\n]{1,24}?)(?:了)?[。！!\s]*$/u.exec(line);
  if (pet) return { kind: 'pet', slot: pet[1].startsWith('猫') ? 'cat-name' : 'dog-name', value: pet[2] };
  // [group-fix] 真实群聊里偏好几乎不会单独成句，常见「我不吃香菜，别放」「我爱吃辣，给我单独弄一碟」。
  // 旧实现要求整句只有一个偏好分句，导致大量真实表达被丢弃；这里取首分句做解析，
  // 允许后面追加解释/请求（疑问与转述已在函数开头排除）。
  const head = line.split(/[。！!；;\n]/)[0].split(/[，,]/)[0].trim();
  // [group-borrow] 真实群聊还有两种高频形态，旧实现都抽不到：
  //   ① 前置铺垫：「说到吃，团建要是去农家乐，我不吃辣」
  //   ② 复合偏好：「我吃辣但是不吃香菜」
  // 做法：按分句找第一个以「我」开头的子句，复合句在「但是/不过/可是」处截断。
  const prefClauses = line.split(/[。！!；;\n，,]|但是|不过|可是/u).map((part) => part.trim()).filter(Boolean);
  const prefHead = prefClauses.find((part) => /^我(?:也|都|还|就)?(?:现在|以后|最近|一直|从来|平时|一向|本来|之前)?[^，。！？!?\n]{0,10}(?:改|只|最|不喜欢|喜欢|讨厌|不爱|爱|不|再也不)?(?:吃|喝|用|看|玩|听)/u.test(part)) || head;
  // 允许「我最近/我一直/我从来/我也/我都」等副词（真实表达高频）
  // [pref-degree] 真实口语几乎都会带程度副词：「我特别爱吃辣」「我超爱吃辣」「我非常喜欢」
  // 旧列表只有时间/范围副词，程度副词夹在「我」和「爱吃」之间会让整句匹配失败。
  const DEGREE = '(?:特别|超|非常|十分|极其|相当|真的|真心|巨|蛮|挺|比较|有点|稍微)';
  const pref = new RegExp(`^我(?:也|都|还|就)?(?:现在|以后|从今以后|最近|一直|从来|平时|一向|本来|之前)?${DEGREE}?(改|只|最)?(?:(不喜欢|最喜欢|喜欢|讨厌|不爱|爱|不|再也不)?(吃|喝|用|看|玩|听))[ \\t]*([^，。！？、；\\n]{1,20}?)(?:了)?[。！!\\s]*$`, 'u').exec(prefHead)
    || new RegExp(`^我(?:也|都|还|就)?(?:现在|以后|最近|一直|从来|平时|一向)?${DEGREE}?(改|只|最)?(不喜欢|喜欢|讨厌|不爱|偏好|最爱|最喜欢)()\\s*([^，。！？、；\\n]{1,20}?)(?:了)?[。！!\\s]*$`, 'u').exec(prefHead);
  // [pref-flip] 口味是会变的，真实聊天里三种反转说法极常见，旧实现一个都不认：
//   ① 「我最近开始吃香菜了」（从未吃→吃）② 「我现在能吃辣了」（不能→能）
//   ③ 「我可能不太能吃辣了，胃受不了」（能→不能，带程度副词）
// 这些如果只按字面「吃/不吃」匹配，会得到完全相反的结论——比不记住更糟。
const prefFlip = /^我(?:最近|现在|后来|这阵子|这段时间)?(?:开始|又|重新|已经)?(?:能|可以)?(?:吃|喝|接受|适应)([^，。！？、；\n]{1,16}?)(?:了|啦|咯|哦)(?:[，,。！!]|$)/u.exec(line)
  || /^我(?:可能|好像|大概|估计)?(?:不太|不怎么|不能再)?(?:能|可以)?(?:吃|喝)([^，。！？、；\n]{1,16}?)(?:了|啦)(?:[，,。！!]|$)/u.exec(line);
if (prefFlip && /开始|又|重新|已经|现在能/.test(line)) {
  return { kind: 'preference', slot: `preference:吃:${textKey(prefFlip[1])}`, domain: '吃',
    value: prefFlip[1], denied: false, replacesDomain: false, favorite: false, flipped: true };
}
if (prefFlip && /不太|不怎么|不能再|受不了|胃/.test(line)) {
  return { kind: 'preference', slot: `preference:吃:${textKey(prefFlip[1])}`, domain: '吃',
    value: prefFlip[1], denied: true, replacesDomain: false, favorite: false, flipped: true };
}
  // 无情感词的「我吃辣」也是有效偏好；只认口味/饮食类取值，避免把「我吃饭了」当成偏好。
  const bareTaste = !pref?.[2] && Boolean(pref?.[3])
    && /^(?:辣|甜|咸|酸|苦|清淡|素|海鲜|肉|香菜|葱|蒜|冰|热)/u.test(pref?.[4] || '');
  if (pref && (pref[1] || pref[2] || bareTaste)) {
    const domain = pref[3] || '喜好';
    const value = pref[4];
    return { kind: 'preference', slot: `preference:${domain}:${textKey(value)}`, domain, value,
      denied: /不|讨厌/.test(pref[2] ?? ''), replacesDomain: /改|只/.test(pref[1] ?? ''),
      favorite: /最(?:喜欢|爱)/.test(prefHead) };
  }
  // [group-fix] 真实群聊里还有三类高频事实，旧实现完全抽不到：
  //   ① 生日（"我生日是八月初五。"）② 分工职责（"我负责买菜。"）③ 吃素这类无谓语的饮食主张（"我吃素"）
  const birthday = /^我(?:的)?生日是\s*([^，。！？、；\n]{2,20})/u.exec(head);
  if (birthday) return { kind: 'profile', slot: 'birthday', value: birthday[1].trim(), denied: false };
  const duty = /^我(?:负责|分管|管)\s*([^，。！？、；\n]{1,20})/u.exec(head);
  if (duty) return { kind: 'duty', slot: `duty:${textKey(duty[1])}`, value: duty[1].trim(), denied: false };
  const diet = /^我(?:现在|以后)?(吃素|吃斋|不吃肉|素食)/u.exec(head);
  if (diet) return { kind: 'preference', slot: 'preference:吃:素', domain: '吃', value: '素', denied: false };
  // [group-fix] 常见状态/原因陈述（"我胃不好"、"我复查的是颈椎"）也是群聊里必须记住的个人事实。
  // 旧实现完全抽不到，导致"为什么不能吃辣""复查什么毛病"永远答不出。
  const health = /^我(?:是)?([^，。！？、；\n]{1,6})(不好|不舒服|有(?:点)?毛病|过敏)/u.exec(head);
  if (health) return { kind: 'state', slot: `state:${textKey(health[1] + health[2])}`, value: `${health[1]}${health[2]}`, denied: true };
  // 无主语的过敏陈述（"花生过敏"）在群聊里也常见
  const allergy = /^(?:我对)?([\p{Script=Han}]{1,8})过敏/u.exec(head);
  if (allergy) return { kind: 'state', slot: `state:${textKey(allergy[1] + '过敏')}`, value: `${allergy[1]}过敏`, denied: true };
  const reason = /^我(?:复查|检查|看)的?是\s*([^，。！？、；\n]{1,16})/u.exec(head);
  if (reason) return { kind: 'state', slot: `state:${textKey(reason[1])}`, value: reason[1].trim(), denied: false };
  return null;
}

export function isOwnGroupProfile(text) {
  const line = text.trim().replace(/^(?:(?:对了|补充一下|更正一下|说起来)[，,：:\s]*)/u, '');
  if (reported.test(line) || /(?:[他她]说|转述|转发|引用|替.{0,8}(?:说|转告))[，,：:]|^[「『“"【]/u.test(line)) return false;
  return /^我(?:的|自己(?:的)?|今年这个)?生日|^我只认(?:农历|阴历)|^(?:上班|工作|下班|非工作|周末).{0,22}(?:叫|喊|称呼)我/u.test(line);
}

export function durableGroupSlot(event) {
  // [群聊防串台] bot 事件不参与「每个成员保留 N 条」的配额竞争，也不建 durable 槽位。
  if (!event.speakerId || event.who === 'self' || event.kind === 'question') return null;
  if (event.speakerId === 'self' || event.speakerId === 'assistant') return null;
  const topic = event.groupLesson?.topic;
  if (typeof topic === 'string' && topic.trim() && topic.length <= 24) return `lesson:${textKey(topic)}`;
  const body = event.groupBody ?? event.text;
  const direct = groupPersonalFact(body, event.who);
  if (direct && direct.kind !== 'about') return direct.slot;
  if (!isOwnGroupProfile(body)) return null;
  if (event.profile?.address) return 'address';
  const birthday = event.profile?.birthday;
  if (birthday) return `birthday:${birthday.startsWith('农历') ? 'lunar' : 'solar'}`;
  return null;
}

// [relative-topic] 群聊高频问法：「老王女儿上几年级」「小李老婆做什么的」「你妈身体怎么样」。
// 旧清单完全没有亲属维度，这类问句被判为「不是个人话题」，直接进入空结果分支。
const RELATIVE_TOPIC = /(?:女儿|儿子|老婆|老公|媳妇|丈夫|妻子|爱人|孩子|闺女|爸|妈|父亲|母亲|哥哥|姐姐|弟弟|妹妹)/;
const personalTopic = new RegExp('生日|生辰|称呼|昵称|指的是|说的.{0,10}(?:是谁|指谁)|叫(?:我|他|她)?(?:什么|啥)|怎么叫|喜欢|爱(?:吃|喝|看|玩|听)|不(?:吃|喝|喜欢)|偏好|忌口|过敏|讨厌|(?:猫|狗)(?:咪|狗)?叫什么|身高|多高|特长|种族|年龄|活动时段|作息|在线|在吗|在不在|什么时候在|几点在|什么事|在忙什么|近况|怎么样|复查|检查|毛病|身体|状态|认可|表现|态度|习惯|压力|' + RELATIVE_TOPIC.source, 'u');
export const groupRecallCue = /教(?:过)?(?:你|过|给(?:你|机器人))|谁(?:说|讲|教)过|记得|想起|上(?:次|回)|以前|之前|原来|说过|提过|更正|改口/;

export function groupScope(query, events, speakerId) {
  // [group-borrow] 基准/宿主偶尔只给到「昵称式」发言人标识（Marina），而历史里的 senderId 是数字。
  // 先按真实 senderId 找；找不到时用昵称别名反查，避免「我喜欢吃什么」因为 ID 对不上而空检索。
  const rawSpeaker = String(speakerId ?? '');
  let speakerKey=rawSpeaker;
  if(rawSpeaker && !events.some(e=>e.speakerId===rawSpeaker) && !/^\d+$/u.test(rawSpeaker)){
    const matches=new Set(events.filter(e=>e.speakerId && e.who && groupNameMatch(rawSpeaker,e.who)).map(e=>e.speakerId));
    if(matches.size>1)return {ambiguous:true};
    if(matches.size===1)speakerKey=[...matches][0];
  }
  const named = new Map();
  const ids = new Map();      // 仅记录问题里提到的名字
  const allNames = new Map(); // 所有发言人 id→显示名（问「我自己」时也要拿到名字）
  for (const event of events) {
    if (event.who === 'self' || !event.speakerId) continue;
    const name = String(event.who ?? '').trim();
    // [group-fix] 真实 QQ 群记录里 bot 自己的发言用 who='我'（不是 'self'），
    // 旧逻辑把它当成一个叫「我」的成员，导致 "我喜欢吃什么" 永远解析到 id='self'，
    // 拿不到任何真实成员的事实。这里一并排除。
    if (!name || name === '用户' || name === '发言人' || name === '我') continue;
    if (!ids.has(event.speakerId)) ids.set(event.speakerId, name);
    if (!allNames.has(event.speakerId)) allNames.set(event.speakerId, name);
    // [group-fix] 昵称带装饰符/别名（「ᝰMarina※」「星河示例（小杉）」）时按别名识别，
    // 否则「Marina喜欢吃什么」永远解析不到真实 senderId，返回空结果。
    if (!groupNameMatch(query, name)) continue;
    if (!named.has(name)) named.set(name, new Set());
    named.get(name).add(event.speakerId);
  }
  const candidates = [...named].filter(([name]) => {
    const i = query.indexOf(name) >= 0 ? query.indexOf(name) : query.search(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u'));
    if (i < 0) return true; // 别名命中（如「Marina」对「ᝰMarina※」）
    const tail = query.slice(i + name.length);
    // [group-fix] 补全真实群聊常见问法：忌口 / 吃什么 / 负责什么 / 生日几号 / 在线时间 等。
    // 旧正则只覆盖「喜欢…」，导致「XX有什么忌口？」「XX吃什么？」被判为无主语、检索为空。
    return query[i - 1] === '@'
      || /^(?:已经|有没有|准备|打算)?(?:做|写|画|剪|编|修).{1,14}(?:了吗|没有|了没|没)[?？。]*$/u.test(tail)
      // [say-tail] 「老王说聚餐什么时候」「小李说明天几点到」是最常见的群聊点名问法。
// 结构是「说 + 话题 + 疑问词」，话题词长度不定（聚餐/明天的活动/那个事）。
// 旧正则要求疑问词紧跟在「说」后面，中间一旦有话题就直接落空，退化成全群检索。
      || /^(?:\s|的|那个|这个|那件|这件){0,3}(?:(?:说|讲|提|聊|认为|觉得|定|约|答应)(?:的|过|了)?)?[^。！？!?]{0,10}?(?:什么时候|几点|哪天|几号|多少|怎么|什么|啥|哪些|是不是|有没有|去不去|要不要)/u.test(tail)
      || /^(?:\s|的|那个|这个|那件|这件){0,3}(?:今年|去年|最近|现在|平时|一般)?(?:有(?:什么|啥|哪些)?|是(?:什么|啥)?|在(?:哪|什么))?[ \t]*(?:喜欢|爱吃|爱喝|吃什么|吃啥|忌口|偏好|不爱吃|不吃|不喜欢|生日|生辰|称呼|昵称|想被|叫什么|怎么称呼|负责|分工|分管|在线|在吗|在不在|白天|晚上|平时|身高|多高|特长|种族|年龄|几岁|活动|作息|时段|近况|讨厌|过敏|家的?|女儿|儿子|老婆|老公|媳妇|丈夫|妻子|爱人|孩子|闺女|家里|家属|认可|表现|态度|习惯|压力|说的|说过|之前|以前|上次|上回|教|提过|一开始|最初|原来|之前说|上次说|改口|更正|先说)/u.test(tail)
      || /该怎么称呼|怎么叫|叫.{0,2}$/u.test(query.slice(Math.max(0, i - 8), i));
  }).filter(([name], _, list) => !list.some(([longer]) => longer !== name && longer.includes(name)
    && query.indexOf(longer) <= query.indexOf(name) && query.indexOf(longer) + longer.length >= query.indexOf(name) + name.length));
  const explicitIds = new Set(candidates.flatMap(([, owners]) => [...owners]));
  if (explicitIds.size > 1) return { ambiguous: true };
  const namedId = [...explicitIds][0];
  const own = /我(?:自己(?:的)?|的|家|之前|以前|刚才|昨天|今天|上(?:次|回|周)|(?:一|1)周前|说过|教过|提过|教你|(?:最|更)?喜欢|不喜欢|爱吃|爱喝|不吃|过敏|讨厌|生日|叫(?:什么|啥))|我有什么(?:忌口|喜好|偏好)|我(?:是|有)(?:什么|啥)|我(?:一般)?什么时候在|我(?:在|是)哪|(?:喊|叫|称呼)我/u.test(query);
  const id = namedId || (own ? speakerKey : undefined);
  // 「二姑一开始说的是哪天」这类历史追问没有「生日」二字，但主语点名 + 改口线索，按个人资料处理。
  const personal = personalTopic.test(query) || (namedId && /一开始|最初|原来|之前说|上次说|改口|更正|先说|为什么|原因/.test(query));
  // [group-fix] 旧逻辑把 group 只定义为「群里/大家/谁说」这类显式词；
  // 像「谁负责买菜？」「聚餐几点？」这类没有主语的问题会被当成"问发言人自己"，
  // 于是只搜当前发言人的记录，群共享信息永远查不到。
  // 新逻辑：没有点名任何成员、且不是「我…」时，按全群检索。
  const group = /本群|我们群|咱们群|群里|大家|谁(?:说|讲|教)过|哪位(?:说|讲|教)/u.test(query)
    || (!namedId && !/我(?:自己|的|家|们)?|咱/u.test(query));
  return { id, own, personal, group, ambiguous: own && !speakerKey && !namedId, name: id && (ids.get(id) || allNames.get(id)), targets: candidates.map(([name]) => name) };
}

const genericTopic = /^(?:你好|早上好|晚上好|刚才|昨天|今天|明天|我们|咱们|之前|以前|上次|上回|记得|还记得|说过|说的|说过的|记住|事情|这个|那个|什么|怎么|怎么办|话题|问题|大家|本群|群里|知道|讨论|提过|名字|称呼|喜欢|昵称|提醒|安排|真是|有点|应该|这样|一样|回复|消息|回答|现在|那时候|为什么|的事|是不是|有没有)$/u;
const wordSegmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });

export function groupTopicMatch(query, excerpt, names, { exact = false, soft = false } = {}) {
  // [group-fix] 真实群聊里「项目B」和「项目 B」并存，空格不能当作不同词。
  const normalized = textKey(query).replace(/\s+/g, '');
  const body = textKey(excerpt).replace(/\s+/g, '');
  const remaining = names.reduce((value, name) => value.replaceAll(textKey(name), ' '), normalized);
  const quoted = [...remaining.matchAll(/[「『“"《]([^」』”"》]{2,28})[」』”"》]/gu)].map(([, value]) => value);
  if (quoted.some((token) => !genericTopic.test(token) && body.includes(token))) return true;
  // [group-fix] 信息型问句（几点/在哪儿/群规是什么/谁负责）在真实群聊里极常见，
  // 但它们的内容词往往不在原文里（"聚餐在哪儿" vs "地方定在城东饺子馆"）。
  // 对这类问句用「同话题+同场景」判定：问题与原文共享任一场景词即算相关。
  // [group-borrow] 补「为什么/为了什么」类：答案是解释句，旧判据不认这类问句，整题直接空检索。
  const infoQuestion = /几点|几号|哪一天|哪天|哪(?:个|些|位|里|儿|天)|什么时候|在哪儿|哪儿|哪(?:了|去)|谁(?:先|最|第一个|最早)?(?:说|定|去|来|负责|开车|带|传|辟谣|澄清|否认|提)|怎么算|怎么规定|规定|安排|流程|规矩|要求|是什么|有什么|什么事|干什么|干嘛|为什么|为啥|为了什么|因为什么|多少|怎么办|要不要|用不用|需不需要|定了|定下来|最后|到底|去不去|有没有|是不是|能不能|算不算|几次|多少次|几回|吗[。！？?\s]*$/u.test(query);
  if (infoQuestion) {
    const scene = ['聚餐','聚会','吃饭','团建','开会','会议','会议室','集合','群规','群公告','群文件','规矩','分工','生日','照顾','照片','蘸料','报修','报销','模板','禁言','提醒','拆迁','订婚','春节','预算','刷屏','相册','发图'];
    const sharedScene = scene.filter((word) => remaining.includes(word) || body.includes(word));
    if (sharedScene.some((word) => remaining.includes(word) && body.includes(word))) return true;
    // 「群规是什么」这类问句：问题词是"群规"，原文是"群公告/禁言"——用概念映射兜底
    const concept = [
      [/群规|群公告|规矩|规定/u, /群公告|禁言|禁发|规定|规矩|统一发|别刷屏/u],
      [/在哪儿|地点|哪里/u, /定在|地点|老地方|饺子馆|农家乐|停车场|厨房|大坝|城西|老宅|宿舍/u],
      [/几点|什么时候|时间/u, /\d{1,2}\s*[点:：]|点半|中午|上午|下午|晚上|早上|凌晨|就\d/u],
      [/费用|多少钱|怎么算|一人多少|多少/u, /AA|先垫|费用|钱|三十|一百|元/u],
      [/迟到|怎么办|怎么处理/u, /洗碗|负责|规定|罚/u],
      [/带伞|要不要带|需要带/u, /晴天|下雨|不用|要带|预报/u],
      [/谁(?:开车|带|负责)/u, /我开|我带|我负责|SUV/u],
      // 「改到哪了 / 换到哪」：回答常只写「改到 305」或「305 就 305」，需按改动动词+地点/编号匹配
      [/改到|改在|搬到|换到|换去/u, /改到|改在|搬到|换到|就\s*\d|[0-9]{2,4}\s*(?:室|楼|号)?/u],
      // 「最后定了吗 / 定了没」：回答常是「先别…」「等…再说」「没定」
      [/定了吗|定了没|定下来|最后|到底/u, /没定|先别|等.{0,8}(?:再说|忙完)|再说|先记着|定了|就定/u],
      // 是否存在/真假类（拆迁/订婚/谣言）
      [/要拆|拆迁|拆吗|订婚|结婚|是真的吗|真的假的/u, /拆|订婚|结婚|没.{0,4}(?:通知|定)|别乱传|别乱说|听说|谣言/u],
      // 消息来源与辟谣：问「谁传的」→ 邻居/听说；问「谁辟谣」→ 没收到正式通知/别乱传/等正式文件
      [/谁传|传的|哪儿来的消息|哪来的消息|听谁说的/u, /邻居|听说|转述|群里说|同事说/u],
      [/辟谣|澄清|谁否认|谁说不|谁核实/u, /没收到|正式通知|别乱传|等正式文件|听说归听说/u],
      // 活动日期落在哪天：回答常只说「改初二」不再重复活动名
      [/哪一天|哪天|几号|什么日子/u, /改(?:到)?[初正][一二三四五六七八九十]|就[初正][一二三四五六七八九十]|改到周[一二三四五六日天]|定在周[一二三四五六日天]/u],
      // 次数类（改了几次/说过几次）
      [/几次|多少次|几回/u, /两次|三次|一次|两回|三回|改了几次|改两次|改一次/u],
      // 是非类（算不算/能不能/要不要）：回答常是「不算/不能/不用」+ 具体范围
      [/算不算|能不能|可不可以|要不要|用不用|需不需要|行不行/u, /不算|不能|不可以|不用|不需要|不行|可以|算|能/u],
      // 规则边界（表情包/长图/大图）
      [/表情包|长图|大图|刷屏/u, /表情包|长图|大图|刷屏/u],
      // 病痛/复查（问毛病→答具体部位）
      [/什么毛病|复查|检查|哪儿不舒服|身体/u, /颈椎|腰|胃|复查|检查|不舒服|过敏/u],
      // 「谁说要改到…/谁定的」：决定句通常是「行，那就改…」这种短句
      [/谁(?:说|定|提|决定)/u, /行[，,]?那就|那就|就按|我定|我说了算|定了|就[这那]/u],
    ];
    if (concept.some(([q, a]) => q.test(query) && a.test(body))) return true;
  }
  // [group-fix] 编号代号（项目B/方案A/会议室305）在分词里会被拆开，单独按「同代号」判相关。
  const codes = [...remaining.matchAll(/([\p{Script=Han}]{1,4})\s*([A-Za-z]|\d{2,4})/gu)].map(([, prefix, code]) => `${prefix}${code}`.toLowerCase());
  if (codes.some((code) => body.includes(code))) return true;
  const words = [...wordSegmenter.segment(remaining)].filter((part) => part.isWordLike).map((part) => part.segment);
  const terms = [...new Set([...words, ...tokenize(remaining, 30)])].filter((word) => word.length >= 2 && !genericTopic.test(word)
    && !/^[我你他她它这那的了吗呢吧过说给想要做问叫再还]/u.test(word) && !/[了吗呢吧的过]$/u.test(word));
  if (terms.some((term) => term.length >= 4 && body.includes(term))) return true;
  // [group-fix] 群共享信息（分工/安排/群规）的问题往往是「谁负责买菜」这种，
  // 实词只有「负责」「买菜」两个，旧逻辑要求 4 字长词或两词相邻成短语，命中不了。
  // 但只能对「职责/安排类」问句放宽，否则"玻璃和杯子"这种零散词也会命中旧事。
  const dutyCue = /负责|分工|分管|安排|规定|规则|流程|要求|几点|几号|哪天|哪一天|什么时候|怎么算|谁(?:说|定|去|来)/u.test(query);
  if (dutyCue) {
    const strong = terms.filter((term) => term.length >= 2 && body.includes(term));
    if (strong.length >= 2) return true;
    // 信息型问句（几点/在哪儿/谁说的）常常只有一个内容词，命中即算相关
    if (strong.length >= 1 && /几点|几号|哪天|哪一天|什么时候|在哪儿|哪儿|谁(?:说|定|去|来)|怎么算|规定|安排|流程|规矩/u.test(query)) return true;
  }
  if (exact && terms.some((term) => term.length >= 3 && remaining.trim() === term && body.includes(term))) return true;
  return terms.some((first) => terms.some((second) => first !== second && !first.includes(second) && !second.includes(first)
    && [first + second, first + '的' + second].some((phrase) => remaining.includes(phrase) && body.includes(phrase))));
}
