# 记忆核心 3.6 社区版

这是基于 3.0 测试版单独演进的社区版本，版本号为 `3.6.0-community.1`。仓库根目录保留 3.0Elite。两套入口请分别使用，避免直接覆盖混装。

[下载社区版](https://github.com/skysun233/memory-core/releases/tag/v3.6.0-community.1) · [安装与接口](memory-core/README.md) · [更新说明](memory-core/CHANGELOG.md) · [校验值](SHA256SUMS.txt)

## 使用

1. 普通安装选 `memory-core-3.6.0-community.1-full.zip`，里面带本地模型和运行库。GitHub 自动生成的仓库快照不含运行库。
2. 升级前退出宿主，将旧插件和设置备份到扫描目录外，单独核实记忆库可读。完整包解压到空目录，按安装说明迁移同一实例的旧库。
3. 群聊问答按成员和送达回执核对。原图读取、实际看图记录和草稿检查需要宿主配合。附件过期时无法从索引重建原图。

## 开发

在本目录使用 Node.js 24 运行 `node --test tests/community.test.mjs`。测试使用虚构消息和临时目录，无需聊天账号或下载模型。插件目录为 `memory-core/`。

许可与依赖说明见仓库的 [LICENSE](../../LICENSE) 和 [THIRD_PARTY.md](../../THIRD_PARTY.md)。发布包附带相同的许可文件。
