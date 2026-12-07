import Link from "next/link";
import { SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";

export interface ColophonProps {
  className?: string;
}

/**
 * V6 Publication Colophon (`09 §2.2`, `D69`, `D70`):
 * - `32px` dual-tone ink-bird + crimson-crescent Plan F1+ Syzygy seal with `½ --lh` clear safety zone
 * - Founding year `EST. 2017` + copyright notice (zero work/word totals per D69)
 * - Links: RSS, `关于破晓` (`/about`, exclusively in footer), `[ 返扉页 ]` (`/`).
 */
export function Colophon({ className = "" }: Readonly<ColophonProps>) {
  const { colophon } = SITE_COPY.chrome;

  return (
    <footer
      className={`border-t border-[var(--border-hair)] bg-[var(--bg-page)] py-[var(--spacing-2)] ${className}`.trim()}
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-[var(--spacing-1)] px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-[var(--spacing-1)]">
          <div className="p-[var(--spacing-h)]">
            <BrandMark variant="ink" size={32} interactiveHover={false} />
          </div>
          <div className="flex flex-col gap-1">
            <p className="m-0 font-[family-name:var(--font-display-serif)] text-[0.94rem] tracking-[0.04em] text-[var(--ink-primary)]">
              {colophon.foundedLabel}
            </p>
            <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              {colophon.line2}
            </p>
          </div>
        </div>

        <nav
          aria-label={colophon.aboutLabel}
          className="flex flex-wrap items-center gap-x-4 gap-y-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-muted)]"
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
