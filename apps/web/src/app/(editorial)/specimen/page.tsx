import type { Metadata } from "next";
import Link from "next/link";
import { TOWER_TONE_KEYS, type TowerToneKey } from "@powlshaw/contracts";
import { SPECIMEN_COPY } from "@/config/site-copy";
import { TOWER_TONE_MANIFEST } from "@/lib/ui/tower-plates-manifest.generated";
import { BookTitleBlock } from "@/components/book/BookTitleBlock";
import {
  SpecimenInteractiveLab,
  SpecimenPaperAndZonesLab,
  SpecimenPrototypeFirstLab,
} from "@/components/editorial/SpecimenInteractiveLab";
import { WorkIndexRow } from "@/components/editorial/WorkIndexRow";
import { BrandMark } from "@/components/primitives/BrandMark";
import { ControlStrip } from "@/components/primitives/ControlStrip";
import { FLEURON_VARIANT_LABELS, FLEURON_VARIANTS, Fleuron } from "@/components/primitives/Fleuron";
import { Icon, type IconName } from "@/components/primitives/Icon";
import { ProseFigure } from "@/components/primitives/ProseFigure";
import { RouteHeadingFocus } from "@/components/primitives/RouteHeadingFocus";
import { SectionRule } from "@/components/primitives/SectionRule";
import { TowerPlate } from "@/components/primitives/TowerPlate";

export const metadata: Metadata = {
  title: SPECIMEN_COPY.pageTitle,
  robots: { index: false, follow: false },
};

const TOWER_SCALE_SAMPLES: ReadonlyArray<{
  readonly id: string;
  readonly labelZh: string;
  readonly detail: string;
  readonly tone: TowerToneKey;
  readonly heightClass: string;
  readonly clearanceClass: string;
  readonly zone: "core" | "salon";
}> = [
  {
    id: "scale-hero",
    labelZh: "中号完整塔 · hero（220px / 移动 128px）",
    detail: "/powlshaw 正赛总馆 · /events 大型活动封面",
    tone: "vermilion",
    heightClass: "h-[128px] sm:h-[180px] lg:h-[208px]",
    clearanceClass: "pr-[8rem] sm:pr-[11rem] lg:pr-[12.5rem]",
    zone: "core",
  },
  {
    id: "scale-masthead",
    labelZh: "小号完整塔 · masthead（156px / 移动 112px）",
    detail: "/reading 共读 · /search 全站检索",
    tone: "lacquer",
    heightClass: "h-[112px] sm:h-[136px] lg:h-[156px]",
    clearanceClass: "pr-[7rem] sm:pr-[8.5rem] lg:pr-[9.75rem]",
    zone: "core",
  },
  {
    id: "scale-salon",
    labelZh: "青瓷区素绯塔 · masthead（156px / 移动 112px）",
    detail: "/salon 讨论室青瓷顶线 × 素绯浅朱完整塔",
    tone: "mist",
    heightClass: "h-[112px] sm:h-[136px] lg:h-[156px]",
    clearanceClass: "pr-[7rem] sm:pr-[8.5rem] lg:pr-[9.75rem]",
    zone: "salon",
  },
];

const ICON_SPECIMEN_NAMES: readonly IconName[] = [
  "book-open",
  "bookmark",
  "lock",
  "search",
  "inbox",
  "message-square",
  "sliders-horizontal",
  "download",
  "share-2",
  "code-2",
];

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const BRIGHT_TEST_URI = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" fill="#FBF9F5"/><circle cx="320" cy="130" r="76" fill="none" stroke="#1A1916" stroke-width="2"/><line x1="120" y1="130" x2="520" y2="130" stroke="#3D3A34" stroke-width="1"/><circle cx="320" cy="130" r="42" fill="none" stroke="#B2342C" stroke-width="1.5"/></svg>',
);

const DARK_TEST_URI = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" fill="#171612"/><circle cx="220" cy="120" r="56" fill="none" stroke="#ECE6D9" stroke-width="1.5"/><circle cx="410" cy="105" r="4" fill="#DDB052"/><circle cx="460" cy="150" r="3" fill="#AFC6D8"/><path d="M80 210 Q280 165 560 205" fill="none" stroke="#86A3BA" stroke-width="1.5"/></svg>',
);

const LINEART_MAP_URI = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" fill="#FFFFFF"/><rect x="24" y="24" width="592" height="212" fill="none" stroke="#000000" stroke-width="2"/><path d="M60 185 C160 120 260 195 360 130 C450 75 510 145 580 95" fill="none" stroke="#000000" stroke-width="1.8"/><circle cx="210" cy="154" r="6" fill="#000000"/><circle cx="360" cy="130" r="6" fill="none" stroke="#000000" stroke-width="2"/><line x1="24" y1="90" x2="616" y2="90" stroke="#000000" stroke-width="0.8" stroke-dasharray="4 4"/></svg>',
);

export default function VisualSpecimenPage() {
  const { sections } = SPECIMEN_COPY;

  const sampleWorks = [
    {
      idx: "01",
      title: "倒悬的观测站与第七次涨潮",
      hook: "第十届无分类主赛道（'literary'）+ 作者自拟风物轻签。",
      track: "literary" as const,
      motifTag: "铁塔 · 潮汐",
      author: "林汐",
      words: 14280,
      stamp: "new" as const,
      finalist: true,
    },
    {
      idx: "02",
      title: "子午线上的旧浑仪",
      hook: "第 1–9 届历史科幻赛道（列表已锁定去图标纯排印）。",
      track: "scifi" as const,
      motifTag: "浑仪 · 冬夜",
      author: "木墨",
      words: 6420,
      stamp: null,
      finalist: true,
    },
    {
      idx: "03",
      title: "蕨叶与弦月之书",
      hook: "第 1–9 届历史奇幻赛道（列表已锁定去图标纯排印）。",
      track: "fantasy" as const,
      motifTag: "压叶 · 博物",
      author: "林深",
      words: 8910,
      stamp: null,
      finalist: false,
    },
    {
      idx: "04",
      title: "晚班渡轮时刻表",
      hook: "破晓外场短篇习作。",
      track: "out_of_comp" as const,
      motifTag: "渡口 · 寒雾",
      author: "白鹭洲",
      words: 3250,
      stamp: "updated" as const,
      finalist: false,
    },
  ];

  return (
    <div className="flex flex-col">
      <RouteHeadingFocus targetId="specimen-main-heading" />

      {/* Editorial Asymmetric Masthead Band (complete inverted Tokyo Tower flush top-right overhang) */}
      <header className="ps-masthead-band relative border-t-2 border-[var(--ink-primary)] pt-[var(--spacing-1)] pb-[var(--spacing-1)]">
        <TowerPlate tone="vermilion" size="hero" placement="overhang" />
        {/* Tiered avoidance: upper eyebrow + heading clear splayed legs; lower lead & buttons breathe naturally */}
        <div className="relative z-[1] max-w-[52rem] pr-[8rem] sm:pr-[11rem] lg:pr-[13.5rem]">
          <p className="m-0 mb-[var(--spacing-q)] font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--accent-vermilion-ink)]">
            {SPECIMEN_COPY.eyebrow}
          </p>
          <h1
            id="specimen-main-heading"
            tabIndex={-1}
            className="m-0 font-[family-name:var(--font-display-serif)] text-[1.95rem] leading-[1.3] font-normal tracking-[0.03em] text-[var(--ink-primary)] outline-none"
          >
            {SPECIMEN_COPY.heading}
          </h1>
        </div>
        <p className="relative z-[1] mt-[var(--spacing-h)] mb-0 max-w-[46rem] text-[0.95rem] text-[var(--ink-secondary)] sm:pr-[7.5rem] lg:pr-[9.5rem]">
          {SPECIMEN_COPY.lead}
        </p>
        <div className="relative z-[1] mt-[var(--spacing-h)] flex flex-wrap items-center gap-3">
          <Link
            href="/specimen-book"
            className="inline-flex min-h-[44px] items-center border border-[var(--ink-primary)] px-4 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--ink-primary)] hover:text-[var(--bg-page)]"
          >
            {SPECIMEN_COPY.openBookWorkbenchLink}
          </Link>
          <Link
            href="/specimen/wheel/10"
            className="inline-flex min-h-[44px] items-center border border-[var(--border-control)] px-4 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] no-underline transition-colors duration-[120ms] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
          >
            打开 CycleWheel 跨页打样（第 10 届）→
          </Link>
        </div>
      </header>

      {/* BLOCK 1: Four-Paper × Day/Night, Five-Zone Registry, ArictiaButton, GateFrameButton, 28px Mark Grid & 20px Bubble */}
      <SectionRule eyebrow="签收一 · 四案素纸昼夜、五色区白名单与 V6 原语" />
      <section className="mt-[var(--spacing-1)]">
        <SpecimenPaperAndZonesLab />
      </section>

      {/* BLOCK 2: Three High-Risk Frontend Components Prototype-First Workbench (`D75`) */}
      <SectionRule eyebrow="签收二 · 三大高危前端组件样张先行（Prototype-First · D75）" />
      <section className="mt-[var(--spacing-1)]">
        <SpecimenPrototypeFirstLab />
      </section>

      {/* BLOCK 3: Typography (`Noto Serif SC` + `PS-CJK-Punct`), WorkIndexRow (`literary` + `motifTag`) & `<Icon />` */}
      <SectionRule eyebrow={sections.s4Eyebrow} adjacentToControlStrip />
      <ControlStrip className="mt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)]">
            {sections.s4Title}
          </span>
          <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
            Noto Serif SC · PS-CJK-Punct · 640/1024/1280
          </span>
        </div>
      </ControlStrip>

      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-4">
          <div className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-4">
            <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              作品列表纯排印锁定（Phase B）
            </p>
            <p className="m-0 font-[family-name:var(--font-ui)] text-[12.5px] leading-[1.6] font-medium text-[var(--ink-secondary)]">
              全站 WorkIndexRow 与 BookTitleBlock 已彻底移除赛道几何符号（含第 1–9
              届），仅保留序号、题名与可选风物轻签。
            </p>
          </div>

          <div className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-4">
            <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              &lt;Icon /&gt; 统一覆写 1.35px square/miter（零裸引 lucide-react）
            </p>
            <div className="flex flex-wrap items-center gap-3 text-[var(--ink-primary)]">
              {ICON_SPECIMEN_NAMES.map((iconName) => (
                <span
                  key={iconName}
                  className="inline-flex h-9 w-9 items-center justify-center border border-[var(--border-hair)] bg-[var(--bg-page)]"
                  title={iconName}
                >
                  <Icon name={iconName} size={15} />
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-4">
            <div className="flex flex-col gap-1">
              <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                BrandMark · 方案 F1+ 朔望同圆（悬停/聚焦预览蚀影）
              </p>
              <Link
                href="/home"
                className="ps-syzygy-trigger inline-flex min-h-[44px] w-fit items-center text-[var(--ink-primary)] no-underline"
              >
                <BrandMark variant="ink" size={28} showWordmark />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="flex flex-col items-center gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-page)] p-2.5 text-center">
                <BrandMark variant="ink" phase="auto" size={48} />
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  常驻残月
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-page)] p-2.5 text-center">
                <BrandMark variant="ink" phase="sun" size={48} interactiveHover={false} />
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  F1+ 日轮
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-page)] p-2.5 text-center">
                <BrandMark variant="ink" phase="moon" size={48} interactiveHover={false} />
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  E3 残月
                </span>
              </div>
              <div className="flex flex-col items-center justify-between gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-page)] p-2.5 text-center">
                <div className="flex h-[48px] items-center justify-center">
                  <BrandMark variant="vermilion" size={32} interactiveHover={false} />
                </div>
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  奥付朱印
                </span>
              </div>
              <div className="flex flex-col items-center gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-page)] p-2.5 text-center">
                <BrandMark
                  variant="monochrome"
                  size={48}
                  interactiveHover={false}
                  decorative
                  className="text-[var(--ink-primary)] opacity-[0.22]"
                />
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  空态水印
                </span>
              </div>
              <div
                data-brand-phase="sun"
                className="flex flex-col items-center gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-page)] p-2.5 text-center"
              >
                <BrandMark variant="ink" phase="auto" size={48} />
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  节季日轮
                </span>
              </div>
            </div>

            <div className="border-t border-[var(--border-hair)] pt-3">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                全尺寸微缩对照（≤24px 自动切换 Micro 粗镂空）
              </p>
              <div className="flex flex-wrap items-end justify-between gap-2">
                {([16, 24, 28, 32, 56] as const).map((px) => (
                  <div key={px} className="flex flex-col items-center gap-1">
                    <BrandMark size={px} interactiveHover={false} decorative />
                    <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] tabular-nums">
                      {px}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-5 lg:col-span-8">
          <div className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-4">
            {sampleWorks.map((w, idx) => (
              <WorkIndexRow
                key={w.idx}
                indexLabel={w.idx}
                href="/specimen-book"
                title={w.title}
                subtitleHook={w.hook}
                trackVariant={w.track}
                motifTag={w.motifTag}
                authorLabel={w.author}
                wordCount={w.words}
                stampBadge={w.stamp}
                isFinalist={w.finalist}
                totalRowsInBlock={sampleWorks.length}
                isLast={idx === sampleWorks.length - 1}
              />
            ))}
          </div>

          <div className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5">
            <p lang="zh-CN" className="m-0 mb-3 text-[1.05rem] text-[var(--ink-primary)]">
              {sections.s4PunctSampleZh}
            </p>
            <p
              lang="en"
              className="m-0 border-t border-[var(--border-hair)] pt-3 text-[1.02rem] italic text-[var(--ink-secondary)]"
            >
              {sections.s4PunctSampleEn}
            </p>
          </div>

          <div className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-6">
            <BookTitleBlock
              eyebrow={SPECIMEN_COPY.bookWorkbench.workEyebrow}
              motifTag="浑仪 · 潮汐"
              title={SPECIMEN_COPY.bookWorkbench.workTitle}
              subtitleHook={SPECIMEN_COPY.bookWorkbench.workLead}
              authorLine={SPECIMEN_COPY.bookWorkbench.workAuthor}
              wordCount={16610}
              publishedDateLabel="2026-12-02"
            />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="ps-prose" data-paragraph-mode="cjk_indent">
                <span className="mb-2 block font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  {sections.s4IndentModeLabel}
                </span>
                <p>{sections.s4SamplePara1}</p>
              </div>
              <div className="ps-prose" data-paragraph-mode="modern_block">
                <span className="mb-2 block font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  {sections.s4ModernModeLabel}
                </span>
                <p>{sections.s4SamplePara2}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
              {FLEURON_VARIANTS.map((variant, idx) => (
                <div
                  key={variant}
                  className={`flex flex-col items-center border border-[var(--border-hair)] px-3 py-2 ${idx === FLEURON_VARIANTS.length - 1 ? "sm:col-span-2" : ""}`.trim()}
                >
                  <Fleuron variant={variant} className="my-1" />
                  <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                    {FLEURON_VARIANT_LABELS[variant]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* BLOCK 4: 5 Red-Spectrum Complete Tokyo Tower Tones & 3-Tier Scale Sharpness Matrix */}
      <SectionRule eyebrow={sections.s5Eyebrow} adjacentToControlStrip />
      <ControlStrip className="mt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)]">
            {sections.s5Title}
          </span>
          <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
            5 red tones · full silhouette · 1x/2x/3x WebP
          </span>
        </div>
      </ControlStrip>

      <section className="mt-[var(--spacing-1)] flex flex-col gap-6">
        <div>
          <p className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--ink-muted)]">
            {sections.s5CoreHeading}
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {TOWER_TONE_KEYS.map((toneKey) => {
              const entry = TOWER_TONE_MANIFEST[toneKey];
              const isSalonCard = toneKey === "mist";
              return (
                <div
                  key={toneKey}
                  data-zone={isSalonCard ? "salon" : "core"}
                  className={`relative flex min-h-[256px] flex-col justify-start border border-[var(--border-hair)] border-t-2 bg-[var(--bg-sheet)] p-4 ${
                    isSalonCard
                      ? "border-t-[var(--zone-salon-accent)]"
                      : "border-t-[var(--ink-primary)]"
                  }`}
                >
                  <TowerPlate
                    tone={toneKey}
                    size="specimen"
                    placement="overhang"
                    loading="lazy"
                    label={`${entry.labelZh}完整东京塔（${entry.defaultChannel}）`}
                  />
                  <div className="relative z-[1] pt-[168px]">
                    <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                      {toneKey}
                    </p>
                    <p className="m-0 mt-1 font-[family-name:var(--font-display-serif)] text-[1.05rem] text-[var(--ink-primary)]">
                      {entry.labelZh}
                    </p>
                    <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                      {entry.defaultChannel}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <p className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--ink-muted)]">
            {sections.s5ReserveHeading}
          </p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {TOWER_SCALE_SAMPLES.map((sample) => (
              <div
                key={sample.id}
                data-zone={sample.zone}
                className={`relative min-h-[224px] border border-[var(--border-hair)] border-t-2 bg-[var(--bg-sheet)] p-4 ${
                  sample.zone === "salon"
                    ? "border-t-[var(--zone-salon-accent)]"
                    : "border-t-[var(--ink-primary)]"
                }`}
              >
                <TowerPlate
                  tone={sample.tone}
                  placement="overhang"
                  loading="lazy"
                  className={sample.heightClass}
                  label={sample.labelZh}
                />
                <div className={`relative z-[1] ${sample.clearanceClass}`}>
                  <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                    tone=&quot;{sample.tone}&quot;
                  </p>
                  <p className="m-0 mt-1 font-[family-name:var(--font-display-serif)] text-[1rem] leading-[1.4] text-[var(--ink-primary)]">
                    {sample.labelZh}
                  </p>
                </div>
                <p className="relative z-[1] mt-3 mb-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] sm:pr-[5.5rem]">
                  {sample.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* BLOCK 5: Interactive Form Suite & Three V6 Ritual Moments */}
      <SectionRule eyebrow={sections.s8Eyebrow} />
      <section className="mt-[var(--spacing-1)]">
        <SpecimenInteractiveLab />
      </section>

      {/* BLOCK 6: ProseFigure Smart Dark / Paperize */}
      <SectionRule eyebrow={sections.s9Eyebrow} />
      <section className="mt-[var(--spacing-1)]">
        <div className="work-skin-canvas grid grid-cols-1 gap-4 border border-[var(--border-hair)] p-5 lg:grid-cols-3">
          <ProseFigure
            src={BRIGHT_TEST_URI}
            alt={sections.s9BrightCaption}
            width={640}
            height={260}
            isBright
            caption={sections.s9BrightCaption}
          />
          <ProseFigure
            src={DARK_TEST_URI}
            alt={sections.s9DarkCaption}
            width={640}
            height={260}
            isBright={false}
            caption={sections.s9DarkCaption}
          />
          <ProseFigure
            src={LINEART_MAP_URI}
            alt={sections.s9PaperizeCaption}
            width={640}
            height={260}
            paperize
            caption={sections.s9PaperizeCaption}
          />
        </div>
      </section>
    </div>
  );
}
