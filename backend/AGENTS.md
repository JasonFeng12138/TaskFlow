# Backend maintenance

请同时遵循上一级的 [AGENTS.md](../AGENTS.md)。

- `src/server.js` 组装路由、静态前端与错误响应。`src/access.js` 实现项目和任务访问检查。任务查询应复用可见性条件，写入项目数据时先锁项目行，再读取成员关系。
- `migrations/` 存放按编号执行的数据库迁移。新 SQL 通过 `src/db.js` 在启动事务中应用。
- `src/attachments.js` 管理上传目录与附件读取。预览和下载都检验项目、任务和附件归属，磁盘路径使用存储键。预览媒体类型由格式允许列表决定，新增格式须维护 API 文档和集成测试。
- `src/comments.js` 管理任务评论和分页，读写均校验任务归属。发表评论在项目锁内检查归档状态，任务编辑与评论写入使用各自的记录。
- `src/notifications.js` 和 `src/task-activity.js` 管理站内通知和任务操作记录。通知列表、计数和已读操作校验接收人及当前任务权限。业务写入与对应的通知和记录使用同一事务。
- `src/deadline-reminders.js` 扫描到期提醒，在项目锁内重新读取任务和指派，通过数据库唯一索引去重。`src/task-templates.js` 按当前账号管理模板，并与任务共用文字字段校验。
- `src/weekly-reports.js` 负责所有者权限校验、报表日期范围和 CSV 编码。调整报表字段或范围时同步接口文档与权限测试。
- 涉及项目成员、任务版本和附件的变更，维护 `tests/collaboration.test.js` 中对应的集成用例。在一次性环境运行测试，详情见 [后端 README](README.md)。
- 新接口、数据库或部署结构的文档随代码更新，分别维护 `docs/api.md`、`docs/database.md`、`docs/design.md` 和 `README.md`。
