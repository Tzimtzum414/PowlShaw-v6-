# Core：P2 本地复核完成，未封板

- `feat/core`：Flash 返修 `9434f49c2e80bdd134fac8f722420492e73a0897`，复核基线 `695e23d`；Sol 点修 `f2e2a8ef9c3213236c45a1c5adbea6028484c632`（D22）、`86d3ba1255d413f5e0c1613d792c1aa58e13c788`（D75，最新代码）。未合并、推送或部署。
- 锁定用例及夹具相对 `3a65c45c00765ee25db7864e0f18b7beb401e33d` 零差异；`pnpm verify` 34 文件／919 例、5 迁移／50 表、FTS5 正常、0 FK 违规，`pnpm build`（Next 16.4.6／Turbopack 与 CSP）通过。账号停用和 CSS 编译→读取另做了隔离正向检查。
- `ff-review` 规格／架构与状态／可靠性两路复核，所审 Core 路径未确认 P0。发布／撤回事务登记及 D75 本地返修已核验；缓存仅验证应用层复派发，不是共享缓存确认。放行条件与责任归属见 [P2 未结单](./sol-rework-ticket.md)。

## Core 接口指针

| 用途 | 接口与边界 |
| --- | --- |
| 阅读与预览 | [loadWorkReadingView](../../apps/web/src/server/works/reading.ts#L432)、[loadWorkPreview](../../apps/web/src/server/works/preview.ts#L47)、`GET /api/works/[slug]/preview`：按稳定 slug 与权限取 DTO 或 `null`。[D75 读闸](../../apps/web/src/lib/server/workskin-sandbox.ts#L1065)拒绝不合规产物，不改变原始 CSS 分享门控；合规样式前置画布约束。[编译](../../apps/web/src/lib/server/workskin-sandbox.ts#L1092)剥离不支持的规则／声明，并复验输出。 |
| 阅读器私有状态 | [loadPrivateWorkViewerState](../../apps/web/src/server/works/viewer-state.ts#L117)、`GET /api/private/work-state/[slug]`：私有、不缓存；气泡数组目前为空。不得混入共享缓存。 |
| 笔名与认领 | [loadAuthorProfile](../../apps/web/src/server/auth/author-profile.ts#L218)、`GET /api/private/author-ownership/[slug]`、`GET/POST /api/desk/claims`、`POST /api/admin/claims/[id]`：公开 DTO 与所有权分离，实际作者页缓存失效待联验。 |
| 编辑／发布／撤回 | [saveWorkDraft](../../apps/web/src/server/works/drafts.ts#L199)、[publishWork](../../apps/web/src/server/works/publish.ts#L700)、[withdrawWork](../../apps/web/src/server/works/withdraw.ts#L157)、`POST /api/desk/works/[id]/{draft,publish,withdraw}`：发布／撤回同事务登记缓存标签；容量或持久化失败回滚并返回私有 `503`。 |
| 下架与停用 | [takeDownWork](../../apps/web/src/server/works/takedown.ts#L81)、[updateUserStatus](../../apps/web/src/server/auth/identity.ts#L434)共用[事务内受众收窄](../../apps/web/src/server/works/audience-restriction.ts#L61)；`POST /api/admin/works/[slug]/take-down`、`POST /api/admin/users/[id]/status`。分章、检索、讨论室引用、提问箱和时钟一并收拢；停用时仅实际变更作品可见性的行递增 `version`。 |
| 标记与评论 | `POST /api/works/[slug]/{mark,comments}`、`DELETE /api/works/[slug]/comments/[commentId]`，身份与权限按服务端验库。 |
| 会话与管理 | `POST /api/auth/{login,register,logout,change-password,reset-password}`、`POST /api/admin/invites`、`POST /api/admin/users/[id]/reset-code`。 |

## 数据与集成状态

- [身份／笔名表](../../packages/db/src/schema/identity.ts#L5-L116)、[作品／分章／署名／修订表](../../packages/db/src/schema/works.ts#L9-L151)及[迁移入口](../../packages/db/src/migrate.ts)无本轮变更；D73 休眠表与 Lore 路由未接入。UI 走上表服务或路由，不直接读库。
- Core 本地数据库未打开、迁移或播种；门禁数据来自隔离临时库。未验证生产旧产物、共享缓存确认、云上调度及 Turso／Fluid Compute 多实例；未验证 UI 画布与 D22 首字节／13 平面真实消费者。不要以本地构建代替发布验收。
