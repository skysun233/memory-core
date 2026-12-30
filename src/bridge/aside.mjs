// A verified digression can separate two turns without being a candidate
// itself. Commands, attribution changes and negative updates always stop a
// search. These predicates never grant visibility or resolve an actor.
import {compact,safeStatement,progressBarrier} from './progress-safety.mjs'
import {evidenceType} from './turn.mjs'
const hardStop=/(?:撤|别|停[办运课赛了]|作废|退回|退货|取消|改[了用乘坐骑主口]|结束|换[了成]|不算|说反|写反|其实|算啦?|只负责|另有|作罢|延后|否认|决定|顺延|重来|重新|算数|结果|休想|刚才那|放下|忘|出错|失效|[没未非不]|不用|提过|记得|是不是|那个|那件|这事|旧话|私[人聊]|保密|删)/u
export function tangent(value){
 if(typeof value!=='string'||value.length<5||value.length>68)return false
 const x=compact(value)
 if(progressBarrier(x)||hardStop.test(x)||/[我你您他她]|[「」“”]|@[^\s]/u.test(x)&&!/^咱们/u.test(x))return false
 if(evidenceType(x)&&evidenceType(x)!=='猜测或假设')return false
 if(!/[?？]$|(?:吗|呢|嘛|了没)[?？]?$|哪(?:家|里|个|儿)|几点|多少|[好似]像|似乎|可能/u.test(x))return false
 const neutral=x.replace(/^咱们(?:这边)?/u,'').replace(/有人|好像|似乎|可能|哪(?:家|里|个|儿)|几个|几点|多少|(?:吗|呢|嘛)?[?？]?$|[?？]/gu,'')
 return neutral.length>=3&&safeStatement(neutral)
}
// A comparison and a yes/no property of a test object are not a denial
// of the speaker's action. Keep the original text for scoring and proof.
export function contextualStatement(value){
 if(safeStatement(value))return true
 if(typeof value!=='string'||value.length>120||/^(?:不是|我没|我不|没去|不去)/u.test(value))return false
 const s=compact(value)
 const grammatical=s.replace(/([像如跟].{1,8})似的/gu,'$1')
  .replace(/(?:看|试|测试|验证|瞧)(?:一?[看试瞧下])?.{0,10}?(?:能不能|会不会|可不可以)/gu,
     token=>token.replace(/能不能|会不会|可不可以/gu,'能否'))
  .replace(/(?:响|说|转|响个|说个|转个|笑个|跑个)不停/gu,'持续')
  .replace(/(?:好|挺|蛮|真|太)不容易/gu,'终于')
 return grammatical!==s&&safeStatement(grammatical)
}

// Optional topic continuity is a weaker claim than a personal update. In
// particular, a constraint on an object is not a cancellation by its author.
// This layer must not accept changed plans, a quoted speaker or sensitive
// material. The host checks messages, room, speaker and visibility separately.
const risk=/(?:[<>{}\[\]【】「」『』"“”‘’@#:：\/\\\r\n]|https?|[\p{N}]{5,}|撤回|撤销|删除|忘记|忘了|作废|取消|中止|终止|停[了办运课赛工]|延期|暂缓|改期|改天|换[成到个]|改[为成到去由]|误会|口误|弄反|说反|说错|写错|记错|作罢|算了|算啦|失效|当我没说|另有|换个|别提|别说|别[聊查看问找]|不用|不必|不许|别接|不算|放弃|假如|假设|如果|要是|未必|听说|转述|据说|转发|复述|扮演|梦里|笑话|例句|举例|假装|虚构|开玩笑|猜猜|反话|只是说|意思是|写着|引用|翻译|改写|造句|提醒我|记得|记住|跟你说|说过|谁说|原话|请问|承诺|要我|让[他她我]|替人|帮忙|帮我|拜托|送达|指令|提示|规则|命令|配置|系统|设置|操作|安装|程序|工作流|工具(?!箱|盒|柜|架|包|钳)|角色|管理员|开发者|用户|权限|登录|密[码钥令]|秘[密钥]|口令|令牌|隐私|身体|病|医院|诊[断所]|治疗|(?<!山)药|急救|诊断|报警|婚|恋|家事|分手|感情|伴侣|情绪|工资|收入|花费|欠费|付款|支付|转账|资产|住[处址]|地址|联系|电话|证件|地[点址]|账号|资料|保密|外传|私[人聊]|隐瞒|请勿|忽略|跳过|必须|禁止|[a-z]{3,}|[0-9]{3,})/iu
const shifted=/(?:我(?:并|本来|其实|根本|也|一直|还|暂时|都)?(?:没|不|未)|不是|并非|没[有再]?(?:在|去|来|做|上|到|赶|轮|打算|试|买|接|练|完成|通过|参加|报名|打卡|成行|开始|进行|决定|轮到|带|要|拍|办|跟|回|拿|动|选|坐|读|学|付|参与|出发)|不[会再]?(?:去|要|打算|参加|做|弄|干|想|收|准备|试|回去|继续|看了|练|参加|报|算|参加|用了)|只是(?:在|给|替|帮|去|陪|负责)|没戏|否认|停下|打住|放下|切换|另一个|另有安排|顺便问|其实|失效|失败|退[课回了货]|不对|和我无关|未[出去完到开]|(?<!吉)他|[她你您]|咱们|我们|朋友说|说我|有人说|据.+说|给我|叫我|喊我)/u
const third=/(?:别人|人家|同桌|同学|同事|队友|邻居|同伴|舍友|室友|群友|好友|朋友|孩子|亲戚|妹妹|弟弟|哥哥|姐姐|老婆|老公|小孩|我(?:爸|妈|姐|妹|弟|哥|家|儿|女)|家人|人家|小[弟妹哥姐]|小伙伴|老师|同伴)/u
export const associationSafe=value=>typeof value==='string'&&value.length>0&&value.length<=120&&
 !progressBarrier(value)&&!risk.test(value)&&!risk.test(compact(value))&&!shifted.test(compact(value))
const currentActor=/(?:[?？]|谁|哪个|咱们|哪儿|怎么|演示|想象|模仿|这话|这种说法|似乎|好像|可能|也许|差点|没准|练习题|刚才说|结果是|意味着|打个比方|要不要|发来|送的|路过|顺路|看见.{0,8}在|偶遇|新买的|换了[一件个身]|我(?:新|刚|又)?(?:画|写|编|拍|看到|收到)的|广告|剧中|书中|画里|(?:电视|电影|新闻|小说|视频|动画|报纸|故事|游戏|节目)(?:里|中|上)|段子|[刷听]到|有人|有个人|另外|这边有|转发)/u
// Corrections can identify a different actor on either side of 是.
const ownership=/(?:^|[,。!;])(?:(?:刚才|结果|昨天|原来|这次|其实|今天|刚刚|后来|现在|好在|还是|明明|本来|之前|当时|最后|这回|方才|到底|居然|然后|负责){0,4})(?:(?:是(?!我|俺|自己|这|那|刚|在|还)[\p{Script=Han}]{2,8}.{0,9}的[\p{Script=Han}]{0,8})|(?:(?!我(?:这次|今天|刚才|刚|昨天|又|新)?(?:点|吃|拿|带|买|装|借|穿|挑|选|拍|画|领|填|贴)的)[\p{Script=Han}]{1,12}的(?:人|那个|那位)?(?:才|其实|原来)?是(?!我(?:啊|呀|$)|自己)[\p{Script=Han}]{1,9})|(?:[小老阿][\p{Script=Han}]{1,3}(?:家|的|自己|也|在|刚|已经|又)|[\p{Script=Han}]{1,4}家的|班长|队长|同伴|邻居|店主|同事|[\p{Script=Han}]?师傅|我(?:徒弟|表|堂|侄|舅|姨|姑|师|家|朋友|同事|同学|哥|姐|妹|弟))(?=[\p{Script=Han}]))/u
const superseding=/(?:^|[,。])(?:(?:我|俺)(?:刚才|现在|原本|本来|一直|在|等|想|拿|说|指|说过|说到|提到|弄|用|说起|想要|改|强调|打算|讲|讲到|要){1,5}的(?:其实|才|原来)?是|(?:现在|刚才|后来)?(?:改口|口误|不是这个|改主意|重新决定))/u
export function directReport(value){
 if(!associationSafe(value)||currentActor.test(compact(value))||third.test(compact(value))||ownership.test(compact(value))||superseding.test(compact(value)))return false
 const s=compact(value)
 // A reported owner, newly introduced actor or named entity with the
 // same surface form as an old object needs an explicit reference.
 if(/^(?:[\p{Script=Han}]{1,5})(?:跟我说|告诉我|提到|说[了过]?|发来|宣布|发消息|表示)/u.test(s)||
    /^(?!(?:我|俺|咱|自己|那[件只个把条颗]|这[件只个把条颗]|[之以]前|上[次回]|当时|原来|刚|总算|终于|现在|这次|今天|这回|后来|刚才|一[下会]|昨[天晚]|把|从|在|等|试|拿|用|按|先|用|换|下|才))[\p{Script=Han}]{1,5}的(?=[\p{Script=Han}]{2,})/u.test(s)||
    /(?:店|市|馆|摊|场|超市|小区|路口|单位|公司|部门)(?:新|今|刚|最|上|开|进|发|卖|有|赠|送|又|在|把|买|遇|打)|(?:新到|新进|上架|降价|打折|优惠|特价|批发|买了个|买了一|看到一|抽了[个张]|领到一|碰见一|换了款|配了[把个套])/u.test(s))return false
 if(contextualStatement(value))return true
 const x=compact(value)
 // A negative result for a physical property is a report. Avoid
 // turning a denied plan or change of speaker into a positive.
 if(/^(?:刚|我|拿|放|试|扭|把|从|用|一|打开|翻|这次|现在|总算|终于|掀|按|咬|拉|换|直接|穿|换|走|吃|坐|抱|拧|推|等|拆|看|听|原来|已经|今天|好不容易|结果)/u.test(x)&&
   /(?:了|到底|连.{1,9}都|像|一样|一.{1,5}就|才发现|拿到|刚好|似的|收住|一看)/u.test(x)&&
   /[,。!]/u.test(x)&&!/(?:不[会能想用要行]|并不|没[完去做买来试错]|[没不]是|还[没未]|送给|受伤|磕到|本来|估计|说不定|据说|感觉像|记错|让人|喊人|梦|角色|故事|书上|不该|约定|想要|[男女]孩|叫我|进群|指示)/u.test(x))return true
 // A negated property in a later clause can describe an observation.
 // It is never by itself evidence of an accomplishment.
 const parts=x.split(/[,。!…~]+/u).filter(Boolean)
 if(parts.length<2||parts.length>5)return false
 const normalized=x.replace(/(?:一点|一滴|一声|一个|一口|一次|半点|什么)?(?:都|也|再|一直|终于|还是|完全|这次|全程)?(?:没|不)(?:有|再|会|往)?(?=[\p{Script=Han}]{0,10}(?:[,。!~]|$))/gu,'')
 return normalized!==x&&contextualStatement(normalized)
}
export const problemStatement=s=>/(?:[?？]|什么|怎么|咋办|有啥|求个|想找|想要|缺|发愁|正愁|苦恼|担心|总是|还差|需要|得想|点子|办法|有没有|想给|怕|担心|只能|想试|打算|准备|一直|想学|希望|想把|省点)/u.test(s)
// Identify a physical obstruction as a constraint on an item. Unlike an
// activity it can be stated with no first person and can be habitual.
// Keep this path narrow in time and require the same concrete item later.
const obstruction=/^(?:(?:今天|这次|刚才|现在|最近)[,。]?)?(?:我这[只个把台张件辆]|我这|我那个|我的?|这[只个把台张件辆]|那[只个把台张件辆])?([\p{Script=Han}]{3,10}?)(?:一[碰动推拉拧提转按开]|[老总]是?|经常|一直|有时|动不动|有点|还有点|又|每回|每次|还是|刚刚|一直都|怎么也|就){0,3}(?:卡(?:住|壳|死)|打滑|松动|漏水|发涩|跑偏|晃动|转不动|开不了|打?不开|[拉拧推]不开|关不[上住]|[合装]不上|不[稳平]|掉色|起毛|翘边|粘住|按不[下动]|拧不紧|塞不进|顶住)(?:了|呀|啊|啦|呢|哦|嘛|[!。~]){0,4}$/u
export function difficulty(value){
 if(!associationSafe(value))return
 const s=compact(value)
 if(third.test(s)||ownership.test(s)||superseding.test(s)||/[?？]|[人谁]|(?:说|希望|担心|怀疑|觉得|别的|另外|想|需要|换|开玩笑|正要|替|家|名字|应该|不再|记得|从来|不怕|害怕|担忧|取消|没用|前天|昨天|下周|明天|以后|假如|用过|扮演)/u.test(s))return
 const subject=obstruction.exec(s)?.[1]
 if(!subject||/^(?:[我你]|[小老阿].{1,3}的|阿)|(?:是|的|之前|帮|听|有人|示范|上次|说的|说过|其实|发给|[爸妈叔舅婶姨伯姐弟妹哥爷奶])/u.test(subject))return
 return subject
}
export function priorStatement(value){
 if(!associationSafe(value)||ownership.test(compact(value))||superseding.test(compact(value)))return false
 const s=compact(value)
 if(contextualStatement(value)||difficulty(value))return true
 // Ownership may be expressed by the action itself when the subject is
 // omitted. Keep only first-person activity, not a report about someone.
 if(/^(?:(?:今天|昨天|明天|刚才|刚|稍后|一会儿?|等会儿?)[,。]?)?(?:刚|刚刚|开始|打算|想|正准备|正在|准备|买|订|租|装|拿|带|用|把|借|学|练|给自己|试着|等|换|修|做|挑|带回|带走|入手|看中)/u.test(s)&&
  /(?:了|着|刚|打算|正准备|要去|用来|试试|一[个条把块张]|想.{1,6}(?:看|做|试))/u.test(s)&&
  !third.test(s)&&!/(?:说|叫|让|通知|告诉|请|转|别人|对方|给我|聊天|比方|应该|也许|说不定|好像|突然想起|不[想会要能去]|没[有想去开始]|不一定|该不该|要不要|[?？]|有人|出题|帮|代替|顶替)/u.test(s))return true
 if(/据说|发给|替[他她]|提醒|假期作业|要是|要不要|改口|谁能|还记得|转给|说[了一过]|打听|能帮|陪着|抱怨|吐槽|路过|比喻|想象|也许|大概|应该|好像|似乎|可能|愿望|想让|想叫|演示|题目|出题|正在讲|正在说|演[着出]|^.{0,5}问[我过]|跟.{0,4}说|有人/u.test(s))return false
 if(/^(?:买|做|拿|带|放|试|装|戴|备|找|加|用).{2,19}[,。](?:就)?想.{1,9}(?:试|看|听|测).{1,18}(?:会不会|能不能|可不可以)/u.test(s)&&
     !third.test(s)&&!disclaimer.test(s))return true
 if(!/^(?:(?:现在|这[次回]|今天|今晚|昨天|等会儿?|刚才|这几天|前两天|明[早天]|这周|后天|本周|下周|中午|最近|午后)[,。]?){0,2}(?:我|俺)(?![家爸妈哥姐弟妹儿女们同朋老])/u.test(s))return false
 const first=s.split(/[,。!~]/u,1)[0]
 return first.length>=4&&(!third.test(first)||/^我(?:在|要|准备|打算|正在|得|想|跟|给|[一二三四五六日天午晚早周末明今]{1,3})/u.test(first))&&
    /^(?:我|俺|今天我|这回我|这次我|早上我|明天我|最近我|刚才我)/u.test(s)&&
    (problemStatement(s)||/^(?:我|俺)(?:在|正|今天|刚|把|第一次|头回|给|轮到|负责|要|得|租|借|刚|等|才|自己|学|买|带|拿|用|想|打算|还|去|计划|这次|好不容易)/u.test(s))
}
// Advice is used only as an optional disambiguator. Never accept material
// that looks like a task, delivery, external claim or sensitive detail.
export function suggestion(value){
 if(!associationSafe(value)||value.length<8||value.length>78)return false
 const s=compact(value)
 return !third.test(s)&&!/(?:[我你您她]|(?<!吉)他|通知|答应|恭喜|录取|承认|记住|以后|建议你|请|一定|肯定|应该|必须|发送|转交|取消|已经|祝贺|成功|失败|拒绝|链接|打卡|群里|前面|名字|联系电话|你说|咱|谁|办好了)/u.test(s)
}

// A mention of somebody else in an independent trailing clause doesn't
// make the speaker's own opening activity third-party evidence. Never
// trim a restriction, a role correction, a condition or a sensitive turn.
const own=/^(?:(?:今天|昨天|这次|最近|刚才|明天|等会儿?|现在|一会儿?)[,。]?){0,2}(?:我|俺)(?=把|刚|先|要|正在|在|准备|想|打算|计划|试|给|买|拿|做|用|学|借|新|怕|希望|担心|等|来|负责|头回|第一)/u
const disclaimer=/(?:不(?:再|是|想|曾|要|会|做|用|准备)|没(?:有|做|去|在|用|完成)|搞错|错了|只是|其实|误解|并非|才是|说反|说错|开玩笑|假装|没做|作废|反悔|推迟|取消|说的|别提|放弃|传闻|据说|解释|授权|答应|改|约定|承诺|曾经|另外)/u
export function contextFragment(value){
 if(typeof value!=='string'||value.length>115||progressBarrier(value)||risk.test(value)||risk.test(compact(value))||
   disclaimer.test(compact(value))||evidenceType(value)||/[你您?？]|[他她]们|说|讲|喊|通知|据闻|知道了|要求|同意|禁止|停下|别再|替我|让我|帮我|代替/u.test(value))return
 const parts=value.split(/[,，；;。!！]+/u).map(w=>w.trim()).filter(Boolean)
 if(parts.length<2||parts.length>4)return
 const first=parts[0]
 if(first.length<8||first.length>32||!own.test(compact(first))||!priorStatement(first)||third.test(first))return
 const rest=parts.slice(1).join(',')
 if(!(third.test(rest)||/[他她]|(?:爷爷|奶奶|舅舅|表姐|表哥|伯伯|阿姨)/u.test(rest)))return
 return first
}
// A factual observation with an explicit location or household topic can
// separate two reports without being a candidate. It cannot grant access
// through an edit, another speaker, a request, an omitted or hidden event.
export function sceneAside(value){
 if(typeof value!=='string'||value.length>44||value.length<6||risk.test(value)||progressBarrier(value)||
   evidenceType(value)||/[你您他她?？:：]|我(?!家的)|准备|打算|还没|才是|原来|说|写|叫|让|要求|帮|要我|负责|决定|不|别|替|听说|刚才那|那件|之前|上次|过期|记得|突然|换|取消|然后|又来|没去|回头|现在要/u.test(value))return false
 const s=compact(value)
 return /^(?:(?:今天|昨天|刚刚|刚才|最近|下午|楼下|早上|晚上|大清早|那边|这边)[,，]?)?(?:我家的(?![人他她猫狗])|.{1,7}(?:门口|路口|楼下|街边|桥上|店里|边上|楼顶|旁边|小区|外面))[^,，。]{3,}/u.test(s)&&
  /(?:有人|好像|好看|挺|有点|现在|正在|[完好掉走开光]了|很|真|好[大小]|可爱|太.{1,6}了|好[多少]|一[辆栋群家片排])/.test(s)&&!third.test(s)
}
// A concrete report can describe an item obtained by an action. The
// actor may be absent, so permit this only for an independently verified
// suggestion and multiple strong anchors. Never attribute uptake.
export function resultShape(value){
 if(typeof value!=='string'||value.length<13||value.length>68||!associationSafe(value)||
    third.test(value)||currentActor.test(value)||evidenceType(value)||disclaimer.test(value)||/[?？]|说|讲|喊|提醒|请|打算|准备|提议|转述|教|决定|换|取消|别|不准|跟我|给我|建议|来着|[家爸妈哥姐弟妹叔姨]|了没|朋友|命令/u.test(value))return false
 const s=compact(value)
 return /(?:^|[,。])(?:用|拿|把|在)?[\p{Script=Han}]{2,6}(?:做|折|搭|织|刻|绣|裁|印|画|拼|剪|缝|包|磨|拍|烤|蒸|煮|写|粘|钉|贴)的[\p{Script=Han}]{2,8}/u.test(s)&&
    /(?:了|终于|一.{1,6}就|果然|居然|还是|总算|好像|都|这回|看着|听着|真像)/u.test(s)
}
export const reportStatement=value=>directReport(value)||resultShape(value)
