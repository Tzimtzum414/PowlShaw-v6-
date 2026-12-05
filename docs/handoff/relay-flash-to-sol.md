# Relay Handoff: ds4.1flash → GPT-6.2 Sol

- **当前阶段**: P1-V6 增量对齐（P1 完成，待 Sol 封板）
- **分支与最新 Commit SHA**: `feat/core` @ `9daf0e92a0603971397a7de4da6180da7d6c1b76`
- **双门禁状态**: `pnpm verify` PASS（339 tests / 22 files，db:fk-check 4 migrations / 50 表 / 0 FK） / `pnpm build` PASS（Next 16.4.6 Turbopack，含 `/api/media/prologue/audio`，无 lore 路由）

## 1. 高危模块精确审查索引（请 Sol 优先精读）
- `packages/db/src/migrations/0003_v6_delta.sql:1-73` — `reviews`/`salon_posts` 重建、`judge_id` NULLABLE SET NULL、两条部分唯一索引、FK PRAGMA 关开。
- `apps/web/src/proxy.ts:90-177` — 308 在 secret/DB 之前；`/lab/*` 404；`/_lore-teaser` 404 且不触 DB；HMAC 403 保留。
- `apps/web/src/server/proxy/v6-redirects.ts:11-30`、`gate.ts:285-321` — 跳转解析与 query 保留；`evaluateGate` 去 lore 后 desk→reading→works→pass。
- `apps/web/src/server/media/prologue-audio.ts:12-59` — asset_key 解析、120s 签名、Range、同源 307 与 503 降级。
- `apps/web/src/server/backup/bundle.ts:159-244` — 剥 `sessions`/`private_drawer`/敏感列；`writeSovereignArchive` sha256。

## 2. 常规与外围变更文件汇总（已通过 Flash 堆量测试）
- `server/{media/access,uploads/*,proxy/internal-signature}`、`lib/server/search-literal.ts`、`schema/*`、`seed-local.ts` 删 D73 活跃分支；`scripts/backup-sovereign.ts` 增 `--database-url` 脱敏路径；`tests/flash-p1-*`、`tests/p1-backup-sovereign`、fixtures 同步。

## 3. V6.0 十二铁律二轮自检打勾表
- [x] I-01 ✅ 16.4.6/19.3、308 + rewrite 403、build 过
- [x] I-02/I-03/I-04/I-06/I-08/I-11/I-12 N/A（本阶段未触及 cron、写鉴权、门廊缓存、提问箱、共读 SQL、气泡、揭面回写；`search-literal` 仅删 lore kind，`_s_` 路径未改）
- [x] I-05 ✅ 未动 slug/媒体命名；prologue 固定 private 缓存头
- [x] I-07 ✅ sealed 逻辑原样，proxy 测试仍绿
- [x] I-09 ✅ 删 `lore.mode`/`_lore-teaser` rewrite/`/api/media/lore`；`/lore*` 308、`/lab/*` 404 及测试
- [x] I-10 ✅ `judge_id` 可空 SET NULL + 双索引；主权归档剥 `reviewer_user_id` 测试

## 4. 建议 6.2 Sol 重点破防红队的 3–5 个风险靶点
1. `0003` 重建 `reviews`/`salon_posts` 是否丢触发器、索引或列默认值，失败时 FK PRAGMA 是否回滚。
2. `resolveV6StaticRedirect` 拼接 `search` 是否存在开放重定向或 CRLF/query 注入。
3. prologue audio 同源 307 是否可被外部 Host 利用，Range 签名与 120s TTL 是否一致。
4. 主权归档仅剥列，能否由 `judge_display_name` 与评议行反推 `reviewer_user_id`。
5. 删除 lore 后 `evaluateGate` 的 fail-closed/rewrite 联合类型是否有遗漏分支。
