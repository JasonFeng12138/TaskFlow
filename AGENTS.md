# TaskFlow 维护说明

- `TaskFlow-web/` 是 React 前端；`backend/` 是 Express API、Docker Compose、SQL 迁移和后端文档。
- 任何结构改动都要在同一次提交或变更中更新受影响的文档。开始时定位相关文档，结束前核对代码、文档与验证结果。
- 接口路径、参数、返回值、状态码、权限或行为变化时，更新 `backend/docs/api.md` 和受影响的调用方、集成测试。
- 表、字段、索引、外键、数据约束或迁移机制变化时，新增顺序编号的 SQL 迁移并更新 `backend/docs/database.md`。已应用的迁移文件保持原样。
- 认证、授权、任务状态、文件存储、部署拓扑或目录职责变化时，更新 `backend/docs/design.md`。环境变量、启动命令、备份恢复或构建输入变化时，同步 `backend/README.md`、`.env.example`、相关 README 和 `.dockerignore`。维护流程变化时同步本文件及子目录的 `AGENTS.md`。
- 授权以服务端项目成员身份为准。新查询必须按当前用户和项目范围限制读取；新写入必须在事务内校验权限。文件下载通过受保护的 API 读取，服务器目录不作为静态资源发布。
- 后端验证包含 `docker compose config --quiet` 和隔离环境中的 `TEST_BASE_URL=... npm test`。前端验证运行 `npm exec tsc -- --noEmit` 和 `npm run build`。协作流程变化时，用两个独立会话验证读取、写入及非成员拒绝场景。
- 本机界面验收使用 `backend/.env.test.local` 中的体验账号。该文件为本机私有配置，读取时避免将凭据写入日志或测试产物。需要写入临时数据的接口集成测试继续使用独立实例。
- 密钥、实际附件、数据库备份、`node_modules/` 和 `dist/` 保存在源码之外。运行可能写入数据的测试时使用隔离的数据库和附件目录。
