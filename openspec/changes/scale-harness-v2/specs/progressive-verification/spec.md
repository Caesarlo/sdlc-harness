## ADDED Requirements

### Requirement: 按范围验证
工具 SHALL 保留旧策略，分级模式按计划执行并校验相同证据。

#### Scenario: 普通功能明确声明局部和里程碑测试
- **WHEN** 普通功能明确声明局部和里程碑测试
- **THEN** 只执行局部检查，高风险时升级，缺少全量证据禁止里程碑验收

### Requirement: 证据有效性
工具 SHALL 仅复用可证明输入一致的验证结果。

#### Scenario: 输入修改但 HEAD 不变
- **WHEN** 输入修改但 HEAD 不变
- **THEN** 旧结果失效
