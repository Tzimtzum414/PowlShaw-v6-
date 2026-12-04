import Link from "next/link";
import type { FactionKey, TrackVariant } from "@powlshaw/contracts";
import { formatSiteCopy, SITE_COPY } from "@/config/site-copy";
import { FactionGlyph } from "@/components/primitives/FactionGlyph";
import { Hairline } from "@/components/primitives/Hairline";
import { Stamp } from "@/components/primitives/Stamp";
import { TrackGlyph } from "@/components/primitives/TrackGlyph";

export interface WorkIndexRowProps {
  indexLabel: string;
  href: string;
  title: string;
  subtitleHook?: string | null;
  trackVariant: TrackVariant;
  isTeaRoom?: boolean;
  authorLabel: string;
  wordCount: number;
  publishedDateLabel?: string | null;
  stampBadge?: "new" | "updated" | null;
  isFinalist?: boolean;
  faction?: FactionKey;
  factionName?: string;
  matchGroupLabel?: string;
  bpTags?: readonly string[];
  variant?: "default" | "compact-2line";
  /**
   * Total rows in the enclosing list block (`02 §R4`, `D62`).
   * Lists with `<= 8` rows automatically hide inter-row hairlines to breathe via vertical rhythm alone.
   */
  totalRowsInBlock?: number;
  isLast?: boolean;
  ruleStyle?: "translucent" | "svg-dotted";
  className?: string;
}

/**
 * Pure typographic hairline index row (`02 §R4`, `D57`, `D62`).
 * Zero cover thumbnails, zero rounded cards, zero drop shadows.
 * Hover reveals a `2px solid var(--ink-primary)` left vertical bar, `--bg-subtle` band, and `2px` title nudge (`120ms`).
 */
export function WorkIndexRow({
  indexLabel,
  href,
  title,
  subtitleHook,
  trackVariant,
  isTeaRoom = false,
  authorLabel,
  wordCount,
  publishedDateLabel,
  stampBadge = null,
  isFinalist = false,
  faction,
  factionName,
  matchGroupLabel,
  bpTags,
  variant = "default",
  totalRowsInBlock = 9,
  isLast = false,
  ruleStyle = "translucent",
  className = "",
}: Readonly<WorkIndexRowProps>) {
  const showBottomRule = totalRowsInBlock > 8 && !isLast;
  const formattedWords = formatSiteCopy(SITE_COPY.pages.work.wordCountTemplate, {
    words: wordCount.toLocaleString("en-US"),
  });

  if (variant === "compact-2line") {
    return (
      <div className={className}>
        <Link
          href={href}
          className="ps-work-row group relative flex min-h-[calc(1.75*var(--lh-mobile))] flex-col justify-center gap-1 px-3 py-2.5 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:bg-[var(--bg-subtle)] sm:min-h-[calc(1.6*var(--lh))]"
        >
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex min-w-0 items-baseline gap-2.5">
              <span className="w-[2.5em] shrink-0 font-[family-name:var(--font-mono)] text-[0.78rem] text-[var(--ink-muted)] tabular-nums">
                {indexLabel}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1.5">
                <TrackGlyph track={trackVariant} isTeaRoom={isTeaRoom} />
                {faction && factionName ? (
                  <FactionGlyph faction={faction} factionName={factionName} showLabel={false} />
                ) : null}
              </span>
              <span className="ps-work-row-title truncate font-[family-name:var(--font-display-serif)] text-[1.02rem] tracking-[0.02em] text-[var(--ink-primary)]">
                {title}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {isFinalist ? <Stamp variant="finalist" /> : null}
              {stampBadge === "new" ? <Stamp variant="new" /> : null}
              {stampBadge === "updated" ? <Stamp variant="updated" /> : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-[calc(2.5em+1.6rem)] font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
            {faction && factionName ? (
              <FactionGlyph faction={faction} factionName={factionName} showLabel />
            ) : null}
            <span>{authorLabel}</span>
            <span className="font-[family-name:var(--font-mono)] tabular-nums">
              {formattedWords}
            </span>
            {matchGroupLabel ? <span>· {matchGroupLabel}</span> : null}
            {bpTags && bpTags.length > 0 ? (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {bpTags.map((tag) => (
                  <span
                    key={tag}
                    className="border-b border-[var(--border-hair)] px-1 text-[var(--ink-secondary)]"
                  >
                    #{tag}
                  </span>
                ))}
              </span>
            ) : null}
          </div>
        </Link>
        {showBottomRule ? (
          <Hairline tier={ruleStyle === "svg-dotted" ? "l3-dotted" : "l3"} />
        ) : null}
      </div>
    );
  }

  return (
    <div className={className}>
      <Link
        href={href}
        className="ps-work-row group relative flex min-h-[calc(1.75*var(--lh-mobile))] flex-col justify-center gap-1 px-3 py-2 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:bg-[var(--bg-subtle)] sm:min-h-[calc(1.5*var(--lh))] sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:py-1.5"
      >
        <div className="flex min-w-0 items-baseline gap-2.5">
          <span className="w-[2.5em] shrink-0 font-[family-name:var(--font-mono)] text-[0.78rem] text-[var(--ink-muted)] tabular-nums">
            {indexLabel}
          </span>
          <TrackGlyph track={trackVariant} isTeaRoom={isTeaRoom} className="shrink-0" />
          <span className="ps-work-row-title font-[family-name:var(--font-display-serif)] text-[1.02rem] tracking-[0.02em] text-[var(--ink-primary)]">
            {title}
          </span>
          {subtitleHook ? (
            <span className="hidden truncate font-[family-name:var(--font-marginalia)] text-[0.85rem] text-[var(--ink-muted)] md:inline">
              — {subtitleHook}
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-baseline justify-end gap-3 pl-[calc(2.5em+1.25rem)] font-[family-name:var(--font-ui)] text-[0.78rem] text-[var(--ink-muted)] sm:pl-0">
          {isFinalist ? <Stamp variant="finalist" /> : null}
          {stampBadge === "new" ? <Stamp variant="new" /> : null}
          {stampBadge === "updated" ? <Stamp variant="updated" /> : null}
          <span className="text-[var(--ink-secondary)]">{authorLabel}</span>
          <span className="font-[family-name:var(--font-mono)] text-[0.75rem] tabular-nums">
            {formattedWords}
          </span>
          {publishedDateLabel ? (
            <span className="hidden font-[family-name:var(--font-mono)] text-[0.74rem] tabular-nums lg:inline">
              {publishedDateLabel}
            </span>
          ) : null}
        </div>
      </Link>
      {showBottomRule ? <Hairline tier={ruleStyle === "svg-dotted" ? "l3-dotted" : "l3"} /> : null}
    </div>
  );
}
