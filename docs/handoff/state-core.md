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

## P3：Core 本地靶点验收

- `feat/core`：`e97b40e4f526b96c6c2f8f70bb931deb3cdc6f47` 单独锁定 [12 条防回归用例](../../tests/sol-redteam/p3.redteam.test.ts)及其[合成夹具](../../tests/fixtures/sol-redteam-p3.json)，锁后差异为空。实现验收 `9449809da1cf9969c0af218c5b8ab0d44f7930db`；[合署投影回归](../../tests/p3-public-projections.test.ts)另列，不改锁。P2 并行改动未纳入 P3 提交。
- 隔离迁移：同一 works bundle 导入两次，第二次零新增；685 作品、693 作者、24 媒体、800 文学钟条目。[核验器](../../apps/web/scripts/verify-migration.ts) 13/13，通过扫描的高危 QQ／手机／邮箱残留为 0，低危遮盖 82 项；D73 八张表均存在且为 0 行。本批逐条复核了 685 个作品索引与 FTS 行配对、800 个随包时钟引用均指向已发布作品。WXR 未提供，未迁移；未动共享数据库及媒体目录。
- Core 消费点：[作者排除与目录](../../apps/web/src/server/queries/search-directory.ts)、[搜索 6+1](../../apps/web/src/app/api/search/route.ts)、[空房间池](../../apps/web/src/server/queries/wander.ts)、[OG](../../apps/web/src/app/api/og/route.ts)、[合订本](../../apps/web/src/server/queries/anthology.ts)、[RSS](../../apps/web/src/server/seo/feed.ts)及 [Sitemap](../../apps/web/src/server/seo/sitemap.ts)。已限制索引滞后时的评议可见性、部分揭面时的搜索署名与个人 RSS、合订本未揭面署名；私有 OG 等同通用无缓存封面，公开 OG 缺字用本地字体中的替代字形，不请求远端字库。
- 双视角 `ff-review` 已完成；工作树双门禁：`pnpm verify` 48 文件／1,137 用例通过（包含并行 P2），5 个迁移、50 张表、FTS5／完整性通过、0 个 FK 违规；`pnpm build` 的 Turbopack／CSP 通过，OG 字体进入部署文件追踪。
- 复跑：`POWLSHAW_DB_URL` 指向已迁移的独立临时库，`POWLSHAW_LOCAL_STORAGE_DIR` 指向临时媒体目录，不设置 Turso／R2 远端变量。执行两次 `node --import ./scripts/ts-run.mjs apps/web/scripts/import-bundle.ts --phase=works --bundle=.local-data/migration-bundle-v2 --json`，再用 `node --import ./scripts/ts-run.mjs apps/web/scripts/verify-migration.ts --bundle=.local-data/migration-bundle-v2 --json` 复核。
- 不等于发布验收：`/wander` 本阶段只验收公开且已揭面作品摘句；评议金句及公开许可共读片段等待 P4／P5 来源与授权接入。OG `?v` 消费及旧 CDN 缓存撤销须联验；本地 `no-store` 只证实源站响应，不代表缓存中的旧公开产物已失效。核验器的通用 manifest 完整性仍待增强；P2 未结项保留原[返工单](sol-rework-ticket.md)。
