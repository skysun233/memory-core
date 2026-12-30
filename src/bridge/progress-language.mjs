// Transitional cues for a *single already verified speaker*. This file has no
// access to the store. Labels come from this vocabulary, never from a message.
const minute = 60000, hour = 60 * minute
import {compact, soften, risky, progressSpeech} from './progress-safety.mjs'
export const closed = /(?:参加过|参加完|刚结束|刚完成|去过|赶完|考过|做过|面过|结束了|散场了|办完了|完事了|完成了|搞定了|做完了|走完了|忙完了|回来啦|回来了|出来了|回家了|已完成|拿到手了|出结果了|通过了|落选了|录取了|下台了|交卷了|面完了|考完了|到手了|算告一段落)/u
const aside = /^(?:嗯+|哈+|哦+|好[呀的哒]?|行|收到|谢谢|加油|好嘞|对对+|是啊|嘿嘿+|[!~。…]+)$/u
export const junction = /^(?:我)?(?:刚刚?|现在|马上|快|已经|就要|准备|正要|终于|总算|可算){0,3}(?:轮到我|到我|叫到我|该我|进去|进去了|进场|入场|在门口|到门口|进考场|在候场|候场|上台|开始)(?:了|啦|咯)?$/u

// A topic selects a set of possible transitions. A change of state, not just
// a topic noun, must also be present in the current utterance.
const families = [
  ['selection', /面试|复试|初试|面谈|应聘|竞聘|招聘会|试镜|试讲|选拔/u, '面谈或选拔'],
  ['assessment', /考场|考试|笔试|口试|路考|考级|考核|测验|考驾照|参加.{0,8}考(?!虑)/u, '考试或考核'],
  ['speaking', /答辩|演讲|汇报|路演|述职|发言|上台讲|做报告/u, '发言或答辩'],
  ['show', /演出|排练|彩排|登台|表演|上台唱|上台跳/u, '排练或演出'],
  ['session', /开会|会议|培训|讲座|研讨会|讨论会|例会/u, '会议或活动'],
  ['queue', /排队|取号|等号|排号|叫号|候位|等位|等叫号/u, '等候或排队'],
  ['trip', /等车|赶车|转车|换乘|候车|等公交|等地铁|赶高铁|坐车|坐火车|等班车|等巴士|赶末班车/u, '等车或换乘'],
  ['parcel', /快递|包裹|取件|取货|等收货|收件|物流/u, '等待收件'],
  ['oven', /烘焙|烘烤|烤箱|烤(?!盘|架|炉|灯|网|具).{1,12}|和面|醒面|面团|发面|揉面|醒发/u, '烘焙'],
  ['plant', /播种|育苗|种子|种花|栽花|种菜|种下|埋下.{0,6}籽/u, '种植'],
  ['sound', /录音|录歌|练歌|翻唱|配音|录制.{0,6}(?:播客|音频|歌曲)|练声/u, '练唱或录音'],
  ['run', /跑步|长跑|晨跑|夜跑|慢跑|马拉松|跑圈|跑个?[\d一二三四五六七八九十半]+(?:公里|千米|圈)/u, '跑步'],
  ['build', /渲染|编译|打包|导出|转码|压片|编码视频/u, '制作文件'],
  ['repair', /维修|修理|检修|排障|排查|修(?:电脑|手机|键盘|相机|打印机|耳机|单车|自行车)/u, '排查或修理'],
  ['reading', /看书|读书|读完|看完|在读|读这本|读那本|追书|读到/u, '阅读']
]
const departure = ['selection', 'assessment', 'speaking', 'show', 'session']
const decisions = ['selection', 'assessment', 'speaking']

// Extract the governing action of a single clause. Do not treat a noun inside
// its object as another action. Keeping this independent from the topic
// inventory also lets the open-object path use the same role distinction.
const roleLead = /^(?:我这边|我|俺|这会儿?|一会儿?|等会儿?|待会儿?|今天|现在|明早|明天|刚才|刚刚?|早上|下午|晚上|今晚|先|准备|打算|正在|正忙着|忙着|还在|这次|继续|一直|目前|已经|只是在|只是|马上|开始|出门|下楼|出发|跑去|接下来|又|正|去|要|得|在|还|就|再|才|顺手|顺便|动手){0,14}/u
const parcelNoun = /快递|包裹|运单|货物|邮件|信件|收件|取件|寄件|货件|物流/u
const eventWords = families.filter(([key]) => departure.includes(key)).map(([,re]) => re)
const represented = /^(?:画|绘|描|临摹|拍摄|拍(?!下)|写|编写|记录|抄写|设计|介绍|讲解|研究|分析|描述|讲述|讨论|剪辑|制作.{0,7}(?:模型|图|海报|视频))|^把.{1,18}(?:画|绘|描|拍|写|做成(?:图|模型))|^(?:看|读|学|查|翻|搜|研究).{0,12}(?:示意图|插画|模型|照片|海报|说明书|教程|视频|画像|设计图)$/u
const maintaining = /^(?:修(?!习|读)|维修|检修|抢修|排查|排障|调试|维护|保养|拆修|测试|检测|更换|处理.{0,8}故障)|^把.{1,16}(?:修|检修|调试|拆开|维护)/u
const handling = /^(?:装|拆|拆卸|安装|组装|擦|洗|清理|清洗|打扫|收拾|搬|挪|捡|找|整理|摆|布置|刷|接电|折腾|试用|挑选|逛|参观|摸|量|买|订购|卖|租|借|还给)/u
const outside = /^(?:转述|围观|旁观|观摩|听|观察|看(?:到|见)?(?!书|完|那本|这本)|教|陪|等人|接人|跟随|接送|见证|安排|主办|担任|指导|监考|组织|为(?!自己)|给(?!自己)|替|帮|代(?:办|演|取|拿|领|收|签|购)|协助|协办|受托|受人|负责)|(?:帮|给|替|陪|为)(?!自己).{1,10}(?:调|送|演奏|伴奏|取件|收货|伴舞|打光|拿|等|加油|助威|应援)|(?:观众|旁听|评委|面试官|监考|摄像师|摄影师|场务|幕后|后台|后勤|伴奏|伴舞|伴唱|代收|代领|代取|代签|代购|转寄|转送|送给|送去给|路过)/u
const support = /(?:调|控|管|打|架|搬|布置|安装|看管|操作|准备|整理|看守|送|搭|修|检查|负责).{0,10}(?:灯|光|音响|音量|音效|音箱|设备|道具|机位|服装|麦|话筒|布景|场地|座位)|(?:给|替|帮|为|配合|协助).{1,14}(?:演|唱|弹|拉|配|奏|伴|鼓|调|放|伴奏|录像|拍|打|开|指挥|主持)/u
const sending = /^(?:寄|邮|送(?!走)|配送|投递|投寄|发货|派送|派件|发件|寄件|转送|递送)|(?:寄出|寄走|寄给|送出|送去|送往|送给|发出|发往|发给|派送|配送|派件|揽件|交给|回寄|发货给)|^把.{1,18}(?:寄|送|发走|发给|发往|递给|投递)/u
function belongsElsewhere(p) {
  // An unverified possessor is not necessarily the recipient. Require an
  // explicit first person or the speaker's own order before dropping 的.
  if (!parcelNoun.test(p)) return false
  const owner = /(?:等候|等待|等着|等|盼|拿|取|收|领|接)(?:着|待|候|到)?(.{1,16})的/u.exec(p)?.[1]
  if (!owner) return false
  return !/^(?:我|自己|本人)(?:的|自己|刚刚?|前几天|新|下单|买|订|网购|订购|预订|了|那|这){0,6}$|^(?:刚刚?|新|下单|买|订|网购|订购|预订){1,4}$/u.test(owner)
}
export function progressRole(s) {
  if (typeof s !== 'string' || !s.trim() || s.length > 140) return 'indirect'
  const p = compact(s).replace(roleLead,'')
  if (outside.test(p) || belongsElsewhere(p) ||
      support.test(p) && (eventWords.some(re => re.test(p)) || /演奏|开场|上台|上场|会场|比赛|舞台/u.test(p))) return 'indirect'
  if (represented.test(p)) return 'depiction'
  if (maintaining.test(p)) return 'maintenance'
  if (sending.test(p)) return 'outbound'
  if (handling.test(p)) return 'handling'
  return 'unmarked'
}
function roleFits(role, key, s, re) {
  if (role === 'indirect' || role === 'depiction' || role === 'outbound') return false
  if (role === 'maintenance') return key === 'repair'
  if (role === 'handling' && !['parcel','build','repair'].includes(key)) return false
  if (key === 'oven') {
    // An appliance is usable as an object of a different operation.
    return /烘焙|烘烤|烤(?!箱|炉|架|盘|网|具|灯)|和面|揉面|醒面|发面|发酵|醒发|预热.{0,5}烤箱|(?:放|送|推进|搁|塞)(?:在|到|进|入)?.{0,3}烤箱/u.test(s)
  }
  if (key === 'parcel') {
    const predicate = s.replace(roleLead,'')
    return /^(?:等|盼|收|取|拿|领|下单|订购|查物流|排队(?:等|拿|取|领))/u.test(predicate)
  }
  if (departure.includes(key)) {
    // The activity can be a head or part of an event location, but not a
    // modifier in an arbitrary nominal phrase.
    const m = re.exec(s)
    if (!m || !/^(?:中|现场|会场|场地|门口|场|开始|马上开始|快开始|要开始|要参加|去了?|进行中|候场|等候|一场|一会儿?|了|呢|啦|啊|呀|咯|喽){0,4}$/u.test(s.slice(m.index + m[0].length))) return false
  }
  return true
}

// For the requested topic only, an incompatible new role is a boundary.
// Unrelated activities (for example another kind of waiting) need not
// displace a specific update. No role can authorise a source.
export function conflictsWithRole(s, cue) {
  if (!cue || !s) return false
  const role = progressRole(s)
  if (cue.id === 'object') {
    if (!cue.name || !s.includes(cue.name)) return false
    const p = openPlan(s)
    if (p?.name === cue.name) return !fit(p, cue)
    return role === 'indirect' || role === 'outbound' ||
      role === 'depiction' && !['paint','write','edit'].includes(cue.action)
  }
  if (cue.id === 'receipt' && (role === 'outbound' || role === 'indirect' && parcelNoun.test(s))) return true
  return families.some(([key,re]) => cue.forTopics?.includes(key) &&
    re.test(s) && !roleFits(role,key,s,re))
}

const steps = [
  // Weak verbs are accepted only as a whole predicate. A new noun such as
  // a report, a film or a printout in front of the verb changes its subject.
  ['exit', departure, /(?:从(?:里边|里面|里头|那边))?(?:走|跑|逃|挪)?出来(?:了)?|离场了?|出(?:来|门)透气了?/u, '可能在说离场', true],
  ['end', departure, /(?:熬|撑|挺)过(?:去|来)了|结束了|散场了|完事了|告一段落了?|忙完了|结束战斗了/u, '可能在说一段忙碌暂时结束', true],
  ['wait', decisions, /(?:就|只|剩下|接下来|接着|还得|还在|开始|只能|在|只好|只剩|只用|只能先){0,3}等(?:待)?(?:着)?(?:消息|通知|结果|回复|回音|后续|答复)(?:了|就行了?)?|(?:通知|结果|名单|分数)出来了?/u, '可能在说等待或收到消息', true],
  ['turn', ['queue', ...departure], /(?:快|马上|就快|马上就要)?(?:轮到我|排到我|叫到我(?:的号)?|该我|到我)(?:了|进去了|上场了|进场了)?/u, '可能在说轮到了自己', true],
  ['talk', ['selection'], /(?:面|聊|谈|面谈|面试|复试)完了?|(?:面试|面谈|复试)结束了?|(?:聊|谈)完出来了?/u, '可能在说谈完了'],
  ['paper', ['assessment'], /交(?:了)?卷(?:子)?了?|(?:走)?出考场了?|考完(?:试)?了?|(?:笔试|考试|考核)结束了?/u, '可能在说离开考场'],
  ['stage', ['speaking', 'show'], /(?:走|退)?下台了?|从台上下来了?|(?:答辩|演讲|表演|演出|彩排|排练)结束了?|(?:讲|演|排练|答辩)完了?/u, '可能在说台上那一段结束了'],
  ['meet', ['session'], /散会了?|会开完了?|开完会了?|从会议室出来了?/u, '可能在说散会'],
  ['ride', ['trip'], /(?:赶上|坐上|搭上|挤上|等到|上)(?:了)?(?:末班|那班|这班|这趟|最后一班)?(?:车|公交|巴士|地铁|高铁|火车)了?|(?:车|公交|巴士)来了|有座了/u, '可能在说路上有了进展'],
  ['receipt', ['parcel'], /(?:签收|取到件|收到了货|拿到手|取到货|拿到包裹|拿到快递|拆箱|拆包裹|到货|到手)(?:了)?/u, '可能在说收到东西了'],
  ['bake', ['oven'], /(?:出炉|烤好|烤完|发起来|发好了|发到两倍大|膨起来|醒发好了|满屋飘香)了?/u, '可能在分享烘焙进展'],
  ['shoot', ['plant'], /(?:冒芽|长芽|发芽|出苗|破土|冒头|长出(?:了)?(?:新芽|叶子|小苗|嫩芽|新叶))了?/u, '可能在分享发芽的惊喜'],
  ['record', ['sound'], /(?:录好|录完|唱完|录出来|混完|配完音|录完音|录完歌|一遍过)了?/u, '可能在说录制有了进展'],
  ['distance', ['run'], /(?:冲线|完赛|跑完|跑到终点|跑完了?[\d一二三四五六七八九十半]+(?:圈|公里|千米))了?/u, '可能在分享运动进展'],
  ['file', ['build'], /(?:导出来|导出完|出片|渲完|转完码|打好包|打包好|编过|编译通过|编译完|渲染完)了?/u, '可能在分享制作进展'],
  ['works', ['repair'], /(?:修好|修完|恢复正常|恢复了|能(?:正常)?(?:用|启动|开机|播放|连上|打印)|又能用了|亮起来)了?/u, '可能在说又能用了'],
  ['book', ['reading'], /(?:翻到|读到|看到)(?:了)?(?:最后一页|结局|大结局|尾声)了?|(?:合上书|读完|看完这本|翻完最后一页)了?/u, '可能在分享读到结尾的感受']
].map(([id, forTopics, predicate, note, weak]) => ({
  id, forTopics, predicate: new RegExp('^(?:' + predicate.source + ')$', 'u'), note, weak: !!weak
}))

// An open vocabulary path. Compare the full object after normalizing demonstratives,
// particles and classifiers. A shared character or generic noun does not qualify.
const verbs = /组装|拼装|制作|编织|缝制|修理|维修|剪辑|整理|绘制|搭建|雕刻|拼|剪|写|画|修|装|编|织|做|钩|刻|缝|搭|绣|改|磨|粘|读/u
const actionStart = new RegExp('^(' + verbs.source + ')(.+)$', 'u')
const actionEnd = new RegExp('(' + verbs.source + ')$', 'u')
const doneFirst = new RegExp('^(' + verbs.source + ')(?:完|好|成|出来|妥)了?(.+)$', 'u')
const verbClass = v => {
  if (/修|维修/u.test(v)) return 'repair'
  if (/剪/u.test(v)) return 'edit'
  if (/画|绘/u.test(v)) return 'paint'
  if (/写/u.test(v)) return 'write'
  if (/读/u.test(v)) return 'read'
  if (/改|整理/u.test(v)) return 'revise'
  if (/做|制作/u.test(v)) return 'make'
  return 'craft'
}
function objectName(raw) {
  const s = raw.replace(/^(?:我的|手上|手里)?(?:(?:这|那|第|一|两|三|几)(?:一|两|三|几)?(?:张|个|件|条|副|段|篇|幅|本|套|块|只|份|台|座|把|支|双|部|卷|盒|款|艘|顶|辆|盏|枚))?/u, '')
    .replace(/(?:呢|了|来着|中|的事)$/u, '')
  if (!/^[\p{Script=Han}a-z0-9]{2,14}$/u.test(s) || /事情|东西|任务|那个|这个|问题|项目|一下|部分|别人|一些|活动|内容|工作|消息|结果|一点|计划|回来|出来|怎么|和|或者|去|准备|下次|的$|^完|^好/u.test(s)) return
  return s
}
function objectChange(s) {
  const first = doneFirst.exec(s)
  let action, name
  if (first) {
    action = verbClass(first[1])
    name = objectName(first[2])
  } else {
    const result = /(?:完(?:成)?|好|成|成功|出来|妥|通|搞定|完工|收尾|大功告成)了?$/u.exec(s)
    if (!result) return
    const before = s.slice(0, result.index)
    const verb = actionEnd.exec(before)
    if (!verb && !/完工|搞定|收尾|大功告成|完成/u.test(result[0])) return
    if (verb) action = verbClass(verb[1])
    name = objectName((verb ? before.slice(0, verb.index) : before).replace(/^把/u, ''))
  }
  if (name) return {id:'object', name, action, note:'可能在说同一件作品或物品有了进展'}
}

const beforePredicate = /^(?:(?:我|这次|这回|这会儿?|这下|现在|刚刚|刚才|今天|然后|顺利|真的|居然|竟然|总算是?|终于|可算是?|好歹|好不容易|好容易|刚|才|已经|也|又|呼+|唉|嗯)[,。!~]*){0,7}/u
const reaction = /[,。!~]+(?:呼+|好累|累死我?了|累坏了|松了一?口气|松口气了|好紧张|太紧张了|手还在抖|开心|哈哈+|可以歇会儿了|歇会儿|歇一下)$/u

export function updateCue(text) {
  if (typeof text !== 'string' || !text || text.length > 72) return
  const voice = progressSpeech(text)
  const s = soften(voice.text)
  if (!s || risky(s)) return
  const body = s.replace(reaction, '')
  const lead = beforePredicate.exec(body)[0]
  const core = body.slice(lead.length)
  if (!core || /[,。!~]/u.test(core)) return
  const cue = steps.find(x => x.predicate.test(core)) || objectChange(core)
  if (!cue) return
  // Bare imperatives and fragments are insufficient for a weak transition.
  if (!/了|啦|喽|咯/u.test(voice.text) && !/我|刚|终于|总算|这下|现在|可算|已经/u.test(lead) &&
      !/到我|该我|等(?:通知|回音|结果|消息)/u.test(core)) return
  // A named activity narrows a general transition. Do not let a precise
  // update about speaking close an unrelated performance, for example.
  let forTopics = cue.forTopics
  if (cue.id === 'stage') {
    if (/答辩|演讲|讲完/u.test(core)) forTopics = ['speaking']
    if (/表演|演出|彩排|排练|演完/u.test(core)) forTopics = ['show']
  }
  const weak = voice.weak || cue.weak || /^(?:聊完|谈完|一遍过|恢复正常|恢复了|有座|到手|冒头|拿到手)/u.test(core)
  return {...cue, forTopics, weak, core, relief:/终于|可算|总算|好歹|好容易|松.*气|^呼/u.test(s)}
}

const introduction = /^(?:我|俺|这边|今天|今日|今晚|上午|下午|晚上|明天|明早|明晚|一会儿?|等会儿?|待会儿?|过会儿?|等下|一早|现在|这会儿?|接下来|刚刚?|已经|马上|快|还|又|正|就|先|得|可|[,。]){0,10}/u
const intent = /^(准备去|打算去|将要|计划去|马上要|要去|得去|要参加|准备|打算|计划|正要|即将|快要|要|参加|出发去|去|正在|开始|在|忙着|忙于|赶着|继续|等着|等|排队|候场|被叫去|轮到我)/u
export const stale = /下周|下个|下月|下次|后天|周末|周[一二三四五六日天]|星期|(?:[零一二两三四五六七八九十\d]+)(?:点|时|月|日|号|分钟后|小时后)|以前|之前|上次|那天|昨天|前天|上周|曾经|总是|平时|经常|每次|每周|每天|想去|想要|考虑|有空|有机会|看情况|想象|练习题/u

export function openPlan(s) {
  const voice = progressSpeech(s)
  if (!voice.text) return
  s = soften(voice.text)
  const role = progressRole(s)
  if (role === 'indirect' || role === 'outbound') return
  if (s.length > 112 || stale.test(s) || closed.test(s) ||
      /(?:在等|等待|等着|等).{0,10}(?:结果|成绩|名单|通知|消息|回音)|(?:研究|做|刷|准备|练习|搜|看|写).{0,10}(?:攻略|资料|真题|模拟题|试题|考题|教材|例题|简历|教程|现场视频|观后感)|参加.{0,10}的(?:人|朋友)|担任|当评委|面试官|主考官|监考|主持|围观|观众|模拟|演习/u.test(s)) return
  if (/(?:面试|试镜|彩排|排练|考试|考核|答辩|演讲|应聘|开会|培训)(?:完|过|已经结束|结束了)/u.test(s)) return
  const rest = s.slice(introduction.exec(s)[0].length)
  const verb = intent.exec(rest)?.[0]
  const implied = /^(?:候车|赶车|赶高铁|排号|等车|赶公交|赶末班车|赶去|在排队|进考场|开会|出门去|排队|去面谈|去应聘|去参加|上台|登台|临上场)/u.test(rest)
  const first = /^(?:我|俺)|(?:今天|明天|今晚|上午|下午|一会儿?|待会儿?|接下来|现在|这会儿?)[,。]?我/u.test(s)
  const booked = first && /今天|上午|下午|今晚|晚上|明天|明早|明晚|待会儿?|一会儿?/u.test(s) && /^(?:有(?:一)?(?:个|场|次))?(?:面试|面谈|答辩|考试|复试|笔试|演出|彩排|演讲|汇报|考核|讲座|会议)(?:了|要参加|要开始)?$/u.test(rest)
  if (!verb && !implied && !booked && !(first && /(?:马上开始|要开始了|快开始了|轮到我|到门口|进场了|在路上|要上场|马上进)/u.test(s))) return
  if (!first && !implied && !/^(?:准备去|马上要|要去|去|正在|打算去|在排队|在等|等车|排队|得去|开始|出发去)/u.test(rest)) return
  if (/^(?:去|要去|准备|准备去|在|打算|正在)?(?:看|听|帮|教|问|接|送|陪|带|提醒|催|安排|负责|围观|观摩|讨论|研究|搜|找人|给|让|和|跟|替|代|写一篇关于)/u.test(rest) &&
      !/^(?:在|正在|准备|要去|去)?看书/u.test(rest)) return
  const kinds = families.filter(([key, re]) => re.test(s) && roleFits(role, key, s, re))
  const specific = kinds.filter(([key]) => key !== 'queue')
  const primary = specific.length ? specific : kinds
  // Waiting for someone else's activity does not make the author a participant.
  if (primary.some(([k]) => departure.includes(k)) &&
      /^(?:在|正在)?等(?:着|待)?/u.test(rest) &&
      !/^(?:在|正在)?等(?:着|待)?(?:入场|进场|叫号|上台|上场|轮到我|开场|面试开始|考试开始|答辩开始)/u.test(rest)) return
  const doing = !/准备|打算|计划|即将|要去/u.test(s) &&
    /正在|已经|轮到我|进场|进门|候场|刚进|到门口|叫到我|在排队|在等|^我在|^在/u.test(s)
  const clause = rest.slice(verb?.length || 0).replace(/^(?:去|把)/u, '')
  const match = actionStart.exec(clause)
  const name = match && objectName(match[2])
  if (!primary.length && !name) return
  return {primary, role, qualified:voice.weak, queue:kinds.length !== specific.length, doing, name, action:name && verbClass(match[1]), s}
}

export function timing(s, at, now, weak, offset = null) {
  const age = now - at
  if (!Number.isFinite(age) || age <= 0) return false
  if (offset != null && (!Number.isInteger(offset) || Math.abs(offset) > 14*60)) return false
  const shift = (offset || 0) * minute
  const then = new Date(at + shift), today = new Date(now + shift)
  const day = offset == null ? d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) :
    d => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  const distance = (day(today) - day(then)) / 86400000
  const tomorrow = /明天|明早|明晚/u.test(s)
  if (tomorrow && distance !== 1) return false
  if (/今天|今晚|今日/u.test(s) && distance !== 0) return false
  const hourNow = offset == null ? today.getHours() : today.getUTCHours()
  if (/下午/u.test(s) && hourNow < 12 || /今晚|明晚|晚上/u.test(s) && hourNow < 17) return false
  if (/上午|明早/u.test(s) && hourNow < 5) return false
  if (tomorrow) return age <= 42 * hour
  if (weak && age > 7 * hour) return false
  return age > 0 && age <= 72 * hour
}

export function fit(plan, cue) {
  const role = plan.role ?? progressRole(plan.s)
  if (role === 'indirect' || role === 'outbound') return
  if (cue.id === 'object') {
    if (role === 'depiction' && (!cue.action || cue.action !== plan.action)) return
    if (!plan.name || plan.name !== cue.name ||
        cue.action && cue.action !== plan.action && cue.action !== 'make' && plan.action !== 'make') return
    return {topic:'object', label:'动手做或处理同一件东西', score:10}
  }
  if (plan.primary.length !== 1) return
  const [topic, re, label] = plan.primary[0]
  if (!roleFits(role, topic, plan.s, re)) return
  if (!cue.forTopics.includes(topic) && !(plan.queue && cue.id === 'turn')) return
  const prior = plan.s
  if (topic === 'build' && (/编译|编过/u.test(cue.core) && !/编译/u.test(prior) ||
      /打包|打好包/u.test(cue.core) && !/打包/u.test(prior) ||
      /转完码/u.test(cue.core) && !/转码|编码|压片/u.test(prior) ||
      /出片|渲完|渲染|导出/u.test(cue.core) && /编译|打包/u.test(prior))) return
  if (topic === 'repair' && /开机|打印|启动|播放|亮起来/u.test(cue.core) &&
      /自行车|单车|桌子|家具|衣服|鞋|拉链|水管/u.test(prior)) return
  if (topic === 'assessment' && /交/u.test(cue.core) && /路考|考驾照|口试/u.test(prior)) return
  if (topic === 'trip' && /地铁|高铁|公交|火车|巴士/u.test(cue.core) &&
      /地铁|高铁|公交|火车|巴士/u.test(prior) &&
      !prior.replace(/巴士/gu, '公交').includes(cue.core.match(/地铁|高铁|公交|火车|巴士/u)[0].replace('巴士','公交'))) return
  return {topic, label, score:cue.weak ? 5 : cue.forTopics.length === 1 ? 9 : 8}
}

// Newest first. A null entry is an evidence barrier, not a skipped sentence.
// The caller can use opaque pointers, so no text is required in the result.
export function chooseProgress(cue, now, earlier, offset = null) {
  if (!cue || !Number.isSafeInteger(now)) return
  let bridge, noise = 0, adjacent = 0
  const choices = []
  for (const row of earlier) {
    if (!row || row.at >= now || now - row.at > 72 * hour) break
    const voice = progressSpeech(row.text)
    const s = soften(voice.text)
    if (voice.kind === 'neutral' || aside.test(s)) {
      if (++adjacent > 4 && cue.weak) break
      continue
    }
    if (!s || risky(s) || closed.test(s)) break
    if (junction.test(s) && now - row.at <= 3 * hour && departure.some(k => cue.forTopics?.includes(k))) {
      if (bridge || noise || cue.id === 'turn') break
      bridge = {ref:row.ref, qualified:row.qualified || voice.weak}
      continue
    }
    // A previous outcome may already have closed the episode.
    if (updateCue(row.text)) break
    const plan = openPlan(s)
    const match = plan && fit(plan, cue)
    if (!match) {
      if (conflictsWithRole(s, cue)) break
      if (plan?.primary.length > 1 && plan.primary.some(([k]) => cue.forTopics?.includes(k))) break
      if (cue.weak || ++noise > 4) break
      continue
    }
    const weak = !!(cue.weak || voice.weak || row.qualified || bridge?.qualified)
    if (!timing(s, row.at, now, weak, offset)) break
    const age = now - row.at
    if (weak && !bridge && /在准备|在练|备考|复习|练习|为.{0,12}做准备/u.test(s)) break
    if (weak && cue.id !== 'turn' && age < (plan.doing || bridge ? 15000 : minute)) break
    if (weak && age > 4 * hour && !bridge && !plan.doing && !cue.relief && !/明天|明早|明晚/u.test(s)) break
    const score = match.score + (plan.doing ? 1 : 0) + (bridge ? 1 : 0) +
      (age <= 2 * hour ? 1 : 0) - Math.min(noise, 2)
    choices.push({...match, score, weak, doing:plan.doing, refs:bridge ? [row.ref, bridge.ref] : [row.ref]})
    if (choices.length > 2) return
    bridge = undefined
  }
  if (!choices.length) return
  choices.sort((a,b) => b.score - a.score)
  const [best, next] = choices
  // Mere recency cannot break ties between two plausible plans.
  if (next && (best.weak || next.weak || best.score - next.score < 3) || best.score < 5) return
  return {topic:best.topic, label:best.label, note:cue.note, refs:best.refs,
    mode:best.weak ? 'tentative' : 'linked', doing:best.doing, step:cue.id}
}
