import type { Metadata } from "next";
import Link from "next/link";
import { SITE_COPY } from "@/config/site-copy";
import { WorkIndexRow } from "@/components/editorial/WorkIndexRow";
import { ArictiaButton } from "@/components/primitives/ArictiaButton";
import { CycleWheel, type CycleWheelItem } from "@/components/primitives/CycleWheel";
import { EditionStrip } from "@/components/primitives/EditionStrip";
import { RouteHeadingFocus } from "@/components/primitives/RouteHeadingFocus";

const EDITION_NUMBERS = ["10", "09", "08", "07", "06", "05", "04", "03", "02", "01"] as const;

const WHEEL_ITEMS: readonly CycleWheelItem[] = EDITION_NUMBERS.map((num) => ({
  id: num,
  label: num,
  href: `/specimen/wheel/${Number(num)}`,
  ariaLabel: `第 ${Number(num)} 届破晓正赛样张`,
}));

export function generateStaticParams() {
  return EDITION_NUMBERS.map((num) => ({ edition: String(Number(num)) }));
}

export const metadata: Metadata = {
  title: "CycleWheel ⇄ EditionStrip 原型打样页",
  robots: { index: false, follow: false },
};

/**
 * P1 Prototype-First Cross-Route `<ViewTransition>` Target (`02 §6`, `05 §3.1`, `D75`):
 * - Static prerendered shell (ZERO hanging `<Suspense>`) so shared numeral `10` morphs cleanly on `>= 1024px`.
 * - Routes accessibility focus to `#wheel-specimen-heading` (`tabIndex={-1}`) on navigation settle.
 * - Desktop `>= 1024px`: left 3 cols sticky vertical 7-slot `CycleWheel` + seam divider + right 9 cols pure-white sheet.
 * - `< 1024px`: unmounts `CycleWheel` completely (zero hidden DOM) and mounts horizontal `EditionStrip` (`>= 44×44px`).
 */
export default async function SpecimenWheelPage({
  params,
}: Readonly<{ params: Promise<{ edition: string }> }>) {
  const { edition } = await params;
  const parsed = Number.parseInt(edition, 10);
  const clamped = Number.isFinite(parsed) && parsed >= 1 && parsed <= 10 ? parsed : 10;
  const activeId = String(clamped).padStart(2, "0");
  const isPostTenth = clamped >= 10;

  const sampleWorks = [
    {
      indexLabel: "01",
      title: `第 ${clamped} 届样张 · 倒悬观测站与第七次涨潮`,
      authorLabel: "林汐",
      wordCount: 14280,
      trackVariant: isPostTenth ? ("literary" as const) : ("scifi" as const),
      motifTag: "铁塔 · 潮汐",
      isFinalist: true,
    },
    {
      indexLabel: "02",
      title: `第 ${clamped} 届样张 · 寄往白鸟河滩的盐渍来信`,
      authorLabel: "陈微尘",
      wordCount: 9840,
      trackVariant: isPostTenth ? ("literary" as const) : ("fantasy" as const),
      motifTag: "书简 · 寒雾",
      isFinalist: false,
    },
    {
      indexLabel: "03",
      title: `第 ${clamped} 届样张 · 没有指针的钟表匠学徒`,
      authorLabel: "沈南乔",
      wordCount: 18650,
      trackVariant: isPostTenth ? ("literary" as const) : ("out_of_comp" as const),
      motifTag: "齿轮 · 失忆",
      isFinalist: true,
    },
    {
      indexLabel: "04",
      title: `第 ${clamped} 届样张 · 冬日温室里的伪造标本目录`,
      authorLabel: "顾折枝",
      wordCount: 11320,
      trackVariant: isPostTenth ? ("literary" as const) : ("fantasy" as const),
      motifTag: "压叶 · 博物",
      isFinalist: false,
    },
    {
      indexLabel: "05",
      title: `第 ${clamped} 届样张 · 雾中吊桥与第三十七号渡口`,
      authorLabel: "陆未明",
      wordCount: 16400,
      trackVariant: isPostTenth ? ("literary" as const) : ("scifi" as const),
      motifTag: "拱廊 · 渡船",
      isFinalist: false,
    },
  ];

  return (
    <div data-zone="core" className="flex flex-col gap-6">
      <RouteHeadingFocus targetId="wheel-specimen-heading" />

      {/* `< 1024px` Independent Horizontal EditionStrip (unmounts cleanly on desktop) */}
      <EditionStrip
        items={WHEEL_ITEMS}
        activeId={activeId}
        mode="edition"
        ariaLabel={SITE_COPY.pages.powlshaw.wheelAriaLabel}
      />

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* `>= 1024px` Left 3 cols Sticky Vertical CycleWheel (unmounts cleanly below 1024px; zero header above wheel) */}
        <div className="hidden lg:col-span-3 lg:block">
          <CycleWheel
            items={WHEEL_ITEMS}
            activeId={activeId}
            mode="edition"
            ariaLabel={SITE_COPY.pages.powlshaw.wheelAriaLabel}
            focusViewTransitionName={activeId === "10" ? "ps-specimen-edition-10" : undefined}
          />
        </div>

        {/* Right 9 cols Elevated Pure-White Continuous Anthology Sheet (`2px` vermilion top rule) */}
        <section className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8 lg:col-span-9">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[var(--border-hair)] pb-5">
            <div>
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--accent-vermilion-ink)]">
                PROTOTYPE-FIRST ① · CYCLEWHEEL ⇄ EDITIONSTRIP · {activeId}
              </p>
              <h1
                id="wheel-specimen-heading"
                tabIndex={-1}
                className="m-0 font-[family-name:var(--font-display-serif)] text-[1.75rem] leading-[1.3] font-normal text-[var(--ink-primary)] outline-none"
              >
                第 {clamped} 届破晓正赛 · 纯白连卷样张
              </h1>
              <p className="mt-2 mb-0 font-[family-name:var(--font-marginalia)] text-[0.92rem] text-[var(--ink-secondary)]">
                {isPostTenth
                  ? SITE_COPY.pages.powlshaw.ruleGen10Plus
                  : SITE_COPY.pages.powlshaw.ruleGen5Plus}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <ArictiaButton href="/specimen" tone="ink">
                返回定调样张
              </ArictiaButton>
              <Link
                href="/specimen-book"
                className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--accent-vermilion-ink)] no-underline hover:underline"
              >
                进入内书单栏样张 →
              </Link>
            </div>
          </div>

          <div className="mt-6 flex flex-col">
            {sampleWorks.map((w, idx) => (
              <WorkIndexRow
                key={w.indexLabel}
                indexLabel={w.indexLabel}
                href="/specimen-book"
                title={w.title}
                trackVariant={w.trackVariant}
                motifTag={w.motifTag}
                authorLabel={w.authorLabel}
                wordCount={w.wordCount}
                isFinalist={w.isFinalist}
                totalRowsInBlock={sampleWorks.length}
                isLast={idx === sampleWorks.length - 1}
              />
            ))}
          </div>

          {/* Extra vertical length to verify desktop sticky `CycleWheel` persistence while scrolling */}
          <div className="mt-10 border-t border-[var(--border-hair)] pt-6 font-[family-name:var(--font-body-serif)] text-[0.94rem] leading-[1.9] text-[var(--ink-secondary)]">
            <p className="m-0 mb-4">
              桌面视口（≥ 1024px）向下滚动此纯白书页时，左侧 7
              阶循环转轮保持吸顶无遮挡，焦点届次纵坐标恒定并带右侧 2.5px 朱砂/窑红竖标，首尾 01 ⇄ 10
              交界处以 1px 虚线标示循环接缝。聚焦转轮列表后可按键盘 ↑ / ↓ 方向键顺滑切换届次。
            </p>
            <p className="m-0">
              视口收窄至 1024px 以下时，竖排 CycleWheel 彻底卸载（零隐藏 DOM 持有
              view-transition-name），顶部独立渲染横向可滚动 EditionStrip，每枚届次项热区均 ≥
              44×44px 且当前届次自动滚动居中。
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
