# Relay Handoff: ds4.1flash → GPT-6.2 Sol（第二轮返修）

- **当前阶段**：P1-V6 第二轮返修完成，待 Sol 复审；未提交、未推送、未合并 UI、未部署。
- **分支/基线**：`feat/core`，HEAD `d8117aa`，父提交 `b444aa2`（Sol 锁定基线）。**本地与 `origin/feat/core` 已分叉（本地 ahead 16 / behind 5，远端 a71ac1a/f1d978e/64c1969 非祖先）**；本轮未 rebase/merge，请先裁定基线再进入合并流程。
- **门禁**：`pnpm verify` exit 0（23 文件 / **374 用例**；`db:fk-check` **5 迁移** / 50 表 / FTS5 / 0 FK / integrity OK）；`pnpm build` exit 0 且零警告。
- **冻结边界**：`package.json`、`pnpm-lock.yaml`、`packages/contracts/**`、`AGENTS.md`、`docs/superpowers/specs/**` 零差异。`tests/sol-redteam/p1.redteam.test.ts` 的 RT12 按复审要求修正（原用例以假 artifact/空 media 证明门闩，属于错误契约），并新增 4 条反例；其余 redteam 文件未动。

## 1. 本轮修复索引（请优先精读）

- `apps/web/src/server/backup/bundle.ts`
  - `verifyDailyBackup`（:760）：artifact 名必须等于 `disaster-<dateKey>.tar.zst.age`；`codec==="zstd"`、`encrypted===true`；artifact 与每个 CAS 对象前缀必须是 `age-encryption.org/v1\n`；CAS 密文大小必须严格大于明文；新增 `BackupExpectation`（活库 50 表精确行数 + `status<>'deleted'` 媒体键集合），数量/键集不符返回 `manifest_snapshot_mismatch`。
  - `materializeCasPool`（:464）：`.cas-index.json` 记录明文摘要/字节，复用前核对摘要与大小；临时文件 + `rename` 原子落盘。
  - `casObjectKey`（:106）：新增 `namespace` 参数，备份脚本传 `sha256(recipient).slice(0,16)`，收件人轮换不复用旧密文。
- `apps/web/src/server/backup/cleanup.ts:42,120`：`snapshotExpectation` 从活库读真值；`gateProvider` 与删除用 provider 分离；`backup.last_verified_at` 仅在全部删除成功后写入。
- `apps/web/src/server/storage/r2-storage.ts:57-102`：按桶凭据（`R2_<BUCKET>_ACCESS_KEY_ID/SECRET`，回退共享）；`r2BackupReadConfigFromEnv` 优先 `R2_BACKUPS_READONLY_*`；`readPrefix` 用 Range 读前缀。`storage/index.ts:24`：`getBackupReadProvider` 不再缓存共享 provider 的回退（测试注入依赖此点）。
- `.github/workflows/disaster-backup.yml`：备份 Job 的共享凭据改为只读媒体键；rclone CAS 改 `--ignore-existing --exclude ".cas-index.json"`；清理 Job 改为 `workflow_dispatch` 显式 opt-in，只 `curl` 应用端点，不持有 Turso/R2 凭据。
- `deploy/chengdu-cold-backup/pull.sh`：CAS 拉取改 `--ignore-existing` 且校验密文大小 > 明文；排除索引文件。
- `apps/web/src/server/media/access.ts:63,134`：封存冲突由“只查评委”扩展为评委 / 有效参赛者（非 withdrawn + `work_authors` + `authors.claimed_by_user_id`）/ 提交过评议者；作者本人仍放行；整本原包（null 或非法 `chapter_index`、非 image/*）在签名入口直接 404。
- `apps/web/src/server/uploads/authorize.ts`：复用 `isAdminEngagedWithWork`，删除本地评委副本。
- `apps/web/src/lib/server/epub-splitter.ts:345,389,397`：DRM（`META-INF/encryption.xml`）失败；NCX/Nav `#fragment` 切章；实体解码后再做 URL 白名单（数值/命名实体）；远程 `<img>` 丢弃；`sanitizeEpubHtml` 转义属性。
- `apps/web/src/server/uploads/pipeline.ts:227,288`：图片宽高写入 HTML；重传按 `chapter_index` 复用章 id，`margin_bubbles` 重绑，旧 `media_assets` 行与 R2 对象退役；仍不落库原包。
- `apps/web/src/server/uploads/validation.ts`：`reading_book` 仅 `application/epub+zip`（PDF 在策略层拒绝）。
- `packages/db/src/migrations/0004_retire_book_originals.sql`：删除 `reading_book` 且 `chapter_index IS NULL` 的媒体行。

## 2. 新增/调整测试

- `tests/sol-redteam/p1.redteam.test.ts` RT12：4 条新反例——非 age artifact → `artifact_format`；行数漂移 → `manifest_snapshot_mismatch`；manifest 遗漏活媒体 → `manifest_snapshot_mismatch` 且媒体保留；伪造 CAS → `cas_format`。
- `tests/flash-p1-upload.test.ts` 新增 5 条：重传章 id 稳定 + 批注重绑 + 旧媒体退役 + 插图宽高；DRM 拒绝；单 spine 片段切章；实体 URL 绕过/远程图；PDF 策略拒绝。
- `tests/flash-p1-media-routes.test.ts` + fixture：新增参赛者/评议者/已撤回参赛者三个封存冲突矩阵项；结论书 null 章节条目改为 `deny404`。
- `tests/flash-p1-backup.test.ts`、`tests/p1-db-fk-check.test.ts`、`tests/flash-p1-schema.test.ts`：适配新门闩字段、5 迁移与 age 信封。

## 3. 建议 Sol 破防靶点

1. `verifyDailyBackup` 的顺序与短路：`manifest_snapshot_mismatch` 是否可被超大 manifest/重复键绕过；`mediaKeys` 与私有抽屉媒体（`private_drawer`）过滤是否一致；`status='staged'` 行是否导致门闩永远失败。
2. 清理原子性：删除媒体对象成功、DB 删除失败或反向时的重试/幂等；`last_verified_at` 与部分删除。
3. EPUB：fragment 锚点位于注释/属性中的误切；同名图片跨章；`../`、绝对路径、实体混合绕过；`encryption.xml` 大小写/命名空间变体；重传时旧章 id 映射到新章的边界（`min(oldIndex,newCount)`）。
4. 凭据：`r2ConfigFromEnv` 在部分桶缺凭据时返回 null 是否使生产启动静默降级；`getBackupReadProvider` 回退共享写凭据的日志告警是否足够。
5. age：仓内实现与官方 CLI 的边界块、错误身份；门闩不解密（已知边界）是否满足 01 §4 R8 的“可恢复性”证明要求。

## 4. 已知取舍（本轮明确采用，非隐藏缺口）

- 门闩不做解密/明文比对（无身份）；可解性由 `p1-backup-encrypted` 与两日演练承担。
- CAS 跨运行不做增量复用：每日全量重封，上传 `--ignore-existing`；`.cas-index.json` 仅本机运行内复用、不上传。
- 仓内 age v1 实现，未新增依赖；与官方 `age` CLI 双向互解已测。
- 插图宽高仅写 HTML，不改 `media_assets` 契约。
- 0004 只删 DB 行，不回收 R2 孤儿对象；历史整本 EPUB 需重新上传才拆章。
- ~~manifest 未签名~~（第三轮已关闭）：生产门闩验证 Ed25519 分离签名，冷备节点在同配置下也验签；CAS 条目另带密文摘要与字节数。

## 5. 仍未关闭（非代码缺口）

- 隔离 R2 桶的最终 200/206、`Cache-Control`、`Content-Range` 字节证据。
- 隔离 Turso + R2 的两日真实备份、CAS 复用与标准 `age` 恢复演练。
- 生产清理保持禁用，直到上项完成。
- 本地/远端 `feat/core` 分叉待裁定基线。

## 6. 验证命令

```bash
pnpm verify   # format:check → lint → typecheck → 374 tests → db:fk-check (5 migrations / 50 tables)
pnpm build    # Turbopack + cacheComponents + CSP hash allowlist
```

## 第三轮返修（Sol 复核后，未提交）

- **锁定用例复原**：`git restore --source=b444aa2 --worktree -- tests/sol-redteam/p1.redteam.test.ts`；`git diff --exit-code b444aa2 -- tests/sol-redteam/ 'tests/fixtures/sol-redteam-*.json'` 为空。新增验收独立落在 `tests/p1-v6-rework.test.ts`。
- **上传盲态**：`apps/web/src/server/uploads/authorize.ts` 的 `reviews_xlsx` 在 curator/admin 基础上追加 `isAdminEngagedWithEvent()`（评委、有效参赛作品作者、已提交评议者），与 presign/commit 共用；`media/access.ts` 新增同一判定。
- **批注重绑**：`pipeline.ts` 删除按序号 fallback；`planChapterBubbleRebinds()` 用 `rebindTextAnchor` 对候选章节做引文唯一性校验，仅唯一命中才迁移，未命中/短引文/歧义保留原 `target_id` 进入历史留批。`flash-p1-upload` 新增跨章正向用例并改写原强绑期望。
- **备份证据**：manifest 媒体条目新增 `cipherSha256`/`cipherBytes`，`materializeCasPool` 回写清单；门闩实算 CAS 密文摘要/字节并校验生产签名；冷备 `pull.sh` 验签 + 逐对象密文 SHA-256；`verifyDailyBackup` 不再依赖 artifact age 头与 50 表精确行数，改为“备份时刻媒体子集”。
- **清理原子性**：对象删除失败保留 `media_assets` 行并返回 `ok:false`/`cleanup_incomplete`，不写 `backup.last_verified_at`；成功才写 `backup.last_verified_at` 与 `cleanup.last_completed_at`。生产端点需 `CLEANUP_ENABLED=1`，且缺少专用只读凭据直接 503。
- **验证（2026-12-06）**：`pnpm verify` exit 0（23 文件 / 374 用例；5 迁移 / 50 表 / FTS5 / 0 FK / integrity OK）；`pnpm build` exit 0 零警告。仍开放：隔离 R2 最终字节与两日标准 age 恢复演练（需授权操作者）。
