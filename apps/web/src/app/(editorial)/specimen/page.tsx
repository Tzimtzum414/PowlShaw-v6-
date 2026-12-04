import type { Metadata } from "next";
import Link from "next/link";
import {
  EMBLEM_ASSET_KEYS,
  EVENT_ACCENT_KEYS,
  TRACK_VARIANTS,
  type EmblemAssetKey,
} from "@powlshaw/contracts";
import { SITE_COPY, SPECIMEN_COPY } from "@/config/site-copy";
import { BookTitleBlock } from "@/components/book/BookTitleBlock";
import {
  SpecimenGrainComparison,
  SpecimenInteractiveLab,
} from "@/components/editorial/SpecimenInteractiveLab";
import { WorkIndexRow } from "@/components/editorial/WorkIndexRow";
import { BrandMark } from "@/components/primitives/BrandMark";
import { ControlStrip } from "@/components/primitives/ControlStrip";
import { EditionNumeral } from "@/components/primitives/EditionNumeral";
import { Etching } from "@/components/primitives/Etching";
import { FactionGlyph } from "@/components/primitives/FactionGlyph";
import { Fleuron } from "@/components/primitives/Fleuron";
import { Hairline } from "@/components/primitives/Hairline";
import { ProseFigure } from "@/components/primitives/ProseFigure";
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

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// Deterministic programmatic SVG test plates for ProseFigure (zero AI imagery)
const BRIGHT_TEST_URI = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" fill="#FBF9F5"/><circle cx="320" cy="130" r="76" fill="none" stroke="#1A1916" stroke-width="2"/><line x1="120" y1="130" x2="520" y2="130" stroke="#3D3A34" stroke-width="1"/><circle cx="320" cy="130" r="42" fill="none" stroke="#B8332A" stroke-width="1.5"/></svg>',
);

const DARK_TEST_URI = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" fill="#171612"/><circle cx="220" cy="120" r="56" fill="none" stroke="#ECE6D9" stroke-width="1.5"/><circle cx="410" cy="105" r="4" fill="#DDB052"/><circle cx="460" cy="150" r="3" fill="#AFC6D8"/><path d="M80 210 Q280 165 560 205" fill="none" stroke="#86A3BA" stroke-width="1.5"/></svg>',
);

const LINEART_MAP_URI = svgDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 260"><rect width="640" height="260" fill="#FFFFFF"/><rect x="24" y="24" width="592" height="212" fill="none" stroke="#000000" stroke-width="2"/><path d="M60 185 C160 120 260 195 360 130 C450 75 510 145 580 95" fill="none" stroke="#000000" stroke-width="1.8"/><circle cx="210" cy="154" r="6" fill="#000000"/><circle cx="360" cy="130" r="6" fill="none" stroke="#000000" stroke-width="2"/><line x1="24" y1="90" x2="616" y2="90" stroke="#000000" stroke-width="0.8" stroke-dasharray="4 4"/></svg>',
);

export default function VisualSpecimenPage() {
  const { sections } = SPECIMEN_COPY;

  const shortWorks = [
    {
      idx: "01",
      title: "子午线上的旧浑仪",
      hook: "冬至夜天文台值守手记。",
      track: "scifi" as const,
      author: "木墨",
      words: 6420,
      stamp: "new" as const,
      finalist: true,
    },
    {
      idx: "02",
      title: "蕨叶与弦月之书",
      hook: "山林植物志残卷考。",
      track: "fantasy" as const,
      author: "林深",
      words: 8910,
      stamp: null,
      finalist: false,
    },
    {
      idx: "03",
      title: "晚班渡轮时刻表",
      hook: "外场短篇习作。",
      track: "out_of_comp" as const,
      author: "白鹭洲",
      words: 3250,
      stamp: "updated" as const,
      finalist: false,
    },
  ];

  const nineRows = Array.from({ length: 9 }, (_, i) => ({
    idx: String(i + 1).padStart(2, "0"),
    title: `${SITE_COPY.pages.powlshaw.title} · 卷 ${i + 1}`,
    track: TRACK_VARIANTS[i % TRACK_VARIANTS.length]!,
    author: i % 2 === 0 ? "木墨" : "#W26-7K3M",
    words: 4100 + i * 630,
  }));

  return (
    <div className="flex flex-col">
      {/* Hidden SVG Color-Vision Deficiency Matrices (Viénot 1999 Protan / Deutan) for Block 7 */}
      <svg aria-hidden="true" className="pointer-events-none fixed h-0 w-0 overflow-hidden">
        <defs>
          <filter id="ps-cvd-protan">
            <feColorMatrix
              type="matrix"
              values="0.152286 1.052583 -0.204868 0 0  0.114503 0.786281 0.099216 0 0  -0.003882 -0.048116 1.051998 0 0  0 0 0 1 0"
            />
          </filter>
          <filter id="ps-cvd-deutan">
            <feColorMatrix
              type="matrix"
              values="0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.011820 0.042940 0.968881 0 0  0 0 0 1 0"
            />
          </filter>
        </defs>
      </svg>

      {/* Editorial Asymmetric Masthead Band (Left 8 cols <= 33px title + Right 4 cols 3 --lh Etching + Bottom 2px L1 Rule) */}
      <header className="ps-masthead-band grid grid-cols-1 items-end gap-6 border-b-2 border-[var(--ink-primary)] pb-[var(--spacing-1)] lg:grid-cols-12">
        <div className="lg:col-span-8">
          <p className="m-0 mb-[var(--spacing-q)] font-[family-name:var(--font-ui)] text-[0.8rem] tracking-[0.14em] text-[var(--ink-muted)]">
            {SPECIMEN_COPY.eyebrow}
          </p>
          <h1 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.95rem] leading-[1.3] font-normal tracking-[0.03em] text-[var(--ink-primary)]">
            {SPECIMEN_COPY.heading}
          </h1>
          <p className="mt-[var(--spacing-h)] mb-0 text-[0.95rem] text-[var(--ink-secondary)]">
            {SPECIMEN_COPY.lead}
          </p>
          <div className="mt-[var(--spacing-h)]">
            <Link
              href="/specimen-book"
              className="inline-flex min-h-[44px] items-center border border-[var(--ink-primary)] px-4 font-[family-name:var(--font-ui)] text-[0.82rem] text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--ink-primary)] hover:text-[var(--bg-editorial)]"
            >
              {SPECIMEN_COPY.openBookWorkbenchLink}
            </Link>
          </div>
        </div>
        <div className="flex justify-start lg:col-span-4 lg:justify-end">
          <Etching name="armillary" size="masthead" tone="secondary" />
        </div>
      </header>

      {/* =====================================================================
          BLOCK 1: Warm Day / Lamp-lit Ink Night Swatches & 3+9 Asymmetric Grid
          ===================================================================== */}
      <SectionRule eyebrow={sections.s1Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal text-[var(--ink-primary)]">
            {sections.s1Title}
          </h2>
          <p className="mt-2 mb-0 font-[family-name:var(--font-marginalia)] text-[0.85rem] text-[var(--ink-secondary)]">
            {sections.s1Note}
          </p>
        </div>
        <div className="flex flex-col gap-4 lg:col-span-9">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { name: "--bg-editorial", cssVar: "var(--bg-editorial)" },
              { name: "--bg-washi-frame", cssVar: "var(--bg-washi-frame)" },
              { name: "--bg-book-page", cssVar: "var(--bg-book-page)" },
              { name: "--bg-subtle", cssVar: "var(--bg-subtle)" },
            ].map((swatch) => (
              <div
                key={swatch.name}
                style={{ backgroundColor: swatch.cssVar }}
                className="border border-[var(--border-control)] p-3"
              >
                <span className="block font-[family-name:var(--font-mono)] text-[0.74rem] text-[var(--ink-primary)]">
                  {swatch.name}
                </span>
              </div>
            ))}
          </div>

          {/* Warm Ink Baseline vs Legacy Cold Gray Reference (`02 §R1.1`) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                {sections.warmInkLabel}
              </p>
              <p className="m-0 text-[var(--ink-primary)]">{DEFAULT_SAMPLE_LINE}</p>
              <p className="m-0 text-[0.9rem] text-[var(--ink-secondary)]">{DEFAULT_SAMPLE_LINE}</p>
              <p className="m-0 text-[0.82rem] text-[var(--ink-muted)]">{DEFAULT_SAMPLE_LINE}</p>
            </div>
            <div className="border border-[var(--border-hair)] bg-[#FAF8F4] p-4 text-[#181A1F]">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.76rem] text-[#565B66]">
                {sections.legacyColdLabel}
              </p>
              <p className="m-0 text-[#181A1F]">{DEFAULT_SAMPLE_LINE}</p>
              <p className="m-0 text-[0.9rem] text-[#3A3F4A]">{DEFAULT_SAMPLE_LINE}</p>
              <p className="m-0 text-[0.82rem] text-[#565B66]">{DEFAULT_SAMPLE_LINE}</p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOCK 2: Inner-Book Washi Fiber Tile 3-Tier Opacity Comparison
          ===================================================================== */}
      <SectionRule eyebrow={sections.s2Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal">
            {sections.s2Title}
          </h2>
          <p className="mt-2 mb-0 font-[family-name:var(--font-marginalia)] text-[0.85rem] text-[var(--ink-secondary)]">
            {sections.s2Note}
          </p>
        </div>
        <div className="lg:col-span-9">
          <SpecimenGrainComparison />
        </div>
      </section>

      {/* =====================================================================
          BLOCK 3: Three-Tier Line System, ControlStrip De-duplication & Call-Slip
          ===================================================================== */}
      <SectionRule eyebrow={sections.s3Eyebrow} adjacentToControlStrip />
      <ControlStrip className="mt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-[var(--ink-primary)]">{sections.s3Title}</span>
          <span className="font-[family-name:var(--font-mono)] text-[0.74rem] text-[var(--ink-muted)]">
            L1 (2px) · L2 (1px) · L3 (55% oklab / ≤8 frameless)
          </span>
        </div>
      </ControlStrip>

      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <p className="m-0 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-muted)]">
            {sections.s3ShortListHeading}
          </p>
        </div>
        <div className="flex flex-col gap-6 lg:col-span-9">
          {/* Short list <= 8 rows: zero inter-row hairlines */}
          <div className="border-t border-[var(--border-hair)] pt-2">
            {shortWorks.map((w, idx) => (
              <WorkIndexRow
                key={w.idx}
                indexLabel={w.idx}
                href="/specimen-book"
                title={w.title}
                subtitleHook={w.hook}
                trackVariant={w.track}
                authorLabel={w.author}
                wordCount={w.words}
                stampBadge={w.stamp}
                isFinalist={w.finalist}
                totalRowsInBlock={shortWorks.length}
                isLast={idx === shortWorks.length - 1}
              />
            ))}
          </div>

          {/* Compact 2-line BP Battle Variant */}
          <div>
            <Hairline tier="l2" className="mb-2" />
            <WorkIndexRow
              variant="compact-2line"
              indexLabel="BP1"
              href="/specimen-book"
              title="苍穹测绘局的最后一封电报"
              trackVariant="special"
              faction="faction_a"
              factionName="苍绿阵营"
              authorLabel="#W26-9A2F"
              wordCount={7840}
              matchGroupLabel="第 03 对战组"
              bpTags={["子午线", "失重温室", "旧电报"]}
              stampBadge="new"
              isFinalist
              totalRowsInBlock={1}
              isLast
            />
          </div>

          {/* Long list > 8 rows: L3 55% oklab translucent hairline active */}
          <div>
            <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-muted)]">
              {sections.s3LongListHeading}
            </p>
            <div className="border-t border-[var(--border-hair)]">
              {nineRows.map((r, idx) => (
                <WorkIndexRow
                  key={r.idx}
                  indexLabel={r.idx}
                  href="/specimen-book"
                  title={r.title}
                  trackVariant={r.track}
                  authorLabel={r.author}
                  wordCount={r.words}
                  publishedDateLabel="2026-12"
                  totalRowsInBlock={nineRows.length}
                  isLast={idx === nineRows.length - 1}
                />
              ))}
            </div>
          </div>

          {/* Wander Call-Slip Card (`7:4` desktop, `< 640px` `min-height: 240px; height: auto` zero 120-char truncation) */}
          <div className="mx-auto w-full max-w-[36rem] border border-[var(--border-control)] bg-[var(--bg-book-page)] p-5 max-sm:min-h-[240px] max-sm:h-auto sm:aspect-[7/4] flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-[var(--border-hair)] pb-2 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
              <span>{SITE_COPY.pages.wander.callSlipHeader}</span>
              <TrackGlyph track="scifi" showLabel />
            </div>
            <p className="my-3 text-[0.95rem] leading-[1.82] text-[var(--ink-primary)]">
              {sections.s3CallSlipExcerpt}
            </p>
            <div className="flex items-center justify-between border-t border-[var(--border-hair)] pt-2 font-[family-name:var(--font-ui)] text-[0.8rem]">
              <Link
                href="/specimen-book"
                className="text-[var(--ink-primary)] no-underline hover:underline"
              >
                {SITE_COPY.pages.wander.openFullWork}
              </Link>
              <span className="font-[family-name:var(--font-mono)] text-[0.74rem] text-[var(--ink-muted)]">
                [ {SITE_COPY.pages.wander.drawNextCard} ]
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOCK 4: Five-Tier Font Stack, PS-CJK-Punct chws/halt & BookTitleBlock
          ===================================================================== */}
      <SectionRule eyebrow={sections.s4Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal">
            {sections.s4Title}
          </h2>
        </div>
        <div className="flex flex-col gap-5 lg:col-span-9">
          <div className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-5">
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

          {/* Inner-Book Folio Header & cjk_indent vs modern_block comparison */}
          <div className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-6 sm:p-10">
            <BookTitleBlock
              eyebrow={SPECIMEN_COPY.bookWorkbench.workEyebrow}
              trackVariant="scifi"
              title={SPECIMEN_COPY.bookWorkbench.workTitle}
              subtitleHook={SPECIMEN_COPY.bookWorkbench.workLead}
              authorLine={SPECIMEN_COPY.bookWorkbench.workAuthor}
              wordCount={16610}
              publishedDateLabel="2026-12-02"
              catalogSlip={SPECIMEN_COPY.bookWorkbench.workCatalogSlip}
            />

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="ps-prose" data-paragraph-mode="cjk_indent">
                <span className="mb-2 block font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                  {sections.s4IndentModeLabel}
                </span>
                <p>{sections.s4SamplePara1}</p>
                <p>{sections.s4SamplePara2}</p>
              </div>
              <div className="ps-prose" data-paragraph-mode="modern_block">
                <span className="mb-2 block font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                  {sections.s4ModernModeLabel}
                </span>
                <p>{sections.s4SamplePara1}</p>
                <p>{sections.s4SamplePara2}</p>
              </div>
            </div>

            <div className="ps-prose mt-4">
              <blockquote>{sections.s4Blockquote}</blockquote>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              <Fleuron variant="cjk-rings" />
              <Fleuron variant="asterism" />
              <Fleuron variant="floral" />
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOCK 5: BrandMark, 16 Copperplate Etchings (98px) & Cover Collision Check
          ===================================================================== */}
      <SectionRule eyebrow={sections.s5Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal">
            {sections.s5Title}
          </h2>
          <div className="mt-4 flex flex-wrap items-center gap-4 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4">
            <BrandMark variant="ink" size={24} showWordmark />
            <BrandMark variant="vermilion" size={32} interactiveHover={false} />
            <BrandMark variant="vermilion" size={48} interactiveHover={false} />
          </div>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-9">
          {/* Homepage Typographic Cover Zero-Collision Proof (`816` vs `clamp(96px, 12vw, 160px)`) */}
          <div className="border border-[var(--border-hair)] bg-[var(--bg-editorial)] p-6">
            <p className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
              {sections.s5CoverCollisionLabel}
            </p>
            <div className="flex items-start justify-between gap-6 border-t-2 border-[var(--ink-primary)] pt-5">
              <div>
                <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.78rem] tracking-[0.14em] text-[var(--ink-muted)]">
                  {SITE_COPY.pages.home.offseasonEyebrow}
                </p>
                <EditionNumeral variant="hero" tone="ink">
                  816
                </EditionNumeral>
              </div>
              <Etching name="armillary" size="hero" tone="secondary" />
            </div>
          </div>

          {/* 10 Core Etchings at 1x 98px */}
          <div>
            <p className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-muted)]">
              {sections.s5CoreHeading}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {CORE_ETCHING_KEYS.map((key) => (
                <div
                  key={key}
                  className="flex flex-col items-center justify-between gap-2 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-3"
                >
                  <Etching name={key} size="specimen" tone="secondary" label={key} />
                  <span className="font-[family-name:var(--font-mono)] text-[0.72rem] text-[var(--ink-muted)]">
                    {key}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 6 Reserve Etchings colored with their corresponding Special Event `--ev-accent` */}
          <div>
            <p className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-muted)]">
              {sections.s5ReserveHeading}
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {RESERVE_ETCHING_KEYS.map((key) => {
                const accentKey = key.replace("reserve-", "");
                return (
                  <div
                    key={key}
                    data-event-accent={accentKey}
                    className="flex flex-col items-center justify-between gap-2 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-3"
                  >
                    <Etching name={key} size="specimen" tone="event" label={key} />
                    <span
                      className="font-[family-name:var(--font-mono)] text-[0.72rem]"
                      style={{ color: "var(--ev-accent-ink)" }}
                    >
                      {key}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOCK 6: Responsive SVG Glyphs (6px / 7px / 9px) & 44x44px Mark Grid
          ===================================================================== */}
      <SectionRule eyebrow={sections.s6Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal">
            {sections.s6Title}
          </h2>
          <p className="mt-2 mb-0 font-[family-name:var(--font-marginalia)] text-[0.85rem] text-[var(--ink-secondary)]">
            {sections.s6IconNotice}
          </p>
        </div>

        <div className="flex flex-col gap-4 lg:col-span-9">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { label: "14px → 6px SVG", fontSize: "14px" },
              { label: "17px → 7px SVG", fontSize: "17px" },
              { label: "22px → 9px SVG", fontSize: "22px" },
            ].map((scale) => (
              <div
                key={scale.label}
                style={{ fontSize: scale.fontSize }}
                className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4"
              >
                <span className="mb-2 block font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                  {scale.label}
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <TrackGlyph track="fantasy" showLabel />
                  <TrackGlyph track="scifi" showLabel />
                  <TrackGlyph track="out_of_comp" showLabel />
                  <TrackGlyph track="special" showLabel />
                </div>
              </div>
            ))}
          </div>

          {/* Author Study Bangumi Mark Grid (>= 44x44px touch cells) */}
          <div className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4">
            <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[0.78rem] text-[var(--ink-muted)]">
              {sections.s6MarkWallLabel}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: 12 }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`${SITE_COPY.pages.work.markDone} ${idx + 1}`}
                  className={`inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center border font-[family-name:var(--font-mono)] text-[0.72rem] tabular-nums ${
                    idx < 7
                      ? "border-[var(--ink-primary)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
                      : "border-[var(--border-hair)] bg-transparent text-[var(--ink-muted)]"
                  }`}
                >
                  {String(idx + 1).padStart(2, "0")}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOCK 7: Six Dual-Token Event Palettes & Faction Pairs under Protan/Deutan
          ===================================================================== */}
      <SectionRule eyebrow={sections.s7Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal">
            {sections.s7Title}
          </h2>
        </div>

        <div className="flex flex-col gap-5 lg:col-span-9">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {EVENT_ACCENT_KEYS.map((accent) => (
              <div
                key={accent}
                data-event-accent={accent}
                className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-3.5"
              >
                <div
                  className="mb-2 border-t-2 pt-2 font-[family-name:var(--font-mono)] text-[0.75rem]"
                  style={{
                    borderColor: "var(--ev-accent)",
                    color: "var(--ev-accent-ink)",
                  }}
                >
                  {accent} · ≥ 5.5:1
                </div>
                <EditionNumeral variant="inline" tone="event">
                  2026
                </EditionNumeral>
              </div>
            ))}
          </div>

          {/* Normal vs Protan vs Deutan Faction + Solid Track Orthogonality */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              { label: sections.s7VisionNormal, filter: undefined },
              { label: sections.s7VisionProtan, filter: "url(#ps-cvd-protan)" },
              { label: sections.s7VisionDeutan, filter: "url(#ps-cvd-deutan)" },
            ].map((vision) => (
              <div
                key={vision.label}
                style={vision.filter ? { filter: vision.filter } : undefined}
                className="flex flex-col gap-3 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4"
              >
                <span className="font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
                  {vision.label}
                </span>
                <div
                  data-faction-pair="canglv_jiangzi"
                  className="flex flex-col gap-1.5 border-t border-[var(--border-hair)] pt-2"
                >
                  <span className="font-[family-name:var(--font-mono)] text-[0.7rem] text-[var(--ink-muted)]">
                    {sections.s7PairDefault}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <FactionGlyph faction="faction_a" factionName="苍绿" />
                    <FactionGlyph faction="faction_b" factionName="绛紫" />
                    <TrackGlyph track="fantasy" />
                    <TrackGlyph track="scifi" />
                  </div>
                </div>
                <div
                  data-faction-pair="jiangzi_tenghuang"
                  className="flex flex-col gap-1.5 border-t border-[var(--border-hair)] pt-2"
                >
                  <span className="font-[family-name:var(--font-mono)] text-[0.7rem] text-[var(--ink-muted)]">
                    {sections.s7PairAlt}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <FactionGlyph faction="faction_a" factionName="绛紫" />
                    <FactionGlyph faction="faction_b" factionName="藤黄" />
                    <TrackGlyph track="fantasy" />
                    <TrackGlyph track="scifi" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          BLOCK 8: Interactive Derived States, Form Controls & Four Ritual Moments
          ===================================================================== */}
      <SectionRule eyebrow={sections.s8Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal">
            {sections.s8Title}
          </h2>
        </div>
        <div className="lg:col-span-9">
          <SpecimenInteractiveLab />
        </div>
      </section>

      {/* =====================================================================
          BLOCK 9: ProseFigure Smart Dark / Paperize & OG Mini Typographic Cover
          ===================================================================== */}
      <SectionRule eyebrow={sections.s9Eyebrow} />
      <section className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.18rem] font-normal">
            {sections.s9Title}
          </h2>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-9">
          <div className="work-skin-canvas grid grid-cols-1 gap-4 border border-[var(--border-hair)] p-5 md:grid-cols-3">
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

          {/* Dynamic OG "Mini Typographic Cover" (`AST-25`: 1200x630 & 300px Social Thumbnail) */}
          <div className="border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-5">
            <p className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[0.78rem] text-[var(--ink-muted)]">
              {sections.s9OgPreviewLabel}
            </p>
            <div className="flex flex-col items-start gap-6 xl:flex-row xl:items-end">
              {/* Full proportion 1200:630 preview */}
              <div className="aspect-[1200/630] w-full max-w-[34rem] border border-[var(--border-hair)] border-t-4 border-t-[var(--ink-primary)] bg-[var(--bg-editorial)] p-6 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <TrackGlyph track="scifi" showLabel />
                  <span className="font-[family-name:var(--font-mono)] text-[0.72rem] text-[var(--ink-muted)]">
                    POWLSHAW · X
                  </span>
                </div>
                <div>
                  <p className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.35rem,2.6vw,1.9rem)] leading-[1.3] text-[var(--ink-primary)]">
                    {SPECIMEN_COPY.bookWorkbench.workTitle}
                  </p>
                  <p className="m-0 mt-2 font-[family-name:var(--font-marginalia)] text-[0.86rem] text-[var(--ink-secondary)]">
                    {SPECIMEN_COPY.bookWorkbench.workAuthor}
                  </p>
                </div>
                <div className="flex items-end justify-between">
                  <span className="font-[family-name:var(--font-mono)] text-[0.72rem] text-[var(--ink-muted)] tabular-nums">
                    16,610 WORDS · 2026
                  </span>
                  <div className="p-[var(--spacing-q)]">
                    <BrandMark variant="vermilion" size={48} interactiveHover={false} />
                  </div>
                </div>
              </div>

              {/* 300px Thumbnail Legibility Check */}
              <div className="aspect-[1200/630] w-[300px] max-w-full shrink-0 border border-[var(--border-hair)] border-t-4 border-t-[var(--ink-primary)] bg-[var(--bg-editorial)] p-3.5 flex flex-col justify-between">
                <TrackGlyph track="scifi" showLabel />
                <p className="m-0 font-[family-name:var(--font-display-serif)] text-[0.98rem] leading-[1.3] text-[var(--ink-primary)]">
                  {SPECIMEN_COPY.bookWorkbench.workTitle}
                </p>
                <div className="flex items-center justify-between">
                  <span className="font-[family-name:var(--font-mono)] text-[0.65rem] text-[var(--ink-muted)]">
                    300px THUMB
                  </span>
                  <BrandMark variant="vermilion" size={24} interactiveHover={false} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

const DEFAULT_SAMPLE_LINE = "破晓文学季刊 · 当代东亚活字排印与清润和纸";
