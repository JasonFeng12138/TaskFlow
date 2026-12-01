# TaskFlow 数据库

PostgreSQL 17，默认数据库 `taskflow`。主键使用 PostgreSQL 的 `gen_random_uuid()`。时间点使用 `timestamptz`，计划开始日和截止日使用无时区的 `date` 并以 `YYYY-MM-DD` 返回。

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : logs_in
    USERS ||--o{ PROJECT_MEMBERS : joins
    PROJECTS ||--o{ PROJECT_MEMBERS : contains
    PROJECTS ||--o{ TASKS : contains
    USERS o|--o{ TASKS : creates
    TASKS ||--o{ TASK_ASSIGNEES : assigns
    PROJECT_MEMBERS ||--o{ TASK_ASSIGNEES : qualifies
    TASKS ||--o{ ATTACHMENTS : owns
    USERS o|--o{ ATTACHMENTS : uploads
    TASKS ||--o{ TASK_COMMENTS : has
    USERS o|--o{ TASK_COMMENTS : writes
    TASK_COMMENTS ||--o{ TASK_COMMENT_MENTIONS : mentions
    USERS ||--o{ TASK_COMMENT_MENTIONS : mentioned
    USERS ||--o{ NOTIFICATIONS : receives
    TASKS ||--o{ NOTIFICATIONS : concerns
    TASKS ||--o{ TASK_ACTIVITY : changes
    USERS ||--o{ TASK_TEMPLATES : owns
```

| 表 | 核心列及约束 |
| --- | --- |
| `users` | `id`，唯一小写 `email`，`display_name`，`password_hash`，`created_at` |
| `sessions` | `token_hash` 为主键，`user_id` 引用用户，`expires_at` 有清理索引 |
| `projects` | `id`，`name`，`description`，`created_at` |
| `project_members` | `(project_id,user_id)` 主键；`role` 允许 `OWNER`、`MANAGER`、`MEMBER`；部分唯一索引限制一个项目最多一个所有者；`(user_id,project_id)` 用于查询工作台 |
| `tasks` | `id`、`project_id`、标题和描述、状态、优先级、`tags text[]`、`checklist jsonb` 数组、`planned_start_date`、`due_date`、`position`、`progress`、`version`；创建、开始、完成、重开、上次完成、归档和更新时间；活跃任务顺序由 `(project_id,status,position)` 部分索引支持 |
| `task_assignees` | `(task_id,user_id)` 主键，使用 `project_id` 与任务和项目成员建立两组复合外键。删除成员会级联删除他的指派 |
| `attachments` | `id`、`task_id`、`uploaded_by`、唯一 `storage_key`、`original_name`、`byte_size`、`created_at`；按任务和创建时间索引；文件内容在服务器路径 |
| `task_comments` | `id`、`task_id`、可空 `author_id`、`body`、`created_at`；按任务、时间和 ID 索引；删除任务会级联删除评论 |
| `task_comment_mentions` | `(comment_id,user_id)` 主键；引用评论和被提及用户，重复提及只保存一次 |
| `notifications` | `id`、`recipient_id`、`task_id`、可空 `actor_id`、`kind`、`created_at`、可空 `read_at`、可空 `reminder_due_date`；未读部分索引支持工作台计数，提醒按任务、接收人、截止日及类型去重 |
| `task_activity` | `id`、`task_id`、可空 `actor_id`、`changes jsonb`、`created_at`；记录改动前后的值，负责人变更保留当时的显示名称；按任务、时间和 ID 索引 |
| `task_templates` | `id`、`owner_id`、`title`、`description`、`priority`、`tags text[]`、`checklist text[]`、`created_at`；`(owner_id,lower(title))` 唯一 |
| `schema_migrations` | `version` 为 SQL 文件名，记录 `applied_at` |

任务状态约束要求只有已完成的任务拥有当前完成时间且进度等于 100。其他任务进度是勾选比例向下取整。归档通过 `archived_at` 表示；归档和恢复都会递增版本。任务顺序在同项目同状态列中解释，移动会重新排列目标列。附件列表和数量直接查询元数据，不进入任务的编辑版本。

`tasks.created_by` 记录创建人并引用 `users.id`，删除账号时该值置空。创建人索引为 `(project_id,created_by)`，用于任务权限查询。两个排期日期均有值时，数据库约束校验计划开始日早于或等于截止日。评论与任务编辑分别保存，评论计数按任务查询。

## 初始化和迁移

- `docker/init-db.sh` 只在 PostgreSQL 数据目录为空时运行。运维角色 `taskflow_admin` 创建非超级用户 `taskflow`，并让它拥有应用数据库。两种凭据分开配置。
- [`001_initial.sql`](../migrations/001_initial.sql) 建立业务表、约束和索引。应用启动时拿 PostgreSQL 事务级 advisory lock，按文件名顺序应用未执行的迁移；执行结果和版本记录一起提交。
- [`002_task_schedule_and_comments.sql`](../migrations/002_task_schedule_and_comments.sql) 加入允许为空的任务计划开始日、日期顺序检查，以及评论表和分页索引。已有任务通过原有截止日显示，评论初始为空。
- [`003_task_visibility_and_project_roles.sql`](../migrations/003_task_visibility_and_project_roles.sql) 增加任务创建人和管理员角色。已有任务的创建人保留为空，访问依据为项目所有者身份和现有任务指派。
- [`004_notifications_and_task_activity.sql`](../migrations/004_notifications_and_task_activity.sql) 增加评论提及、站内通知与任务操作记录。旧任务、评论和文件可照常使用，新表从空记录开始。
- [`005_deadline_reminders_and_task_templates.sql`](../migrations/005_deadline_reminders_and_task_templates.sql) 增加到期通知类型、提醒去重索引、任务截止日期索引和个人模板表。历史通知的 `reminder_due_date` 为 `null`。
- 每次模式变化新建递增编号迁移。先在干净数据库和已有数据副本分别验证，更新上面的表说明、接口字段和受影响的测试。
- 数据库外键可以删除附件元数据；未来若增加任务或项目的硬删除，需与附件文件的清理策略一起实现。当前任务操作使用可恢复的归档。
