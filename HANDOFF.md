# 记忆核心开发交接

面向第一次接手 `dev` 的开发者。本文核对到 [edc257f](https://github.com/skysun233/memory-core/commit/edc257fe3cc2d95e189279fdb4070fe94b628f62)。稳定版为 [3.0Elite](https://github.com/skysun233/memory-core/releases/tag/v3.0Elite)。开发分支的 `skill.json` 仍沿用这个版本号，复现问题时请同时记录提交号。

**先跑通一条消息，再改检索。** 插件负责保存事件、找出证据、给模型提供上下文。宿主负责接收消息、判断是否接话、调用回复模型、发送和回传结果。仓库包含插件和通用接入接口，具体账号的 QQ 连接器、群策略和运行数据由部署方管理。

## 1. 第一小时怎么上手

1. 从 `dev` 切出自己的分支。提交 Pull Request 时把目标分支选为 `dev`，发布前再由维护者决定是否合并到 `main`。
2. 先读 [群聊接入说明](群聊接入说明.md)，再看 [分档接话测试](group-priority.test.mjs) 和 [日常联想测试](daily-links.test.mjs)。这两份测试用虚构成员和可控时间演示完整调用顺序。
3. 在独立源码目录运行下面的命令。可用 Node.js 22.18 或更新版本，本次在 Node.js 24.20.0 上验证。规则测试无需登录 QQ、配置模型密钥或导入真实记忆。

```powershell
git clone --branch dev https://github.com/skysun233/memory-core.git
Set-Location memory-core
git switch -c feature/recall-diagnostics

# 先验证两条新增路径
node --test daily-links.test.mjs group-priority.test.mjs

# 再跑完整回归和冒烟测试
$files = Get-ChildItem -Path .,engine -Filter *.test.mjs
node --test --test-concurrency=2 $files.FullName
node test.mjs
```

本次干净检出共 251 项，250 项通过、0 项失败、1 项跳过。冒烟测试 23/23。跳过的是 [旧库星图加载测试](viz.test.mjs)，它需要独立的 v2 样本，可用环境变量 `MEMORY_VIEWER_FIXTURE` 指向仓库外的文件。此前带样本回归为 251/251。不要为消除跳过而把线上库放进仓库。

## 2. 跟着一条群消息看架构

假设群里两人都叫小林。甲上午说“我在赶一份设计稿”，乙下午说“总算交了”。插件可以分别保存两句话，但没有理由把甲的进度改为已完成。即使 Bot 之前回复过甲，也不能把那次互动转给乙。

| 阶段 | 从哪里看 | 最重要的检查 |
| --- | --- | --- |
| 初始化 | [index.js](index.js) 的 `setup`、`dispose` 和 [skill.json](skill.json) | 宿主把配置交给插件。每个 Bot 隔离实例和数据目录，重新加载时释放旧服务。 |
| 接收入站 | `hooks['before-context']` → `collectGroupInbound` / `rememberInbound` → [store.js](src/store.js) | 先收录再决定是否回复。区分说话人、引用作者、原消息、撤回和不可信内容。旁听也可以积累记忆。 |
| 判断是否接话 | 宿主策略 → 可选的 `chooseGroupJoin` 和 `hasReliableGroupRecall` | 静音、限流、防复读、命令和路由由宿主先处理。预检只返回布尔值，不消耗本轮消息或冷却。 |
| 取证与注入 | `hooks['before-llm-messages']` → [retrieval.js](src/retrieval.js) 的 `retrieveMemory` → `asMemoryContext` | 按请求先检查媒体、分层查询、关系和时间线等专门路径，再按需要走群聊或私聊检索。排除本轮输入，控制长度，将合适的证据放进系统消息。 |
| 记录 Bot 的行为 | `hooks['after-tool']`、[continuity.js](src/continuity.js)、[reply-memory.js](src/reply-memory.js) | 宿主回传实际已发内容。核对对象、来源和回执，区分答应、发出、送达、任务完成。 |
| 排查与展示 | [八层记忆](八层记忆.md)、[viz.html](viz.html)、[health.js](src/health.js) | 用本地副本检查来源、版本和成员时间线。星图中同词连线不能证明发生过互动。 |

### 接口里最容易混淆的编号

- `chatKey` 决定会话范围，`senderId` 标识本轮发言人。群昵称会重名或变化，不能当主键。
- `mid` 是宿主消息编号，群内入站通常映射为 `sourceId = in:<senderId>:<mid>`。事件自身另有 `id`。入站 `replyMessageId` 指被引用的旧消息。
- `sessionId` 连接同一轮的三个钩子。多个人并发时各自保留会话编号，即使回复顺序倒过来，也能追到原触发者。
- Bot 事件的 `recipientId` 是回复对象，`replyTo` 指关联的内部事件，`triggerSourceId` 指触发消息来源，`deliveryId` 用于核对已发消息。缺关键字段时保留不确定性，不能用相邻消息猜人。兼容旧接口时，缺少 `status` 的已发列表项可能被视为发送成功，宿主不得把草稿放入 `session.sent`。

一个重要的返回值约定见 [thread-recall.js](src/thread-recall.js)。某些路径返回 `undefined` 表示可继续尝试其他检索，返回 `{prompt:null, used:[]}` 则允许主动保持沉默。修改调用方时要保留这个区别，避免在拒绝或归属冲突之后重新塞回旧事。

### 遇到“昨天还记得，今天就忘了”怎么查

在隔离副本里把 `memoryDiagnostics` 设为 `true`，让宿主重新加载配置，复现一轮虚构对话。打开 `viz.html`，点击“诊断”，导入 `data/memory-trial.json`。它只保留最近 80 条阶段记录，复现后及时查看。

1. **写入和落盘**。核对入站消息是否有对应事件，是否只保留了当轮、被合并为复读或超过普通配额。只看到一条原文时还要检查 `repeatSpeakers`，不要把复读者当作首位发言人。
2. **检索和注入**。没走到检索时先查宿主是否唤醒、身份检查是否通过。检索过但没有证据时再查时间、来源、改口和撤回。已有证据却没注入时检查冷却、字符预算和复核条件。
3. **生成和回传**。已经注入但回答错误，检查宿主组装的最终上下文。回复正确但下次找不到 Bot 原话，检查 `after-tool`、会话编号和已发回执。仅凭插件日志无法断定模型采用了哪条证据。

## 3. 功能地图

| 想改什么 | 主要入口 | 当前行为和边界 |
| --- | --- | --- |
| 群聊身份、当日任务、教学 | [group-memory.js](src/group-memory.js)、[group-day-plan.js](src/group-day-plan.js)、[group-lessons.test.mjs](group-lessons.test.mjs) | 结合发言人、日期和改口判断当前状态。教学步骤要能归到同一位成员。 |
| 私聊多轮、偏好、时间 | [private-evidence.js](src/private-evidence.js)、[facts.js](src/facts.js)、[civil-time.js](src/civil-time.js)、[episode-course.js](src/episode-course.js) | 区分历史版本、现在的说法、短期意愿与事情经过。问“以前”和“现在”应使用不同的时间范围。 |
| 无引用互动与跨话题联想 | [dialogue.js](src/dialogue.js)、[daily-links.js](src/daily-links.js)、[shared-moments.js](src/shared-moments.js)、[exchange.js](src/exchange.js) | 可以从本人早先的陈述和后续状态接话。共同对话还要有对应的 Bot 回复证据。仅聊过不代表一起完成过。 |
| 情绪与关系 | [care.js](src/care.js)、[relationship-bridge.js](src/relationship-bridge.js)、[relationship.mjs](src/relationship.mjs) | 拒绝、撤回、敏感处境和冷却会影响提示。好感度是互动熟悉度参考，Bot 心情参考近期已发自述，二者都不能替代事实证据。 |
| 自忆、承诺与媒体 | [continuity.js](src/continuity.js)、[linked-replies.test.mjs](linked-replies.test.mjs)、[continuity.test.mjs](continuity.test.mjs) | 核对发出原文和回复对象。媒体依赖宿主提供可用标识，不把图片占位符当作图片内容。 |
| 日程、借还与工具 | [schedule.js](src/schedule.js)、[ledger.js](src/ledger.js)、[index.js](index.js) | 宿主可注册 `memory_search`、`memory_note`、`memory_status`、`memory_forget`。记下计划与宿主实际执行任务分开验证。 |

工作、短期、情景、语义、情感、自我、关系、前瞻八层都由 [layers.js](src/layers.js) 在同一批事件上计算。一条事件可以落入多层，层数相加可能超过事件总数。新增视图时优先改投影和筛选条件，避免复制一套容易失去同步的历史库。

## 4. 配置、模型和持久化

**先检查宿主实际传入的设置。** 如果宿主只返回空对象，`setup` 会用代码中的回退值。排查“大群记不久”时，先比较这张表和运行时状态。

| 每会话设置 | `skill.json` 声明值 | 宿主漏传时的回退值 |
| --- | ---: | ---: |
| 活跃事件 `maxPerChat` | 10,000 | 500 |
| 归档事件 `maxArchivedPerChat` | 40,000 | 3,000 |
| 每日普通写入 `dailyQuota` | 5,000 | 50 |
| 每成员保留额度 `groupMemoriesPerMember` | 64 | 12 |
| 群长期保留上限 `groupDurableLimit` | 20,000 | 6,000 |

这些数值控制不同阶段，不能直接相加。超过容量可能归档或淘汰，某些主动联想路径会跳过归档记录。默认普通注入预算 600 字符，明确回忆 1,600 字符，实际还要留出包装文本空间。

- **本地规则**。先用 `semanticMode: 'off'` 验证基础路径。分词和排序可从 [tokenizer.js](src/tokenizer.js)、[search.js](src/search.js) 与 [retrieval.js](src/retrieval.js) 入手。
- **本地向量**。源码不含完整模型包。装好匹配的运行库后，检查 [semantic.js](engine/semantic.js)、[semantic-bridge.js](src/semantic-bridge.js) 和 [vector-store.js](engine/vector-store.js)。向量能补充相似候选，不能授权跨会话取证或证明是同一人。验收时同时跑关闭、就绪和加载失败三种情况。
- **可选私聊 LLM 重排**。`extreme.llm.enabled` 为真也不会单独开启重排。还要打开默认关闭的 `llmRerankEnabled`，并满足私聊候选条件。[private-rerank.js](src/private-rerank.js) 核对候选编号和连续原文，失败时保留本地结果。启用远端服务前先确认候选文本能否外发。普通群聊的分档接话不依赖它。
- **数据安全**。主库是 `data/memory-core.json`，格式为 v2。当前 `flush()` 把整库写到临时文件再改名。多个写入实例不能共享同一目录。升级前先让宿主停止写入，备份整个 `data/` 和配置，验证会话数、事件编号、原文、回执及撤回状态。回退代码时保留升级后产生的新消息。

## 5. 最近两轮改了什么，效果到哪里了

第一轮补上日常短句。比如同一人先说还在忙，稍后只说“收工啦”，也能给出简短关心建议。日常联想按成员检查 6 小时冷却，已经用过的同条证据 7 天内不再使用。新日志只记录提示类型，能区分“本人近况”和“共同对话”。

第二轮增加[可选分档接话](群聊接入说明.md#可选的分档接话)。普通群消息先过宿主限制，再抽一次。默认前 10% 走普通接话，接下来的 5% 才预检可靠记忆。因此有依据时总机会是 15%。生成前传入 `proactive: true` 和 `requireRecall: true` 复核额外机会，复核失败就旁听。旧宿主需要显式接入，别再叠加一轮随机判断。

### 怎样读现有结果

下表仅含本地历史回放汇总。回放对候选执行检索和注入，绕过宿主随机抽签。两批数据存在重叠，不可相加。公开仓库没有原始聊天数据，公开测试使用虚构样例。

| 历史材料 | 3.0Elite 原路径 | 日常联想改动后 |
| --- | ---: | ---: |
| 存储快照，20,094 条筛选后的群消息，42 条候选 | 0 次注入 | 3 次，其中 1 次有 Bot 旧回复佐证 |
| 6 个群的归档，34,725 条入站，67 条候选 | 0 次注入 | 4 次，均为本人近况 |

归档回放中有 53 条 Bot 消息能绑定，另有 4,404 条未通过绑定条件。两类材料保留的字段不同。这能说明部分入口已打通，但还不能估算真实群聊中的合适接话率。此前的私聊多轮抽测中，24 题有 23 题找到至少一条证据，只有 16 题找全。下一步应重点看漏了哪一轮。

## 6. 下一步建议，按优先级排序

| 优先级 | 当前不足 | 建议改动和验收方式 |
| --- | --- | --- |
| P0 | 旧回复缺接收人、触发来源或发送凭据，难以确认共同经历 | 在宿主适配层统计缺失原因，优先让新增回复带齐字段。用同名、并发倒序、多段发送、撤回、跨群和换人做回归。凭证不足时拒绝指认，不给旧库猜填归属。 |
| P0 | 目前很难区分没存、没找到、没注入、宿主没放行、模型没采用 | 增加可关闭的分阶段计数，区分用户拒绝、证据冲突、冷却、预算不足和抽签未中。预检不写库、不消耗冷却。用固定随机值验证 10% 和 15% 边界，不记录原文、昵称或账号。 |
| P1 | 自然联想仍偏保守，短句和换话题容易漏，增加触发也可能造成打扰 | 先人工标注“适合提旧事、只接当下、应沉默”三类留出样本，再比较规则和向量补召回。报告主动接话精确率、漏接数、错人及越界数，单列敏感场景。不要仅以触发次数验收。 |
| P1 | 私聊多轮常找到开头却漏掉更正或结局 | 在同一事件内分别保留起因、改口和最后一次有效反馈。用相同字符预算比较全部证据命中、旧说法误用、无关人物混入。加入跨天、换时区、插入无关话题及未兑现承诺。 |
| P2 | 大群长历史下整库落盘、按次投影及向量队列可能增加延迟 | 用合成的万级和五万级事件对照，记录写入、预检、检索各自的 P50/P95、内存和文件大小。先定位慢点，再决定是否改索引或持久化。改存储前必须覆盖崩溃恢复、旧库兼容、忘记与撤回。 |

**建议第一个 PR 先做接话诊断。** 可以从 [trial.js](trial.js)、[trial.test.mjs](trial.test.mjs) 和 `index.js` 的 `recordTrial` 开始。把“宿主未选中”和“插件没找到”分开，宿主侧的结果要由宿主提供。用虚构例子证明预检执行两次也不损耗冷却，并确认关闭诊断后不生成诊断文件。先有这组观测，再判断是否值得放宽联想规则。

## 7. 提交前检查

- 用一条可复现的虚构时间线写清预期，并给它配一个换成员或撤回的反例。群聊、私聊和 Bot 自忆要分别验证。
- 记录提交号、模型开关、字符预算和测试范围。将证据命中、最终回答质量、是否适合主动说话分开报告。
- 用 `git diff --cached --name-only` 和 `git diff --cached` 检查暂存区。只提交必要改动。不要上传真实记忆、聊天导出、向量缓存、诊断快照、账号配置、令牌、私有桥接或含群友信息的截图。模型与运行库的分发条件见 [第三方说明](THIRD_PARTY.md)。
