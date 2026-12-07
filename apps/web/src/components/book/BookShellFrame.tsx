"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";
import { DayNightToggle } from "@/components/primitives/DayNightToggle";
import { PaperSchemePopover } from "@/components/primitives/PaperSchemePopover";
import { PaperDrawer } from "@/components/primitives/overlays";
import {
  applyPaperToDom,
  selectEffectiveTheme,
  useAppearanceState,
  V6_PAPERS,
} from "@/lib/ui/appearance";
import { useRoutePopoverCleanup } from "@/lib/ui/view-transition";

const FONT_SIZE_STEPS_PX = [14, 15.5, 17, 19, 21] as const;
const FONT_STEP_STORAGE_KEY = "ps-book-font-step";
const STANDARD_PAPER_STORAGE_KEY = "ps-standard-paper";
const BOOK_PREFS_EVENT = "ps:book-prefs";

function subscribeBookPrefs(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(BOOK_PREFS_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(BOOK_PREFS_EVENT, onStoreChange);
  };
}

function readFontStepSnapshot(): number {
  try {
    const raw = window.localStorage.getItem(FONT_STEP_STORAGE_KEY);
    if (raw === null) return 2;
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < FONT_SIZE_STEPS_PX.length) {
      return parsed;
    }
  } catch {
    // Ignore storage access errors.
  }
  return 2;
}

function readStandardPaperSnapshot(): boolean {
  try {
    return window.localStorage.getItem(STANDARD_PAPER_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export interface BookShellFrameProps {
  children: ReactNode;
}

/**
 * V6 `(book)` Immersive Inner-Book Shell (`00 §4.2`, `02 §2.1–2.2`, `D74`):
 * - Strictly scoped to `/works/[slug]*` and `/reading/[slug]/[chapter]` (plus `/specimen-book` verification route).
 * - Shares active four-paper `--bg-page` ground and elevated `--bg-sheet` pure-white single-column golden folio
 *   (`--measure-book: min(100%, clamp(32em, 40em, 720px))`) with zero V5 3-column squeeze or dark washi tint.
 * - Uses `position: sticky` + `transform: translateY(-100%)` compositor collapse driven by `data-header-collapsed`
 *   which synchronously maintains `--shell-visible-h` (`tokens.css`) for exact `scroll-margin-top` and `CLS = 0`.
 */
export function BookShellFrame({ children }: Readonly<BookShellFrameProps>) {
  useRoutePopoverCleanup();
  const fontStepIndex = useSyncExternalStore(subscribeBookPrefs, readFontStepSnapshot, () => 2);
  const standardPaper = useSyncExternalStore(
    subscribeBookPrefs,
    readStandardPaperSnapshot,
    () => false,
  );
  const [toolsDrawerOpen, setToolsDrawerOpen] = useState(false);
  const [retracted, setRetracted] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [headerHasFocus, setHeaderHasFocus] = useState(false);
  const { paper, effectiveTheme } = useAppearanceState();

  const lastScrollYRef = useRef(0);
  const upwardDeltaRef = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const vh = window.innerHeight || 800;
      const docH = Math.max(1, document.documentElement.scrollHeight - vh);
      setScrollProgress(Math.min(1, Math.max(0, y / docH)));

      const delta = y - lastScrollYRef.current;
      lastScrollYRef.current = y;

      const hasOpenPopover = Boolean(document.querySelector("[popover]:popover-open"));
      if (toolsDrawerOpen || headerHasFocus || hasOpenPopover || y <= vh) {
        upwardDeltaRef.current = 0;
        setRetracted(false);
        return;
      }

      if (delta > 4) {
        upwardDeltaRef.current = 0;
        setRetracted(true);
      } else if (delta < 0) {
        upwardDeltaRef.current += -delta;
        if (upwardDeltaRef.current >= 48) {
          setRetracted(false);
          upwardDeltaRef.current = 0;
        }
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [toolsDrawerOpen, headerHasFocus]);

  const adjustFontStep = (dir: -1 | 1) => {
    const next = Math.min(FONT_SIZE_STEPS_PX.length - 1, Math.max(0, fontStepIndex + dir));
    try {
      window.localStorage.setItem(FONT_STEP_STORAGE_KEY, String(next));
      window.dispatchEvent(new Event(BOOK_PREFS_EVENT));
    } catch {
      // Ignore storage error.
    }
  };

  const toggleStandardPaper = () => {
    const next = !standardPaper;
    try {
      if (next) window.localStorage.setItem(STANDARD_PAPER_STORAGE_KEY, "1");
      else window.localStorage.removeItem(STANDARD_PAPER_STORAGE_KEY);
      window.dispatchEvent(new Event(BOOK_PREFS_EVENT));
    } catch {
      // Ignore storage error.
    }
  };

  const { readerBar, nav, topbar } = SITE_COPY.chrome;
  const activeFontSizePx = FONT_SIZE_STEPS_PX[fontStepIndex] ?? 17;
  const isRetractedVisual = retracted && !toolsDrawerOpen && !headerHasFocus;

  const bookScopeStyle = {
    "--book-font-size": `${activeFontSizePx}px`,
  } as CSSProperties;

  return (
    <div
      data-shell="book"
      data-zone="works"
      data-header-collapsed={isRetractedVisual ? "true" : "false"}
      data-standard-paper={standardPaper ? "true" : "false"}
      style={bookScopeStyle}
      className="flex min-h-dvh flex-col bg-[var(--bg-page)] text-[var(--ink-primary)]"
    >
      {/* Constant 1px Top Reading Progress Line (`z-[103]`) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 right-0 left-0 z-[103] h-[1px] bg-transparent"
      >
        <div
          className="h-full origin-left bg-[var(--ws-accent)] transition-transform duration-75"
          style={{ transform: `scaleX(${scrollProgress})` }}
        />
      </div>

      {/* Sticky + Transform Compositor Header (`02 §2.1–2.2`, `D74` — zero fixed spacer, zero CLS) */}
      <header
        onFocusCapture={() => {
          setHeaderHasFocus(true);
          setRetracted(false);
        }}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHeaderHasFocus(false);
          }
        }}
        className="ps-book-sticky-shell"
      >
        {/* Mobile < 640px Merged 48px Single-Bar Immersive Header (`< 400px` compact abbreviations) */}
        <div className="ps-system-ui flex h-[var(--reader-mobile-bar-h)] items-center justify-between gap-2 border-b border-[var(--ws-accent)] px-3 font-[family-name:var(--font-ui)] text-[12.5px] font-medium sm:hidden">
          <Link
            href="/home"
            aria-label={readerBar.back}
            className="inline-flex min-h-[44px] shrink-0 items-center px-1 text-[var(--ink-primary)] no-underline"
          >
            <span className="max-[399px]:hidden">[ {readerBar.back} ]</span>
            <span className="min-[400px]:hidden">[ {readerBar.backCompact} ]</span>
          </Link>

          <span className="min-w-0 flex-1 truncate text-center font-[family-name:var(--font-display-serif)] text-[0.88rem] text-[var(--ink-secondary)]">
            {SITE_COPY.prologue.brandTitle}
          </span>

          <button
            type="button"
            aria-pressed={standardPaper}
            aria-label={readerBar.standardPaper}
            onClick={toggleStandardPaper}
            className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center bg-transparent px-1 ${
              standardPaper
                ? "font-medium text-[var(--ink-primary)] underline"
                : "text-[var(--ink-secondary)]"
            }`}
          >
            <span className="max-[399px]:hidden">[ {readerBar.standardPaper} ]</span>
            <span className="min-[400px]:hidden">[ {readerBar.standardPaperCompact} ]</span>
          </button>

          <button
            type="button"
            aria-expanded={toolsDrawerOpen}
            aria-label={readerBar.mobileToolsTrigger}
            onClick={() => setToolsDrawerOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center bg-transparent px-1 text-[var(--ink-primary)]"
          >
            <span className="max-[399px]:hidden">[ {readerBar.mobileToolsTrigger} ]</span>
            <span className="min-[400px]:hidden">[ ⋯ ]</span>
          </button>
        </div>

        {/* Desktop & Tablet >= 640px Pointer-Split Reading Eyebrow + 58px Main Bar */}
        <div className="hidden sm:block">
          {/* 34px (fine) / 44px (coarse) Solid Opaque `.ps-system-ui` Reading Eyebrow (`z-[102]`) */}
          <div className="ps-system-ui relative z-[102] border-b border-[var(--ws-accent)]">
            <div className="mx-auto flex h-[var(--reader-eyebrow-h)] max-w-[1200px] items-center justify-between px-6 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
              <Link
                href="/home"
                className="inline-flex min-h-[34px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
              >
                [ {readerBar.back} ]
              </Link>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-pressed={standardPaper}
                  onClick={toggleStandardPaper}
                  className={`inline-flex min-h-[34px] cursor-pointer items-center bg-transparent px-1 underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline [@media(pointer:coarse)]:min-h-[44px] ${
                    standardPaper
                      ? "font-medium text-[var(--ink-primary)] underline"
                      : "text-[var(--ink-secondary)]"
                  }`}
                >
                  [ {standardPaper ? readerBar.originalSkin : readerBar.standardPaper} ]
                </button>

                <button
                  type="button"
                  disabled={fontStepIndex <= 0}
                  aria-label={readerBar.fontDecreaseAria}
                  onClick={() => adjustFontStep(-1)}
                  className="inline-flex min-h-[34px] cursor-pointer items-center bg-transparent px-1 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] [@media(pointer:coarse)]:min-h-[44px]"
                >
                  [ {readerBar.fontDecrease} ]
                </button>
                <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                  {activeFontSizePx}px
                </span>
                <button
                  type="button"
                  disabled={fontStepIndex >= FONT_SIZE_STEPS_PX.length - 1}
                  aria-label={readerBar.fontIncreaseAria}
                  onClick={() => adjustFontStep(1)}
                  className="inline-flex min-h-[34px] cursor-pointer items-center bg-transparent px-1 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] [@media(pointer:coarse)]:min-h-[44px]"
                >
                  [ {readerBar.fontIncrease} ]
                </button>

                <div className="flex items-center gap-1">
                  <PaperSchemePopover variant="eyebrow" />
                  <DayNightToggle variant="eyebrow" />
                </div>
              </div>
            </div>
          </div>

          {/* 58px Main Bar (`z-[101]`): slides behind the 34px eyebrow on desktop fine scroll */}
          <div className="ps-book-main-bar relative z-[101] border-b border-[var(--border-hair)] bg-[var(--bg-header-frost)] backdrop-blur-[10px]">
            <div className="mx-auto flex h-[var(--header-main-h)] max-w-[1200px] items-center justify-between px-6">
              <Link
                href="/home"
                aria-label={nav.brandHomeAriaLabel}
                className="ps-syzygy-trigger inline-flex min-h-[44px] items-center gap-2 text-[var(--ink-primary)] no-underline"
              >
                <BrandMark size={28} showWordmark />
              </Link>

              <nav
                aria-label={nav.mobileDrawerTitle}
                className="flex items-center gap-4 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)]"
              >
                <Link
                  href="/powlshaw"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  {nav.powlshaw}
                </Link>
                <Link
                  href="/reviews"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  {nav.reviews}
                </Link>
                <Link
                  href="/reading"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  {nav.reading}
                </Link>
                <Link
                  href="/search"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  {nav.search}
                </Link>
                <Link
                  href="/desk"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  {topbar.accountMenuUpload}
                </Link>
              </nav>
            </div>
          </div>
        </div>
      </header>

      {/* V6 Pure Single-Column Golden Folio (`--bg-sheet`, `--measure-book: min(100%, clamp(32em, 40em, 720px))`) */}
      <main className="mx-auto w-full max-w-[848px] flex-1 px-0 py-0 sm:my-[var(--spacing-1)] sm:px-4">
        <article
          style={{ fontSize: "var(--book-font-size)" }}
          className="min-h-[65dvh] bg-[var(--bg-sheet)] px-[var(--page-padding-inline)] pt-[var(--page-padding-top)] pb-[var(--page-padding-bottom)] lg:border lg:border-[var(--border-hair)]"
        >
          <div className="mx-auto w-full max-w-[var(--measure-book)]">{children}</div>
        </article>
      </main>

      {/* Mobile & Coarse-Pointer Persistent Bottom-Edge `[标准纸本]` Escape Badge when Header Collapses */}
      <div
        inert={!isRetractedVisual}
        className={`ps-system-ui fixed right-3 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[103] flex items-center gap-1 border border-[var(--border-control)] px-2 font-[family-name:var(--font-ui)] text-[12px] font-medium transition-opacity duration-[150ms] sm:[@media(pointer:fine)]:hidden ${
          isRetractedVisual ? "visible opacity-100" : "invisible pointer-events-none opacity-0"
        }`}
      >
        <button
          type="button"
          aria-pressed={standardPaper}
          onClick={toggleStandardPaper}
          className="inline-flex min-h-[44px] cursor-pointer items-center bg-transparent px-1.5 text-[var(--ink-primary)]"
        >
          [ {standardPaper ? readerBar.originalSkin : readerBar.standardPaper} ]
        </button>
        <button
          type="button"
          aria-label={SITE_COPY.pages.salon.collapsedExpandAction}
          onClick={() => setRetracted(false)}
          className="inline-flex min-h-[44px] cursor-pointer items-center border-l border-[var(--border-hair)] bg-transparent pr-1 pl-2 text-[var(--ink-secondary)]"
        >
          [ ↑ ]
        </button>
      </div>

      {/* Mobile Bottom Reading Tools & Four-Paper Drawer (`< 640px`) */}
      <PaperDrawer
        open={toolsDrawerOpen}
        onClose={() => setToolsDrawerOpen(false)}
        title={readerBar.mobileToolsTrigger}
        side="bottom"
      >
        <div className="flex flex-col gap-4 font-[family-name:var(--font-ui)] text-[13px] font-medium">
          <div className="flex items-center justify-between border-b border-[var(--border-hair)] pb-3">
            <span className="text-[var(--ink-muted)]">
              {readerBar.fontDecrease} / {readerBar.fontIncrease}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={fontStepIndex <= 0}
                aria-label={readerBar.fontDecreaseAria}
                onClick={() => adjustFontStep(-1)}
                className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--ink-primary)] bg-transparent px-3 font-[family-name:var(--font-mono)] text-[var(--ink-primary)] disabled:border-dashed disabled:border-[var(--border-control)] disabled:text-[var(--ink-muted)]"
              >
                {readerBar.fontDecrease}
              </button>
              <span className="font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums">
                {activeFontSizePx}px
              </span>
              <button
                type="button"
                disabled={fontStepIndex >= FONT_SIZE_STEPS_PX.length - 1}
                aria-label={readerBar.fontIncreaseAria}
                onClick={() => adjustFontStep(1)}
                className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--ink-primary)] bg-transparent px-3 font-[family-name:var(--font-mono)] text-[var(--ink-primary)] disabled:border-dashed disabled:border-[var(--border-control)] disabled:text-[var(--ink-muted)]"
              >
                {readerBar.fontIncrease}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-b border-[var(--border-hair)] pb-3">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: "light", label: topbar.themeLightFull },
                  { key: "dark", label: topbar.themeDarkFull },
                ] as const
              ).map((item) => {
                const active = effectiveTheme === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectEffectiveTheme(item.key, true)}
                    className={`min-h-[44px] cursor-pointer border px-2 text-[12px] transition-colors duration-[140ms] ${
                      active
                        ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-page)]"
                        : "border-[var(--border-control)] bg-[var(--bg-sheet)] text-[var(--ink-primary)] hover:border-[var(--zone-accent)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {V6_PAPERS.map((p) => {
                const active = paper === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyPaperToDom(p.key, true)}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-2 border px-2.5 text-[12px] text-[var(--ink-primary)] transition-colors duration-[140ms] ${
                      active
                        ? "border-[var(--zone-accent)] bg-[var(--bg-whisper)]"
                        : "border-[var(--border-control)] bg-[var(--bg-sheet)] hover:border-[var(--ink-primary)]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 border border-[var(--border-control)]"
                      style={{
                        backgroundColor: effectiveTheme === "dark" ? p.nightHex : p.dayHex,
                      }}
                    />
                    <span>{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <nav aria-label={nav.mobileDrawerTitle} className="grid grid-cols-2 gap-2">
            {[
              { label: nav.powlshaw, href: "/powlshaw" },
              { label: nav.events, href: "/events" },
              { label: nav.reading, href: "/reading" },
              { label: nav.reviews, href: "/reviews" },
              { label: nav.salon, href: "/salon" },
              { label: nav.search, href: "/search" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setToolsDrawerOpen(false)}
                className="flex min-h-[44px] items-center border border-[var(--border-hair)] px-3 text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-whisper)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </PaperDrawer>
    </div>
  );
}
