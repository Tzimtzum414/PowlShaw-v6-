# PowlShaw（破晓）

破晓（PowlShaw）文学社团与写作组档案站：集门廊、外刊阅读、赛事盲审、共读批注、设定馆藏与作品集编排于一体的独立文学站点。

> 旧版 `0.3.0`（Hono + Vercel Blob）已随 Phase 0 清空重建，当前主干基于 **V5.10.1 / V6.0 规格** 与双 `git worktree` 协同架构推进。

## 核心设计规格（`docs/superpowers/specs/`）

本项目的所有视觉美学、领域模型、安全边界与协同工程约束均以 [`docs/superpowers/specs/`](docs/superpowers/specs/) 为唯一真相源：

### 1. V6.0 设计冻结规格（[`docs/superpowers/specs/v6/`](docs/superpowers/specs/v6/)）

> 三级治理、晨雾色板、活动循环转轮、丝带评议与全站最新设计定稿（[`CHANGELOG-v6.0.0.md`](docs/superpowers/specs/v6/CHANGELOG-v6.0.0.md)）。

| 模块     | 文档                                                                                     | 说明                                                      |
| -------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 总纲     | [`00-master.md`](docs/superpowers/specs/v6/00-master.md)                                 | 破晓 PowlShaw 网站设计总纲 V6.0                           |
| 01 平台  | [`01-platform.md`](docs/superpowers/specs/v6/01-platform.md)                             | 平台底座与云端基础设施                                    |
| 02 视觉  | [`02-design-system.md`](docs/superpowers/specs/v6/02-design-system.md)                   | 视觉设计系统、字体工程与共享组件                          |
| 03 身份  | [`03-identity-authors.md`](docs/superpowers/specs/v6/03-identity-authors.md)             | 成员身份、13 暴露面隔离马甲、个人主页与站内信箱           |
| 04 作品  | [`04-works-studio.md`](docs/superpowers/specs/v6/04-works-studio.md)                     | 作品模型、上传与装帧工作台、自由 CSS 沙盒与单篇阅读页     |
| 05 赛事  | [`05-events.md`](docs/superpowers/specs/v6/05-events.md)                                 | 正赛馆、活动循环转轮与盲审活动底座                        |
| 06 评议  | [`06-reviews-askbox.md`](docs/superpowers/specs/v6/06-reviews-askbox.md)                 | 独立评议系统、自由署名写评、`.xlsx` 互导与提问箱          |
| 07 共读  | [`07-reading.md`](docs/superpowers/specs/v6/07-reading.md)                               | 双轨共读系统：单篇圆滴气泡与浮层单栏共读室                |
| 08 沙龙  | [`08-salon-lore.md`](docs/superpowers/specs/v6/08-salon-lore.md)                         | 公共讨论室（`NOTES / THREADS`）与实验室静态总厅（`/lab`） |
| 09 归档  | [`09-home-archive-discovery.md`](docs/superpowers/specs/v6/09-home-archive-discovery.md) | 门廊扉页、季刊首页、空房间、全站检索与合订本工坊          |
| 10 迁移  | [`10-legacy-migration.md`](docs/superpowers/specs/v6/10-legacy-migration.md)             | 历史档案清洗管线与离线导入                                |
| 延后备忘 | [`deferred/lab-deferred.md`](docs/superpowers/specs/v6/deferred/lab-deferred.md)         | 【不在 V6.0 实施范围】实验室延后实现摘录（只读备忘）      |

### 2. V5.10.1 工程基线规格（[`docs/superpowers/specs/v5/`](docs/superpowers/specs/v5/)）

> 50 张表 Schema、盲审侧信道红线与服务端契约的工程基线（[`CHANGELOG-v5.10.1.md`](docs/superpowers/specs/v5/CHANGELOG-v5.10.1.md)）。

| 模块    | 文档                                                                         | 模块    | 文档                                                                                     |
| ------- | ---------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------- |
| 总纲    | [`00-master.md`](docs/superpowers/specs/v5/00-master.md)                     | 06 评议 | [`06-reviews-askbox.md`](docs/superpowers/specs/v5/06-reviews-askbox.md)                 |
| 01 平台 | [`01-platform.md`](docs/superpowers/specs/v5/01-platform.md)                 | 07 共读 | [`07-reading.md`](docs/superpowers/specs/v5/07-reading.md)                               |
| 02 视觉 | [`02-design-system.md`](docs/superpowers/specs/v5/02-design-system.md)       | 08 沙龙 | [`08-salon-lore.md`](docs/superpowers/specs/v5/08-salon-lore.md)                         |
| 03 身份 | [`03-identity-authors.md`](docs/superpowers/specs/v5/03-identity-authors.md) | 09 归档 | [`09-home-archive-discovery.md`](docs/superpowers/specs/v5/09-home-archive-discovery.md) |
| 04 作品 | [`04-works-studio.md`](docs/superpowers/specs/v5/04-works-studio.md)         | 10 迁移 | [`10-legacy-migration.md`](docs/superpowers/specs/v5/10-legacy-migration.md)             |
| 05 赛事 | [`05-events.md`](docs/superpowers/specs/v5/05-events.md)                     | —       | —                                                                                        |

### 3. 演进总案与协同实施方案

- [`2026-12-02-powlshaw-v5.10.1-audit-and-tri-model-plan.md`](docs/superpowers/specs/2026-12-02-powlshaw-v5.10.1-audit-and-tri-model-plan.md) — 破晓 PowlShaw V5.10.1 规格核验收口与三端多模型协同实施方案
- [`2026-12-02-powlshaw-v5.9-visual-layout-plan.md`](docs/superpowers/specs/2026-12-02-powlshaw-v5.9-visual-layout-plan.md) — 破晓 PowlShaw V5.8 → V5.9 视觉、美术与版式终审优化方案
- [`2026-12-02-powlshaw-v5.8-acceptance-plan.md`](docs/superpowers/specs/2026-12-02-powlshaw-v5.8-acceptance-plan.md) — 破晓 PowlShaw V5 → V5.8 统一吸收与规格冻结方案
- [`2026-12-01-powlshaw-v4-master-design.md`](docs/superpowers/specs/2026-12-01-powlshaw-v4-master-design.md) — 破晓全站视觉美学、功能交互与双栖全栈重构终极设计总案（V4.0 全量定稿版）

## 核心架构

- **运行时与框架**：Node.js 24 LTS、Next.js 16.4.5+（App Router + `cacheComponents` / `'use cache'` + `proxy.ts`）、React 19.3+、Tailwind CSS v4（`@theme inline`）
- **数据与检索**：Turso Cloud (`libSQL`) + Drizzle ORM（50 张表 + FTS5 全文检索）
- **对象存储**：Cloudflare R2 三私有桶（`staging` / `media` / `backups`）+ 加密 CAS 灾备与冷备节点
- **代码质量**：TypeScript 5.9、ESLint 9、Prettier 3、Vitest 4、Playwright

## 仓库结构

```text
apps/
  web/          # Next.js 16 主应用（门廊 / 外刊 / 电子书 / API 路由）
packages/
  contracts/    # 冻结共享契约（DTO、Zod Schema、cacheTag 与文案键白名单）
  db/           # Drizzle Schema（50 张表）、libSQL 客户端、迁移与 FTS5 辅助
docs/           # V5.10.1 / V6.0 规格文档与协同工单
scripts/        # 仓库级校验脚本（如 db-fk-check.mjs）
tests/          # Vitest 单元测试与回归测试
tools/          # 历史数据迁移工具
```

## 常用命令

前置要求：Node.js 24 LTS、pnpm 11.19。

```bash
# 安装依赖
pnpm install

# 启动本地开发服务器
pnpm dev

# 生产构建
pnpm build

# 全仓统一门禁（格式化 + Lint + 类型检查 + Vitest + 外键检查）
pnpm verify
```

## 协同规范

多代理协同与 `git worktree` 写权边界约定见 [`AGENTS.md`](AGENTS.md)。

## 当前分支与工作进度

仓库当前采用多分支 / 多 `git worktree` 并行推进：

| 分支        | 对应 Worktree   | 职责与当前进度                                                                                                                                                                                                                                                                                                           | 验证状态                                            |
| ----------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `main`      | `powlshaw`      | 主干与冻结契约：Phase 0 脚手架、V5.10.1 / V6.0 规格文档、共享契约 (`packages/contracts`) 与协同工单                                                                                                                                                                                                                      | CI 通过                                             |
| `feat/core` | `powlshaw-core` | **Phase 1 核心后端基础设施（已完成并完成返修）**：50 张表 Drizzle Schema、Turso/libSQL 客户端与 FTS5 迁移（`0000`–`0002`）、`proxy.ts` 门禁与内部签名、R2/本地存储与媒体私有缓存路由、上传授权与租约流水线、加密 CAS 灾备与冷备配置、单字/纯符号字面检索，以及 21 个测试文件（350 条用例，含 Sol 红队回归）              | `pnpm verify` 全绿（350 tests + 50 表 FK 检查通过） |
| `feat/ui`   | `powlshaw-ui`   | **Phase 1 前端视觉与组件基座**：字体分片子集与中英文标点构建管线（`build-fonts.mjs`）、5 档同源红系完整倒悬东京塔预烘焙管线（`build-tower-plates.mjs` + `TowerPlate`）、和纸纹理管线、`tokens.css` 对比度门禁校验、UI 原语组件（`components/primitives/`）、外刊/电子书壳层组件及 `/specimen`、`/specimen-book` 示例页面 | `pnpm verify` 全绿                                  |
