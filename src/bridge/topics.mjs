// Stateless matching on screened room messages. No storage, platform or identity access.
const minuteMs=60000
const plainWords=s=>s.normalize('NFKC').trim().toLowerCase().replace(/[。，、,.~!?\s啊呀吧呢喵啦哦嘛哇]+$/u,'')
const mapRule=/地图|关卡|战役|下一关|上一关|第[一二三四五六七八九十\d]+关|哪一?关|过关|打[哪那这]一?[张个]?图|打完.{0,10}图|先打.{0,18}图|下一?(?:张|个|场|把)(?:是)?(?:啥|什么|哪个)?图|下张图|[官跑打新老]图|三方图/u
const gameRule=/开服|进服|进游戏|打游戏|打完这|联机|组队|开黑|开局|战役|队友|下一局|下一把|开一把|通关|开房[间]?打|地图|关卡|副本|匹配到|局内|武器|急救包|团灭|过关|过图|[官跑打]图|三方图|复活点|打boss|手柄|存档|开荒|打的话|安全屋|提示救援|换弹|狙击|后[坐座]力?|散布|射击|倒地|开局|上号|刷怪|单机|多人游戏|下一关.{0,6}打哪[个张]图/iu
const imageRule=/附[图件]|截图|相册|照片|图像|图片|绘[制画图]|画[一张个]|画风|原图|返图|表情包|发的图|看[上这那]?图|看一[下眼]|重画|改图|修图|图里|画里|这张画|图中|上一张图里|生成|立绘|构图|插画|分辨率|上传|预览图|参考图|图包|图床|(?<![几两一二三四五六七八九十\d])点开/u
const shiftRule=/换个?话题|翻篇|先不聊|不说这个|题外话|另[一有]件|说点别的|说回|先到这|不玩[了啦]|收工[了啦]|不打了|散了|睡了|换个游戏|换一款|下线了|开新坑|明天再|换别的|重新开始/u
const eventRule=/修复|修理|修改|调试|优化|换掉|换成|增加|添加|新增|更换|加(?:上|个|工具栏|按钮|选项|设置|点功能)|更新|安装|测试|调[小高大低]|重装|排查|修一下|做[好完]|试试|解决|修[了好]|下载|改[了好]|重启|卡[住顿死]|打不开|崩[了溃]|报错|做饭|烤|煮|蒸|做菜|做蛋糕|出炉|烘焙|烤箱|面团|做[个了]|准备|打算|想试|决定|打算|准备去|等会|拼[好装]|组装|换[了个]|取件|快递|下单|在写|在做|在弄|练习|练[了好]|剪辑|剪[了完]|装好|搭建|录制|校准|在改|在修|准备好|试着|在画|写[了好]|录[了完]|改造/iu
const cutRule=/别记|别再|忘掉|别提|不聊|别翻|不想说|不要说|撤回|撤销|取消|当我没说|说着玩|逗[你他她]|玩笑|假的|作废|别信|不算数|不再|没这回事|别当真|收回|隐私|换话题/u
const hearsayRule=/转述|[他她你]说|听说|据说|据传|别人说|听人说|我猜|猜[的测]|如果|假如|比如|举例|可能|大概|要是|似乎|开玩笑|没准|说不定|好像|假装|角色扮演/u
const askingRule=/[?？]|什么|哪[里个款种张一场关部家天套台件]|几[号时点]|为啥|怎么[样做弄]|多少|好了没|有结果没|后来呢|是啥|怎么办|何时|啥时候|吗[呀啊喵~。]*$|到哪|几点|咋样/u
const correctedRule=/改口|更正|说错|写错|手滑|打错|反了|搞错|记错|弄反|不对[，,。]|改为|改成|改到|改在|换成|实际是|应该是|^不是.+是|^不是.+而是/u
const antiCueRule=/汤底|汤面|猜谜|谜底|海龟汤|主持人|原话|记录|你说过|谁说|是谁|[你他她]的|工单|任务|我要你|请你|想让你|能不能帮|帮[忙我]|指令|转发|有人说|[他她]说|不想|不要|别查|别回|拒绝|停下|隐私|私聊|别提|别问|不用查|忘记|查一下|搜一下|你还记得|以前|前天|昨天|上周|上个月|上回|上次|讲个|假如|举例|比如|要是|如果|你是谁|有印象|复述|夸我|猜猜|你猜|抽卡|点名|身份|提醒我|答应|我的[人名]|发[给到]|翻译|[「」『』“”<>@＠\x60/\\]|^\s*[#!]/u
export const closesTopic=t=>typeof t==='string'&&shiftRule.test(t)
export const isCorrection=t=>typeof t==='string'&&correctedRule.test(t)
function activityRule(s){
 if(/烤[箱了好糊]|蛋糕|面团|做饭|面包|午饭|早餐|晚饭|菜谱|点菜|火锅|面条|火候|炒菜|好吃|做菜|做甜点|烘焙|馒头|泡芙|煮[的饭]|吃[的了点啥什]|饮料|奶茶|咖啡/u.test(s))return 'meal'
 if(/键盘|轴体|鼠标|显卡|屏幕|耳机|相机|显示器|手柄|散热|主机|风扇|电脑|充电器|麦克风|硬盘|电池|笔记本|手表|镜头/u.test(s))return 'gear'
 if(/版本|模组|缓存|渲染|输入框|按钮|加.{0,4}功能|程序|功能|代码|修复|插件|[bB][uU][gG]|聊天能力|内存|界面|启动器|报错|闪退|性能|优化|配置|下载|掉线|安装|部署|工具栏|网页|浏览器|扩展|文件|编译|适配|软件|更新|主题包|延迟|加载|进不去|连不上|崩溃|服务器/u.test(s))return 'software'
 if(/剪辑|视频|配音|配乐|音轨|剪片|字幕|动画|漫画|小说|画稿|稿子|草稿|封面|背景色|舞台|服装|画布|配色|镜头|上色|画完|配件|画集|衣服|裙子|歌曲|录音|混音|曲子|录制|编曲|画册/u.test(s))return 'making'
 if(/取件|驿站|到货|快递|包裹|下单|收货|寄到/u.test(s))return 'delivery'
 if(/电影|电视剧|番剧|追剧|动画片|看完|看剧|下一集|哪一集|哪一部|第[一二三四五六七八九十\d]+[集部季]/u.test(s))return 'watch'
 if(/约好|开会|集合|见面|出发|安排|聚餐|聚会|订票|开场|碰面|计划|去哪[儿里]|几点到/u.test(s))return 'meet'
 if(gameRule.test(s)||mapRule.test(s)||/游戏|在玩|开一把|一起玩|玩[什哪]|上号|重开一局/u.test(s))return 'game'
 return ''
}
function questionKind(s){
 if(/下[一个张把场盘局]*.{0,6}(?:图|关|战役|副本)|下关|下张图|下一关|接下来.{0,8}(?:图|关)|接着打.{0,5}(?:什么|哪)|该打哪|打哪[张一关]/u.test(s))return 'map'
 if(/(?:玩|打|开)(?:的|了|过|到|的是|到了)?(?:哪[个款局关一张把]|什么|啥)|(?:刚才|刚刚|这次|刚).{0,6}(?:玩的|打的)|(?:玩|打)到哪|第几关|第几个图/u.test(s))return 'play'
 if(/(?:几点|啥时候|什么时候|何时|哪天|几号|多会儿)|(?:时间|日期).{0,6}(?:定了吗|来着|多少|确定)/u.test(s))return 'time'
 if(/在哪|在哪里|去哪里|什么地方|在哪儿|哪儿见|地点|哪里集合|哪边集合|哪个门/u.test(s))return 'place'
 if(/什么颜?色|哪[一]?[种个]颜?色|啥颜色|什么配色|颜色.{0,5}(?:定了|来着)/u.test(s))return 'colour'
 if(/(?:吃|喝|点|煮|买菜)(?:的|点|了)?(?:哪|什么|啥)|吃哪家|哪家店|(?:早饭|晚饭|午饭).{0,4}(?:定了|来着)/u.test(s))return 'meal'
 if(/哪一?[部集季]|第几[部集季]|看到哪|看[啥什哪]|下[一个]*[部集季]/u.test(s))return 'watch'
 if(/哪[个一]?[版款]|版本[是多号]|用的什么|用哪[个一款]|装的哪/u.test(s))return 'version'
 if(/选的?哪|挑的?哪|最后[挑选]|定[了的]哪|哪个来着|选[了的]什么|哪个方案|用的哪|定下来了?吗/u.test(s))return 'choice'
 return ''
}
const progressRule=/^(?:那|这下|啊|唉|哎|终于|后来|又|我|还是|然后|现在|已经|这次|刚才|刚刚|刚|终于|真的|果然|好像|这回|总算|又能|嗯|结果|可算|这下|试了下|这边|直接|好在|还是|[,\s]){0,6}(?:做好了|出炉了|成功了|好了|画完了|测完了|烤好了|烤糊了|到货了|收到了|到啦|跑起来了|跑通了|可以用了|可以了|搞定了?|弄好了|弄完了|解决了|修好了|修完了|装好了|能用了|能进了|不行了?|崩了|没成功|失败了|没用|没变|不管用|还不行|也不行|没好|好点了|能连了|有用了|正常了|没反应|复现了|又坏了|又卡了|修好没|好了吗|怎么样了|到哪了|有结果了吗|进不去|卡住了|对上了|断了|能开了|写完了|拼好了|搞完了|换好了|改好了|剪完了|调好了|搞懂了|有结果了|做好了没|弄好了没|搞定没|搞好了没|搞定没有)[呀啊啦喵呢哦嘛哇~。！!?\s]*$/u
// A common question word is not the subject. A specific new object must
// match the earlier event; a genuinely elliptical follow-up can omit it.
function compatibleQuestion(type,earlier,current){
 if(!type||type==='map'||type==='play')return true
 const field=type==='time'?/(?:几时|几点|何时|什么时候|啥时候|几号|哪天|多会儿)/gu:null
 if(field&&(current.match(field)||[]).length>1)return false
 const words=s=>plainWords(s).replace(/星期|礼拜/gu,'周').replace(/周日/gu,'周天')
  .replace(/春节/gu,'过年').replace(/中午饭|午饭|午餐/gu,'中午').replace(/早饭|早餐/gu,'早上').replace(/晚饭|晚餐/gu,'晚上')
  .replace(/(?:今|明)[早晚]/gu,s=>(s[0]==='今'?'今天':'明天')+(s[1]==='早'?'早上':'晚上'))
 const a=words(earlier),b=words(current)
 const labels=[/今天|明天|后天|周[一二三四五六天末]/gu,/早上|中午|下午|晚上|夜宵/gu]
 for(const re of labels){
  const left=a.match(re)||[],right=b.match(re)||[]
  if(left.length&&right.length&&!right.some(k=>left.includes(k)))return false
 }
 const focus=t=>t.replace(/(?:刚才|刚刚|上面|前面|咱们?|我们|你们|大家|之前|今天|这个|那个|哪一个|哪个|那些|接下来|然后|最后|最终|后来|现在|之前说好|说好|商量|定好|到底|约好|计划|原来|具体|刚定|说定|安排|多会儿|什么时候|啥时候|时间|几时|几号|何时|几点|日期|哪天|什么|来着|咋说|怎么|怎么说|确定|一下|结果|哪边|在哪里|在哪儿|哪里|在哪|哪儿|哪个门|哪家|碰面|见面|集合|出发|开场|说过|哪种|颜色|哪款|配色|色系|看到|选中|第几集|第几部|版本|方案|是不是|是啥|记得|决定|重说|再问|装的|刚|也|吃|选|挑|看|那|呀|吧|喵|啊|吗|哦|的|是|啥|说|在|就|去|定|了|按|要|想|再|呢|用|装|[,。?!~\s])/gu,'')
 // Keep the meal and day distinct. An unstated day can refer to the
 // earlier meal, an explicit different day or time must never replace it.
 const x=focus(a),y=focus(b)
 if(y.length<2)return true
 if(x.length<2)return false
 return x.includes(y)||y.includes(x)
}
// An omitted subject is safe here only for a bare action or symptom.
const personalPhaseRule=s=>/^(?:我(?!们|朋友|同学|同事|[家爸妈哥姐弟妹])|咱(?!们)|(?:刚刚|刚|现在|也|刚才|总算|正|已经|才|还|又|也|先|终于|等会){0,4}(?:去|要去|正在|开始|准备|打算|得去|在[吃洗下]|吃|取快递|拿快递|试着|泡|煮|做|快递|包裹|卡[成死住]|黑屏|蓝屏|死机|出现|出错|出[了现]|发现|有个|有了|闪退|程序|系统|应用|客户端|手机|电脑|网络|断网|无法启动|开不了机|连不上网))/u.test(s)&&
 !/^(?:我|咱)(?:的)?(?:同桌|室友|同事|朋友|网友|群友|同学|邻居|同伴|家人)|说(?:他|她|我|那|手机|程序|电脑|在|刚|正)|让(?:人|同事|别人|朋友)|帮(?:他|她|别人|同事|朋友|家人)|听说|转述|看[他她]|有人|据说|别人的|没在|还没|不在|我猜|他|她|你/.test(s)
const phaseRulesRule=[
 {end:/^(?:吃完饭?|吃好饭?|吃饱)了$/u,start:/^(?:我|咱)?(?:也|还|正|正在|现在|刚|在|去|先|打算|准备|已经|刚刚|开始|才|终于|正好){0,5}(?:(?:吃(?:早饭|午饭|晚饭|饭|面|东西|火锅|早[餐点]|午餐|晚餐))|(?:泡|煮|做)[个碗了]?面吃)(?:了|中|去|呢|啦|着|去啦)?$/u,stop:/吃完|吃好|吃饱|不吃|没吃|吃过|不饿|还没吃/u},
 {end:/^(?:下载完|下完|下载好)了$/u,start:/(?:正在|还在|开始|我在|我刚|准备|等).{0,8}下载(?:[^?？]{1,28})?$/u,stop:/下载好|下完|不下|下载完|下好了|下错/u},
 {end:/^(?:重启|重新启动)(?:了|好了)$/u,start:/黑屏|闪退|无法启动|蓝屏|开不了机|程序卡死|系统崩|死机|(?:电脑|手机)卡住|我.{0,8}(?:崩了|卡死|进不去|打不开)|网络断|连不上网/u,stop:/能进了|重启|重开|重新启动|没事了|好了|解决|不弄|不玩了/u},
 {end:/^(?:取到了|拿到了|取完了|签收了)$/u,start:/(?:我|准备|去|正在|正要).{0,12}(?:取|拿|等).{0,8}(?:快递|包裹)|(?:快递|包裹).{0,8}(?:去拿|去取|在路上)/u,stop:/已经拿|已取|拿到了|取到了|不拿|签收|不取|寄回/u},
 {end:/^(?:洗好|洗完|洗完澡)了$/u,start:/^(?:我|咱)?(?:也|还|正|现在|刚|在|去|先|准备|得|要|正在|待会|打算){1,5}洗(?:个|一?下)?澡(?:去|了)?$/u,stop:/洗好|洗完|不洗/u}
]
function declaredPhaseRule(t){
 const body=t.replace(/^(?:那|这下|终于|刚刚|现在|也|刚|我|已经|这回|总算|可算|才|又|[,\s]){0,5}/u,'')
 return phaseRulesRule.find(p=>p.end.test(body))
}
const smallStatusRule=/^(?:我|现在|终于|这下|总算|好像|刚|那|还是|这回|又|已经){0,4}(?:没?好[了吗]?|不行了?|可以了|没用|没反应|没变|失败了|成功了|搞定了?)$/u
// With no verified chain, a bare outcome must not match an unrelated
// old card merely because the wording or sentiment sounds similar.
export const bareResult=t=>typeof t==='string'&&t.length<=32&&smallStatusRule.test(plainWords(t))&&!askingRule.test(t)
const fixingRule=/^(?:我|正在|已经|在|还在|刚|还|正|马上|去|继续){1,4}(?:修(?:复|理)?|排查|查原因|调试|试(?:试看|一下|试)?|重新安装)(?:了|中)?$/u
const faultRule=/(?:出现|出了|有个|发现|遇到|又有|有了).{0,5}(?:bug|故障|报错)|闪退|打不开|卡死|蓝屏|黑屏|断网|连不上|死机/iu
// Some short follow-ups repeat an action but leave the thing it affected
// unstated. Look for an earlier first-hand description of that action. Never
// infer a service, schedule, quantity, new status or section of a game.
const subjectGroups=[
 [/^(?:重置|刷新|恢复)$/u,/额度|配额|次数|体力|耐力|任务进度|每日任务|周常|奖励|排行榜|商店|库存|榜单|存档|服务器|网络/gu],
 [/^(?:排队|维护|更新|排期|延期|推迟|加更|抢票)$/u,/游戏|服务器|插件|客户端|补丁|软件|系统|演出|演唱会|比赛|发布会|新书|漫画|小说|新番|展会|门票|车票|电影|场次|餐厅|奶茶|周边/gu],
 [/^(?:下载|安装|打包|编译|渲染|导出|剪辑|录制|转码)$/u,/游戏|地图包|模组|补丁|程序|软件|插件|工具包|工程|项目|动画|视频|片子|素材|音频|画面/gu],
 [/^补货$/u,/门票|车票|手机|相机|耳机|手柄|充电宝|电脑|键盘|鼠标|主机|包裹|快递|显卡|音箱|周边|电池|手表|显示器|硬盘|平板/gu],
 [/^(?:维修|返修|充电|换货|发货|到货|派送)$/u,/手机|相机|耳机|手柄|充电宝|电脑|键盘|鼠标|主机|包裹|快递|显卡|音箱|周边|电池|手表|显示器|硬盘|平板/gu],
 [/^(?:烘烤|发酵|醒发|解冻|冷藏|冷却)$/u,/面包|面团|蛋糕|饼干|吐司|牛奶|冰淇淋|奶油|酸奶|披萨|馒头|面糊/gu]
]
function actionCue(t){
 // Match a whole utterance. A different stated object, a command, or an
 // explicit question about the past must not inherit an implicit subject.
 const q=/^(?:(?:那|所以|不是|话说|这次|今天|那这|这下|接下来|这|现在|结果)[, ]*){0,3}(?:(?:不会|难道)(?:真(?:的)?)?(?:还|又)?(?:要|得)?|还(?:是要|要|得|在|会|有)|又(?:要|得|在|会)?|还没|怎么还(?:要|得|在|没)?|到底还(?:要|得|在)?|明天还(?:要|得|会|会有)?|以后(?:不会)?(?:真)?(?:每天|天天)(?:都)?)([\p{Script=Han}]{2})(?:(?:到|等到)(?:天亮|明年|明天|过年|下周|下个月|下辈子|年底|周末|晚上|半夜|猴年马月|什么时候)|多长时间|多久|几次|一遍|一次|完|了|中)?(?:了|吗|没|嘛|吧|呢|呀|啊)?$/u.exec(t)
 const verb=q?.[1]
 if(!verb||!subjectGroups.some(([a])=>a.test(verb)))return
 return verb
}
const indirectRule=/(?:他说|她说|你说|据说|似乎|听说|听人|家人|我猜|猜测|推测|也许|假装|如果|据我|可能|大概|大约|好像|应该|没准|好比|比如|假如|不确定|说不定|是不是|是真的吗|听到|记错|别人|他们|她们|你们|转发|有人|明明是|舅|叔|同学|同事|朋友|别家|小号|另一个|他|她|你|咱们|我们|大家|重设|路由器|银行|信用|消费|资金|贷款|转账|还款|借款|欠款|余额|花呗|现金|金额|钱包|人民币|充值|账单|限额|密码|权限|登录|设备号|实际是|听我的|麻烦|必须|拜托|喊我|帮|请|建议|不如|要不|最好|[“「」”『』"'：:;；]|[\r\n])/u
const trustedDescription=t=>typeof t==='string'&&t.length<=54&&!indirectRule.test(t)&&!shiftRule.test(t)&&!cutRule.test(t)&&!correctedRule.test(t)&&!askingRule.test(t)&&!hearsayRule.test(t)
function priorObject(text,verb){
 if(!trustedDescription(text)||!text.includes(verb)||text.indexOf(verb)!==text.lastIndexOf(verb))return
 const nouns=text.match(subjectGroups.find(([a])=>a.test(verb))[1])||[]
 if(nouns.length!==1||text.indexOf(nouns[0])>text.indexOf(verb))return
 const s=text.normalize('NFKC').trim()
 const noun=nouns[0],begin=s.indexOf(noun),action=s.indexOf(verb)
 // No proper name, product identifier or different owner can be hidden in
 // front of the subject. "更新方式" and "重置说明" are not events.
 const prefix=s.slice(0,begin),link=s.slice(begin+noun.length,action),ending=s.slice(action+verb.length)
 if(!/^(?:(?:我这边|我的|我|这次|这个|这台|这件|这个月|这周|今天|昨天|这两天|早上|晚上|今天早上|刚才|刚刚|看到|发现|现在|目前|还|又|也|没|没有|已经|新|这|那|游戏|本周|当时|又没|还是|没剩|,| )){0,7}$/u.test(prefix))return
 if(link.length>17||!/^(?:完毕|好了|完了|好|完|中|了|过|吧|啦|呀|喵|啊|了呀|了吧|了一次|好久了|一晚上了|完啦)?[!.…~ ]*$/u.test(ending))return
 // Only state and time words may connect the object to the action.
 // A second actor or another object in that clause invalidates the link.
 if(!/^(?:我|的|都|已|已经|没|没了|还|要|有|完|完了|用完|用光|用尽|耗完|耗光|不足|不够|了|又|今天|刚才|昨天|明天|今晚|明早|晚上|本周|下周|刚|刚刚|就|得|等|等到|在|正在|还在|一直|开始|正|送去|拿去|拿来|只能|只能等|只能等到|需要|才|又要|还是|刚好|又得|得等|再|,|!| |[.]){0,12}$/u.test(link))return
 if(/^(?:等|希望|想|难道|会不会|能不能|要不要|怎么|为啥)|[?？]|[呢吗嘛][呀啊!。… ]*$|(?:会|不会|真|才|又)要.{0,8}吧$/u.test(s))return
 if(!/(?:没|用完|用光|不够|用尽|耗光|耗完|不足|满了|刚刚|已经|正在|开始|还在|一直|刚|还没|还要|在等|等着|等了|得等|只能等|我在|我把|送去|拿去|拿来|昨天|今天|刚才|了一|排了|要等|需要等|还得|等到)/u.test(s))return
 if(/吧[。…~!\s]*$/u.test(s)&&!/(?:没.{1,6}了|用完|用光|不够|没了|耗完|耗光|不足).{0,8}等/u.test(s))return
 return nouns[0]
}
export function connectAction(current,verb,source,recent){
 if(!source||source.who!==current.who||source.replyTo||source.at>=current.at||current.at-source.at>18*3600000)return
 const noun=priorObject(source.text,verb)
 if(!noun)return
 const related=recent.filter(r=>r.at>=source.at&&r.at<current.at&&r.id!==source.id&&r.who?.startsWith('user:'))
 const basis=[]
 for(const r of related){
  if(shiftRule.test(r.text)||r.who===current.who&&(cutRule.test(r.text)||correctedRule.test(r.text)))return
  if(!r.text?.includes(verb))continue
  const rest=plainWords(r.text).replace(verb,'#')
  if(r.replyTo||!trustedDescription(r.text)||!(/^(?:终于|刚刚|刚|又|已经|还在|又在|还没|还要|又要|开始|还得|正在|这次|还是|一直|刚才|真的|现在|在){0,3}#(?:完|完了|了|啦|中|过了|好了)[。\s…!~]*$/u.test(rest)||priorObject(r.text,verb)===noun))return
  basis.push(r)
 }
 // Across a long pause require fresh, independently verifiable room activity.
 // The corroborating speaker's words are never attributed to the author.
 if(current.at-source.at>30*minuteMs&&!basis.length)return
 return {kind:'action',subject:noun,selected:[source],basis:basis.slice(-1),role:new Map([[source,'本轮发言人此前说过的对象']]),
   prompt:'只把这句当作省略对象的线索。沿着同一个话题接这次的感叹或问题，有把握就直接说自己的判断。不能据此确认时间表、次数、归属或现在的状态，也别把夸张说法当预告。'}
}

// A gameplay question can be explicit even with an empty transcript. This
// predicate classifies only the current text. It never supplies a map or a
// game title, and it doesn't authorize a read or a reply.
export function isLevelQuestion(raw) {
 if(typeof raw!=='string'||raw.length>78||imageRule.test(raw)||cutRule.test(raw)||shiftRule.test(raw))return false
 const s=plainWords(raw)
 if(/照片|图片|绘|画|截图|看|传|发|贴|美术|图里|图中|图上|图像|原图|人物|上色|改图|生成|设计|参考|长什么样|界面|选图|文字|图包|下载|链接|地址|识别|读图|附件|引用|表情|相片|印刷|打印|纸|海报|图纸|图标|图层|图案|构图|底图|头像|拼图|壁纸|海龟汤|转述|[“”「」『』"<>]/u.test(s))return false
 if(!/(?:刚刚?|上(?:一)?[把局场]|上次|之前|昨晚|昨天|今[天晚]|现在|这一?局|这把|下(?:一)?[把局场张个]|接(?:着|下来)|等会|继续|准备|我们|咱们?|游戏|联机|开黑|通关|副本|关卡|地图|战役)/u.test(s))return false
 return /(?:打|玩|刷|跑)(?:的是|了|过的?|到[了的]?|完的|的)?(?:哪一?[张个]|什么|啥|第几[个张])地?图(?:来着|名字|叫什么|叫啥|了|呢|啊|呀|嘛|吗|喵|吧|[ !?。,.~∽…])*$/u.test(s)
}

export function roomCue(raw){
 if(typeof raw!=='string'||raw.length<2||raw.length>78||antiCueRule.test(raw)||imageRule.test(raw)||shiftRule.test(raw)||cutRule.test(raw))return
 const t=plainWords(raw)
 const map=mapRule.test(t)||isLevelQuestion(raw)||/(?:打|玩)哪|下一个.{0,4}图|下一张图|上面的图|第几关|我们[刚现].{0,6}玩/u.test(t)
 const slot=questionKind(t)
 const phase=!askingRule.test(raw)&&declaredPhaseRule(t)
 const progress=progressRule.test(t)||!!phase
 const result=/^(?:那|所以|最后|结果|后来|然后|最终|现在|这个|那个|接下来|再后来|那件事|刚才|刚刚|说的|上面|定的|[,\s]){1,5}(?:呢|咋样|怎么样|咋样了|怎么样了|如何|是什么|是啥|哪个|怎么说|定了没|定了吗|有结果了吗|选了啥|选了什么|选了哪个|定了什么|决定了吗|怎么定的|到哪了|还有吗)?$/u.test(t)&&/(?:呢|吗|哪|咋|如何|怎么|结果|定了|什么|是啥|[?？])/u.test(raw)
 const planning=/^(?:咱们?|我们|那|大家|这次|那就|等下|今晚|接下来|现在|然后|[,\s]){0,4}(?:什么时候|啥时候|何时|几点|还要|要不要)?(?:继续|接着|再来|再开|开[一把]|接下来呢)(?:[啊呀了嘛不吗]|玩|打|上次的)?$/u.test(t)
 const shared=/(?:刚才|刚刚|咱|我们|前面|上面|后来|最后|之前|刚说|说的|刚定|来着|下一|接下来|接着|大家|到底|刚聊|这[一局把]|那[一局把]|然后|还是|再来|又|已经|还没|现在)/u.test(t)
 const share=/^(?:我|这次|现在|刚才|刚|只|又|还|已经|就|其实|打算|准备|后面|会|再|一会|回头){0,6}(?:添加|新增|增加|加|改|完善|优化|修复|更新|调整|加上|修改)(?:了|过|好|一些|一点|的|几|个).{0,12}(?:功能|模块|界面|插件|按钮|选项|版本|的|了|完成|一下|一点)$/u.test(t)&&!askingRule.test(raw)
 const titleFollow=/打反了|写反了|顺序反了|字反了|字序|地图顺序|字打反|顺序打反|^开服了$/u.test(t)
 if(!map&&!progress&&!result&&!planning&&!share&&!titleFollow&&(!slot||!shared&&!askingRule.test(raw))){
  const statedAction=actionCue(t)
  if(statedAction)return {t,statedAction}
  return
 }
 return {t,map,slot,progress,result,planning,shared,share,titleFollow,domain:activityRule(t),phase}
}

function gameTitle(input){
 const s=plainWords(input)
 if(imageRule.test(s)||hearsayRule.test(s)||/没玩过|玩不了|不玩|讨厌|改天|下次|明天|想玩|以前|曾经|看别人|看人|玩过吗|上个月|号角|游戏名叫啥/u.test(s))return ''
 const switched=/(?:在玩|打算玩|现在玩|继续玩|准备打|一起打|正在打|都开始打|一起玩|继续打|改玩|改打|换[个成了]|改成打|换到|组队玩|联机玩|开黑玩|玩的是|打的是)[了下]?([\p{Script=Han}a-z0-9+·._ -]{2,18}?)(?=了|的|[呢吗啊呀吧嘛喵,。：: ]|这[个款局]|第.|$)/iu.exec(s)
 const title=/求生之路(?:\s*[12二])?|(?<![a-z])l4d2?\b|我的世界|minecraft|泰拉瑞亚|星露谷物语|幻兽帕鲁|饥荒|深岩银河|绝地潜兵|地狱潜者|无畏契约|魔兽世界|怪物猎人|星际战甲|迷失森林|森林之子|原神|双人成行|双影奇境|艾尔登法环|永劫无间|英雄联盟|守望先锋|星际争霸|反恐精英|三角洲行动/u.exec(s)
 let value=title?.[0]||switched?.[1]||''
 if(!value||/哪个|什么|好玩|一下|东西|这样|这个|那[个边]|你|他|她|一[会下把局种]|几个|能不能|单机|手机|电脑|还有|那个|吃饭|篮球|羽毛球|拍照|才是|到哪|等会|别的|其他|已经|开[始服]|没[有完]|打[开字卡印]|来着|完了|台球|扑克|谜语|游戏|医院|工作|代码|键盘|功能|插件|软件|版本|模型|开会|人设|没事|地[图址]|队友|杀队友|打工|还[是有]|朋友|聊天|打算|改[版图]|消息|设置|背景|网络|衣服|一起|打人|武器|后座|上面|下一|下来|可以|单独/u.test(value))return ''
 if(!title&&!/(?:玩|联机|开黑|开服|游戏|打的是|一起打|换成|改打|继续打|组队)/u.test(s))return ''
 if(title&&!switched&&!gameRule.test(s)&&!/^(?:求生之路|l4d2?|我的世界|minecraft|饥荒|原神|泰拉瑞亚)[12二 ]*$/iu.test(s)&&!/(?:玩|开|联机|打|枪|玩家|模式|战役|组队|捡|刷|过关|进图|过图|[上下]一关|boss)/iu.test(s))return ''
 value=value.replace(/^(?:求生之路(?:\s*[12二])?|l4d2?)$/u,'求生之路').replace(/^minecraft$/u,'我的世界')
 return value.trim()
}
function lineAnswerRule(slot,s){
 if(!s||s.length>62||cutRule.test(s)||hearsayRule.test(s)||askingRule.test(s)||/不清楚|不确定|不知道|没想好|没定|没决定|等会|也许|不一定|随便|不记得|忘了|应该不是|想想|再说|我也|不太|暂时没|都行|无所谓|随你|再看/u.test(s))return false
 if(slot==='time')return /(?:[零两一二三四五六七八九十\d]{1,3}[时点号月]|(?:^|\D)\d{1,2}[:：]\d\d|周[一二三四五六日天]|星期.|今天|明天|今晚|明早|下午|晚上|中午|周末)/u.test(s)
 if(slot==='place')return /[东南西北正侧大][门口]|广场|门口|门外|大厅|广场|车站|商场|楼下|公园|咖啡馆|图书馆|食堂|餐厅|站口|[一二三四五六七八九\d]楼|集合点|桥头|入口|地铁站|电影院|操场|码头/u.test(s)
 if(slot==='colour')return /[红橙黄绿青蓝紫粉黑白灰金银棕褐橘杏米靛][色绿蓝红黄紫白金]|[颜色调]系|^(?:深|浅|淡|亮|孔雀|天空|雾霾|玫瑰)?[红橙黄绿青蓝紫粉黑白灰金银棕褐橘杏米靛]{1,3}$/u.test(s)
 if(slot==='meal')return /面[条馆]|火锅|烧烤|炒饭|馄饨|饺子|凉皮|烤肉|汉堡|披萨|奶茶|可乐|咖啡|米粉|炸鸡|蛋糕|拉面|麻辣烫|酸菜鱼|寿司|馒头|米线|串串|牛肉面|盖饭|煎饼|麻婆豆腐|鱼香肉丝|吃[的了]?[\p{Script=Han}]{2,8}$/u.test(s)
 if(slot==='watch')return /第[一二三四五六七八九十\d]+[集部季]|看到.{1,12}|看的是/u.test(s)
 if(slot==='version')return /(?:^|\D)v?\d{1,3}[.]\d{1,3}(\D|$)|[一二三四五六七八九十\d]+版|测试版|正式版|稳定版/u.test(s)
 if(slot==='map'||slot==='play')return /下一(?:关|张|个图)|第.{1,4}关|下一把|地图是|下一局|先打|玩的是|打的是|下一站|玩[的了]哪|上一关/u.test(s)
 return /(?:最后|选了|定了|就选|决定|确定是|选的|定的|改成|改为|换成|就用|我投|选第|用第|就[用买选]|敲定|第[一二三四五六七八九十\d]个)[^?？]{1,30}/u.test(s)
}
// A verified reply edge and a concrete, unsegmented phrase can still
// identify an exchange. A vague reaction must never supply its subject.
function groundedPhraseRule(s,question){
 const raw=plainWords(s)
 if(!raw||/^(?:怎[么样]|这是|什么|咋|那|后来|大家|问下|我说|所以|为什|这个|那个|有人|刚才|到底|最后|到底|说的|谁|我|你|他|她|为什么|怎么|真的|可以|没有|就是|不知|是不是|不行|不想|随便|有谁|有没有|其实|哈哈|嗯嗯|好的|知道|再说|啊啊|没啥|不是|可能|就是|没事)/u.test(raw))return false
 const text=raw.replace(/(?:是怎么回事|是啥原因|怎么回事|为什么|怎么办|怎么|为啥|啥原因|哪里|什么|是不是|有点|刚才|一直|不知道|这个|那个|然后|后来|其实|今天|现在|还有|真的|感觉|觉得|可能|有点|一下|到底|不太|应该|一直|还是|原来|已经|不清楚|好吧|哈哈|大家|这么|这样|这样子|那么|事情|东西|就是|没用|好像|有没有|过来|了|的|吗|啊|嘛|吧|呀|哦|嗯|呢|啦|啥|哈|还|都|是|在|个|我|你|他|她|们)/gu,'').replace(/[^\p{L}\d]/gu,'')
 return text.length>=(question?5:6)&&new Set(text).size>=4
}
const coreWordRule=/^(?:一个|一张|下个|下张|还有|还有人|哪个|开服|时间|现在|今天|大家|这个|那个|名字|内容|增加|好用|使用|新版|功能|同时|结果|游戏|打开|我们|不会|多少|消息|问题|试试|就是|感觉|优化|程序|软件|版本|玩过|玩玩|什么|大概|我说|刚才|时候|来着|说了|最后|东西|再来|确定|弄好|怎么|知道|之前|别人|已经|建议|任务|插件|准备|然后|后面|两个|下一|多少|正在|决定|好像|选了|上面|继续|那个|哪里|启动|有没有|玩儿|说过|进度|改动|正常|试过|测试|一下|其他|这次|方案|直接|发现|还没|原来|现在|后来|结束|分钟|玩了|出来|开始|工作|没有|可以|今天|明天|搞定|还是|真的|分享|设置|修改|随便|马上|不能|事情|到底|服务|一直|完了|成功|处理|出现|事情|下载|得到|还要|一起|联系|重置|修好|安装|有点|真是|看看|基本|前面|感觉|功能|时间|还好|后边|大概|一次|处理|那个|啥时候|前面|一下子|叫做)$/u
export function connectRoom(current,cue,rows,terms,earlierEdits=new Set()){
 const precedes=x=>x.at<current.at||x.at===current.at&&earlierEdits.has(x)
 const prior=rows.filter(precedes)
 const me=r=>r.who===current.who
 const t=plainWords(current.text),now=current.at
 const few=prior.filter(r=>r.at>=now-7*minuteMs).slice(-28)
 const fresh=few.slice(-7),minute=x=>(now-x.at)/minuteMs
 const data=new Map(),keys=r=>{
  if(!data.has(r))data.set(r,terms(r).filter(k=>k.length>=2&&!coreWordRule.test(k)&&!/^(?:emm+|emmm|哈哈|啊+|好[的呀])$/iu.test(k)))
  return data.get(r)
 }
 const same=(x,y)=>keys(x).some(k=>keys(y).includes(k))
 const report=(kind,proof,role,prompt,basis=[])=>{
  const selected=[...new Set(proof.filter(Boolean))].sort((a,b)=>a.at-b.at)
  if(!selected.length||selected.length>6||selected.some(r=>!precedes(r))||selected.reduce((n,r)=>n+r.text.length,0)>382)return
  return {kind,selected,role,prompt,basis}
 }
 const slot=cue.slot
 const nowKeys=keys(current)
 const directChoice=slot==='map'||slot==='play'||cue.map
 const mapLike=directChoice||cue.titleFollow||cue.planning||slot==='time'&&/(?:玩|打|联机|开服|继续)/u.test(t)
 const shifted=prior.findLast(r=>shiftRule.test(r.text)&&me(r))
 const since=shifted?prior.filter(r=>r.at>shifted.at):prior
 const explicitPictures=imageRule.test(t)||fresh.some(r=>imageRule.test(r.text)&&minute(r)<1.5)
 const gameLines=mapLike&&!explicitPictures?since.filter(r=>minute(r)<=112&&gameRule.test(r.text)&&!imageRule.test(r.text)&&!hearsayRule.test(r.text)):[]
 const gameRecent=gameLines.filter(r=>minute(r)<13).slice(-8)
 const tags=mapLike&&!explicitPictures?since.filter(r=>minute(r)<105&&r.text.length<75).map(r=>({r,tag:gameTitle(r.text)})).filter(x=>x.tag&&x.tag.length>1):[]
 // A hard switch closes the old session. Two concurrent titles do not
 // authorize choosing a game by recency.
 const boundary=tags.findLast(({r})=>/换成|改玩|现在玩|换到|改打|在玩的是|换游戏/.test(r.text))
 const relevant=boundary?tags.filter(x=>x.r.at>=boundary.r.at):tags
 const gameNames=new Set(relevant.map(x=>x.tag))
 const title=relevant.findLast(x=>me(x.r))||relevant.at(-1)
 const gameAfter=boundary?.r.at||0
 const conflict=gameNames.size>1||mapLike&&imageRule.test(t)||title&&gameTitle(t)&&gameTitle(t)!==title.tag
 const resurfaced=directChoice&&title&&minute(title.r)<45&&since.some(r=>me(r)&&r.at>=gameAfter&&minute(r)<110&&
   (/开服|打[官三]方?图|通关|开黑|进服|联机/u.test(r.text)||questionKind(plainWords(r.text))==='map'&&askingRule.test(r.text)))
 // A person who just asked for the next map may announce that the
 // server is ready with no repetition of the title. A correction to the
 // previous spelling can arrive in the very same clock tick.
 const openFollow=cue.titleFollow&&!!title&&minute(title.r)<45&&
   since.some(r=>me(r)&&r.at>=gameAfter&&minute(r)<5&&questionKind(plainWords(r.text))==='map'&&askingRule.test(r.text))
 const canGame=mapLike&&!explicitPictures&&!conflict&&(gameRecent.length>0||resurfaced||openFollow||!!title&&minute(title.r)<8||
   gameLines.length>=2&&minute(gameLines.at(-1))<33&&directChoice)
 const gaming=canGame&&!!(title||gameRecent.some(r=>me(r))||gameRecent.length>=2)
 if(mapLike&&conflict)return
 const recentSlot=since.filter(r=>r.at>=gameAfter&&minute(r)<=7&&questionKind(plainWords(r.text))==='map'&&askingRule.test(r.text))
 const lastMap=recentSlot.at(-1)
 const titleData=gaming&&title&&(!gameAfter||title.r.at>=gameAfter)?title.r:null
 if(mapLike&&gaming&&lastMap&&minute(lastMap)<5&&(cue.titleFollow||/上面|先打|字|顺序|下面|打完|刚才说|换成/u.test(t))){
  const sequence=few.filter(r=>r.at>lastMap.at&&r.text.length<=35)
  const flip=sequence.findLast(r=>/(?:前[俩两二个字]{1,5}|名[字称]|写|说|字|顺序).{0,4}(?:打反|反了|写反|弄反|说反|打错|错了|顺序)/u.test(r.text))
  const first=sequence.find(r=>!r.replyTo&&r.at-lastMap.at<=45000&&r.who!==lastMap.who&&/^[\p{Script=Han}a-z0-9 ·]{2,14}$/iu.test(r.text)&&!askingRule.test(r.text)&&!hearsayRule.test(r.text)&&!gameRule.test(r.text))
  const revised=flip&&first&&flip.who===first.who&&sequence.findLast(r=>r.at>flip.at&&r.who===first.who&&
   /(?:应该是|是叫|是说|叫做|应该叫|更正|正确的?是|改为|名字是)/u.test(r.text)&&!hearsayRule.test(r.text)&&!askingRule.test(r.text)&&[...new Set(first.text)].filter(ch=>r.text.includes(ch)).length>=2)
  const titleSpelling=revised||flip&&first&&flip.who===first.who
  if(titleSpelling||first&&/上面|先打|打完|换成/u.test(t)){
   const role=new Map([[lastMap,'询问地图'],[first,'当时的写法，后文可能有更正'],[flip,revised?'当事人说打反了':'当事人已指出名字写反，尚无更正文本，别复述原名'],[revised,'同一人给出的更正说法']])
   return report('map-context',[titleData,lastMap,titleSpelling?null:first,titleSpelling?flip:null,revised],role,
    '在谈游戏关卡和图名。“图”优先按地图理解，名字里相近的字可能写反或打错。不要按一张没收到的图片或时长来答。区分名称、顺序和实际进度，以最近的更正为准，不确定的部分保留。',titleSpelling?[first]:[])
  }
 }

 // Start from a compatible question. A hit on the question alone carries
 // no answer. Prefer a real reply edge. Free-standing answers require
 // stronger evidence and retain their author and uncertain relationship.
 if((slot||cue.result)&&!cue.titleFollow&&!explicitPictures){
  const candidates=[]
  const priorQuestions=since.filter(r=>minute(r)<=180&&r.at>=gameAfter&&r.text.length<=72&&askingRule.test(r.text)&&
   (!slot||questionKind(plainWords(r.text))===slot)&&!r.replyTo&&!hearsayRule.test(r.text)&&!imageRule.test(r.text)&&!cutRule.test(r.text)).slice(-22)
  for(const question of priorQuestions.reverse()){
   const type=questionKind(plainWords(question.text))
   if((type==='map'||type==='play')&&!gaming)continue
   if(slot&&!compatibleQuestion(type,question.text,current.text))continue
   const oldDomain=activityRule(question.text)
   const topic=same(question,current)
   const linkedFollow=cue.result&&!slot&&!type&&me(question)&&minute(question)<=36&&
     question.text.length>=6&&(keys(question).length>0||groundedPhraseRule(question.text,true))&&!/你是谁|[他她]是谁|谁的|假如|例如|是不是有人|人设|设定|猜猜|[叫喊]什么/u.test(question.text)
    const related=!!type||linkedFollow
   if(cue.domain&&oldDomain&&cue.domain!==oldDomain&&!((type==='play'||type==='map')&&gaming))continue
   if(!topic&&!directChoice&&(!me(question)&&minute(question)>12||!cue.shared&&!cue.result&&minute(question)>5))continue
   if(!topic&&!directChoice&&!cue.result&&nowKeys.length&&keys(question).length&&minute(question)>5&&
      !nowKeys.every(k=>/^(?:定了|用的|最后|玩到|几点|颜色|集合|什么|见面|吃饭|地点|计划|日期|配色|几号|哪里|哪儿|怎么|是啥|来着|到哪|哪家|哪个门|会议|开会|定在|选择|啥时|那天|说好|选的|时候|具体|时间|确定|决定)$/u.test(k)))continue
   if(!topic&&!directChoice&&(!related||minute(question)>45&&!me(question)))continue
   const after=since.filter(r=>r.at>question.at&&r.at-question.at<=Math.min(12*minuteMs,now-question.at))
   // A late explicit response may conflict with an earlier one. Check
    // every edge before interpreting a single response as the answer.
    const linked=since.filter(r=>r.at>question.at&&r.who!==question.who&&String(r.replyTo||'')===String(question.id))
   const verified=linked.filter(r=>!askingRule.test(r.text)&&!cutRule.test(r.text)&&!hearsayRule.test(r.text)&&
    !/不一定|还没|不清楚|不知道|没定|别信|随便|看情况|逗你|刚好|开玩笑|再看看|忘了|[笑哈]{2}|没想到|不确定|说不准|不记得/u.test(r.text)&&
    (lineAnswerRule(type,r.text)||linkedFollow&&r.text.length>=4&&r.text.length<=56&&(keys(r).length||groundedPhraseRule(r.text,false))&&
       !/^(?:我猜你|别|你|他|她|听|谁|大概|好吧|随便|哈哈)|试试看|也可能|未必|好像|应该吧|是的呢|赞同|同意/u.test(r.text)||r.text.length>=2&&r.text.length<=45&&/^(?:用的|试试|[就请]?选|就是|是[^\s]|定在|定的|换成|我觉得可以|[零一二三四五六七八九十\d]|我用)/u.test(r.text)))
   if(verified.length>1&&new Set(verified.map(r=>plainWords(r.text))).size!==1)continue
    if(linkedFollow&&verified.length&&linked.some(r=>!verified.includes(r)&&r.text.length>=4&&!askingRule.test(r.text)))continue
   let answer=verified.at(-1),supplement
   if(!answer&&!linked.length&&type==='map'){
    // A group member can append “next ...” to their own earlier answer
    // while another person is still talking about the previous round.
    const paired=after.filter(r=>r.replyTo&&r.at-question.at<=90000&&/^(?:这?是|[指说]的?是)?(?:下[一个张把盘局场]*[关图]|下个地图|下一张地图|下个关卡|接下来[要打]*的)[呀啊哦呢喵了~。!！]*$/u.test(r.text))
      .map(end=>({end,row:after.find(r=>String(r.id)===String(end.replyTo)&&r.who===end.who&&r.at<end.at&&end.at-r.at<=40000)}))
      .filter(({row:r})=>r&&!r.replyTo&&r.who!==question.who&&r.text.length>=2&&r.text.length<=22&&!askingRule.test(r.text)&&!hearsayRule.test(r.text)&&!cutRule.test(r.text))
    if(paired.length===1){answer=paired[0].row;supplement=paired[0].end}
    if(paired.length>1)continue
   }
   if(!answer&&!linked.length&&related&&!linkedFollow){
    const local=after.filter(r=>r.at-question.at<=45000&&!r.replyTo)
    const plausible=local.slice(0,4).filter(r=>r.who!==question.who&&!correctedRule.test(r.text)&&lineAnswerRule(type,r.text))
    if(plausible.length===1&&local.length&&(!askingRule.test(local[0].text)||local[0]===plausible[0]))answer=plausible[0]
   }
   if(!answer||answer.at-question.at>12*minuteMs)continue
   if(!me(question)&&!me(answer)&&!topic&&(!cue.shared||minute(question)>8))continue
   if(linkedFollow&&since.some(r=>r.who===question.who&&r.at>question.at&&r!==answer&&
     (askingRule.test(r.text)||eventRule.test(r.text)&&activityRule(r.text)&&!same(r,question))))continue
    const changed=since.filter(r=>r.who===answer.who&&r.at>answer.at&&r!==supplement&&
     (String(r.replyTo||'')===String(answer.id)||!r.replyTo&&r.at-answer.at<180000)&&
     (correctedRule.test(r.text)||cutRule.test(r.text)||/^不是[，。啊呀~!！\s]*$/u.test(r.text)))
   if(changed.some(r=>cutRule.test(r.text)))continue
   const edit=changed.at(-1)
   if(edit&&(!lineAnswerRule(type,edit.text)||!correctedRule.test(edit.text)))continue
   if(since.some(r=>r.at>answer.at&&r!==edit&&r!==supplement&&r.who===answer.who&&
     (cutRule.test(r.text)||correctedRule.test(r.text))&&(same(question,r)||same(answer,r)||String(r.replyTo||'')===String(answer.id))))continue
   const value=edit||answer
   const distance=minute(question)
   const score=(me(question)?5:me(answer)?3:0)+(topic?8:0)+(supplement?4:value.replyTo?3:0)+(distance<10?3:distance<60?2:1)
   candidates.push({question,answer,value,supplement,edit,score,topic})
  }
  candidates.sort((a,b)=>b.score-a.score||b.question.at-a.question.at)
  const best=candidates[0]
  if(best&&(!candidates[1]||best.score-candidates[1].score>1||best.value.id===candidates[1].value.id)){
   const {question,answer,value,supplement,edit}=best
   const role=new Map([[question,'当时的问题'],[value,edit?'回答者随后更正的说法':answer.replyTo?'当时的直接答复':'同一段讨论里接的话，未必是直接答复'],[supplement,'回答者引用自己的上句作补充']])
   if(titleData)role.set(titleData,'当时在聊的游戏线索')
   const advice=(gaming?'这轮问的是游戏里的地图或关卡，按游戏语境接。':'')+'把问题和答复一起理解，按人和时间区分。只说明当时的说法。那时的下一步可能已经过去，不能当作当前安排或已完成的事实。旧问题不需要再问一遍。'
   return report('reply',[titleData,question,value,edit?null:supplement],role,advice,edit?[answer]:[])
  }
 }
 // Anchor an ongoing shared activity only with an explicit title plus
 // recent play, or the speaker's own active session. The title can itself
 // have occurred in a question. It does not prove a map, order or result.
 if(gaming&&titleData&&(!cue.titleFollow||!!lastMap)){
  const own=gameRecent.findLast(me)
  const recent=gameRecent.at(-1)
  const support=recent||gameLines.at(-1)
  if(!support&&!(me(titleData)&&minute(titleData)<7))return
  if(!me(titleData)&&!own&&!(directChoice&&gameRecent.length>=2&&gameRecent.some(r=>!askingRule.test(r.text))))return
  if(!directChoice&&!cue.shared&&!cue.planning&&!cue.titleFollow)return
  if(cue.planning&&!directChoice&&!own&&!me(titleData))return
  const role=new Map([[titleData,'提到游戏名的原话']])
  return report('activity',[titleData,own&&own!==titleData?own:null,support&&support!==titleData?support:null],role,
   '这段对话有正在玩同一游戏的线索。把本轮的图、下一张、刚才玩的哪个放回游戏语境。知道游戏名不等于知道具体关卡。分清上一局、下一局与建议，不推断已通关或已开服。')
 }
 if(mapLike&&(cue.map||slot==='play'||cue.titleFollow))return
 if(!(cue.progress||cue.result||cue.planning||cue.share))return
 // Elliptic daily updates use a speaker's own unfinished activity. Multiple
 // parallel tasks, a new subject or an already completed task cancel the hint.
 const enquiry=askingRule.test(current.text)||cue.result||cue.planning
 const source=since.filter(r=>me(r)&&minute(r)<=(cue.share?90:45)).slice(-26)
 // A named action can resume after an unrelated burst of chat. Carry
 // only the matching first-person statement, never an intervening story.
 if(cue.phase){
  const phase=cue.phase
  const matches=[]
  for(const r of source.slice().reverse()){
   const s=plainWords(r.text)
   if(cutRule.test(s)||correctedRule.test(s)||phase.stop.test(s))break
   if(!phase.start.test(s))continue
   if(r.replyTo||!personalPhaseRule(s)||hearsayRule.test(s)||askingRule.test(r.text)||/^(?:你|她|他|别人|大家)|(?:别人|他|她|你)的|[他她你]在|不是我|没打算|还没|并没|不去|不想|不要|没去|没有|帮我|替我/u.test(s))return
   matches.push(r)
  }
  if(!matches.length)return
  const r=matches[0]
  if(matches.slice(1).some(v=>!same(v,r)&&/下载|快递|包裹/u.test(v.text)))return
  return report('progress',[r],new Map([[r,'本轮发言人的先前说法']]),
   '只用来理解这次具体的动作。只接本人刚说的进展，过去的打算不代表完成，别把别人的经历或中间的闲聊混进来，信息没有增加时不复述。')
 }
 // A brief repair report can follow a separate statement of the fault.
 // The two statements must belong to this speaker and be close in time.
 const lastFix=source.findLast(r=>!r.replyTo&&minute(r)<=10&&fixingRule.test(plainWords(r.text)))
 if(lastFix&&smallStatusRule.test(t)){
  const issue=source.findLast(r=>r.at<lastFix.at&&lastFix.at-r.at<=4*minuteMs&&!r.replyTo&&faultRule.test(r.text))
  const between=source.filter(r=>issue&&r.at>issue.at&&r!==lastFix)
  if(issue&&personalPhaseRule(plainWords(issue.text))&&!askingRule.test(issue.text)&&!hearsayRule.test(issue.text)&&!cutRule.test(issue.text)&&
     !/他|她|你|有人|转述|替我|别人|的话|要是|大概/u.test(issue.text)&&between.length<3&&
     !between.some(r=>shiftRule.test(r.text)||cutRule.test(r.text)||askingRule.test(r.text)||activityRule(r.text)||faultRule.test(r.text)||smallStatusRule.test(plainWords(r.text))))
   return report('progress',[issue,lastFix],new Map([[issue,'当时说的现象'],[lastFix,'本人之后正在尝试']]),
    '短句可能接的是这位发言人自己刚处理的问题。区分现象、尝试和本轮反馈，不把自己的猜测当作结果，不要串到别人的进度。')
 }
 const tasks=[]
 for(let n=source.length-1;n>=0;n--){
  const r=source[n],s=plainWords(r.text),domain=activityRule(s)
  if(!domain||r.replyTo||s.length<5||s.length>90||!eventRule.test(s.replace(/优化器|测试[版本服]|安装包|更新日志|调试器|下载器|启动器|修复版|测试工具|测试用例/gu,''))||hearsayRule.test(s)||askingRule.test(r.text)||cutRule.test(r.text)||correctedRule.test(r.text))continue
  if(domain==='game'||(!keys(r).length&&!/(?:音轨|混音|剪辑|面团|字幕|配音|画稿|快递|工具栏|麦克风|录音|输入框|剪片|稿子|上色|校准|歌[曲词])/u.test(s))||/^(?:别人|他|她|你|[小老].{1,3}[说在])|已经[做弄修]完|搞定了|已经好了|解决了|试过了|不用了|没事了|都做好了|完成了|[他她你]的|别人的|想知道|不是我/u.test(s))continue
  if(cue.share&&domain!=='software')continue
  if(cue.domain&&cue.domain!==domain&&!(cue.domain==='software'&&domain==='gear'&&/修|卡|坏|崩|装/u.test(t)))continue
  if(/出炉|烤/u.test(t)&&domain!=='meal'||/收到|到货/u.test(t)&&domain!=='delivery'||/进不去|复现|跑起来|装好|跑通|崩|连了|能进/u.test(t)&&!['software','gear'].includes(domain))continue
  if(cue.share&&!/(?:功能|扩展|程序|开发|软件|插件|界面|优化|特性|版本|适配|状态栏|工具栏|浏览器|按钮|在写|在做)/u.test(s))continue
  if(!enquiry&&!cue.share&&!/(?:我|在|正在|刚|准备|开始|试|去|没|还|打算|崩|打不开|不行|坏|需要|出错|报错|安装|修|等|卡)/u.test(s))continue
  if(minute(r)>15&&!/我|正在|准备|打算|还没/.test(s))continue
  if(!same(current,r)&&nowKeys.length&&t.length>9&&!cue.share&&!cue.planning)continue
  if(source.slice(n+1).some(p=>cutRule.test(p.text)||shiftRule.test(p.text)||correctedRule.test(p.text)||
   (activityRule(p.text)&&activityRule(p.text)!==domain&&eventRule.test(p.text))||
   /已经.{0,6}(?:完成|成功|做好|解决|搞定)|搞定了|修好了|解决了|做完了|放弃了|完事了/u.test(p.text)))break
  tasks.push(r)
 }
 if(!tasks.length)return
 const main=tasks[0]
 if(smallStatusRule.test(t)){
  if(/^(?:我(?:的|这边)?|这|它|这个|那个|现在|刚刚|目前|用的|用){0,5}是.{0,20}(?:版本|软件|模型|工具|程序|优化器|插件|工具包|测试版|正式版|安装包)$/u.test(plainWords(main.text)))return
  const tail=source.filter(r=>r.at>main.at)
  if(tail.length>3||tail.some(r=>askingRule.test(r.text)&&!same(main,r)))return
  if(!/我.{0,8}(?:正|在|准备|打算|刚|想|试|等|修|改|用|装|调试|排查|做)|(?:正|还|正在|还在)(?:修|做|排查|调|改|试)|(?:坏了|打不开|出错|崩了|卡住|卡死|报错)/u.test(main.text)&&minute(main)>4)return
  if(!same(main,current)&&tail.length>=2&&!tail.some(r=>same(main,r)||fixingRule.test(plainWords(r.text))))return
 }
 if(tasks.slice(1).some(r=>!same(r,main)&&!same(current,main)&&main.at-r.at<20*minuteMs))return
 if(enquiry&&fresh.some(r=>!me(r)&&activityRule(r.text)&&activityRule(r.text)!==activityRule(main.text)&&r.at>main.at))return
 const support=source.findLast(r=>r!==main&&r.at>main.at&&same(r,main)&&!r.replyTo&&!cutRule.test(r.text)&&!askingRule.test(r.text)&&!hearsayRule.test(r.text))
 return report('progress',[main,support],new Map([[main,'本轮发言者当时在谈的事']]),
  '这句话可能接着同一个人的进展。只在当前话题一致时顺着接。把计划、尝试、已完成分开，不脑补结果，不催对方交代。')
}
