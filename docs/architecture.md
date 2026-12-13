# Architecture and workflow

Follow a change from the CLI through repository state, verification evidence and acceptance. Dashed lines indicate conditional paths.

## System architecture

Developers, agents and CI use the same CLI. Solid lines show the local execution path. Dashed lines indicate optional integrations.

```mermaid
flowchart TB
  User["Developer · Agent · CI"] --> CLI["SDLC Harness CLI"]
  CLI --> Read["Context & traceability"]
  CLI --> Life["Feature lifecycle"]
  CLI --> Gate["Verification"]
  Read --> Docs["Docs & progress"]
  Life --> State["feature_list.json"]
  Read --> State
  Gate --> State
  Gate --> Tools["Git · tests · build"]
  State --> Audit["Events and archives"]
  State -.-> Hub["Optional Hub"]
  Hub -.-> Repos["Registered repositories"]
  classDef focus fill:#FEF3C7,stroke:#B45309,color:#78350F
  class CLI focus
```

## Nine stages and the feedback loop

Start at the stage that fits the change. Repeat implementation and review for each feature. Run acceptance when all features in the milestone pass. Deployment and feedback follow project policy.

```mermaid
flowchart TB
  A["1 · Requirements"] -.-> D["4 · Feature Breakdown"]
  B["2 · Architecture and ADRs"] -.-> D
  C["3 · User Stories"] -.-> D
  D -.-> E["5 · Milestone Planning"]
  D --> F["6 · Agile Development / TDD"]
  E --> F
  F --> G{"All features passing?"}
  G -->|No| F
  G -->|Yes| H["7 · Self-Acceptance"]
  H -->|Failed| Fix["Track and fix regression"]
  Fix --> F
  H -.->|Accepted| I["8 · Deployment"]
  I -.-> J["9 · Observability and feedback"]
  J -.-> A
```

## Session startup and handoff

Read only the current slice first. If the audit fails, diagnose it before taking a claim. Close the session even when work remains in progress.

```mermaid
flowchart TB
  A["context"] --> B{"Audit passed?"}
  B -->|No| C["validate · resolve errors"]
  C --> A
  B -->|Yes| D["feature show --with-refs"]
  D --> E{"More detail needed?"}
  E -->|Yes| F["docs show · traceability --gaps-only"]
  F --> G["Resume or claim work"]
  E -->|No| G
  G --> H["session close"]
  H --> I["Audit · profile checks · Git summary"]
  I --> J["Checkpoint and next action"]
  J -.->|Next session| A
```

`session close` follows the configured profile. `fast` runs only configured `smoke` and `health` commands. With neither set it executes no tests. Use `--full` for complete environment checks.

## Feature lifecycle

Starting work checks dependencies, leases and the owner’s work limit. Completion requires evidence and independent review. Archiving preserves passing dependencies.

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

## How the CLI chooses tests

Preview with `verify F-001 --plan`. Only checks explicitly marked full can move to the milestone. Manual checks stay mandatory and need observation records.

```mermaid
flowchart TB
  Input["Policy · scope · Git changes"] --> A{"Progressive mode?"}
  A -->|No| L["Keep declared checks"]
  A -->|Yes| B{"Full run required?"}
  B -->|Yes| Full["Include project checks"]
  B -->|No| C{"Local automated check?"}
  C -->|No| L
  C -->|Yes| Local["Run local checks"]
  Local -.-> Later["Defer full checks to milestone"]
  Full --> R["Record results"]
  L --> R
  Local --> R
```

High risk, a matching trigger path, unavailable diffs with configured triggers, or `--full` expand the plan. Ordinary local checks reuse evidence only if the policy allows it, the check is `cacheable`, `HARNESS_ENV_KEY` is set and the latest successful result matches the inputs.

## Evidence and milestone acceptance

An optional group run checks a subset of features. Only milestone verification produces the full acceptance record. Resolve a failure before retrying. If inputs change, verify again.

```mermaid
flowchart TB
  V["Automated and manual evidence"] --> R["Independent review"]
  R --> C{"feature complete passed?"}
  C -->|No| V
  C -->|Yes| P{"Milestone ready?"}
  P -->|No| Next["Continue feature work"]
  P -->|Yes| M["milestone verify"]
  M --> G{"Passed and current?"}
  G -->|No| Fix["Resolve failure or stale inputs"]
  Fix --> M
  G -->|Yes| A["milestone archive"]
```

`validate` audits state and evidence. `verify` executes feature checks. `provider github check` inspects remote governance. In progressive mode, `milestone verify` deduplicates full commands and archive checks the acceptance fingerprint.

## Cross-repository coordination

A Hub may live outside Git. Shared aliases and local paths resolve each checkout. A snapshot supports offline inspection. Live checks require the participating repositories.

```mermaid
flowchart TB
  Spec["harness.hub.json"] --> Hub["hub status"]
  Local["hub.local.json"] --> Hub
  Hub --> Full["full · claims and worktrees"]
  Hub --> Part["partial · available state"]
  Hub --> Ext["external · code and contracts"]
  Full --> Gate{"Repos, dependencies and contracts OK?"}
  Part --> Gate
  Ext --> Gate
  Gate -->|No| Stop["Report blockers"]
  Gate -->|Yes| Run["hub verify · commands.e2e"]
  Run --> Receipt["Record result and revisions"]
  Receipt --> Check["hub check"]
  Hub -.-> Snap["hub sync · hub snapshot"]
```

Use `alias:F-001` in the Hub. `hub claim` and `hub workspace` operate one repository at a time. Review `.harness/operations.jsonl` before retrying incomplete steps. Direct calls to a child repository only enforce local dependencies.
