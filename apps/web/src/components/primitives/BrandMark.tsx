import { ViewTransition } from "react";
import { SITE_COPY } from "@/config/site-copy";

/**
 * Single-path negative-space bird seal (`A1b · 黄金均衡档`, Round 3 locked selection, `02 §6`).
 * Negative-space invariant: always a solid circle (`currentColor`) with the flying bird hollowed out (`evenodd`),
 * never inverted to a hollow ring + solid bird in dark mode.
 */
export const BRAND_MARK_PATH_D =
  "M500 12A488 488 0 1 1 499.9 12Z M204.8 221.4C281.4 300.0 404.0 319.1 501.6 376.6C547.6 403.4 578.3 435.9 589.7 470.4C610.8 413.0 649.1 307.6 718.1 292.3C760.2 282.7 794.7 303.8 811.9 326.8C829.2 330.6 840.6 334.4 846.4 341.1C833.0 353.6 811.9 361.2 788.9 368.9C760.2 413.0 752.5 504.9 700.8 585.3C645.3 671.5 549.5 721.3 442.3 753.9C381.0 773.0 331.2 803.7 291.0 834.3C281.4 840.1 273.7 834.3 279.5 822.8C308.2 775.0 348.4 732.8 390.6 700.3C329.3 730.9 260.3 748.1 204.8 742.4C195.2 740.5 193.3 730.9 202.9 723.2C289.0 688.8 386.7 635.1 463.3 556.6C392.5 558.5 333.1 529.8 289.0 483.8C335.0 491.5 381.0 489.6 419.3 474.3C329.3 460.8 252.6 411.0 216.3 340.2C264.1 365.1 321.6 382.3 377.1 388.1C285.2 349.8 222.0 292.3 200.9 229.1C199.0 221.4 200.9 217.6 204.8 221.4Z M390.6 150.6C449.9 227.2 524.6 265.5 574.4 328.7C593.6 351.7 601.2 376.6 603.2 401.5C562.9 363.2 503.6 330.6 432.7 294.2C396.3 275.1 375.2 232.9 381.0 162.1C381.9 150.6 386.7 146.7 390.6 150.6Z";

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
