## Why
前端仓库把整套构建写入大量功能，且会话首尾再次安装依赖。长历史与跨仓协作进一步放大开销。

## What Changes
引入按风险分级的验证计划、按需上下文、可逆历史管理、跨仓契约与协作。旧项目显式迁移。以实际执行次数与输出字节衡量收益。

## Capabilities
### New Capabilities
- `progressive-verification`: 验证与验收
- `focused-context`: 精简读取与归档
- `repository-hub`: 多仓协调

## Impact
CLI、项目配置、模板、验证器、证据和测试。保留单仓流程与旧命令。
