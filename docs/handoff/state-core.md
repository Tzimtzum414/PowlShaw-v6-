# Core：P2 本地双门禁通过，终审未封板

- `feat/core`（Core 工作树）；Flash 代码 `082f224`、[交接](./relay-flash-to-sol.md) `9281463`，Sol 本轮代码 `4531ca854643870e48a256c834e9d29fafc73c2b`。仅本地收尾，未合并、未推送、未部署。
- [独立 P2 用例](../../tests/sol-redteam/p2.redteam.test.ts) 16/16 通过；相对锁定 `3a65c45c00765ee25db7864e0f18b7beb401e33d`，用例与夹具零差异。按序 `pnpm verify` 通过（34 文件、871 条；5 个迁移、50 表、FTS5 正常、0 FK 违规、完整性正常），`pnpm build` 通过（Next 16.4.6 / Turbopack、CSP 检查）。
- **未放行**：发布/撤回事务入队、共享缓存确认与独立排空、旧编译 CSS 的沙盒复验仍待修；D22 首字节及 13 平面仍缺集成证据。先由 `ds4.1flash` 处理[返工单](./sol-rework-ticket.md)，再交 Sol 复审；本地测试不代表 UI 或云验收通过。

## Core 接口指针（不构成 UI 放行）

| 用途 | 接口 |
| --- | --- |
| 阅读与预览 | [loadWorkReadingView](../../apps/web/src/server/works/reading.ts#L432-L436) / [loadWorkPreview](../../apps/web/src/server/works/preview.ts#L47-L51)：按稳定 slug 返回有权限的 DTO 或 `null`；`GET /api/works/[slug]/preview`。已编译 CSS 经清洗，原始源码受独立权限门控。 |
| 私有阅读状态 | [loadPrivateWorkViewerState](../../apps/web/src/server/works/viewer-state.ts#L117-L145)，`GET /api/private/work-state/[slug]`，私有、不缓存；气泡数组目前为空。公开页面不得把此结果或会话混入公共缓存。 |
| 公开笔名与认领 | [loadAuthorProfile](../../apps/web/src/server/auth/author-profile.ts#L218-L221) 以 slug 读取公开 DTO；`GET /api/private/author-ownership/[slug]` 按需查私有所有权，`GET/POST /api/desk/claims`、`POST /api/admin/claims/[id]`。审批事务异常返回私有 `503`；作者页实际缓存失效仍待联验。 |
| 编辑、发布、撤回及下架 | [saveWorkDraft](../../apps/web/src/server/works/drafts.ts#L199)、[publishWork](../../apps/web/src/server/works/publish.ts#L702)、[withdrawWork](../../apps/web/src/server/works/withdraw.ts#L156)；`POST /api/desk/works/[id]/{draft,publish,withdraw}`。D22 管理入口 `POST /api/admin/works/[slug]/take-down` 调用 [takeDownWork](../../apps/web/src/server/works/takedown.ts#L175-L191)；下架只收窄可读作品及公开关联数据，在事务内登记标签，不代表全链路已放行。 |
| 标记及评论 | `POST /api/works/[slug]/{mark,comments}`、`DELETE /api/works/[slug]/comments/[commentId]`；提交身份与私有状态由服务端验库。 |
| 会话与管理 | `POST /api/auth/{login,register,logout,change-password,reset-password}`；`POST /api/admin/invites`、`POST /api/admin/users/[id]/{status,reset-code}`。 |

## 数据状态

- [身份/笔名表](../../packages/db/src/schema/identity.ts#L5-L116)、[作品/分章/署名/修订表](../../packages/db/src/schema/works.ts#L9-L151)和[迁移入口](../../packages/db/src/migrate.ts)无本轮改动；UI 不直接读库。D73 休眠表未接入，未建 Lore 路由。
- Core [local.db](../../.local-data/local.db)只读核验为 4096 字节、0 表，`works` 与 `media_assets` 不存在；未迁移或播种。门禁 50 表来自隔离临时库；未接触生产，未验证远端 Turso 或 Fluid Compute。
