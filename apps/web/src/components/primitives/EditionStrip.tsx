"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import type { CycleWheelItem } from "./CycleWheel";
import { formatSiteCopy, P4_UI_COPY } from "@/config/site-copy";

export interface EditionStripProps {
  items: readonly CycleWheelItem[];
  activeId: string;
  mode?: "edition" | "season";
  ariaLabel: string;
  onSelect?: ((id: string) => void) | undefined;
  className?: string;
}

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

/**
 * Narrow-viewport `< 1024px` Horizontal Scrollable EditionStrip (`02 §6`, `05 §3.1`, `D74`).
 * - Completely independent from desktop `CycleWheel` (zero hidden `view-transition-name`, unmounts on `>= 1024px`).
 * - Every `<Link>` meets `>= 44×44px` touch hit area and auto-centers the `aria-current="page"` item.
 */
export function EditionStrip({
  items,
  activeId,
  mode = "edition",
  ariaLabel,
  onSelect,
  className = "",
}: Readonly<EditionStripProps>) {
  const isDesktop = useSyncExternalStore(subscribeDesktopQuery, getDesktopSnapshot, () => null);
  const activeLinkRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (isDesktop !== false) return;
    const el = activeLinkRef.current;
    if (!el || typeof el.scrollIntoView !== "function") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [activeId, isDesktop]);

  if (items.length === 0 || isDesktop === true) {
    return null;
  }

  return (
    <nav
      aria-label={ariaLabel}
      data-component="edition-strip"
      data-mode={mode}
      className={`ps-hide-scrollbar w-full min-w-0 max-w-full overflow-x-auto border-b border-[var(--border-hair)] bg-[var(--bg-page)] lg:hidden ${className}`.trim()}
    >
      <ol className="m-0 flex list-none items-center gap-1 px-1 py-1.5">
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <li key={item.id} className="shrink-0">
              <Link
                {...(isActive ? { ref: activeLinkRef } : {})}
                href={item.href}
                aria-label={item.ariaLabel}
                aria-current={isActive ? "page" : undefined}
                {...(onSelect
                  ? {
                      onClick: (e) => {
                        e.preventDefault();
                        onSelect(item.id);
                      },
                    }
                  : {})}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center border-b-2 px-3 no-underline transition-colors duration-[140ms] ${
                  isActive
                    ? "border-[var(--accent-vermilion)] bg-[var(--bg-sheet)] font-semibold text-[var(--accent-vermilion-ink)]"
                    : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span
                  lang={mode === "edition" ? "en" : "zh-CN"}
                  className={
                    mode === "season"
                      ? "font-[family-name:var(--font-display-serif)] text-[15px]"
                      : "font-[family-name:var(--font-en)] text-[16px] tabular-nums"
                  }
                >
                  {item.label}
                </span>
                {item.sup ? (
                  <sup
                    lang="en"
                    className="ml-0.5 font-[family-name:var(--font-mono)] text-[11px] font-medium tabular-nums"
                  >
                    {item.sup}
                  </sup>
                ) : null}
                {mode === "season" && item.editionNumber !== undefined && (
                  <span className="ml-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium whitespace-nowrap text-[var(--ink-secondary)]">
                    {formatSiteCopy(P4_UI_COPY.events.editionBadge, { n: item.editionNumber })}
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
