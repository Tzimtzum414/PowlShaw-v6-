import { ViewTransition } from "react";
import { SITE_COPY } from "@/config/site-copy";

/**
 * Single-path negative-space bird seal redrawn from `apps/web/assets/brand/apple-touch-icon.png` (`02 §R7`, `D38`).
 * Negative-space invariant: always a solid circle (`currentColor`) with the flying bird hollowed out (`evenodd`),
 * never inverted to a hollow ring + solid bird in dark mode.
 */
export const BRAND_MARK_PATH_D =
  "M500 0a500 500 0 1 0 0 1000A500 500 0 1 0 500 0M208.7 115c-8 8.4-9.6 10.6-10.2 14.2-1.3 8-1.7 69.8-.5 77.3a358 358 0 0 0 17.4 53.9c.7 2.2 3.4 7.4 6 11.4s4.6 7.6 4.6 8.2 1.3 2.4 2.8 4.2 5 6.4 7.6 10.3 9.4 11.8 15.2 17.6c9.6 9.9 12.3 14 9.2 13.9-7.5-.2-46.8-37.8-59.2-56.7-5.4-8.3-9.2-10-14.2-6.8-2.6 1.7-2.6 1.8-2 10.8a298 298 0 0 0 8 54.9q3.3 13.4 8 22.2c1.4 2.7 2.6 5.5 2.6 6.3 0 3.2 12.1 25.4 18.4 33.8a239 239 0 0 0 60.4 54.4c3.5 2.3 20.2 10.7 34.2 17.3 14.4 6.8 13.4 6 11.4 7.5a10 10 0 0 1-4.8 1.3c-5.9 0-43.7-13.3-55.8-19.5-5.9-3-11.8-4-14.7-2.5-9.8 5.2.7 24.6 28.8 53.3 23.2 23.7 42.2 37 67.1 47.2 8.1 3.4 26.5 9 34.5 10.5 3.3.6 8.3 1.8 11 2.6s9 1.4 13.8 1.4c8.9 0 18.3 1.5 20.4 3.2 2.7 2.2 1.2 6.5-6.3 17.8-4.1 6.3-9 13-10.8 15s-4.2 5-5.4 7a389 389 0 0 1-39.7 39 281 281 0 0 1-60.3 35 370 370 0 0 1-60.7 18.5l-11 2.6c-4 1-13.5 2.3-27 3.9a43 43 0 0 0-9.8 1.9c-1.7.7-9.6 1.1-20.2 1.1-14.4 0-17.6.3-19 1.6-1.2 1.2-1.5 4-1.5 13.8 0 11.8.1 12.5 3.1 18.2a58 58 0 0 0 35 27c7.5 2.4 8.1 2.5 31 2.1q23.5-.3 27.7-1.6c3.3-1 4.6-1.1 5.5-.2 1.4 1.4-.6 3-4 3-1 0-3.7 1.4-5.7 3a71 71 0 0 1-17.9 7.5c-18.1 5.8-26.8 7.6-37 7.6-10.8 0-12.7 1.2-12.7 8.2 0 4.1.6 6 3.4 10.2a148 148 0 0 0 23.5 23.5 75 75 0 0 0 33.6 13 34 34 0 0 0 16.5 0c2-.6 6.2-1.4 9.6-1.8 9-1.3 19.4-6.1 40.1-18.9q18.4-11.1 1 7c-8.5 8.8-21 17.8-33 23.8-7.9 3.9-9.8 6-8 8.7.9 1.6 3.1 1.8 19 2 20.7.4 21 .3 25.6-8.7q2.4-4.5 8.3-8.7c6.3-4.4 8.3-5 13.3-3.2 9.3 3.2 18.2-9.3 16.6-23.6-.6-6-.4-6.7 3-13.1 8-15.2 14.4-23.4 18.3-23.4 1.1 0 5.4-1.8 9.5-4q11.4-6.1 13.1-14.3.7-2.7 5.5-6.2c5.8-4.2 6.1-4.8 6.1-12.8 0-3.4.4-6.7.8-7.3s4.4-4.4 8.9-8.6c13-12 33.5-24.7 42.8-26.3 2.2-.4 6.4-2.1 9.4-3.8 5.4-3 7.6-3.5 27.8-5.5 8.4-.9 11.6-2.3 16.3-7.2q2.4-2.5 14-6.3l16.5-5.3c8.9-3 15-3 19.3-.1 5.4 3.7 7 3.9 15.8 2.2a99 99 0 0 1 15-1.5c8.4 0 10.9-1.4 12.4-7.1q1.9-7.2-3.1-12.5c-3.3-3.5-2.2-6.7 2.6-7.7q8-1.9 11.2 5 1.7 3.8 4.8 4.6c1.6.5 4.8 1.8 7 2.8 13 6.1 29 6.3 40.2.5a29 29 0 0 0 11.8-15.4c1-6.6 2.6-8.5 9-10.7 8.5-3 10.5-4.6 16-12.7 2.6-4 6-9.2 7.7-11.5s4.1-7.4 5.7-11.3 3.7-8 4.5-9a84 84 0 0 0 9.6-20c.6-2.4 2-6.7 3.1-9.5q6.5-16.4 9.8-40.2c.6-4 1.7-9.5 2.5-12s1.1-6.1.9-8c-.3-1.7 0-5.5.7-8.4s1.4-10.2 1.5-16.3c0-6.8.6-12 1.4-13.4s1.3-5.5 1.2-10.6c0-4.6.6-11 1.4-14.1.8-3.2 1.5-7.3 1.5-9.1 0-7 9.6-32.5 15.3-40.8 12-17.2 15.8-20.7 31.2-28.4A50 50 0 0 1 826 356c2.7 0 7.2-.5 10-1 6.8-1.6 8.4-4 7.8-12.2-.5-6.5 0-5.8-10.2-14-1.9-1.6-8-5.7-13.5-9.1-10.6-6.7-12.3-8.5-20-21.7a55 55 0 0 0-26.8-25.9 77 77 0 0 0-39.6-9.1c-16 0-26.6 2.5-39.6 9.2a100 100 0 0 0-42.6 43.7c-1.4 2.8-4 7.5-5.9 10.4-1.8 2.9-5.8 10.4-9 16.7a179 179 0 0 1-20.6 33.8c0 .4-2 2.7-4.2 5.2s-5.4 6.2-6.9 8.2a90 90 0 0 1-19.1 16.4c-6.6 4.2-8 9.3-5.2 17.8 2.4 7 1.2 26.6-1.7 26.6-1 0-6-15.8-8.4-26.4-3.2-13.7-12.2-34-20.1-45.4l-9.8-14.3a309 309 0 0 0-36.4-35.7c-13-10-24.3-16.4-61.7-35.2a1122 1122 0 0 1-52.1-27.5c-9.6-5-13-7-31.2-19a277 277 0 0 1-40-30.6 58 58 0 0 0-9.3-7.9c-1.7 0-29.9-28.2-34.4-34.5a73 73 0 0 0-7-8.5 380 380 0 0 1-34.3-47.7c-6.2-10.7-8.8-13.3-12.7-13.3-2.9 0-4.5 1.3-12.8 10M741 314c-2.7 2.7-2.5 4.6 1 8 4.4 4.5 7.6 3.7 10.8-2.6 2.9-5.5-7.1-10-11.8-5.4";

export interface BrandMarkProps {
  variant?: "ink" | "vermilion";
  size?: 24 | 32 | 48 | 56;
  showWordmark?: boolean;
  /**
   * Enables Ritual ④ "Bird Return" (`ps-brand-seal` / `ps-brand-wordmark`).
   * MUST only be enabled on the single primary visible brand mark per page (never inside hidden drawers or collapsed duplicate bars).
   */
  enableViewTransition?: boolean;
  interactiveHover?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function BrandMark({
  variant = "ink",
  size = 24,
  showWordmark = false,
  enableViewTransition = false,
  interactiveHover = true,
  ariaLabel,
  className = "",
}: Readonly<BrandMarkProps>) {
  const { brandTitle, brandLatin, sealAriaLabel } = SITE_COPY.prologue;

  const colorClasses =
    variant === "vermilion"
      ? "text-[var(--accent-vermilion)]"
      : interactiveHover
        ? "text-[var(--ink-primary)] transition-colors duration-[120ms] ease-[var(--ease-editorial)] group-hover:text-[var(--accent-vermilion)] hover:text-[var(--accent-vermilion)]"
        : "text-[var(--ink-primary)]";

  const sealSvg = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1000 1000"
      width={size}
      height={size}
      aria-hidden={showWordmark ? true : undefined}
      role={showWordmark ? undefined : "img"}
      aria-label={showWordmark ? undefined : (ariaLabel ?? sealAriaLabel)}
      className={`shrink-0 select-none ${colorClasses}`}
    >
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d={BRAND_MARK_PATH_D} />
    </svg>
  );

  const wordmarkNode = showWordmark ? (
    <span className="w-fit font-[family-name:var(--font-display-serif)] text-[1.06rem] leading-none font-normal tracking-[0.03em] text-[var(--ink-primary)]">
      <span>{brandTitle}</span>{" "}
      <span lang="en" className="tracking-[0.06em]" style={{ fontVariantCaps: "all-small-caps" }}>
        {brandLatin}
      </span>
    </span>
  ) : null;

  return (
    <span className={`group inline-flex items-center gap-[var(--spacing-h)] ${className}`.trim()}>
      {enableViewTransition ? (
        <ViewTransition name="ps-brand-seal" share="ps-bird-morph" default="none">
          {sealSvg}
        </ViewTransition>
      ) : (
        sealSvg
      )}
      {wordmarkNode ? (
        enableViewTransition ? (
          <ViewTransition name="ps-brand-wordmark" share="ps-bird-morph" default="none">
            {wordmarkNode}
          </ViewTransition>
        ) : (
          wordmarkNode
        )
      ) : null}
    </span>
  );
}
