// Interpret the *change* before searching for its subject. No host access.
// A noun, a change marker and a compatible prior role are independent signals.
import {compact, soften, progressSpeech, neutralTurn} from './progress-safety.mjs'
import {updateCue, chooseProgress, openPlan, timing, stale, closed, fit, progressRole, conflictsWithRole} from './progress-language.mjs'

const minute = 60000, hour = 60 * minute
const lead = /^(?:(?:我这边|我这儿|我的|我|俺|现在|这下子?|这回|这次|刚刚|刚才|刚|已经|才|好歹|总算是?|可算是?|好不容易|真是|终于|居然|竟然|果然|今天|目前|总归|顺利|顺手|顺便|又|也|还(?!剩|差|得|是)|呼|哎|唉|嗯|哈)[,。!~]*){0,8}/u
const ending = /(?:了|啦|喽|咯|噢|哇|呀|啊|哦|呢|嘛|哈|[!~。…]){1,7}$/u
const explicitChange = /终于|总算|这次|这回|刚|现在|这下|又|还是|已经|可算|总归|居然|竟然|原来|这才|好歹|好不容易|还剩|只剩|只差|又得|接下来|了|啦|喽|咯/u
const mood = /心里(?:直|在)?打鼓|手心(?:都|直|在)?(?:出汗|冒汗)|紧张|焦虑|忐忑|担心|发怵|发抖|心跳(?:好|很|特别)?快|怕搞砸|心悬着|有点慌|捏(?:着|了)一把汗/u
const lightDetail = /^(?:(?:我)?(?:刚刚?|顺手|顺便|先|又|还|去|在|正好|随手|顺道){0,4}(?:(?:喝|倒|接)(?:了)?(?:一|两|几)?[口杯点]水|伸(?:了)?个?懒腰|打(?:了)?个?哈欠|缓(?:了)?(?:一下|一会儿?)|歇(?:了)?(?:一下|一会儿?))|(?:这里|这儿|这边|外面|今天|屋里|现在|窗外){0,2}(?:的)?(?:天气|风|太阳|天|雨|光线|空气|人|温度)(?:还|真|也|有点|挺|很|太|有些|好|真是|特别){0,3}(?:大|小|多|少|亮|冷|热|凉|暖和|舒服|好|晒|闷)|(?:有点|好|太|可真|真的)?(?:累|困|紧张|开心|激动|饿|冷|热|手还在抖|累死我|松了?一?口气))$/u
const detail = s => lightDetail.test(s.replace(ending,''))
const connective = /^(?:同时|另外还|另外|然后|还有|并且|顺便|顺手|顺道|外加|也|而且|再去|接着|一边|还得|还要|也得|再把|又把|还在|也在|又在|还准备|也准备)/u
function clauses(value) {
  const line = compact(value)
    .replace(/(?:[,;。!~…]+|、(?=还|顺|同时|另外|又在|再去|并且|接着|一边|去|在))/gu, ',')
    .replace(/([^,])(?=同时还|另外还|并且|顺便|顺手|顺道|还得去|还要去|还在(?:等|找|修|赶|做|弄)|一边|也在(?:等|找|修|赶|做|弄))/gu, '$1,')
  return line.split(',').filter(Boolean)
}

// Bounded noun phrases. Never guess an object from a single shared character
// or erase conflicting modifiers (e.g. the two different colours of a cup).
const classes = '个件条串副段篇幅张本册套块只份台座把支双部卷盒款艘顶辆盏枚袋杯碗盘碟锅瓶壶盆棵株根片组扇面'
const pointer = new RegExp('^(这|那|上次那|刚才那|手上这|手里这|我那|我这|某|一|两|几|第)(?:一|两|几|二|三)?([' + classes + '])', 'u')
const filler = /^(?:东西|件事|事情|活动|对象|玩意儿?|物品|这个|那个|一些|任务|项目|问题|内容|结果|消息|作品|现场|里面|外面|后面|计划|今天|刚才|以前|最近|真的|终于|差点|一个|方面|什么|这样|那样|地方|手里|这边|那边|东西们|自己|一点|一下|这次|大家|这下|时候|那事|意思|这事|感觉|情况|所有|一切|后续|之前)$/u
function noun(raw) {
  if (!raw) return
  let t = raw.replace(/^(?:我的|自己那|自己这|手头的|手里的|手上的)/u,'').replace(ending,'')
  const p = pointer.exec(t)
  if (p) t = t.slice(p[0].length)
  if (!/^[\p{Script=Han}a-z0-9]{2,16}$/u.test(t) || filler.test(t) ||
      /我|的$|准备|没有|问题|任务|作品|东西|一点|下面|怎么|好像|活动|事情|计划|和|或者|顺便|还有|最近|今天|已经|刚才|那里|正在|上次|那个|这个|^(?:已|好|了|完|在|把|给|去|想|没|到|有点|挺|还是|刚|很|先|试着|着|能用|剩|新买了)/u.test(t)) return
  const head = t.match(/^[\p{Script=Han}a-z0-9]{1,8}的([\p{Script=Han}a-z0-9]{2,9})$/u)?.[1]
  return {name:t, head, unit:p?.[2], pointed:!!p && /这|那/u.test(p[1])}
}
function equalObject(a,b) {
  if (!a || !b || a.unit && b.unit && a.unit !== b.unit) return false
  return a.name === b.name || !!(b.pointed && a.unit && a.unit === b.unit && a.head === b.name)
}

// Predicate classes describe relationships to a thing, not inventories of
// named topics. A representation of an object need not be that actual object.
const operations = [
  ['depict', /绘制|画|绘|描|拍摄|拍|临摹/u],
  ['write', /撰写|写|编辑|编写|翻写/u],
  ['fix', /修理|修复|修补|维修|检修|排查|调试|调节|调整|修|调|改|抢修/u],
  ['assemble', /拼装|组装|安装|搭建|缝制|编织|织|缝|搭|拼|装|折|绣|钩|雕刻|刻|磨|粘|贴|雕|剪裁|编/u],
  ['prepare', /整理|收拾|清理|打扫|打理|拖|洗|擦|刷|晾|晒|熨|缕|捋|分类|收纳|打包|清洗|搬|布置/u],
  ['create', /完成|制作|处理|弄|搞|做|剪辑|剪|赶|折腾|捣鼓|研究|加工/u],
  ['learn', /练习|练|学|复习|背|琢磨|挑战|攻克|尝试|尝试着|试试|试|研究一下/u],
  ['food', /泡|冲|煮|煎|炖|蒸|熬|炒|烤|焖|炸|点|吃|喝|尝|做饭|备菜/u],
  ['seek', /寻找|翻找|找找|找|搜寻|搜|翻|捡回/u],
  ['wait', /等着|等待|等候|盼着|盼|等/u],
  ['obtain', /买下|买|订购|预订|下单|订|领取|取|领|拿|借|选购|挑|取回|拿回|换|抢|拍下|取回/u],
  ['use', /使用|用|看|读|戴|穿|带|玩|开|骑|种|养|栽|捡|捎|抱回|挂|放|摆|铺|栽种/u]
]
const verb = new RegExp('^(' + [...new Set(operations.flatMap(([,re]) => re.source.split('|')))]
  .sort((a,b) => b.length-a.length).join('|') + ')', 'u')
const actions = new Map(operations.flatMap(([group, re]) => re.source.split('|').map(v => [v, group])))
const operation = word => actions.get(word)
const build = new Set(['assemble','create','write','prepare','depict','fix'])
const prefix = /^(?:我这边|我|俺|一会儿?|待会儿?|等会儿?|过会儿?|现在|这两天|之前那|今天|今天早上|今晚|早上|下午|明天|明早|上午|晚上|最近|这几天|这会儿?|接下来|刚刚?|刚才|已经|本来|先|想先|要|得|还|又|再|在|正在|正忙着|着手|准备|打算|计划|马上|终于|刚开始|开始|一直|继续|刚好|刚刚好|刚在|就|忙着|去|出门|动手|打算去|打算先|顺道|顺便|顺手|跑去|下楼|出去|打算把|尝试着|试着|把){0,12}/u
function action(raw) {
  const rest = raw.slice(prefix.exec(raw)[0].length)
  const v = verb.exec(rest)?.[1]
  // A device name at the head of the object is not a cooking verb.
  if (/^烤(?:箱|炉|架|盘|网|具|灯)/u.test(rest)) return {}
  if (v && !/把$/u.test(raw.slice(0, raw.length - rest.length))) return {op:operation(v), v,
    item:noun(rest.slice(v.length).replace(/^(?:了|着|一下|一会儿?|到|回|上|好|起来){0,2}/u,''))}
  const placed = /把(.{2,18}?)(?:给|拿来|拿去)?(.{1,5})$/u.exec(raw)
  if (placed) {
    // Resolve the longest available verb suffix, not a letter
    // embedded in the object. No arbitrary stripping of the object name.
    for (let i = Math.max(0, placed[2].length - 4); i < placed[2].length; i++) {
      const suffix = placed[2].slice(i).replace(/了$/u,'')
      if (operation(suffix)) return {op:operation(suffix), v:suffix, item:noun(placed[1]+placed[2].slice(0,i))}
    }
  }
  return {}
}

// Open transitions need an explicit prior state. "好了", "真好", "唉",
// and similar standalone reactions have no event role of their own.
const transitions = [
  ['return', /(?:回来了?|回去啦?|回来咯|回到家了?|到家了?|刚到家|到地方了?|到目的地了?|到那边了?|抵达了?|跑回来了?|走回来了?|回到座位了?)/u,
    '外出或赶路', '可能在接续刚才的动身或返回'],
  ['find', /(?:(?:在|从).{1,10}(?:下|下边|底下|下面|里|里面|缝里|旁边|上面|角落))?(?:找着|找到|找回|翻到|翻出来|搜到|给找到了|找出来|寻回)(?:了)?|(?:原来|竟然|居然|结果)(?:就|藏)?在.{1,8}(?:下|底下|下面|里|角落|上面|旁边|缝里)(?:了)?/u,
    '寻找东西', '可能在分享找东西的后续'],
  ['receive', /(?:等到|盼到|拿到手|收到|取到|拿到|送到|送来|到手|来了|到|到了|到货|买到|领到|抢到|取回来了?|签收|到这边)(?:了)?/u,
    '等待或领取', '可能在分享等候中的变化'],
  ['done', /(?:弄完|搞定|做完|完工|收工|收尾|整完|收拾完|处理完|干完|忙完|弄好|整好|搞好|做好|搞完|解决|弄妥|全弄完|大功告成|告一段落|干完活)(?:了)?/u,
    '手头在忙的事', '可能在分享手头事情的进展'],
  ['portion', /(?:只差|只剩|还差|还剩)(?:下|下了|最后|下最后)?(?:一|两|三|几|半|一点|一点点|[1-9]\d?)(?:个|步|页|段|章|张|件|行|份|遍|圈|道|分钟|点|部分|组|块|条|层|箱|小节|点儿)?了?|(?:完成|弄完|搞定|搞完|做到|做到第|写完|做完|弄好|干完|过)(?:了)?(?:一半|大半|半|三分之二|三分之一)了?|(?:过半|快收尾|快完工|快弄完|快忙完|剩个尾巴|就差收尾|就剩最后一步)了?/u,
    '分步在做的事', '可能在分享中间进度，留意还有余下部分'],
  ['works', /(?:有(?:反应|声音|画面|动静)|又?亮(?:起来)?|动起来|转起来|响了?|通了?|跑起来|跑通|恢复(?:了)?正常|(?:能|可以)(?:正常)?(?:打开|开机|用|跑|运行|启动|播放|连上|打印|显示|动)|修好|调好)(?:了)?/u,
    '尝试修理或调整', '可能在说状态有了变化'],
  ['practice', /(?:学会|会了|练会|练成|弄明白|搞懂|有点感觉|上手|摸到门道|找到感觉|顺手多|顺多|做出来|做对|试出来|过关|打过|打通|通关|过了|成了|成功|成功了|有点眉目)(?:了)?/u,
    '练习或尝试', '可能在分享尝试后的感受'],
  ['taste', /(?:刚|先)?(?:尝|吃|喝|咬|抿|嗦)(?:了)?(?:一|两|几)(?:小|大)?口(?:了)?|(?:味道|口感)(?:还|也|真|有点|很|挺|非常|相当|太|特别|蛮){0,3}(?:好|不错|可以|香|鲜|淡|苦|酸|咸|甜|辣|绝|奇怪)(?:了|的)?|(?:有点|太|好|真|挺|特别|真是)(?:烫|咸|苦|淡|甜|酸|辣|香|好吃|好喝|好闻)(?:了|的|口)?/u,
    '准备吃的或喝的', '可能在分享尝到的感受'],
  ['calm', /(?:能|可以)?(?:放心|缓缓|松了?一?口气|喘口气|松快|安心|轻松多|缓过来|踏实多|松了?口气)(?:了)?|(?:心|心里|悬着的心)(?:能|也|终于)?(?:落地|放下|踏实|安定)(?:来|来了|了)?/u,
    '先前提过的紧张或担心', '可能在说自己的感受缓和了一些']
].map(([id, re, label, note]) => ({id, re:new RegExp('^(?:' + re.source + ')$', 'u'), label, note}))

// A demonstrative and an object in role can bind an otherwise unseen subject.
// Keep the concrete noun internal. No user text is interpolated into the hint.
const result = /^(?:完|好|到|成|出来|着|回|过|完毕|妥|通|掉|完成|搞定|解决|弄好|弄完|收尾|完工|到手|到了|收到|送到|拿到|有反应|亮起来|响起来|跑通|活过来|恢复正常)$/u
const changed = /^(?:变(?:成|得)?|开始|长出|长了|开出|开了|能|可以|又|终于|有点|好像|真的|确实|还挺|挺|比原来|比之前|看着|看起来|用着|用起来|感觉|闻着|闻起来|摸着|喝着|吃着|穿着|手感|味道|颜色|声音|状态|有了|看上去|效果|做出来).{1,14}$|^(?:好了|坏|好|亮|灭|活|响|断|满|干|开|关|动|到了|到|妥|跑起来|回来了|到了|开花|发芽|出苗|松|掉|断了|漏水|长高|冒芽|出芽|亮起来|响起来|又响|有声音|有反应|到手|做好|弄好|完成|搞定|完工|收尾|找回|找着|找到|送到|拿到|用上|装上|签收|还行|不错|超出预期|变样|活过来)$/u
const stopItem = /^(?:要|会|去|在|某|听说|帮|叫|结果|其实|我)/u
function objectCue(core) {
  const s = core.replace(ending,'').replace(/^把/u,'')
  const first = verb.exec(s)
  if (first) {
    const remain = s.slice(first[0].length)
    const after = /^(?:到手|出来|完|好|着|到|回|成|妥|了)(?:了)?(.{2,20})$/u.exec(remain)
    const item = after && noun(after[1])
    if (item && !stopItem.test(item.name)) return {item, op:operation(first[0]), outcome:first[0]}
  }
  for (let i = 2; i <= Math.min(s.length-1, 20); i++) {
    const item = noun(s.slice(0,i))
    if (!item || stopItem.test(item.name)) continue
    const tail = s.slice(i).replace(/^(?:这下|这回|现在|刚刚?|终于|总算是?|可算是?|还是|已经|居然|竟然|又|真是|也){0,4}/u,'')
    const v = verb.exec(tail)?.[0]
    if (v && result.test(tail.slice(v.length))) return {item, op:operation(v), outcome:tail}
    if (changed.test(tail) && (item.pointed || !/^(?:有点|看|用|闻|摸|吃|喝|穿|感觉)/u.test(tail)))
      return {item, outcome:tail}
  }
}

export function progressCue(text, allowPair = true) {
  const speech = progressSpeech(text)
  if (!speech.text || text.length > 100) return
  const cue = parseCue(speech.text, allowPair)
  if (!cue || !speech.weak) return cue
  return {...cue, qualified:true, known:cue.known && {...cue.known, weak:true}}
}
function parseCue(text, allowPair) {
  const direct = updateCue(text)
  const chunks = clauses(text).filter(s => !neutralTurn(s))
  const main = chunks.length === 1 ? chunks : chunks.filter(s => !detail(s))
  if (allowPair && !direct && main.length === 2) {
    // Two independent observations are usable together only when the later
    // predicate and the earlier one bind to exactly the same source.
    const pair = main.map(clause => progressCue(clause, false))
    if (pair.every(Boolean) && pair.some(x => x.known || x.named)) return {pair}
  }
  if (main.length !== 1 || !explicitChange.test(main[0]) && !/^(?:这|那|味道|口感|只|还|原来|好|太|真|现在|终于|我刚|刚|我又|这下)/u.test(main[0])) return direct && {raw:text, known:direct}
  const raw = main[0], core = raw.slice(lead.exec(raw)[0].length)
  if (!core) return direct && {raw:text, known:direct}
  const simple = core.replace(/[呀啊哦喔哈嘛呢诶~!]+$/gu,'').replace(/[啦喽咯]$/u, '了').replace(/了了$/u,'了')
  const known = direct || updateCue(raw)
  const open = transitions.find(x => x.re.test(simple) || x.id === 'find' && x.re.test(raw))
  const named = !open && (!known || known.id === 'object') ? objectCue(core) : undefined
  if (!known && !open && !named) return
  return {raw, known, open, named}
}

const ownLead = /^(?:(?:今天|明天|今晚|上午|下午|现在|刚才|待会儿?|等会儿?|一会儿?|这会儿?|刚刚|这几天|最近|接下来|这次|我这边){0,3}(?:我|俺)|(?:正在|待会儿?去|等会儿?去|在等|在找|准备去|要去|开始|先去|还在|出去|出门|打算去|忙着|刚刚在|刚去|先来|动手))/u
const phase = /准备|打算|要去|一直|还在|正在|赶着|刚开始|开始|得去|刚去|出门|路上|待会儿?|过会儿?|现在|刚才|还差|还剩|只差|卡在|继续|在忙|忙着|我先|我在|我正|我打算|我要|我得|我去|我刚|我来|我还/u
const ended = /已经.{0,16}(?:完成|结束|上岸|搞定|完工|做好|交卷|签收)|(?:做|写|拼|弄|拿|等|走|修|找|烤|取|领|整理|吃|喝|练|唱)(?:完|到|好|着|回|成)了?(?:[呀啊啦哦呢]+)?$|(?:回来了?|已结束|终于到了|搞定啦?|早就.{1,8}过了)$/u
const forbiddenRole = /^(?:我|俺)(?:刚才|刚|现在|正在|要|在|又|已经|准备|打算){0,4}(?:想象|想让|想看|听|听到|看到|看见|问|以为|听人|转告|催|叫|让|陪|等人|等着人|建议|打听|讨论|指望|希望|听见|发现有人|说|讲|知道|觉得|提醒|旁观|观摩|给人|安排|跟|与|和|带人|教人|指导|让人|想请|拜托)/u
function partsOf(value) {
  const pieces = clauses(value)
  if (pieces.length > 6) return []
  const inherits = ownLead.test(pieces[0] || '') && !forbiddenRole.test(pieces[0] || '') &&
    progressRole(pieces[0]) !== 'indirect'
  const output = []
  for (const [i, raw] of pieces.entries()) {
    if (neutralTurn(raw) || detail(raw)) continue
    const word = raw.replace(connective, '')
    // Reuse the first subject only across an explicit conjunction or the
    // following unambiguous action. Never manufacture a missing author.
    let text = raw
    if (i && inherits && !ownLead.test(raw) &&
        (connective.test(raw) || /^(?:等|在|去|准备|打算|刚|要|还|找|买|拿|修|练|试|得去|把)/u.test(raw))) {
      text = '我' + (/^(?:还在|也在|又在|还准备|也准备|还要|还得|再把|又把|再去)/u.test(raw) ? raw.slice(1) : word)
    }
    output.push(text)
  }
  return output
}
function frame(s) {
  if (!ownLead.test(s) || forbiddenRole.test(s) || stale.test(s) ||
      /已经去过|之前做过|想好了再|主持|观摩|监考|曾经|早就|前阵子|经常|习惯|如果|比如|代买|代取|代领|别人家/u.test(s)) return
  const role = progressRole(s)
  if (role === 'indirect') return
  const {item, op, v} = action(s)
  const moving = /(?:出门|出发|下楼|出去|跑去|先去|去趟|去一趟|我去|我刚去|我在去|在路上|赶往|动身|离开一下|我得去|要去).{0,24}/u.test(s) &&
    !/想去|下次|过会儿?再|随时|也许/u.test(s)
  const waiting = op === 'wait' || /在排队|排队等|等着|候车|等了.{0,5}(?:分钟|半天)/u.test(s)
  const seeking = op === 'seek' || /我.{0,16}(?:丢了|找了半天|正在找|翻遍|落在|弄丢|丢到|放哪儿|找了好久)/u.test(s)
  const ordering = /(?:下单|订了|预订|买了|订购|打包带走|点了|买的).{1,18}/u.test(s)
  const effort = /折腾|研究|排查|卡在|卡住|调试|试着|再试|试了|调了|试了好几次|一直在试|试试看|尝试|遇到.{1,8}问题/u.test(s)
  const learn = op === 'learn' || /学着|练着|练了|练到|在学|在练|一直练|试了几次|卡在|试着|反复试/u.test(s)
  const hands = build.has(op) || /在忙|忙着|忙活|赶工|赶着|收拾|整理|处理|我.{0,8}把.{2,16}(?:修|洗|擦|收|拆|装|弄|换|剪|写|改|打扫)|折腾|捣鼓/u.test(s)
  const meal = op === 'food' || /买了.{0,5}(?:杯|碗|盒饭)|订了.{0,6}(?:餐|饭)|准备吃|准备喝|正在做饭/u.test(s)
  const active = phase.test(s) || waiting || moving || seeking || learn || effort
  const settled = /(?:已|刚|又|终于|总算|其实|早就)?(?:找着|找到|找回|翻出|买到|领到|等到|拿到|取到|取回|收到|签到|送到|买回|收拾好|收拾完|洗好|弄好|搞定|整理好|整理完|忙完|办妥|修完|修好|装好|启用|调好|写完|交卷|到了目的地|回到家)(?:了|啦|喽|咯|那|这|一|我|自己|东西|手|$)/u.test(s)
  const fresh = !settled && !ended.test(s) && !closed.test(s) && !/已经.{0,8}(?:做|修|拼|演|拿|领|装|调|烤|写)(?:好|完|到|了)/u.test(s)
  return {s, role, item, op, v, moving, waiting, seeking, ordering, effort, learn, hands, meal, active, fresh}
}
function compatible(old, cue) {
  const {op, hands, active, moving, waiting, seeking, ordering, learn, effort, meal, s, fresh} = old
  if (cue.named) {
    const {item, op:operation, outcome} = cue.named
    if (!equalObject(old.item, item)) return false
    if (operation && op && operation !== op &&
        !(operation === 'create' && hands) && !(['obtain','use'].includes(op) && operation === 'use')) return false
    if (old.role === 'depiction' || ['depict','write'].includes(op)) {
      if (!operation || op !== operation || !['depict','write'].includes(operation)) return false
    }
    if (old.role === 'outbound' && /收到|签收|领到|到手|拿到|送到/u.test(outcome)) return false
    if (!fresh && operation && !/又|再|这次|这回/u.test(cue.raw)) return false
    if (!item.pointed && !operation && !/了|啦|这下|终于|可算|刚才|刚刚/u.test(cue.raw)) return false
    return !!outcome
  }
  if (!cue.open || !fresh) return false
  if (old.role === 'outbound' && cue.open.id === 'receive') return false
  if (old.role === 'depiction' && !['done','portion','return','calm'].includes(cue.open.id)) return false
  const plan = openPlan(soften(s))
  if (cue.known?.forTopics && plan && plan.primary.some(([k]) => cue.known.forTopics.includes(k)) &&
      !fit(plan, cue.known)) return false
  switch (cue.open.id) {
    case 'return': return moving && !/回到了|回家了|回来后|回去后/u.test(s)
    case 'find': return seeking && !/找人|找谁|找工作|找个机会|找时间|找话题|找个地方/u.test(s)
    case 'receive':
      if (/收到|送到|取到|到货|到手|领到|买到|抢到|签收|拿到/u.test(cue.raw) &&
          /(?:等|赶).{0,8}(?:车|地铁|公交|高铁|巴士|飞机|船|行人|开场|上台|入场|入座|排号|叫号|通知|消息|回音|回复|结果|名单|成绩|机会)|候车|等人/u.test(s)) return false
      if (/签收|到货/u.test(cue.raw) && !ordering && !plan?.primary.some(([k]) => k === 'parcel')) return false
      // Only the bare 到了 can denote the speaker reaching a destination.
      return waiting || ordering || op === 'obtain' && active ||
        moving && /^到(?:啦|了|喽|咯)$/u.test(cue.raw.replace(lead,''))
    case 'done': return active && hands && !!(old.item || effort || /忙着|在忙|赶工|收拾|打扫|整理|忙活|我把/u.test(s))
    case 'portion': {
      const unit = cue.raw.match(/(?:[一二两三四五六七八九十几半\d]+)(页|段|章|张|件|行|份|遍|圈|道|组|块|条|箱|层|小节)/u)?.[1]
      if (unit && /(?:[一二两三四五六七八九十几半\d]+)(页|段|章|张|件|行|份|遍|圈|道|组|块|条|箱|层|小节)/u.test(s) && !s.includes(unit)) return false
      return active && (hands || learn || /一共|总共|还剩|还差|只差|第.{1,5}(?:页|轮|关|组|道|步|节)/u.test(s))
    }
    case 'works': return active && (op === 'fix' || effort && !['write','depict'].includes(op))
    case 'practice': return learn || effort && !['write','depict'].includes(op)
    case 'taste': return (meal || plan?.primary.some(([k]) => k === 'oven')) && !/点开|点击|点灯|点名|点亮|点一下|开水壶/u.test(s)
    case 'calm': return active && (hands || learn || moving || effort || !!plan)
  }
  return false
}

function partition(view) {
  const rows = []
  let skipped = 0
  for (const source of view.rows) {
    if (!source) break
    const speech = progressSpeech(source.text)
    if (speech.kind === 'block') break
    if (speech.kind === 'neutral') {
      if (++skipped > 2) break
      continue
    }
    const combined = speech.text
    const parts = partsOf(combined)
    const row = {...source, text:combined, qualified:speech.weak || source.qualified === true}
    if (!parts.length) {
      if (clauses(combined).length > 6 || ++skipped > 2) break
      if (mood.test(combined)) rows.push({...row, parts:[], feeling:true})
      continue
    }
    // Conditions and date words govern the whole statement, not only the
    // clause where they appeared. Do not move a tomorrow-plan into today.
    if (stale.test(combined) || !timing(combined, source.at, view.at, false, view.offset)) break
    rows.push({...row, parts, feeling:mood.test(combined)})
  }
  return rows
}

function typedMatch(cue, view, rows) {
  if (!cue.known) return
  const flat = []
  for (const r of rows) {
    // Two plausible activities within one source still count as two.
    const matches = r.parts.filter(s => {
      const p = openPlan(soften(s))
      return p && fit(p, cue.known)
    })
    if (matches.length > 1) break
    if (matches.length && r.parts.some(s => !matches.includes(s) && (closed.test(s) || ended.test(s)))) break
    const selected = matches.length ? matches : r.parts
    for (const text of selected) flat.push({text, at:r.at, ref:r.slot, qualified:r.qualified})
  }
  const hit = chooseProgress(cue.known, view.at, flat, view.offset)
  if (hit && hit.refs.length === new Set(hit.refs).size) return hit
}

function openMatch(cue, view, rows) {
  if (!cue.named && !cue.open) return
  const change = cue.open?.id
  const exact = !!cue.named
  const ageLimit = exact ? 72*hour : change === 'calm' ? 3*hour :
    ['return','find','receive'].includes(change) ? 7*hour : 4*hour
  const options = []
  let aside = 0, feeling
  for (const r of rows) {
    const age = view.at - r.at
    if (age <= 0 || age > ageLimit && !/明天|明早|明晚/u.test(r.text)) break
    if (r.feeling && change === 'calm' && (!r.parts.length ||
        r.parts.length === 1 && r.parts[0].length <= 14 && !frame(r.parts[0])?.active)) {
      if (feeling != null) break
      feeling = r.slot
      continue
    }
    const choices = []
    let end = false, activity = false, roleConflict = false
    for (const part of r.parts) {
      const prior = frame(part)
      if (conflictsWithRole(part, cue.known) ||
          change === 'receive' && (prior?.role === 'outbound' || !prior && progressRole(part) === 'indirect') ||
          change === 'taste' && conflictsWithRole(part, {forTopics:['oven']})) roleConflict = true
      if (prior?.active) activity = true
      if (closed.test(part) || ended.test(part) || prior && !prior.fresh || updateCue(part)) end = true
      if (!prior || !compatible(prior, cue)) {
        // A fresh incompatible use of the same object prevents reaching
        // through it to a different, older use of that object.
        if (exact && prior && equalObject(prior.item, cue.named.item)) roleConflict = true
        continue
      }
      if (change === 'calm' && !r.feeling && feeling == null) continue
      if ((!exact || r.qualified || cue.qualified) && !timing(compact(r.text), r.at, view.at, true, view.offset)) continue
      if (!exact && age < 5000 && !['find','taste'].includes(change)) continue
      choices.push({prior, refs:feeling == null ? [r.slot] : [r.slot, feeling]})
    }
    if (choices.length > 1) return
    if (choices.length === 1) {
      if (end && !exact && r.parts.length > 1) break
      options.push(choices[0])
      if (options.length > 1) return
      feeling = undefined
    } else {
      if (roleConflict || end || feeling != null) break
      // A different ongoing activity is a competing referent for a vague
      // result. A precise object or a typed outcome can pass light chatter.
      if (!exact && (!activity || ['done','return','calm','practice'].includes(change))) break
      if (++aside > (exact ? 4 : 2)) break
    }
  }
  const hit = options[0]
  if (!hit) return
  const label = exact ? '同一件东西' : cue.open.label
  const note = exact ? '可能在说同一件东西的新变化' : cue.open.note
  return {topic:exact ? 'object' : change, step:exact ? 'object-state' : change, label, note,
    mode:exact ? 'linked' : 'tentative', doing:hit.prior.active, refs:hit.refs}
}

// The view contains text and temporary slot numbers, never the actual store.
// The returned refs are slots. The caller must bind them back to this view.
export function chooseUpdate(cue, view) {
  if (!cue || !view?.rows?.length) return
  if (cue.pair) {
    const [a,b] = cue.pair.map(c => chooseUpdate(c, view))
    if (!a || !b || a.refs.length !== b.refs.length || !a.refs.every((x,i) => b.refs[i] === x)) return
    // A pair of distinct subjects inside one row cannot establish a joint outcome.
    const source = view.rows.find(r => r.slot === a.refs[0])
    if (view.competing || !source || partsOf(progressSpeech(source.text).text).length !== 1 || a.topic !== b.topic) return
    return {...b, mode:'tentative', step:a.step+'+'+b.step}
  }
  const rows = partition(view)
  const hit = typedMatch(cue, view, rows) || openMatch(cue, view, rows)
  if (!hit) return
  const weak = hit.mode === 'tentative' || cue.qualified ||
    rows.some(r => r.qualified && hit.refs.includes(r.slot))
  if (weak && view.competing) return
  return weak ? {...hit, mode:'tentative'} : hit
}
