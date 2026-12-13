# 分级验证与跨仓协作

本指南适用于 0.4.0 及以上版本。未全局安装时，在目标项目根目录用 `npx @caesarlo/sdlc-harness@latest` 替换示例中的 `sdlc-harness`。命令只在可信仓库中执行，项目验证及 Hub 联合验收会运行项目提供的脚本。

[完整架构和流程图](architecture.zh-CN.md) · [English diagrams](architecture.md)

## 匿名性能测试

同一份代码、相同的依赖、关闭证据复用。每组运行三次，定向验证的等待时间中位数减少了 **58.9 秒**。

| 测量项 | 原流程 | 新流程 | 降幅 |
| --- | ---: | ---: | ---: |
| 功能验证耗时中位数 | 70.95 秒 | 12.03 秒 | **83.0%** |
| 状态查询（`status` → `context`） | 17,208 Tokens | 478 Tokens | **97.2%** |
| 会话启动材料样本 | 205,870 Tokens | 5,597 Tokens | **97.3%** |

### 测试耗时明细

| 组内次序 | 原命令组合 | 定向验证 |
| --- | ---: | ---: |
| 第一次 | 94.38 秒 | 11.28 秒 |
| 第二次 | 70.95 秒 | 12.03 秒 |
| 第三次 | 32.84 秒 | 12.66 秒 |

每次定向验证覆盖 **6 个测试文件，50 项通过、1 项跳过**。计时从 CLI 启动到退出，不含依赖安装和手工验收。两列按各组的运行次序展示，未做配对实验。

**如何解读结果**

原流程在定向测试后继续执行项目级检查，三次均在全量测试开始前失败。83.0% 衡量的是本次获得局部反馈的等待时间降幅。完整验收仍需通过项目级检查，本次没有测得其成功耗时。

输入量用 `o200k_base` 统计。启动样本对比了完整读取历史和索引的旧流程与按需读取摘要和功能详情的新流程。单独查询 `context` 和 `feature show --with-refs` 合计 1,274 Tokens。实际费用还取决于读取范围、缓存和模型输出。

## 开始与交接

```sh
sdlc-harness context --limit 3 --budget 800
sdlc-harness feature show F-001 --with-refs
sdlc-harness docs show "docs/product/requirements.md#FR-1"
sdlc-harness traceability --gaps-only
sdlc-harness session close
```

`context` 只读校验并汇总当前状态。需要完整诊断时运行 `validate`。预算按每个 Token 约 3 个 UTF-8 字节估算，超限返回带 truncated 标志的预览。可用 `--owner` 选择负责人。Markdown 支持按标题首词、FR 和 US.AC 列表项定位。已建 CodeGraph 索引且填写 scope.symbols 时，功能视图返回建议查询，交给 Agent 调用 codegraph_explore。

新策略的 `session close` 写入本机检查点。仍需在进度文件中简述未决事项。旧配置默认执行 full。fast 只执行已配置的 smoke 和 health，二者都为空时只做状态校验。首次安装或依赖变化时显式运行 `env check --profile bootstrap`。完整环境检查使用 `env check --profile full` 或 `session close --full`。

## 存量项目迁移

在独立 Git 分支审查差异。先配置项目的全量命令，再运行下列预览。

```sh
sdlc-harness doctor
sdlc-harness upgrade --dry-run
sdlc-harness upgrade --dry-run --features F-001,F-002
```

确认每项剩余局部检查确实覆盖验收标准后，使用 `upgrade --apply --features F-001,F-002`。只有与 commands.verify 完全相同的自动命令会标为 full。未指定 ID 时仅启用配置。复合命令、人工项和已完成功能不会自动迁移。核对 doctor 提示的 AGENTS 和工作流，移除强制启动全量测试的旧说明。将 .harness/runs/、.harness/checkpoint.json 和 .harness/hub.local.json 加入项目忽略规则。旧项目的自定义 Schema 如果拒绝新增字段，应先合并模板差异。回退时一起还原配置和状态文件，保留其后新增的工作记录。

```json
{
  "verificationPolicy": {
    "sessionCheckProfile": "fast",
    "requireMilestoneFullVerify": true,
    "fullSuiteTriggerPaths": ["package*.json", "src/shared/**", "**/migrations/**"],
    "reuseEvidence": false
  },
  "commands": {
    "bootstrap": "npm ci",
    "smoke": "npm run check:api-contract",
    "testTargeted": "node --test {targets}",
    "verify": "npm run check",
    "e2e": "npm run e2e"
  }
}
```

## 单功能到里程碑

`new-feature --input` 接受 scope.files、symbols 和 test_files。没有 verification 时，可以用 testTargeted 模板和已存在的具体测试文件生成自动命令。也可自行声明如下字段。

```json
{
  "group": "compute",
  "scope": { "files": ["src/compute/**"], "symbols": ["ComputeTask"] },
  "verification": [
    { "type": "automated", "tier": "targeted", "command": "node --test test/compute.test.js", "expected": "exit 0" },
    { "type": "automated", "tier": "full", "command": "npm run check", "expected": "exit 0" }
  ]
}
```

1. 用 `feature start F-001` 认领。运行 `verify F-001 --plan` 查看 required、deferred 和升级原因。
2. 运行 `verify F-001`。没有局部自动检查时保留全量。高风险、触发路径、无法获取配置所需的差异以及 `--full` 会扩大范围。用 `logs --tail 80` 查看最近一次运行的末尾，失败时按输出路径定位对应日志。
3. 按原流程记录手工检查和独立 review，再 `feature complete F-001`。新策略下通用 CI 成功记录不能替代精确命令证据。
4. 可选执行 `milestone verify M1 --group compute` 检查该组及项目级命令。所有功能通过后执行 `milestone verify M1`。项目 verify、e2e、里程碑自动检查及功能 full 命令按文本去重执行。组结果不替代里程碑结果。通过后才能 `milestone archive M1`。
5. 用 `metrics` 查看功能验证次数、耗时、升级、复用和延迟数。历史事件缺少耗时的按零累计。

复用默认关闭。只有策略 reuseEvidence、单项 cacheable 均为 true，且设置 HARNESS_ENV_KEY 时才考虑复用。环境键应覆盖依赖安装、运行时、外部配置等 Git 不跟踪的输入。仅对确定性的局部检查启用。修改受跟踪文件、非忽略的新文件、命令或环境键会使结果失效。里程碑验收要求 Git 工作树可计算指纹。证据、进度和 .harness 内的运行记录不参与代码哈希。带子模块或符号链接的工作树可能无法计算指纹。

## 历史治理

`feature archive --passing`、`progress compact --keep 5`、`feedback compact --keep 5` 默认预览，追加 `--apply` 才写入。仅归档已通过且未认领的功能。功能规格及验证所需证据留在主文件，完整快照位于 .harness/archive/features。用 `history --feature F-001` 查询。进度按旧到新排列的三级 Session 或日期标题分段，反馈按 Date 项分段。压缩前保留原文，检查识别出的数量并把历史文件一起提交。

## 多仓 Hub

在公共目录执行 `hub init`，允许父目录没有 Git。共享清单 harness.hub.json 示例：

```json
{
  "repos": {
    "web": { "path": "web-client", "harnessMode": "full" },
    "api": { "path": "api-server", "harnessMode": "external" },
    "agent": { "path": "agent-service", "harnessMode": "partial" }
  },
  "dependencies": { "web:F-002": ["agent:F-001"] },
  "contracts": [{ "id": "routes", "repo": "api", "file": "docs/routes.json", "expected": "<sha256>" }],
  "sharedConstraints": ["docs/adr/011.md"],
  "commands": { "e2e": "npm run integration" }
}
```

- `hub join web <本机路径>` 覆盖本机映射。共享路径限定在 Hub 目录内。团队共享使用单独的 Git 管理仓库并忽略本机映射。
- `context --hub` 或 `hub status` 返回状态、契约摘要、共享约束、依赖阻塞和同路径冲突。审查契约实际变化后再更新 expected。摘要变化只表示内容改变。
- `hub sync` 保存版本、通过的功能 ID 和契约指纹。`hub snapshot` 支持离线查看，缺仓时禁止联合验收。
- 在 full 仓通过 `hub claim alice web:F-002` 认领，再用 `hub workspace alice web:F-002` 创建工作树。可追加多个 ID。按顺序执行，失败后检查 .harness/operations.jsonl 并修复后重试。已完成步骤会跳过，不自动删除工作树。跨仓依赖由 Hub 命令执行，直接在子仓运行命令仅检查子仓状态。
- 在 Hub 根目录运行 `hub verify`，由项目脚本负责服务编排。在 CI 使用 `hub check` 检查联合结果、参与仓库提交、实际代码和契约是否仍匹配。外部仓库只提供代码、版本与契约，不提供功能认领。
