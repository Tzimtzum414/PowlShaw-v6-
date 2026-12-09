# P3/P4 历史迁移最终验收报告（2026-12-09）

规格真相源：`docs/superpowers/specs/v6/10-legacy-migration.md`（V6.0）。
唯一历史数据来源：只读目录 `E:/Tzimtzum/通向无地/破晓相关`。

## 1. 结论

| 项 | 结果 |
| --- | --- |
| 真实源文件评议覆盖 | 源表 4357 个评议单元格 → 3538 条入库评议；残留 1075 行，**全部正文 hash 已存在于已导入评议中**，无正文丢失 |
| 同届重复标题 | 695 works；同名不同内容按内容 hash 保留，真重复择一（t14，`17d11a6`） |
| 跨活动同名作品 | 新增同届唯一标题回退，绑定 47 行（弦歌 30 / 星星的女孩，星星的梦 16 / 朝圣者 1 被数字格过滤） |
| PII 高危 | 0（5168 个导入源全量审计；低危掩码 5） |
| 两轮导入幂等 | 第二遍 works/reviews 两阶段 inserted 全 0、skipped 全量 |
| `verify-migration` | 22/22 通过，exit 0 |
| `pnpm verify` | 2084 passed / 31 skipped，`db:fk-check` 50 表 0 违规 |
| `pnpm build` | `Compiled successfully`（Turbopack + `cacheComponents`） |
| 真实页面抽查 | 9 条路由 200；预赛页 419 张评议卡、《弦歌》行 15 张；决赛页《星星的女孩，星星的梦》行 16 张；PDF 媒体 307→200 且 sha256 与库内一致；HTML 无 `reviewer_user_id`/`judge_id` 泄露 |

## 2. 本轮修复（提交 `991dce7`）

1. **纯数字评分格过滤** — `tools/legacy-migration/src/convert/xlsx.ts`
   评分列单元格（`五`/`一`/`三`/`零`）被透传成评议正文。新增 `NUMERAL_ONLY_CELL_PATTERN`
   与 `isNumeralOnlyReviewText()`：紧凑后 ≤4 字符且只含数字/中文数字/分隔符即丢弃；
   `胜出`/`胜负`/`喝`/`33和36` 等真实短评保留。删除 11 条噪声评议。
2. **同届跨活动标题回退** — `tools/legacy-migration/src/bundle.ts`
   第 4 届「预赛」与「2021 年冬季活动」、第 5 届「决赛」与「友谊赛」是独立事件，作品源文件
   被 `canonicalSourceId` 归并到后者，导致前者评议全部 `unmatched_title`。`findWorkByTitle`
   现在在 exact 族查空后，若标题在**同一 edition** 唯一命中一个作品即绑定，并计入
   `BundleStats.sameEditionBindings`；非轮次事件按 `(event_id, work_id)` 惰性补建
   `event_submissions`，保证 `reviews.event_id == submissions.event_id`（manifest 自检 0 不一致）。

## 3. 最终产物

- DB：`E:/Tzimtzum/powlshaw/.shared-local-data/final-v2/powlshaw-final.db`
- 存储：`E:/Tzimtzum/powlshaw/.shared-local-data/final-v2/storage/`（`media/legacy/` 78 个真实文件）
- Bundle：`E:/Tzimtzum/powlshaw/.shared-local-data/migration-bundle-t27/`
- 验证报告：`final-v2/verify-report.json`（22 项全绿）
- 残留分类：`E:/Tzimtzum/powlshaw/.shared-local-data/migration-quarantine-t27-*.{json,csv,md}`

库内计数：events 74 / event_tracks 139 / authors 695 / works 695 / work_authors 695 /
event_submissions 746 / reviews 3538 / event_judges 166 / media_assets 78（全部与 manifest 对齐）。

## 4. 复现

```bash
cd E:/Tzimtzum/powlshaw-core
FIN="E:/Tzimtzum/powlshaw/.shared-local-data/final-v2"
node --import ./scripts/ts-run.mjs tools/legacy-migration/src/cli.ts \
  --stage=export \
  --out="E:/Tzimtzum/powlshaw/.shared-local-data/migration-bundle-t27" \
  --clock="E:/Tzimtzum/powlshaw/.shared-local-data/literary-clock-t27.json"

export POWLSHAW_DB_URL="file:$FIN/powlshaw-final.db"
export POWLSHAW_LOCAL_STORAGE_DIR="$FIN/storage"
node --import ./scripts/ts-run.mjs apps/web/scripts/db-migrate.ts
node --import ./scripts/ts-run.mjs apps/web/scripts/import-bundle.ts --bundle "E:/Tzimtzum/powlshaw/.shared-local-data/migration-bundle-t27" --phase=works
node --import ./scripts/ts-run.mjs apps/web/scripts/import-bundle.ts --bundle "E:/Tzimtzum/powlshaw/.shared-local-data/migration-bundle-t27" --phase=reviews
node --import ./scripts/ts-run.mjs apps/web/scripts/verify-migration.ts --bundle "E:/Tzimtzum/powlshaw/.shared-local-data/migration-bundle-t27" --json
```

页面复核（开发模式才能启用本地存储模拟器，`NODE_ENV=production` 会拒绝本地 provider）：

```bash
cd apps/web
INTERNAL_REWRITE_SECRET=dev-secret NODE_ENV=development \
POWLSHAW_DB_URL="file:.../final-v2/powlshaw-final.db" \
POWLSHAW_LOCAL_STORAGE_DIR=".../final-v2/storage" \
node ./node_modules/next/dist/bin/next dev --port 3317
```

## 5. 残留 1075 行分类（可复现）

| 分类 | 行数 | 处置 |
| --- | --- | --- |
| structural_mapping | 455 | 正文已入库；同稿在不同轮次/活动的重复归档，绑定会产生重复评议，保持隔离 |
| duplicate_archive | 330 | 同正文重复归档，去重 |
| title_variant | 172 | 标题变体（省略号/括注）已人工核对，未唯一命中 |
| true_missing_work | 111 | 24 个作品在只读源目录无任何文件（第 2/3/4/5/8 届），需补源，禁止伪造占位作品 |
| cross_event_ambiguity | 5 | 同名跨届/跨活动多命中，需人工裁定 |
| duplicate_archival_review | 2 | 归档重复 |

隔离清单：`migration-quarantine-t27-*`（逐行 CSV 含 sourceId/sheetName/cellKey/bodySha256）。

## 6. PDF 作品呈现说明

13 篇 `.pdf` 作品 `works.html = ''`、`layout_preset = 'pdf_spread'` 是 V6 规格行为
（`10-legacy-migration.md` §35）：原件入 R2 登记 `media_assets(status='active', is_bright=0)`
并抽纯文本建 FTS，页面由 `PdfSpreadViewer` 走 `/api/media/works/[workRef]/[file]` 渲染。
本轮抽查 `《北纬零度的冰山》.pdf`：307 → 200、`application/pdf`、605307 字节，
SHA-256 与 `media_assets.sha256` 完全一致。
