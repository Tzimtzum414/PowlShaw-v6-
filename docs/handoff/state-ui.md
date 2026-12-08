Status: approved (2026-12-08)

# PowlShaw（破晓）UI 工作树阶段状态指针（`powlshaw-ui` · `feat/ui`）

> 规格真源：`docs/superpowers/specs/v6/00-master.md` – `10-legacy-migration.md`（V6.0 终审定稿，含 `D68–D75`）
> 执行契约：`docs/handoff/CARBON-EXECUTION-SPEC.md`

---

## 1. 当前工作树与分支状态

- **工作树**：`e:\Tzimtzum\powlshaw-ui`（分支 `feat/ui`）
- **基线同步**：已将 `feat/ui` 零冲突变基至 `feat/core`（`01b9f62`，P3 后端靶点验收基线；`main` 仍停留在 `v6.0.0-p1` `f891fcf`，未改动 `main` 或 `powlshaw-core` 工作树未提交文件），直连全部真实 P2/P3 `/api/*` 与 `@/server/{queries,actions}/*` 接口开发，零 Mock。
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

### 【P2】个人主页（`(editorial)`）、上传工作台（4 套皮肤分组）与单篇阅读页（文末四向回链） — **DONE**

1. **Sol P0 UI 放行项收口 & 共享基础升级**：
   - `apps/web/src/styles/globals.css`：为 `.work-skin-canvas` 补齐 `overflow: clip; contain: layout paint;`（关闭 `sol-rework-ticket.md` P0 UI 放行项 #2）；新增 `[data-shell="editorial"]:has([data-shell="editor-studio"])` 纯 CSS 顶栏/底栏隐藏规则（零 FOUC/CLS）；补齐 `.ps-arictia-btn` 在 `< 640px` 的 `44×44px` 最小热区；引入 `src/styles/presets/index.css`。
   - `apps/web/src/styles/presets/*.css`：落地全部去拟物化 `8+2` 装帧预设（`classic-book`、`ancient-sidenotes`、`quiet-poetry`、`dossier-archive`、`typewriter-mono`、`red-hash-manuscript`、`stage-script`、`parallel-columns`、`multimodal`）与 6 斜杠实验块样式（`experimental-blocks.css`）。
   - `apps/web/src/lib/ui/`：新增 `bindery-basket.ts`（`ps:bindery:basket` 上限 50 篇）、`reader-prefs.ts`（双层 `ps:reader:standard_paper` + 单篇覆写）、`text-diff.ts`（CJK 词级 LCS Diff）、`studio-idb.ts`（IndexedDB 本地草稿保护）、`client-pathname.ts`（零顶层布局 `usePathname` 阻塞）。
   - `apps/web/src/config/site-copy.ts`：保持 `SITE_COPY` 与 `@powlshaw/contracts` `CopyOverrideKey` 1:1 锁定，新增独立冻结导出 `P2_UI_COPY` 收口 P2 全部新增微文案；`apps/web/src/components/primitives/Icon.tsx` 扩充编辑器/管理台单色图标注册表；`EditorialHeader.tsx` 接入真实 `POST /api/auth/logout` 并在 `/desk/editor*` 自动隐去；`BookShellFrame.tsx` 接入双层标准纸本偏好并加固移动端 `>= 44×44px` 热区；`verify-tokens-contrast.mjs` 精修 `md:` 正则消除后端对象键 `md: "text/markdown"` 误报。
2. **Tier-B `flash` 子代理交付（主脑全量审阅 diff 与门禁验证通过）**：
   - 认证与单层评论：`apps/web/src/components/auth/AuthForms.tsx`、`apps/web/src/app/(editorial)/{login,register,reset-password}/page.tsx`、`apps/web/src/components/book/WorkCommentsSection.tsx`（含 `normalizeSafeNextPath` 防开放重定向、密码明暗切换、`/heimu` 黑幕交互、盲审 `#阶段编号` 显式勾选与单层回复/软删占位）。
   - 工作台与历史笔名认领：`apps/web/src/components/desk/{DeskOverviewClient,ClaimsFormClient}.tsx`、`apps/web/src/app/(editorial)/desk/{page.tsx,claims/page.tsx,claims/actions.ts,_data.ts}`、`apps/web/src/app/(editorial)/authors/me/page.tsx`（作品与草稿列表、15 分钟撤回二次确认、名下笔名卡片、历史笔名检索认领含 `strictly_isolated` 选项、自助改密）。
   - 社团管理台：`apps/web/src/components/desk/AdminConsoleClient.tsx`、`apps/web/src/app/(editorial)/desk/admin/page.tsx`（招新邀请码签发与复制、历史认领审批、成员角色/状态与 15 分钟一次性重置口令、D22 作品转入内部馆藏二次确认）。
3. **Tier-A 主脑精雕**：
   - **上传与装帧工作台（`/desk/editor*`）**：`apps/web/src/app/(editorial)/desk/editor/{layout.tsx,page.tsx,[id]/page.tsx,actions.ts}`、`apps/web/src/components/studio/{tiptap-extensions.ts,StudioSkinDrawer.tsx,WorkStudioEditor.tsx}`——嵌套子布局隐藏外刊 `58px` 顶栏、Tiptap 3 集成 6 斜杠实验块、`[En]` 外文标定、`motif_tag`（`<= 16` 字）、`.docx`/`.md` 拖入导入、多章排序、IndexedDB + `work_drafts` 双层自动保存与离线/409 冲突提示、表层 4 套直觉推荐皮肤分组直达全部 `8+2` 预设、自由 CSS PostCSS 实时沙盒告警与默认关闭的 `shareCustomCssSource` 显式开关、朱砂 `<del>` 删除线 + 青瓷 `<ins>` 底划线形色双编码快照 Diff 与回滚。
   - **单篇阅读页（`app/(book)/works/[slug]*`）**：`apps/web/src/app/(book)/works/{_loader.ts,[slug]/page.tsx,[slug]/[chapterSlug]/page.tsx}`、`apps/web/src/components/book/{WorkReadingClient,WorkBacklinksBar,PdfSpreadViewer,LongGalleryViewer}.tsx`——`8+2` 预设、`pdf_spread` 禁脚本沙盒（`isEvalSupported: false, enableScripting: false`）、双层 `[标准纸本]` 逃生阀、仅 `rawCustomCssSource !== null` 时渲染只读 `[查看装帧源码]` 抽屉并调用 `extractCustomCssArtistNote` 展示首段 `/* 装帧手记 */`、文末「四向静默互文回链」（空项隐藏）+「卷内前后邻篇 + `✜ 随机串门`」与单层评论区。
   - **个人主页（`app/(editorial)/authors/[slug]`）**：`apps/web/src/app/(editorial)/authors/[slug]/page.tsx`、`apps/web/src/components/editorial/AuthorProfileClient.tsx`——纯无状态 `'use cache'` + `cacheTag('author:' + slug)`、五签切换、`28×28px` 柔和纸墨/微朱砂点格子（外层 `45×45px` 透明热区、点击展开轻卡含氛围词与本人原位补写随手记）、`12×12` 单色 SVG 锁符按需私密抽屉（`ps_logged_in=1` 匿名零请求）、`max-w-[560px]` 信笺提问箱、空态隐藏多余筛选/图例。

### P2 真机验收与门禁结论

- **内置 `browser` 子代理 + Playwright 四视口实机验收（`http://localhost:3010` 本地播种真库 `seed-local.ts`）**：
  - 未登录 `/authors/lin`、`/authors/shen`、`/authors/lin-alias` 对 `/api/private/*` 请求数严格为 **`0`**；`/authors/lin-alias` 零关联马甲链接；`/authors/shen` 点格子实测 `28×28px` / 热区 `45×45px`，轻卡展示 `灯下`/`重读` 与随手记；`/authors/lin` 提问箱容器宽 `560px`；
  - `/works/lanterns-at-dawn` `.work-skin-canvas` 计算样式 `isolation: isolate; overflow: clip; contain: layout paint; z-index: 0`，`elementFromPoint` 验证高危 `z-index` 装帧绝不遮挡 `.ps-system-ui` 眉栏；`[标准纸本]` 剥离/恢复 `<style>` 正常；`1280×800` 连点 `[A+]` 至 `21px` 零溢出；
  - 登录 `lin` 后：`/authors/lin` 渲染 `12×12` 单色 SVG 锁符 `私密抽屉`；`/works/lanterns-at-dawn` 渲染 `[查看装帧源码]` 抽屉并展示首段手记 `作者手记：灯影偏左，请勿居中。`；`/desk` 列表、`/desk/claims` 搜索检出 `old-pen`、`/desk/editor/[id]` 隐藏外刊 `58px` 顶栏 + 4 套皮肤分组直达 `8+2` 预设 + `shareCustomCssSource` + 6 斜杠实验块 + `.ps-diff-del`/`.ps-diff-ins` 词级 Diff 全通；登录 `admin` 后 `/desk/admin` 四签全通；
  - `390×844` / `1024×768` / `1280×800 ([A+ 21px])` / `1440×900`（× 4 套素纸 × 昼/夜 × `prefers-reduced-motion: reduce`）全矩阵 **`noOverflow = true`、`smallZh = 0`、`CLS = 0`（`<= 0.01`）**，移动端按钮热区全部 `>= 44×44px`。
- **自动化门禁**：
  - `node apps/web/scripts/verify-tokens-contrast.mjs` — **`0` 违例**（`520` 对比度断言 + `198` 源文件静态扫描 + `5` 色区）；
  - `pnpm verify` — Prettier / ESLint (`--max-warnings 0`) / TypeScript / `34 文件 / 919 例` Vitest（含 Sol P1/P2 红队）/ `db:fk-check` 全绿；
  - `pnpm build` — Next.js `16.4.6` (`cacheComponents: true` + Turbopack) + `phase0-csp.mjs` SHA-256 脚本白名单全绿。
- **跨端平台契约备忘（供 `main` / Core 下个契约窗口跟进，未越界私改只读文件）**：
  1. **动态 SSR 路由生产 CSP Nonce**：冻结的 `apps/web/next.config.ts` 与 `apps/web/scripts/phase0-csp.mjs` 仅将构建期静态 `.html` 壳中的 Flight 脚本哈希写入 `script-src`，在 `next start`（`NODE_ENV=production`）下访问动态 DB 路由（`/authors/[slug]`、`/works/[slug]`、`/desk*`）时，浏览器会拦截 Next.js 按请求生成的动态 Flight `<script>` 导致 React #412；需在后续 `main` 契约窗口由 `src/proxy.ts` 为动态响应下发 per-request CSP `nonce`（开发模式 `next dev` 下 `script-src` 放行 `'unsafe-inline'`，本次已据此完整通过真机交互验收）。
  2. **合流提醒**：由于开工时 `main` 尚停留在 `v6.0.0-p1`（`f891fcf`），本分支已在 `powlshaw-ui` 无冲突变基至 `feat/core`（`f0ae086`）；待主控将 `feat/core` 合入 `main` 后，再合入 `feat/ui` 将零冲突平滑快进/合流。
  3. **多章独立章目写接口**：当前 Core P2 提供作品级 `publish` 与按章 `draft` 接口，新建/重排本地草稿章目已于前端提示并暂存 IndexedDB，待后续 Core 补齐章目 CRUD 端点即可直连落库。

---

## 4. 阶段完成清单（续）

### 【P3】门廊 `/`、季刊首页 `/home`、空房间 `/wander`、全站检索 `/search`、合订本底座、管理台与字体/页脚焕新 — **DONE**

1. **字体体系焕新与原语升级（主创亲审拍板）**：
   - **朱雀仿宋替代霞鹜文楷**：引入官方开源 SIL OFL 1.1 `ZhuqueFangsong-Regular.ttf`（v0.212，TrionesType），升级 `apps/web/scripts/build-fonts.mjs`、`apps/web/assets/CREDITS.md`、`tokens.css` 与 `empty-room-export.ts` / `WorkReadingClient.tsx` / `WorkStudioEditor.tsx`，生成自托管 WOFF2 分片与同源锐利明朝 `PS-CJK-Punct-Fangsong`（保留完整 `GSUB/GPOS` `halt/vhal/chws/kern`），彻底清除霞鹜文楷；
   - **封面巨数与增强动效**：`EditionNumeral.tsx` 改用 `Georgia / Newsreader` `font-normal (400)` 且上限压回 `9rem`；`ArictiaButton` 强化左向右朱砂墨晕扫掠 + 极细内双框 + `✥` 轻旋 `90°` 动效，新增 `.ps-spine-action` 书脊刻线次钮；`PaperSchemePopover` 及移动端抽屉素纸切换器取消纸名文字改为纯纸页图样；
   - **零重复双层页脚 `Colophon.tsx`（参考 `gilatod.art`）**：取消 `line1`/`line3`，上层不对称双栏（左：`破晓写作组 · EST. 2017` + 墨鸟朱月圆印 + 版权声明；右：`联系方式` → `E-mail：DZxyaoism@outlook.com` + `QQ群：621635432`），下层底条（`© 2017–2026 「破晓 · PowlShaw」` + 4 枚无框 `1.35px` 单色图标：邮箱 / 关于破晓 / RSS / 返扉页）；
   - **全站主创对齐文案与动态覆写消费**：`apps/web/src/config/site-copy.ts` 新增 `PROLOGUE_CURATED_EPIGRAPH_POOL`（100% 对齐《抽取库.txt》12 句）、`CALVINO_CLOCK_FALLBACK_LINES`（卡尔维诺《如果在冬夜，一个旅人》10 句）与 `P3_UI_COPY`，全站「风物轻签 → 标签」、「建书篮 → 订书机」，新增 `apps/web/src/lib/ui/site-copy-server.ts`（`'use cache'` + `cacheTag('site-copy')`）使 `/desk/admin/copy` 覆写实时生效；修复 `PaperDialog` `m-auto` 居中与 `PaperButton` 图标方括号间距。
2. **Tier-B `flash` 子代理交付（主脑全量审阅 diff 与实机验收通过）**：
   - `/desk/admin/copy`（`app/(editorial)/desk/admin/copy/page.tsx` + `AdminCopyClient.tsx`）：全站 `CopyOverrideKey` 覆写编辑、门廊 12 句短句库管理（自动归一引号前缀 + 双墨阶实时预览）与门廊隐藏音轨配置（V6 终审纯文字白立方无铜版池）；
   - `/desk/admin/bulletins`（`app/(editorial)/desk/admin/bulletins/{page.tsx,actions.ts}` + `AdminBulletinsClient.tsx`）：首页公告手风琴 CRUD（对接 `saveBulletinAction` / `deleteBulletinAction`）与 `《关于破晓》` 页面正文自由编辑（管理员验库读写 `site_settings['about.charter_md']` 并失效 `about` 标签）；
   - `AdminConsoleClient.tsx`：顶栏接入两处新管理台直达入口。
3. **Tier-A 主脑精雕**：
   - **门廊 `/`**（`app/(prologue)/page.tsx` + `PrologueInteractiveEpigraph.tsx`）：直连 `getPrologueCachedData()`，值比对识别未自定义库回退 `PROLOGUE_CURATED_EPIGRAPH_POOL`（解决 `'use cache'` 反序列化数组引用不等问题），CSS 渲染浅墨 `“哦，对了，”` + 主墨后半句，`PROLOGUE_EPIGRAPH_INIT_SCRIPT` 首帧前同步切句 + `useSyncExternalStore` 接管 `240ms` 淡入切句，`GateFrameButton` 双门触发 `<ViewTransition>` 飞鸟归位，角落羽毛隐藏音轨《白鸟过河滩》（`0.28` 音量 / `800ms` 渐入淡出）；
   - **季刊首页 `/home`**（`app/(editorial)/home/page.tsx` + `HomeEditorialExperience.tsx` + `HomeEditionNumeral.tsx` + `LiteraryClockWidget.tsx`）：保留锁死 3D 倒悬东京塔 + `L2` 刺线不遮字骨架与 `H-02` 槽位、可自由拟定眉题（现默认 `破晓·PawlkMon Going`）、桌面 `>= 1024px` 条件 `<ViewTransition>`（禁嵌挂起 Suspense、`w-fit`、`RouteHeadingFocus`）、三行动钮（`阅读当期作品` / `评议区` / `提问箱`）、无标签纯留白实时文学时钟（`GET /api/literary-clock` + 卡尔维诺 10 句仅留时间兜底）、真实历史库近期新作（`暂无` 空态）、**方案 B「十年合轴编年表」（2026→2017）**与原生 `<details>` 公告手风琴（`暂无` 空态）；
   - **空房间 `/wander`**（`app/(editorial)/wander/page.tsx` + `EmptyRoomClient.tsx`）：素铅银灰 4:3 纯文字白立方、眉题「一间不属于自己的房间」去导语、空房完全留白、顶栏顺序 `抽取 → 布置房间 → 打乱房间` + 轻量池子过滤（`全站随机 / 作品摘句 / 评议金句`）+ 无字图标手写纸片/微点阵开关、满 24 枚即时提示、四轴标本栏（底材/字阶/墨色纯图标无文字 + `横排/竖排/复位/固定/连线/移出`，`< 1024px` 底部抽屉）、桌面边角拖拽旋转微柄 + 空白框选多移 + 键盘 `Tab`/方向键微移/`Delete`/`Esc`、底部「碎纸袋」（`拼贴`/`溯源`）、`await document.fonts.ready` + `layoutVerticalCjkText` 2x PNG 明信片导出 + `serializeEmptyRoomJsonCanvas` `.canvas` 导出 + `<= 2000` 字符 `#room=` 分享链接往返复原；
   - **全站检索 `/search`、`⌘K/Ctrl K` 弹窗与「订书机」合订本底座**（`SearchModal.tsx`、`EditorialHeader.tsx`、`SearchDirectoryClient.tsx`、`search/{page.tsx,actions.ts}`、`book-anthology-epub.ts`、`saddle-stitch-pdf.ts`、`bindery/print/page.tsx`、`BinderyPrintClient.tsx`、`print-a5.css`）：跨平台 `⌘K`/`Ctrl K` 实时检索弹窗、AO3 包含/排除多维筛选（`标签` / 赛道 / 届次 / 作者 / 字数 / 排序 / 目录与编年双视图）、免登录 `订书机` 底部坞（空态隐藏、避让安全区）与纯前端 EPUB 3.0（并发锁死 3）/ A5 印刷排版层 / A4 双面骑马钉 PDF 重排；
   - **`/about` 与 `404`/`403` 异常页**：`/about` 自由改写默认留空（`'use cache'` + `cacheTag('about')`）；`404` 定稿 `从陡壁悬崖上探出身躯`（`进入空房间 · 返回首页`），`403` 定稿 `门不能从这一侧打开`（`受邀成员登录 · 返回首页`）。
4. **`sol-rework-ticket.md` 涉 UI 放行项定向修复**：
   - `#2`（P0 `.work-skin-canvas` containment）：已于 P2 落地，本轮复核保留；
   - `#6`（P0 系统装帧/Heimu 级联隔离与键盘揭示）：`globals.css` 顶层声明 `@layer workskin;` 且 `WorkReadingClient.tsx` 将作者装帧 CSS 包入 `@layer workskin { ... }`（低于未分层系统样式），同时为正文 `.ps-block-heimu` 自动补齐 `tabIndex="0"`、`role="button"`、`aria-pressed` 与 `Enter`/`Space` 键盘揭示；
   - `#7`（D75 公共源码抽屉）：UI 已无条件凭 `rawCustomCssSource !== null` 渲染，待 Core 提交工作树内 `reading.ts` 修复后即可在访客态联验；
   - `#8`（更新请求 `expectedVersion`）：已复核 `WorkStudioEditor.tsx` 既有作品发布与草稿保存全路径均携带 `expectedVersion` / `baseVersion`；
   - `#9/#10/#11/#12`（UI 缓存标签依赖）：`apps/web/src/app/(book)/works/_loader.ts` 为公开作品页补挂 `CACHE_TAGS.salon()`，`apps/web/src/app/(editorial)/authors/[slug]/page.tsx` 动态绑定页面引用作品的 `CACHE_TAGS.work(slug)`（上限 120 条，严格守 Next 16 单次 128 上限）。

### P3 真机验收、门禁结论与跨端备忘

- **真实十年历史库（`migration-bundle-v2` 685 作品 / 693 作者 / 10 届活动 / 685 FTS5 行）实机四视口验收**：
  - 内置 `browser` 子代理（核对 `BROWSER_HOST_FACTS` 与真实截屏）+ Edge Playwright 几何矩阵：`390×844` / `1024×768` / `1280×800 ([A+ 21px])` / `1440×900` 全路由 **`noOverflow = true`、`smallZh = 0`、`CLS = 0`（`<= 0.01`）**，4 素纸 × 昼/夜 `8/8` 色值精确匹配；
  - 实测通过：门廊《抽取库》12 句双墨阶切句、纯图样素纸切换、`/home` 十年合轴编年表与实时公告手风琴保存生效、`/wander` 抽取→拼贴→竖排无裁切→2x PNG 导出→`#room=`（`760` 字符）重载 1:1 复原、`/search` 685 篇筛选与「订书机」、`/desk/admin/copy` 与 `/desk/admin/bulletins` 读写、`/about` 留白与 `404` 异常页。
- **自动化门禁**：
  - `node apps/web/scripts/verify-tokens-contrast.mjs` — **`0` 违例**（`520` 对比度断言 + `238` 文件静态扫描 + `5` 色区；豁免服务端浅底 OG 静态图生成文件 `src/server/seo/og*.ts` 的 `#9E3E37` 印章色）；
  - `pnpm format:check` / `pnpm lint` (`--max-warnings 0`) / `pnpm typecheck` / `pnpm db:fk-check` — **全部 0 报错通过**；
  - `pnpm test` — **`47 / 48` 文件、`1,133 / 1,137` 用例通过**（唯一 4 条红灯为 `tests/sol-redteam/p2.defensive.test.ts`，对应 `powlshaw-core` 工作树内尚未提交的 3 个后端点修文件，属 UI 写权禁区）；
  - `pnpm build` — **Next.js 16.4.6（Turbopack + `cacheComponents: true` + 57 条路由）+ `phase0-csp.mjs` SHA-256 白名单，退出码 `0` 通过**。
- **跨端 Core 缺陷与契约备忘（未越界触碰后端写权禁区，请 Core 跟进）**：
  1. **`import-bundle.ts` vs `search.ts` 公开检索 `visibility_scope` 不一致（实机联调发现）**：`apps/web/scripts/import-bundle.ts` 向 `search_documents` 写入 `visibility_scope = 'published'`，而 `apps/web/src/server/queries/search.ts` 查询条件过滤 `visibility_scope = 'public'`，导致 685 篇迁移作品在 `GET /api/search` 均返回 `0` 命中（`publicScopeCount = 0`）。请 Core 在 `powlshaw-core` 统一两边枚举值后重导本地库。
  2. **`powlshaw-core` 未提交 P2 点修**：`author-profile.ts`、`adjacent.ts`、`audience-restriction.ts`、`reading.ts`（含 D75 公共源码抽屉放开）仍在 `powlshaw-core` 工作树未提交；待 Core 提交合流后，`feat/ui` 变基即可让 `p2.defensive.test.ts` 4 条用例一并转绿。

---

## 5. 下一阶段入口（P4）

- **开工前必做**：待 Core 修复上述 `visibility_scope` 不一致并合流 P2/P3/P4 后端至 `main` 后，在 `e:\Tzimtzum\powlshaw-ui` 执行 `git rebase main`。
- **P4 施工范围**：`05-events.md` & `06-reviews-askbox.md` 正赛 `/powlshaw*` 与活动 `/events*` `CycleWheel` ⇄ `EditionStrip` 连卷、独立 `/reviews` 2D 悬链红丝展卷与书评读本 + 自由署名写评、和纸提问箱与 `/desk/curator` 编务台。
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
