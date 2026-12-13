<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sdlc-harness-banner-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/sdlc-harness-banner-light.png">
    <img src="docs/assets/sdlc-harness-banner-light.png" alt="包含分支路径和验证检查点的软件开发生命周期" width="100%">
  </picture>
</p>

<h1 align="center">SDLC-Harness</h1>

<p align="center">
  <a href="package.json"><img src="https://img.shields.io/badge/version-0.1.0-f59e0b?style=flat-square&labelColor=262626" alt="版本 0.1.0"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/Node.js-%3E%3D22-339933?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=262626" alt="Node.js 22 或更高版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2563eb?style=flat-square&labelColor=262626" alt="MIT 许可证"></a>
  <a href="https://www.gump.top/sdlc-harness-docs/"><img src="https://img.shields.io/badge/docs-www.gump.top-8b5cf6?style=flat-square&labelColor=262626" alt="文档站点"></a>
</p>

<p align="center">
  <a href="README.md"><img src="https://img.shields.io/badge/README-English-6b7280?style=flat-square&labelColor=262626" alt="Read in English"></a>
  <a href="README.zh-CN.md"><img src="https://img.shields.io/badge/README-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-2563eb?style=flat-square&labelColor=262626" alt="阅读简体中文版本"></a>
</p>

<p align="center">
  <strong>给编码 Agent 一套可持续、可验证的软件开发工作流。</strong>
</p>

<p align="center">
  面向编码 Agent 的仓库原生<strong>软件开发生命周期</strong>（Software Development Life Cycle，SDLC）治理工具。
</p>

<p align="center">
  <a href="#快速开始">快速开始</a>  · 
  <a href="#完整-sdlc-工作流">工作流</a>  · 
  <a href="#命令">命令</a>  · 
  <a href="https://www.gump.top/sdlc-harness-docs/">完整文档</a>
</p>

<p align="center"><code>npx @caesarlo/sdlc-harness adopt</code></p>

**软件开发生命周期**（Software Development Life Cycle，SDLC）是软件从需求与架构设计，经过
实现、验证和部署，再到上线后反馈的完整过程。`sdlc-harness` 将这套过程转化为一套安装在代码
仓库中的编码 Agent 工作协议。

需求、架构决策、功能状态、依赖关系、验证记录和进度检查点都与代码一起保存，不再随着聊天
记录消失。

它不绑定特定 Agent：任何能够读取 `AGENTS.md` 和仓库文件的编码 Agent 都可以遵循这套流程。
Claude Code 还会获得轻量的 skill 包装，方便发现和调用各个阶段。

**[分级测试、上下文和多仓协作指南](docs/harness-v2.md)** · 使用 `sdlc-harness context` 恢复工作。存量项目先运行 `sdlc-harness upgrade --dry-run` 预览迁移。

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

## 它解决什么问题

编码 Agent 可以快速编写代码，但工作很容易在跨会话时发生漂移：

- 下一个 Agent 不知道一次改动为什么开始；
- 尚未完成的功能被报告为已经完成；
- 功能失去与需求和架构决策的关联；
- 多项任务同时处于“进行中”；
- 进度只存在于之后可能无法访问的对话里。

`sdlc-harness` 让仓库成为唯一状态源，并提供一个能被 Git hook 或 CI 调用的命令，用于拒绝
不一致的状态。

## 快速开始

需要 **Node.js 22 或更高版本**。

> [!TIP]
> `adopt` 只创建缺失文件，不会覆盖已有文件；被跳过的文件会列出来供你手动检查。如果仓库
> 已经有自己的 `AGENTS.md`，adopt 不会修改它，而是把 harness 的路由/规则内容写入
> `AGENTS.sdlc-harness.md`，并提示你需要在已有的 `AGENTS.md` 里加一行引用。在补上这行引用
> 之前，`validate` 会一直报 `agents-onboarding` 错误，所以这件事不会被悄悄遗忘。

### 添加到已有仓库

```bash
cd your-project
npx @caesarlo/sdlc-harness adopt
git config core.hooksPath .githooks
npx @caesarlo/sdlc-harness validate
npx @caesarlo/sdlc-harness status
```

### 在空仓库中开始

```bash
mkdir your-project && cd your-project
npx @caesarlo/sdlc-harness init
git config core.hooksPath .githooks
npx @caesarlo/sdlc-harness validate
```

然后让你的编码 Agent 先阅读 `AGENTS.md`，协助定义或拆解第一个实际里程碑。

## 系统架构

开发者、Agent 和 CI 共用一个 CLI。实线表示仓库内的执行路径，虚线表示可选集成。

```mermaid
flowchart TB
  User["开发者 · Agent · CI"] --> CLI["SDLC Harness CLI"]
  CLI --> Read["上下文与需求追溯"]
  CLI --> Life["认领与功能状态"]
  CLI --> Gate["验证与验收"]
  Read --> Docs["需求 · ADR · 进度"]
  Life --> State["feature_list.json"]
  Read --> State
  Gate --> State
  Gate --> Tools["Git · 测试框架 · 构建"]
  State --> Audit["事件与归档"]
  State -.-> Hub["可选 Hub"]
  Hub -.-> Repos["已登记的仓库"]
  classDef focus fill:#FEF3C7,stroke:#B45309,color:#78350F
  class CLI focus
```
[查看完整的七张架构与流程图](docs/architecture.zh-CN.md)

## 如何选择测试范围

用 `verify F-001 --plan` 预览。只有明确标为 full 的自动检查可以延后。手工检查仍需单独记录观察结果。

```mermaid
flowchart TB
  Input["策略 · 范围 · Git 变更"] --> A{"启用分级验证？"}
  A -->|否| L["保留原有检查"]
  A -->|是| B{"要求全量验证？"}
  B -->|是| Full["加入项目级检查"]
  B -->|否| C{"有局部自动检查？"}
  C -->|否| L
  C -->|是| Local["执行局部检查"]
  Local -.-> Later["全量项延至里程碑"]
  Full --> R["记录结果"]
  L --> R
  Local --> R
```

`risk: "high"`、命中 `fullSuiteTriggerPaths`、配置触发路径但无法获取差异、显式 `--full` 都会扩大范围。普通局部检查只有在策略允许、单项标记 `cacheable`、设置 `HARNESS_ENV_KEY` 且输入与最新通过证据一致时才复用结果。

这套 harness 提供三层能力：

- **持久上下文** — `AGENTS.md`、`feature_list.json`、ADR、工作流文档和 `progress.md`
  可以跨 Agent、跨会话保留。
- **明确的完成规则** — 每个 owner 同时最多只能有 `wip_limit_per_owner`（默认 1）个活动功能；
  依赖必须有效；标记为 `passing` 的功能必须记录证据，并包含 review 条目。
- **可执行的治理** — 当仓库状态违反协议时，`sdlc-harness validate` 会以非零状态退出，
  因此同一套规则可以同时用于本地和 CI。

## 实际效果

`status` 为 Agent 和开发者提供同一份机器可读的当前工作视图：

```bash
npx @caesarlo/sdlc-harness status
```

```json
{
  "project": "checkout-service",
  "counts": {
    "not_started": 4,
    "in_progress": 1,
    "blocked": 0,
    "passing": 6
  },
  "activeFeatures": [
    {
      "id": "M1-CHECKOUT-003",
      "title": "Handle payment timeout",
      "behavior": "A timed-out payment returns a recoverable error.",
      "owner": null
    }
  ],
  "milestoneCount": 2
}
```

不符合规则的完成声明会被拒绝，并给出具体原因：

```text
FAILED with 1 error(s):
  - [pass-gate] Feature M1-CHECKOUT-003 is passing but has no evidence entry with kind "review"
```

## `validate` 会检查什么

验证器会检查：

- 必需字段、合法状态、唯一功能 ID 和有效的里程碑引用；
- 每个功能都声明了验证方式；
- 依赖指向已知功能，并且不存在依赖环；
- 功能没有依赖更晚里程碑中的功能；
- 每个 owner 同时最多只有 `rules.wip_limit_per_owner`（默认 1）个 `in_progress` 功能；
- 每个 `passing` 功能都有证据和一条 `review` 记录；
- 完成状态单调递增：之前已经通过的功能不能悄悄退回未完成状态；
- ADR 覆盖 `harness.config.json` 要求的主题；
- 非占位功能的 `source_refs` 指向真实文件；
- 追踪矩阵中不存在需求/故事/验收标准的缺口——规划占位符拆分完成后，漏覆盖的需求、
  孤立故事、孤立功能、未关联验证的验收标准都会让 `validate` 失败；
- 每一条 artifact 级批准（`sdlc-harness evidence approval`）仍然匹配其批准文件当前的
  SHA-256 内容哈希。

验证成功后，当前功能状态会记录在 `.harness/` 下，供后续验证检测状态倒退——`passing_is_monotonic`
检查优先使用 git 历史（`origin/main`/`main`，或 `$HARNESS_BASE_REF`/`$GITHUB_BASE_REF`）而不是本地
`.harness/` 快照缓存，这样一次全新的 CI checkout（没有历史快照可比对）也不会让回归 PR 蒙混过关。
`.harness/` 目录大部分是刻意纳入 Git 追踪的：`events/*.jsonl`（审计日志）和 claim/lease 数据
（直接嵌在每个功能对象里，位于 `feature_list.json` 中）需要跨机器同步才能支持团队协作。只有
`.harness/last-validated-features.json`——一份由每次成功 `validate` 重新生成的派生缓存——会被
gitignore；脚手架生成的 `.gitignore` 就是这么配置的。

> [!IMPORTANT]
> `validate` 验证的是仓库状态和证据记录，它本身不会执行任何命令。真正运行功能声明的验证命令、
> 并记录真实、不可伪造证据的是 `sdlc-harness verify <feature-id>`——见下方命令表。

## 九个阶段与反馈闭环

按变更范围选择入口。每个功能都要实现、验证和评审。里程碑下的功能全部通过后再集中验收。是否部署和跟进反馈由项目策略决定。

```mermaid
flowchart TB
  A["1 · 需求"] -.-> D["4 · 功能拆解"]
  B["2 · 架构与 ADR"] -.-> D
  C["3 · 用户故事"] -.-> D
  D -.-> E["5 · 里程碑规划"]
  D --> F["6 · 实现、验证、评审"]
  E --> F
  F --> G{"功能全部通过？"}
  G -->|否| F
  G -->|是| H["7 · 里程碑验收"]
  H -->|失败| Fix["记录并修复回归"]
  Fix --> F
  H -.->|通过| I["8 · 部署"]
  I -.-> J["9 · 可观测性与反馈"]
  J -.-> A
```

这些文档负责指导工作；目前机器强制执行的规则主要集中在功能状态、依赖、证据记录、来源引用、
里程碑顺序和配置要求的 ADR 覆盖范围。

## 生成的仓库协议

运行 `init` 或 `adopt` 后，仓库中会包含：

<details>
<summary><strong>查看生成的文件和 Git hook 配置</strong></summary>

```text
AGENTS.md                    # 启动、路由、功能和会话规则
feature_list.json            # 里程碑、功能、依赖、状态和证据
feature_list.schema.json     # feature list 的机器可读 schema
harness.config.json          # 项目级治理配置
progress.md                  # 按会话保存的检查点
docs/
  adr/                       # 架构决策记录
  workflow/                  # 九个 SDLC 阶段的指南
.gitignore                   # 只忽略派生的 .harness/ 快照缓存和 .worktrees/
.githooks/pre-commit         # 提交前运行验证
.github/workflows/ci.yml     # 运行验证（在真实检查接入之前会主动失败，不会假装通过）
.github/workflows/deploy.yml # 在生成的部署任务前运行验证
.claude/skills/              # 可选的 Claude Code 发现包装
```

生成的 pre-commit hook 默认不会自动启用，需要配置一次：

```bash
git config core.hooksPath .githooks
```

</details>

## 命令

运行 `sdlc-harness --help`（或 `-h`）查看完整命令列表；运行 `sdlc-harness <command> --help`（`-h` 也可以，出现在参数任意位置都生效）查看某个命令自己的用法，例如 `sdlc-harness feature --help` 或 `sdlc-harness milestone archive --help`。

| 命令                           | 作用                                               |
| ------------------------------ | -------------------------------------------------- |
| `sdlc-harness init`          | 在空仓库或新仓库中生成完整 harness。               |
| `sdlc-harness adopt`         | 添加缺失的 harness 文件，不覆盖已有文件。          |
| `sdlc-harness validate`      | 运行全部结构与治理检查；失败时以非零状态退出。     |
| `sdlc-harness status`        | 以 JSON 输出功能状态、artifact 批准状态、追踪缺口和建议的下一步动作。 |
| `sdlc-harness traceability`  | 以 JSON 输出需求 → US → AC → feature → verification 追踪矩阵；规划占位符拆分完成后，存在漏覆盖或孤立项时非零退出。 |
| `sdlc-harness new-feature`   | 通过交互问答向 `feature_list.json` 添加功能，供人工调试使用。 |
| `sdlc-harness new-feature --input <json-file>` | 面向 Agent 的非交互创建方式；输入必须是仓库内 JSON，且不能注入 claim、evidence、workspace 或已完成状态。 |
| `sdlc-harness new-milestone` | 通过交互问答向`feature_list.json` 添加里程碑。   |
| `sdlc-harness milestone archive <milestone-id> [--actor <id>]` | 将一个 milestone 及其全部 feature 从 `feature_list.json` 移入 `.harness/archive/<milestone-id>.json`，前提是该 milestone 下所有 feature 都已 `passing`。归档后的 feature id 仍会被当作已满足的依赖，`traceability` 和 `validate` 的 `passing_is_monotonic` 检查也仍将其计入——归档只是把已完成的工作挪个地方存放，让新 milestone 从一份精简的 `feature_list.json` 开始，绝不会使已交付的成果失效。 |
| `sdlc-harness milestone list-archived` | 以 JSON 列出已归档的 milestone（id、标题、feature 数量、归档时间/操作人）。 |
| `sdlc-harness feature start <feature-id>` | 原子认领一个 ready 功能并推进到 `in_progress`。 |
| `sdlc-harness feature complete <feature-id>` | 原子检查有效 claim、依赖、当前提交上的验证证据和后置 review，再推进到 `passing`。 |
| `sdlc-harness feature block <feature-id> --reason <text>` | 记录阻塞原因、释放 claim 并推进到 `blocked`。 |
| `sdlc-harness feature reopen <feature-id>` | 清除阻塞，将功能恢复到 `not_started`。 |
| `sdlc-harness verify <feature-id>` | 真正运行一个功能声明的 *automated* 验证命令，并记录真实的通过/失败证据（含退出码和 commit sha）——这是添加"测试类"证据唯一支持的方式。同一 feature 里的 `manual` 条目会被跳过，既不执行也不要求已提前记录。 |
| `sdlc-harness evidence manual <feature-id> --verification <1-based 序号> ...` | 为声明为 `manual` 的检查记录具名证据，不把描述当 shell 命令执行。`--verification` 是该条目在 feature 的 `verification` 数组里的位置，从 1 开始计数。 |
| `sdlc-harness evidence approval <artifact> --actor <id> --summary <text>` | 将人的业务批准记录为项目级 evidence，绑定 artifact 的 SHA-256 内容哈希和当前 commit；文件变化后批准自动失效，重新批准前 `validate` 失败。 |
| `sdlc-harness review record <feature-id> ...` | 记录绑定当前 commit 的结构化 review 证据。 |
| `sdlc-harness claim <feature-id>` | 原子化地认领一个功能（设置 `owner`，把状态从 `not_started` 推进到 `in_progress`），受 owner 的 WIP 上限约束。 |
| `sdlc-harness claim --next` | 原子化地认领优先级最高的可认领功能（未开始、依赖已通过、未被占用）。 |
| `sdlc-harness claim renew <feature-id>` | 在租约过期前续期。 |
| `sdlc-harness claim <feature-id> --takeover-expired` | 接管一个租约已过期的 claim。 |
| `sdlc-harness release <feature-id>` | 释放一个 claim（把状态从 `in_progress` 还原为 `not_started`）。 |
| `sdlc-harness workspace create <feature-id>` | 为一个已认领的功能创建独立的 `git worktree`，分支名为 `feature/<id>`（`--base <branch>`，默认 `main`）。 |
| `sdlc-harness workspace remove <feature-id>` | 移除一个 workspace。如果存在未提交或未推送的内容会拒绝执行（加 `--force` 强制覆盖）。 |
| `sdlc-harness workspace prune` | 移除 claim 已释放或已过期的 workspace；有未提交/未推送内容的会跳过并报告，而不是被强制删除。永远不会碰仍在有效 claim 下的 workspace。 |
| `sdlc-harness workspace status` | 以 JSON 形式列出所有 workspace 及其 claim/磁盘状态。 |
| `sdlc-harness env` | 列出 `harness.config.json` 的 `commands` 字段中配置的项目级环境命令。 |
| `sdlc-harness env check` | 按策略执行检查。新模板默认 fast，仅运行 smoke 和 health。`--profile full` 按顺序运行 bootstrap、verify、e2e、health。 |
| `sdlc-harness session close` | 生成会话报告和检查点，运行 `validate`、运行 `env check`（如已配置）、汇总 git 状态和 `status` 的 ready/blocked/next-action 视图——`validate` 失败或某个已配置的环境命令失败时以非零状态退出。 |
| `sdlc-harness feedback log --source <text> --severity <S1\|S2\|S3\|S4> --observation <text> --disposition <Actioned\|Deferred\|Declined\|Monitoring> [--detail <text>]` | 向 `docs/product/feedback-log.md`（第 9 阶段）追加一条格式正确的记录——从结构上保证格式正确，而不是依赖手写 Markdown；即便有人手改了日志，`validate` 也会检查格式。 |

所有 claim 相关命令都支持 `--owner <name>`（默认取 `harness.config.json` 的 `defaultOwner`）、
`--actor <id>`（用来区分同一个 owner 名下的多个 Agent 会话——claim 的唯一性始终按 feature 判断，
从不按 actor 判断）、以及 `--ttl <minutes>`（租约时长，默认 120 分钟）。

### 跨机器认领（git provider）

`sdlc-harness claim <feature-id> --push` 会提交 claim 并推送（`--remote`/`--branch`，默认
`origin`/`main`）。Git 没有实时的跨机器锁，所以两台机器可能都在各自本地成功认领了同一个
功能——真正的冲突只会在第二次 push 时才暴露出来。`--push` 会检测到这次 push 被拒绝，丢弃
那个没能推送成功的本地 commit，与远程重新同步，然后自动改为认领 ready 队列里的下一个功能
并推送，而不是让你手里攥着一个永远推不上去的 claim。

### GitHub provider 检查

`sdlc-harness provider github check [--owner <o>] [--repo <r>] [--branch <b>]`（如果不传
owner/repo，会尝试从 `origin` 远程推断）通过 `gh api` 检查分支保护、必需状态检查、是否禁止
强制推送、`CODEOWNERS`、以及 ruleset。需要管理员权限才能查看的检查项（分支保护细节、
ruleset）在 token 权限不足时会报告 `unknown` 而不是 `fail`——这样普通开发者 token 也能正常
使用这个命令，不会因为权限问题让所有检查项都报错。

`sdlc-harness evidence import <feature-id> --ci-run <run-id> [--owner <o>] [--repo <r>]`
从一次 GitHub Actions 运行导入“测试类”证据——但前提是通过 `gh api` 独立确认该次运行确实
存在、已经完成、且状态为成功。调用方除了 run id 之外，其余信息一律不被信任；仍在运行中、
已失败、或不存在的 run 会被直接拒绝，且不会写入任何证据。

### Solo 与 Team 模式

`harness.config.json` 的 `collaborationMode` 字段决定 claim/lease 是否对用户可见：

- **`"solo"`**（默认）：使用高层的 `feature start` 和 `feature complete` 命令即可，不需要
  用到底层的 `claim`/`release`。临时的 `verify` 仍然可以自动认领，但要真正完成功能，
  始终需要先明确执行过 `feature start`，让生命周期的归属可被观察到。
- **`"team"`**：使用同一组高层 feature 命令，或者在协调多个并发 Agent/机器时使用底层的
  claim 和 workspace 命令。

### 项目环境命令

`sdlc-harness validate` 只检查 `feature_list.json` 及其依赖的文档——它从不执行项目代码，
所以 `validate` 通过并不能证明项目本身能装、能编译、能跑。`harness.config.json` 的
`commands` 字段用来补上这个缺口：

```json
{
  "commands": {
    "bootstrap": "npm install",
    "verify": "npm test && npm run lint",
    "e2e": "npm run test:e2e",
    "health": "curl -f http://localhost:3000/health"
  }
}
```

四项都是可选的。`sdlc-harness env check --profile full` 会按顺序运行已配置的项，遇到第一个失败就停止。
`start` 和 `cleanup` 也是识别的字段名，但 `env check` 不会运行它们——它们是场景化的操作
（启动一个长期运行的开发服务器、清理状态），而不是通过/失败检查；需要时直接引用即可。
`commands` 留空时行为和现在完全一样——`env check` 会报告“未配置任何命令”而不是失败。

## Agent 兼容性

| Agent                                  | 核心工作流 | 额外集成                               |
| -------------------------------------- | ---------: | -------------------------------------- |
| Claude Code                            |       支持 | 每个工作流阶段都有轻量 skill 包装      |
| Codex 及其他支持`AGENTS.md` 的 Agent |       支持 | 直接使用仓库协议                       |
| 其他能够读取文件的编码 Agent           |       支持 | 需要先明确要求 Agent 阅读`AGENTS.md` |

`.claude/skills/` 中的包装不包含独立流程逻辑。规范流程仍然位于 `AGENTS.md` 和
`docs/workflow/` 中，避免不同 Agent 的行为逐渐分叉。

## 它不是什么

`sdlc-harness` 不是编码 Agent、测试运行器、托管项目管理服务，也不能证明产品需求本身正确。
它是仓库级的协议与验证层，让 Agent、开发者、Git hook 和 CI 基于同一份声明状态协作。

## 贡献

欢迎提交 Issue 和 Pull Request。运行测试套件：

```bash
npm test
```

## 许可证

[MIT](LICENSE)
