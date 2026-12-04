import type { Metadata } from "next";
import Link from "next/link";
import { formatSiteCopy, SITE_COPY, SPECIMEN_COPY } from "@/config/site-copy";
import { EditionNumeral } from "@/components/primitives/EditionNumeral";
import { Etching } from "@/components/primitives/Etching";
import { SectionRule } from "@/components/primitives/SectionRule";

export const metadata: Metadata = {
  title: SITE_COPY.chrome.nav.powlshaw,
  description: SITE_COPY.chrome.siteDescription,
  robots: { index: true, follow: true },
};

export default function HomePage() {
  const { home } = SITE_COPY.pages;

  return (
    <div className="flex flex-col">
      {/* Typographic Issue Cover (`02 §R0, §R5`, `09 §3.1`: `min-height: clamp(420px, 62vh, 640px)`) */}
      <section className="flex min-h-[clamp(420px,62vh,640px)] flex-col justify-between pb-[var(--spacing-1)]">
        <div className="flex items-start justify-between gap-6">
          <div>
            <p className="m-0 mb-[var(--spacing-h)] font-[family-name:var(--font-ui)] text-[0.8rem] tracking-[0.14em] text-[var(--ink-muted)]">
              {home.offseasonEyebrow}
            </p>
            <EditionNumeral variant="hero" tone="ink">
              2017
            </EditionNumeral>
          </div>

          <Etching name="armillary" size="hero" tone="secondary" />
        </div>

        <div className="my-[var(--spacing-1)] max-w-[38rem]">
          <h1
            tabIndex={-1}
            className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.65rem,2.8vw,2.1rem)] font-normal tracking-[0.03em] text-[var(--ink-primary)] outline-none"
          >
            {home.offseasonTitle}
          </h1>
          <p className="mt-[var(--spacing-h)] mb-0 text-[var(--ink-secondary)]">
            {home.offseasonLead}
          </p>
          <div className="mt-[var(--spacing-1)] flex flex-wrap items-center gap-4 font-[family-name:var(--font-ui)] text-[0.82rem]">
            <Link
              href="/specimen"
              className="inline-flex min-h-[44px] items-center border border-[var(--ink-primary)] px-4 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--ink-primary)] hover:text-[var(--bg-editorial)]"
            >
              {SPECIMEN_COPY.pageTitle} →
            </Link>
            <Link
              href="/specimen-book"
              className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
            >
              [ {SPECIMEN_COPY.bookWorkbench.pageTitle} ]
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-3 border-t border-[var(--border-hair)] pt-3">
          <span className="font-[family-name:var(--font-ui)] text-[0.76rem] tracking-[0.12em] text-[var(--ink-muted)]">
            {home.clockLabel}
          </span>
          <p className="m-0 font-[family-name:var(--font-marginalia)] text-[0.9rem] text-[var(--ink-secondary)]">
            「{home.clockFallbackQuote}」
          </p>
        </div>
      </section>

      {/* Bottom edge naturally exposes the 2px L1 SectionRule of "近期新作" (`02 §R0`) */}
      <SectionRule
        eyebrow={home.recentWorksEyebrow}
        spacingTop="none"
        trailing={
          <Link
            href="/archive"
            className="text-[var(--ink-secondary)] no-underline hover:underline"
          >
            {home.viewAllWorksLink}
          </Link>
        }
      />
      <div className="mt-[var(--spacing-1)] grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-muted)] lg:col-span-3">
          {formatSiteCopy(SITE_COPY.chrome.eyebrow.offseasonTemplate, { count: 0 })}
        </div>
        <div className="font-[family-name:var(--font-marginalia)] text-[0.92rem] text-[var(--ink-muted)] lg:col-span-9">
          {SITE_COPY.empty.homeRecentWorks}
        </div>
      </div>
    </div>
  );
}
