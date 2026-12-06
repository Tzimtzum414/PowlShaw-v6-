# PowlShaw V6.0 Open-Source Fonts, Brand Seal & Tokyo Tower Visual Assets Ledger (`CREDITS.md`)

> 契约依据：`docs/superpowers/specs/v6/02-design-system.md`（开源自托管字体、5 档红调完整倒悬东京塔视觉资产管线与品牌标识规范）。
> 红线承诺：全站字体 100% 采用 SIL Open Font License 1.1 开源授权；全站品牌印章与 5 档同源红系完整倒悬东京塔（`TOWER_TONE_KEYS`：`vermilion / lacquer / mist / amber / crimson`）均为破晓写作组原创自有资产；原 16 枚公版博物/天文铜版题饰已随 V6.0 视觉收束全量退役清理；仓库内严禁且不存在任何 AI 生成图像。

---

## 一、品牌印章与纸纤维瓦片资产（`AST-01`、`AST-02`、`AST-24`）

| 资产编号 | 文件路径                                                                                | 说明与生成方式                                                                                                                                                                                                                                                            | 授权状态                               |
| -------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `AST-01` | `apps/web/assets/brand/brand-mark.svg`、`apps/web/public/brand-mark.svg`                | 基于破晓既有原稿 `apps/web/assets/brand/apple-touch-icon.png` 单路径矢量化重绘的「实心圆 + 阴刻飞鸟」负形印章（昼夜严守实心圆负形关系）                                                                                                                                   | 破晓写作组原创自有品牌资产             |
| `AST-02` | `apps/web/public/{favicon.svg,favicon.ico,apple-touch-icon.png}`                        | 自适应昼夜矢量 `favicon.svg`、`16/32/48` 多尺寸 `favicon.ico` 及预留 `10%`（`18px`）`#FAF8F4` 清润和纸安全边的 `180×180` 触控图标                                                                                                                                         | 破晓写作组原创自有品牌资产             |
| `AST-03` | `apps/web/assets/tower/tower-v6-3d-{day,night}-4x.png`、`apps/web/public/plates/tower/` | 破晓倒悬东京塔 4× 原生无损透明 3D 渲染母版（昼/夜 `3632×3880`）、`/home` 首页三档主图 WebP，以及由 `scripts/build-tower-plates.mjs` 离线预烘焙的 5 档同源红系完整轮廓锐化 WebP（`vermilion / lacquer / mist / amber / crimson`，各含 `1x/2x/3x` 昼/夜双版，零裁切零模糊） | 破晓写作组原创自有视觉资产             |
| `AST-24` | `apps/web/public/textures/washi-grain.*.avif`                                           | 由 `@powlshaw/asset-pipeline`（`buildPaperGrain`）确定性周期噪声算法生成的 `256×256` 无缝灰度纸纤维瓦片（`≤ 6 KB`，零实时 `feTurbulence`）                                                                                                                                | 程序化数学生成（CC0 等效自有代码产物） |

---

## 二、五款自托管开源字体与 `PS-CJK-Punct` 标点归位子集（`02 §R3`）

| 字体角色                                                                                      | 字体家族名                                                  | 源文件路径（`apps/web/assets/fonts-source/`）                   | 上游开源仓库与版权声明                                                                                                        | 开源协议                  |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 刊头与作品主标题（`--font-display-serif`）及 `PS-CJK-Punct-Display` / `og-display-subset.ttf` | `GenRyuMin`（源流明体 400 / 500）                           | `GenRyuMin-Regular.ttf`、`GenRyuMin-Medium.ttf`                 | But Ko (`https://github.com/ButTaiwan/genryu-font`, v2.100, derived from Adobe Source Han Serif)                              | SIL Open Font License 1.1 |
| 正文衬线（`--font-body-serif`）及 `PS-CJK-Punct-Body`（400 / 600 双字重）                     | `Source Han Serif SC`（思源宋体 / Noto Serif SC 400 / 600） | `SourceHanSerifSC-Regular.ttf`、`SourceHanSerifSC-SemiBold.ttf` | Adobe / Google (`https://github.com/notofonts/noto-cjk` / `https://github.com/google/fonts/tree/main/ofl/notoserifsc`)        | SIL Open Font License 1.1 |
| 导语、引文与旁注便笺（`--font-marginalia`）及 `PS-CJK-Punct-Kai`                              | `LXGW WenKai Screen`（霞鹜文楷屏幕阅读版 400）              | `LXGWWenKaiScreen-Regular.ttf`                                  | LXGW (`https://github.com/lxgw/LxgwWenKai-Screen`, derived from Fontworks Klee One)                                           | SIL Open Font License 1.1 |
| 西文衬线、刊期大数字与旁注外文斜体                                                            | `Newsreader`（可变正体与可变斜体 300–600）                  | `Newsreader-Variable.ttf`、`Newsreader-Italic-Variable.ttf`     | Production Type (`https://github.com/productiontype/Newsreader` / `https://github.com/google/fonts/tree/main/ofl/newsreader`) | SIL Open Font License 1.1 |
| 等宽序号、时间戳与矩阵坐标（`--font-mono`）                                                   | `JetBrains Mono`（可变等宽 400–600）                        | `JetBrainsMono-Variable.ttf`                                    | JetBrains s.r.o. (`https://github.com/JetBrains/JetBrainsMono`)                                                               | SIL Open Font License 1.1 |

> 注：中文标点归位子集 `PS-CJK-Punct-*` 由 `scripts/build-fonts.mjs` 从上述对应 SIL OFL 字体源按 `02 §R3.1` 抽取中西共用标点与中文全角标点全集，并完整保留 `GSUB` 双破折号合字（`U+2014 U+2014 → U+2E3A`）及 `GPOS` `halt` / `vhal` / `chws` / `kern` 连续标点挤压表。
