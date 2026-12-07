Status: approved (2026-12-07)

# PowlShaw（破晓）UI 工作树阶段状态指针（`powlshaw-ui` · `feat/ui`）

> 规格真源：`docs/superpowers/specs/v6/00-master.md` – `10-legacy-migration.md`（V6.0 终审定稿，含 `D68–D75`）
> 执行契约：`docs/handoff/CARBON-EXECUTION-SPEC.md`

---

## 1. 当前工作树与分支状态

- **工作树**：`e:\Tzimtzum\powlshaw-ui`（分支 `feat/ui`）
- **基线同步**：已基于 `main`（`93b6e59`，V6.0 契约收束：5 档红调东京塔 `TOWER_TONE_KEYS`、纯文字白立方空房间、`/plates/*` 不可变缓存）完成 rebase 与旧铜版终极清理
- **前置已保留重资产与拍板项**：
  - 5 款开源字体分片与 `PS-CJK-Punct-*`、5 档红调完整倒悬东京塔预烘焙管线（`build-tower-plates.mjs` + `TowerPlate` 直接消费 `@powlshaw/contracts` `TowerToneKey`）与 `CREDITS.md`（原 16 枚公版铜版资产、`Etching.tsx` 与 `etching-process.mjs` 已彻底清除）；
  - `方案 F1+ · 朔望同圆`（全站昼夜默认常驻 `E3 R=370` 破月残月，悬停/聚焦蚀影转为 `F1+ R=286` 舒展日轮、离开回残月；天体采用「绛绯晚霞」昼 `#9E262B` / 夜 `#C4545A`；页脚奥付精简为墨鸟朱月 + 版权声明；`/home` 编目板块采用顺纸微沉 `--bg-panel` + 顺纸墨阶 `--bg-panel-hover` + 上下 `10%` 细线）；
  - `/home` 锁死 3D 倒悬东京塔与 `L2` 刺线不遮字轨道（`1d81d02`，本阶段仅补齐 `<ArictiaButton>` 复用与 `12px` 字数标签 Layer 0 合规）；
  - Round 2/3 拍板 `sw-theme-eclipse`（先锋日蚀双环 / 残月刻弧）作为 `DayNightPaperPopover` 触发图标。

---

## 2. 阶段完成清单

### 【P1】V6.0 设计系统增量升级、五色区白名单、`arictia` 原语与三大高危组件 Prototype-First — **DONE**

1. **样式令牌与五色区注册表**：
   - `apps/web/src/styles/tokens.css`：四案可切换素纸（`washi / porcelain / dawn / gallery`）× 四夜墨砚、3 分区 4% 印色（含夜间三阶窑红 `#F09F95 / #CC6258 / #9E3E37`）、集中化 `in oklab` 半透明状态/纸晕令牌（`--surface-mark-*`、`--border-mark-done`、`--surface-bubble-drop*`、`--surface-diff-*`、`--halo-accent`）、`@theme inline` 显式锁 `640 / 1024 / 1280` 断点并设 `--breakpoint-md: initial`、`--measure-book: min(100%, clamp(32em, 40em, 720px))`、`"Noto Serif SC"` 首位衬线栈与 `--font-en`。
   - `apps/web/src/styles/globals.css`：清除遗留 rebase 冲突标记与 `!important`，精修 `.ps-gate-btn` / `.ps-arictia-btn`、`.ps-diff-del/.ps-diff-ins` 双编码、`.ps-paper-popover` `@supports (position-area: block-end)`、`(book)` `sticky + transform` 上收与 `prefers-reduced-motion: reduce` 完整特异性降级。
   - `apps/web/src/config/zone-tokens.ts`：实现 `@powlshaw/contracts` `ZoneTokenSpec` 五色区白名单（`core / prologue / salon / wander / works`）并启用模块级完整性断言 `assertZoneTokensIntegrity()`。
2. **Layer 0 对比度与源码静态扫描器**：
   - `apps/web/scripts/verify-tokens-contrast.mjs`：`496` 项 `culori` 对比度断言（4 素纸 × 昼夜 × 3 表面 × 3 分区印色 + 全部半透明令牌 OKLab alpha 合成）+ `60` 份源码静态扫描（零 `in oklch`、零 `font-weight: 800`、零裸引 `lucide-react`、零 `768px`、零 `/\b(?:max-)?md:/`、零彩色 Emoji、零发黄和纸、零组件裸写 `rgba`、零 `!important`、严禁 `#9E3E37` 误用交互边/激活态、1:1 五色区校验）。
3. **共享原语与双壳层升级**：
   - 移除 `FactionGlyph`（`D73`）、`ThemeToggleButton` 与 V5 `BookThreeColumnWorkbench`；
   - 升级 `TrackGlyph`（兼容 `'literary'`）、`Stamp`（去除延后 `canon`/`apocrypha`）、`WorkIndexRow`（支持 `motifTag`、零 `md:`）、`BookTitleBlock`、`Colophon`、`Icon`（名称注册表封装 `lucide-react`，强制 `1.35px square/miter`，业务文件零裸引）；
   - 新增 `ArictiaButton`、`DayNightPaperPopover`（原生 `popoverTarget` + `popover="auto"` + Anchor Positioning 渐进增强，保留 `ThemePaperPopover` 别名）、`EmptyState`、`MarginBubbleDrop`（`20px` 圆滴 + 触控 `>= 44×44px`）、`CycleWheel`、`EditionStrip`、`RouteHeadingFocus`；
   - 升级 `(editorial)` `EditorialHeader`（`58px` 单层轻透顶栏、`ps_logged_in=1` `useSyncExternalStore` 零访客请求 `个人ID▾`、`/lab` 无下拉、`< 1024px` 隐藏 `POWLSHAW` 副标与右侧纯白抽屉）与 `(book)` `BookShellFrame`（四案素纸单栏黄金书页、`sticky + transform` 上收同步 `--shell-visible-h`）。
4. **三大高危前端组件 Prototype-First 签收（`D75`）**：
   - ① `CycleWheel` ⇄ `EditionStrip` + `/specimen` ⇄ `/specimen/wheel/[edition]` 封面巨数 `10` 条件 `<ViewTransition>`（两端静态壳零挂起 `<Suspense>`、`width: fit-content`、`< 1024px` 彻底卸载零隐藏 DOM、`↑/↓` 键盘焦点保活与跨页 `RouteHeadingFocus` 路由焦点）；
   - ② `SilkLayer` 纯文档流 `<svg>`（`apps/web/src/components/reviews/SilkLayer.tsx`：批量 `offsetTop/Left` + `120ms` `ResizeObserver` 防抖、零 `<canvas>`、零滚动回流，昼 `#B2342C` / 夜 `#CC6258` 激活轨 + 静态装饰底丝）；
   - ③ 空房间 Canvas 2D 竖排 CJK 标点导出（`apps/web/src/lib/ui/empty-room-export.ts`：`await document.fonts.ready` + 直调 `@powlshaw/contracts` `layoutVerticalCjkText` 输出 `1920×1440 2x` PNG）。

---

## 3. 验证与终审结论

- **真机四视口验收（`http://localhost:3010` 生产包，内置 `browser` 子代理 + 宿主 `BROWSER_HOST_FACTS` 截屏核验 + Edge Playwright 数值断言）**：
  - `390×844` / `1024×768` / `1280×800 ([A+ 21px])` / `1440×900` 全视口零水平溢出（`scrollWidth <= clientWidth`）、`smallZh = 0`、`CLS = 0`（`<= 0.01`）；
  - 4 套素纸 × 昼/夜 `8/8` 精确背景色匹配；`--shell-visible-h` 移动端上收 `0px` / 桌面端上收 `34px`；`SilkLayer` 滚动前后重测次数零增长；`prefers-reduced-motion: reduce` 生效；
  - 零浏览器控制台错误。
- **自动化门禁**：
  - `node apps/web/scripts/verify-tokens-contrast.mjs` — `0` 违例（`496` 对比度检查 + `60` 文件静态扫描 + `5` 色区）；
  - `pnpm verify` — Prettier / ESLint (`--max-warnings 0`) / TypeScript / `111/111` Vitest / `db:fk-check` 全绿；
  - `pnpm build` — Next.js `16.4.6` (Turbopack + `cacheComponents: true`) + `phase0-csp.mjs` SHA-256 脚本白名单全绿。
- **`ff-review` + `ui-a11y` 双视角终审**：`0 P0`；检出的 9 项 `P1` 及高价值 `P2`（含 `CycleWheel` 键盘保活/外环对比度/字重下限、`EditorialHeader` & `BookShellFrame` `inert` 隐藏交互、`DayNightPaperPopover` 焦点回弹守卫、`prefers-reduced-motion` 特异性、`zone-tokens` 1:1 校验）已全部清零。

---

## 4. 下一阶段入口（P2）

- **开工前必做**：在 `e:\Tzimtzum\powlshaw-ui` 执行 `git rebase main` 同步 Core P2 后端合流接口（确认 `docs/handoff/state-core.md` 就绪）。
- **P2 施工范围**：`03-identity-authors.md` 个人主页（`(editorial)` 28px 点格子 + `12×12` 锁符私密抽屉 + 信笺提问箱）、`04-works-studio.md` 上传编辑器（`/desk/editor*` 子布局隐顶栏 + 4 皮肤分组 + 词级 Diff）与单篇阅读页（`(book)` + `8+2` 预设 + 文末四向回链）；Tier-B 表单强制分流内置 `flash` 子代理。
- **复现验证命令**：
  ```powershell
  node apps/web/scripts/verify-tokens-contrast.mjs
  pnpm verify
  pnpm build
  ```

### 【Phase B 视觉定稿局部落地（纯排印列表 & 5 款章节尾花）】 — **DONE**

1. **作品列表去图标纯排印（已锁定）**：
   - `apps/web/src/components/editorial/WorkIndexRow.tsx` 与 `apps/web/src/components/book/BookTitleBlock.tsx` 全届次彻底停止渲染 `TrackGlyph` 几何图标（含第 1–9 届历史赛道参数），保留可选 `trackVariant`/`isTeaRoom` 兼容接口名以防外侧调用断裂；`/specimen` 同步撤销 `TrackGlyph` 陈列改为纯排印锁定说明。
2. **章节尾花 5 款定稿落地（`<Fleuron />`）**：
   - `apps/web/src/components/primitives/Fleuron.tsx` 与 `primitives/index.ts` 正式上线 Round 2 定稿 5 款带对称延伸细线的章节尾花（`cjk-rings` 东亚古典三连零 `〇〇〇`、`feather` 破晓白鸟孤羽、`twig` 东亚折枝新芽、`eclipse-phases` 日蚀三阶微相、`arch-portal` 微雕石拱门印），响应式宽 `180px`（mobile）/ `220px`（`>= 640px`）自适应书籍栏宽并继承 `--ink-muted` 昼夜变色；正面下线旧款 `floral`/`asterism` SVG 源码（内部仅保留对只读 `@powlshaw/contracts` `FLEURON_STYLES` 枚举 `"ivy" | "asterism" | "triple_zero"` 与 `"floral"` 的安全回退映射）；`/specimen` 与 `SpecimenBookReader` 同步展示全部 5 款。
   - **契约同步备忘**：`packages/contracts/src/dto/views.ts` 内的 `FLEURON_STYLES` 目前仍为只读契约旧三枚枚举，后续随主仓契约窗口同步扩充或切换至上述 5 键即可。
