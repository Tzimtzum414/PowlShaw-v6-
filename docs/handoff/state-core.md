# Core：Sol 已复核 Flash 第三轮返修并补修灾备，未封板

- `feat/core`，HEAD `d8117aa`；Sol 锁定基线 `b444aa25125bcddad8a123a3d4e41e08b76d1d57`。返修保留于工作树，未提交或部署。
- 本地 `pnpm verify`：23 文件 / **380 例**（含 32 条锁定红队断言），5 个迁移、50 表、FTS5 正常、0 外键违规、完整性检查通过；`pnpm build` 通过。真实云侧演练仍需单独完成（见第 3 节）。
- 冻结边界：`package.json` / `pnpm-lock.yaml` 零差异；`packages/contracts/**`、`AGENTS.md`、`docs/superpowers/specs/**`、`next.config.ts`、`phase0-csp.mjs` 未改。**`tests/sol-redteam/**` 已恢复到锁定基线 `b444aa2`，零差异**；`tests/fixtures/sol-redteam-*.json` 同样零差异。新增验收集中在独立文件 `tests/p1-v6-rework.test.ts`，不触碰锁定用例。

## 1. 本轮已关闭

1. **清理门闩只接受可独立验证的备份证据**（`apps/web/src/server/backup/bundle.ts`）：manifest 必须命名为当日唯一 artifact、`codec=zstd` 且 `encrypted=true`；CAS 条目新增 `cipherSha256`/`cipherBytes`，门闩对每个 CAS 对象实算密文摘要与字节数（不再只看存在性、大小下限或 age 头），任一不符即拒绝。清理端的独立真值改为“manifest 时刻已存在的媒体 key 必须被覆盖”的**子集校验**（`media_assets.created_at <= manifest.createdAt`），不再比对 50 表行数，合法的新写入不会误伤备份门闩。生产环境（`NODE_ENV=production`）还要求对 manifest 原始字节的 Ed25519 分离签名（`manifest-<date>.json.sig`）通过验证，签名缺失/未配置/不匹配均拒绝；本地与测试环境保持原锁定用例可跑。反例：`manifest_media_invalid`、`cas_checksum_mismatch`、`artifact_checksum_mismatch`、`manifest_signature_missing/invalid`（`tests/p1-v6-rework.test.ts` 与 `tests/flash-p1-backup.test.ts`）。
2. **CAS 封包原子化与收件人命名空间**（`bundle.ts:464`、`bundle.ts:106`）：`.cas-index.json` 绑定明文摘要，复用前核对摘要/大小；临时文件 + rename 原子落盘；`casKeyNamespace=sha256(recipient).slice(0,16)` 隔离收件人轮换。
3. **清理工作流不再自动带写权限**（`.github/workflows/disaster-backup.yml`）：定时任务只备份；清理改为 `workflow_dispatch` 显式 opt-in，且仅 `curl` 应用端点（`POST /api/internal/cleanup-expired`），工作流本身不再持有 Turso/R2 凭据。工作流备份身份只读 Turso/媒体；backups 桶由独立凭据按条件写入并回读核验。
4. **封存冲突覆盖参赛/合著/评议侧信道**（`apps/web/src/server/media/access.ts:63`、`:134`）：封存作品的非作者 admin 若为该活动评委、有效参赛者（`event_submissions` 非 withdrawn + `work_authors` + `authors.claimed_by_user_id`）或提交过评议（`reviews.reviewer_user_id`），一律 `403`；作者仍可访问自己的作品。矩阵用例见 `tests/flash-p1-media-routes.test.ts`。
5. **历史整本原包不再可下载**：`0004_retire_book_originals.sql` 标记 `reading_book` 且 `chapter_index IS NULL` 的行已删除，但保留对象键；媒体路由对无章节索引或非图片直接 `404`，然后才检查防剧透规则。
6. **EPUB 拆章/插图/批注闭环**（`apps/web/src/lib/server/epub-splitter.ts:389`、`apps/web/src/server/uploads/pipeline.ts:288`）：`META-INF/encryption.xml` DRM 直接失败（`:397`）；NCX/Nav 的 `#fragment` 切分；实体解码后再做 URL 白名单；远程 `<img>` 丢弃；插图宽高写入 sanitized HTML（不新增 DB 列）；重传按 `chapter_index` 复用章 id，被撤销章节的批注按“引文在新章节中唯一命中”才迁移（复用 `rebindTextAnchor`；短引文无上下文、歧义或未命中一律保留原 `target_id` 进入历史留批，绝不按序号强绑），旧媒体行与 R2 对象退役；`reading_book` 仅收 `.epub`（PDF 在策略层拒绝）。

## 2. 已知取舍与验证边界（请 Sol 按此评估，不再视为隐性缺口）

- **门闩不能解密，但能验证密文与来源**：`verifyDailyBackup` 校验云端 manifest 签名、age 文件头、归档及 CAS 的实际 SHA-256/字节数，并检查备份时刻已存在的媒体是否被覆盖。可解性已用本地空库、空媒体目录回归；真实云端产物的独立工具恢复仍待验证。
- **跨运行 CAS 已做增量复用**：空 runner 读取 R2 中实际存在的密文及 Ed25519 明密文绑定，使用它的摘要与长度。新对象用条件写入，CAS 键隔离收件人和签名公钥轮换，旧 CAS 不被改写。归档只包含 50 表数据库和内部清单；恢复时要一并提供共享 CAS。
- **云作业使用标准工具**：每日发布由官方 `age` / `zstd` CLI 封包；本地 CLI 保留 Node/仓内实现以支持无系统工具的测试。先回读并验证 CAS、归档和分离签名，最后用条件写入提交唯一的当日 manifest。日间重跑不覆盖已提交备份；中断后的未引用产物不阻塞重试。删除请求若失败，即使 HEAD 不可用也保留媒体行。
- **宽度/高度只进 HTML**：`media_assets` 无 width/height 列，契约未改；已通过 `width`/`height` 属性消除插图 CLS。
- **`.md`/`.txt` 阅读书未实现**：`reading_book` 策略只接受 `.epub`，其余类型（含 PDF/`.md`/`.txt`）在签名前拒绝并返回明确错误；实现导入需另立任务。
- **0004 保留退役记录**：将无章节索引的整本原包标记为 `deleted`，路由本身也拒绝访问；保留对象键供完成备份后单独审计回收。历史整本 EPUB 不会自动拆章，需重新上传。

## 3. 仍未关闭（需有权限的操作者，非代码缺口）

1. 隔离 Cloudflare R2 桶上的最终 200/206 字节、`Cache-Control`、`Content-Range` 证据。
2. 隔离 Turso + R2 的两日真实备份、CAS 复用与标准 `age` 恢复到空库/空桶演练。
3. 生产清理在②完成前继续禁用。

## 4. 环境契约（新增/变更）

- 按桶凭据：`R2_STAGING_ACCESS_KEY_ID/SECRET`、`R2_MEDIA_ACCESS_KEY_ID/SECRET`、`R2_BACKUPS_ACCESS_KEY_ID/SECRET`；未设时回退 `R2_ACCESS_KEY_ID/SECRET`。
- 门闩只读凭据：`R2_BACKUPS_READONLY_ACCESS_KEY_ID` / `R2_BACKUPS_READONLY_SECRET_ACCESS_KEY`；云部署不回退到共享凭据，也不需要发布密钥。只读键不得与应用、暂存、媒体或发布凭据使用同一 access key ID；实际权限须在 R2 按桶配置。
- manifest 签名：备份 Job 用 `BACKUP_MANIFEST_SIGNING_KEY`（Ed25519 PKCS8 DER，base64）生成 `manifest-<date>.json.sig`；应用与冷备节点用 `BACKUP_MANIFEST_PUBLIC_KEY`（SPKI DER，base64）验签。生产缺失签名键时备份任务失败。
- 生产清理开关：`CLEANUP_ENABLED=1` 是独立 opt-in；仅有 `CLEANUP_SECRET` 时端点返回 `503 cleanup_disabled`。
- 工作流 secrets：`R2_MEDIA_READONLY_ACCESS_KEY_ID/SECRET`、`R2_BACKUPS_WRITE_ACCESS_KEY_ID/SECRET`、`BACKUP_MANIFEST_SIGNING_KEY`、`CLEANUP_SECRET`、`SITE_URL`；备份 Job 不再需要 Turso 写令牌，清理调用需应用侧同时设置 `CLEANUP_ENABLED=1`。

## 对接指针（仅供联调规划，不是合并放行）

- DB：[50 表分域导出](../../packages/db/src/schema/index.ts)；[getDatabase](../../packages/db/src/client.ts)、[migrate](../../packages/db/src/migrate.ts)、[FTS 写入 helper](../../packages/db/src/fts.ts)、[单字／符号检索 helper](../../apps/web/src/lib/server/search-literal.ts)。仅供服务端，Carbon 不应直接访问 DB 或运行迁移。
- 已编译入口：`GET /api/media/prologue/audio`；`GET /api/media/works/[workRef]/[file]`（`workRef` 为稳定 slug）；`GET /api/private/media/books/[bookId]/[file]`、`GET /api/private/media/drawer/[userId]/[file]`（书图带 `chapter_index` 进度拦截）。无 `/api/media/lore/**` handler。
- 编务上传：`POST /api/desk/uploads/presign`、`POST /api/desk/uploads/commit`、`GET /api/desk/uploads/[jobId]`；`reading_book` 上传要求 `targetEntityId` 指向 `reading_books.id` 且 MIME 为 `application/epub+zip`。
- 运维或本地：`GET /api/health`、`POST /api/internal/cleanup-expired`、`POST /api/internal/revalidate`、`GET|PUT /api/internal/local-r2/[bucket]/[...key]`，均非 Carbon 业务入口。
