## ADDED Requirements

### Requirement: 渐进查询
工具 SHALL 按预算返回摘要和按需引用。

#### Scenario: 大量历史存在
- **WHEN** 大量历史存在
- **THEN** 摘要不包含完整历史，按 ID 可展开

### Requirement: 归档
工具 SHALL 在完成时认可已归档依赖。

#### Scenario: 依赖已归档
- **WHEN** 依赖已归档
- **THEN** 后续任务可完成且历史可追溯
