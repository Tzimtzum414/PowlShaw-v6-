import type { ReactNode } from "react";
import type { TrackVariant } from "@powlshaw/contracts";
import { formatSiteCopy, SITE_COPY } from "@/config/site-copy";
import { TrackGlyph } from "@/components/primitives/TrackGlyph";

export interface BookTitleBlockProps {
  eyebrow: string;
  trackVariant?: TrackVariant;
  isTeaRoom?: boolean;
  title: string;
  subtitleHook?: string | null;
  authorLine: ReactNode;
  wordCount: number;
  publishedDateLabel?: string | null;
  /**
   * Optional event rule / BP credential slip rendered inside a `1px` top-and-bottom double horizontal hairline (`02 §R4`, zero 4-sided box).
   */
  catalogSlip?: ReactNode;
  className?: string;
}

/**
 * Inner-book left-aligned staggered folio header (`02 §R0, §R4`, `D64`):
 * Eyebrow (`13.6px --ink-muted` + `TrackGlyph`) -> `GenRyuMin` title (`33px–41.5px`, `1.35` leading) ->
 * `2em` indented `LXGW WenKai` lead -> hairline byline & tabular metadata -> optional `1px` double-rule catalog slip -> `2 --lh` before prose.
 */
export function BookTitleBlock({
  eyebrow,
  trackVariant,
  isTeaRoom = false,
  title,
  subtitleHook,
  authorLine,
  wordCount,
  publishedDateLabel,
  catalogSlip,
  className = "",
}: Readonly<BookTitleBlockProps>) {
  const formattedWords = formatSiteCopy(SITE_COPY.pages.work.wordCountTemplate, {
    words: wordCount.toLocaleString("en-US"),
  });

  return (
    <header className={`mb-[var(--spacing-2)] text-left ${className}`.trim()}>
      <div className="mb-[var(--spacing-h)] flex items-center gap-2 font-[family-name:var(--font-ui)] text-[0.8rem] tracking-[0.14em] text-[var(--ink-muted)]">
        {trackVariant ? <TrackGlyph track={trackVariant} isTeaRoom={isTeaRoom} /> : null}
        <span>{eyebrow}</span>
      </div>

      <h1
        tabIndex={-1}
        className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.75rem,3.2vw,2.44rem)] leading-[1.35] font-normal tracking-[0.03em] text-[var(--ink-primary)] outline-none"
      >
        {title}
      </h1>

      {subtitleHook ? (
        <p className="mt-[var(--spacing-h)] mb-0 pl-[2em] font-[family-name:var(--font-marginalia)] text-[0.96rem] leading-[1.78] text-[var(--ink-secondary)]">
          {subtitleHook}
        </p>
      ) : null}

      <div className="mt-[var(--spacing-1)] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-[var(--border-hair)] pt-2.5 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-muted)]">
        <div className="text-[var(--ink-secondary)]">{authorLine}</div>
        <div className="flex items-baseline gap-3 font-[family-name:var(--font-mono)] text-[0.76rem] tabular-nums">
          <span>{formattedWords}</span>
          {publishedDateLabel ? <span>· {publishedDateLabel}</span> : null}
        </div>
      </div>

      {catalogSlip ? (
        <div className="mt-[var(--spacing-h)] border-y border-[var(--border-hair)] py-2.5 font-[family-name:var(--font-ui)] text-[0.78rem] leading-[1.65] text-[var(--ink-secondary)]">
          {catalogSlip}
        </div>
      ) : null}
    </header>
  );
}
