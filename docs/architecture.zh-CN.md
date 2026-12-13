# 架构与完整工作流

从 CLI 入口沿着图中的箭头，可以追踪一次变更如何进入项目状态、生成证据并完成验收。虚线表示按条件启用的路径。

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

## 会话启动与交接

先读取当前任务所需的内容。审核失败时，先诊断再认领。即使功能尚未完成，也可以在会话结束时保存检查点。

```mermaid
flowchart TB
  A["context"] --> B{"审核通过？"}
  B -->|否| C["validate · 处理错误"]
  C --> A
  B -->|是| D["feature show --with-refs"]
  D --> E{"需要更多信息？"}
  E -->|是| F["docs show · traceability --gaps-only"]
  F --> G["继续或认领任务"]
  E -->|否| G
  G --> H["session close"]
  H --> I["审核 · 环境检查 · Git 摘要"]
  I --> J["检查点与下一步"]
  J -.->|下次会话| A
```

`session close` 按配置选择 `fast` 或 `full`。`fast` 只运行已配置的 `smoke` 和 `health`。两项为空时，这一步不会执行测试。`--full` 显式恢复完整环境检查。

## 功能状态机

开始工作前检查依赖、租约和负责人的并发上限。完成功能需要验证证据和独立评审。归档后，已通过的依赖仍然有效。

```mermaid
stateDiagram-v2
  [*] --> not_started
  not_started --> in_progress: feature start
  in_progress --> not_started: release
  not_started --> blocked: feature block
  in_progress --> blocked: feature block
  blocked --> not_started: feature reopen
  in_progress --> passing: feature complete
  passing --> [*]
```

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

## 证据与里程碑验收

分组验证可单独检查部分功能。里程碑验收需要单独的完整记录。检查失败后先修复再重试，输入改变后重新验证。

```mermaid
flowchart TB
  V["自动与手工证据"] --> R["独立评审"]
  R --> C{"feature complete 通过？"}
  C -->|否| V
  C -->|是| P{"里程碑功能全部通过？"}
  P -->|否| Next["继续开发其他功能"]
  P -->|是| M["milestone verify"]
  M --> G{"通过且证据有效？"}
  G -->|否| Fix["处理失败或过期输入"]
  Fix --> M
  G -->|是| A["milestone archive"]
```

`validate` 审核状态与证据。`verify` 执行功能检查。`provider github check` 检查远程治理配置。分级模式下，`milestone verify` 对全量命令去重，归档前再次核对验收指纹。

## 跨仓库协作

Hub 可以位于非 Git 目录。共享别名与本机路径共同定位各仓。快照支持离线查询，联合验证需要实际仓库。

```mermaid
flowchart TB
  Spec["harness.hub.json"] --> Hub["hub status"]
  Local["hub.local.json"] --> Hub
  Hub --> Full["full · 认领与工作树"]
  Hub --> Part["partial · 可用状态"]
  Hub --> Ext["external · 代码与契约"]
  Full --> Gate{"仓库、依赖和契约正常？"}
  Part --> Gate
  Ext --> Gate
  Gate -->|否| Stop["报告阻塞项"]
  Gate -->|是| Run["hub verify · commands.e2e"]
  Run --> Receipt["记录结果与仓库版本"]
  Receipt --> Check["hub check"]
  Hub -.-> Snap["hub sync · hub snapshot"]
```

在 Hub 中用 `alias:F-001` 引用功能。`hub claim` 和 `hub workspace` 按仓执行，步骤记录在 `.harness/operations.jsonl`。部分失败时先检查记录，再重试未完成步骤。直接调用子仓 CLI 只检查本仓依赖。
