import { ViewTransition } from "react";
import { SITE_COPY } from "@/config/site-copy";

/**
 * PowlShaw Brand Mark (`W3-B · 双翼藏朱 · 微扩S丰翼 + 50% 砚灰外弧`).
 * Composition:
 * - `BRAND_MARK_PATH_D`: unified zero-seam closed contour (outstretched near S-wing + crested head + convex chest + forked tail) in `100%` `currentColor`.
 * - `BRAND_MARK_FAR_WING_D`: shoulder-tucked far wing in `--accent-vermilion` (`#B2342C` day / `#CC6258` night; `0.58` opacity in monochrome vermilion stamp or hover state to preserve twin-wing depth).
 * - `BRAND_MARK_ARC_D`: lower-right calligraphic cradle arc in `50%` `currentColor` (`>= 3.4:1` day / `>= 4.6:1` night contrast across all four V6 papers).
 */
export const BRAND_MARK_ARC_D =
  "M936 346A458 458 0 0 1 258 902C242 894 252 872 272 876A420 420 0 0 0 900 364C906 344 928 334 936 346Z";

export const BRAND_MARK_FAR_WING_D =
  "M308 114C424 150 520 228 570 352L512 378C472 298 412 256 328 244C306 200 300 154 308 114Z";

export const BRAND_MARK_PATH_D =
  "M30 208C144 252 256 226 366 244C452 258 512 302 552 358C596 308 636 278 668 262C640 252 612 244 586 234C660 220 720 196 772 198C826 200 874 224 914 252C854 252 812 286 782 356C738 462 688 586 576 666C502 718 420 744 344 770C308 810 264 854 206 878C228 840 254 802 286 770C232 814 178 860 124 878C168 818 222 762 288 716C372 658 450 598 470 548C484 516 472 486 430 470C350 440 248 432 156 426C112 422 84 402 68 368C126 374 184 366 234 350C136 338 66 286 30 208Z";

export interface BrandMarkProps {
  variant?: "ink" | "vermilion";
  size?: 24 | 32 | 48 | 56;
  showWordmark?: boolean;
  /** Hides the Latin `PowlShaw` suffix below `640px` (`02 §2.1`) so narrow 390px mobile headers never crowd. */
  hideLatinOnMobile?: boolean;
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
  hideLatinOnMobile = false,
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

  const farWingClass =
    variant === "vermilion"
      ? "opacity-[0.58]"
      : interactiveHover
        ? "transition-opacity duration-[120ms] ease-[var(--ease-editorial)] group-hover:opacity-[0.58]"
        : undefined;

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
      <path fill="currentColor" fillOpacity={0.5} d={BRAND_MARK_ARC_D} />
      <path
        fill={variant === "vermilion" ? "currentColor" : "var(--accent-vermilion)"}
        className={farWingClass}
        d={BRAND_MARK_FAR_WING_D}
      />
      <path fill="currentColor" d={BRAND_MARK_PATH_D} />
    </svg>
  );

  const wordmarkNode = showWordmark ? (
    <span className="w-fit whitespace-nowrap font-[family-name:var(--font-display-serif)] text-[1.06rem] leading-none font-normal tracking-[0.03em] text-[var(--ink-primary)]">
      <span>{brandTitle}</span>
      <span
        lang="en"
        className={`ml-1.5 tracking-[0.06em] ${hideLatinOnMobile ? "hidden sm:inline" : "inline"}`}
        style={{ fontVariantCaps: "all-small-caps" }}
      >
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
