# 记忆核心 3.7 社区版

[下载 3.7 社区版](https://github.com/skysun233/memory-core/releases/tag/v3.7.0-community.1) · [更新说明](memory-core/CHANGELOG.md) · [安装与宿主接口](memory-core/README.md) · [附件校验值](SHA256SUMS.txt)

本版沿用 3.6 社区版的本地记忆库和插件 API v1，结合 3.0Elite 的经历回顾与开发分支的日常联想。仓库根目录的插件与社区版独立维护。

- 安装请选择发布附件中的 `memory-core-3.7.0-community.1-full.zip`。需要自备宿主与聊天模型。GitHub 自动生成的仓库归档不包含离线运行库。
- 升级前退出宿主，备份旧目录与设置，确认记忆库可读。将完整包解压到空目录，按安装说明恢复本实例的数据，避免混装。
- 开发者可下载 `memory-core-3.7.0-community.1-source.zip`。在本目录用 Node.js 24 运行 `node --test tests/community.test.mjs`。测试使用虚构消息和临时目录，无须聊天账号。
- 请保留 [LICENSE](memory-core/LICENSE) 和 [第三方许可](memory-core/THIRD_PARTY.md)。
