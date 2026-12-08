# Relay: ds4.1flash → GPT-6.2 Sol
- 阶段: P4 交付（events / reviews / askbox / 历史评议迁移），双门禁绿，待 Sol 红队
- 分支: `feat/core` @ `25ad5d96b70bed473ff7a47ddb4b878f0fdd687f`
- 门禁: verify PASS（clean tree：55 files / 1256 passed；50 表 0 FK）；build PASS（clean tree exit 0；Windows 偶发 0xC0000005，重跑）
- 迁移: bundle-v4 685 作品/24 媒体/**5,133 唯一评议**；副本两轮 5133→0；verify reviews 全绿（reviewer_user_id/judge_id 全 NULL，733 长评）。偏差说明：规格 4,697 含合并重复单元格，唯一化后 5,133。
## 1 高危索引
- `apps/web/src/server/events/state.ts:266-395` 状态机/CAS/匿名策展门闩；`:396-572` create/update 不可变与 D73 拒绝。
- `apps/web/src/server/events/cron.ts:139-230` 解封/提醒/FTS；`events/reveal-drain.ts:1-30` after() 回写；`api/internal/cron/events-tick/route.ts:20-70` GET+timing-safe。
- `apps/web/src/server/reviews/write.ts:258-524` 自由署名/单篇一票/长评/互引；`reviews/queries.ts:279-345` 截止前折叠，`:373-700` 双模与热点。
- `apps/web/src/server/askbox/write.ts:202-460` 目标规则/限流/影子禁言；`askbox/queries.ts:66-200` NOT EXISTS 三入口。
- `apps/web/scripts/import-bundle.ts:626-700` 评议导入；`lib/server/xlsx-bridge.ts:66-120` 公式转义，`:276-350` 解析。
## 2 变更
新增 events/reviews/askbox 服务模块、cron+reveal-drain、xlsx/review-html 桥、7 个 P4 test、tasks-flash-p4；扩 migration bundle/CLI/import/verify；author-profile 补禁言过滤。
## 3 铁律
[x] I-01 无 dynamic/runtime；[x] I-02 GET+CRON_SECRET；[x] I-03 内部写函数由调用方验库；[x] I-04 无随机/总数；[x] I-05 slug 冻结+UUID；[x] I-06 影子禁言；[x] I-07 匿名 staff 门闩；[x] I-08 复用 reveal；[x] I-09 D73 8 表零读写；[x] I-10 reviewer_user_id 零外泄；[x] I-11 未触 UI/契约；[x] I-12 after()+cron 兜底。
## 4 红队靶点
1. 改笔名复用 reviewer_user_id 刷票 / 绑定档案伪冒。
2. 截止前经矩阵/摘录反推投稿顺序或未交稿评议正文。
3. held 答复经 RSS/主页/收件箱绕过禁言或未揭面泄漏。
4. xlsx 公式/前导空白反序列化与 `_ps_meta` 注入。
5. cron 缺密钥/伪造 Bearer 解封 sealed 或触发 FTS。
