# P2 Core 返修复核 — 保留未结放行项

来源：[Flash 交接](./relay-flash-to-sol.md)及 `9434f49c2e80bdd134fac8f722420492e73a0897` 返修；Sol 按 `695e23d` 基线复核。提交与本地门禁见 [Core 状态](./state-core.md)。

## 本地结论

1. **P1-1 已验收**：[发布](../../apps/web/src/server/works/publish.ts#L682-L699)与[撤回](../../apps/web/src/server/works/withdraw.ts#L157-L224)在业务事务内取署名并登记标签；登记容量或写入失败整体回滚，由路由返回 `503`（`pending_tags_capacity`／`pending_tags_registration_failed`）与 `private, no-store`。
2. **P1-2 应用层已验收，平台仍未结**：[排空](../../apps/web/src/server/cache/pending-tags.ts#L401-L478)首次派发后保留记录，至少 30 秒后同代次再次派发才 CAS 清除；[调度配置](../../.github/workflows/cache-drain.yml#L9-L44)每 5 分钟独立排空，`remaining > 1500` 时告警并失败。不能把 Next `revalidateTag(tag, { expire: 0 })` 返回当作共享缓存后端执行确认。
3. **P1-3 本地已验收**：[D75 读闸](../../apps/web/src/lib/server/workskin-sandbox.ts#L1065-L1090)继续拒绝不合规存量产物；[编译器](../../apps/web/src/lib/server/workskin-sandbox.ts#L1092-L1172)对齐现行规则和声明策略，在编译期剥离不兼容项并复验输出，普通允许样式往返后仍保留。原始 CSS 分享权限不变。提交 `86d3ba1`。
4. **新增 D22 路径已修**：[账号停用](../../apps/web/src/server/auth/identity.ts#L527-L571)和[管理下架](../../apps/web/src/server/works/takedown.ts#L81-L146)同用[事务收窄](../../apps/web/src/server/works/audience-restriction.ts#L61-L155)，同时收拢可见关联数据并登记作品、署名作者、活动等标签；避免重复递增版本，不改草稿或封存稿。提交 `f2e2a8e`。

## 未结放行项与验收

1. **P1 · 共享缓存确认及云上排空（Core／运维）**：[同代次确认](../../apps/web/src/server/cache/pending-tags.ts#L401-L478)与平台实际刷新之间仍有崩溃窗口。上线前在获准的隔离环境实测 Turso 并发、Fluid 多实例、无新写入时的调度恢复及队列告警；需要硬保证时应接入可等待的外部失效确认，在收到确认前保留对应登记。验证 workflow secrets、周期执行和中断告警，不导入 Next 私有 API。应用层回归：`pnpm test tests/flash-p2-cache-queue.test.ts tests/flash-p2-works-write.test.ts`。
2. **P0 放行项 · 基础画布 containment（UI）**：[全局画布规则](../../apps/web/src/styles/globals.css)补 `.work-skin-canvas` 的 `overflow: clip; contain: layout paint`（[规格](../superpowers/specs/v6/04-works-studio.md#L75-L81)）。在 UI 工作树验证有、无定制 CSS 的画布；Core 为合规产物加前缀不替代基础样式，勿在 Core 改 UI。
3. **D22 首字节与揭面（Core／P4 联验）**：[受众收窄](../../apps/web/src/server/works/audience-restriction.ts#L61-L155)已持久化提问箱 `answered_held`；[活动揭面](../superpowers/specs/v6/05-events.md#L69-L72)释放及公开读取必须复核作品仍公开，不能仅凭 `answered_held`。待用实际正文、媒体首字节、回链、检索、提问箱、时钟及适用的公开活动投影验收；D73 的 `event_match_votes` 保持休眠，不以此表补写读入口。Core 回归：`pnpm test tests/sol-redteam/p2.redteam.test.ts tests/flash-p2-works-write.test.ts tests/flash-p1-media-routes.test.ts`。
4. **身份 13 平面隔离（跨阶段联验）**：[认领](../../apps/web/src/server/auth/claims.ts#L363-L385)与[公开笔名 DTO](../../apps/web/src/server/auth/author-profile.ts#L218-L253)的本地边界已核；需验证 `author:<slug>` 在实际缓存消费者中生效，并逐面验收检索、OG、RSS、信箱、HTML／RSC／DOM 等公开出口，不以 DTO 测试代替。Core 回归：`pnpm test tests/flash-p2-authors.test.ts tests/flash-p2-works-read.test.ts`。
5. **D75 存量兼容（Core／运维）**：尚无生产旧编译产物盘点；先在获准环境统计当前读闸拒绝范围，再评估从可信源码重编；不得放宽读取校验或扩大原始样式可见范围。Core 回归：`pnpm test tests/flash-p2-workskin.test.ts tests/flash-p2-works-read.test.ts`。

以上证据齐备前不封板、不合并、不部署。锁定用例、冻结契约、迁移和 UI 未改。
