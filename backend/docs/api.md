# TaskFlow API

页面与 API 使用同一个源。以下路径都以 `/api` 开头。附件上传使用 multipart，预览和下载的成功响应为文件流，其余数据请求和响应使用 JSON。发送 JSON 请求时设置 `Content-Type: application/json`。登录和注册设置 `taskflow_session` Cookie，后续请求保留该 Cookie。

## 路由

| 方法与路径 | 请求 | 成功 | 访问 |
| --- | --- | --- | --- |
| `GET /api/health` | — | `200 {status:"ok"}`，数据库不可用时为 `503` | 公共 |
| `GET /api/auth/config` | — | `200 {allowSignup:boolean}` | 公共 |
| `POST /api/auth/register` | `{name,email,password}` | `201 User` 和会话 Cookie | 开放注册时 |
| `POST /api/auth/login` | `{email,password}` | `200 User` 和会话 Cookie | 公共 |
| `POST /api/auth/logout` | — | `204`，撤销会话并清除 Cookie | 公共，使用当前会话 |
| `GET /api/workspace` | — | `200 Workspace` | 已登录 |
| `GET /api/notifications` | 可选 `before`（通知 UUID）及 `unreadOnly`（`true` 或 `false`，默认 `false`） | `200 NotificationPage` | 通知接收人，当前有任务权限 |
| `POST /api/notifications/read-all` | — | `204`，批量标记为已读 | 当前登录人有权访问的未读通知 |
| `POST /api/notifications/{notificationId}/read` | — | `204`，重复请求保留首次已读时间 | 通知接收人，当前有任务权限 |
| `GET /api/task-templates` | — | `200 TaskTemplate[]`，按标题排序 | 当前登录人的个人模板 |
| `POST /api/task-templates` | `{title,description,priority,tags,checklist}` | `201 TaskTemplate`，同名返回 `409 TEMPLATE_EXISTS` | 当前登录人 |
| `DELETE /api/task-templates/{templateId}` | — | `204`，找不到自己的模板时为 `404` | 模板所有者 |
| `POST /api/projects` | `{name,description?}` | `201 Project` | 已登录 |
| `PATCH /api/projects/{projectId}` | `{name?,description?}`，至少一项 | `200 Project` | 所有者 |
| `GET /api/projects/{projectId}/reports/weekly` | `start`、`end` 为必填的 `YYYY-MM-DD`，可选 `lang`（`zh-CN`、`zh-TW`、`en`） | `200` CSV 附件 | 所有者 |
| `POST /api/projects/{projectId}/members` | `{email}` | `201 ProjectMember` | 所有者 |
| `PATCH /api/projects/{projectId}/members/{userId}` | `{role}`，`MANAGER` 或 `MEMBER` | `200 ProjectMember` | 所有者、管理员，可调整其他非所有者成员 |
| `DELETE /api/projects/{projectId}/members/{userId}` | — | `204` | 所有者 |
| `POST /api/projects/{projectId}/tasks` | `TaskFields`，必须有 `title` | `201 Task` | 项目成员 |
| `PATCH /api/projects/{projectId}/tasks/{taskId}` | `{version,...TaskPatch}`，至少一项改动 | `200 Task`，变更后失去该任务权限时为 `204` | 有任务权限的成员 |
| `GET /api/projects/{projectId}/tasks/{taskId}/comments` | 可选查询参数 `before`（评论 UUID） | `200 CommentPage` | 有任务权限的成员 |
| `POST /api/projects/{projectId}/tasks/{taskId}/comments` | `{body,mentionedUserIds?}`，正文去除首尾空白后为 1 到 4000 字符，提及列表最多 50 个 UUID | `201 TaskComment` | 有任务权限的成员，任务未归档 |
| `GET /api/projects/{projectId}/tasks/{taskId}/activity` | 可选 `before`（操作记录 UUID） | `200 TaskActivityPage` | 有任务权限的成员 |
| `GET /api/projects/{projectId}/tasks/{taskId}/attachments` | — | `200 Attachment[]` | 有任务权限的成员 |
| `POST /api/projects/{projectId}/tasks/{taskId}/attachments` | `multipart/form-data`，单个 `file` | `201 Attachment` | 有任务权限的成员，任务未归档 |
| `GET /api/projects/{projectId}/tasks/{taskId}/attachments/{attachmentId}/download` | — | `200` 文件流，带 `Content-Disposition: attachment` | 有任务权限的成员 |
| `GET /api/projects/{projectId}/tasks/{taskId}/attachments/{attachmentId}/preview` | 可选 `Range` 请求头 | `200` 或 `206` 文件流，带 `Content-Disposition: inline` | 有任务权限的成员 |

项目、用户、任务和附件路径参数均为 UUID。邮箱统一转小写；注册密码长度为 12 到 128 个字符，姓名为 1 到 80 个字符。项目名称最多 100 字符，描述最多 2000 字符。成员必须先注册，所有者不能被移除。

项目所有者可以访问全部任务。管理员和普通成员凭任务创建人或当前执行人身份访问任务，并须保留项目成员资格。角色调整由项目所有者或管理员执行，目标为其他现有成员。任务和附件无访问权限时返回 `404`。

## 响应对象

- `User` 包含 `id`、`email`、`name`、`initials`、`color`。`ProjectMember` 额外包含 `role`，值为 `OWNER`、`MANAGER` 或 `MEMBER`。
- `Project` 包含 `id`、`name`、`description` 和调用者在该项目的 `role`。
- `Workspace` 包含 `currentUser: User`、`users: Record<用户ID, User>`、`projects: Project[]`、`membersByProject: Record<项目ID, ProjectMember[]>`、`tasks: Task[]` 及 `unreadNotifications: number`。任务包含当前用户有权访问的活跃与归档记录，未读数只统计仍有任务权限的通知。
- `Attachment` 包含 `id`、`name`、`size`（字节）、`createdAt` 和 `previewKind`。`previewKind` 根据扩展名和大小计算，值为 `image`、`pdf`、`text`、`audio`、`video`、`docx`、`xlsx`、`pptx` 或 `null`。存储键和宿主机路径留在服务端。
- `Task` 包含 `id`、`projectId`、`createdById`、下面的可编辑字段及 `status`、`position`、`version`、`progress`、`completed`、`isDeleted`、`isReopened`、`attachmentCount`、`commentCount`，以及 `createdAt`、`startedAt`、`completedAt`、`reopenedAt`、`lastCompletedAt`。`createdById` 由服务端根据当前登录人记录，历史无归属记录时为 `null`。`position` 是调用者可见任务在同项目、状态及归档分组中的顺序，从零开始。可选时间点返回 `null`，存在时以 ISO 8601 表示。`commentCount` 为任务的评论总数。
- `TaskComment` 包含 `id`、`authorId`、`authorName`、纯文本 `body`、`mentions: {id,name}[]` 和 ISO 8601 `createdAt`。作者记录不存在时作者字段为 `null`，没有提及的评论返回空数组。
- `CommentPage` 包含 `items: TaskComment[]` 和 `nextBefore: string | null`。每页最多 30 条，页内按时间和 ID 升序返回。默认取最新一页，使用 `nextBefore` 继续请求更早的评论。
- `NotificationPage` 与 `TaskActivityPage` 均返回 `{items,nextBefore}`，每页最多 30 条，按时间和 ID 降序。默认取最新一页，使用 `nextBefore` 获取更早的记录。
- 通知包含 `id`、`kind`（`ASSIGNMENT`、`MENTION`、`DUE_SOON`、`OVERDUE`）、`projectId`、`projectName`、`taskId`、`taskTitle`、可空 `actorName`、`createdAt`、可空 `readAt` 和 `reminderDueDate`。提醒的 `reminderDueDate` 是生成时的截止日（`YYYY-MM-DD`），其他通知返回 `null`。项目和任务名称为当前值。
- `TaskTemplate` 包含 `id`、`title`、`description`、`priority`、`tags` 和 `checklist`。标题、描述、优先级和标签沿用任务字段校验。模板的检查项是最多 100 条各 1 到 240 字符的字符串。标题去除首尾空白后在本人模板中忽略大小写唯一。
- 任务操作记录包含 `id`、可空 `actorName`、`createdAt` 与 `changes`。每个改动字段为 `{from,to}`，字段支持 `assignees`（`{id,name}[]`）、`dueDate`（日期字符串或 `null`）、`status`（任务状态枚举）及 `archived`（布尔值）。

### TaskFields

| 字段 | 类型和规则 |
| --- | --- |
| `title` | 去除两端空白后 1 到 240 字符 |
| `description` | 字符串，最多 20000 字符 |
| `priority` | `LOW`、`MEDIUM`、`HIGH`，新建默认 `MEDIUM` |
| `tags` | 标签名数组，最多 20 项，每项最多 40 字符，保存时转大写去重 |
| `dueDate` | `YYYY-MM-DD` 或 `null` |
| `plannedStartDate` | `YYYY-MM-DD` 或 `null`，与 `dueDate` 同时存在时须早于或等于截止日 |
| `checklist` | 最多 100 项，元素为 `{id,title,isCompleted}`。`id` 为不超过 100 字符的唯一字符串；标题 1 到 240 字符。新建时统一为未勾选 |
| `assigneeIds` | 最多 50 个项目成员 UUID，保存时去重 |

`TaskPatch` 可修改上述字段，并支持 `status`（`TODO`、`IN_PROGRESS`、`COMPLETED`）、`beforeTaskId`（放在同目标列指定任务之前，`null` 表示列尾）、`isDeleted`（`true` 归档，`false` 恢复）。状态与清单通过不同请求修改。恢复归档时仅提交 `{version,isDeleted:false}`。`version` 必须等于当前任务版本。

```json
{
  "version": 2,
  "status": "IN_PROGRESS",
  "beforeTaskId": null
}
```

移动后返回新版本。提交陈旧版本或陈旧拖拽目标时，先重新获取工作台再决定如何应用修改。已启动的任务不能移回待办。显式重开已完成任务会重置清单，清单操作导致重开时保留其它项的勾选状态。

拖拽目标须为调用者可见的同列任务。仅因被指派而有权操作的成员取消自己的指派时，变更成功返回 `204`，后续工作台同步移除该任务。

两个排期字段都允许为空。更新单个日期时，接口将新值与任务中另一个已保存日期合并校验。可以在同一个 PATCH 中调整两个日期。`startedAt` 记录任务实际开始的时间。

### 任务链接和评论权限

网页使用 `/?project={projectId}&task={taskId}` 打开任务。登录后从授权工作台匹配相同项目和任务。可访问的归档任务可读取既有评论，恢复任务后可继续发表评论。发表评论不递增任务版本。

评论提及通过 `mentionedUserIds` 指定，正文始终是纯文本。重复 ID 合并。被提及者必须是当前有任务权限的其他项目成员，否则请求返回 `400 INVALID_MENTION`，且整条评论不保存。

### 通知和操作记录

新建任务或调整负责人时，仅为实际新增且不是操作者的负责人生成分派通知。有效的评论提及向对应成员发通知。列表、工作台未读数和标记已读均按当前任务权限过滤，标记其他用户的通知或已失去任务权限的通知返回 `404`。

未读筛选在分页前执行。用于翻页的通知被标记为已读后，只要仍有任务权限，就可以继续作为游标。全部标为已读跨项目、跨分页处理当前用户有任务权限的未读通知，保留已有已读时间及本次处理开始后生成的通知。

操作记录反映截止日、负责人、状态和归档的实际改动，包含建任务时设置的截止日和负责人，以及移除项目成员导致的负责人变更。读权限与任务一致，归档任务也可查看已有记录。

应用在截止日前一天以及首次发现任务逾期时向当前负责人发站内提醒。未完成、未归档、有截止日且有负责人的任务参与检查。同一任务、负责人、截止日和提醒类型只生成一条通知。提醒与其他通知共用列表、已读和任务访问权限。

### 个人任务模板

模板按账号保存，可在不同项目中新建任务时套用。应用模板只填充本地任务草稿的标题、描述、优先级、标签和检查清单。提交任务仍调用现有创建接口，检查项使用新的 ID 且初始未完成。

### 项目周报导出

起始日和结束日均包含在范围内，起始日须早于或等于结束日，无效区间返回 `400 INVALID_INPUT`。日期边界和当前日期使用 `REMINDER_TIME_ZONE`。默认列名和任务状态为简体中文，`lang` 只改变列名、分类、状态与优先级文案。

- 已完成任务按当前完成日期筛选。
- 进行中任务的开始日须不晚于区间结束日，逾期任务的创建日和截止日须不晚于区间结束日，且截止日早于今天。两类任务按导出时的当前状态计算，包含往期未结任务。进行中同时符合逾期条件时只列为逾期。
- 排除归档任务。CSV 包含项目、周报分类、任务标题、负责人、当前状态、优先级、计划开始日、截止日期和完成日期。返回 UTF-8 BOM 和附件文件名 `taskflow-weekly-<start>_<end>.csv`，无任务时保留表头。

### 附件预览

预览与下载都校验项目成员身份、任务访问权限和附件归属。预览支持下列扩展名，大小按原文件字节数计算。预览响应不缓存，并限制为同源资源使用。

| 类别 | 扩展名 | 预览上限 |
| --- | --- | --- |
| 图片 | JPG、JPEG、PNG、GIF、WebP、AVIF、BMP、ICO | 32 MiB |
| PDF | PDF | 32 MiB |
| 文本 | TXT、MD、MARKDOWN、LOG、CSV、TSV、JSON、XML、YAML、YML、INI | 1 MiB |
| 音频 | MP3、WAV、M4A、AAC、OGG、OGA、OPUS、FLAC | 上传上限，支持分段读取 |
| 视频 | MP4、M4V、WebM、MOV | 上传上限，支持分段读取 |
| Office | DOCX、XLSX、PPTX | 8 MiB |

文本按 `text/plain` 返回原始字节。Office 以 `application/octet-stream` 返回，并由前端解析。媒体能否播放取决于浏览器支持的编解码器。格式、大小或内容无法预览时仍可下载原件。

## 错误

API 错误格式为 `{"error":{"code":"ERROR_CODE","message":"..."}}`，健康检查的 `503` 除外。

| 状态 | 典型代码 |
| --- | --- |
| `400` | `INVALID_INPUT`、`INVALID_REQUEST`、`INVALID_ASSIGNEE`、`INVALID_MENTION`、`INVALID_TRANSITION`、`INVALID_SCHEDULE`、`OWNER_IMMUTABLE`、`OWNER_ROLE_IMMUTABLE`、`FILE_REQUIRED`、`INVALID_UPLOAD` |
| `401` | `AUTH_REQUIRED`、`INVALID_CREDENTIALS` |
| `403` | `OWNER_REQUIRED`、`MANAGER_REQUIRED`、`ROLE_SELF_CHANGE`、`SIGNUP_DISABLED`、`ORIGIN_DENIED` |
| `404` | `NOT_FOUND`（含无权限的项目或任务访问）、`ACCOUNT_NOT_FOUND`、`FILE_MISSING` |
| `409` | `EMAIL_EXISTS`、`ALREADY_MEMBER`、`VERSION_CONFLICT`、`STALE_POSITION`、`TASK_ARCHIVED`、`TEMPLATE_EXISTS` |
| `413` | `FILE_TOO_LARGE` 或 `INVALID_REQUEST` |
| `415` | `PREVIEW_UNAVAILABLE` |
| `416` | `INVALID_RANGE`（预览请求的字节范围超出文件） |
| `429` | `RATE_LIMIT` |
| `500` | `INTERNAL` |

## 运行参数

JSON 请求上限为 512 KiB。单个附件默认上限为 20 MiB，部署可通过 `MAX_UPLOAD_BYTES` 调整。归档任务可预览和下载现有文件，恢复后可以继续上传。接口行为、数据库模式及部署配置变更时，随代码更新本文件、[数据库文档](database.md)和[部署说明](../README.md)。
