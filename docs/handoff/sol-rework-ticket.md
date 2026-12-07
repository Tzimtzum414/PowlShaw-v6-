# P2 Core 返工单 — 未封板

基线：Flash 交接 `34f90ea`，独立测试初锁 `6b2cb9c`；在暂存业务改动后，仅修正并发夹具的 TypeScript 兼容性，断言未变，未修基线仍同样 3 红。验收基线 `3a65c45c00765ee25db7864e0f18b7beb401e33d`（之后锁定用例及夹具零差异）。本单只描述防御修复和验收，不接触生产。

## 返工项

1. **P0 · D22 缓存队列可能丢标签，也可能积满。** [下架事务](../../apps/web/src/server/works/takedown.ts#L182-L204)已同事务登记失效，但[共享队列](../../apps/web/src/server/cache/pending-tags.ts#L25-L45)先读后覆盖、截断时静默丢标签；[普通作品写入](../../apps/web/src/server/works/write-cache.ts#L78-L89)仍走这条路径。下架已失效的标签也不会自动确认和移除；当前 Core 中未见[运维排空入口](../../apps/web/src/app/api/internal/revalidate/route.ts)的常规调用方。队列超过 500 条时，下架会整体回滚。统一所有写入方的事务式合并和[排空 CAS](../../apps/web/src/server/cache/pending-tags.ts#L54-L110)约定；提交后确认成功的失效，只清除已确认且未被重新登记的条目，明确失败重试、容量和损坏值处理，不静默截断。私有路由应返回明确失败并保留 `private, no-store`。补普通 Flash 测试：多写入方与排空交错不丢标签、重复下架不使队列无界增长、满队列可恢复、写失败回滚且返回私有错误。验收：`pnpm test tests/flash-p2-works-write.test.ts tests/sol-redteam/p2.redteam.test.ts`。
2. **P0 · 已编译 CSS 仍可能携带作者手记。** [沙盒序列化](../../apps/web/src/lib/server/workskin-sandbox.ts#L636-L648)仍序列化作者 CSS 注释；[阅读聚合](../../apps/web/src/server/works/reading.ts#L445-L450)门控原始源码，但[同时直接投影存储的编译产物](../../apps/web/src/server/works/reading.ts#L482-L489)。在编译产物中去掉作者注释和不应公开的源码元数据，保留经授权的原始源码抽屉；为旧产物设计兼容的安全读取或重编译措施，不能只修后续写入。新增普通 Flash 测试，用无害标记验证访客、未揭面及未 opt-in 的阅读 DTO 都无该元数据；保留正常装帧样式。验收：`pnpm test tests/flash-p2-workskin.test.ts tests/flash-p2-works-read.test.ts tests/sol-redteam/p2.redteam.test.ts`。
3. **P1 · 审批认领的 `author:<slug>` 失效只有返回值。** [认领域](../../apps/web/src/server/auth/claims.ts#L360-L378)计算关联标签，[审核路由](../../apps/web/src/app/api/admin/claims/[id]/route.ts#L40-L59)没有登记或执行失效，且关联查询还包括审核人账号。按 V6 03 R2/R3，在认领事务内登记目标及认领人 `public_grouped` 同组的注册标签，不涉及审核人及无关隔离笔名；提交后在路由发出即时失效。与缓存消费者联调时验证旧公开聚合不跨笔名残留。新增普通 Flash 测试，覆盖两种认领可见性与其各自标签集合、未授权请求、审批后失效。验收：`pnpm test tests/flash-p2-authors.test.ts tests/sol-redteam/p2.redteam.test.ts`。

4. **P1 · 嵌套选择器仍需统一拒绝。** [规则遍历](../../apps/web/src/lib/server/workskin-sandbox.ts#L491-L532)已剥离有父样式规则的嵌套，但[选择器 AST 校验](../../apps/web/src/lib/server/workskin-sandbox.ts#L188-L248)未统一拒绝 nesting 节点。按当前“不支持嵌套”策略，在 AST 发现 nesting 节点即剥离并给出告警；保留经过校验的同级普通规则。补普通 Flash 测试，检查条件规则容器中的嵌套语法也被拒绝、告警可见、普通样式不受影响。验收：`pnpm test tests/flash-p2-workskin.test.ts tests/sol-redteam/p2.redteam.test.ts`。

## 边界与回交

- 13 平面不能标记为全通过：P3 检索/OG、P5 RSS/站内信箱以及 UI 的 HTML/RSC/DOM 尚不能端到端验收；有数据表或 DTO 不等于已经覆盖页面。不要为本单提前实现这些后续阶段或写入 UI 工作树。
- 修复及新增验证只落在 Core 允许目录，新增补测放普通测试文件，禁止改锁定用例及夹具。依次运行 `git diff --exit-code 3a65c45c00765ee25db7864e0f18b7beb401e33d -- tests/sol-redteam/ 'tests/fixtures/sol-redteam-*.json'`、`pnpm verify`、`pnpm build`，再回 Sol 双视角复核。清零前不合并、不部署、不标记 P2 封板。
