# TaskFlow 后端

Express 提供 JSON API 和编译后的 React 站点。Docker Compose 运行一个应用容器及一个 PostgreSQL 17 容器。附件正文在服务器文件系统，数据库记录附件归属、原文件名、大小和存储键。

## 本地启动

需要 Docker Engine 或 Docker Desktop 及 Docker Compose v2。请在工作区的后端目录运行以下命令。

```bash
umask 077
mkdir -p storage
chmod 700 storage
[ -e .env ] || cp .env.example .env
```

在 `.env` 中填入两个不同的数据库密码，可分别运行 `openssl rand -hex 24` 生成。让 `APP_UID` 和 `APP_GID` 对应实际拥有附件目录的用户，分别用 `id -u` 和 `id -g` 查询。将已有的 `.env` 和数据库密码留给对应的 PostgreSQL 卷使用。

```bash
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:8080/api/health
```

访问 `http://127.0.0.1:8080/`。两位成员各自注册后，由项目所有者创建项目，在「项目成员」中按邮箱加入另一位成员。默认是空工作台，部署不会导入旧的演示数据。镜像需从保留 `backend/` 和 `TaskFlow-web/` 两个目录的工作区构建。

## 配置

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `POSTGRES_ADMIN_PASSWORD` | 必填 | PostgreSQL 初始化和运维账号密码，仅数据库服务接收 |
| `POSTGRES_PASSWORD` | 必填 | 应用数据库角色密码 |
| `APP_PORT` / `BIND_HOST` | `8080` / `127.0.0.1` | 主机发布端口和绑定地址 |
| `APP_UID` / `APP_GID` | `1000` / `1000` | 应用容器的非 root UID 和 GID，须能写入附件目录 |
| `ATTACHMENTS_HOST_PATH` | `./storage` | Docker 主机上的附件目录。可设置为已创建的绝对路径 |
| `MAX_UPLOAD_BYTES` | `20971520` | 单个文件上限，20 MiB |
| `ALLOW_SIGNUP` | `true` | 是否开放网站注册 |
| `COOKIE_SECURE` | `false` | HTTPS 部署设为 `true` |
| `APP_ORIGIN` | 空 | HTTPS 反向代理场景填站点正式源，例如 `https://tasks.example.com`，不带末尾斜杠 |
| `REMINDER_TIME_ZONE` | `Asia/Shanghai` | 到期提醒和项目周报使用的 IANA 时区，应用启动时校验 |

团队部署时，通过 HTTPS 反向代理访问应用并保持 API 与页面同源，代理上传上限需容纳文件及 multipart 开销。公司内网或服务器目录由部署者提供时，把 `ATTACHMENTS_HOST_PATH` 改成目标绝对路径，预先创建并配置目录权限。默认只在本机回环地址发布应用端口，数据库由容器内部网络访问。

关闭自助注册后，运维可以交互创建账号。输入的密码通过标准输入传给容器。

```bash
python3 -c 'import getpass,json,sys; print("Name:",file=sys.stderr); name=input(); print("Email:",file=sys.stderr); email=input(); print(json.dumps({"name":name,"email":email,"password":getpass.getpass()}))' \
  | docker compose exec -T app node src/create-user.js
```

## 数据、日志和升级

- `docker compose logs -f app postgres` 查看日志。`docker compose stop` 停用服务，保留 PostgreSQL 卷和附件目录。
- PostgreSQL 初始化脚本只在空卷执行。现有卷的密码轮换需要在 PostgreSQL 中修改相应角色密码，再更新 `.env` 并重新创建相应容器。
- 发版先备份。停止应用写入，使用 `docker compose exec -T postgres pg_dump -U taskflow_admin -Fc taskflow > /path/to/private/backups/taskflow.dump` 导出数据库，并存档同一时点的附件目录；完成后再启动应用。
- 恢复时先在独立环境初始化 PostgreSQL 和角色，在启动应用前将同一备份的数据库及附件目录恢复到该环境并验证下载。数据库、附件与恢复结果应保存在受限位置。详见[系统设计](docs/design.md)。
- 新版本启动会自动应用增量迁移。回滚先检查新旧版本的模式兼容性；涉及破坏性变化时按备份恢复流程处理。
- 迁移 `003_task_visibility_and_project_roles.sql` 后，普通成员与管理员只接收自己创建或负责的任务。升级前缺少创建人记录的任务按现有指派授权，由项目所有者查看和调整指派。
- 迁移 `004_notifications_and_task_activity.sql` 后，新的分派和评论提及生成站内通知，任务变更开始记录。旧任务和评论可继续使用，历史通知和操作不补录。
- 迁移 `005_deadline_reminders_and_task_templates.sql` 后，可保存个人任务模板。应用启动后检查现有任务是否达到临期或逾期条件，提醒按任务、负责人、截止日和类型去重。

## 验证

运行 `docker compose config --quiet` 检查配置，`docker compose up -d --build --wait` 检查容器构建与健康状态。接口集成测试写入账号、项目和文件，请使用独立的 Compose 项目名、不同端口和附件目录。打开测试实例的注册功能。

```bash
export APP_PORT=18080
export ATTACHMENTS_HOST_PATH="$(mktemp -d)"
docker compose -p taskflow-test up -d --build --wait
TEST_BASE_URL=http://127.0.0.1:18080 npm test
docker compose -p taskflow-test down
unset APP_PORT ATTACHMENTS_HOST_PATH
```

未设置 `TEST_BASE_URL` 时，集成测试跳过。测试覆盖账号会话、角色委派、同项目内任务隔离、任务状态与冲突、日期范围校验、评论权限及分页、操作记录、未读筛选与批量已读，以及附件上传下载、预览权限和分段读取。

相关文档包括[接口](docs/api.md) · [系统设计](docs/design.md) · [数据库](docs/database.md) · [维护说明](AGENTS.md)。
