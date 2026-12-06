import type { Metadata } from "next";
import Link from "next/link";
import { EMBLEM_ASSET_KEYS, type EmblemAssetKey } from "@powlshaw/contracts";
import { SPECIMEN_COPY } from "@/config/site-copy";
import { BookTitleBlock } from "@/components/book/BookTitleBlock";
import {
  SpecimenInteractiveLab,
  SpecimenPaperAndZonesLab,
  SpecimenPrototypeFirstLab,
} from "@/components/editorial/SpecimenInteractiveLab";
import { WorkIndexRow } from "@/components/editorial/WorkIndexRow";
import { BrandMark } from "@/components/primitives/BrandMark";
import { ControlStrip } from "@/components/primitives/ControlStrip";
import { Etching } from "@/components/primitives/Etching";
import { Fleuron } from "@/components/primitives/Fleuron";
import { Icon, type IconName } from "@/components/primitives/Icon";
import { ProseFigure } from "@/components/primitives/ProseFigure";
import { RouteHeadingFocus } from "@/components/primitives/RouteHeadingFocus";
import { SectionRule } from "@/components/primitives/SectionRule";
import { TrackGlyph } from "@/components/primitives/TrackGlyph";

export const metadata: Metadata = {
  title: SPECIMEN_COPY.pageTitle,
  robots: { index: false, follow: false },
};

const CORE_ETCHING_KEYS: readonly EmblemAssetKey[] = [
  "armillary",
  "fern-moon",
  "orrery",
  "owl",
  "compass",
  "herbarium",
  "alembic",
  "cabinet",
  "hourglass",
  "comet",
];

const RESERVE_ETCHING_KEYS: readonly EmblemAssetKey[] = EMBLEM_ASSET_KEYS.filter((k) =>
  k.startsWith("reserve-"),
);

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
      hook: "第 1–9 届历史科幻赛道兼容符。",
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
      hook: "第 1–9 届历史奇幻赛道兼容符。",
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

      {/* Editorial Asymmetric Masthead Band (bottom L1 rule provided by adjacent SectionRule) */}
      <header className="ps-masthead-band grid grid-cols-1 items-end gap-6 pb-[var(--spacing-1)] lg:grid-cols-12">
        <div className="lg:col-span-8">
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
          <p className="mt-[var(--spacing-h)] mb-0 text-[0.95rem] text-[var(--ink-secondary)]">
            {SPECIMEN_COPY.lead}
          </p>
          <div className="mt-[var(--spacing-h)] flex flex-wrap items-center gap-3">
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
        </div>
        <div className="flex justify-start lg:col-span-4 lg:justify-end">
          <Etching name="armillary" size="masthead" tone="secondary" />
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
              TrackGlyph（含 V6 &apos;literary&apos; 与 1–9 届档案）
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <TrackGlyph track="literary" showLabel />
              <TrackGlyph track="fantasy" showLabel />
              <TrackGlyph track="scifi" showLabel />
              <TrackGlyph track="out_of_comp" showLabel />
              <TrackGlyph track="special" showLabel />
            </div>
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

          <div className="flex flex-wrap items-center gap-4 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-4">
            <BrandMark variant="ink" size={24} showWordmark />
            <BrandMark variant="vermilion" size={32} interactiveHover={false} />
            <BrandMark variant="vermilion" size={48} interactiveHover={false} />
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
              trackVariant="literary"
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
            <div className="grid grid-cols-3 gap-2 pt-2">
              <Fleuron variant="cjk-rings" />
              <Fleuron variant="asterism" />
              <Fleuron variant="floral" />
            </div>
          </div>
        </div>
      </section>

      {/* BLOCK 4: 16 Copperplate Etchings (Preserved P1 Asset Pipeline) */}
      <SectionRule eyebrow={sections.s5Eyebrow} />
      <section className="mt-[var(--spacing-1)] flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {CORE_ETCHING_KEYS.map((key) => (
            <div
              key={key}
              className="flex flex-col items-center justify-between gap-2 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-3"
            >
              <Etching name={key} size="specimen" tone="secondary" label={key} />
              <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)]">
                {key}
              </span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {RESERVE_ETCHING_KEYS.map((key) => {
            const accentKey = key.replace("reserve-", "");
            return (
              <div
                key={key}
                data-event-accent={accentKey}
                className="flex flex-col items-center justify-between gap-2 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-3"
              >
                <Etching name={key} size="specimen" tone="event" label={key} />
                <span
                  className="font-[family-name:var(--font-mono)] text-[11px]"
                  style={{ color: "var(--ev-accent-ink)" }}
                >
                  {key}
                </span>
              </div>
            );
          })}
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
