import Link from "next/link";
import { formatSiteCopy, SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";

export interface ColophonProps {
  publishedWorks?: number;
  totalWords?: number;
  className?: string;
}

/**
 * Physical book-style publication colophon footer (`02 §R4, §R7`, `D66`).
 * Features a `32px` vermilion bird seal with `½ --lh` clear safety zone, founding year, acknowledgements,
 * archive counts, RSS, guide link, and `[ 返扉页 ]` link returning to `/`.
 */
export function Colophon({
  publishedWorks = 0,
  totalWords = 0,
  className = "",
}: Readonly<ColophonProps>) {
  const { colophon } = SITE_COPY.chrome;
  const statsLine = formatSiteCopy(colophon.statsTemplate, {
    works: publishedWorks.toLocaleString("en-US"),
    words: totalWords.toLocaleString("en-US"),
  });

  return (
    <footer
      className={`border-t border-[var(--border-hair)] bg-[var(--bg-editorial)] py-[var(--spacing-2)] ${className}`.trim()}
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-[var(--spacing-1)] px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-[var(--spacing-1)]">
          <div className="p-[var(--spacing-h)]">
            <BrandMark variant="vermilion" size={32} interactiveHover={false} />
          </div>
          <div className="flex flex-col gap-1 pt-1">
            <p className="m-0 font-[family-name:var(--font-display-serif)] text-[0.92rem] tracking-[0.03em] text-[var(--ink-primary)]">
              {colophon.foundedLabel}
            </p>
            <p className="m-0 font-[family-name:var(--font-marginalia)] text-[0.82rem] text-[var(--ink-secondary)]">
              {colophon.acknowledgementNote}
            </p>
            <p className="m-0 font-[family-name:var(--font-mono)] text-[0.74rem] text-[var(--ink-muted)] tabular-nums">
              {statsLine}
            </p>
          </div>
        </div>

        <nav
          aria-label={colophon.aboutLabel}
          className="flex flex-wrap items-center gap-x-4 gap-y-1 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-muted)]"
        >
          <Link
            href="/feed.xml"
            className="inline-flex min-h-[44px] items-center text-[var(--ink-muted)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            [ {colophon.rssLabel} ]
          </Link>
          <Link
            href="/about"
            className="inline-flex min-h-[44px] items-center text-[var(--ink-muted)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            [ {colophon.aboutLabel} ]
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center text-[var(--ink-muted)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            [ {colophon.backToPrologue} ]
          </Link>
        </nav>
      </div>
    </footer>
  );
}
