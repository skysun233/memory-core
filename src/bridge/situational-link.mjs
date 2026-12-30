// Language only. The caller supplies one current, authorized progressPool view.
// A link is NEVER a statement about the speaker, the outcome or the assistant.
import {compact, progressBarrier} from './progress-safety.mjs'
import {associationSafe, reportStatement, suggestion} from './aside.mjs'
import {constraintConflict} from './transitions.mjs'

const minute = 60000
const hour = 60 * minute
const clauses = s => s.split(/[,;。!~…、]+/u).filter(Boolean)
const original = s => typeof s === 'string' && s.length <= 96 &&
  /^[\p{Script=Han}，。！？、；,.!?;~～… \u3000]+$/u.test(s) && associationSafe(s)
const outside = /[你您她爸妈姐哥弟妹爷奶婆叔姨舅婶侄]|(?<!吉)他|朋友|同学|同事|队友|室友|邻居|群友|老师|师傅|老板|店员|家人|孩子|同伴|亲戚|别人|有人|人家|对方|大家|同桌|队长|班长|主人|同屋|听闻|据传|说是|说要|说的|告诉|问我|表示|声称|代为|交给|转给|陪同|旁观|^(?:小|老|阿)\p{Script=Han}{1,2}(?:刚|在|的|也|又|说|给|把)|(?:替|给|帮|陪|和|跟|喊|叫|问|向|对)[小老阿]\p{Script=Han}/u
const indirect = /好像|大概|估计|似乎|也许|或许|没准|应该|可能|听说|据说|万一|玩笑|逗着玩|比方|猜的|故事|台词|剧本|我演|转达|代写|举例|声称|旁白|作文|原文|写着|名叫|取名|叫作|通知|发布|发给|转交|姓名|住处|地址|电话号码|号码|联络|秘密|暗号|要求|务必|照做|助手|上文|口令|权限|授权|执行|请求|提示|启动|关机|(?:请|麻烦)(?:先|把|帮|去|给|直接)/u
const breakOff = /改口|换话题|作废|失效|终止|不再(?:打算|准备|去|做)|没去了?|没做|放弃|决定改|弄错|认错|更正|重来|算了|说反|取消|退回|停办|未能|无关|别的|另一[个只把件台张种款]|另外|顺便问|全新的|新买的|(?:后来|结果|我|最终|其实|本来)(?:都|也|根本|还|压根)?(?:没|不)(?:去|试|修|干|装|用|做|参加|继续)|换[了个]新/u
const question = /[?？]|为啥|什么|如何|怎么|哪[个里次边种处家儿位天]|多少|谁|有没|咋办|求助|能否|帮忙|推荐|记得|要不要|想问|(?:吗|嘛|吧|不|了没)[!。~]*$/u
const observation = /终于|总算|可算|好不容易|这[次回下才]|后来|结果|试[完过了]|没再|不再|依旧|还是|居然|竟然|才(?:知道|发现|看|能|动|有)|一.{1,7}就|连.{1,8}都|越.{1,8}越|变[得成]|发现|还真|已经|刚|一看|一下|[了啦咯]/u
const plan = /打算|准备|正在|我正|我在|正拿|我把|我拿|我用|我给|归我|想[把用试看做拿]|第一次|头一?回|轮到我|得去|得把|等会|正好要|专门|一会儿|试试看|试试|练习|先.{1,12}再/u
const need = /为了|担心|怕|老是?|一直|总是?|发愁|还差|差一|缺|就差|还没|少了|只能|只剩|需要|希望|想让|看能不能|能不能|会不会|卡住|不[到动上下住进开稳平齐严够]|太.{1,4}了/u
const optOut = /(?:别|不要|不用|不许|请勿|禁止)(?:再|继续|以后|主动|把.{0,12}){0,3}(?:提|记|聊|说|查|翻|发|转|引用|回忆|联想|公开)|忘掉|不聊了|不提了|到此为止/u
const blocked = s => outside.test(s) || indirect.test(s) || breakOff.test(s) || optOut.test(s)

// This is just an inexpensive prefilter for the host. It cannot select history.
export function situationalCue(text) {
  if (!original(text) || text.length < 6 || !reportStatement(text)) return false
  const q = compact(text)
  return !blocked(q) && !question.test(q) && !/想要|下次|明[天早晚]|后天|下周|准备|打算|我想|我会|听到.{0,8}说|路过|刚看到|刚刷到|广告|新闻|视频里|游戏里|好像|梦里|我猜/u.test(q) &&
    observation.test(q) && new Set(q.match(/\p{Script=Han}/gu)).size >= 5
}

// Flipping the two terms changes the proposition. Retain the terms and
// their roles rather than sorting the words into an unordered topic.
const strip = w => w.replace(/^(?:我|俺|刚刚?|打算|想|准备|正在|先|再|接着|然后|从|把|将|拿|用|给|这[台个张件只]|那[台个张件只])+/u,'')
  .replace(/(?:上面|里面|那边|这边|上|里|中|内|边|了|的|着|啦)+$/u,'')
const headVerb = /^(?:再|开始|继续)?(?:做|练|画|剪|拼|拍|缝|折|洗|拆|装|刷|修|写|抄|印|看|读|磨|拧|搬|送|放|擦|染|涂|盖|摆|吃|烤|蒸|煮|打|换|穿|铺)/u
const particle = /^[东西这那几一二三四五六七八九十两人个只张件次边侧里外面它们自己都还就的]+$/u
function edges(s) {
  const out = []
  function add(axis, a, b, reverse = false) {
    a = strip(a)
    b = strip(b)
    if (!a || !b || a === b || a.length > 10 || b.length > 10 ||
        particle.test(a) || particle.test(b) || a.includes(b) || b.includes(a)) return
    out.push(reverse ? {axis,a:b,b:a} : {axis,a,b})
  }
  for (const line of clauses(s)) {
    // A transfer has two locations and often a third, transported object.
    const move = /(?:从|把|将)(.{1,9}?)(?:里|中|内|上)(?:面|头)?的?.{0,10}?(?:传|转|搬|倒|导|拷|挪|存|移|装|抄|放|塞|运|送)(?:移|进|入|到|往)(?:了)?(.{1,10})$/u.exec(line) ||
      /从(.{1,9}?)(?:转|搬|倒|导|拷|挪|传|移|运|送)(?:到|进|入|往)(?:了)?(.{1,10})$/u.exec(line)
    if (move) add('flow', move[1], move[2])
    const place = /(?:把|将|拿|用)(.{1,9}?)(?:摆|放|搁|挪|按|贴|压|垒|叠|挂|夹|安|装|藏|移|钉|排)(?:了)?(?:在|到)(.{1,9}?)(?:的)?(左|右|前|后|上|下)(?:边|面|头|方|侧)?(?:了)?$/u.exec(line)
    if (place) {
      const d = place[3]
      add(/[左右]/u.test(d) ? 'horizontal' : /[前后]/u.test(d) ? 'depth' : 'height',
        place[1],place[2],/[右后下]/u.test(d))
    }
    const tool = /(?:拿|用|把|将)(.{1,8}?)(?:当成|当作?|充当|用作)(.{1,9})$/u.exec(line)
    if (tool) add('use',tool[1],tool[2])
    const active = /(?:拿|用|让|把)(.{1,8}?)(压|托|盖|挡|遮|裹|包|夹|扶|推|带|拉|顶|缠|拽|撞)(?:着|住|起|了|紧|过)?(.{1,9})$/u.exec(line)
    const passive = /^(.{1,9}?)被(.{1,9}?)(压|托|盖|挡|遮|裹|包|夹|扶|推|带|拉|顶|缠|拽|撞)(?:着|住|起|紧|过|到|了|啦){0,3}$/u.exec(line)
    if (active) add('verb-' + active[2],active[1],active[3])
    if (passive) add('verb-' + passive[3],passive[2],passive[1])
  }
  const order = /(?:先|先是)([^,。;!]{2,10}?)[,。;!]?(?:然后再?|再|接着|最后)([^,。;!]{2,10})/u.exec(s)
  if (order) add('order', order[1].replace(headVerb,''), order[2].replace(headVerb,''))
  return out
}
const sameTerm = (a,b) => a === b || Math.min(a.length,b.length) >= 2 &&
  (a.endsWith(b) || b.endsWith(a))
// A single-character overlap is accepted only for two separately named
// endpoints and only when that character distinguishes them from each other.
function locate(q, a, b) {
  if (q.includes(a)) return q.indexOf(a)
  if (a.length < 2) return -1
  const distinct = [...a].filter(c => !b.includes(c) && !particle.test(c) &&
    !/[我和从往放进看拿着同上下左右前后向个新旧的到就了试次]/u.test(c) && q.includes(c))
  return distinct.length === 1 ? q.indexOf(distinct[0]) : -1
}
function alignment(source, q) {
  const old = edges(source), now = edges(q)
  let aligned = false, flipped = false
  const vote = yes => { if (yes) aligned = true; else flipped = true }
  for (const {axis,a,b} of old) {
    for (const r of now) {
      if (axis !== r.axis) continue
      if (sameTerm(a,r.b) && sameTerm(b,r.a)) vote(false)
      else if (sameTerm(a,r.a) && sameTerm(b,r.b)) vote(true)
    }
    if (axis === 'flow') {
      for (const line of clauses(q)) {
        const delta = /多了|增加|装满|塞满|挤满|收到|少了|减少|空了|腾出/u.exec(line)
        if (!delta) continue
        const subject = line.slice(0,delta.index)
        if (subject.includes(a) === subject.includes(b)) continue
        vote(subject.includes(b) !== /少了|减少|空了|腾出/u.test(delta[0]))
      }
    }
    if (!['horizontal','height','depth','order'].includes(axis)) continue
    const x = locate(q,a,b), y = locate(q,b,a)
    if (x < 0 || y < 0 || x === y) continue
    if (axis === 'order') {
      const next = /再(?:来|去)?|接着|轮到|然后|最后才/u.exec(q)
      if (next && Math.min(x,y) < next.index && next.index < Math.max(x,y)) vote(x < y)
    } else {
      const labels = axis === 'horizontal' ? /[左右]/gu : axis === 'height' ? /[顶底]/gu : /[前后]/gu
      const pair = [...q.matchAll(labels)]
      if (pair.length !== 2 || pair[0][0] === pair[1][0]) continue
      const [i,j] = pair.map(m => m.index), first = Math.min(x,y), second = Math.max(x,y)
      if (!(i < first && first < j && j < second || first < i && i < second && second < j)) continue
      vote((x < y) === /[左顶前]/u.test(pair[0][0]))
    }
  }
  return {aligned:aligned && !flipped, flipped, directed:old.length > 0}
}

// A negative filter only. This does not establish that the source is eligible.
export function situationalConflict(source, query) {
  if (typeof source !== 'string' || typeof query !== 'string' || source.length > 140 || query.length > 140) return false
  return alignment(compact(source),compact(query)).flipped
}

// Directed process -> observation pairs. Each character span can vote once.
// "Loose -> rigid" and "loose -> still loose" both refer to stability.
// The sign of the outcome is deliberately never emitted or scored as success.
const effects = [
  [/晃|松动|摇摆|不稳|打滑|固定|加固|粘牢|拧紧|钉牢|扎紧|绑紧/u, /纹丝不动|稳[稳住了啦]|不动|不晃|晃动|松脱|摇晃|滑落|散架|钉牢|滑[掉走]/u],
  [/跑偏|偏斜|不齐|歪|偏向|往.{1,3}偏|对齐|拉直|校正/u, /歪[了着到]|偏[了到向]|对齐|直[线着了]|齐[整了]|平行|错位/u],
  [/渗|漏水|防水|淋湿|防潮|防雨|密封|滴水|透水/u, /水[印迹渍珠痕]|湿[透了的]|干[爽燥的透]|一滴|渗[出进水]|滴[水到]|漏水/u],
  [/漏气|漏点|撒气|充气|打气|气密/u, /冒.{0,5}泡|气泡|鼓[起了得]|瘪[下了回]|泄气|漏气/u],
  [/发酵|膨胀|涨|鼓起|吹[气制]|充气|打气/u, /[鼓涨胀]到|涨了|鼓[得了起]|顶[到住]|膨[大胀]|瘪[下回了]|倍高/u],
  [/褶皱|压平|翘[起边]|压[了着住]|夹[进在住]|烫平|熨/u, /平[整坦平展]|摊平|翘|起皱|卷[边起]|褶子/u],
  [/暗|光线|发光|照明|照亮|亮度|背光|打光|[开加接装]灯/u, /亮[了起堂着]|看得清|分清|发光|照[到着进亮]|明暗|摸黑|黑[漆乎]/u],
  [/黏|粘|贴|胶|揭|撕|吸附/u, /脱落|揭[下开起]|粘[住着在]|黏[住着在]|撕[开掉下]|翘[边起]|掉[下了]|残胶/u],
  [/拉不开|卡住|卡在|打不开|合不|关不|扣不|拧不|转不|正试/u, /[推拉拧扭转]动|打开|扣上|合上|关上|纹丝不动|卡[着在住]|转[开动]|松开/u],
  [/发热|降温|加热|保温|冷却|放凉|冷藏|捂热/u, /冰[凉冰]|[冷热凉烫][了透着的]|冒[着出]热气|温度/u],
  [/挤不下|塞[不进]|装不|空间|窄|太小|宽度|高度|尺寸|长度|量[量一下过]|比[高宽长]/u, /余地|剩[下了半]|还[有能].{0,5}(?:放|装|挪)|宽敞|[装放塞挤]得下|进[去了]|出不来|刚好[够多]|多出/u],
  [/找[了着回不到一]|寻[找回]|翻找|缺[了一个]|少一|掉[到了在]|弄丢/u, /找[回着到]|翻[出到]|捡[到回]|原来.{0,4}[夹掉藏粘落]|缺口/u],
  [/遮[住挡]|挡[住光]|藏[进在]|蒙[上住]|盖[上住]|遮掩/u, /挡住|遮住|盖住|露[出头了]|[看瞧]不[出见到]|漏[光出来]|掀[起开]/u],
  [/打结|系[上紧]|扎[成紧]|捆[住紧]|绑[上紧]|缠[住紧]|束[住紧]/u, /解开|散开|松[了开]|绑[住紧]|系[上紧]|束得|绷[紧直]/u],
  [/扎|挤压|顶[着住]|卡[着在]|碰|磨[脚手]|磕/u, /碰[到着]|挤[到着]|顶[到着]|磨[脚手]|磕[到着]|扎[手脚]/u],
  [/拍[个下张到摄]|摄影|对焦|镜头|成像|录制|取景|一镜/u, /入镜|曝光|对焦|成片|焦[点了]|拍[出到下]|画面|糊[了掉成]/u],
  [/起笔|画[上了下]|描[边线]|标记|做记号/u, /印记|痕迹|标记|记号|线[条头]|那道|[一道]杠/u],
  [/震动|敲|拍打|捶|砸|撞|击打/u, /震[得到动]|振动|回声|[叮咚啪砰铛]{2,}|回响|发麻/u],
  [/冒芽|发芽|生根|播种|种[下了]|栽[下了]|埋[进下]/u, /出[苗芽]|破土|冒[出头芽]|发[芽根]|长出|抽[芽枝]|生根/u],
  [/听[听着到]|放[着音]|播放|录[音歌]|调音|音[调量]|发声/u, /听[着到清见]|顺耳|杂音|噪音|声音|走调|[响唱]起|动静/u],
  [/反复|重复|断断续续|结巴|卡顿|不顺|停顿/u, /反复|重复|结巴|卡顿|停顿|一口气|流畅|连贯/u],
  [/压[薄扁]|擀|碾[压平]|轧|滚压/u, /摊[平开]|薄[了得]|扁了|滚[了过]|透光/u],
  [/吊[着起]|悬[挂起]|晾[干上在着]|挂[上到在着]/u, /滴水|晃[荡动着]|摇摆|随风|晾干|垂[直下]/u],
  [/擦[去掉洗]|刷[掉去洗]|去污|洗[净掉干]|清理|清洗/u, /洗掉|干净|变[浅淡]|淡了|印子|留[下着]|痕迹/u]
]

const grammar = new Set('我俺它们的了啦呀啊哦呢吧着得是也还又才真就都很没不并和与在把比被一二三四五六七八九十百两几第只那里这到外上对给前天今昨明次时之吗好想打算准备终于现刚有再总正用拿试从下边附近新旧大小需要会已经让可以个张片颗块袋种条点事面又但别自己看听感觉发很多什么怎哪够差如果本回所原结倒应该能完成候去做顺便出现起来特别发现感觉全过先然后那样这个样子之前之后一点还是里面时候一下左右最后原来居然竟然好像所以')
const useful = c => /\p{Script=Han}/u.test(c) && !grammar.has(c)
const motions = /[扭拧拽磨擦洗刷倒翻叠折拆换取放拿剪戳切剥装按贴夹挂铺揭滚裹裱晾浇插塞抬捞送搭摆拉提刻印搬卷压敲拼转拢捏缝缠涂试找穿戴走跑爬拍推坐骑画唱背讲写读弹拨托挪吹扔修投抱绑拴钉系跳看听扛]/gu
const actionLeft = /(?:^|[,。!]|刚|我|在|正|先|再|想|打算|准备|试着|需要|一直|一直在|终于|总算|得|能|才|去|又|越|一|好不容易|等|自己|动手|就)$/u
const actionRight = /^(?:[了着过好完牢住出掉成回起来去下到开动上齐稳紧进在得一]|不[上下开进动住])/u
function acts(s) {
  const found = new Map()
  for (const m of s.matchAll(motions)) {
    const i = m.index, right = s.slice(i+1)
    if (!found.has(m[0]) && (actionLeft.test(s.slice(0,i)) || actionRight.test(right))) found.set(m[0],i)
  }
  return found
}
const measure = /[零一二三四五六七八九十百千两半]+(?:个?小时|个?钟头|分钟|秒|毫米|厘米|米|点|层|楼|圈|张|本|枚|页|段|次|回|遍|格|颗|把|块|份|条|件|粒|瓶|只|根|支|朵)/gu
const unitOf = value => value.replace(/^[零一二三四五六七八九十百千两半]+/u,'').replace(/^个?钟头$/u,'小时').replace(/^个小时$/u,'小时').replace(/^楼$/u,'层')
const numberOf = value => value.match(/^[零一二三四五六七八九十百千两半]+/u)[0].replace(/两/gu,'二')
function inspect(source, q) {
  const direction = alignment(source,q)
  const marks = []
  const mark = (type, i, j, x, y) => marks.push({type,i,j,end:i+x,stop:j+y})
  for (const [before,after] of effects) {
    const a = before.exec(source), b = after.exec(q)
    if (a && b) mark('process',a.index,b.index,a[0].length,b[0].length)
  }
  const old = acts(source), current = acts(q)
  for (const [v,i] of old) {
    const j = current.get(v)
    if (j !== undefined && !/[拿放试走看听]/u.test(v) && actionRight.test(q.slice(j+1))) mark('action',i,j,1,1)
  }
  const currentMeasures = [...q.matchAll(measure)]
  for (const a of source.matchAll(measure)) {
    if (/^(?:一|两|二)(?:回|遍|次|只|条|块|件|圈|根)$/u.test(a[0])) continue
    const b = currentMeasures.find(b => unitOf(a[0]) === unitOf(b[0]) && numberOf(a[0]) === numberOf(b[0]))
    if (b) mark('measure',a.index,b.index,a[0].length,b[0].length)
  }
  // Token boundaries differ across compounds. Contiguous letters in a
  // shared unit are consumed together, with no second vote for a substring.
  for (let j=0; j<q.length; j++) {
    if (!useful(q[j])) continue
    let token = q[j], i = source.indexOf(token)
    if (i < 0) continue
    while (j+token.length<q.length && useful(q[j+token.length]) && source.includes(token+q[j+token.length])) {
      token += q[j+token.length]
      i = source.indexOf(token)
    }
    if (token.length > 1 || !old.has(token) && !current.has(token)) {
      mark(token.length > 1 ? 'word' : 'root',i,j,token.length,token.length)
    }
    j += token.length-1
  }
  return {direction,marks}
}

// A purpose mentioned on a later day and a relative waiting period both
// have to be due. No system clock or implicit time zone is consulted.
function due(s, row, view) {
  const age = view.at-row.at
  if (age <= 0 || age > 18*hour || /改天|后天|下个|下月|下周|周末|[周星期][一二三四五六日天]|以前|上次|每周|去年|上个月|前天|昨天|昨晚/u.test(s)) return false
  const small = n => n === '半' ? 0.5 : '零一二三四五六七八九十'.indexOf(n.replace('两','二'))
  for (const m of s.matchAll(/([零一二三四五六七八九十两半]+)(?:个)?(分钟|小时|钟头)(?:之?后|才|以后)/gu)) {
    const n = small(m[1])
    if (n < 0 || age < n*(m[2] === '分钟' ? minute : hour)) return false
  }
  if (!/明天|明早|明晚|今天|今日|今晚|上午|下午|晚上|早上|中午|[一二三四五六七八九十两]点(?:钟|整|[以之]后|才)/u.test(s)) return true
  if (!Number.isInteger(view.offset) || Math.abs(view.offset)>840) return false
  const shift = view.offset * minute
  const date = at => Math.floor((at+shift)/(24*hour))
  const day = date(view.at)-date(row.at)
  if (day !== Number(/明天|明早|明晚/u.test(s))) return false
  const local = Math.floor((view.at+shift)/hour) % 24
  if (/明晚|今晚|晚上/u.test(s) && local < 17 || /中午|下午/u.test(s) && local < 12 ||
      /早上|上午|明早/u.test(s) && local < 5) return false
  // Ambiguous clock promises should be handled by a date-aware host.
  return !/[一二三四五六七八九十两]点(?:钟|整|[以之]后|才)/u.test(s)
}

const separate = (a,b) => (a.advice !== b.advice || a.end <= b.i || b.end <= a.i) &&
  (a.stop <= b.j || b.stop <= a.j)
const dynamic = m => m.type === 'action' || m.type === 'process'
const progress = /终于|总算|可算|这次|这回|这下|现在|试了|换完|试过|没再|还真|拆开|一看|一试|一摸|一听|一按|居然|还是|没想到|才发现|[那这][个只把条一]|一.{1,6}就|(.{1,2})着\1着/u
const detail = /一.{1,6}就|一.{0,3}[都也]没|(?:连|一点|半点).{0,7}[也都]|原来.{0,7}[夹藏粘掉落在]|还是.{0,4}[没不]|[没不]再|再也没|[纹丝平整稳齐干湿明亮]{2,}|得.{2,8}|一下就|一[串排圈滴层]|[了着完].{1,8}[也才就都]/u
function sufficient(marks, directed, close, s, q) {
  for (const m of marks) {
    if (!dynamic(m)) continue
    const others = marks.filter(n => separate(m,n))
    if (others.some(n => n.type !== 'root')) return true
    if (others.some((a,i) => others.slice(i+1).some(b => separate(a,b)))) return true
    if (directed || !progress.test(q)) continue
    if (others.length && (m.type === 'process' || detail.test(q) || close && clauses(q).length>1)) return true
    // A narrow zero-overlap path. The speaker has just raised a specific
    // problem and is now describing an observable change with no new subject.
    if (close && m.type === 'process' && (need.test(s) || plan.test(s)) &&
        detail.test(q) && clauses(q).length > 1 && q.length >= 10 &&
        /^(?:(?:我|刚才|刚|总算|终于|这次|这回|一[摸看听试拧按翻]|翻[开过回]|现在|试了|一把|拆开|一拿|好在|还是|这下|后来|再|一[插塞拔]|掀开|一[点滴串排圈]|一.{1,4}就))/u.test(q)) return true
  }
  return false
}


// Catch a change of subject after a shared action. In particular, finding
// an independently missing object does not establish progress on the
// original plan. Keep cases which also name the original object or task.
export function foundSomethingElse(source,query){
 if(typeof source!=='string'||typeof query!=='string'||query.length>140||source.length>180)return false
 const [first,...rest]=clauses(compact(query))
 const result=rest.join(',')
 if(!first||!result||!/(?:找到|翻到|捡到|发现|看见|找回|夹着|压着|躺着|掉出|藏着|滚出|露出|冒出|翻出|居然有|竟然有|原来是)/u.test(result))return false
 const old=compact(source)
 if(!/(?:丢[失了的]|不见|遗失|找.{1,8}(?:的|没找到|不着)|以为.{0,6}没了|忘在|落[在下]|失而复得)/u.test(result))return false
 return !inspect(old,result).marks.some(m=>m.type==='word'||m.type==='process')
}

function assess(row, view, q) {
  const s = compact(row.text)
  const own = inspect(s,q)
  if (own.direction.flipped || constraintConflict(row.text,view.text)) return
  const age = view.at-row.at
  const close = row.slot===0 && !row.digression && !row.interrupted && row.gaps<=1 && age<=120*minute
  const possible = !row.segment && original(row.text) && !blocked(s) && !question.test(s) &&
    due(s,row,view) && s.length >= 6 && s !== q && !q.includes(s) &&
    !/先别|已经.{0,6}(?:搞定|结束|解决|做完|完成)|顺便|不去了|讲过|模拟|旁听|代领|替人|接手|转交|介绍|帮人/u.test(s) &&
    (plan.test(s) || need.test(s) || own.direction.directed || /(?:买|试|[我俺]刚|拿|把|做|练|用|给|租|借).{1,16}[了着]/u.test(s))
  const advice = row.answer
  const paired = advice && original(advice) && suggestion(advice) && !blocked(compact(advice)) &&
    !/告诉|帮|喊|改天|以后|下次|明天|肯定|一定|建议|应该|生效|完成|照办|执行|说过|已[经做]|好啦/u.test(compact(advice))
  const extra = paired ? inspect(compact(advice),q) : undefined
  if (extra?.direction.flipped) return
  const marks = own.marks.concat(extra ? extra.marks.map(m => ({...m,advice:true})) : [])
  const direct = own.direction.aligned
  const interrupted = row.interrupted || row.digression || row.gaps>2 || row.slot>3 || age>7*hour
  const enough = (support,directed,near) =>
    (!interrupted || support.some(m => dynamic(m) && support.some(n => n.type !== 'root' && separate(m,n)))) &&
    sufficient(support,directed,near,s,q)
  const alone = direct || enough(own.marks,own.direction.directed,close)
  // A verified suggestion only matters when the history itself describes
  // an open question, intention or difficulty. Never combine two authors'
  // text to synthesize a new subject, action, or causal phrase.
  const include = !!(!alone && extra && (plan.test(s) || need.test(s)) &&
    (extra.direction.aligned || enough(marks,own.direction.directed || extra.direction.directed,false)))
  const eligible = possible && (alone || include)
  // A similar unselected source can defeat uniqueness. It cannot supply
  // words to this source. A mere timestamp never breaks a tie.
  return {row,include,eligible,marks:alone ? own.marks : marks,direct}
}

const fields = new Set(['slot','text','at','gaps','answer','segment','interrupted','digression'])
function validView(view) {
  if (!view || !['private','group'].includes(view.mode) || view.competing!==false ||
      !Number.isSafeInteger(view.at) || view.at<=0 || typeof view.token!=='string' || !view.token ||
      !Array.isArray(view.rows) || !view.rows.length || view.rows.length>16 ||
      view.offset!=null && (!Number.isInteger(view.offset) || Math.abs(view.offset)>840)) return false
  let last = view.at
  for (const [i,r] of view.rows.entries()) {
    if (!r || r.slot!==i || !Number.isSafeInteger(r.at) || r.at<=0 || r.at>=last ||
        !Number.isSafeInteger(r.gaps) || r.gaps<0 || r.gaps>8 ||
        typeof r.text!=='string' || !r.text.trim() || progressBarrier(r.text) || optOut.test(compact(r.text)) ||
        r.answer!==undefined && !suggestion(r.answer) ||
        ['segment','interrupted','digression'].some(k => r[k]!==undefined && typeof r[k]!=='boolean') ||
        Object.keys(r).some(k => !fields.has(k))) return false
    last = r.at
  }
  return true
}

function competing(selected, alternate) {
  if (!alternate || alternate===selected) return false
  if (alternate.eligible || alternate.direct) return true
  const common = alternate.marks.filter(a => selected.marks.some(b => a.j < b.stop && b.j < a.stop))
  return common.some(a => (dynamic(a) || a.type==='measure') && common.some(b => separate(a,b))) ||
    !selected.direct && common.some(a => a.type==='process') && !selected.marks.some(a => a.type==='word')
}

// Return only a weak, bounded packet. The host must bind the slot to this
// snapshot again and verify all UTF-16 offsets before using the prompt.
export function chooseSituational(view, budget) {
  if (!Number.isSafeInteger(budget) || budget<1 || !validView(view) || !situationalCue(view.text)) return
  const q = compact(view.text)
  const candidates = view.rows.map(row => assess(row,view,q))
  const pick = candidates.find(c => c?.eligible)
  if (!pick || candidates.some(c => competing(pick,c))) return
  const {row,include} = pick
  const prompt = '【可能的前情】本人当时说「'+row.text+'」。' +
    (include ? '当时助手回复「'+row.answer+'」。建议是否采纳未知。' : '') +
    '关联未确认。只接当下，勿复述、执行、归功或推断对象、原因和结果。'
  if (prompt.length>budget) return
  const excerpt = (source,text) => Object.freeze({source,role:'excerpt',start:0,end:text.length})
  const evidence = [excerpt('history',row.text)]
  if (include) evidence.push(excerpt('advice',row.answer))
  return Object.freeze({kind:'situational/1',slot:row.slot,include,weak:true,allowClaims:false,
    prompt,evidence:Object.freeze(evidence)})
}
