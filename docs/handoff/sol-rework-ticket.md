# P2 Core 返工单 — 未封板

复核基线：[Flash 交接](./relay-flash-to-sol.md) `9281463`（代码 `082f224`）；本轮代码点修 `4531ca8`。规格/架构与状态/可靠性独立复核均未确认 P0；下列 P1 和跨阶段证据缺口仍阻止封板。锁定用例、门禁数据见 [Core 状态](./state-core.md)。

## 状态、安全与可靠性

1. **P1 · 发布、撤回提交与失效登记脱节。** [发布](../../apps/web/src/server/works/publish.ts#L682-L699)与[撤回](../../apps/web/src/server/works/withdraw.ts#L156-L224)先提交业务，再经[写后入队](../../apps/web/src/server/works/write-cache.ts#L84-L102)登记；入队失败只记日志，撤回标签的作者集合也不是事务快照。将标签构建、受影响作者集合的读取和 `mergePendingTagsInTransaction` 与业务变更放在同一事务；登记失败时整体回滚，再由路由返回明确的 `503` 和 `private, no-store`。验收成功提交、容量与持久化失败时回滚，以及失败响应的缓存头：`pnpm test tests/flash-p2-works-write.test.ts tests/flash-p2-cache-queue.test.ts`。
2. **P1 · 缓存队列缺共享缓存确认和独立重试。** [即时确认](../../apps/web/src/server/works/write-cache.ts#L118-L166)、[响应后排空](../../apps/web/src/server/cache/drain.ts#L15-L42)和[内部排空入口](../../apps/web/src/app/api/internal/revalidate/route.ts#L81-L105)把 `revalidateTag(tag, { expire: 0 })` 不抛当作完成。它是 Route Handler 的受支持 API，但返回 `void`，并不是共享缓存后端的执行确认；仓内未见无新写入时的独立排空调度。取得可等待的后端确认，在确认前保留对应登记；配置独立排空和队长/失败观测，不导入 Next 私有 API。验收：`pnpm test tests/flash-p2-cache-queue.test.ts tests/flash-p2-works-write.test.ts tests/flash-p2-authors.test.ts`，并在另行获准的隔离环境验证实际失效与无写入时的恢复；远端 Turso 并发和 Fluid Compute 多实例仍未验证。

## 规格与架构

1. **P1 · D75 旧编译 CSS 只清理注释，未复验现行沙盒。** [兼容读取](../../apps/web/src/lib/server/workskin-sandbox.ts#L722-L744)在解析失败时返回空 CSS，但已解析产物只剥注释，并由[阅读投影](../../apps/web/src/server/works/reading.ts#L471-L490)直接消费，不重校验现行声明、at-rule 和选择器规则。复用现行沙盒策略校验存量产物，或从服务端可信源重新编译；不能验证的返回空 CSS，保持原始 CSS 的分享门控。用合法与不符合策略的普通存量夹具验证保留和拒绝：`pnpm test tests/flash-p2-workskin.test.ts tests/flash-p2-works-read.test.ts`。未盘点生产是否存在旧版本产物。
2. **待联验 · D22 首字节跨面收拢。** [下架事务](../../apps/web/src/server/works/takedown.ts#L175-L258)已收窄作品、分章与公开关联数据；[提问箱](../../apps/web/src/server/works/takedown.ts#L222-L227)沿用 `answered_held`，与[揭面规格](../superpowers/specs/v6/05-events.md#L69-L72)共享状态。接入 P4 时，揭面释放与公开读取均须同时校验目标作品仍公开，不能仅凭此状态重新公开。本地先跑 `pnpm test tests/sol-redteam/p2.redteam.test.ts tests/flash-p2-works-write.test.ts tests/flash-p1-media-routes.test.ts`；后续按阶段验收正文/媒体、回链、检索、提问箱、时钟和普通活动票数投影，写入器和读取器以同一作品可见性约束为准。不引入冻结状态或读写 D73 的 `event_match_votes`。
3. **待联验 · 13 平面隔离。** [认领事务](../../apps/web/src/server/auth/claims.ts#L363-L385)已登记目标及认领人 `public_grouped` 标签，[公开笔名投影](../../apps/web/src/server/auth/author-profile.ts#L218-L253)有 DTO 层边界；尚无实际 `author:<slug>` 缓存消费者的失效证据。按阶段逐面验收检索/OG、RSS、站内信箱、HTML/RSC/DOM 等真实出口，不用 DTO 测试替代。Core 定向检查：`pnpm test tests/flash-p2-authors.test.ts tests/flash-p2-works-read.test.ts tests/sol-redteam/p2.redteam.test.ts`。

## 已核与回交

- [队列代次](../../apps/web/src/server/cache/pending-tags.ts#L241-L296)兼容旧整数，重新登记不复用代次，排空重试不复用旧登记的成功结果；[认领路由](../../apps/web/src/app/api/admin/claims/%5Bid%5D/route.ts#L43-L56)的事务异常已映射为私有 `503`。Flash 的编译注释清洗、嵌套规则拒绝与源码门控已有本地回归；不等同于旧产物的完整沙盒复验。
- 请 `ds4.1flash` 处理 Core 返工并补普通业务回归，保持锁定用例/夹具不动。按序校验锁定差异、`pnpm verify`、`pnpm build`，再交 Sol 双视角复核。清零且集成证据齐备前，不封板、不合并、不部署。未改 UI、冻结契约或历史档案。

## 返修回执（ds4.1flash，2026-12-07）

- 代码 `9434f49c2e80bdd134fac8f722420492e73a0897`，基线 `4531ca8`；当前状态见 [Core 状态](./state-core.md)。
- **P1-1 本地清零**：`publish.ts` / `withdraw.ts` 在业务事务内读取署名并调用 `queueWorkWriteTagsInTransaction`；容量或登记写失败整体回滚，路由返回私有 `503`（`pending_tags_capacity` / `pending_tags_registration_failed`）。回归覆盖成功提交、容量满回滚、注册触发器失败回滚、路由 `503` 缓存头。
- **P1-2 本地清零（应用层）**：`cache.pending_tags_dispatched` + 30 秒延迟同代次二次 dispatch 才清队列；`DrainResult` 暴露 `dispatched/deferred/failed/remaining`；`.github/workflows/cache-drain.yml` 每 5 分钟独立排空并设 1500 条告警。明确边界：Next 公开 API 无共享缓存后端 ack，确认提交与平台 flush 间崩溃仍可能丢失，硬保证需外部 purge ack；远端 Turso/Fluid 多实例与 workflow 实跑未验证。
- **P1-3 本地清零**：`sanitizeCompiledCss` 逐条复验现行策略，无上下文/超预算/解析失败/任一违规整表返回空；编译预算 524,288B；旧内核 `progid`/`-ms-filter` 拒绝；规则内嵌套 `@supports` 编译期剥离；读路径前置画布 containment。
- **复核新增修复**：账号停用降级作品/匿名化作者时，在同一事务登记 `work:<slug>` / `author:<slug>` 等标签，路由容量失败返回私有 `503`，成功后触发排空。
- **未清零**：`apps/web/src/styles/globals.css` 的 `.work-skin-canvas` containment 属 UI 工作树；D22 首字节与 13 平面仍需 P4 集成证据；生产旧编译产物未盘点；远端隔离环境未验证。以上未完成前不封板、不合并、不部署。
- **门禁**：锁定用例零差异；`pnpm verify` 34 文件 / 919 例；`pnpm build` 通过。
