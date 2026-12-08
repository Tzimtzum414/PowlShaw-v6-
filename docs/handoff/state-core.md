# Core：P2 定向收束，未封板

- `feat/core`：本轮从 `c87b492` 开始。前次 P2 返修 `9434f49c2e80bdd134fac8f722420492e73a0897`、D22 `f2e2a8ef9c3213236c45a1c5adbea6028484c632`、D75 `86d3ba1255d413f5e0c1613d792c1aa58e13c788` 均保留。
- 独立锁 `64cae750510dafe565c12155fe963f0ae3296f69`：[16 条本地防御回归](../../tests/sol-redteam/p2.defensive.test.ts)修前 12 过／4 红，修后全绿；新锁及 [历史 P2 用例](../../tests/sol-redteam/p2.redteam.test.ts)／夹具相对各自锁（历史 `3a65c45c00765ee25db7864e0f18b7beb401e33d`）均零差异。并行的 P3 锁 `e97b40e` 仅新增 P3 用例／夹具。
- P2 点修留在工作树：限制严格隔离合署在未全揭面时进入主页；D22 把已转成员可见的作品评议移出公开评议专栏并登记受影响的评议者／阅读者笔名标签；卷内邻篇拒绝非标准 slug。接口签名、表、冻结契约与 UI 不变。
- P2 定向 144／144；按 P2 锁时的清单运行 46 文件／1,124 例全过。最新同快照双门禁通过（`HEAD e97b40e` 加两阶段本地改动，源码／测试指纹前后均为 `b43edf46a62e0a975679aa281cd752fc1abde63b`）：`pnpm verify` 47 文件／1,136 例，5 迁移／50 表／FTS5 正常／0 FK 违规；`pnpm build` Next 16.4.6／Turbopack＋CSP 退出 0，无构建警告。并行 P3 修改期间的失败不再是该快照的阻塞项。
- `ff-review` 规格／架构：三处点修及两套 P2 锁不越界；保留纯 `public_grouped` 合署的既有匿名卡片。合署主页热缓存与 RSS 等公开投影仍需统一验收。
- `ff-review` 状态／安全／可靠性：本轮 Core diff 未确认 P0；两项 P1 未闭环：D22 高扇出可能使待失效队列超限并整体回滚；普通写路径的可见性变更未统一失效评议者／读者主页。
- 双门禁绿不等于可封板。实际 UI、共享缓存确认及 13 平面真实消费者未联验；继续依 [P2 返工单](./sol-rework-ticket.md) 分流。未提交封板，也未合并、推送或部署。

## Core 接口指针

| 用途 | 接口与边界 |
| --- | --- |
| 阅读、邻篇与预览 | [loadWorkReadingView](../../apps/web/src/server/works/reading.ts#L432)、[卷内邻篇候选](../../apps/web/src/server/works/adjacent.ts#L344-L359)、[loadWorkPreview](../../apps/web/src/server/works/preview.ts#L47)、`GET /api/works/[slug]/preview`：按稳定 slug 与权限取视图。盲审邻篇保留摘要排序，预览不下发源码。[D75 装帧读闸](../../apps/web/src/lib/server/workskin-sandbox.ts#L1065)拒绝不合规产物，不改变原始 CSS 分享门控。 |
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

## P2 返工单 Core 清零（2026-12-08）

- 按[返工单](sol-rework-ticket.md)第 1、3、4、5、7、8、9、10、11、12 条完成 Core 修复；用户明确要求不动 UI，第 2、6 条及第 7 条 UI 壳层保持原状。
- 新增 `apps/web/src/server/events/reveal.ts`（揭面事务重查作品可见性）、`cache.pending_tags_settled` 崩溃重放（外部 `revalidate` 在写事务外执行）与 `cache.pending_tags_bulk` 高扇出持久溢出（按 500 标签分块；队列满时先原子移出既有笔名标签，若仍无位则整批停入 sidecar，提升时优先非笔名标签）；`loadAuthorProfile` 额外按未过滤的作品 slug 登记 `work:` 依赖，D22 的读者／评议者笔名标签在超过上限时转入 `cache.pending_tags_bulk` 分批排空；发布路由对任何既有作品编辑强制 `expectedVersion`。
- 本地门禁：`pnpm verify` 49 文件 / 1,144 用例通过，`pnpm build` 通过；`tests/sol-redteam/**`、冻结契约、迁移、UI 未改。未验证真实 Turso／Fluid 多实例、云缓存平台回执、workflow secrets、生产旧 CSS 盘点与 UI 真消费者——不构成发布封板。

## P4：Core 本地封板

- `feat/core` 实现提交 `64197912fcc61ba37e63b468e1ca557dea63f9d2`。此前 `6ce7fbe6261d9234efeb8d82537e6f37b3f9a671` 独立锁定 [18 条本地防御回归](../../tests/sol-redteam/p4.redteam.test.ts)与[合成夹具](../../tests/fixtures/sol-redteam-p4.json)：修前 9 过／9 失败，修后 18/18；锁定目录及夹具相对测试提交零差异。D73 八张休眠表零写入，无新表、迁移或路由。
- 活动：[`advanceEvent`](../../apps/web/src/server/events/state.ts#L214) 在事务内做托管／利益冲突校验、封存释放与批量揭面；事务提交后分批写回 FTS，由 [`GET /api/internal/cron/events-tick`](../../apps/web/src/app/api/internal/cron/events-tick/route.ts#L34) 兜底。[`publishWork`](../../apps/web/src/server/works/publish.ts#L756) 保持封存／首次发布后的 slug 与首投时间不变，逾期进入真实外场赛道；[`getEventVolumeView`](../../apps/web/src/server/events/queries.ts#L219) 供赛事卷消费。
- 评议／问答：[`getReviewEventView`](../../apps/web/src/server/reviews/queries.ts#L364) 与 [`upsertReview`](../../apps/web/src/server/reviews/write.ts#L258) 保留自由署名隔离及防自投／重复票；[ExcelJS 桥](../../apps/web/src/lib/server/xlsx-bridge.ts#L190) 提供阅览版及编务互导，编务入口仍须校验 staff。[`getAskboxInbox`](../../apps/web/src/server/askbox/queries.ts#L77)、[`listAskboxPublicItems`](../../apps/web/src/server/askbox/queries.ts#L123) 与 [`answerAskboxItem`](../../apps/web/src/server/askbox/write.ts#L360) 按收件署名实时过滤，RSS 与主页复用可见性规则。
- 双门禁跑在与实现提交一致的隔离源码树 `306b068242adc0e1dd616ce173f68296452db4ac`：`pnpm verify` 56 文件／1,274 例，5 个迁移／50 张表／FTS5 正常／0 FK 违规；`pnpm build` Next 16.4.6／Turbopack／静态预渲染／CSP 通过。根 [Vitest 配置](../../vitest.config.ts) 仅增加经授权的 Next 测试解析别名，不改锁定用例或生产依赖。
- `ff-review`：无可用子代理运行路由，按清单分「规格／架构」和「状态／安全／可靠性」两轮人工复核。共享本地库未接触；门禁使用独立已迁移的临时库。未合并、推送或部署；UI 消费集成、云 Cron 和 Turso／Fluid 多实例未联验。

## P5：Sol 本地防御封板（2026-12-08）

- `feat/core`：Flash 基线 `3697147`；独立锁定 `591fabb` 的 [15 条本地防御回归](../../tests/sol-redteam/p5.redteam.test.ts)及[合成夹具](../../tests/fixtures/sol-redteam-p5.json)，修前 9 过／6 失败，修后 15/15，锁定字节零差异。Sol 实现 `067663d1acabf06f18cc82dbb8736c92109b1a31`。
- **EPUB**：[上传管线 `processUploadJob`](../../apps/web/src/server/uploads/pipeline.ts#L59) 调用[流式 splitter](../../apps/web/src/lib/server/epub-splitter.ts)，拦 DRM，支持 TOC `#fragment` 和实际插图尺寸／亮度；重拆章在写事务内重查版权与下架状态，复用章节 ID；缩章清理退役章的全文索引；已开读或可读的书、以及任何有效批注锚点，均保留原编号空壳，不降低原防剧透门槛。仅 `enrolled_only` 且零报名的招募书可按唯一高置信摘句重绑旧记录；整章总批始终保留原章。此不可读阶段中，缺少有效坐标且无法重绑的遗留行仍保留原笔记，不生成可读章节。
- **四入口**：[I-08 `READING_GATE_SQL`](../../apps/web/src/server/reading/permissions.ts#L36) 供章节／首字节代理、插图授权、气泡投影、FTS 与 LIKE 检索共用。结营只放宽未报名登录成员的只读权限，不解开已报名慢读者的锁。`taken_down` 后新请求立即封锁这些入口并隐藏书评，公开概览不允许缓存未经重验证即复用；签发前以实时 SQL 授权插图；章节页代理返 403，API 保留 Flash 锁定的隐藏式 404。已签发的 R2 URL 仍受 V6 既定 120 秒有效期约束。
- **UI 接入**：[`loadReadingWorkbench(client, actorId, bookSlug, chapterIndex)`](../../apps/web/src/server/reading/workbench.ts#L36)、[`loadReadingBookOverview`](../../apps/web/src/server/reading/queries.ts#L106)、[`loadReadingProgressMatrix`](../../apps/web/src/server/reading/queries.ts#L178) 对应 `/api/reading/[slug]/{workbench,overview,matrix}`；`POST /api/reading/[slug]/{enroll,progress}` 走直验会话，进度用单语句 `MAX` 推进、完成章取并集，旧滚动不覆盖新游标。章节、矩阵、气泡和个人接口不得复用公共缓存；公开概览外层缓存须先验实时书态。
- **气泡／书评／私密通知**：[`listMarginBubbles`](../../apps/web/src/server/reading/bubble-queries.ts#L120) 与 `/api/reading/[slug]/bubbles`、`/[bubbleId]/{replies,reactions}` 共用护栏；互动写入和计数／通知同事务，撤回保持他人回复语境。[`upsertReadingEssay`](../../apps/web/src/server/reading/essays.ts#L81) 对公开书评复核 1,000 净字，拒绝 1,001。`/api/private/{drawer,inbox,read,rss-token,summary}` 与 [RSS](../../apps/web/src/server/notifications/rss.ts#L45) 保持账户／隔离马甲收件范围。
- **数据边界**：沿用 `reading_books`、`reading_chapters`、`reading_enrollments`、`reading_essays`、`margin_bubbles`、`margin_bubble_replies`、`margin_bubble_reactions` 及现有媒体／通知／限流表；无迁移、无 D73 休眠表读写。共享 [local.db](../../.local-data/local.db) 当次只读盘点：2 本书／3 章／1 条报名／2 篇书评；气泡、通知各 0；未改数据。
- **门禁**：在与实现提交一致的独立源码树 `be3eac60446a2d594d9e877817acf3660dfadf0a` 按序跑通 `pnpm verify`（61 文件／1,376 用例，含 P5 独立锁 15 项；5 个迁移／50 张表／FTS5、完整性通过／0 FK 违规）和 `pnpm build`（Next 16.4.6／Turbopack／静态预渲染／CSP；Windows 以 `CIRCLE_NODE_TOTAL=2` 使用一个 worker 和已迁移临时 SQLite 库）。
- **ff-review**：完成两位只读评审的规范／架构与状态／安全／可靠性复核；末轮摘句归一化缺陷已修复并经独立合成用例证实，无未解决 P0/P1。未夹带共享树其他改动，未推送或部署；UI 集成、Turso Cloud／R2 多实例行为未联验。
