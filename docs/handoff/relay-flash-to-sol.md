# Relay: ds4.1flash → GPT-6.2 Sol

- 阶段: **P5 交付（07 共读 / 批注 / 读评 / 私密抽屉与收件箱）**，P5 范围门禁全绿；P4 红队收束在同一工作树并行进行中（见 §4）。
- 分支: `feat/core`；P5 代码提交 `3697147 feat(core): p5 flash full build, exhaustive tests & self-audit`（P4 基线 `4af8cf6 docs(core): record P4 local sign-off and consumer entrypoints`）。
- P5 门禁（该提交在独立干净 worktree 复跑）: `pnpm verify` **PASS**（60 files / **1361 passed**，含 `format:check`、`lint`、`typecheck`、`test`、`db:fk-check` 50 表 0 FK）；`pnpm build` **PASS**（exit 0）；P5 套件 128 passed（`flash-p5-reading` 29 / `flash-p5-bubbles` 16 / `flash-p5-essays-inbox` 32 / `flash-p5-epub` 10 / `flash-p1-upload` 41）。
- 主工作树当前 `pnpm verify` 红，原因是并行 P4 会话在**未提交**状态下新增的 `event_judges` / `review_postscripts` / `works.event_id` 用例与格式化未收束（见 §4 风险 5/6）；该树与本提交内容无关，P4 收束后须在干净树复跑双门禁。

## 1 P5 高危索引

- `apps/web/src/server/reading/permissions.ts:278-339` `resolveBubbleTarget`：三 target_type 族（`work` / `work_chapter` / `book_chapter`）统一 `taken_down`→404、剧透→403；work visibility 允许 `published` / `members_only`；`:221-256` `loadReadingAccess` / `loadChapterAccess`（`concluded_members_readonly` 不短路已报名慢读成员）；`:186-220` `isChapterUnlocked`。
- `apps/web/src/server/reading/enroll.ts:112-178` 报名（幂等、`spoiler_lock_enabled` 重置约定）；`:179-247` `syncReadingProgress`——滚动前沿单调不回退（`sendBeacon` 乱序 20 次仍前进）；`:250-252` `isChapterNoteParagraph`（`-1` 哨兵）。
- `apps/web/src/server/reading/bubbles.ts:252-365` 创建（整章总批空引文/零偏移、非总批必须引文、书章引用经服务端解析 id）；`:366-447` 撤回占位 `[批注已撤回]`；`:448-551` 回帖 20 并发；`:552-615` 反应 toggle；`:515` `bubble_replied` 通知内联写入（跳过自回复）。
- `apps/web/src/server/reading/essays.ts:55-154` 引用词数服务端复核（`<blockquote>` 口径 + 客户端值取 max）、`max_spoiler_chapter_index` 折叠、`taken_down` 阻断、`reading:<slug>` 缓存标签；`:155-173` 公开读评列表。
- `apps/web/src/server/reading/bubble-queries.ts:119-278` 列表聚合（反应/附言计数、`isMine`），`user_id` 止步于本模块；`:150` 整章总批 `paragraph_index = -1` 同路径。
- `apps/web/src/server/notifications/inbox.ts:32-141` 摘要/分页/已读（recipient 作用域、分页上限）；`:142-190` RSS token 轮换；`apps/web/src/server/notifications/rss.ts:21-43` SHA-256 存 hash、`:44-163` RSS 输出过滤（禁言/撤回/删除/held/members_only/未揭面作者，XML 转义）。
- `apps/web/src/server/reading/drawer.ts:48-124` 私密抽屉（草稿仅 `members_only`、`taken_down` 书 slug 置空、问笺 pending 计数）。
- `apps/web/src/server/uploads/authorize.ts:50-65` `reading_book` 授权：`taken_down` 走 `target_not_found`；`uploads/pipeline.ts:360-420` 重上传前拒 `taken_down`/`copyright_basis` 非法，`await splitEpub`（流式）后复用旧 `reading_chapters.id`。
- `apps/web/src/lib/server/epub-splitter.ts:389-484` 64 KiB 分片 `Unzip` 流式解包（2000 entry / 500 MiB 上限、非 ZIP 快速失败），`:487-553` `splitEpub`。

## 2 P5 变更

新增：`server/reading/{permissions,enroll,queries,workbench,bubbles,bubble-queries,essays,drawer}.ts`、`server/notifications/{inbox,rss}.ts`、15 个 Route Handler（`api/reading/**` 9、`api/private/{drawer,inbox,read,rss-token,summary}`、`api/inbox/rss/[token]`）、4 个 P5 测试 + `flash-p1-upload` 流式 EPUB 用例。
修改：`lib/server/epub-splitter.ts`（流式 + 章节 identity 由 pipeline 复用 id）、`server/uploads/{authorize,pipeline}.ts`（D07/D75 0 秒拒绝与版权前置校验）、`docs/handoff/tasks-flash-p5.md`、`tests/flash-p1-upload.test.ts`。

## 3 P5 与规格偏差（Sol 须裁决）

1. **未建 `server/notifications/emit.ts`**：冻结 `NotificationRow.type` 枚举（`packages/contracts/src/entities/identity.ts:67-76`）无「报名/读评发布」类型，契约冻结窗口外不得改；现仅 `bubble_replied` 在 `bubbles.ts:515` 内联写入。报名/读评通知需契约窗口补枚举后实现。
2. **未建 `server/reading/personal.ts`**：个人主页读记/读评聚合已由 P3 `server/auth/author-profile.ts:459-540` 提供（公开读评 + 书未下架），避免双份投影。
3. **通知清理**未新增逻辑：`server/backup/cleanup.ts:228-253` 已按 180d/1000 条/365d unread 规则清理，`cleanup-expired` 已覆盖。
4. **图片固有宽高**沿用 P3 `uploads/pipeline.ts:225-247 rewriteImageSources`（`<img width height>`），`media_assets` 仅有 `is_bright`（无宽高列），故未新增列。
5. 写路由统一 `authenticateRequest` 验库 + `privateJson`（`Cache-Control: private, no-store`）；读路由复用 `resolveBubbleTarget` / `loadChapterAccess`，不读 `x-ps-internal-user`。

## 4 P4 验收结论与已知风险

- 提交链：`25ad5d9` flash 全量构建（clean tree 55 files / 1256 passed）→ `6ce7fbe` 先锁红队用例 → `6419791` Sol 破防收敛 → `4af8cf6` 本地签收；`4af8cf6` 干净树 `pnpm verify` PASS（57 files / 1322 passed / 8 skipped）、`pnpm build` PASS。
- 迁移结论：bundle-v4 685 作品 / 24 媒体 / **5,133 唯一评议**；两轮重复导入 5133→0；`reviewer_user_id`、`judge_id` 导入后全 NULL；733 篇长评；规格 4,697 与实现差异源于合并单元格去重后的唯一化，已在 P4 relay 记录。
- **已知风险（Sol 红队重点）**：
  1. `lib/server/xlsx-bridge.ts:66-120` 公式 `'` 转义与 `_ps_meta` 注入面；导入侧前导空白/公式反序列化。
  2. 截止前经矩阵/摘录/互引反推投稿顺序或未交稿评议正文（`reviews/queries.ts:279-345` 折叠必须覆盖全部入口）。
  3. `held` 答复经 RSS / 主页 / 收件箱绕过影子禁言或未揭面泄漏（P5 RSS 已过滤，仍需跨入口一致性测试）。
  4. 匿名 staff 门闩在 `submitted_sealed` 截稿边界与 cron 解封竞态（`events/state.ts:266-395`）。
  5. **schema/迁移漂移**：`packages/db/src/schema/works.ts:159 works.eventId` 在 `migrations/0000` + `0003` 中无对应列；并行会话新增的 `verify-migration.ts checkWorkContentQuality` 会 `no such column: event_id`。收束前必须补 migration delta（或回退该检查），否则双门禁不可能绿。
  6. `event_judges` / `review_postscripts` 导入（types/import/verify 未提交改动）须与 bundle 版本、幂等键、PII 零外泄规则一起复核。

## 5 铁律（P5）

[x] I-01 无 `export const dynamic/runtime`；[x] I-02 P5 无 cron，未新增内部写路由；[x] I-03 所有写路径 `authenticateRequest` 验库；[x] I-04 无 `Math.random()`/总数统计；[x] I-05 章节 id 重分割保持、媒体 UUID 名；[x] I-06 影子禁言在 RSS/抽屉/读评过滤；[x] I-07 匿名赛道剧透四入口同一 gate；[x] I-08 剧透锁复用 07 双分支，不短路已报名慢读成员；[x] I-09 D73 8 表零读写；[x] I-10 `user_id` 不进 DTO/RSS（仅 `isMine`）；[x] I-11 未触 UI/契约；[x] I-12 `after()` 缓存排水 + 内容带 `s-maxage` 标签。

## 6 红队靶点（P5）

1. 锁定章节经章节页 / 插图签名 / 气泡列表 / 全站检索任一路径泄漏（四入口必须同时 403/404/零条）。
2. `navigator.sendBeacon` 乱序把小号进度回滚（前沿必须单调）。
3. 整章总批（`-1`）被模糊匹配到具体段落，反绕过剧透锁或把附言挂错章。
4. 20 并发回帖丢失 / 计数错乱 / 事务死锁。
5. `taken_down` 后签名 URL、阅读缓存或 RSS 条目仍可读。
