# Relay Handoff: ds4.1flash → GPT-6.2 Sol

- **当前阶段**：P1-V6 返修完成，待 Sol 终审封板（未合并 UI、未部署）。
- **分支**：`feat/core`，返修提交父级 `b444aa25125bcddad8a123a3d4e41e08b76d1d57`（Sol 锁定基线）。
- **门禁**：`pnpm verify` exit 0（22 文件 / 360 用例；db:fk-check 4 迁移 / 50 表 / FTS5 / 0 FK / integrity OK）；`pnpm build` exit 0，零警告。
- **冻结差异**：`tests/sol-redteam/**`、`tests/fixtures/sol-redteam-*.json`、`pnpm-lock.yaml`、各 `package.json` 相对 `b444aa2` 均零差异。

## 1. 本轮修复索引（请优先精读）

- `packages/db/src/migrate.ts:36-96` — 统一 `client.migrate([...statements, FK_GUARD, ledger])`；`FK_GUARD` 用 TEMP 表 + `CHECK(violations = 0)` 在事务内执行 `pragma_foreign_key_check`；失败回滚后恢复 `foreign_keys=ON`。`db-fk-check.ts`、`seed-local.ts` 删除自带执行器改为复用。
- `apps/web/src/server/uploads/authorize.ts:??` — reading_book 仅 admin；reviews_xlsx 仅 curator/admin；`submitted_sealed` 下非作者 admin 若为该活动评委则拒绝。
- `apps/web/src/server/uploads/lease.ts` — claim 过期比较 `<=`；耗尽终态 `WHERE status='processing' AND attempt_count=? AND processing_started_at<=?`。
- `apps/web/src/server/uploads/pipeline.ts` — reading_book 分支：`splitEpub` → sanitize → 1x1 以上插图 `processImage` 转 WebP 写 `cas/reading_book/<fence>/` → 事务内删旧章、插章、插 `media_assets(chapter_index, scope='published')`、更新 `total_chapters`；EPUB 原包不写；失败清理已写对象。上传一般路径不变。
- `apps/web/src/lib/server/epub-splitter.ts` — fflate 解包、container/OPF/spine 解析、标签/属性 allowlist（去 script/style/on*/style/class/id/javascript:）、按 spine 顺序产章、图片去重并保留原始 `src` 供回写。
- `apps/web/src/server/backup/crypto.ts:1-320` — 标准 age v1：X25519 HKDF salt=`share||recipient`、header MAC、随机 16B payload nonce、`HKDF(fileKey, nonce, "payload")`、11B BE STREAM 计数 + last、无 padding base64；解密尝试多 stanza。官方 `age v1.3.1` CLI 双向互解已实测（临时目录 `%TEMP%\ageverify`，非仓库依赖）。
- `apps/web/src/server/backup/bundle.ts:329-500,640-780` — `mediaSource` 从 DB 快照取媒体并核 SHA/字节（缺失聚合失败）；`materializeCasPool` 跳过已存在非空 CAS；`verifyDailyBackup` 增加日戳/北京时间日/表名集合/CAS 存在性门闩，artifact 校验前移保持旧 reason。
- `apps/web/scripts/backup-disaster.ts` — `--media-source r2|local`，默认按 R2 环境自动选；artifact 回到 `bundleDir/../disaster-<date>.tar.zst.age`。
- `.github/workflows/disaster-backup.yml` — glob 改 `.local-backups/bundles/`；顺序 artifact → CAS → manifest。
- `apps/web/src/server/proxy/v6-redirects.ts` + `apps/web/src/proxy.ts` — `/api/media/lore` 精确前缀与 `/api/media/lore/*` 直接 404，不触 secret/DB。
- `apps/web/src/server/media/access.ts` — 封存冲突只查 `event_judges`，不再读休眠 `event_participations`。

## 2. 新增/调整测试

- 新增 `flash-p1-upload`：EPUB 拆章、脚本剥离、图片 `src` 回写私有路由、`chapter_index`/`scope`、`total_chapters`、staging 删除、无 EPUB 资产。
- 新增 `p1-backup-encrypted`：日期不符 `manifest_date_mismatch`、表集漂移 `manifest_tables`、CAS 缺失 `cas_missing`；`mediaSource` 仅取引用 key、缺失即失败、CAS 二次调用 mtime 不变。
- 调整 `p1-upload-auth` 期望到 V6 角色矩阵；`flash-p1-backup` 发布补 CAS 上传。

## 3. 建议 Sol 破防靶点

1. `client.migrate` 在远程 Turso（HTTP/WS）上失败事务是否真回滚、`PRAGMA foreign_keys` 是否恢复；TEMP 表 guard 是否会因连接池复用残留。
2. EPUB：超长 spine、重复 href、`../` 路径、实体编码 src、SVG/大图、同名图片跨章、XHTML 命名空间；sanitize 后是否仍可注入。
3. 备份门闩：manifest 中 `artifact` 合法但 CAS 未覆盖、dateKey 跨时区、重复 storageKey、55 表/空表 dump；`mediaSource` 与 DB 快照不一致。
4. age：与官方 CLI 的边界块（65535/65536/65537）、多收件人、错误身份；旧格式归档的识别与拒绝。
5. 租约：同毫秒续租/耗尽竞态、staging 删除权、reading_book 重传时旧章节/旧媒体残留。

## 4. 仍未关闭（非代码缺口）

- 隔离 Cloudflare R2 桶的最终 200/206、`Cache-Control`、`Content-Range`、字节证据。
- 隔离 Turso + R2 的两日真实备份、CAS 复用与标准 `age` 恢复到空库/空桶演练。
- 生产清理保持禁用，直到上项完成。
