# 记忆核心 3.8.3 社区版

[下载发布附件](https://github.com/skysun233/memory-core/releases/tag/v3.8.3-community.1) · [更新说明](memory-core/CHANGELOG.md) · [安装与宿主接口](memory-core/README.md) · [附件校验值](SHA256SUMS.txt)

本版沿用 3.7 社区版的插件标识、记忆库格式和插件 API v1。改进了多人对话接续、引用归属、草稿复查、图片比较和群内作品回看。需要宿主提供消息记录和投递回执，具体接口见安装说明。

- 安装请选择 `memory-core-3.8.3-community.1-full.zip`，其中包含离线运行库。需要自备宿主与聊天模型。
- 升级前退出宿主，备份旧插件、设置和记忆库。完整包解压到空目录后，按说明恢复同一实例的数据。避免混装。
- 开发者请选择 `memory-core-3.8.3-community.1-source.zip`。可用 Node.js 24 在本目录执行 `node --test tests/community.test.mjs`。样例均为合成数据，无需聊天账号。
- 请保留 [LICENSE](memory-core/LICENSE) 和 [第三方许可](memory-core/THIRD_PARTY.md)。
