# Flash P1 Tasks — 50 表底座 / FTS5 / 首字节门禁 / 双模三桶 / 三层灾备

> Owner: ds4.1flash · Branch: feat/core · 状态机: 每任务先测后写，绿一组再推进。
> 状态: **P1 全部完成** · `pnpm verify` EXIT 0 · vitest 296 passed（P1 新增 178）· db:fk-check 50 表 0 违规。
> 单一真源: `docs/handoff/DS41FLASH-EXECUTION-SPEC.md` §3【P1】、`docs/superpowers/specs/v5/00–09`。

- [x] **T-1.1 50 表 Drizzle Schema + 连接工厂 + FK 检查 + 本地种子**
  - Owned: `packages/db/**`, `apps/web/scripts/db-fk-check.ts`, `apps/web/scripts/seed-local.ts`
  - Verify: `pnpm vitest run tests/flash-p1-schema.test.ts` → `pnpm typecheck`
- [x] **T-1.2 双列保序 FTS5 分词器 + `/api/health`**
  - Owned: `apps/web/src/lib/server/search-segmenter.ts`, `packages/db/src/fts.ts`, `apps/web/src/server/health.ts`, `apps/web/src/app/api/health/route.ts`
  - Verify: `pnpm vitest run tests/flash-p1-search-segmenter.test.ts tests/flash-p1-health.test.ts` → `pnpm typecheck`
- [x] **T-1.3 双模三桶存储 + upload_jobs 租约/Fencing + 4 条验权媒体路由**
  - Owned: `apps/web/src/server/storage/**`, `apps/web/src/server/uploads/**`, `apps/web/src/app/api/desk/uploads/**`, `apps/web/src/app/api/media/**`, `apps/web/src/app/api/private/media/**`, `apps/web/src/app/api/internal/local-r2/**`
  - Verify: `pnpm vitest run tests/flash-p1-upload.test.ts tests/flash-p1-media-routes.test.ts` → `pnpm typecheck`
- [x] **T-1.4 `src/proxy.ts` 首字节门禁 + HMAC + revalidate 补偿**
  - Owned: `apps/web/src/proxy.ts`, `apps/web/src/server/proxy/**`, `apps/web/src/server/auth/session.ts`, `apps/web/src/server/cache/pending-tags.ts`, `apps/web/src/app/api/internal/revalidate/route.ts`
  - Verify: `pnpm vitest run tests/flash-p1-proxy.test.ts` → `pnpm typecheck`
- [x] **T-1.5 三层灾备 + 分权清理 + 冷备/CI**
  - Owned: `apps/web/src/server/backup/**`, `apps/web/scripts/backup-disaster.ts`, `backup-sovereign.ts`, `restore-verify.ts`, `cleanup-expired.ts`, `apps/web/src/app/api/internal/cleanup-expired/route.ts`, `deploy/chengdu-cold-backup/**`, `.github/workflows/{ci,disaster-backup}.yml`
  - Verify: `pnpm vitest run tests/flash-p1-backup.test.ts` → `pnpm typecheck`
- [x] **T-1.6 堆量测试网收口（≥ 90 用例）**
  - Owned: `tests/fixtures/flash-p1-*.json`, `tests/flash-p1-*.test.ts`
  - Verify: `pnpm test`（全量）
- [x] **T-1.7 全仓门禁 + 十二铁律自检 + 提交 + 交接单**
  - Verify: `pnpm verify`；`docs/handoff/relay-flash-to-sol.md`

## 依赖顺序
T-1.1 → T-1.2 → T-1.3 → T-1.4 → T-1.5 → T-1.6 → T-1.7（共享 `packages/db/src/index.ts`、`server/**/index.ts` 串行收口）。
