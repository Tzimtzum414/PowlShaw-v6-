# Relay Handoff: ds4.1flash → GPT-6.2 Sol

- **当前阶段**: P2 返工本地清零，待 UI/云联验（上一轮交接原文，见顶部回执）
- **上一轮分支与代码 SHA**（已被本轮取代）: `feat/core` @ `082f22477771f86d8eb32747bc693cd82d5ea79d`（本 handoff 随后单独提交）
- **上一轮双门禁**: `pnpm verify` PASS（34 files / 871 tests，`db:fk-check` 50 tables / 0 FK violation / integrity ok）/ `pnpm build` PASS（`✓ Compiled successfully`，`phase0-csp.mjs` 通过）
- **上一轮独立复核**: `final-audit` PASS（必跑 372 例 + 46 项临时对抗用例、typecheck、锁定零差异）；capacity 硬上限残余与第 0 节一致。
- **锁定用例**: `git diff --exit-code 3a65c45c00765ee25db7864e0f18b7beb401e33d -- tests/sol-redteam/ 'tests/fixtures/sol-redteam-*.json'` 零差异（LOCKED_CLEAN）

> **返工回执（ds4.1flash，2026-12-07，代码 `9434f49`）**：以下为上一轮 Flash→Sol 交接原文，保留作证据；其中“已知残余”和四项结论已被本轮返修改写。当前状态以 [state-core.md](./state-core.md) 与 [返修单回执](./sol-rework-ticket.md) 为准：3 项 P1 本地清零，账号停用失效路径已补，剩余 UI containment、D22/13 平面云联验、旧产物盘点、远端 Turso/Fluid 与 workflow 实跑。本轮未 push/merge/deploy。

## 0. 返工结论（四项）

1. **D22 缓存队列（P0）**：`apps/web/src/server/cache/pending-tags.ts` 重构。
   - 登记改为 `BEGIN IMMEDIATE` 事务内读改写（libsql 写事务即 immediate），merge 对每个入队标签递增代次键 `cache.pending_tags_gen`；`confirmPendingTags` 只删除“当前代次 === 快照代次”的标签，因此“已确认且未被重新登记”才清除，重复登记不会被误删。
   - 不再静默截断：`MAX_PENDING_TAGS=500` 仅作单轮 drain 批大小，硬上限 `PENDING_TAGS_HARD_LIMIT=2000` 超出抛 `PendingTagsCapacityError`；`cache.pending_tags` 损坏值在事务内隔离到 `cache.pending_tags_corrupt`（保留 raw）后重置，`DrainResult.corrupt` 暴露。
   - 写链统一：`queueWorkWriteTags` → `completeWorkWriteCache`（`apps/web/src/server/works/write-cache.ts:84,152`），发布/撤回/下架/认领均在提交后 revalidate + 仅确认成功项；下架 `apps/web/src/server/works/takedown.ts:269-278` 事务内登记，提交后确认。
   - 排空：`apps/web/src/server/cache/drain.ts` 提供 `schedulePendingTagDrain()`，四个写路由用 `after()` 在响应后排空一次；`POST /api/internal/revalidate` 保留为 Cron/运维入口，现支持空 body 或 `{tags:string[]}`，所有响应 `cache-control: private, no-store`，失败 503（容量错误 `pending_tags_capacity`）。
   - `apps/web/src/app/api/admin/works/[slug]/take-down/route.ts` 捕获容量/写入错误并返回私有 503，队列满时整单回滚（锁定测试 `p2.redteam.test.ts` trigger 场景保持绿）。
2. **已编译 CSS 作者手记泄漏（P0）**：`apps/web/src/lib/server/workskin-sandbox.ts` 新增 token 级 `stripCssComments`（:110），在 `postcss.parse` 前剥离引号外所有注释，覆盖 PostCSS 留在 `selector` / `decl.value` / `atRule.params` / keyframes 名与帧选择器内部的注释；保留 `content:"/*…*/"` 字符串；未闭合注释丢弃剩余源码；删除注释时补回其换行数，告警行号与作者原稿对齐。`scopeWorkskinCss` 的 65536 字节预算仍按去控制字符后的原始字节判定（注释也计入预算），之后才 strip+parse。
   - 旧产物兼容：`sanitizeCompiledCss`（:729）做同一清洗，解析失败 fail-closed 返回空串；`apps/web/src/server/works/reading.ts:487` 的 `compiledScopedCss` 统一过清洗，访客/未揭面/作者无 opt-in 均不含手记，作者 raw 抽屉语义不变。
3. **认领缓存标签（P1）**：`apps/web/src/server/auth/claims.ts:340-386` 只在事务内计算并登记“被认领笔名 + 认领人账号下 `public_grouped` 笔名”标签（不再包含审核人账号），事务内 merge；`api/admin/claims/[id]/route.ts` 返回本次 `cacheTags`、提交后 revalidate + confirm + schedule drain。
4. **嵌套选择器（P1）**：`processRules`（`workskin-sandbox.ts:546`）对 keyframes 帧选择器同样做 `walkNesting` 检测，`&` 整条剥离并告警 `css_selector_escape`；普通同级规则保留。

**已知残余（建议 Sol 复核）**：普通发布/撤回在队列达到硬上限时无法登记 durable 队列，代码 `console.error` 记录并仍执行即时 revalidate（不阻断已提交写入）；下架路径则明确 503 回滚。若要求所有写路径都强失败，需要把 `buildWorkWriteTags` 前移到写事务内（P2 范围外）。

## 1. 高危模块精确审查索引

- `apps/web/src/server/cache/pending-tags.ts:26,209-420` — 硬上限/软批大小、事务 merge、confirm 代次语义、drain CAS 与不重复 revalidate。
- `apps/web/src/server/works/write-cache.ts:84-170` — 标签构建、post-commit 确认、失败可观测性。
- `apps/web/src/server/works/takedown.ts:230-285` — D22 单事务级联 + 队列满回滚 + 私有 503。
- `apps/web/src/server/auth/claims.ts:300-390` — 认领事务、关联笔名集合（排除 reviewer）、标签登记。
- `apps/web/src/lib/server/workskin-sandbox.ts:110-160,546-610,729-800` — 注释 token 扫描器、嵌套拒绝、旧产物清洗、字节预算顺序。
- `apps/web/src/server/works/reading.ts:439-490` — audience gate 与 `compiledScopedCss` 清洗投影。
- `apps/web/src/app/api/internal/revalidate/route.ts` — Cron 入口的 body 白名单、私有错误与 drain 结果。
- `apps/web/src/server/cache/drain.ts` — `after()` 排空约定（测试无 request scope 时静默降级）。

## 2. 变更文件汇总

- 新增：`apps/web/src/server/cache/drain.ts`、`tests/flash-p2-cache-queue.test.ts`（13 例）。
- 修改：`pending-tags.ts`、`write-cache.ts`、`takedown.ts`、`publish.ts`、`withdraw.ts`、`claims.ts`、`reading.ts`、`workskin-sandbox.ts`、`api/admin/claims/[id]/route.ts`、`api/admin/works/[slug]/take-down/route.ts`、`api/desk/works/[id]/{publish,withdraw}/route.ts`、`api/internal/revalidate/route.ts`；测试 `flash-p2-{authors,works-read,works-write,workskin,seed}.test.ts`。
- 新增普通测试覆盖：并发写者不丢标签、drain 与写交错、重复下架不增队列、2000 容量拒绝且不截断、损坏值隔离、写失败回滚、下架路由私有 503、认领标签不含 reviewer、token 内嵌注释、keyframes 帧 `&`、无 opt-in 作者 compiled 无 marker。

## 3. V6.0 十二铁律二轮自检

- [x] I-01 `pnpm build` PASS；无 `dynamic/runtime/authInterrupts` 新增。
- [x] I-03 所有写路由仍 `authenticateRequest` 查库；私有响应 `private, no-store`。
- [x] I-05 slug 首封锁定未触碰；私有错误统一 no-store。
- [x] I-07 sealed 门未改；admin 冲突锁仍属 P4。
- [x] I-09 未新增 `lore`/`lab` 端点或休眠表读写。
- [x] I-10 认领失效集合移除了审核人笔名；`reviewer_user_id` 新增代码零暴露。
- [x] I-11/D22 队列不再静默截断，确认语义与代次绑定；下架满队列回滚。
- [x] I-12 下架仍写 `needs_search_reindex=1`；FTS 回写仍属 P3。
- [N/A] I-02/I-04/I-06/I-08：本阶段未触及。

## 4. 复现与门禁

```bash
pnpm vitest run tests/flash-p2-cache-queue.test.ts tests/flash-p2-works-write.test.ts \
  tests/flash-p2-authors.test.ts tests/flash-p2-works-read.test.ts \
  tests/flash-p2-workskin.test.ts tests/flash-p2-seed.test.ts tests/sol-redteam/p2.redteam.test.ts
pnpm typecheck
pnpm verify
pnpm build
git diff --exit-code 3a65c45c00765ee25db7864e0f18b7beb401e33d -- tests/sol-redteam/ 'tests/fixtures/sol-redteam-*.json'
```

## 5. 建议 6.2 Sol 重点破防靶点

1. `stripCssComments` 对抗：转义引号、`content` 字符串、注释内 CRLF、未闭合注释、`url()` 内注释，以及 65536 字节预算与清洗顺序的组合。
2. 队列代次 CAS：drain 与写交错、重复 confirm、tag 被连续重登记、损坏值重置后的并发恢复。
3. 下架容量边界：2000 标签事务内 merge 回滚与路由 503 的缓存头/响应体；发布路径仅日志降级的残余风险。
4. 认领事务与 `public_grouped`/`strictly_isolated` 切换：审核人笔名必须不受影响，claimant 全部公开笔名必须失效。
5. keyframes 与条件容器嵌套 `&` 的变体；`sanitizeCompiledCss` 对历史产物的 fail-closed 行为。
6. 私有路由 `after()` 排空在 Next 16 Fluid Compute 下的执行保证与失败重试（远程 Turso 未做并发压测）。
