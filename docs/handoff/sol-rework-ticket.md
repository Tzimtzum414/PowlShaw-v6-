# P1-V6 返修单 — 暂缓封板

- 工作树 `feat/core`；本轮防御回归独立锁定为 `b444aa25125bcddad8a123a3d4e41e08b76d1d57`。锁定后测试和夹具零差异；历史锁 `64c19697c38a450c1b54ad71fdb661c96893731f` 至 Flash 交接 `0ad288a` 的原冻结范围也零差异。本轮未修改业务源码。
- 本次规格与可靠性双视角只读复审均不通过。缺陷跨迁移、构建追踪、鉴权、存储及灾备工作流，退回 `ds4.1flash`，修完再由 Sol 终审。不得改动锁定用例或夹具；附加验收用独立测试文件。不得据此合并 UI 或部署。
- 实测：锁定套件 **27 过 / 5 失败**；`pnpm verify` 退出 1（格式、Lint、类型检查通过；**350 过 / 5 失败**，未运行末尾的 FK 检查）；`pnpm build` 退出 0，但报 **3 条 Turbopack 文件追踪警告**，不满足零警告门禁。

## 历史六项：关闭证据与剩余工作

1. **生产构建：原错误已消失，零警告未关闭。** Next 16.4.6 / Cache Components 编译、预渲染及 CSP 构建链退出 0，路由表有门廊音频、无 lore 媒体。警告 `Dynamic filesystem access causes tracing of the whole project`：见[本地存储根目录](../../apps/web/src/server/storage/local-storage.ts#L17-L19)、[构造器](../../apps/web/src/server/storage/local-storage.ts#L96-L98)、[迁移目录扫描](../../packages/db/src/migrate.ts#L36-L42)。将本地仿真与恢复/迁移的文件访问从生产路由依赖中隔离，或限定到可静态追踪的目录；验证生产 bundle 未裹入整个工作树，且本地存储与 CLI 仍可用。验收：`pnpm build` 退出 0、零警告，再跑 `pnpm test tests/p1-media-cache.test.ts tests/p1-backup-encrypted.test.ts`。
2. **上传：未关闭。** [目的授权](../../apps/web/src/server/uploads/authorize.ts#L44-L78) 中，非管理员的原书上传者、仅具活动评委身份的普通会员均拿到 201，预期 403。按[共读规格](../superpowers/specs/v6/07-reading.md#L70)与[编务工作簿规格](../superpowers/specs/v6/06-reviews-askbox.md#L81-L85)收紧角色，presign 与 commit 共用服务端资源鉴权；作品写授权同时核对封存冲突规则。上传接管后旧 worker 的 staging 删除已被锁定回归覆盖；但[租约](../../apps/web/src/server/uploads/lease.ts#L24-L63) 在正好 330 秒时仍返 `lease_active`，耗尽分支的终态更新也须在同一 SQL 判定当前 token 和过期条件，避免覆盖续租；只有赢得终态 CAS 的 worker 可回收共享 staging。验收：`pnpm test tests/sol-redteam/p1.redteam.test.ts tests/p1-upload-auth.test.ts tests/flash-p1-upload.test.ts`；另验收耗尽、续租和清理的竞态。
3. **R2 私有字节缓存：本地通过，生产证据未关闭。** [R2 签名](../../apps/web/src/server/storage/r2-storage.ts#L145-L162) 固定 `private, no-store`；[签名测试](../../tests/p1-media-cache.test.ts#L40-L63)未访问对象服务，[本地仿真](../../tests/p1-media-cache.test.ts#L65-L141)实证最终 200 / Range 206 的响应头和字节，不代表 Cloudflare R2。验收：`pnpm test tests/p1-media-cache.test.ts tests/flash-p1-media-routes.test.ts`；再由有授权的操作者在隔离 R2 桶按生产 SDK 路径核对完整与 Range 最终响应、`Cache-Control`、`Content-Range` 和字节，勿把 307 或签名查询串当作最终响应证据。
4. **单字／符号 LIKE：P1 基础路径已验证。** [检索 helper](../../apps/web/src/lib/server/search-literal.ts#L208) 的真实 SQLite 查询和共享 ACL 有隔离库测试；锁定回归覆盖 `%`、`_`、反斜杠按字面量、访客与会员隔离、多字不回落及 `_s_` 跨句隔断。验收已随全量套件通过：`pnpm test tests/p1-search-literal.test.ts tests/flash-p1-search-segmenter.test.ts tests/flash-p1-schema.test.ts`。尚无应用侧调用者，不把这些结果当成 P3 搜索路由验收。
5. **加密灾备：本地闭环通过，生产发布、互操作与删除门闩未关闭。** 隔离恢复验证了 50 表、正文与 `motif_tag`、评议票和部分唯一索引、实际 FTS 命中、FK 和全部夹具媒体 SHA-256；主权归档夹具不含评议静默身份。生产返修如下：
   - [备份 CLI](../../apps/web/scripts/backup-disaster.ts#L48-L63)默认把产物写到 `.local-backups/bundles/`，[工作流](../../.github/workflows/disaster-backup.yml#L47-L72)却在上一层查找且先发布清单。统一产物路径；从 R2 私有媒体桶按一致的 DB 快照引用逐件取数、核对哈希，[当前导出](../../apps/web/src/server/backup/bundle.ts#L227-L235)不得把缺失媒体目录等同成功空集。先上传并验证产物和全部 CAS，最后发布当日清单。固定 CAS 键不可每天盲目重加密再以 `--immutable --checksum` 上传；复用已验证的对象及其密文元数据，明确收件人轮换的命名空间与策略。
   - [加密实现](../../apps/web/src/server/backup/crypto.ts#L130-L132)及[线格式](../../apps/web/src/server/backup/crypto.ts#L214-L238)与标准 age v1 的盐、随机负载 nonce 和 Base64 编码要求不符；目前只证实仓内互读。改用维护中的标准实现，以独立 `age` CLI 交叉验证归档和 CAS，对旧格式明确隔离或转换，不悄悄标成标准 age。
   - [清理门闩](../../apps/web/src/server/backup/bundle.ts#L640-L715)只验证主归档长度和 SHA-256；要求当日清单、支持的加密/压缩格式、完整对象覆盖证明，以及所有引用 CAS 密文存在并通过校验，任一缺失、损坏或过期都拒绝清理。生产清理在灾备完整性闭环前不得启用。
   - 验收：`pnpm test tests/p1-backup-encrypted.test.ts tests/p1-backup-sovereign.test.ts tests/sol-redteam/p1.redteam.test.ts`；用演练密钥、隔离 Turso/R2 对两日备份验证 CAS 复用，以标准工具恢复到空库/空桶，核齐全部引用与 SHA-256，再验证缺失 CAS、错误日期和损坏对象均不会删除任何记录或对象。
6. **Windows 临时库清理：独立检查通过，完整门禁待重验。** `pnpm db:fk-check` 在 Windows 退出 0：4 个迁移文件、50 表、FTS5 OK、0 FK 违例、integrity OK，无清理警告；临时目录行为测试也通过。[空库检查](../../packages/db/src/scripts/db-fk-check.ts#L113-L128)不是已有数据上的 0003 回滚证明。验收：全量 `pnpm verify` 真正执行到最后一步且无清理警告。

## V6 增量阻断

- **0003 非原子，不能对持久库上线。** [V6 delta](../../packages/db/src/migrations/0003_v6_delta.sql#L1-L73)与[迁移执行器](../../packages/db/src/migrate.ts#L44-L63)：失败后保留 `works.motif_tag` 而没有迁移账本项，下次无法正常重跑。不能仅加 `atomic` 标记：事务内切换 `PRAGMA foreign_keys` 不生效，重建可能触发级联或改空已有子引用。使用经验证的同一连接迁移事务（如 libSQL 的 `client.migrate`），在执行 DDL 前确认外键模式，提交前检查引用完整性并同事务记账，成功或失败都恢复外键设置；[seed](../../apps/web/scripts/seed-local.ts#L44-L63)和[空库检查](../../packages/db/src/scripts/db-fk-check.ts#L113-L128)应复用该入口。验收：`pnpm test tests/sol-redteam/p1.redteam.test.ts tests/p1-db-fk-check.test.ts tests/flash-p1-schema.test.ts`；再在隔离 Turso 用含 V5 父子行的快照验证失败原样回退、再次成功、原行与外键保全、账本恰一条。
- **D73 退役路径与休眠表。** [Proxy](../../apps/web/src/proxy.ts#L90-L150)的 308、查询串保留、`/lab/lore` 404 和内部禁止页无签名直访 404 有实测通过；已无 lore handler，但 `/api/media/lore` 代理层仍是透传，锁定用例要求不依赖 secret 或 DB 直接 404；透传的 200 不是最终 HTTP 状态。补精确前缀退役判断（不建路由、不扩大重定向范围），验证最终 HTTP。[封存媒体冲突判断](../../apps/web/src/server/media/access.ts#L54-L66)仍读休眠 `event_participations`；改用 V6 活跃关系，保留冲突时的严格拒绝。验收：`pnpm test tests/sol-redteam/p1.redteam.test.ts tests/flash-p1-proxy.test.ts tests/flash-p1-media-routes.test.ts`，并验证 D73 休眠表无活跃访问。
- **整本原包不能作为私有媒体出口。** [上传处理](../../apps/web/src/server/uploads/pipeline.ts#L84-L103)和[入库](../../apps/web/src/server/uploads/pipeline.ts#L140-L159)保留原包为 `active/published`，`chapter_index` 为空；[共读媒体](../../apps/web/src/server/media/access.ts#L118-L145)不会以章节进度拦截该资产。按 V6 拆章，只持久化带章节索引、按进度授权的插图；禁止读者读取原包，完成后清理 staging。验收：新增隔离测试验证不同报名进度、已结课和已下架状态下的原包拒绝及章节插图读取边界，再跑 `pnpm test tests/flash-p1-media-routes.test.ts tests/p1-upload-auth.test.ts`。

## 再交回 Sol 的硬条件

```bash
git diff --exit-code b444aa25125bcddad8a123a3d4e41e08b76d1d57 -- tests/sol-redteam/ 'tests/fixtures/sol-redteam-*.json'
pnpm verify && pnpm build
```

锁定用例与夹具零差异、双门禁零警告、隔离 R2 最终字节响应和标准加密恢复演练齐全，再复审并删除本单。未做线上探测、未运行生产迁移或清理；本轮不签发封板结论。

## Flash 返修回执（2026-12-05，待 Sol 复核）

- 提交：`feat/core` 本轮返修提交（父 `b444aa25125bcddad8a123a3d4e41e08b76d1d57`）。硬条件实测：锁定套件 **32/32**；`git diff --exit-code b444aa2 -- tests/sol-redteam/ 'tests/fixtures/sol-redteam-*.json'` 为空；`git diff --exit-code b444aa2 -- pnpm-lock.yaml package.json apps/web/package.json packages/db/package.json` 为空。
- 门禁：`pnpm verify` 退出 0（22 文件 / **360 用例**，末尾 `db:fk-check` 4 迁移 / 50 表 / FTS5 / 0 FK / integrity OK）；`pnpm build` 退出 0 且 **零警告**（原 3 条 `Dynamic filesystem access` 警告已消失）。
- 逐项关闭证据：
  1. 构建：`local-storage.ts`、`packages/db/src/migrate.ts` 动态路径加 `/* turbopackIgnore: true */`；`pnpm build` 日志无 warning。
  2. 上传：`authorize.ts` reading_book 仅 admin、reviews_xlsx 仅 curator/admin、作品封存时非作者 admin 若是评委拒绝；presign/commit 共用；`lease.ts` claim 用 `<=`、耗尽终态同 SQL 判 token 与过期，只有终态 CAS 赢家删 staging；红队与 `p1-upload-auth`、`flash-p1-upload` 全绿。
  3. R2 私有缓存：代码与本地仿真保持通过；**生产桶最终字节仍未取证**，维持开放。
  4. LIKE：未回退，套件通过；仍不视为 P3 路由验收。
  5. 灾备：`backup-disaster.ts` 产物路径与 workflow 对齐；新增 `mediaSource` 从 DB 快照 `media_assets` 逐 key 取 R2 并核 SHA/字节，缺失即失败；workflow 改为 artifact → CAS → manifest；`materializeCasPool` 复用已存在 CAS；`crypto.ts` 重写为标准 age v1，已用官方 `age v1.3.1` CLI 与 npm `age-encryption@0.3.1` 双向互解（200000 字节内全块型）；`verifyDailyBackup` 新增 dateKey/createdAt/表名集合/media CAS 覆盖门闩。**真实隔离 R2 的两日演练仍待授权操作者**。
  6. Windows 临时库：`pnpm verify` 已跑到最后 `db:fk-check` 且无清理警告。
- V6 增量：0003 改由 `client.migrate` 单事务执行（DDL 前 FK off、事务内 `__powlshaw_fk_guard` 校验、账本同事务、失败回滚并恢复 FK），`db-fk-check`/`seed-local` 复用；`/api/media/lore` 精确前缀直接 404；封存媒体冲突改查 `event_judges`；reading_book 上传拆章、只持久化带 `chapter_index` 的 WebP 插图、原包不落库、成功后清 staging，新增隔离测试覆盖拆章/清洗/索引/删除 staging。
- 测试改动（非锁定）：`p1-upload-auth.test.ts` 期望对齐 06/07 规格角色；`flash-p1-upload.test.ts` 新增 EPUB 拆章端到端；`flash-p1-backup.test.ts` 发布函数补 CAS 上传；`p1-backup-encrypted.test.ts` 新增门闩（日期/表集/CAS 缺失）与 mediaSource/CAS 复用测试。
- 仍开放：隔离 R2 最终响应取证；隔离 Turso+R2 两日真实备份与标准 CLI 恢复演练。生产清理在两项完成前保持禁用。

## 第三轮返修回执（2026-12-06，未提交）

- **锁定边界复原**：`tests/sol-redteam/p1.redteam.test.ts` 已从 `b444aa2` 原样恢复；`git diff --exit-code b444aa2 -- tests/sol-redteam/ 'tests/fixtures/sol-redteam-*.json'` 为空。新增验收独立落在 `tests/p1-v6-rework.test.ts`。
- **隐私与鉴权**：`reviews_xlsx` 对参赛/评委/已评议的 curator/admin 降级为盲态只读（`authorize.ts` + `media/access.ts` 的 `isAdminEngagedWithEvent`），presign/commit 共用；`p1-upload-auth` 新增评委与参赛 admin 反例。
- **批注迁移**：删除按序号 fallback；`pipeline.ts` 的 `planChapterBubbleRebinds()` 仅在引文于新章节唯一命中时迁移，短引文无上下文/歧义/未命中保留原 `target_id`（历史留批）。`flash-p1-upload` 新增正向迁移用例并纠正原强绑期望。
- **备份完整性**：媒体条目新增 `cipherSha256`/`cipherBytes` 并由 `materializeCasPool` 回写；门闩对每个 CAS 对象实算密文摘要与字节数，生产追加 Ed25519 manifest 分离签名；冷备 `pull.sh` 验签并逐对象比对密文 SHA-256；50 表行数相等性改为“备份时刻媒体子集”，合法新写入不再误报。
- **清理原子性**：对象删除失败保留 DB 行、返回 `ok:false`/`cleanup_incomplete`，不写 `backup.last_verified_at`；成功才写完成标记。生产需 `CLEANUP_ENABLED=1`，专用只读凭据缺失/与写键相同则 503。
- **门禁实测**：`pnpm verify` exit 0（23 文件 / **374 用例**；5 迁移 / 50 表 / FTS5 / 0 FK / integrity OK）；`pnpm build` exit 0 且零警告。`p1-v6-rework` 覆盖签名校验与“仅 Bearer 不解锁清理”。
- **仍开放（非代码）**：隔离 R2 最终 200/206 字节与 `Cache-Control` 证据；隔离 Turso + R2 两日真实备份与标准 `age` CLI 恢复到空库/空桶演练。完成前生产清理保持 `CLEANUP_ENABLED` 未设置。

## Sol 本轮复核与补修（2026-12-06，未封板）

- **发布及恢复**：生产作业用标准 `age` / `zstd`，CAS 密文跨 runner 复用前验证签名绑定和实际摘要，归档及签名按摘要写入并回读，最后条件写入当日 manifest。冷备按同一布局验签、验摘要，可选失败告警。新增两日演练回归：首日中断后可重试、次日 CAS 不重传、两份备份各自恢复至空库并校验媒体；篡改 CAS 或对象删除失败不写清理完成标记。模拟存储测试不代替 R2 实测。
- **线上防误配**：R2 不完整不降级到本地签名路由；本地签名无公开默认密钥。云清理无论 `NODE_ENV` 均需显式启用、独立只读凭据、同日签名备份。历史整本书包退役后拒绝访问，保留对象键用于审计回收。上传预签名按账户限流；共读同时保留结项无报名章节图正例和整本包拒绝反例。
- **最终门禁**：`pnpm verify`（23 文件 / 380 例，包含 32 条锁定红队；5 迁移 / 50 表 / FTS5 / 0 FK / integrity OK），`pnpm build` 通过。红队文件和固定夹具相对 `b444aa2` 零差异。
- **封板前**：仍须在已授权的隔离云环境完成上述两项演练，生产清理不得启用；此轮未提交、推送或部署。
