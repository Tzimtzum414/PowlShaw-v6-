# P1 返修单 — 暂缓封板

- 工作树：`feat/core`；锁定测试提交 `64c19697c38a450c1b54ad71fdb661c96893731f`；冻结测试与夹具零差异。
- 分流：Sol 已用满 3 个核心源文件的点穴预算。余项跨构建、上传、存储、搜索和灾备，不在本轮继续扩面。请由 Flash 返修后交回 Sol 复审；不得修改冻结测试/夹具，新增验收可写独立测试文件。

## 阻塞项与关闭条件

两位只读终审均建议暂缓：架构侧确认检索和灾备证据缺口；可靠性侧确认资源写授权 P0、上传失败清理与 R2 私有字节缓存 P1。

1. **生产构建失败（Turbopack 共报 37 项）。** [Cache Components:48](../../apps/web/next.config.ts#L48) 与 11 个路由中 `dynamic` / `runtime` 段配置不兼容；见[上传预签:11–12](../../apps/web/src/app/api/desk/uploads/presign/route.ts#L11-L12)、[清理:7–8](../../apps/web/src/app/api/internal/cleanup-expired/route.ts#L7-L8)、[作品媒体:7–8](../../apps/web/src/app/api/media/works/[workRef]/[file]/route.ts#L7-L8) 及同类路由。按 Cache Components 规则移除不兼容的段配置，确保继续在 Node 运行，且私有路径不被缓存。另修通 [DB 入口:1–4](../../packages/db/src/index.ts#L1-L4) 和 [客户端:6](../../packages/db/src/client.ts#L6) 的 `.js`→TS 解析与 [Web barrel:5](../../apps/web/src/server/db/index.ts#L5) 导出链；保留 Node CLI 解析，不动锁包或冻结配置。验收：`pnpm build`，再验证相关 HTTP 路由和 CLI。
2. **P0：上传目标缺资源级写授权；P1：共享 staging 未按租约保护。** [presign:16–42](../../apps/web/src/app/api/desk/uploads/presign/route.ts#L16-L42)、[commit:26–37](../../apps/web/src/app/api/desk/uploads/commit/route.ts#L26-L37)、[pipeline:142–178](../../apps/web/src/server/uploads/pipeline.ts#L142-L178)：按 purpose 对目标做服务端归属/编辑权判断，commit 重核；只有持有当前令牌且终态 CAS 成功的 worker 才能清共享 staging，补齐耗尽后崩溃回收与终态。验收：`pnpm test tests/flash-p1-upload.test.ts`，另加独立授权矩阵、接管后失败清理与终态回收断言。
3. **私有字节响应的缓存策略不完整。** [响应:16–29](../../apps/web/src/server/media/respond.ts#L16-L29) 对重定向设 no-store，但 [R2 GET 签名:120–125](../../apps/web/src/server/storage/r2-storage.ts#L120-L125) 未固定最终对象响应的缓存策略。对私有读取签入响应缓存限制，并验证最终字节响应（含 range），不能用 307 的响应头代替。验收：`pnpm test tests/flash-p1-media-routes.test.ts`，另加隔离 R2 兼容端的响应契约测试。
4. **单字/纯符号检索没有规格要求的 SQL 路径。** [分词:105–111](../../apps/web/src/lib/server/search-segmenter.ts#L105-L111) 只构建 FTS MATCH；[规格:291](../superpowers/specs/v5/01-platform.md#L291) 要求参数化、按字面量匹配的 LIKE，且与主检索共用 ACL。实现后用真实查询、授权过滤与字面量语义测试验收；已有 MATCH 用例不能代替。同步 [DDL helper:10–19](../../packages/db/src/fts.ts#L10-L19) 的 tokenizer 定义并明确 0002 的部署迁移入口。验收：`pnpm test tests/flash-p1-search-segmenter.test.ts tests/flash-p1-schema.test.ts`，另加真实查询回归。
5. **加密灾备与恢复完整性未达标。** [备份 CLI:73–112](../../apps/web/scripts/backup-disaster.ts#L73-L112)、[恢复 CLI:13–29](../../apps/web/scripts/restore-verify.ts#L13-L29)、[bundle:109–119](../../apps/web/src/server/backup/bundle.ts#L109-L119)、[bundle:245–348](../../apps/web/src/server/backup/bundle.ts#L245-L348)：连接受控的离线解密/解包和加密 CAS 还原；数据库导出取一致快照，导入前校验数据库 SHA-256，媒体集按 DB 引用核齐，FTS 查询应验证预期命中。清理门闩不得把仅存在的清单当作已验证灾备。验收：`pnpm test tests/flash-p1-backup.test.ts`；在隔离空库/空桶以临时演练密钥实际执行备份→解密→恢复，逐一核对 50 表、FK、作品正文与全部引用媒体 SHA-256，验证缺失/损坏备份不允许清理。当前明文目录恢复测试不可替代此演练。
6. **Windows 校验清理警告。** [FK 检查脚本:149](../../packages/db/src/scripts/db-fk-check.ts#L149) 在检查成功后偶发不能删除临时目录；确认连接关闭和目录清理，不屏蔽约束检查。验收：Windows 端 `pnpm verify` 无清理警告。

## 构建返修定位

| 路由组 | 不兼容的段配置声明 |
| --- | --- |
| 上传 | [状态:5–6](../../apps/web/src/app/api/desk/uploads/[jobId]/route.ts#L5-L6)、[提交:8–9](../../apps/web/src/app/api/desk/uploads/commit/route.ts#L8-L9)、[预签:11–12](../../apps/web/src/app/api/desk/uploads/presign/route.ts#L11-L12) |
| 健康与运维 | [健康:4–5](../../apps/web/src/app/api/health/route.ts#L4-L5)、[清理:7–8](../../apps/web/src/app/api/internal/cleanup-expired/route.ts#L7-L8)、[本地 R2:10–11](../../apps/web/src/app/api/internal/local-r2/[bucket]/[...key]/route.ts#L10-L11)、[重新验证:7–8](../../apps/web/src/app/api/internal/revalidate/route.ts#L7-L8) |
| 媒体 | [世界观:7–8](../../apps/web/src/app/api/media/lore/[universeId]/[file]/route.ts#L7-L8)、[作品:7–8](../../apps/web/src/app/api/media/works/[workRef]/[file]/route.ts#L7-L8)、[共读:7–8](../../apps/web/src/app/api/private/media/books/[bookId]/[file]/route.ts#L7-L8)、[抽屉:7–8](../../apps/web/src/app/api/private/media/drawer/[userId]/[file]/route.ts#L7-L8) |

冻结的防御回归未实测伪造请求、重定向利用或生产对象存储的加密链路；即使 16 条全过，也不构成这些条款的验收。

返修收口：`git diff --exit-code 64c19697c38a450c1b54ad71fdb661c96893731f -- tests/sol-redteam tests/fixtures/sol-redteam-p1.json`、`pnpm verify`、`pnpm build`、加密还原硬门禁及双视角终审均须通过。
