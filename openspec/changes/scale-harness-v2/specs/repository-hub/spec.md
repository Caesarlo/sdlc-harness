## ADDED Requirements

### Requirement: 异构协作
Hub SHALL 允许非 Git 父目录和未接入子仓。

#### Scenario: 部分仓库不可用
- **WHEN** 部分仓库不可用
- **THEN** 报告缺失且不声称已通过

### Requirement: 协作验收
Hub SHALL 关联多仓版本和共享契约。

#### Scenario: 仓库或契约变化
- **WHEN** 仓库或契约变化
- **THEN** 之前的联合验收不可作为当前结果
