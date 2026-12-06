import Link from "next/link";
import { SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";

export interface ColophonProps {
  publishedWorks?: number;
  totalWords?: number;
  className?: string;
}

/**
 * V6 Publication Colophon (`09 §2.2`, `D69`, `D70`):
 * - `32px` vermilion A1b bird seal with `½ --lh` clear safety zone
 * - Founding year `EST. 2017` (zero statistics per D69)
 * - Links: RSS, `关于破晓` (`/about`), `[ 返扉页 ]` (`/`).
 */
export function Colophon({ className = "" }: Readonly<ColophonProps>) {
  const { colophon } = SITE_COPY.chrome;

  return (
    <footer
      className={`border-t border-[var(--border-hair)] bg-[var(--bg-page)] py-[var(--spacing-2)] ${className}`.trim()}
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-[var(--spacing-1)] px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-[var(--spacing-1)]">
          <div className="p-[var(--spacing-h)]">
            <BrandMark variant="vermilion" size={32} interactiveHover={false} />
          </div>
          <div className="flex flex-col gap-1 pt-1">
            <p className="m-0 font-[family-name:var(--font-display-serif)] text-[0.94rem] tracking-[0.04em] text-[var(--ink-primary)]">
              破晓写作组 ·{" "}
              <span className="font-[family-name:var(--font-mono)] text-[0.8rem] text-[var(--ink-muted)]">
                EST. 2017
              </span>
            </p>
            <p className="m-0 font-[family-name:var(--font-marginalia)] text-[0.84rem] text-[var(--ink-secondary)]">
              {colophon.acknowledgementNote}
            </p>
            <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              当代东亚独立文学季刊与十年虚构档案馆
            </p>
          </div>
        </div>

        <nav
          aria-label="出版奥付导航"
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
            [ 关于破晓 ]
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
