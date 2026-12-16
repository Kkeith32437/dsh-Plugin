# DSH Quality · 用《极光冰原》演示插件协作

[实践报告与截图](docs/README.md) · [修正记录](docs/fixnote.md) · [插件测试](docs/integration-tests.txt)

让 dsh 从空目录写一个冰面解谜游戏。玩家能自由选关，直接完成第 4 关却会收到「全部通关」的祝贺。我们用这次错误检验三个插件能否协同工作。

| 在 dsh 里打开 | 可以做什么 |
| --- | --- |
| [Radar](dsh-radar/) | 查看工具、耗时、Token 用量与复测次数 |
| [Fixnote](dsh-fixnote/) 的 `/fixnote` 或 Quality 侧栏 | 对照失败、改动和复测，填写修正依据并保存到会话 |
| [Retro](dsh-retro/) | 保存项目经验，匹配新草稿，按需插入 |

Quality 是 Fixnote 1.2.2 提供的联动侧栏。三个插件可分别安装。

## 安装

下载 [安装目录](install/integrated/) 中的三个 tgz 文件。在 dsh 的「插件 → 添加插件 → 安装第三方插件」中逐个导入，保留安装源并按提示重启。已安装 Fixnote 独立版时，请将其更新为 1.2.2。

## 从源码构建

在 DeepSeek Harness 0.2.2-rc.5 和 Node.js 24 上验证。仓库根目录依次执行以下命令。PowerShell 如有限制可将 npm 换成 npm.cmd。

```sh
cd dsh-fixnote
npm run setup
cd ..
node build.mjs
node test.mjs
node pack.mjs
```

从 dsh 的「插件 → 添加插件 → 安装第三方插件」导入 `packages/` 下的三个 tgz，保留安装源并按提示重启。修改共享解析代码后请从根目录重新构建。

## 在 dsh 复现

1. 在仓库根目录运行 `node docs/reproduce.cjs`。它会新建 `frost-route-demo`，只在副本里恢复旧的结算条件。若目录已存在，请指定另一个新目录。
2. 把副本作为 dsh 工作区。打开右栏的 Quality，让智能体前台执行 `npm.cmd test`，查看两项失败。
3. 要求智能体修复跳关结算并保留测试，再跑同一条全量命令。全量通过应为 27/27。
4. 在 Quality 填写说明，存为 Retro 经验。回到 Radar 查看复测次数。具体操作和历史回看见[报告](docs/README.md)。
