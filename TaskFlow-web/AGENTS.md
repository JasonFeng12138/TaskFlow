# Web maintenance

请同时遵循上一级的 [AGENTS.md](../AGENTS.md)。

- `services/api.ts` 和 `types.ts` 与 [后端 API 文档](../backend/docs/api.md) 保持一致，接口改动与服务端和前端同时提交。
- 协作数据从 `/api/workspace` 读取。写入成功后刷新工作台；提交任务变更时带上当前版本。成员权限由服务端校验。
- 未读通知数随工作台同步。任务详情中的评论、操作记录，以及通知列表从各自的分页接口加载。
- 新目录若进入 Docker 构建，要同步根目录 `.dockerignore`。入口、代理、构建和发布方式改动要更新 [README](README.md)。
- 新增界面文字时，在 `contexts/translations.ts` 同步维护英语、简体中文和繁体中文，包括输入提示、确认按钮、无障碍说明和 API 错误提示。验收时切换语言并刷新，核对各界面的文案与语言偏好。
- 界面使用 `styles.css` 的公共字号、表面、按钮和表单样式。标签、优先级和状态颜色由 `contexts/presentation.ts` 统一分配。涉及这些规则的结构改动同步更新[界面规范](docs/ui-design.md)。
- 提交前运行 `npm exec tsc -- --noEmit`、`npm run build`，并在两个浏览器会话中验证受改动影响的协作流程。
