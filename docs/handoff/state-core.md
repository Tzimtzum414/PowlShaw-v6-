# Core → Carbon：P1 待返修，未封板

- 分支 `feat/core`；最新已提交 `64c19697c38a450c1b54ad71fdb661c96893731f`（冻结防御回归与夹具，不是可发布提交）。FTS 0002 和上传租约修补仍在工作树，未提交、未推送；参见[返修单](sol-rework-ticket.md)。
- 已核验：锁定的 16 条用例基线 14 过 / 2 红，补丁后 16 过；夹具与锁定提交零差异。`pnpm verify` 退出 0，313 条测试、50 表、FTS5 可用、0 FK 违例、integrity OK；Windows 临时目录清理有一次非致命警告。`pnpm build` 失败（11 个路由段配置不兼容，另有 DB 模块解析错误）；未完成加密空库/空桶还原，未覆盖真实单字 LIKE 路径。现状不是 UI 合并或部署放行。
- 本地数据：`.local-data/local.db` 存在；Sol 未迁移、未灌种、未核对持久库业务数据。以上 DB 验证来自隔离的测试库，不代表该持久库已经应用 0002。

## 对接指针（仅供联调规划）

- DB：[50 表分域导出](../../packages/db/src/schema/index.ts)；[getDatabase(): Promise<DatabaseHandle>](../../packages/db/src/client.ts#L87)、[migrate(client, dir?)](../../packages/db/src/migrate.ts#L35)、[FTS 行写入 helper](../../packages/db/src/fts.ts#L30)。Carbon 不应在浏览器中直接消费 DB 或自行跑迁移。
- 已见入口：`POST /api/desk/uploads/presign`、`POST /api/desk/uploads/commit`、`GET /api/desk/uploads/[jobId]`；`GET /api/media/works/[workRef]/[file]`（`workRef` 为 `slug`）、`GET /api/media/lore/[universeId]/[file]`、`GET /api/private/media/books/[bookId]/[file]`、`GET /api/private/media/drawer/[userId]/[file]`。上传和私有媒体在返修关闭前不视为可用契约。
- 运维/开发入口：`GET /api/health`、`POST /api/internal/cleanup-expired`、`POST /api/internal/revalidate`、`GET|PUT /api/internal/local-r2/[bucket]/[...key]`，不是 Carbon 客户端入口。未发现本阶段可交给 Carbon 调用的独立 `src/server/queries` 或 `src/server/actions` 导出。
