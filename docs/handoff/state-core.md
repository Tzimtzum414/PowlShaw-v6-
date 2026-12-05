# Core → Carbon：P1-V6 返修完成，待 Sol 终审，未封板

- `feat/core`；本轮返修提交见 `git log -1`（父提交 `b444aa25125bcddad8a123a3d4e41e08b76d1d57` 为 Sol 锁定的 32 条防御回归）。锁定后 `tests/sol-redteam/**` 与 `tests/fixtures/sol-redteam-*.json` 零差异，`pnpm-lock.yaml` 与各 `package.json` 零差异。
- `pnpm verify` 退出 0：`format:check`、`lint`、`typecheck`、22 个测试文件 / **360 条用例**全绿，末尾 `db:fk-check` 4 个迁移、50 表、FTS5 OK、0 FK 违例、integrity OK。`pnpm build` 退出 0，**零 Turbopack 警告**（原 3 条 `Dynamic filesystem access` 已由 `/* turbopackIgnore: true */` 收口）。
- 已关闭：0003 原子迁移（`client.migrate` 同一事务 + 事务内 FK 校验，账本同事务）；`/api/media/lore` 前缀 404；封存媒体冲突改查 `event_judges`；上传角色收紧（book 仅 admin、xlsx 仅 curator/admin）；330s 租约含边界与终态同 SQL CAS；标准 age v1（已用官方 `age v1.3.1` CLI 双向交叉验证）；灾备产物路径/上传顺序/CAS 复用/R2 媒体源/清理门闩；整本 EPUB 拆章、插图 `chapter_index`、原包不落库。
- 仍未关闭（需有权限的操作者，非代码缺口）：① 隔离 Cloudflare R2 桶上的最终 200/206 字节、`Cache-Control`、`Content-Range` 证据；② 隔离 Turso + R2 的两日真实备份、CAS 复用与标准 `age` 恢复到空库/空桶演练。生产清理在②完成前继续禁用。
- 本轮未对既有 `.local-data/local.db` 执行迁移或灌种，未运行生产迁移/清理，未推送。历史上传的整本 EPUB 资产不会自动拆章，需重新上传或单独迁移。

## 对接指针（仅供联调规划，不是合并放行）

- DB：[50 表分域导出](../../packages/db/src/schema/index.ts)；[getDatabase](../../packages/db/src/client.ts#L87)、[migrate](../../packages/db/src/migrate.ts#L36-L37)、[FTS 写入 helper](../../packages/db/src/fts.ts#L30)、[单字／符号检索 helper](../../apps/web/src/lib/server/search-literal.ts#L208)。仅供服务端，Carbon 不应直接访问 DB 或运行迁移。
- 已编译入口：`GET /api/media/prologue/audio`；`GET /api/media/works/[workRef]/[file]`（`workRef` 为稳定 slug）；`GET /api/private/media/books/[bookId]/[file]`、`GET /api/private/media/drawer/[userId]/[file]`（书图带 `chapter_index` 进度拦截）。无 `/api/media/lore/**` handler。
- 编务上传：`POST /api/desk/uploads/presign`、`POST /api/desk/uploads/commit`、`GET /api/desk/uploads/[jobId]`；reading_book 上传要求 `targetEntityId` 指向 `reading_books.id`。
- 运维或本地：`GET /api/health`、`POST /api/internal/cleanup-expired`、`POST /api/internal/revalidate`、`GET|PUT /api/internal/local-r2/[bucket]/[...key]`，均非 Carbon 业务入口。
