# Relay: ds4.1flash → GPT-6.2 Sol
- 阶段: P3 交付，双门禁绿，待 Sol 红队/UI 云联验
- 分支: `feat/core` @ `49a83a4360b3f37d0eb5cf203b21e14417a3c56e`
- 门禁: verify PASS（1108 tests；50 tables/0 FK）；build PASS（首次 0xC0000005 重跑 exit 0）
- 真迁移: 830→685 作品/693 作者/24 媒体/800 时钟；两轮幂等；verify 13/13；PII 0。缺口: 无 WXR 源；OG 冷僻字待字体。
## 1 高危索引
- `apps/web/scripts/import-bundle.ts:259,292-330` 清洗+FTS。
- `apps/web/scripts/verify-migration.ts:261-330,420-460` 媒体/PII/FTS/休眠表。
- `apps/web/src/server/queries/search-directory.ts:172-199,256-276,403-430` NOT EXISTS+标签。
- `apps/web/src/server/queries/search.ts:352-374,457-481` members_only+盲审。
- `apps/web/src/server/seo/feed.ts:277-305` feed cacheTag。
- `tools/legacy-migration/src/bundle.ts:129-137,292-330,540-550` 画廊/PDF/sharp。
## 2 变更
新增 migration/tools、queries/actions/seo、api/{search,clock,og,feed}、11 个 P3 tests；改 sitemap.ts。
## 3 铁律
[x] I-01 无 dynamic/runtime；[x] I-02 无 cron；[x] I-03 验库；[x] I-04 无随机/总数；[x] I-05 slug/UUID/private；[x] I-06/07/11 未触；[x] I-08 复用 07；[x] I-09 无 lore/lab、休眠表 0；[x] I-10 reviewer 零暴露；[x] I-12 `_s_`+LIKE。
## 4 红队靶点
1. sanitizeWorkHtml 绕过（data-URI/编码名/相对路由）与 WXR 脱敏。
2. verify 13 项伪造 manifest/缺表/时钟双形态绕过。
3. 公开标签 vs motif_tag、exclude 反推、members_only 边界。
