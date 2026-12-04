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
import { PaperDrawer } from "@/components/primitives/overlays";
import { ThemeToggleButton } from "@/components/primitives/ThemeToggleButton";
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
 * `(book)` immersive inner-book responsive zero-CLS shell (`02 §3.1–3.2, §R6`, `D45`, `D57`, `D64`):
 * - Pointer-split `.ps-system-ui` reading bar (`34px` fine / `44px` coarse + `64px` masthead = `98px` / `108px`)
 * - `< 640px` merged `48px` single-bar header (`< 400px` abbreviates `[←]` & `[纸本]` with full `aria-label`)
 * - Scroll past `100vh`:
 *   - Desktop `>= 1024px` + `pointer: fine`: retracts ONLY the `64px` masthead via `transform`, keeping the `34px` `.ps-system-ui` bar pinned
 *   - Mobile `< 640px` or `pointer: coarse`: retracts full header via `transform` (never mutates layout flow -> `CLS = 0`) and mounts
 *     a `1px` top progress line + persistent bottom-edge `.ps-system-ui` `[标准纸本]` escape badge; re-summons on `>= 48px` upward scroll,
 *     bottom-edge tap, open drawer/popover, or keyboard focus inside the header (strictly NO top-edge tap gesture).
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

  const { readerBar, nav } = SITE_COPY.chrome;
  const activeFontSizePx = FONT_SIZE_STEPS_PX[fontStepIndex] ?? 17;
  const isRetractedVisual = retracted && !toolsDrawerOpen && !headerHasFocus;

  const bookScopeStyle = {
    "--book-font-size": `${activeFontSizePx}px`,
  } as CSSProperties;

  return (
    <div
      data-shell="book"
      data-standard-paper={standardPaper ? "true" : "false"}
      style={bookScopeStyle}
      className="ps-washi-frame flex min-h-dvh flex-col text-[var(--ink-primary)]"
    >
      {/* Constant 1px Top Reading Progress Line (`z-[103]`, always visible when scrolled) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 right-0 left-0 z-[103] h-[1px] bg-transparent"
      >
        <div
          className="h-full origin-left bg-[var(--ws-accent)] transition-transform duration-75"
          style={{ transform: `scaleX(${scrollProgress})` }}
        />
      </div>

      {/* Zero-CLS Document Flow Spacer: reserves exact `--shell-total-h` permanently */}
      <div aria-hidden="true" className="h-[var(--shell-total-h)] w-full shrink-0" />

      {/* Fixed Header Layer (`z-[102]`): transforms smoothly without altering document flow */}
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
        className={`fixed top-0 right-0 left-0 z-[102] transition-transform duration-[180ms] ease-[var(--ease-editorial)] ${
          isRetractedVisual
            ? "max-lg:-translate-y-full [@media(pointer:coarse)]:-translate-y-full"
            : "translate-y-0"
        }`}
      >
        {/* Mobile < 640px Merged 48px Single-Bar Immersive Header (`< 400px` abbreviations) */}
        <div className="ps-system-ui flex h-[var(--reader-mobile-bar-h)] items-center justify-between gap-2 border-b border-[var(--ws-accent)] px-3 font-[family-name:var(--font-ui)] text-[0.8rem] sm:hidden">
          <Link
            href="/home"
            aria-label={readerBar.back}
            className="inline-flex min-h-[44px] shrink-0 items-center px-1 text-[var(--ink-primary)] no-underline"
          >
            <span className="max-[399px]:hidden">[ {readerBar.back} ]</span>
            <span className="min-[400px]:hidden">[ {readerBar.backCompact} ]</span>
          </Link>

          <span className="min-w-0 flex-1 truncate text-center font-[family-name:var(--font-display-serif)] text-[0.85rem] text-[var(--ink-secondary)]">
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

        {/* Desktop & Tablet >= 640px Pointer-Split Reading Eyebrow + 64px Masthead */}
        <div className="hidden sm:block">
          {/* 34px (fine) / 44px (coarse) Solid Opaque `.ps-system-ui` Reading Eyebrow (`z-[102]`) */}
          <div className="ps-system-ui relative z-[102] border-b border-[var(--ws-accent)]">
            <div className="mx-auto flex h-[var(--reader-eyebrow-h)] max-w-[1440px] items-center justify-between px-6 font-[family-name:var(--font-ui)] text-[0.78rem] text-[var(--ink-secondary)]">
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
                  className="inline-flex min-h-[34px] cursor-pointer items-center bg-transparent px-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] [@media(pointer:coarse)]:min-h-[44px]"
                >
                  [ {readerBar.fontDecrease} ]
                </button>
                <span className="font-[family-name:var(--font-mono)] text-[0.72rem] text-[var(--ink-muted)] tabular-nums">
                  {activeFontSizePx}px
                </span>
                <button
                  type="button"
                  disabled={fontStepIndex >= FONT_SIZE_STEPS_PX.length - 1}
                  aria-label={readerBar.fontIncreaseAria}
                  onClick={() => adjustFontStep(1)}
                  className="inline-flex min-h-[34px] cursor-pointer items-center bg-transparent px-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:text-[var(--ink-muted)] [@media(pointer:coarse)]:min-h-[44px]"
                >
                  [ {readerBar.fontIncrease} ]
                </button>

                <ThemeToggleButton variant="eyebrow" />
              </div>
            </div>
          </div>

          {/* 64px Main Masthead (`z-[101]`): slides up behind `.ps-system-ui` on desktop `pointer: fine` scroll */}
          <div
            className={`relative z-[101] border-b border-[var(--border-hair)] bg-[var(--bg-editorial)] transition-transform duration-[180ms] ease-[var(--ease-editorial)] ${
              isRetractedVisual
                ? "lg:[@media(pointer:fine)]:-translate-y-full lg:[@media(pointer:fine)]:pointer-events-none"
                : "translate-y-0"
            }`}
          >
            <div className="mx-auto flex h-[var(--header-main-h)] max-w-[1440px] items-center justify-between px-6">
              <Link
                href="/home"
                aria-label={nav.brandHomeAriaLabel}
                className="inline-flex min-h-[44px] items-center text-[var(--ink-primary)] no-underline"
              >
                <BrandMark size={24} showWordmark />
              </Link>

              <nav
                aria-label={nav.mobileDrawerTitle}
                className="flex items-center gap-4 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-secondary)]"
              >
                <Link
                  href="/powlshaw"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  [ {nav.powlshaw} ]
                </Link>
                <Link
                  href="/reading"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  [ {nav.reading} ]
                </Link>
                <Link
                  href="/archive"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  [ {nav.archive} ]
                </Link>
                <Link
                  href="/inbox"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  [ {nav.inbox} ]
                </Link>
                <Link
                  href="/desk"
                  className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  [ {nav.desk} ]
                </Link>
              </nav>
            </div>
          </div>
        </div>
      </header>

      {/* Inner-Book Floating Sheet (`0px` right-angle, zero grain on `--bg-book-page`, `1px` border on `lg+`) */}
      <main className="ps-book-main mx-auto w-full max-w-[808px] flex-1 px-0 py-0 sm:my-[var(--spacing-1)]">
        <div
          style={{ fontSize: "var(--book-font-size)" }}
          className="ps-book-main-sheet min-h-[65dvh] bg-[var(--bg-book-page)] px-[var(--page-padding-inline)] pt-[var(--page-padding-top)] pb-[var(--page-padding-bottom)] lg:border lg:border-[var(--border-hair)]"
        >
          {children}
        </div>
      </main>

      {/* Mobile & Coarse-Pointer Persistent Bottom-Edge `[标准纸本]` Escape Badge when Header Retracts (`02 §R6`, Redline #6) */}
      <div
        className={`ps-system-ui fixed right-3 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[103] flex items-center gap-1 border border-[var(--border-control)] px-2 font-[family-name:var(--font-ui)] text-[0.76rem] transition-opacity duration-[150ms] lg:[@media(pointer:fine)]:hidden ${
          isRetractedVisual ? "opacity-100" : "pointer-events-none opacity-0"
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
          aria-label={nav.mobileDrawerTitle}
          onClick={() => setRetracted(false)}
          className="inline-flex min-h-[44px] cursor-pointer items-center border-l border-[var(--border-hair)] bg-transparent pl-2 pr-1 text-[var(--ink-secondary)]"
        >
          [ ↑ ]
        </button>
      </div>

      {/* Mobile Bottom Reading Tools & Navigation Drawer (`< 640px`) */}
      <PaperDrawer
        open={toolsDrawerOpen}
        onClose={() => setToolsDrawerOpen(false)}
        title={readerBar.mobileToolsTrigger}
        side="bottom"
      >
        <div className="flex flex-col gap-4 font-[family-name:var(--font-ui)] text-[0.84rem]">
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
                className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--ink-primary)] bg-transparent px-3 text-[var(--ink-primary)] disabled:border-dashed disabled:border-[var(--border-control)] disabled:text-[var(--ink-muted)]"
              >
                {readerBar.fontDecrease}
              </button>
              <span className="font-[family-name:var(--font-mono)] text-[0.8rem] tabular-nums">
                {activeFontSizePx}px
              </span>
              <button
                type="button"
                disabled={fontStepIndex >= FONT_SIZE_STEPS_PX.length - 1}
                aria-label={readerBar.fontIncreaseAria}
                onClick={() => adjustFontStep(1)}
                className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--ink-primary)] bg-transparent px-3 text-[var(--ink-primary)] disabled:border-dashed disabled:border-[var(--border-control)] disabled:text-[var(--ink-muted)]"
              >
                {readerBar.fontIncrease}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hair)] pb-3">
            <button
              type="button"
              onClick={toggleStandardPaper}
              className="inline-flex min-h-[44px] cursor-pointer items-center bg-transparent px-1 text-[var(--ink-primary)] underline-offset-[0.2em] hover:underline"
            >
              [ {standardPaper ? readerBar.originalSkin : readerBar.standardPaper} ]
            </button>
            <ThemeToggleButton variant="drawer" />
          </div>

          <nav aria-label={nav.mobileDrawerTitle} className="grid grid-cols-2 gap-2">
            {[
              { label: nav.powlshaw, href: "/powlshaw" },
              { label: nav.events, href: "/events" },
              { label: nav.reading, href: "/reading" },
              { label: nav.salon, href: "/salon" },
              { label: nav.archive, href: "/archive" },
              { label: nav.desk, href: "/desk" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setToolsDrawerOpen(false)}
                className="flex min-h-[44px] items-center border border-[var(--border-hair)] px-3 text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-subtle)]"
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
