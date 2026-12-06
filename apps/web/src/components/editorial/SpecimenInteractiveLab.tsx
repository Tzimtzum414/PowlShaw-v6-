"use client";

import { ViewTransition, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SITE_COPY, SPECIMEN_COPY } from "@/config/site-copy";
import { ZONE_TOKENS } from "@/config/zone-tokens";
import { ArictiaButton } from "@/components/primitives/ArictiaButton";
import { CycleWheel, type CycleWheelItem } from "@/components/primitives/CycleWheel";
import {
  APPEARANCE_EVENT,
  applyPaperToDom,
  applyThemeSettingToDom,
  V6_PAPERS,
  type PaperKey,
} from "@/components/primitives/DayNightPaperPopover";
import { EditionNumeral } from "@/components/primitives/EditionNumeral";
import { EditionStrip } from "@/components/primitives/EditionStrip";
import { EmptyState } from "@/components/primitives/EmptyState";
import {
  DangerConfirmAction,
  DelayedLoadingText,
  HairlineInput,
  HairlineSelect,
  HairlineTextarea,
  PaperButton,
  StatusNotice,
} from "@/components/primitives/forms";
import { GateFrameButton } from "@/components/primitives/GateFrameButton";
import { Icon } from "@/components/primitives/Icon";
import { IndexTab } from "@/components/primitives/IndexTab";
import { MarginBubbleDrop } from "@/components/primitives/MarginBubbleDrop";
import { Stamp } from "@/components/primitives/Stamp";
import { SilkLayer, type SilkTrail } from "@/components/reviews/SilkLayer";
import {
  exportEmptyRoomPostcardPngDataUrl,
  renderEmptyRoomPostcardCanvas,
  type EmptyRoomExportBlock,
  type EmptyRoomExportSilkLink,
  type EmptyRoomRenderSummary,
} from "@/lib/ui/empty-room-export";

function subscribeDesktop(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getDesktopSnapshot(): boolean | null {
  if (typeof window === "undefined") return null;
  return window.matchMedia("(min-width: 1024px)").matches;
}

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const EDITION_DEMO_ITEMS: readonly CycleWheelItem[] = [
  "10",
  "09",
  "08",
  "07",
  "06",
  "05",
  "04",
  "03",
  "02",
  "01",
].map((num) => ({
  id: num,
  label: num,
  href: `/specimen/wheel/${Number(num)}`,
  ariaLabel: `第 ${Number(num)} 届正赛`,
}));

const SEASON_DEMO_ITEMS: readonly CycleWheelItem[] = [
  { id: "w26", label: "冬", sup: "26", href: "/specimen/wheel/10", ariaLabel: "2026 冬活" },
  { id: "s25", label: "夏", sup: "25", href: "/specimen/wheel/9", ariaLabel: "2025 夏活" },
  { id: "a24", label: "秋", sup: "24", href: "/specimen/wheel/8", ariaLabel: "2024 秋活" },
  { id: "w24", label: "冬", sup: "24", href: "/specimen/wheel/7", ariaLabel: "2024 冬活" },
  { id: "a23", label: "秋", sup: "23", href: "/specimen/wheel/6", ariaLabel: "2023 秋活" },
  { id: "s23", label: "夏", sup: "23", href: "/specimen/wheel/5", ariaLabel: "2023 夏活" },
  { id: "p23", label: "春", sup: "23", href: "/specimen/wheel/4", ariaLabel: "2023 春活" },
];

const SILK_DEMO_CLUSTERS = [
  {
    code: "01",
    title: "倒悬的观测站与第七次涨潮",
    author: "林汐",
    notes: [
      {
        anchorId: "w1-j1",
        reviewer: "夜航船",
        long: true,
        text: "前段以潮汐标尺与钟摆声交替建构空间纵深，至观测站倒影沉入纸页一刻收束有力，句读克制而留白充沛……",
      },
      {
        anchorId: "w1-j2",
        reviewer: "旧怀表",
        long: false,
        shortVertical: true,
        text: "「铁塔倒悬进纸页」一句极稳。",
      },
    ],
  },
  {
    code: "02",
    title: "寄往白鸟河滩的盐渍来信",
    author: "陈微尘",
    notes: [
      {
        anchorId: "w2-j1",
        reviewer: "夜航船",
        long: false,
        text: "书简体的时间差处理得极轻巧，几处寒雾意象前后遥相呼应。",
      },
      {
        anchorId: "w2-j3",
        reviewer: "渡口灯",
        long: true,
        text: "收信人从未正面登场，却凭信封邮戳与盐渍折痕浮现出完整的季节轮廓，尾段余韵比正文更长……",
      },
    ],
  },
  {
    code: "03",
    title: "没有指针的钟表匠学徒",
    author: "沈南乔",
    notes: [
      {
        anchorId: "w3-j2",
        reviewer: "旧怀表",
        long: true,
        text: "以失忆症对照无指针机芯，概念完成度高，中段齿轮校准一幕极具东亚独立文学的静谧质地……",
      },
      {
        anchorId: "w3-j3",
        reviewer: "渡口灯",
        long: false,
        shortVertical: true,
        text: "尾句收得干净，读来如听停摆。",
      },
    ],
  },
] as const;

const SILK_DEMO_TRAILS: readonly SilkTrail[] = [
  { id: "夜航船", label: "夜航船", anchorIds: ["w1-j1", "w2-j1"] },
  { id: "旧怀表", label: "旧怀表", anchorIds: ["w1-j2", "w3-j2"] },
  { id: "渡口灯", label: "渡口灯", anchorIds: ["w2-j3", "w3-j3"] },
];

const EMPTY_ROOM_DEMO_BLOCKS: readonly EmptyRoomExportBlock[] = [
  {
    id: "v-1",
    text: "「破晓」、《倒悬观测站》——长夜未尽……句读：停顿，落笔。",
    xPct: 70,
    yPct: 48,
    orientation: "vertical",
    scale: "body",
    material: "sheet",
    ink: "primary",
    rotateDeg: 0,
    pinned: true,
    maxCharsPerColumn: 13,
  },
  {
    id: "v-2",
    text: "『星图』里的潮汐（二零一七）。",
    xPct: 44,
    yPct: 42,
    orientation: "vertical",
    scale: "note",
    material: "bare",
    ink: "muted",
    rotateDeg: -2,
    maxCharsPerColumn: 12,
  },
  {
    id: "h-1",
    text: "纸页很轻，\n却足以承住一整季的星辰。",
    xPct: 24,
    yPct: 68,
    orientation: "horizontal",
    scale: "note",
    material: "frame",
    ink: "primary",
    rotateDeg: 1.5,
    pinned: true,
  },
];

const EMPTY_ROOM_DEMO_LINKS: readonly EmptyRoomExportSilkLink[] = [
  { fromBlockId: "v-1", toBlockId: "h-1" },
];

type MarkState = "done" | "reading" | "want";

/**
 * Interactive Four-Paper × Day/Night & Soft 28px Reading Mark Wall + 20px MarginBubbleDrop Showcase.
 */
export function SpecimenPaperAndZonesLab() {
  const [activePaper, setActivePaper] = useState<PaperKey>("washi");
  const [markStates, setMarkStates] = useState<MarkState[]>([
    "done",
    "done",
    "done",
    "done",
    "reading",
    "reading",
    "want",
    "want",
    "done",
    "done",
    "reading",
    "want",
  ]);
  const [activeBubble, setActiveBubble] = useState<number | null>(1);

  useEffect(() => {
    const sync = () => {
      const p = document.documentElement.getAttribute("data-paper");
      if (p === "washi" || p === "porcelain" || p === "dawn" || p === "gallery") {
        setActivePaper(p);
      }
    };
    sync();
    window.addEventListener(APPEARANCE_EVENT, sync);
    return () => window.removeEventListener(APPEARANCE_EVENT, sync);
  }, []);

  const cycleMark = (idx: number) => {
    setMarkStates((prev) =>
      prev.map((state, i) => {
        if (i !== idx) return state;
        if (state === "done") return "reading";
        if (state === "reading") return "want";
        return "done";
      }),
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Live Four-Paper & Day/Night Quick Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {V6_PAPERS.map((paper) => (
            <button
              key={paper.key}
              type="button"
              aria-pressed={activePaper === paper.key}
              onClick={() => applyPaperToDom(paper.key, true)}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 border px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium transition-colors ${
                activePaper === paper.key
                  ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)] text-[var(--ink-primary)]"
                  : "border-[var(--border-control)] bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-3.5 w-3.5 border border-[var(--border-control)]"
                style={{ backgroundColor: paper.dayHex }}
              />
              <span>{paper.label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => applyThemeSettingToDom("light", true)}
            className="min-h-[44px] cursor-pointer border border-[var(--border-control)] bg-transparent px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
          >
            {SITE_COPY.chrome.topbar.themeLightFull}
          </button>
          <button
            type="button"
            onClick={() => applyThemeSettingToDom("dark", true)}
            className="min-h-[44px] cursor-pointer border border-[var(--border-control)] bg-transparent px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
          >
            {SITE_COPY.chrome.topbar.themeDarkFull}
          </button>
        </div>
      </div>

      {/* Layer 2 Five-Zone Accent Whitelist & ArictiaButton / GateFrameButton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {(["core", "salon", "wander"] as const).map((zoneId) => {
          const spec = ZONE_TOKENS[zoneId];
          return (
            <div
              key={zoneId}
              data-zone={zoneId}
              className="flex flex-col justify-between gap-4 border border-[var(--border-hair)] border-t-2 border-t-[var(--zone-accent)] bg-[var(--bg-sheet)] p-5"
            >
              <div>
                <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--zone-accent-ink)] uppercase">
                  zone: {spec.zoneId}
                </p>
                <p className="mt-1 mb-0 font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)]">
                  DAY {spec.dayAccentDisplay} / {spec.dayAccentText}
                </p>
                <p className="mt-0.5 mb-0 font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)]">
                  NIGHT {spec.nightAccentDisplay} / {spec.nightAccentText}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <ArictiaButton leadingGlyph="✥">
                  {zoneId === "core"
                    ? SITE_COPY.pages.reviews.writeReviewAction
                    : zoneId === "salon"
                      ? SITE_COPY.pages.salon.newThreadAction
                      : SITE_COPY.pages.wander.drawAction}
                </ArictiaButton>
              </div>
            </div>
          );
        })}
      </div>

      {/* Prologue GateFrameButton + Arictia Secondary Tones + Dual-Encoded Diff */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5">
          <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            GateFrameButton（门廊双门 · ❖ 45° 旋转） & Arictia 次阶
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <GateFrameButton href="/home" variant="primary">
              {SITE_COPY.prologue.primaryActionLabel}
            </GateFrameButton>
            <GateFrameButton href="/wander" variant="secondary">
              {SITE_COPY.prologue.secondaryActionLabel}
            </GateFrameButton>
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <ArictiaButton tone="ink">{SITE_COPY.pages.wander.shuffleRoomAction}</ArictiaButton>
            <ArictiaButton tone="secondary">
              {SITE_COPY.pages.wander.arrangeRoomAction}
            </ArictiaButton>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5">
          <div>
            <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              20px 无框微红圆滴气泡（MarginBubbleDrop） & 形色双编码 Diff（D75）
            </p>
            <p className="m-0 font-[family-name:var(--font-body-serif)] text-[0.95rem] leading-[1.85] text-[var(--ink-primary)]">
              当铅字以四十宇一行落定于素纸之上，行间留白便成了目光驻足的回廊。
              <MarginBubbleDrop
                count={3}
                active={activeBubble === 1}
                ariaLabel="展开第 1 段 3 条共读气泡"
                onClick={() => setActiveBubble(activeBubble === 1 ? null : 1)}
                className="ml-1"
              />
              <MarginBubbleDrop
                count={12}
                active={activeBubble === 2}
                ariaLabel="展开第 2 段 12 条共读气泡"
                onClick={() => setActiveBubble(activeBubble === 2 ? null : 2)}
                className="ml-0.5"
              />
            </p>
          </div>
          <p className="m-0 border-t border-[var(--border-hair)] pt-3 font-[family-name:var(--font-body-serif)] text-[0.92rem] text-[var(--ink-primary)]">
            修订对照：
            <del className="ps-diff-del">旧版发黄和纸与硬分类标签</del>{" "}
            <ins className="ps-diff-ins">四案清透素纸与作者自拟风物轻签</ins>
          </p>
        </div>
      </div>

      {/* Soft 28x28px Mark Grid (transparent >= 44x44px hit box) + EmptyState */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              28×28px 柔和活字点格子（透明外扩 ≥ 44×44px 触控热区 · 点击切换三态）
            </span>
          </div>
          <div className="flex flex-wrap gap-0.5">
            {markStates.map((st, idx) => {
              const boxClass =
                st === "done"
                  ? "border-[var(--border-mark-done)] bg-[var(--surface-mark-done)] text-[var(--ink-primary)]"
                  : st === "reading"
                    ? "border-[var(--border-mark-reading)] bg-[var(--surface-mark-reading)] text-[var(--accent-vermilion-ink)]"
                    : "border-[var(--border-mark-want)] bg-transparent text-[var(--ink-muted)]";
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => cycleMark(idx)}
                  aria-label={`作品 ${idx + 1} · ${st}`}
                  className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center border-0 bg-transparent p-0"
                >
                  <span
                    className={`inline-flex h-[28px] w-[28px] items-center justify-center border font-[family-name:var(--font-en)] text-[12px] tabular-nums transition-colors ${boxClass}`}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <EmptyState
          eyebrow="EMPTY STATE · REFACTORING-UI §8.4"
          message={SITE_COPY.empty.reviewsEventEmpty}
          hint="空态自动隐藏无效筛选与排序条，最多呈现一枚引导主动作。"
          action={
            <ArictiaButton leadingGlyph="✥">
              {SITE_COPY.pages.reviews.writeReviewAction}
            </ArictiaButton>
          }
        />
      </div>
    </div>
  );
}

/**
 * Three High-Risk Frontend Components Prototype-First Workbench (`D75`):
 * 1. `CycleWheel` ⇄ `EditionStrip` + conditional `>= 1024px` Cover `10` `<ViewTransition>`
 * 2. `SilkLayer` pure document-flow `<svg>` (cached `offsetTop/Left` + `120ms` `ResizeObserver`, 0 `<canvas>`, 0 scroll reflow)
 * 3. Empty Room Canvas 2D vertical CJK punctuation exporter (`document.fonts.ready` + `layoutVerticalCjkText`)
 */
export function SpecimenPrototypeFirstLab() {
  // Prototype ①: CycleWheel ⇄ EditionStrip + Cover 10 ViewTransition
  const [wheelMode, setWheelMode] = useState<"edition" | "season">("edition");
  const [editionId, setEditionId] = useState("10");
  const [seasonId, setSeasonId] = useState("w26");
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => null);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => true,
  );

  // Prototype ②: SilkLayer Pure SVG
  const silkContainerRef = useRef<HTMLDivElement | null>(null);
  const [activeReviewer, setActiveReviewer] = useState<string | null>("夜航船");
  const [verticalShortEnabled, setVerticalShortEnabled] = useState(true);

  // Prototype ③: Empty Room Canvas 2D Vertical CJK Export
  const postcardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [showPostcardGrid, setShowPostcardGrid] = useState(true);
  const [renderSummary, setRenderSummary] = useState<EmptyRoomRenderSummary | null>(null);
  const [exportedPngInfo, setExportedPngInfo] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const canvas = postcardCanvasRef.current;
      if (!canvas) return;
      const summary = await renderEmptyRoomPostcardCanvas(
        canvas,
        EMPTY_ROOM_DEMO_BLOCKS,
        EMPTY_ROOM_DEMO_LINKS,
        { showGrid: showPostcardGrid },
      );
      if (!cancelled) {
        setRenderSummary(summary);
      }
    };
    void run();
    const onAppearance = () => {
      void run();
    };
    window.addEventListener(APPEARANCE_EVENT, onAppearance);
    return () => {
      cancelled = true;
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
    };
  }, [showPostcardGrid]);

  const handleExportPng = async () => {
    const { dataUrl, summary } = await exportEmptyRoomPostcardPngDataUrl(
      EMPTY_ROOM_DEMO_BLOCKS,
      EMPTY_ROOM_DEMO_LINKS,
      { showGrid: showPostcardGrid },
    );
    setRenderSummary(summary);
    const kb = Math.round((dataUrl.length * 0.75) / 1024);
    setExportedPngInfo(
      `PNG READY · ${summary.physicalWidth}×${summary.physicalHeight} (${summary.dpr}x) · ${summary.verticalGlyphCount} 竖排字形 · ~${kb} KB`,
    );
  };

  const activeSilkSet = activeReviewer ? new Set([activeReviewer]) : new Set<string>();
  const canMorphEdition10 = isDesktop === true && !reducedMotion;

  const coverNumeralNode = (
    <span className="inline-block w-fit">
      <EditionNumeral
        variant="hero"
        tone="vermilion"
        className="text-[clamp(4.8rem,9vw,7.5rem)] leading-[0.88]"
      >
        10
      </EditionNumeral>
    </span>
  );

  return (
    <div className="flex flex-col gap-10">
      {/* ── PROTOTYPE ①: CycleWheel ⇄ EditionStrip + Conditional Cover 10 <ViewTransition> ── */}
      <div
        data-prototype="cycle-wheel"
        className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5 sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hair)] pb-4">
          <div>
            <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--accent-vermilion-ink)]">
              PROTOTYPE ① · CYCLEWHEEL ⇄ EDITIONSTRIP + COVER 10 VIEWTRANSITION
            </p>
            <p className="mt-1 mb-0 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)]">
              ≥ 1024px 吸顶竖排 7 阶循环转轮 + 首尾虚线接缝标；&lt; 1024px
              卸载转轮并切独立横向选届条（零隐藏 DOM）
            </p>
          </div>
          <div className="flex items-center gap-2">
            <IndexTab active={wheelMode === "edition"} onClick={() => setWheelMode("edition")}>
              正赛 10..01
            </IndexTab>
            <IndexTab active={wheelMode === "season"} onClick={() => setWheelMode("season")}>
              活动 冬²⁶..春²³
            </IndexTab>
          </div>
        </div>

        {/* Cross-route `<ViewTransition>` Launch Card (Static Shell, Zero `<Suspense>`, `width: fit-content`) */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border border-[var(--border-hair)] bg-[var(--bg-page)] p-5">
          <div className="flex items-center gap-5">
            {canMorphEdition10 ? (
              <ViewTransition name="ps-specimen-edition-10" share="ps-edition-morph" default="none">
                {coverNumeralNode}
              </ViewTransition>
            ) : (
              coverNumeralNode
            )}
            <div>
              <p className="m-0 font-[family-name:var(--font-display-serif)] text-[1.1rem] text-[var(--ink-primary)]">
                封面巨数 10 → 正赛左轴条件 &lt;ViewTransition&gt; 试测
              </p>
              <p className="mt-1 mb-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                两端静态壳零挂起 &lt;Suspense&gt; · 共享数字设 width: fit-content ·
                过渡结束路由焦点至目标 h1
              </p>
            </div>
          </div>

          <ArictiaButton href="/specimen/wheel/10" leadingGlyph="✥">
            跨页试测 10 → 转轮页
          </ArictiaButton>
        </div>

        {/* Live Responsive Preview */}
        <EditionStrip
          items={wheelMode === "edition" ? EDITION_DEMO_ITEMS : SEASON_DEMO_ITEMS}
          activeId={wheelMode === "edition" ? editionId : seasonId}
          mode={wheelMode}
          ariaLabel="样张横向选届条"
          onSelect={(id) => (wheelMode === "edition" ? setEditionId(id) : setSeasonId(id))}
        />

        <div className="grid grid-cols-1 items-start gap-6 pt-3 lg:grid-cols-12">
          <div className="hidden lg:col-span-4 lg:block">
            <CycleWheel
              items={wheelMode === "edition" ? EDITION_DEMO_ITEMS : SEASON_DEMO_ITEMS}
              activeId={wheelMode === "edition" ? editionId : seasonId}
              mode={wheelMode}
              ariaLabel="样张循环转轮"
              onSelect={(id) => (wheelMode === "edition" ? setEditionId(id) : setSeasonId(id))}
            />
          </div>
          <div className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-page)] p-5 lg:col-span-8">
            <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              当前焦点：
              {wheelMode === "edition" ? `第 ${Number(editionId)} 届正赛` : seasonId.toUpperCase()}
              （聚焦左侧列表可按 ↑ / ↓ 键切换）
            </p>
            <p className="mt-2 mb-0 font-[family-name:var(--font-body-serif)] text-[0.94rem] leading-[1.85] text-[var(--ink-secondary)]">
              点击任意阶梯节点即可观察焦点纵坐标恒定不动、首尾接缝 `CYCLE` 1px 虚线自动落位于 `01 ↔
              10` 交界处，右侧焦点竖标在昼间取 `#B2342C`、夜间取 `#CC6258`（绝不误用静态装饰窑红）。
            </p>
          </div>
        </div>
      </div>

      {/* ── PROTOTYPE ②: SilkLayer Pure Document-Flow `<svg>` ── */}
      <div
        data-prototype="silk-layer"
        className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5 sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hair)] pb-4">
          <div>
            <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--accent-vermilion-ink)]">
              PROTOTYPE ② · SILKLAYER PURE SVG (0 CANVAS · 0 SCROLL REFLOW · 120MS RESIZE)
            </p>
            <p className="mt-1 mb-0 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)]">
              一次性批量读取相对 offsetTop/Left 计算悬链贝塞尔曲线，彻底规避 Safari 16.77MP
              白屏与滚动同步回流
            </p>
          </div>
          <button
            type="button"
            aria-pressed={verticalShortEnabled}
            onClick={() => setVerticalShortEnabled((v) => !v)}
            className="inline-flex min-h-[40px] cursor-pointer items-center border border-[var(--border-control)] bg-transparent px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)] max-sm:min-h-[44px]"
          >
            [{" "}
            {verticalShortEnabled
              ? SITE_COPY.pages.reviews.toggleVerticalShortOn
              : SITE_COPY.pages.reviews.toggleVerticalShortOff}{" "}
            ]
          </button>
        </div>

        {/* Reviewer Trail Filter Bar */}
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={activeReviewer === null}
            onClick={() => setActiveReviewer(null)}
            className={`min-h-[36px] cursor-pointer border px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium max-sm:min-h-[44px] ${
              activeReviewer === null
                ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)] text-[var(--accent-vermilion-ink)]"
                : "border-[var(--border-control)] bg-transparent text-[var(--ink-secondary)]"
            }`}
          >
            ◇ {SITE_COPY.pages.reviews.allTrailsLabel}
          </button>
          {SILK_DEMO_TRAILS.map((trail) => (
            <button
              key={trail.id}
              type="button"
              aria-pressed={activeReviewer === trail.id}
              onClick={() => setActiveReviewer(activeReviewer === trail.id ? null : trail.id)}
              className={`min-h-[36px] cursor-pointer border px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium max-sm:min-h-[44px] ${
                activeReviewer === trail.id
                  ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)] text-[var(--accent-vermilion-ink)]"
                  : "border-[var(--border-control)] bg-transparent text-[var(--ink-secondary)]"
              }`}
            >
              ◇ {trail.label}
            </button>
          ))}
        </div>

        {/* Positioned Silk Constellation Container */}
        <div
          ref={silkContainerRef}
          className="relative flex flex-col gap-12 bg-[var(--bg-page)] p-5 sm:p-8"
        >
          <SilkLayer
            containerRef={silkContainerRef}
            trails={SILK_DEMO_TRAILS}
            activeTrailIds={activeSilkSet}
          />

          {SILK_DEMO_CLUSTERS.map((cluster, cIdx) => (
            <div
              key={cluster.code}
              className="relative z-[2] grid grid-cols-1 items-start gap-6 lg:grid-cols-12"
            >
              <div
                className={`flex items-baseline gap-3 lg:col-span-4 ${
                  cIdx % 2 === 1 ? "lg:order-2 lg:justify-end" : ""
                }`}
              >
                <span
                  lang="en"
                  className="font-[family-name:var(--font-en)] text-[46px] leading-none font-light text-[var(--accent-vermilion)] opacity-80 tabular-nums"
                >
                  {cluster.code}
                </span>
                <div>
                  <p className="m-0 font-[family-name:var(--font-display-serif)] text-[1rem] text-[var(--ink-primary)]">
                    {cluster.title}
                  </p>
                  <p className="m-0 mt-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                    {cluster.author}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-8">
                {cluster.notes.map((note) => {
                  const isHighlighted = activeReviewer === note.reviewer;
                  const useVertical =
                    verticalShortEnabled && "shortVertical" in note && note.shortVertical;
                  return (
                    <div
                      key={note.anchorId}
                      className="relative flex gap-3 p-2 transition-colors duration-[160ms]"
                    >
                      <span
                        data-silk-anchor={note.anchorId}
                        aria-hidden="true"
                        className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-vermilion)] opacity-50"
                      />
                      <div className="min-w-0">
                        <p
                          className={`m-0 font-[family-name:var(--font-body-serif)] text-[15px] leading-[1.78] ${
                            activeReviewer && !isHighlighted
                              ? "text-[var(--ink-secondary)]"
                              : "text-[var(--ink-primary)]"
                          } ${useVertical ? "max-h-[11rem] [writing-mode:vertical-rl]" : ""}`}
                        >
                          {note.text}
                        </p>
                        <p className="m-0 mt-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                          {note.long ? "◉ " : ""}
                          {note.reviewer}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── PROTOTYPE ③: Empty Room Canvas 2D Vertical CJK Punctuation Exporter ── */}
      <div
        data-zone="wander"
        data-prototype="empty-room-canvas"
        className="border border-[var(--border-hair)] border-t-2 border-t-[var(--zone-accent)] bg-[var(--bg-sheet)] p-5 sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hair)] pb-4">
          <div>
            <p className="m-0 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--zone-accent-ink)]">
              PROTOTYPE ③ · EMPTY ROOM CANVAS 2D VERTICAL CJK EXPORT (layoutVerticalCjkText)
            </p>
            <p className="mt-1 mb-0 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)]">
              等待 document.fonts.ready 后直调 @powlshaw/contracts
              逐字竖排纯函数，验证书名号/引号/破折号/省略号/句读 2x PNG 无倒转裁边
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              aria-pressed={showPostcardGrid}
              onClick={() => setShowPostcardGrid((g) => !g)}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 border border-[var(--border-control)] bg-transparent px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)] max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-[44px]"
            >
              <Icon name="layout-grid" size={14} />
              <span>{SITE_COPY.pages.wander.gridToggleLabel}</span>
            </button>
            <ArictiaButton leadingGlyph="✥" onClick={() => void handleExportPng()}>
              {SITE_COPY.pages.wander.exportPostcardAction}
            </ArictiaButton>
          </div>
        </div>

        <div className="flex flex-col items-start gap-4">
          <canvas
            ref={postcardCanvasRef}
            role="img"
            aria-label="空房间 Canvas 2D 竖排 CJK 标点明信片预览画布"
            data-testid="empty-room-vertical-canvas"
            className="aspect-[4/3] w-full max-w-[640px] border border-[var(--border-control)] bg-[var(--bg-page)]"
          />
          <div className="flex flex-wrap items-center gap-3 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
            {renderSummary ? (
              <span data-testid="canvas-render-summary">
                CANVAS {renderSummary.physicalWidth}×{renderSummary.physicalHeight} (
                {renderSummary.dpr}x DPR) · {renderSummary.verticalGlyphCount} VERTICAL GLYPHS ·
                FONTS READY
              </span>
            ) : (
              <span>RENDERING...</span>
            )}
            {exportedPngInfo ? (
              <span data-testid="canvas-export-status" className="text-[var(--zone-accent-ink)]">
                · {exportedPngInfo}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Interactive Form Suite, Derived States & Three V6 Ritual Moments (`320ms` stamp, `480ms` unmask, `GateFrameButton`).
 */
export function SpecimenInteractiveLab() {
  const [activeTab, setActiveTab] = useState<"controls" | "rituals">("controls");
  const [penName, setPenName] = useState("");
  const [submittedError, setSubmittedError] = useState<string | null>(
    SITE_COPY.errors.inviteCodeInvalid,
  );
  const [showSuccess, setShowSuccess] = useState(true);
  const [simulatingLoad, setSimulatingLoad] = useState(false);
  const [heimuRevealed, setHeimuRevealed] = useState(false);
  const [archivedSilent, setArchivedSilent] = useState(false);
  const [ritualKey, setRitualKey] = useState(1);

  const { sections } = SPECIMEN_COPY;
  const unmaskAuthors = [
    { alias: "#W26-7K3M", realName: "林汐" },
    { alias: "#W26-4P9Q", realName: "陈微尘" },
    { alias: "#W26-2C8V", realName: "沈南乔" },
  ];

  return (
    <div className="flex flex-col gap-[var(--spacing-1)]">
      {/* Derived Interactive States Strip */}
      <div className="grid grid-cols-1 gap-4 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5 lg:grid-cols-2">
        <div className="flex flex-col gap-2.5 text-[0.92rem]">
          <p className="m-0">
            <mark className="bg-[var(--hl-bg)] px-1 text-[var(--ink-primary)]">
              {sections.s8HighlightSample}
            </mark>
          </p>
          <p className="m-0">
            <span
              role="button"
              tabIndex={0}
              aria-pressed={heimuRevealed}
              data-revealed={heimuRevealed ? "true" : "false"}
              onClick={() => setHeimuRevealed((v) => !v)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setHeimuRevealed((v) => !v);
                }
              }}
              className="ps-block-heimu"
            >
              {sections.s8HeimuSample}
            </span>
          </p>
          <p className="ps-prose m-0">
            <a href="#s8-controls">{sections.s8LinkSample}</a>
          </p>
        </div>

        <div className="flex flex-col justify-between gap-3">
          {showSuccess ? (
            <StatusNotice variant="success">{SITE_COPY.desk.editor.autosaveSavedHint}</StatusNotice>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <PaperButton variant="secondary" onClick={() => setSimulatingLoad((v) => !v)}>
              {SITE_COPY.chrome.status.loadingDelayed}
            </PaperButton>
            <DelayedLoadingText active={simulatingLoad} delayMs={400} />
          </div>
        </div>
      </div>

      {/* IndexTab Switcher */}
      <div
        id="s8-controls"
        role="tablist"
        aria-label={sections.s8Title}
        className="flex flex-wrap items-center gap-2 border-b border-[var(--border-hair)]"
      >
        <IndexTab
          active={activeTab === "controls"}
          onClick={() => setActiveTab("controls")}
          count={6}
        >
          {SITE_COPY.desk.title}
        </IndexTab>
        <IndexTab
          active={activeTab === "rituals"}
          onClick={() => setActiveTab("rituals")}
          count={3}
        >
          {sections.s8RitualTrigger}
        </IndexTab>
        <IndexTab disabled>{SITE_COPY.pages.events.statusArchived}</IndexTab>
      </div>

      {activeTab === "controls" ? (
        <div className="grid grid-cols-1 gap-6 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5 lg:grid-cols-2">
          <div className="flex flex-col gap-4">
            <HairlineInput
              label={SITE_COPY.pages.auth.initialPenNameLabel}
              hint={SITE_COPY.pages.auth.registerLead}
              placeholder={SITE_COPY.pages.auth.usernameLabel}
              value={penName}
              required
              minLength={2}
              onChange={(e) => {
                setPenName(e.target.value);
                if (e.target.value.length >= 2) setSubmittedError(null);
              }}
            />
            <HairlineInput
              label={SITE_COPY.pages.auth.inviteCodeLabel}
              defaultValue="PS-EXPIRED-2025"
              error={submittedError}
            />
            <HairlineInput
              label={SITE_COPY.pages.events.statusArchived}
              defaultValue="READONLY-ARCHIVE"
              disabled
            />
          </div>

          <div className="flex flex-col justify-between gap-4">
            <HairlineSelect label={SITE_COPY.pages.search.sortLabel} defaultValue="desc">
              <option value="desc">{SITE_COPY.pages.search.sortPublishedDesc}</option>
              <option value="asc">{SITE_COPY.pages.search.sortPublishedAsc}</option>
              <option value="words">{SITE_COPY.pages.search.sortWordsDesc}</option>
            </HairlineSelect>

            <HairlineTextarea
              label={SITE_COPY.pages.work.commentsHeading}
              rows={2}
              placeholder={SITE_COPY.pages.work.commentPlaceholder}
            />

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <PaperButton variant="primary" onClick={() => setShowSuccess(true)}>
                {SITE_COPY.desk.editor.publishAction}
              </PaperButton>
              <PaperButton variant="secondary">{SITE_COPY.desk.editor.saveDraftAction}</PaperButton>
              <PaperButton variant="primary" disabled>
                {SITE_COPY.pages.events.statusArchived}
              </PaperButton>
              <DangerConfirmAction
                label={SITE_COPY.desk.editor.withdrawToDraftDanger}
                confirmTitle={SITE_COPY.desk.editor.withdrawToDraftDanger}
                confirmDescription={SITE_COPY.desk.admin.workTakedownConfirmNotice}
                onConfirm={() => {
                  setShowSuccess(false);
                }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hair)] pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <PaperButton
                variant="primary"
                disabled={archivedSilent}
                onClick={() => setRitualKey((k) => k + 1)}
              >
                {sections.s8RitualTrigger}
              </PaperButton>
              <PaperButton variant="secondary" onClick={() => setArchivedSilent((v) => !v)}>
                {sections.s8ArchivedModeToggle}
              </PaperButton>
            </div>
            <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              {archivedSilent
                ? SITE_COPY.pages.events.statusArchived
                : SITE_COPY.pages.events.statusTalk}
            </span>
          </div>

          <div
            key={`${ritualKey}-${archivedSilent ? "archived" : "live"}`}
            className="grid grid-cols-1 gap-5 lg:grid-cols-3"
          >
            {/* Ritual ① Stamp (320ms) */}
            <div className="border border-[var(--border-hair)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                01 · 320ms STAMP
              </p>
              <div className="flex items-center gap-3">
                <Stamp variant="finalist" ritualAnimate={!archivedSilent} />
                <Stamp variant="new" ritualAnimate={!archivedSilent} />
              </div>
            </div>

            {/* Ritual ② Blind-Review Unmask (480ms staggered 40ms) */}
            <div className="border border-[var(--border-hair)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                02 · 480ms (+40ms) UNMASK
              </p>
              <div className="flex flex-wrap items-center gap-4">
                {unmaskAuthors.map((item, idx) => (
                  <span key={item.alias} className="relative inline-flex items-center px-1">
                    <span className="font-[family-name:var(--font-display-serif)] text-[0.95rem] text-[var(--ink-primary)]">
                      {item.realName}
                    </span>
                    {!archivedSilent ? (
                      <span
                        aria-hidden="true"
                        style={{ animationDelay: `${idx * 40}ms` }}
                        className="ps-ritual-unmask-bar pointer-events-none absolute inset-0 bg-[var(--ink-primary)]"
                      />
                    ) : null}
                  </span>
                ))}
              </div>
            </div>

            {/* Ritual ③ Prologue GateFrameButton & Bird Return */}
            <div className="border border-[var(--border-hair)] p-4">
              <p className="m-0 mb-2 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                03 · 370ms BIRD RETURN
              </p>
              <GateFrameButton href="/" variant="primary">
                {SITE_COPY.chrome.colophon.backToPrologue}
              </GateFrameButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
