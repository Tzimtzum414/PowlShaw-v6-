"use client";

import {
  ViewTransition,
  useCallback,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatSiteCopy, P4_UI_COPY } from "@/config/site-copy";

export interface CycleWheelItem {
  readonly id: string;
  readonly label: string;
  /** Optional superscript year for `/events` season wheel (e.g. `26` -> `冬²⁶`). */
  readonly sup?: string;
  readonly editionNumber?: number;
  readonly title?: string;
  readonly href: string;
  readonly ariaLabel: string;
}

export interface CycleWheelProps {
  items: readonly CycleWheelItem[];
  activeId: string;
  mode?: "edition" | "season";
  ariaLabel: string;
  /**
   * Optional shared `<ViewTransition name={...}>` mounted ONLY on `>= 1024px` desktop
   * when `prefers-reduced-motion` is not active (`02 §6`, `D75`).
   * Strictly omitted on `< 1024px` so zero hidden DOM ever holds a duplicate `view-transition-name`.
   */
  focusViewTransitionName?: string | undefined;
  /** Optional in-page callback for interactive specimen demos; omitted in full route mode. */
  onSelect?: ((id: string) => void) | undefined;
  className?: string;
}

const WINDOW_OFFSETS = [-2, -1, 0, 1, 2, 3, 4] as const;

function subscribeDesktopQuery(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", onChange);
  window.addEventListener("resize", onChange);

  return () => {
    mq.removeEventListener("change", onChange);
    window.removeEventListener("resize", onChange);
  };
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

function wrapIndex(index: number, length: number): number {
  return ((index % length) + length) % length;
}

function isWrapSeam(prevIdx: number, currIdx: number, length: number): boolean {
  if (length < 2) return false;

  return (prevIdx === length - 1 && currIdx === 0) || (prevIdx === 0 && currIdx === length - 1);
}

function slotTypographyClass(offset: number, mode: "edition" | "season"): string {
  if (mode === "season") {
    switch (offset) {
      case 0:
        return "text-[92px] leading-[0.94] font-semibold text-[var(--accent-vermilion)]";
      case -1:
      case 1:
        return "text-[32px] leading-[1.12] font-normal text-[var(--ink-secondary)]";
      case -2:
      case 2:
        return "text-[22px] leading-[1.18] font-normal text-[var(--ink-muted)]";
      case 3:
        return "text-[18px] leading-[1.22] font-normal text-[var(--ink-muted)]";
      default:
        return "text-[14px] leading-[1.25] font-normal text-[var(--ink-muted)]";
    }
  }

  /* `02 §4.1`: Newsreader weight `300` strictly `>= 24px`; `18px`/`14px` use `font-normal` (`400`); all slots >= 4.5:1 AA */
  switch (offset) {
    case 0:
      return "text-[108px] leading-[0.88] font-semibold text-[var(--accent-vermilion)]";
    case -1:
    case 1:
      return "text-[36px] leading-[1.08] font-light text-[var(--ink-secondary)]";
    case -2:
    case 2:
      return "text-[24px] leading-[1.14] font-light text-[var(--ink-muted)]";
    case 3:
      return "text-[18px] leading-[1.2] font-normal text-[var(--ink-muted)]";
    default:
      return "text-[14px] leading-[1.22] font-normal text-[var(--ink-muted)]";
  }
}

/**
 * Layer 2 Desktop `>= 1024px` Sticky Vertical 7-Slot Circular CycleWheel (`02 §6`, `05 §3.1`, `D71`, `D74`, `D75`).
 * - Strictly vertical `flex-direction: column`, `position: sticky; top: calc(var(--shell-total-h) + 2rem)`, zero header above wheel.
 * - Unmounts completely on `< 1024px` (`isDesktop === false`) so zero hidden DOM holds `view-transition-name`.
 * - Renders a `1px dashed var(--border-hair)` seam divider wherever the circular window wraps between oldest and newest entries.
 * - The focus mark has its own geometry, independent of glyph metrics.
 * - Supports native `<nav><ol><Link>`, `aria-current="page"`, and `ArrowUp` / `ArrowDown` keyboard cycling.
 */
export function CycleWheel({
  items,
  activeId,
  mode = "edition",
  ariaLabel,
  focusViewTransitionName,
  onSelect,
  className = "",
}: Readonly<CycleWheelProps>) {
  const router = useRouter();
  const listRef = useRef<HTMLOListElement | null>(null);
  const isDesktop = useSyncExternalStore(subscribeDesktopQuery, getDesktopSnapshot, () => null);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => true,
  );

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeId),
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLOListElement>) => {
      if (items.length < 2) return;
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const delta = event.key === "ArrowUp" ? -1 : 1;
      const nextItem = items[wrapIndex(activeIndex + delta, items.length)];
      if (!nextItem) return;
      if (onSelect) {
        onSelect(nextItem.id);
        window.requestAnimationFrame(() => {
          listRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
        });
      } else {
        router.push(nextItem.href);
      }
    },
    [activeIndex, items, onSelect, router],
  );

  // Completely unmount on `< 1024px` client viewports so zero hidden DOM exists.
  if (items.length === 0 || isDesktop === false) {
    return null;
  }

  const count = Math.min(items.length, WINDOW_OFFSETS.length);
  const first = Math.max(0, 2 - Math.floor((count - 1) / 2));
  const slots = WINDOW_OFFSETS.slice(first, first + count).map((offset) => {
    const itemIndex = wrapIndex(activeIndex + offset, items.length);
    return { offset, itemIndex, item: items[itemIndex]! };
  });

  const canAttachViewTransition =
    isDesktop === true && !reducedMotion && Boolean(focusViewTransitionName);

  const fontClass =
    mode === "season"
      ? "font-[family-name:var(--font-display-serif)]"
      : "font-[family-name:var(--font-en)] tabular-nums";

  const glyphClass =
    mode === "season"
      ? "mr-[0.12em] inline-block origin-left scale-x-[1.12] scale-y-[0.9] font-[family-name:var(--font-display-serif)]"
      : "";

  return (
    <nav
      aria-label={ariaLabel}
      data-component="cycle-wheel"
      data-mode={mode}
      className={`sticky top-[calc(var(--shell-total-h)+2rem)] hidden min-w-0 flex-col items-start select-none lg:flex ${className}`.trim()}
    >
      <ol
        ref={listRef}
        onKeyDown={handleKeyDown}
        className="m-0 flex w-full list-none flex-col items-start gap-4 p-0"
      >
        {slots.map((slot, slotIdx) => {
          const prevSlot = slotIdx > 0 ? (slots[slotIdx - 1] ?? null) : null;
          const showSeam =
            prevSlot !== null && isWrapSeam(prevSlot.itemIndex, slot.itemIndex, items.length);
          const isFocus = slot.item.id === activeId;
          const typoClass = slotTypographyClass(
            slot.offset === 0 && !isFocus ? 1 : slot.offset,
            mode,
          );

          const labelInner = (
            <span
              lang={mode === "edition" ? "en" : "zh-CN"}
              className={`inline-flex w-fit items-start tracking-[-0.02em] ${fontClass} ${typoClass}`}
            >
              <span className={glyphClass}>{slot.item.label}</span>
              {slot.item.sup ? (
                <sup
                  lang="en"
                  className={`ml-0.5 font-[family-name:var(--font-edition-numeral)] font-medium leading-none tracking-[0.04em] tabular-nums ${
                    isFocus
                      ? "mt-2 text-[13px] text-[var(--accent-vermilion-ink)]"
                      : "mt-0.5 text-[11px] text-[var(--ink-muted)]"
                  }`}
                >
                  {slot.item.sup}
                </sup>
              ) : null}
            </span>
          );

          const renderedLabel =
            isFocus && canAttachViewTransition && focusViewTransitionName ? (
              <ViewTransition
                name={focusViewTransitionName}
                share="ps-edition-morph"
                default="none"
              >
                {labelInner}
              </ViewTransition>
            ) : (
              labelInner
            );

          return (
            <li
              key={slot.offset}
              className={`relative flex w-full shrink-0 flex-col items-start justify-center ${slot.offset === 0 ? "h-[136px]" : Math.abs(slot.offset) === 1 ? "h-[56px]" : "h-[48px]"}`}
            >
              {showSeam ? (
                <div
                  aria-hidden="true"
                  data-wheel-seam="true"
                  className="pointer-events-none absolute -top-2 right-0 left-0 ml-[calc(1rem+2.5px)] flex h-0 items-center gap-1.5 before:flex-1 before:border-t before:border-dashed before:border-[var(--border-control)]"
                >
                  <span className="font-[family-name:var(--font-mono)] text-[10px] leading-none tracking-[0.08em] text-[var(--ink-muted)]">
                    CYCLE
                  </span>
                </div>
              ) : null}

              <Link
                href={slot.item.href}
                aria-label={slot.item.ariaLabel}
                aria-current={isFocus ? "page" : undefined}
                {...(onSelect
                  ? {
                      onClick: (e) => {
                        e.preventDefault();
                        onSelect(slot.item.id);
                      },
                    }
                  : {})}
                className={`group relative inline-flex items-center justify-start border-l-[2.5px] py-0.5 pr-2 pl-4 no-underline transition-opacity duration-[140ms] hover:opacity-100 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] ${
                  isFocus
                    ? "border-l-[var(--accent-vermilion)]"
                    : "border-l-transparent hover:border-l-[var(--border-control)]"
                }`}
              >
                {renderedLabel}
                {mode === "season" && slot.item.editionNumber !== undefined && (
                  <span
                    data-wheel-edition=""
                    className="absolute top-[3px] right-[12px] inline-flex h-[18px] items-baseline border-b border-[var(--border-control)] px-0.5 font-[family-name:var(--font-ui)] text-[12px] leading-[16px] font-medium whitespace-nowrap text-[var(--ink-secondary)]"
                  >
                    {formatSiteCopy(P4_UI_COPY.events.editionBadge, { n: slot.item.editionNumber })}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
