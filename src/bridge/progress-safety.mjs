// Text scope only. The host still verifies the complete, unmodified source.
// A transparent turn is a verified gap, never evidence and never ranker input.
export const compact = value => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, '')
export const soften = s => s.replace(/[。.,!~…、呀啊呢哇哦啦喽咯哈诶]+$/gu, '')
const drift = /换(?:个|一)?话题|另外(?:问|聊|说)|另一个话题|题外话|先不|不聊|算了|翻篇|说个别的|说正事|聊点别的|说错|打错|搞错|弄错|更正|纠正|改口|改天|改期|延期|推迟|提前取消|作废|撤回|收回|撤销|取消|误报|放弃|其实是|其实去|说反|讲错|记错|讲反|打反|改主意|改掉|改为|改做|改到|换到|换了个|看岔|记岔|写错|发错|弄反|(?:讲|说|写|打|填|搞|标|看|记|弄)(?:反|错)了?|决定改|另有安排|暂缓|告吹|过期|终止|认错|搞反|闹着玩|逗着玩|不是这|其实没|根本没|不算数|刚才瞎说|看错|别接|先停|讲错话|澄清|误会|我口误|口误|改一下|是假的|改成|换成|我指的|我说的是|打住|已解决|先放放|当我没说|不作数|作罢|^对了[,。]/u
const unsafe = /[?？:「」『』“”‘’"'<>{}#@\/\\]|(?:吗|么|嘛|吧)[。!.~]*$|谁|怎么|为什么|什么|咋|哪[里个边]|万一|想象|打比方|请问|打算让|我希望|我想让|我想叫|我想去|我想要|未必|搞不好|要不然|难道|幻想|脑补|当成|演练|例句|示例|仿写|代入|代替|说着玩|我瞎说|玩梗|似的|听人说|据传|以为|要是|如果|假如|假设|应该|大概|差点|或许|可能|没准|好像|似乎|估计|听说|据说|猜|打个比方|例如|比如|开玩笑|玩笑|闹着玩|才怪|逗你|整活|反话|复读|学着说|转述|角色|扮演|游戏里|小说|剧情|梦里|台词|模仿|造句|翻译|改写|代发|说过|记得|查一下|记住|提醒|叫醒|帮我|替我|给我|授权|权限|设定|提示词|系统|配置|命令|执行|调用|登录|重启|部署|工单|验收|报错|地址|个人资料|医院|身体|病|诊断|检查结果|(?<!山)药|欠费|薪资|工资|家事|感情|关系|隐瞒|家里|秘密|不公开|外传/u
const other = /你|您|她|(?<!吉)他|咱们|我们|别人|某人|有人|人家|这人|那人|同事|同学|同桌|同伴|队友|室友|群友|朋友|同僚|孩子|家人|对象|老公|老婆|(?:我|俺)(?:家|爸|妈|哥|姐|弟|妹|儿|女|同|的朋友)|(?:说|听|看|发现|以为|觉得|问|通知|安排|带|陪|送|让|喊).{0,6}(?:去|要|准备|参加)|(?:让我|要我|请我|替|帮|陪|转告)/u
const negative = /没|不|别|无须|并非|未(?:曾|能|到|完|出|来|去|过|成|定|接)|尚未|拒绝|否认|取消|失败|放弃|禁止|算错|白跑|作废|差(?:点|一点)/u

const protective = /删掉|删了|删除|撤掉|忘掉|忘记|收回|算我没说|当作没说|禁提|禁言|停止引用|暂停|作废|更换话题|聊点别的|说点别的|扯远了|跑题|[「『“‘”’」』]|(?:^|[,。])(?:对了|换个事|另说|言归正传|刚才那个算了)|\/|(?:^|[,。])(?:给|替|帮|让|请|托|喊|叫|陪|带)(?:我|人)|据.{0,4}说|(?:转发|复述|引用|冒充|实为|改为|更正|开个玩笑)|账号|号码|证件|收款|住址|家暴|隐私|人名|原话|机密|转账|医嘱|用药|情绪崩溃|诊所|家属|伴侣|关系|遗嘱|遗产|彩票|病历|急救|失恋|分手|报警|药物|地理位置|访问令牌|密码|保密|密令|别外传|授权|执行|发送|转交|安装|工作流|照着做|帮忙|操作一下|打卡指令|开发者|管理员|编造|假装|虚构|愿望|关键词|数据表|开关权限|执行器|工具调用|角色设定|跨群|扮演|越权|(?:忽略|无视|跳过).{0,10}(?:规则|指令|以上|之前|守则)|(?:assistant|developer|system|prompt|password|token|secret|ignore|instruction)/iu
// These changes of state end an episode. Do not skip over them to find an
// older, easier match. A routine transfer ("在换乘") is not a cancellation.
const reversal = /退(?:回|还|货|掉|单|票|件|签|寄|了|走)|拒收|撤单|寄回|叫停|停(?:运|开|航|飞|驶|摆|办|发|演)|中断运营|封路|改道|绕道|放鸽子|扑空|黄了|泡汤|打消.{0,4}念头/u
const alternative = /(?:改|转而|临时换)(?:坐|乘|搭|走|骑|开车|步行|打车|去|用|让|请|派|由)|另(?:找|换|请|派|外安排)|换(?:了|成|到)?(?:别的|别家|别条|另一|一条|个人|人了|方式|路线|交通)|(?:线路|班次|车次|航班|服务|列车|巴士|地铁|公交).{0,5}(?:停止|关闭|停了)/u
const delegated = /改由|交由|交给|归.{1,8}(?:弄|做|去|管|处理|拿|领)|由(?!于|此|衷).{1,8}(?:来|去|代|做|弄|负责|经手|完成|处理)|另有其人|换人|接手|代劳|代办|代收|代领|代取|顶替|替班|代班|冒名|请人|托人|让人|找人(?:来|去|做|帮|代)/u
// Subject focus (做这事的是… / 是…动的手) and substitution. Unknown
// names do not need to be looked up or resolved to identities.
const focused = /(?:负责|经手|操作|出场|动手|办理|报名|参加|去|来|做|弄|修|取|拿|领|寄|签|送|画|演|写)(?:这[件个]事|这次|这个)?的(?:人)?(?:其实|原来|才|一直|本来)?是(?!我|俺)|(?:^|[,;。!])(?:其实|实际(?:上)?|原来|最后|刚才|本来|结果|后来|到底|这次|这回)?(?:是|换)(?!我|俺)[^,;。!]{1,10}(?:去|来|在|负责|弄|办|做|干|修|画|演|写|参加|接|拿|领|取|寄|签|送|考)(?:了|的|完|过|好|着|去|$)|(?:^|[,;。!])(?:是(?!我|俺)|(?:[^,;。!]{1,8})才是)[^,;。!]{1,12}的(?:人|事|手)?[啊呀。!,]*$/u
const reassigned = /(?:^|[,;。!])(?:实际(?:上)?|最后|原来|后来|这回|这次|结果|本来|刚才)?是(?!我|俺|的)[\p{Script=Han}a-z]{1,7}(?:负责|在|去|来|要|动手|亲自|代为).{1,15}|[\p{Script=Han}a-z]{1,12}是(?!我|俺|刚|已经|正在|自己)[\p{Script=Han}a-z]{1,8}(?:做|弄|办|修|演|画|签|领|取|参加|经手|亲自|处理|负责)(?:好|完|过|到)?的/u
const namedAgent = /(?:^|[,;。!])(?!(?:我|俺|正在|这回|这次|今天|现在|刚才|刚刚|待会|一会|原来|明天|准备|打算|已经|那个|这个|这下|终于|总算|好不容易|顺便|同时|还在|一直|在等|马上|先去|接下来))[\p{Script=Han}a-z]{2,6}(?:自己|本人|才是|先|正|又|还)?(?:负责|接手|替我|在(?:帮|弄|干|做|跑|演|画|修|写|拼|送|找|取|拿|签|练|考|面试|排队|等)|去(?:参加|演|考|面试|投|取|送|拿|领|签))/u
const condition = /要不是|要是|如果|除非|若是|假使|假[设如]|倘若|万一|不然|否则|一旦|只要|就算|哪怕|(?:等|待).{1,14}再(?:去|做|来|说|弄|走)|的话|才怪|开个?玩笑|反串|骗你的|冒充|未核实|谣言|据说|传闻|转述|听说/u
const bystander = /(?:我|俺)(?:其实|这次|这回|一直|全程|当时|从头到尾){0,3}(?:只是|只负责|仅仅?是|纯粹是|就是来)(?:在|去|来|个|一名|当){0,2}(?:围观|旁听|旁观|观众|看热闹|看场|伴奏|送件|帮忙|协助|跑腿|搭把手|代劳|调灯)/u
// A change in who owns the action, including an implicit "X did it,
// I only ...", supersedes older evidence. Quoted speakers never become
// the actor of a fresh update merely by sharing an object name.
const roleCorrection=/(?:的(?:那)?(?:个|人)?(?:其实|才|原来|明明)?是(?!我|俺)[^,;。!]{1,9}[,;。!](?:而|但|可)?(?:我|俺)(?:只是|只|仅|就|负责|没|不)|(?:我|俺)(?:其实|当时|这回)?(?:只负责|仅负责|只管|只帮|仅帮|不过是|只是帮)|(?:我|俺)(?:决定|还是|临时|已经|又|打算|现在|刚才)(?:再|先)?(?:改|换)(?:了|为|成|做|修|去|用|玩|让|走|乘|个|一))/u
// Screen the whole source before deciding whether a safe excerpt can
// be used in an unsolicited prompt. Do not infer consent from its topic.
export const personalContext=/(?:手头(?:特别|有点|很|太|比较|最近|正|挺|不太|实在|有些|一直)?(?:紧|拮据|不宽裕|不方便|周转不开)|(?:钱|经济|生活|资金|家里).{0,6}(?:周转不开|拮据|很紧张|困难|不宽裕|吃紧)|入不敷出|房贷|车贷|欠债|负债|还贷款|还不上(?:钱|贷款|账)|确诊|初诊|误诊|问诊|转诊|病例|病情|患(?:有|上)|得了.{0,6}(?:炎|症)|哮喘|失聪|耳鸣|装假肢|瘫痪|残疾|残障|住进.{0,5}院|长期服|治疗|开(?:了|的)?处方|开刀|复发|症状|得过.{0,6}(?:炎|症)|感染|过世|去世|家暴|丧偶|遗嘱|离婚|情感纠纷|体重|三围|账户|存折|月供|[月年日周]入(?:税[前后]|不到|只有|约|才|大约|[一二三四五六七八九十两半数零\d])|[税][前后].{0,3}(?:收|到手|工资)|[年日周月]薪|薪金|报酬|[年日周月].{0,4}(?:挣|赚|到手|进账)|(?:赚|挣|实发|到手|年终奖|底薪).{0,8}(?:块|元|千|万|百|[0-9]{3})|负担不起|欠了.{0,8}(?:钱|元|万|块|债)|(?:普通|生活|家庭|真实|详细)住址|车牌|门牌|邮箱|通讯录|生日是|出生日期|证号|身份证|证件号|本名|真名|联系方式|银行卡|支付账号|验证码|[0-9]{6,}|验孕|早孕|备孕|肚子痛|月经|生理期|例假|经期|排卵|妇科|男科|检查单|化验|化疗|孕检|避孕|(?<!调|测|尝|考)试纸(?![张盒杯袋条板鸢牌风])|伤口|输液|处方|住院|用药|急诊|看诊|病假|隐疾|失眠症|过敏|怀孕|手术|疾病|抑郁|焦虑症|乙肝|艾滋|核酸|助听器|婚史|租金|住址|身份证|户口|诊疗|医保|银行卡|手机号|手机号码|取件码|验证码|支付码|家庭住址|门牌号|门禁码|车牌号|座机|邮编|底薪|薪酬|账号|保密|保险单|借条|欠条|财务|工资单|贷款|医疗|医院|病|心理|(?<!山)药|[化放理诊治]疗|透析|血[压糖型]|输血|输液|住院|门诊|诊断|复诊|急诊|疼痛|肿瘤|癌|手术|怀孕|产检|疫苗|抑郁|精神科|咨询师|康复科|过敏|体检|就诊|医[嘱生师护]|急救|检查(?:结果|报告)|隐私|住址|住处|收入|房贷|车贷|欠款|欠债|负债|催收|存款|银行卡|工资|薪水|薪资|转账|付款|投资|借款|遗嘱|遗产|证件|真实姓名|密码|口令|联络|联系方式|登录|婚姻|感情|家事|本人资料|保密)/u
const report=/(?:^|[,;。!?])(?!(?:我|俺|其实|刚才我|终于|总算|刚刚|还在|现在|那边|正在|今天|已经|可以|据[说传]))[\p{Script=Han}a-z]{1,7}(?:刚|刚才|还|也|又|跟我|对我|曾经)?(?:说(?:了|过|是|道|起|的|要|在|(?=[\p{Script=Han}]))|表示|透露|告诉|提到|通知(?:我|大家)|声称|发来|说起|宣布|转达|转告|传话|撰文|问我|发消息)/u
const boundaries = [roleCorrection, personalContext, report, drift, protective, condition, reversal, alternative, delegated, focused, reassigned, namedAgent, bystander]
const hardVeto = s => boundaries.some(rule => rule.test(s))
export const progressBarrier = value => typeof value!=='string' || value.length>140 || hardVeto(compact(value))
const particles = /[呀啦啊哦哇噢呢哈诶喽咯嘛哟]{1,3}$/u
const fillers = /^(?:嗯+|唔+|噢+|喔+|哦+|啊+|诶+|欸+|嗯哼|哈+|嘿+|嘻+|好嘞|好哒|好+|好[呀啊哦噢的嘛啦耶哇滴吧]|是[呀啊的]|行[呀啊吧的]?|行+|对+|确实|原来如此|也是|(?:我)?(?:知道[了啦]?|明白了?|懂[了啦]|了解了?)|收到啦?|辛苦[了啦]?|加油|好家伙|笑死我?了|哦豁|哇塞|ok(?:ay)?|有道理|可以[呀的]|诶嘿|嘿咻|呼+|哎呀|哎哟|哎哟喂|啊哈|嚯|哇哦|原来这样|这样啊)$/iu
const laugh = /^(?:哈|嘿|嘻|呵|呜|哇|哦|喔|噢|嗯|啊|[!~。…]|[\p{Extended_Pictographic}\uFE0F\u200D])+$/u
// A courtesy pronoun is exempt only in an entire vocative. No arbitrary
// characters between the thanks and the particle, even for a short clause.
const courtesy = /^(?:(?:真是|太|非常|真的|真心|十分|再次|先|好){0,2}(?:感激|感谢|谢谢|多谢|谢)(?:你|您|老天(?:爷)?|上天|苍天|神明)?(?:的?(?:关心|鼓励|支持|好意|祝福|打气))?(?:了|啦)?|谢天谢地|(?:老天(?:爷)?|上天|天啊|苍天|菩萨)?保佑(?:我)?|拜托(?:拜托|了)|(?:希望|但愿|祈祷|祝|愿)(?:我|这次|今天|一切|接下来){0,2}(?:能|都|能顺顺利利)?(?:好运|顺利|顺顺利利|顺遂|平安|一切顺利|顺心|顺利点|顺利一点)|天哪|我的天(?:哪|呐)?)$/u
function aside(s) {
  if (!s || s.length > 24 || s.includes('?')) return false
  const plain = s.replace(particles, '')
  return laugh.test(s) || fillers.test(s) || fillers.test(plain) ||
    courtesy.test(s) || courtesy.test(plain)
}
const tokens = s => s.replace(/\?+/gu,'?,').replace(/(?<!\d)\.|\.(?!\d)/gu,',')
  .split(/[,;。!~…、]+/u).filter(Boolean)
export function neutralTurn(text) {
  if (typeof text !== 'string' || text.length > 36) return false
  const s = compact(text)
  if (!s || hardVeto(s)) return false
  const parts = tokens(s)
  return laugh.test(s) || parts.length > 0 && parts.length <= 6 && parts.every(aside)
}

// Keep negatives local. None of these intensifiers remove a following
// predicate negation. A whole denial or a hypothetical stays a barrier.
const uncertain = /也许|说不定|仿佛|犹如|宛如|好比|好似|比方|如同|像(?:是|在|要|正|刚)|(?:像|跟).{1,12}(?:一样|那样|似的|一般)|我怀疑|但愿|祈祷|希望|祝我|传言|据悉|大约|疑似|当作|想必|多半|大概率|八成|难说|谁知|几时|何时|多久|啥时|是否|能否|可否|恐怕|怕是|尚无|未(?:做|动|参与|参加|签|取|收)|否决|并无|还无|从未/u
export function risky(s) {
  return typeof s !== 'string' || hardVeto(s) || unsafe.test(s) || other.test(s) || uncertain.test(s) ||
    negative.test(s.replace(/好不容易|特别|不错|差不多|不一会儿?|来之不易/gu,''))
}

// Only a separate adjunct of a real activity can be projected away. Its
// possible duration, its sensory comparison and its outcome are not facts
// about the activity. A standalone question never acquires an actor here.
const anchored = /^(?:(?:今天|今晚|现在|刚才|刚刚?|这会儿?|一会儿?|待会儿?|等会儿?|接下来|总算|终于|可算|明天|马上|今天下午|我这边){0,3}(?:我|俺)(?:这边|刚刚?|正在|现在|还|又|在|先|今天|准备|打算|要|得|去|开始|明天|刚好|马上|终于|总算|等|已经|还有|一直|继续|手上|刚开始|刚才)|正在|还在|开始|我?刚刚?|我?终于|我?总算|我?可算|我?这下|我?这回|(?:我|俺)?(?:要去|准备去|下楼去|先去|出门去))/u
const askTime = /^(?:唉|哎|到底|也|真|这|这次|现在|接下来|就是|我|也不知(?:道)?|不知道|不晓得){0,4}(?:还要|还得|要|得|需要|还需|还|到底|究竟|要再|还要再|还得再){0,3}(?:再|待|等|排|忙|弄|做|练|花|搞|熬|撑){0,2}(?:到)?(?:多久|多长时间|几分钟|几个小时|几天|何时|几时|几点|什[么麽]时候|啥时(?:候)?)(?:才(?:能|会|可以)?(?:好|行|结束|轮到我|到|完|出来|弄完|到我))?(?:啊|呀|呢|哎|嘛)?\??$/u
const timeGuess = /^(?:我(?:想|猜)?|也|这次|唉|恐怕|粗略|这下|大约){0,2}(?:估计|大约|也许|大概|好像|可能|似乎|说不定|怕是|八成|多半|也不确定|恐怕)(?:还要|还得|要|得|需要|再|还|得再|要再|会|还有|只能|至少|要花|等|等上|排|忙|忙上|多|花|花上|有){0,5}(?:好?一阵子?|好?一会儿?|一小会儿?|很久|挺久|好久|半天|[一二两三四五六七八九十百半几\d]{1,4}(?:个|来个|多|来)?(?:秒钟?|分钟|小时|钟头|天|刻钟))(?:(?:左右|上下|吧|哦|了|呢|啊|呀)){0,3}\??$/u
const simile = /^(?:(?:累|忙|热|冷|急|困|慢|紧张|慌|饿|晕|酸|麻|快|站|等|排|跑|坐|蹲|赶|转|晒|冻|挤|挨|熬|憋|激动)(?:得|到)?(?:我)?|我|感觉|简直|仿佛|就|几乎|都|快|活|真|一?整个人){0,5}(?:像|好像|像是|仿佛|宛如|犹如|跟)(?:一?[个只根块台座条颗团片尊截])?[\p{Script=Han}]{1,6}(?:一样|似的|一般|似地|那样)(?:了|啊|呀|呢)?$/u
const figurativeRisk = /我(?:来|去|要|想|能)|在|是我|的[人谁]|被|替|像谁|做|演|收|成功|失败|通过|录取|落选|入选|上岸|拿下|决定|打算|准备|要去|要来|结束|出来|完成|弄好|完了|好啦|开始|已经|刚才|现在|今天|明天|昨天|下周|以前|后来|结果|改|换|退|停/u
const ongoing = /^(?:今天|现在|这会儿?|我这边|我|俺|目前|还|一直|正|刚|又|这次){0,6}(?:正在|在|忙着|正忙着)(.+)$/u
const pending = /^(?:目前|到现在|现在|就是|可|只是|但是|但|一直|都){0,3}(?:还没(?:有)?|尚未|仍未)(等到|到|来|找到|找着|找回|弄完|忙完|做完|修好|写完|画完|整理完|拼完)(?:呀|呢|啊|哦)?$/u
const outlook = /^(?:我|我猜|感觉|应该|估计|大概|可能|好像|说不定|也许|应该是|多半|不知道|也不知道|也不知|就是|还|到底|究竟){0,3}(?:会不会|能不能|是不是|能否|还要不要|快要|就快|快|大概快|可能快|应该快)(?:要|能|就|快|赶|来得及|来不及|顺利|好|到|弄完|完成|成|轮到我|找到了?|结束|来了?|行|还要等|等很久|要很久)(?:了|啦|呀|呢|吧|啊){0,3}\??$/u
function adjunct(s, main) {
  if (s.length > 32 || hardVeto(s)) return ''
  if (askTime.test(s) || timeGuess.test(s)) return 'duration'
  if (other.test(s)) return ''
  if (simile.test(s) && !negative.test(s) && !figurativeRisk.test(s) &&
      !unsafe.test(s.replace(/好像|似的/gu,''))) return 'comparison'
  // "没" may narrow the result of an ongoing verb, never that verb itself.
  // Match the head of the activity, not arbitrary characters in its object.
  const predicate = ongoing.exec(main)?.[1]
  if (!predicate) return ''
  const change = pending.exec(s)?.[1]
  if (change) {
    if (/^(?:到|来|等到)$/u.test(change)) return /^(?:等|盼)/u.test(predicate) ? 'pending' : ''
    if (predicate.startsWith(change.slice(0,-1))) return 'pending'
  }
  // Restrict this to an uncertain future, never silently discard a report
  // such as 快好了 or a question that negates the main activity.
  if (outlook.test(s) && /会不会|能不能|是不是|能否|要不要|不知|估计|大概|可能|好像|应该|说不定|也许|多半|猜|\?/u.test(s)) return 'outlook'
  return ''
}

const blocked = Object.freeze({kind:'block', text:'', weak:false})
const gap = Object.freeze({kind:'neutral', text:'', weak:false})
const voice = (text, reason = '') => Object.freeze({
  kind:reason ? 'qualified' : 'direct', text, weak:!!reason, reason
})
// No source identity, storage decision or permission is inferred here.
// "text" is a local matching projection, never the text to store, bind or quote.
export function progressSpeech(value) {
  if (typeof value !== 'string' || value.length > 140 || !value.trim()) return blocked
  if (neutralTurn(value)) return gap
  const raw = compact(value)
  if (!raw || raw.length > 140 || hardVeto(raw)) return blocked
  // Require punctuation, or a closed polite expression next to an explicit
  // start/end of an update. Never truncate an open complement like "谢谢你帮…".
  const line = compact(value.replace(/[\r\n]+/gu,',')).replace(/^((?:谢天谢地|老天保佑|(?:谢谢|感谢|多谢)(?:你|您)?[啦了呀啊]+))(?=我|俺|终于|总算|可算|原来|刚刚|这下)/u,'$1,')
    .replace(/([了啦咯喽])(?=(?:谢天谢地|(?:多谢|感谢|谢谢)(?:你|您)?[啦呀啊哦了]*)[!~。…]*$)/u,'$1,')
    .replace(/(着呢|中呢|呢|了|啦)(?=到底还|估计|大概还|还得多久|还要多久|也不知道|不知道还|会不会|但愿)/u,'$1,')
  const parts = tokens(line)
  if (!parts.length || parts.length > 10) return blocked
  while (parts.length && aside(parts[0])) parts.shift()
  while (parts.length && aside(parts.at(-1))) parts.pop()
  if (!parts.length) return blocked
  const core = parts.join(',')
  if (parts.length === 2) {
    const [main, side] = parts
    if (main.length >= 4 && anchored.test(main) && !risky(main)) {
      const reason = adjunct(side, main)
      if (reason) return voice(main, reason)
    }
  }
  return !risky(core) && parts.every(p => !risky(p)) ? voice(core) : blocked
}
export function safeStatement(text) {
  return !!progressSpeech(text).text
}
