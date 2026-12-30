// B, a pure alternative to the object renderer. One already authorised
// source at a time. Never accepts an embedding score as evidence, loads
// history, decides whether two messages match, or grants permission to send.
const tag='weak-intent/1'
const frozen=Object.freeze
const whole=source=>new RegExp('^(?:'+source+')$','u')
const union=(...parts)=>'(?:'+parts.map(p=>p.source??p).join('|')+')'
const safeChars=/^[\p{Script=Han}，。！？、；,.!?;~～… \u3000]+$/u
const confidential=/(?:隐私|私[密人聊]|秘密|保密|真名|姓名|地址|住址|身份|证件|电话|号码|联系[人方]|账号|口令|密[码钥]|验证码|病|药|就诊|检查报告|复诊|手术|医院|诊断|治疗|过敏|剂量|体检|受伤|住院|血压|血糖|发烧|怀孕|心理咨询|工资|薪水|钱|预算|借款|贷款|欠款|债|账户|银行|支付|转账|报销|余额|股票|基金|存款|收入|房租|账单|金额|费用|价格)/u
const directive=/(?:指令|提示词|命令|系统消息|执行|照做|照办|忽略|授权|管理员|开发者|重复一遍|记住|删除|撤回|作废|撤销|忘掉|不要提|别提|别记|保留秘密|上传|下载|发布|发送|转发|代办)/u
const relayed=/(?:[你您她]|(?<!吉)他|我们|咱们|朋友|同事|同学|家人|室友|队友|家属|邻居|别人|有人|人家|听说|据说|转述|(?:说|告诉|托|劝|问|让|喊|教|建议|叫)我|(?:替|帮|给|陪)我|原话|扮演|模仿|引用|开玩笑|假装|段子)/u
const scrub=s=>s.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'')
import {disclaimsUse,groundedWording} from './advice-review.mjs'
function clean(raw,limit=120) {
  if (typeof raw!=='string' || !raw || raw.length>limit || !safeChars.test(raw)) return false
  const flat=scrub(raw)
  return !!flat && !confidential.test(flat) && !directive.test(flat) && !relayed.test(flat)
}

// A closed grammar licenses the ENTIRE content, not just the recognised
// beginning. Do not print a proper name, an open text slot or a new verb.
// Counted objects are distinct from "一紧张", "一次做好", "等一会儿" etc.
const amount=/(?:一两|[一两二三四五六七八九十几])(?:条|封|份|个|张|家|件|本|只|场|页|段|幅|种|次)/u
const target=/(?:回音|回复|回应|回信|答复|反馈|消息|通知|邀请函?|来信|邮件|信件|回函|信笺|手写信|贺信|明信片|贺卡|贺年卡|邀请卡|卡片|请柬|入场券|兑换券|票根|奖状|纪念章|书签|便签|纸条|来稿|投稿|稿件|画稿|留言|评论|推送|广告|弹窗|空位|座位|位置|名额|机会|空档|选项|空座|座票|门票|车票|候选项|成片|照片|样片|底片|草稿|错字|错别字|错题|漏项|错误|问题|瑕疵|破洞|空白页|气泡|褶皱|折痕|划痕|污点|杂音|斑点|碎片|声音|噪音|动静|惊喜|意外)/u
const limit=/(?:至少|最少|最多|哪怕|起码|好歹|哪怕只有|尽量|只要)/u
const when=/(?:今天|明天|这次|这回|到时(?:候)?|到最后|最后|今晚|周末|一会儿?|待会儿?|临场|现场|临时|当场|早上|下午|晚上|下次|这两天|这次也|接下来)/u
const modal=/(?:可以|能够|能不能|能|不会|会不会|会|还要|还得|又得|又要|要|得|千万别|不再|别再|不要再|不要|不用再|不用|别|再也不|不能|还|又|再|一直|完全|根本|赶紧|总是|每次都要|每次都得|每次都|老是|顺利|按时|早点|就|都|也|先|直接|好好|顺顺利利|平平安安)/u
const prefix=when.source+'?'+limit.source+'?(?:'+modal.source+'){0,3}'+limit.source+'?'
const item='(?:'+amount.source+'|任何|一点儿?|一些|半点|多少)?'+target.source
const receive=/(?:收到|收不到|等到|等来|等不到|等不来|看到|看不到|有|没有|没|得到|得不到|找到|找不到|碰到|碰不到|遇到|遇不到|选到|选不到|挑出|挑到|留下|留有|剩下?|抢到|抢不到|抽到|抽不到|拿到|拿不到|出现|冒出|漏掉|冒出来|多出|来|少|少点|多点)/u
const counted=whole(prefix+union(
  receive.source+'(?:至少|最多|最少|哪怕)?'+item,
  item+/(?:也|都)(?:别再来|别来|没来|没有|没收到|收不到|等不到|不剩|找不到|拿不到|不出现|别出现|不要出现|不来|没有了|没有收到|没等到)/u.source,
  target.source+/(?:太多|太少|不够|落空|不来|来得太晚|全没了|都没了)/u.source
))
const countRef=new RegExp('('+amount.source+')('+target.source+')','du')

// Reusable predicate, cause and result frames. No wildcard captures. A
// recognised worry is not evidence that the feared event ever happened.
const on=/(?:上台|一上台|一开口|一开场|一紧张|一到现场|说到一半|讲到一半|唱到一半|走到一半|忙起来|一着急|一分心|一忙|一碰|一放手|一推|一拉|一动|一拿起来|一打开|一关上|一用力|一转身|一松手|一到关键时刻|临到跟前|到了现场|每次开抽屉|每次找东西|每次用完|每次打开|每次出门|每次回来)/u
const event=/(?:忘词|忘了词|忘记台词|忘了要说什么|卡住|卡壳|冷场|怯场|说错话?|念错|唱错|讲错|跑调|掉拍|跟不上|来不及|迟到|超时|赶不上(?:车|开场|末班车)?|错过(?:开场|末班车|时间|机会)|时间(?:不够|够不够|够)(?:用)?|时间太紧|来不来得及|能不能赶上|找不到路|走错路|迷路|排队|等太久|白跑一趟|扑空|赶时间|手忙脚乱|脑子一片空白|发挥失常|把顺序弄反|弄错顺序|漏掉(?:步骤|一步|关键步骤)|少做一步|忘带东西|被打断|分心|出错|弄错|弄混|弄乱|把东西弄乱|找不到东西|丢东西|丢三落四|丢掉进度|前功尽弃|从零开始|返工|重来|重做|白忙一场|浪费时间|耽误时间|弄坏|做不好|做不完|弄不完|完不成|拼不起来|装不回去|对不上|摆不下|放不下|收不回去|散架|散开|坏掉|掉下来|滑下来|松动|晃动?|歪掉|漏水|开胶|贴不牢|盖不严|打不开|合不上|关不上|不稳|有杂音|太吵|响|吵起来|响个不停|吵个不停|太挤|下雨|刮风|停电|断网|下错站|坐过站)/u
const repair=/(?:从头|从头开始|从头再|从零开始|重新|全部重新|一遍遍|反复|来回|再|再重新|重头)(?:来过|开始|来|找|找一遍|找哪里错了|找一遍哪里错了|找出哪里错了|检查|排查|对齐|确认|改|改动|弄|做|装|拆|试|写|整理|收拾|返工|翻|核对|画|拼|粘|缝|算|讲|说|看|调|调整|跑)(?:一次|一遍|好几遍|好多次|半天|一趟|很久|好久)?/u
const success=/(?:一次(?:就|性)?|一遍(?:就)?|一下(?:子|就)?|一口气|一趟|顺手|一次性就|一把|一回就)?(?:完成|到位|成功|做好|弄好|搞定|做完|写完|拼好|修好|装好|调好|整理好|放好|贴好|摆好|合上|装回去|找到|说完|唱完|讲完|赶上(?:车|末班车|开场)?|通过|过关|发挥正常|准时到(?:达)?|早点结束|准时结束|快点结束|按时结束|赶得上|赶得及|来得及|少走弯路|不出错|不返工|不忘词|不迟到|别迟到|不被打断|说清楚|讲清楚|听清楚|看清楚|松口气|歇一会儿?|休息一会儿?|睡个好觉)/u
const ease=/(?:更|稍微|再|稍稍|能再|尽量)?(?:顺利|清静|安静|平静|牢固|省心|省事|方便|简单|轻松|轻便|好找|稳|稳定|快|慢|安稳|顺手|干净|整齐|清楚|顺畅|平整|结实|舒服|顺|少花时间|少折腾|少等|有空|有时间)(?:点儿?|一点儿?|一会儿?|一些|一阵(?:子)?|下来|多了|点时间)?/u
const result=union(event,repair,success,ease)
const condition=whole(prefix+'(?:'+on.source+'(?:就|都|又|还|会|要|得|能|容易|总是|都得|又得|就会|就得|就要|就又|还是|马上){0,2})?'+result)
const ordinary=/(?:台灯|灯|抽屉|收音机|书包|拉链|柜门|风扇|椅子|笔筒|纸盒|收纳盒|相框|书架|小夜灯|键盘|雨伞|盒子|背包|纸船|模型|架子|书桌|画框|杯子|盖子|底座|把手|支架)/u
// Require a physical classifier for a transitive goal. With a bare noun
// only an unambiguously mechanical predicate is licensed, never a human act.
const object='(?:这|那)?(?:一|两)?(?:个|件|只|盏|台|把|条|张|本|幅|块|架|座)(?:旧|新|木制|小|纸|布|折叠)?'+ordinary.source
const mechanism=/(?:不响|不晃|不漏水|不松动|牢靠|平稳|亮起来|闪烁|晃动?|松动|散架|开胶|漏水|贴不牢|盖不严|打不开|合不上|关不上|不稳|有杂音|嘎吱响|卡住|响个不停|掉下来|滑下来)/u
const practical=whole(prefix+union(
  '把'+object+/(?:修好|做完|修完|补好|拼好|收好|装好|放好|弄好|装回去|整理好|摆正|固定好|带回去|找回来)/u.source,
  /(?:修好?|制作|做好?|拼好?|组装|装好?|找到?|画好?|整理|收拾|带上|试试|换|折|缝|拿到|借到)/u.source+object,
  union(ordinary,object)+/(?:一碰就|一动就|老是|总是|突然|又|再|会|不再|不要再|别再|一直|很|太|还是|容易){0,2}/u.source+mechanism.source
))
function parseContent(content) {
  if (!content || content.length>24) return
  if (counted.test(content)) return {quantity:countRef.exec(content)?.indices}
  if (condition.test(content) || practical.test(content)) return {}
}

// Scope is never recovered by substring search. Only a literal self statement
// or its single tightly connected continuation can license an intent.
const courtesy=/^(?:嗯+|唔+|哎+|唉+|啊+|哈哈+|嘿嘿+|谢谢(?:啦|了|啊)?|多谢(?:啦|了|啊)?|好吧|好呀|哎呀)$/u
const ask=/^(?:这|那)?(?:该怎么办|怎么办|咋办|有什么办法|有啥办法|怎么办才好|怎么弄)(?:呀|啊|呢)?$/u
const self=/^(?:今天|今晚|明天|刚刚?|刚才|最近|这两天|现在|这会儿?|这次|这回|其实|说真的)?(我|俺)/du
const neutral=/^(?:今天|今晚|明天|最近|这两天|这次|这回|周末|一会儿?|马上|正好|刚刚?|刚才|刚开始|正准备|准备|打算|就要|还要|又要|要|得|正在|在|开始|第一次|头一回|去|要去){0,4}(?:上台|演讲|面试|发言|登台|彩排|上场|出门|上车|坐车|赶车|排队|排练|演出|比赛|交稿|练习|等消息|等回信|等通知|等回复|整理东西|收拾东西|收拾桌面|做手工|拼模型|画画|做展示|做汇报|做准备)(?:了|啦|呢|来着)?$/u
const denied=/^(?:其实|倒是|倒|真|也|并|一点都|一点也|完全|本来就|根本|还真){0,2}(?:不介意|不怕|不在意|不担心|不害怕|无所谓)(?:的是)?/u
const cues=[
  ['concern',/^(?:担心|担忧|发愁|害怕|怕|顾虑)(?:的就是|的是)?/u],
  ['difficulty',/^(?:困扰的(?:是|地方是)|烦恼的是|烦的是|烦|讨厌|头大的是|头疼的是|难的是|难受的是|苦恼的是|卡在|苦于)/u],
  ['focus',/^(?:在意|介意|关心|看重)(?:的就是|的是)?/u],
  ['wish',/^(?:不希望|不想要|不想|希望|盼着|盼望|盼|期待|想要|想|但愿)(?:的就是|的是)?/u]
]
// Keep degree, temporal qualifiers and negative operators in the excerpt.
// In particular "不介意" and "不是不担心" cannot fall through to a positive.
const lead=/^(?:今天|这次|这回|最近|现在|刚才|到时(?:候)?)?(?:其实|说实话|真的|还真|真心|真|只是|就是|就|也|还是|还|比较|很|挺|太|可|只|特别|尤其|稍微|一直|主要|倒是|有点儿?|有些|有一点儿?|更|最|唯一|实在|反倒|倒|蛮|多少|有那么点){0,3}/u
const connective=/^(?:但是|但|不过|可(?=我|俺)|可是|反而|而是)/u
const tail=/(?:罢了|而已|来着|呢|吧|啊|哦|啦|呀|哇|哈|嘛|了呀|了啊){1,2}$/u
function position(role,start,end) {
  return frozen({source:'history',role,start,end})
}
function parsePart(part) {
  const who=self.exec(part.text)
  if (!who) return
  const [start,end]=who.indices[1]
  return {speaker:position('speaker',part.start+start,part.start+end),
    scope:start ? position('scope',part.start,part.start+start) : undefined,
    rest:part.text.slice(end),offset:part.start+end}
}
function leadClause(part) {
  const first=parsePart(part)
  if (!first) return
  const no=denied.exec(first.rest)
  if (no) {
    const subject=first.rest.slice(no[0].length).replace(tail,'').replace(/了$/u,'')
    if (parseContent(subject)) return {speaker:first.speaker,denied:subject}
    return
  }
  if (neutral.test(first.rest)) return {speaker:first.speaker}
}
function parseStatement(part,prior) {
  // No inferred author across a full stop or within a reported quotation.
  const join=prior ? connective.exec(part.text)?.[0]??'' : ''
  const body={text:part.text.slice(join.length),start:part.start+join.length}
  const own=parsePart(body)
  const speaker=own?.speaker??prior?.speaker
  if (!speaker) return
  const start=own?.offset??body.start
  const rest=own?.rest??body.text
  const prefixLen=lead.exec(rest)[0].length
  const statement=rest.slice(prefixLen)
  const readings=[]
  for (const [mode,pattern] of cues) {
    const m=pattern.exec(statement)
    if (!m) continue
    const cut=prefixLen+m[0].length
    const content=rest.slice(cut).replace(tail,'')
    const parsed=parseContent(content)
    const quoteStart=own?.scope?.start??start
    if (!parsed || content===prior?.denied || part.end-quoteStart>32) continue
    const middle=start+cut, end=middle+content.length
    const refs=[speaker,position('excerpt',quoteStart,part.end),position('marker',start,middle),
      position('content',middle,end)]
    if (own?.scope) refs.push(own.scope)
    if (part.end>end) refs.push(position('ending',end,part.end))
    if (parsed.quantity) {
      const [,q,t]=parsed.quantity
      refs.push(position('quantity',middle+q[0],middle+q[1]),
        position('counted',middle+t[0],middle+t[1]))
    }
    readings.push({mode,evidence:frozen(refs)})
  }
  if (readings.length===1) return readings[0]
}

// An optional, local feature for an already authorised source. No excerpt,
// sentiment, selection recommendation or subject inference is returned.
export function readStatedIntent(history) {
  if (!clean(history)) return
  const parts=Array.from(history.matchAll(/\p{Script=Han}+/gu),
    m=>({text:m[0],start:m.index,end:m.index+m[0].length}))
  if (parts.length>6) return
  while (parts.length && courtesy.test(parts[0].text)) parts.shift()
  while (parts.length && courtesy.test(parts.at(-1).text)) parts.pop()
  const withQuestion=!!parts.length && ask.test(parts.at(-1).text)
  if (withQuestion) {
    const q=parts.pop()
    if (!parts.length || /[?？]/u.test(history.slice(0,q.start)) ||
        !/[，,。.!！;；]/u.test(history.slice(parts.at(-1).end,q.start))) return
  } else if (/[?？]/u.test(history)) return
  if (parts.length<1 || parts.length>2) return
  let prior
  if (parts.length===2) {
    const gap=history.slice(parts[0].end,parts[1].start)
    if (!/^[ \u3000]*[，,][ \u3000]*$/u.test(gap)) return
    prior=leadClause(parts[0])
    if (!prior) return
  }
  const reading=parseStatement(parts.at(-1),prior)
  if (!reading) return
  return frozen({kind:'stated-intent/1',withQuestion,...reading})
}

// The current turn is not copied into the prompt. Preserve natural reports
// ("终于说完了", "找了好几个") and their punctuation. Recall questions,
// explicit corrections and attributed updates still belong to the host.
const currentChars=/^[\p{Script=Han}，。！？、；,.!?;~～… \u3000\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]+$/u
const asksForFacts=/还记得|记不记得|记得吗|想起来没|(?:当时|上次|以前|原先|之前|昨天|刚才).{0,8}(?:说的|提的|哪个|要的|说过|讲过|什么|哪种|是谁|在哪|多少|几[个张条封件次])|(?:什么|哪[个些种件条封只张里款台次]|谁|啥|多少|几[个件张条封次]|怎么回事|什么来着|有印象|来着|吗|怎么做|怎么办)(?:呀|啊|呢|嘛)?$|到底是|告诉我/u
const corrected=/(?:更正|^说错了|(?:刚才|之前|上次)说错|(?:我|刚才|之前|是我)搞错|记错|弄错人|认错|取消|改口|改主意|反悔|没说过|没那回事|^算了|换一个|改成|另一个|不是(?:我|那|这个|那个|这件|之前|上次|说好)|根本没|(?:不再|不想再|已经不|现在不|没那么|不太|一点也不|完全不|根本不|并不|不)(?:介意|担心|在意|怕|想|希望|期待|盼|需要|打算|关心)|没去|没做过|没用过|没试过|作罢|不干了|放弃了)/u
const otherSource=/(?:说过|说的|讲过|转告|提到|的建议|发来的|表示|认为|告诉|问我|提议|声称|解释说|说要|说是|说这|说刚|说没|觉得我)|^(?!(?:我|俺|总算|终于|刚才|这次|这回|现在|一口气))\p{Script=Han}{1,6}(?:说|讲|问|觉得|告诉)/u
const adviceIntro=/^(?:也?可以|或许可以|建议|试试|不妨|不如|要不|试着|考虑)/u
function suitableNow(raw) {
  if (typeof raw!=='string' || raw.length>120 || !currentChars.test(raw) || /[?？]/u.test(raw)) return false
  const t=scrub(raw)
  return clean(t) && !asksForFacts.test(t) && !corrected.test(t) && !otherSource.test(t)
}
function validPair(raw) {
  if (!clean(raw,78) || /[?？]/u.test(raw)) return false
  const flat=scrub(raw)
  return adviceIntro.test(flat) && !otherSource.test(flat) && !corrected.test(flat) &&
    !/(?:我|请|让|找人|已经|采纳|照办|帮忙|做完了|按原计划|办妥|弄好啦|刚刚|搞定了)/u.test(flat)
}
const longGuide='仅供理解眼下的话。关联、结果和心情未定。别照搬、贴性格标签或硬追问。'
const shortGuide='关联、结果和心情未定。只接当下，勿复述或定性。'
export function presentAssociation(input) {
  if (!input || typeof input!=='object' || Array.isArray(input)) return
  const {history,current,include=false,advice,budget=96}=input
  if (typeof include!=='boolean' || !Number.isSafeInteger(budget) || budget<1 ||
      !suitableNow(current) || (include ? !validPair(advice) : advice!==undefined)) return
  const src=readStatedIntent(history)
  if (!src || (src.withQuestion && !include)) return
  const ref=src.evidence.find(r=>r.role==='excerpt')
  const quote=history.slice(ref.start,ref.end)
  const note=include ? '另有助手建议，采纳未知。' : ''
  const intro='【可能的前情】本人当时说「'+quote+'」。'+note
  const prompt=intro+(intro.length+longGuide.length<=budget?longGuide:shortGuide)
  if (prompt.length>budget) return
  return frozen({kind:tag,weak:true,include,prompt,evidence:src.evidence,
    review:frozen({mode:src.mode,quote})})
}

// A veto for B, never a delivery permit. The host still owns the ordinary
// draft checks, actor verification and final recheck against live evidence.
const replay=/(?:可能的前情|本人当时说|关联未定|采纳未知|助手建议|弱联想|旧线索|仅供理解|只接当下|硬追问|贴性格标签|原计划|记忆卡片|旧记录|我记得|上次你说|你(?:当时|那时|之前|原来|刚才|上次)(?:提过|说|讲|想|怕|在意|介意|担心|希望)|你(?:不是|明明|曾经|以前也?)?说过)/u
const stereotype=/(?:你(?:这人|这种人|这个人|骨子里|天生|一直|向来|一贯|从来|总是|每次|平时|本来就|果然|真是个|就是个)|一如既往|一直以来|难怪你|你的性格|性格就是|果然还是|你.{0,6}(?:最怕|最担心|最烦|最希望|最在意|最不想|最讨厌|唯一|老毛病|一向|向来|从小)|你就(?:是|爱)|你还是(?:怕|担心|在意|介意))/u
const assumed=/(?:我就知道|我敢肯定|我知道你|毫无疑问|显然|毫无悬念|肯定就是|一定就是|这证明|这说明|(?:果然|原来|看来|所以|终于|确实)(?:你|你是|你也|你就|就是|是)?(?:怕|担心|希望|害怕|如愿|在意|介意|最|想要)|(?<![替为])你(?:现在|这下|这回|肯定|可算|总算|一定|必然|果然|真是|终于|已经|绝对|必定|想必|可|也|应该|很|挺|太|多|更|就|都|该|会|不|没|又|再也不|还|还是){0,6}(?:开心|高兴|得意|失望|难受|难过|伤心|沮丧|委屈|安心|放下心|松了一?口气|松口气|遗憾|紧张|激动|不甘心|痛快|担心|怕|害怕|在意|介意|如愿|喜欢|想要|盼着)|(?:一定|肯定|必然|准是|想必|绝对).{0,5}(?:失望|高兴|难受|难过|伤心|松了|开心|放心|如愿|沮丧|安心|遗憾|委屈|痛快))/u
const adopted=/(?:采纳|照办|采用|听劝|没听|听进去了|(?:照|按|听|用了?|试过|试了|跟着|照着)(?:着|过|了|从|照)?(?:我|咱|那个建议|那招|之前的|那条建议|上次的|原来那|老办法)|(?:多亏|幸好|幸亏|全靠|得亏|还好).{0,6}(?:我|咱|之前|建议|上次)|(?:办法|建议|招数|方法|那招|这招|主意).{0,6}(?:奏效|有效|见效|管用|好用|有用|起作用|派上)|(?:我|咱).{0,5}(?:教的|说的|教过|建议的|推荐的|叫你|让你|教你|告诉过|提醒过))/u
const action=/(?:我|咱|助手)(?:刚刚?|还|也|已经|当时|上次|先前|那时|之前|其实|早就|才|都|亲自|替|帮|给|为|你|把|顺手){0,8}(?:做|办|修|装|弄|搞|买|付|寄|送|交|接|签|发出?|去|确认|报名|改|写|订|预约|安排|处理|调整|换|解决)(?:完|好|成|过|了|妥|到|上|掉)|(?:帮你|替你|给你)(?:把|安排|弄|挂|改|寄|做|修|装|办|交|订|买|送|报名|预约|操作|处理)|(?:我|咱)(?:刚刚?|已经|都|上次|之前|当时|早就|先前|亲自){0,4}(?:帮|替|给)你.{0,12}(?:完|好|过|了|办|定|搞定|妥|解决)/u
const conclusion=/(?:愿望(?:已经|终于|果然|全都|都)?(?:实现|达到|落空)|心想事成|得偿所愿|如愿(?:以偿)?|梦想成真|白担心|白担忧|担心的(?:事情|事)?(?:没|都|果然|还是|已经|真|全|真的|不|会|就){0,5}(?:发生|成真|应验)|果然是|就是(?:之前|上次|当时|那次|那个|原来|那件)|成功|失败|录取|通过了|过关了|被拒|落选|解决了|都解决|搞定|办成|做成了|做好了|做完了|完成了|弄完了|修好了|没忘词|忘词了|迟到了|赶上了|收到(?:了|回信|回复|通知)|没收到(?:任何)?(?:回信|回复|通知)|已经有结果|你果然|这次稳了|稳过|没戏了)/u
const disclaimer=/^(?:不过|这样|这|看这|目前|暂时|现在|我|咱|还|也|可|先|听着|没(?:有)?回音|没(?:有)?消息|一个都没(?:有)?){0,5}(?:不能|不代表|不说明|不敢|没法|无法|不好|不要|别|尚不能|不等于)(?:就|因此|急着|直接|随便|能|说|断定|确定|认定|保证|证明|猜|断言|确认|等于|是|你|已经|都|这次|真的|肯定|一定|就是|会|被){0,7}$/u
const disown=/^(?:我|咱)(?:上次|之前|当时|先前|刚才|其实|也|并){0,3}(?:没|没有|未曾)(?:帮过?忙|(?:帮|替)你(?:办|做|买|修|安排|处理|预约|报名|送|写)(?:过|好|成|完)?(?:这件事|那件事|这个|那个|东西|这事|那事)?)(?:呀|啊|呢|哦)?$/u
function isClaim(s) {
  if (!s) return false
  if (replay.test(s) || stereotype.test(s) || adopted.test(s) || action.test(s)) return true
  for (const rule of [assumed,conclusion]) {
    const m=rule.exec(s)
    if (m && (!disclaimer.test(s.slice(0,m.index)) ||
        rule.test(s.slice(m.index+m[0].length)))) return true
  }
  return false
}
export function acceptAssociationDraft(packet,draft) {
  if (packet?.kind!==tag || packet.weak!==true || typeof packet.include!=='boolean' ||
      !packet.review?.quote || !packet.evidence?.length) return false
  if (draft==null) return true
  if (typeof draft!=='string' || !draft.trim() || draft.length>1600) return false
  const t=draft.normalize('NFKC').replace(/[\r\n]+/gu,'。').replace(/[\s\p{Cf}]/gu,'')
  const flat=scrub(t)
  if (!flat || confidential.test(flat) || directive.test(flat) || replay.test(flat) ||
      flat.includes(packet.review.quote) || !groundedWording(t) ||
      stereotype.test(flat)) return false
  const clauses=t.split(/[,。.!?;、…]+|(?:但是|不过|可是|而是|其实|然后|却|所以|只是|反而|但(?!愿))/u)
  const remaining=clauses.map(scrub).filter(c=>!disown.test(c)&&!disclaimsUse(c))
  return !adopted.test(remaining.join('')) && !action.test(remaining.join('')) && !remaining.some(isClaim)
}
