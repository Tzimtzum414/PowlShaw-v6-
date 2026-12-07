# Core：P2 返工本地双门禁通过，待 UI/云联验

- `feat/core`（Core 工作树）；基线 `4531ca8`，本轮返工 `9434f49c2e80bdd134fac8f722420492e73a0897`。仅本地收尾，未合并、未推送、未部署。
- 锁定用例相对 `3a65c45c00765ee25db7864e0f18b7beb401e33d` 零差异。按序 `pnpm verify` 通过（34 文件、919 条；5 个迁移、50 表、FTS5 正常、0 FK 违规、完整性正常），`pnpm build` 通过（Next 16.4.6 / Turbopack、CSP 检查）。
- **本地已清零**：返修单 3 项 P1（发布/撤回事务入队、缓存队列确认与独立排空、旧编译 CSS 沙盒复验）及复核发现的账号停用残留路径。**未放行**：UI 侧画布 containment、D22 首字节/13 平面集成证据、旧产物盘点、远端 Turso/Fluid Compute 多实例与部署侧调度实跑。本地测试不代表 UI 或云验收通过。

## 本轮实现要点

- **发布/撤回原子登记**：`publishIntoDatabase` 在业务事务内 `DELETE work_drafts` 后调用 `queueWorkWriteTagsInTransaction`；`withdrawWork` 在事务内读取署名并登记。容量/登记失败回滚并返回 `503`（`pending_tags_capacity` / `pending_tags_registration_failed`），路由响应由 `privateJsonHeaders` 强制 `private, no-store`。成功返回的 `cacheTags` 来自同一事务快照。
- **两阶段排空，但不虚构 ack**：`cache.pending_tags_dispatched` 记录 `{generation, at}`；首次排空只 dispatch 并保留登记，30 秒后同代次再次 dispatch 才 CAS 清队列。`DrainResult` 暴露 `dispatched/deferred/failed/remaining`；`.github/workflows/cache-drain.yml` 每 5 分钟 `POST /api/internal/revalidate`（空 body、`REVALIDATE_SECRET`），队列超过 1500 或响应非法时 job 失败。平台公开 API 无法等待共享缓存后端确认，确认提交与平台 flush 之间崩溃仍有丢失窗口；硬保证需外部 purge ack。workflow 依赖 secrets，GitHub schedule 长期无活动可能停用，需 runbook 监控。
- **旧编译 CSS fail-closed**：`sanitizeCompiledCss` 复用现行策略逐条复验选择器、声明、at-rule、url、filter、阴影、keyframes 与冻结块；无作品上下文、超预算、解析失败或任一违规整表返回空串。编译产物预算为 raw 上限的 8 倍（524,288B，`maxBytes` 可收紧），并前置 `.work-skin-canvas{overflow:clip;contain:layout paint}`；`progid`/`-ms-filter` 旧内核外链被拒，规则内嵌套 `@supports` 在编译期剥离。
- **停用账号**：`updateUserStatus` 降级作品时用 `RETURNING slug` 收集 `work:<slug>` 与 `author:<slug>`，在同一事务登记 `cache.pending_tags`；路由容量失败返回私有 `503`，成功后触发排空。
- **下架/认领**：保留事务内登记，但不再在一次同步 `revalidateTag` 后确认删除；统一交给两阶段排空。

## Core 接口指针（不构成 UI 放行）

| 用途 | 接口 |
| --- | --- |
| 阅读与预览 | [loadWorkReadingView](../../apps/web/src/server/works/reading.ts#L432) / [loadWorkPreview](../../apps/web/src/server/works/preview.ts#L47)：按稳定 slug 返回有权限的 DTO 或 `null`；`GET /api/works/[slug]/preview`。已编译 CSS 经策略复验与 containment 前置，原始源码受独立权限门控。 |
| 私有阅读状态 | [loadPrivateWorkViewerState](../../apps/web/src/server/works/viewer-state.ts#L117)，`GET /api/private/work-state/[slug]`，私有、不缓存；气泡数组目前为空。公开页面不得把此结果或会话混入公共缓存。 |
| 公开笔名与认领 | [loadAuthorProfile](../../apps/web/src/server/auth/author-profile.ts#L218) 以 slug 读取公开 DTO；`GET /api/private/author-ownership/[slug]`；`GET/POST /api/desk/claims`、`POST /api/admin/claims/[id]`。审批事务异常返回私有 `503`；作者页实际缓存失效仍待 13 平面联验。 |
| 编辑、发布、撤回及下架 | [saveWorkDraft](../../apps/web/src/server/works/drafts.ts#L199)、[publishWork](../../apps/web/src/server/works/publish.ts#L700)、[withdrawWork](../../apps/web/src/server/works/withdraw.ts#L157)；`POST /api/desk/works/[id]/{draft,publish,withdraw}`。D22 管理入口 `POST /api/admin/works/[slug]/take-down` 调用 [takeDownWork](../../apps/web/src/server/works/takedown.ts#L172)；下架只收窄可读作品及公开关联数据，在事务内登记标签。 |
| 标记及评论 | `POST /api/works/[slug]/{mark,comments}`、`DELETE /api/works/[slug]/comments/[commentId]`；提交身份与私有状态由服务端验库。 |
| 会话与管理 | `POST /api/auth/{login,register,logout,change-password,reset-password}`；`POST /api/admin/invites`、`POST /api/admin/users/[id]/{status,reset-code}`。 |

## 未放行项与归属

1. **UI-owned P0（不得由 Core 修）**：`apps/web/src/styles/globals.css` 的 `.work-skin-canvas` 仍缺 `overflow: clip; contain: layout paint`。Core 读路径已为编译产物前置同一规则，但基础画布规则仍应由 UI 工作树补齐；补齐前不宣称视觉层 containment 完成。
2. **P1-2 平台边界**：两阶段排空是“至少一次 dispatch + 延迟同代次复派发”，不是共享缓存后端确认；崩溃窗口、远端 Turso 并发、Fluid Compute 多实例与 workflow 实跑均未验证。
3. **D22 首字节 / 13 平面**：本地已补下架后作者页问答不再返回的回归；正文/媒体首字节、活动揭面释放、检索/OG/RSS/信箱/HTML-RSC-DOM 的真实消费者失效需接 P4 后逐面验收。活动票数表按 D73 休眠，当前无活跃写入器，不视为可验收项。
4. **旧编译产物**：未盘点生产是否存在旧版本；读侧对无法验证的产物 fail-closed 返回空 CSS，属安全降级而非内容兼容确认。

## 数据状态

- [身份/笔名表](../../packages/db/src/schema/identity.ts#L5-L116)、[作品/分章/署名/修订表](../../packages/db/src/schema/works.ts#L9-L151)和[迁移入口](../../packages/db/src/migrate.ts)无迁移改动；UI 不直接读库。D73 休眠表未接入，未建 Lore 路由。
- Core `local.db` 未迁移或播种；门禁 50 表来自隔离临时库；未接触生产，未验证远端 Turso 或 Fluid Compute。
