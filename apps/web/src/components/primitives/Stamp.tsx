import type { ReactNode } from "react";
import { SITE_COPY } from "@/config/site-copy";

export type StampVariant =
  "finalist" | "canon" | "apocrypha" | "new" | "updated" | "ink" | "vermilion-ink";

export interface StampProps {
  variant?: StampVariant;
  /**
   * Triggers Ritual ① Stamp Settle (`320ms`, `scale(1.08) -> 1`, `opacity 0 -> 1`).
   * Automatically suppressed under `prefers-reduced-motion: reduce`.
   */
  ritualAnimate?: boolean;
  children?: ReactNode;
  className?: string;
}

/**
 * `0px` right-angle typographic micro-stamp (`02 §R4, §R5`, `AST-03/04`).
 * Sub-24px vermilion stamps (`NEW`, `UPD`, `vermilion-ink`) strictly use `--accent-vermilion-ink` (AAA `>= 7.19:1`), never `--accent-vermilion`.
 */
export function Stamp({
  variant = "ink",
  ritualAnimate = false,
  children,
  className = "",
}: Readonly<StampProps>) {
  const { glyphs } = SITE_COPY.chrome;

  const defaultLabel =
    variant === "finalist"
      ? glyphs.stampFinalist
      : variant === "canon"
        ? glyphs.stampCanon
        : variant === "apocrypha"
          ? glyphs.stampApocrypha
          : variant === "new"
            ? glyphs.stampNew
            : variant === "updated"
              ? glyphs.stampUpdated
              : null;

  const isBracketedLore = variant === "canon" || variant === "apocrypha";
  const isDashedVermilion =
    variant === "new" || variant === "updated" || variant === "vermilion-ink";

  const visualClasses = isBracketedLore
    ? "px-1 py-0.5 font-[family-name:var(--font-ui)] text-[0.75rem] tracking-[0.04em] text-[var(--ink-secondary)]"
    : isDashedVermilion
      ? "border border-dashed border-[var(--accent-vermilion-ink)] px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-[0.7rem] leading-none tracking-[0.06em] text-[var(--accent-vermilion-ink)]"
      : "border border-[var(--ink-primary)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[0.74rem] leading-none tracking-[0.04em] text-[var(--ink-primary)]";

  const ritualClass = ritualAnimate ? "ps-ritual-stamp" : "";

  return (
    <span
      className={`inline-flex items-center align-middle select-none ${visualClasses} ${ritualClass} ${className}`.trim()}
    >
      {children ?? defaultLabel}
    </span>
  );
}
