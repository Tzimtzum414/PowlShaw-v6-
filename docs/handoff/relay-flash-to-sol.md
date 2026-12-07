# Relay Handoff: ds4.1flash → GPT-6.2 Sol

- **当前阶段**: P3 全量交付，本地双门禁全绿，待 Sol 红队与 UI/云联验
- **分支与 Commit SHA**: `feat/core` @ `49a83a4360b3f37d0eb5cf203b21e14417a3c56e`（本交接单随后单独提交）
- **双门禁**: `pnpm verify` PASS（45 files / 1108 tests；db:fk-check 50 tables / 0 FK）/ `pnpm build` PASS（首次运行 Windows 0xC0000005，原样重跑 exit 0）
- **真实迁移**: 830 文件只读扫描 → 685 作品 / 693 作者 / 24 媒体 / 800 条时钟；两轮幂等，`verify-migration` 13/13 PASS，高危 PII 0；已知缺口：源目录无 `网站残骸.xml`（WXR 三表本次为 0）、OG 冷僻字二级兜底待字体资产。

## 1. 高危模块精确审查索引

- `apps/web/scripts/import-bundle.ts:259,292-330` — 导入 HTML 统一 `sanitizeWorkHtml`；`search_documents`+FTS 双写；媒体摘要校验。
- `apps/web/scripts/verify-migration.ts:261-330,420-460` — 媒体下载后 sha256、PII 全表扫描、FTS 685/685、D73 休眠表空。
- `apps/web/src/server/queries/search-directory.ts:172-199,256-276,403-430` — exclude author `NOT EXISTS`+`is_revealed`；公开标签与 `motif_tag` 分离。
- `apps/web/src/server/queries/search.ts:352-374,457-481` — 成员 `members_only` 可见性；盲审 canonical 双分支。
- `apps/web/src/server/seo/feed.ts:277-305` — 三路 RSS 统一 `cacheTag('feed')` + 600s。
- `tools/legacy-migration/src/bundle.ts:129-137,292-330,540-550` — `long_gallery` 可路由 URL、PDF `plainText`、`sharp` 去 EXIF 与 `is_bright`。

## 2. 变更文件汇总

- 新增：`tools/legacy-migration/src/**`、`apps/web/scripts/{import-bundle,verify-migration}.ts`、`apps/web/src/server/{queries,actions,seo/{feed,og,og-render}}`、`apps/web/src/lib/server/anthology-normalizer.ts`、`literary-clock.json`、`apps/web/src/app/api/{search,literary-clock,og,feed}/**`、11 个 `tests/flash-p3-*.test.ts`、`docs/handoff/tasks-flash-p3.md`。
- 修改：`apps/web/src/server/seo/sitemap.ts`、`tests/phase0b-contracts-and-copy.test.ts`。

## 3. V6.0 十二铁律自检

- [x] I-01 无 `dynamic/runtime/authInterrupts`；[x] I-02 未新增 cron；[x] I-03 写 action `getSessionActor` 验库；[x] I-04 门廊仅短句池+音轨、无随机/总数；[x] I-05 slug 不可变、媒体 UUID、私有 `no-store`；[x] I-06 askbox 未触；[x] I-07 sealed 未触；[x] I-08 共读防剧透复用 07；[x] I-09 无 lore/lab 端点、8 休眠表 0 读写；[x] I-10 `reviewer_user_id` 零序列化；[x] I-11 三 target 未触；[x] I-12 FTS `_s_` 哨兵 + 单字 LIKE。

## 4. 建议红队靶点

1. `import-bundle` 的 `sanitizeWorkHtml` 绕过：data-URI、编码文件名、相对媒体路由与 WXR 标题/署名脱敏。
2. `verify-migration` 13 项能否被伪造 manifest、缺表、时钟 JSON 对象/数组双形态绕过。
3. `search-directory` 公开标签与 `motif_tag` 分离、exclude 作者反推计数；`/api/search` 对成员 `members_only` 的授权边界。
4. PDF 文本抽取（`pdftotext` 临时文件、Unicode 路径）与 `sharp` 可选依赖降级。
5. `cacheTag('feed')` 在 Next 16 Fluid 的失效路径；OG 冷僻字兜底缺口与私有素笺缓存头。
