# 记忆核心 3.1.5

适用于 QQ Agent 插件 API v1，插件标识为 `memory-core`。群里几个人同时发言时，插件结合点名、引用和近期对话，帮助助手判断该接哪一句。成员可以追问同群已送达的作品，也可以按指定顺序比较多张图片。

安装请下载 [3.1.5 完整包](https://github.com/skysun233/memory-core/releases/download/v3.1.5/memory-core-3.1.5-full.zip)。默认不开启网关。见[本版变更](CHANGELOG.md)和[许可](LICENSE)。

## 3.1.5 升级要点

从 3.1.2、3.1.3 或 3.1.4 均可升级。保留插件标识、v2 存档、原有三个标准钩子和本地语义模型。先单独备份原目录和设置，再按下方说明接入。升级不会自动替换宿主的历史拼装流程。

**请先确认保密范围。** 插件可以限制自己本轮提供的历史。宿主预先拼好的聊天记录、其他插件的摘要、已经发给模型的内容和旧会话缓存，须由宿主另行管理。公开场合请勿用真实秘密测试。临时的关联索引随当前实例和提醒生效，重启后不能依赖它还原全部关联。需要长期保密时，宿主应持久维护访问限制，重新建立可见范围并处理缓存。

- 明确追问本人说过的话或收到的回答时，会按原始消息、发言人、受众、时间与可核实的问答关系取证。追问次数、倒序、近义改写、补充线索和重复话题分别处理。疑似同名、多个来源冲突或当日没有可核实的回执时，可能需要再给一个线索。
- 普通近况有时能接上之前的困难、打算、数量或偏好。弱关联只提供理解线索，不能证明对方采纳过建议、实现了愿望或应由助手邀功。当前表态优先。近况开关、启用的检索能力、宿主可见范围和本地模型是否准备好，都会影响结果。
- 日程依据原话所属日期换算。明确取消、重新决定和转交建议分开处理。有人提出转交时，原安排仍可作为历史证据，接手要看本人表态。多人表态冲突时不强行选择。
- 生成前与发送前会核对部分已变化的日期、计划、分工和原消息。宿主应同步新增消息、送达结果和撤回标记，保存本轮对象，再以实际待发正文调用复核。只传上下文不能检查措辞。未通过时应重新准备上下文或放弃旧稿。
- 规则仍会漏掉省略、隐喻、隔很久才接上的话、复杂否定和一条消息中的多个对象。旧话可能只在语气上有帮助。提示里的证据和发出去的回答须分别检查。需要承诺、付款或外发时，另行取得当前授权。

### 接入前先确认宿主形态

| 宿主提供的上下文 | 接入方法 | 当前能力 |
|---|---|---|
| 普通平面会话 | 原有 `hooks` 加 `checkMemoryDraft(ctx, draft)` | 群聊、私聊、线索追问、日程和有条件的近况联想 |
| 嵌套的 QQA 会话 | 宿主完成 `setup` 后创建 `createQQAAdapter(readScope)`，把下述四个事件绑定到同一个适配器实例 | 确切线索的本人原话及已核实的直接回复，按已有可见范围只读查找 |
| 私聊分窗 | 见下文 `windowMemory38` 和 `readSubjectScope` | 单独的分窗查询，覆盖范围与普通会话不同 |

嵌套会话含有 `orchestrator`、嵌套会话身份或消息归属标识时，普通钩子不会自行把它当作平面会话。单独复制插件或补几个同名字段无法接通此路径。

1. 实现同步的 `readScope(ctx)`。由宿主查询当轮授权，返回 `key`、`account`、`persona`、`epoch`、`enabled`、`authorized`、`paused` 和同步函数 `visible(row)`。只有实际授权、已启用、未暂停且消息确实可见时才允许读取。范围、账号或角色改变后更新标识或使旧范围失效。不能以固定许可替代宿主核查。
2. 依次转发 `before-context`、`before-llm-messages`、`before-tool`、`after-tool`。保留同一 `session`、消息数组、发言人、当前会话、回复目标、消息 ID 和宿主存储。发送工具调用前尊重 `block`，实际送达后再传回平台结果。复核使用适配器返回的 `checkMemoryDraft`。异常和范围不完整时不得手工补一段旧话。
3. 对接示例见源码包中的 `tests` 与 `memory-core/src/bridge/qqa-host.mjs`。先使用临时测试房间验证收件人、撤回和换号。此包不修改宿主程序，不包含实际账号配置。未接入适配器的嵌套宿主无法获得对应能力。

### 可选的历史筛选接口

在生成输入之前，宿主可以从 `index.js` 导入 `createHistoryFilter(readSnapshot)`。先核实本轮的身份、受众与新提出的限制，再由同步函数 `readSnapshot()` 提供下列元数据。不要传真实姓名、账号或正文。宿主须保证同一标记及版本始终指向同一份内容和归属。

| 字段 | 宿主须提供的值 |
|---|---|
| `version`、`turnToken`、`scope`、`policyStamp` | 数字 1、本轮标记、当前可见范围标记、限制版本。更新时换标记，非空字符串最长 128 个字符 |
| `authorized`、`complete` | 本轮授权确实有效且所有候选均已登记时，两项才可同时为 true |
| `sources` | 最多 4096 个来源。每项含 `ref`、`revision`、`kind`、`parents`、`eligible`、`complete`、`restricted`。通过需后三项分别为 true、true、false |
| `items` | 待使用历史的有序数组，最多 2048 项，每项含 `ref` 与 `revision`。同一标记最多选一个版本 |
| `cache` | 确认无缓存时传 null。申请复用时给出 `complete`、`scope`、`policyStamp`、`revision` 和有序的 `items`。只允许可证明的合法前缀 |

原话的 `kind` 为 `original`，`parents` 为空数组。回复、引用、摘要、卡片和片段依次为 `reply`、`quotation`、`summary`、`card`、`fragment`。这些材料的 `parents` 要列出所有直接来源的 `ref` 与 `revision`，最多 128 项。缺少依据、环路和超过 128 层的依赖链不予使用。

1. 在**装入缓存之前**调用 `filter.prepare()`，只在 `plan.status === 'filtered'` 时采用 `plan.allow` 返回的从 0 开始的原下标。严格按顺序装配。`plan.cache` 为 `none` 表示没有旧缓存，`fresh` 要求新建空会话，只有 `reuse` 才能复用核实过的前缀。
2. 组装后、实际生成之前以及发送前，用同一个返回对象执行 `filter.verify(plan, {complete:true, positions, cache})`。由宿主记录实际装入的全部下标（含缓存）和实际采用的缓存方式。计划最长有效 120 秒。还要正常复核待发正文和本轮权限。
3. 若状态为 `isolated`、`unavailable`，核验失败，或组装时出现变更，舍弃旧计划、旧缓存及其生成的草稿。只在能重新核准当前输入并建立空历史会话时重试，否则停止本轮。不要回退到未筛选历史。测试里的 `tests/history-host.test.mjs` 演示了这一处理方式。
4. 本接口无法自行判明不透明字符串的来源，或核实宿主实际提交的字节。已使用普通钩子或 QQA 适配器的宿主也需要单独接入这一步。

## 从 3.1.2 升级

保留 v2 数据格式和三个插件钩子。请先备份旧目录，按下文手动安装。历史里缺少可核实的作者、来源或送达回执时，不会自动补造一轮已确认问答。升级后可用虚构发言与新回执检验。

- 群聊与私聊的本人原话、助手回复、双轮回答和修改前后分别检索。引用选段重复或记录不唯一时需要补充线索。短时“刚才”限半小时，明确的较早回顾最多查 180 天，受容量、权限和原文保留情况约束。
- 对普通聊天，宿主应给每轮分配稳定、独立的 sessionId，传入单条可核验的触发消息。保留原始的 messages 数组并在提交前调用 checkMemoryDraft。检索到证据以后，如果原消息被修改、撤回或来源变得不明确，应放弃旧稿。宿主需在投递前同步记录。插件无法感知未报告的事件。
- 文本回复推荐同时提供 to、recipientId、replyMessageId 和 messageId，以及同号的 delivered 回执。省略 to 时，仅对同一会话中明确给出 recipientId 且匹配原发言人、时间有效、回执一致的文本回复建立对应关系。图像仍要求完整目标字段。仅给出 atQqs 也会识别对群友的明确提及。收到真实的 atMe 时按直接寻址处理。
- 日常接话优先使用同一成员确有互动的主题，最远到上一条送达回复后 7 天。含糊的紧张情绪只参考 24 小时内相邻的本人经历，不替本人下结论。插件本身不主动发送。
- 多窗口宿主可在私聊显式打开 windowMemory38 并实现下方的 readSubjectScope。分窗消息不会写入普通私聊库，分窗的持久性与删除操作归宿主管理。缺少窗口核验时不退回扁平的会话记录。无窗口标识的原宿主仍走原有存储。

### 可选的私聊窗口适配

此适配仅提供本人原话和饮品回顾，不能替代完整的多窗口记忆管理。ctx 应提供 threadId、companionId、selfId、chatKey、windowMemory38 为 true，及同步函数 readSubjectScope()。其返回对象中的 threadId、persona、account、key、user 和 trigger 要分别对应当前窗口、角色、账号、会话、成员和触发消息 mid。另需 now（毫秒）、windows、enabled、authorized、paused、rows、sources 及同步函数 visible(row, source)。宿主应先完成授权、遗忘和禁记过滤。未通过可见性校验的内容不提供给插件。

跨窗须有明确授权。每个来源需含 threadId、key、account、persona、user、rows、approved 为 true 和 visibility 为 private_threads。每条消息带原 threadId、chatKey、memoryOwner、senderId、mid、ts 及 text。仅返回同一主体明确可见的原文。visible 必须同步返回 true。投递前会重新读取范围。带窗口的搜索、记住、统计和停止引用操作请由宿主窗口管理界面执行。

## 从 3.1.1 升级

见 [从 3.1.1 到 3.1.2 的完整更新清单](CHANGELOG.md)。本次优化叫昵称、跨成员问答、日常短追问、关卡与图片分流、减少反问及本地向量准备。沿用原插件标识、三个标准钩子和 v2 存储。安装前请备份原目录与设置。

### 接入叫名判断

将实例的正式名称与昵称一起配置到 `ctx.assistantNames`，例如 `['纸鸢', '鸢鸢']`。需要接管普通闲聊判定的宿主，可在确认群权限、真人来源、防互聊、禁言、静默、消息有效性等条件均通过后，读取下列建议。

```js
import { groupReplyPlan } from './index.js'

const { audience, protectName, levelQuestion } = groupReplyPlan(ctx)
```

- `audience` 与 `groupAudience(ctx)` 含义相同。真实的 @ 和回复关系仍走宿主原有流程。
- `protectName` 仅供自然叫名使用。为真时可以跳过“普通闲聊要不要插话”的概率判断。为假时仍按原流程判断。它不表示通过权限检查。单独安装插件无法改变在插件调用前就被宿主丢弃的消息。
- `levelQuestion` 为真时，当前文字有明确的游戏关卡含义，不要只因为有“图”字就索要图片。
- 宿主若已通过 `groupAudience` 接入，保持原接入也可以运行。要让昵称享受上述接话机会，请使用新接口，并确保没有在此之前过滤未 @ 的消息。

### 同群日常接续

保持 `dailyLinks` 和 `groupReplyReview` 开启。让 `ctx.store.recent` 同步返回该群近期记录，含发言人、稳定标识、时间、引用关系和撤回状态。插件最多取 512 条，按实际证据选择简短片段。较长间隔的省略对象需要同一人的原话和近期佐证。当前轮核对不要求把每位成员的每句话永久入库。投递前同步最新状态，调用 `checkMemoryDraft(ctx, draft)`，草稿失效后不要照发。

本地语义服务可用时，额外从最近 42 条已存事件里按需预备最多 10 条向量，优先让当前对话完成。请求繁忙或权限失效时会跳过。命中记忆和模型最终是否采用是两个独立环节。

群聊可选传入 `ctx.assistantNames` 和 `ctx.assistantOwnerId`。前者是本实例的称呼数组，后者由宿主从已核实的协议身份提供，使用非空字符串。没有可靠归属标识时请省略。两者都不作为权限依据。保留 `groupReplyReview` 并传入实际草稿文本，才能在投递前拦截明显的冒认和复读。

## 从 3.0Elite 升级

3.1.2 采用社区版的群聊、偏好和作品回看实现，继续读取 v2 格式的本地记忆库。请先备份，使用空目录安装。已有定制接入的使用者请对照下文重新核对钩子、图片权限和投递回执。

3.1.2 保留了主分支的八层星图和记忆健康检查。打开 `viz.html` 导入数据副本，即可在本机筛选各层记录。旧版独立的对话、关心提示和分层召回接口已由新版群聊流程替换。直接引用旧内部模块的宿主请先保留 [3.0Elite 发行包](https://github.com/skysun233/memory-core/releases/tag/v3.0Elite)。此前的[实现、文档与配套测试](https://github.com/skysun233/memory-core/tree/v3.0Elite)可通过旧标签查阅。

**安装用完整安装包。** 它包含本地语义模型、运行库、插件代码和词典。源码包便于审阅和做离线测试，省去了运行库，两个包无须叠加安装。需要自备宿主和聊天模型。

## 手动安装

1. 退出宿主。升级前把原来的整个 `memory-core` 目录和宿主内的插件设置另存到插件扫描目录之外，确认备份可读。单独核对 `data/memory-core.json` 的备份，这是旧记忆库。
2. 将完整安装包解压到空目录。插件目录应直接包含 `skill.json`、`index.js`、`src/`、`engine/`、`data/dict.txt` 和 `vendor.zip`。请保留内层 ZIP，启动时由插件校验和解包。建议为下载、安装和解包预留 2 GiB，旧数据及备份另计。
3. 全新安装可直接使用。升级同一实例时，将备份中的 **本实例** `data/memory-core.json` 复制到新目录的 `data/`。带有自定义词典时手动合并自定义条目。其他存档保留在备份中。向量索引可重建，避免沿用旧的 `vendor/` 或混装两版脚本。
4. 将整理好的 `memory-core` 整个文件夹放入 `QQ Agent/resources/app/plugins/`。核对最终位置为 `QQ Agent/resources/app/plugins/memory-core/skill.json`，只保留一份启用的同名插件。大包采用手动安装。
5. 启动宿主并启用插件。第一次启动需对离线包做完整性检查并展开 3,105 个文件。等到日志提示语义检索就绪，再查看 `memory_status`。旧实例可在原会话核对一条已知、可公开的记忆。新实例可用一条虚构偏好测试记录，再在同一会话询问并重启复查。
6. 若升级后看不到原记录，请先停用并检查目录层级、实例和文件权限，保留两份数据。回退时先另存升级后的整个目录，再还原原版目录和设置，避免新版写入被覆盖。不要把两份 JSON 直接拼接。

## 群聊与作品接入

保留原有三个钩子。普通平面会话的判断函数由宿主在合适的阶段调用。插件只给出上下文或参考图计划，不接管收发、权限、扣费或图像生成。新安装不需要填写任何人的真实昵称。

### 收件人与草稿

1. 触发条目应包含 `mid`、`senderId`、`ts`（毫秒）及 `text`。由宿主传入真实 `atMe`、`hasExplicitMentions`、`addressedElsewhere`、`atNames`、`replyMessageId` 和可选的原作者编号 `quoteBy`。引用的正文与当前发言分开。`ctx.assistantNames` 可提供本实例称呼数组，显示名不用于身份校验。
2. `ctx.store.recent(chatKey,{limit,includeSelf:true})` 同步提供同一会话的近期消息，含撤回、编辑、回复关系和助手的 `self:true`。宿主应在准备回复前调用 `groupAudience(ctx)`。`direct` 表示明确点名，`name` 表示自然称呼，`reply` 表示引用了助手，`quote` 表示其他或待核实的引用，`peer` 表示对其他成员说话，`mention` 表示仅提及助手，`open` 表示没有定向证据，`unknown` 表示来源不足。仅有称呼或引用不能用来授予执行权限。`peer` 时不应接话，`unknown` 时不要猜收件人。
3. 必须同步新消息，再调用 `checkMemoryDraft(ctx,draft)`。它会核对原消息、会话、收件人、期间的改口和撤回。返回假时请取消这次投递或重新准备上下文。缺少实时历史的宿主无法识别准备期间发生的换人。
4. 插件只在当前轮提示中区分原作者、引用者和被谈论的人。对玩笑、转述及推测降低采信，仍保留可核对的原话。规则可能误判，请以原话、平台投递状态和用户纠正为准。

### 看图、比较和改图

- 普通图片沿用下文的读取接口。可说“比较第三张和第一张”，按提问顺序返回。近十分钟有两到三条可核实的单图消息时才按序号取图。数量或顺序不清、混入另一种来源、附件不全时应重新引用。
- 作品回看需要宿主明确启用单条回执。`after-tool` 的 `session.sent[]` 中必须提供 `type: 'image'`、`imageCount: 1`、`memoryArt: true`、`to`、`messageId`、`replyMessageId`、`recipientId`、毫秒时间 `at` 和 `receipt`。回执须为 `status: 'delivered'` 且 `messageId` 一致。仅对真实送达、明确属于本人请求的作品传此标记。改图可用 `baseMessageId` 指向同群同一发起人的旧版。保留同一会话编号和发送项下标来更新撤回或失败状态。
- 群内可用“本群作品相册”“我的作品相册”“看看作品#编号”。按送达时间列出至多六条，编号仅在本群有效。可见作品允许其他成员追问。记录仅保存关联编号、时间和版本关系，不写入原图、链接和创作提示词。新作品写入时保留最近七日、至多 128 条，不能据此推断底层历史已经删除。
- 作品计划含 `art: true` 及 `senderId: 'self'`。宿主须核对平台原消息确实由当前助手发送，确认本轮有权访问后才能返回 `self: true` 和统一标识 `senderId: 'self'`。严禁直接照抄请求参数构造回执。自动衔接通常有效两分钟，已验证的同一提问人看图回执可支持十分钟内继续追问。
- `drawingIntent(text)` 返回 `request`、`discussion`、`statement`、`status` 或 `none`，分别表示绘图候选、讨论或停止、自述、查进度和未识别。只检查当前用户自己的原文。应在创作意图和费用登记两个阶段分别核对。取消候选不会撤销已提交的任务。真正的撤单要由宿主处理。
- 引用旧作品改图时调用 `getMemoryRevisionPlan(ctx)`。仅在收到真实点名、有当前成员的有效同群作品、问题指向明确且草稿仍有效时才返回参考图。按版本回选限最近 45 分钟的版本链。版本链断开时不猜测。两图混合只选明确指定的本人作品。按以下方式在宿主读取原图后复查。执行前还需核对权限、实际意图、额度、任务撤销状态与去重。

```js
import { getMemoryRevisionPlan, readMemoryImages, drawingIntent } from './index.js'

async function revisionInputs(ctx, readOriginal) {
  const message = ctx.triggerEntries?.[0]
  if (!message?.atMe || drawingIntent(message.text) !== 'request') return []
  const expected = getMemoryRevisionPlan(ctx)
  if (!expected.length) return []
  const images = await readMemoryImages(ctx, readOriginal)
  const current = getMemoryRevisionPlan(ctx)
  if (images.length !== expected.length || JSON.stringify(expected) !== JSON.stringify(current)) return []
  return images
}
```

## 经历、短句与诊断

- `episodeRecall` 默认开启，在原会话按发言人整理过去 180 天内有来源的记录。群聊结合原话、确认送达的回复和明确更正。私聊只看同一人的可靠自述。时间线提示使用 UTC。没有足够证据时请对方补充。不会为历史记录推测作者。
- 既有长期话题关联使用的 `dailyLinks` 默认开启，只给群聊提供与当下短句相关的线索。需开启 `groupReplyReview`。近况至少间隔 20 分钟，按场景检索 4 小时到 7 天。相同来源一周内避免重复提醒。宿主仍掌握是否发言的决定权。
- 接入时按下文传入原始触发消息，保留同一轮的会话标识及消息数组。收到回执前保留本轮上下文，实际投递后通过 `after-tool` 提交结果。没有成功回执不会触发日常冷却。发送前重新调用 `checkMemoryDraft(ctx, draft)`。返回 false 时丢弃该草稿，重读上下文。旧记录缺少来源时，部分新能力仅对升级后的消息有效。
- `memory_status` 显示实际容量、每日写入上限和半衰期。开发者可在初始化后调用 `memorySettings()` 查看数值和缺省项。只传部分配置时，活跃 10,000、归档 40,000、每日普通写入 5,000、半衰期 30 天。已有明确数值仍按有效范围应用。
- 可选诊断 `memoryDiagnostics` 写入 `data/memory-trial.json`，保留最近 80 条阶段记录。使用随机轮次号和加盐来源短标记，不记录正文、账号、群名和图片。只有在宿主实际调用对应接口时才有相关阶段，不能据此判定模型理解了提示。

## 群聊接续和图片

在同一群里追问“你刚才怎么回我的”，插件会核对提问人、原文、回复和送达记录。多人插话时分别查找。引用原消息可以缩小范围。普通招呼、换话题和纠正有单独的处理。没有可靠记录时，请补充关键词或重新引用。

图片功能需要宿主提供来源。输入消息可使用 `images` 数组或 `imageCount`。在 `before-llm-messages` 完成后，宿主可按以下方式把图片加入这次模型请求。示例中的两个回调由宿主实现。

```js
import { getMemoryImagePlan, readMemoryImages } from './index.js'
async function prepareImages(ctx, readOriginal, attachOnce) {
  const refs = getMemoryImagePlan(ctx)
  if (!refs.length) return []
  const images = await readMemoryImages(ctx, readOriginal)
  if (!images.length || !await attachOnce(images)) return []
  return refs.map(r => r.mid)
}
```

- `readOriginal({chatKey, mid, senderId, ts, count})` 必须在当前群权限范围内按原消息读取，返回带有真实 `chatKey, mid, senderId, ts, images` 及最新撤回等状态的原始消息。不可用请求参数伪造返回字段。无权、来源不符、文件失效或撤回时返回空值。
- `attachOnce` 按顺序把图片加入本轮模型输入，去除与当前附件的重复项。当前附件与旧图比较时当前图在前，明确指定多张旧图时按序号顺序。全部加入成功才返回真。读取失败时请移除本次比较所依赖的附件，必要时请用户重新引用。
- 只有模型实际收到这些图片后，才能将返回的消息编号数组写入对应 `session.sent[]` 条目的 `viewedImageIds`。单一图片来源的文字回答还需 `type` 为 `text`，`to` 为当前群键，`replyMessageId` 为本轮提问编号，`messageId` 与 `receipt.messageId` 一致，`receipt.status` 为 `delivered`，并提供正文 `text` 和毫秒发送时间 `at`。由 `after-tool` 校验后建立关联。比较多条来源时不把回答归到任一张图上。
- 新索引按群保存在现有库，记录消息编号、发言人、时间、数量或失效标记。查找范围七天，每群最多 1,024 条，随观察更新。索引不保存图片文件和下载地址。原有聊天事件、宿主缓存与备份各按原来的规则管理。缺少原图时，已有的可核对文字回答只能作为历史回答。

## 群内偏好

单条发送“查看我的记忆偏好”或“查看我的偏好依据”，可按本人原话核对。原群中的回复对群成员可见。附带的 `profile.html` 在本地解析自己的偏好回执，只展示粘贴的文字。支持“撤销上次偏好修改”“暂停我的群印象”“忘记我的群印象”“恢复我的群印象”。忘记后，恢复仅从新的本人消息重新学习。原始消息仍然保留。

偏好提示与临时场景通过标准钩子生效。每次群触发要有单一成员和稳定的消息标识。完整的指令表、学习条件、时限和宿主接口见 [更新说明](CHANGELOG.md)。回退到旧版时，应先保存新库，旧版未实现这些新增限制。

### 接入发送前检查

如果宿主有自己的投递流程，可从入口导入 `checkMemoryDraft`。仅在单一来源的群聊、上下文钩子完成后使用。调用前先同步新到的控制消息和撤回。传递同一个 `messages` 数组、会话标识和可重新核验的原始触发消息。复查时限两分钟，过期、无依据或状态变化时返回假。宿主自行决定重新生成或取消投递。不要把同一个检查用于不相关的私聊或其他发送流程。

```js
import { checkMemoryDraft } from './index.js'
function sendReviewed(ctx, draft, deliver) {
  if (!checkMemoryDraft(ctx, draft)) return false
  return deliver(draft)
}
```

传入纯文字草稿后还会检查常见服务故障提示和问候时误带的任务播报。仅传 `ctx` 可用于复查来源。若宿主自行将连接故障直接发到聊天里，还须在宿主关闭该路径。

## 设置与数据

| 选项 | 出厂值 | 作用 |
| --- | --- | --- |
| `semanticMode` | `local` | 本地语义检索。设为 `off` 可跳过解包及向量初始化，保留文字检索。 |
| `memberPreferences` | 开 | 按本人可靠原话计算群内偏好与临时场景。关闭后不学习和注入新增提示，已有停用规则继续生效。 |
| `groupImageContext` | 开 | 在群内记录图片来源并提供取图计划。关闭后停用新增索引和图片接续。 |
| `groupReplyReview` | 开 | 遇到对上句的追问时，在核对原消息和回执后提供少量上下文。 |
| `importLegacyMemory` | 关 | 仅在无当前库且明确打开时尝试读取宿主旧情感记忆。与同一实例迁移当前库分开。 |
| `memoryDiagnostics` | 关 | 开启后可写出本地诊断快照。关闭开关后已有文件仍保留。 |
| `llmRerankEnabled` | 关 | 开启后可能把问题和最多十条私聊候选摘要发送给配置的模型服务。 |

升级时请核对宿主留存的设置。默认本地的是语义检索，宿主生成回复时仍可能把召回片段作为上下文发往其配置的聊天模型。安装后生成的记忆、索引、备份、诊断文件和自定义词表都应保存在可信的本地环境。展示页可用浏览器直接打开 `viz.html`，默认示例为演示数据。不要将自己的插件目录、可视化页面或数据目录公开到网络上。

## 常见情况

- **不能启动本地语义检索**。检查解包空间和写入权限。运行库来自原测试版，硬件和宿主运行环境会影响后端选择。日志提示校验失败时，从完整包重新取出原始 `vendor.zip`，不要禁用校验。也可先设置 `semanticMode` 为 `off` 并重载。
- **看不到刚才那一轮问答**。宿主需要提供稳定的消息、会话和发言人标识，发送后还要回传同一条消息的送达状态。遇到歧义、缺少回执或已撤回时，插件宁可少引用。具体字段见改动说明。
- **希望停止引用一段记忆**。可先说“先别再提纸雕了”，希望继续时说“可以再提纸雕了”。需要按关键词处理本人记录时，让宿主调用 `memory_forget` 预览，核对范围后在原会话中确认。停止引用会保留原始记录。彻底清除数据还需分别处理本机存储、备份和宿主历史。

## 源码与复现

从仓库检出时在仓库根目录运行测试。使用发布附件中的源码包时，解压后在包含 `memory-core/` 和 `tests/` 的上一级目录，使用 Node.js 24 运行 `node --test "tests/*.test.mjs"`，或先用 `node --test tests/community.test.mjs` 快速检查接入。这些测试使用合成消息和独立临时目录，无须聊天账号或下载模型。插件源码采用 ES 模块，无需编译。若要从源码组成完整目录，请将同版完整安装包中的 `vendor.zip` 原样放到 `memory-core/` 内。只打包该插件目录，勿混入使用过的实例数据。

内层 `vendor.zip` 的 SHA-256 为 `3648c5492cd895d1331a5264759d8fb49a74da7fc727de67a351d9b176ea9406`。原插件、模型与第三方依赖归各自权利人所有，依赖所附许可随运行库保留。
