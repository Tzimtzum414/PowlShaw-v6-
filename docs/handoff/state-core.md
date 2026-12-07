# Core：P2 Sol 防御回归通过，终审未封板

- `feat/core`（Core 工作树）；Flash 基线 `34f90ea`。本页所在提交是本地返工交接，不是封板；未合并、未推送、未部署。请先由 `ds4.1flash` 按[返工单](./sol-rework-ticket.md)修正，再交 Sol 执行 `ff-review` 与 `ff-update`。
- [独立 P2 用例](../../tests/sol-redteam/p2.redteam.test.ts)初锁 `6b2cb9c`；只修正并发夹具的类型兼容性，未改断言，以 `3a65c45c00765ee25db7864e0f18b7beb401e33d` 重新锁定。两次在未修业务基线上均为 13 通过、3 失败；点修后 16/16 通过，相对兼容锁定提交无测试或夹具差异。
- `pnpm verify` 通过：33 个文件、840 条测试；临时库应用 5 个迁移，50 表、FTS5 正常、0 FK 违规、完整性正常。`pnpm build` 通过（Turbopack 16.4.6）。本地门禁不替代 13 平面端到端验收；不以此放行合并或部署。

## Core 接口指针（不构成 UI 放行）

| 用途 | 接口 |
| --- | --- |
| 阅读和预览 | [loadWorkReadingView](../../apps/web/src/server/works/reading.ts#L431-L434) / [loadWorkPreview](../../apps/web/src/server/works/preview.ts#L47-L51)，按稳定 slug 返回 DTO 或 `null`；`GET /api/works/[slug]/preview`。阅读 CSS 边界待返工。 |
| 私有阅读状态 | [loadPrivateWorkViewerState](../../apps/web/src/server/works/viewer-state.ts#L117-L145)，`GET /api/private/work-state/[slug]`，私有、不缓存；气泡数组目前为空。公开页不得把此结果或会话混入缓存。 |
| 公开笔名与认领 | [loadAuthorProfile](../../apps/web/src/server/auth/author-profile.ts#L218-L221) 以 slug 读取公开 DTO；`GET /api/private/author-ownership/[slug]` 仅按需查私有所有权，`GET/POST /api/desk/claims`、`POST /api/admin/claims/[id]`。认领缓存失效仍待返工。 |
| 编辑、发布与撤回 | [saveWorkDraft](../../apps/web/src/server/works/drafts.ts#L199)、[publishWork](../../apps/web/src/server/works/publish.ts#L698-L701)；`POST /api/desk/works/[id]/{draft,publish,withdraw}`。D22 管理路径 `POST /api/admin/works/[slug]/take-down`，待返工完结才可放行。 |
| 标记及评论 | `POST /api/works/[slug]/{mark,comments}`、`DELETE /api/works/[slug]/comments/[commentId]`；提交身份与私有状态必须经服务端鉴权。 |
| 会话与管理 | `POST /api/auth/{login,register,logout,change-password,reset-password}`；`POST /api/admin/invites`、`POST /api/admin/users/[id]/{status,reset-code}`。 |

## 数据状态

- [Schema](../../packages/db/src/schema/index.ts)与[迁移入口](../../packages/db/src/migrate.ts)无本轮改动；P2 消费身份、笔名认领、作品/章节/署名/修订、标记和评论表，UI 不直接读库。D73 不接休眠表，也不建 `/api/media/lore/*`。
- 本轮只读查看 Core [local.db](../../.local-data/local.db)：4096 字节、0 表，`works` 与 `media_assets` 不存在；未迁移或播种。门禁的 50 表来自独立临时库。P1 隔离云验收保存在 Git 历史 `34f90ea:docs/handoff/state-core.md`，不是本轮 P2 证据；未接触生产。
