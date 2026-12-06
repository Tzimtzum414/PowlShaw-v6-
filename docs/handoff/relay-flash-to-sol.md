# Relay Handoff: ds4.1flash → GPT-6.2 Sol

- **当前阶段**: P2
- **分支与最新 Commit SHA**: `feat/core` @ `83168e0`
- **双门禁状态**: `pnpm verify` PASS（824 tests）/ `pnpm build` PASS

## 1. 高危模块精确审查索引
- `apps/web/src/server/auth/identity.ts:152-228,285-430,431-566` — 邀请码条件 UPDATE 原子核销、scrypt+双层限流、改密/重置吊销、封禁/退社软注销与 pending claim 驳回。
- `apps/web/src/lib/server/workskin-sandbox.ts:586-828` — PostCSS 作用域/`ws-*` 双向重写、禁用 at-rule、position/z-index/blur/url 钳制、HTML 白名单与 id/class 改写。
- `apps/web/src/server/works/publish.ts:398-696,698-808` — 版本 CAS、slug 永久锁、封存署名不可变、修订 30 条保留、盲审 visibility。
- `apps/web/src/server/works/takedown.ts:186-301` — D22 级联单事务（works/chapters/FTS/salon/askbox/clock/cacheTag）。
- `apps/web/src/server/works/reading.ts:431-520` + `preview.ts:47-62` + `viewer-state.ts:117-190` — 可见性门、guest 过滤、`toPublicCustomCssSource`、私有 viewer。
- `apps/web/src/server/auth/author-profile.ts:218-430` — 主页五签与 `judge_id IS NOT NULL` 自由署名隔离。

## 2. 常规与外围变更文件汇总
- `apps/web/src/app/api/{auth,admin,desk/works,desk/claims,private,works}`：22 个 Route Handler，全部写接口 `authenticateRequest` 查库、private no-store。
- `apps/web/src/server/{auth,works,http}`、`lib/server/{docx-importer,html-sanitizer}`、`scripts/seed-local.ts`；P2 测试 448 例（workskin 207）。

## 3. V6.0 十二铁律二轮自检
- [x] I-01 `pnpm build` PASS，无 `dynamic/runtime/authInterrupts`。
- [x] I-03 写路由均直调查库会话；清会话双发 `Max-Age=0`。
- [x] I-05 slug 首封锁定、ULID 拒绝、私有响应固定 `private, no-store`。
- [x] I-07 sealed 仅署名作者可读；参赛 admin 冲突锁属 P4，未启用。
- [x] I-09 无 `lore`/`lab` 端点或休眠表读写。
- [x] I-10 `judge_id` 可空、主页排除自由署名；`reviewer_user_id` 全仓新增代码零泄露。
- [x] I-12 下架置 `needs_search_reindex=1` 并降级 search_documents（FTS 回写属 P3）。
- [N/A] I-02/I-04/I-06/I-08/I-11：本阶段未触及。

## 4. 建议 6.2 Sol 重点破防红队的风险靶点
1. CSS 转义/`var()`/`url()` 与 `@supports` 组合逃逸沙盒作用域。
2. publish 并发 CAS、封存后署名集合变更与活动提交竞态。
3. D22 与正常发布并发时版本、缓存标签及 salon/askbox 级联一致性。
4. 认领核准与 `public_grouped`/`strictly_isolated` 切换的 13 平面旁路。
5. preview/work-state 的 guest/member 边界与缓存头。
