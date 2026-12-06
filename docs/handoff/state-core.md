# Core：P1-V6 Sol 封板

- 分支 `feat/core`；返修基线 `c6dee89`，已验收代码 `e670daf281946885b8faa1b7228cdfdd16c9e532`。封板及交接见包含本页的提交；未推送、未部署。
- 锁定红队基线 `b444aa25125bcddad8a123a3d4e41e08b76d1d57`：用例与夹具零差异，**32/32** 通过。`pnpm verify`：**24 文件 / 384 例**，5 个迁移、50 表、FTS5 正常、0 外键违规、完整性通过，Windows 无临时目录清理警告。`pnpm build` 无警告通过。
- [连接工厂](../../packages/db/src/client.ts#L47-L60)区分本地 SQLite 与远程 Turso：本地保留原有配置顺序；远程不发送 Turso 拒绝的 WAL、`synchronous`、`busy_timeout`、`temp_store`，仍启用外键并严格读回 `1`，否则初始化失败。[独立回归](../../tests/p1-db-client.test.ts)覆盖两种远程 URL、外键失败及真实本地 SQLite WAL；没有改动锁定用例。

## 隔离云验收（不是生产放行）

| 项目 | 证据 |
| --- | --- |
| Turso | 本轮只读核对隔离库：迁移账本含 `0000`–`0004`，按 V6 表名清单逐一核对 **50/50**（含 FTS5），没有缺表。`libsql://` 和 `https://` 均初始化成功，数据库、外键与分词健康项均 `ok`，`foreign_key_check` 均返回 0 违规。未在云端注入违规写入；故障回滚、原 V5 子引用保全及重跑证据来自[本地锁定回归](../../tests/sol-redteam/p1.redteam.test.ts#L169-L238)。 |
| R2 私有媒体 | 操作者报告隔离 staging 签名 PUT `200`，搬运至 media 后，签名 GET 全量 `200`、`4096 B`、SHA-256 一致、`Accept-Ranges: bytes`；`bytes=100-599` 返回 `206`、`500 B`、`Content-Range: bytes 100-599/4096`。两种最终响应均为 `Cache-Control: private, no-store`。 |
| 两日灾备 | 操作者报告日键 `20261207` 发布加密归档、CAS 与 Ed25519 分离签名；`20261208` 从空工作目录复用同一 CAS，零重复上传。以 backups 只读凭据拉取，由标准 `age` 配合[恢复脚本](../../apps/web/scripts/restore-verify.ts)恢复到空库、空媒体目录：50 表，0 FK，`mediaVerified: 1`，`ftsAvailable: true`。 |
| 清理门闩 | 操作者报告隔离环境默认禁用；错误日键返回 `manifest_missing`、错误公钥返回 `manifest_signature_invalid`，均拒删。仅在隔离环境显式置 `CLEANUP_ENABLED=1` 后通过签名及备份校验（`ok: true`）。 |

**生产 `CLEANUP_ENABLED` 保持未启用。** 本轮未访问生产、未执行生产迁移或清理。定时[备份工作流](../../.github/workflows/disaster-backup.yml)不触发清理；仅配置 `CLEANUP_SECRET` 不会启用[清理入口](../../apps/web/src/app/api/internal/cleanup-expired/route.ts)。

## UI 联调指针

- 数据库：[50 表分域导出](../../packages/db/src/schema/index.ts)及[迁移](../../packages/db/src/migrate.ts)仅供服务端。只读核对本地 [local.db](../../.local-data/local.db)：50 表（含 FTS5）、0 FK 违规、1 行 `works`、0 行 `media_assets`；不是云演练数据。P1 不交付 UI 专用 `queries/actions` 签名；UI 不直接读库或跑迁移。
- 媒体：`GET /api/media/prologue/audio`、`GET /api/media/works/[workRef]/[file]`（`workRef` 为稳定 slug）、`GET /api/private/media/books/[bookId]/[file]`（按章节索引和阅读进度授权）、`GET /api/private/media/drawer/[userId]/[file]`。D73 `/api/media/lore` 及子路由返回 `404`，无 handler。
- 编务：`POST /api/desk/uploads/presign`、`POST /api/desk/uploads/commit`、`GET /api/desk/uploads/[jobId]`。`reading_book` 只接受 EPUB，`targetEntityId` 为 `reading_books.id`；历史整本原包已标记退役，不会自动拆章，需重传。
- 运维：`GET /api/health`、`POST /api/internal/cleanup-expired`、`POST /api/internal/revalidate`、`GET|PUT /api/internal/local-r2/[bucket]/[...key]`，均非 UI 业务入口。
