# Fixnote 1.2.2 · Quality 质量中心

集成版基于 Fixnote 1.1.2，保留独立命令、隐私过滤和 Markdown 导出。已在 DeepSeek Harness 0.2.2-rc.5 上演示。插件清单也允许 ^0.3.0-rc.2，尚未在该版本上验证集成界面。

在右侧栏打开 **Quality 质量中心**。Fixnote 展示复测过程和修正依据，Radar 与 Retro 的快捷入口显示连接状态。

1. 让智能体通过 pwsh 或 bash 在项目目录执行前台测试。失败后用相同命令复测。终端标签页里手工执行的命令不会产生智能体工具结果。
2. 点“填写说明 / 导出”，核对原建议、修正依据，保存后可复制 Markdown。点“存为 Retro 经验”会在当前项目中保存依据并开启关键词提醒。经验不自动发送，限 360 字，凭证提示与重复检查由 Retro 执行。

## 命令

- `/fixnote` 查看最近的记录，`/fixnote list` 列出编号。
- `/fixnote note 1 上次的假设 | 重新检查后得到的依据` 添加说明。
- `/fixnote export 1` 返回可复制的 Markdown。

## 判定范围

| 测试 | 常用全量入口 | 识别依据 |
| --- | --- | --- |
| Node | `npm test`、`npm.cmd test`、`pnpm test` | 原生 spec、TAP 或 Vitest 摘要 |
| Vitest | `npx vitest run`、`pnpm exec vitest run` | Tests 行的通过、失败与合计 |
| pytest | `python -m pytest -q`、`pytest` | 最终计数 |
| unittest | `python -m unittest discover` | Ran 行和 OK 或 FAILED，可从 stderr 读取 |
| Java | `mvn test`、`gradle test`、JUnit Console 的 `--scan-class-path` | Surefire 总计、Gradle 计数行或 JUnit 计数表 |

沿用原版保守约定，`node --test`、`npm run test` 和指定用例仅作局部证据。按目录和命令族分别维护基线。用例数减少、跳过、计数矛盾、截断、多个摘要和缺少计数时需复核。只有 BUILD SUCCESSFUL 也不能证明全量通过。无法由汇总数字判断测试内容是否变弱，测试文件修改需要人工核对。

## 数据范围

记录只保留测试摘要和经过筛选的相对路径。自定义参数、常见凭据文件和私密目录会被过滤。若说明中包含疑似绝对路径、邮箱或凭据，插件会拒绝保存，保留上一版说明。请使用 `src/fee.ts` 这样的项目相对路径。分享前请检查 Markdown 中的文件名和手填内容。

重启 dsh 后重新进入同一会话，Quality 在没有实时记录时显示最近一份已保存的 Fixnote 命令回执。可复制 Markdown，或将依据存为当前项目的 Retro 经验。只有实际保存或查看过的回执才能回看，历史内容不会触发重新执行。

Fixnote 保留当前活跃会话最近 20 条修正记录，每条最多显示 16 次运行、30 个文件名。重启或卸载后内存记录可能清空，需要长期保留时请导出。命令的返回内容可出现在 dsh 会话历史中，请勿填写秘密。Quality 通过本机 dsh 会话接口获取记录，不自行调用模型。Radar 从已加载的事件重新判读，历史加载范围可能与 Fixnote 不同。Radar 汇总首次失败至全量通过期间的耗时与 Token，未解决的区间截至最近事件。并行区间合并，包含等待和其他任务，不折算金额。
