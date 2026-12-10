import type { Metadata } from "next";
import Link from "next/link";
import { loadReviewsOverviewData } from "@/app/(editorial)/reviews/_data";
import { EmptyState, RouteHeadingFocus, SectionRule } from "@/components/primitives";
import { formatSiteCopy, P4_UI_COPY } from "@/config/site-copy";
import { getResolvedSiteCopyCached } from "@/lib/ui/site-copy-server";
import type { ReviewsIndexItem } from "@/server/reviews/queries";

export const instant = false;

const EDITION_NUMERALS = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"] as const;

/** Does the title already name the edition carried by the badge (Arabic or Chinese numeral)? */
function titleNamesEdition(title: string, displayCode: string): boolean {
  const match = /^第(.+?)届/.exec(displayCode);
  if (!match) return false;
  const chinese = match[1] ?? "";
  const index = EDITION_NUMERALS.indexOf(chinese as (typeof EDITION_NUMERALS)[number]);
  const arabic = index >= 0 ? index + 1 : Number(chinese);
  if (!Number.isFinite(arabic)) return false;
  return (
    title.includes(`第${arabic}届`) ||
    (chinese.length > 0 && title.includes(`第${chinese}届`))
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const copy = await getResolvedSiteCopyCached();
  return {
    title: copy.pages.reviews.overviewTitle,
    description: copy.pages.reviews.overviewLead,
    robots: { index: false, follow: false },
  };
}

function ReviewsCatalogList({ items }: Readonly<{ items: readonly ReviewsIndexItem[] }>) {
  return (
    <ol className="m-0 flex list-none flex-col divide-y divide-[var(--border-hair)] p-0">
      {items.map((item) => (
        <li key={item.eventSlug}>
          <Link
            href={item.href}
            className="ps-work-row group relative flex min-h-[54px] flex-col justify-between gap-2 px-3 py-3 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--bg-whisper)] sm:flex-row sm:items-baseline sm:gap-4"
          >
            <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
              {item.displayCode && !titleNamesEdition(item.eventTitle, item.displayCode) ? (
                <span className="shrink-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--accent-vermilion-ink)]">
                  {item.displayCode}
                </span>
              ) : null}
              <span className="ps-work-row-title font-[family-name:var(--font-display-serif)] text-[1.06rem] tracking-[0.02em] text-[var(--ink-primary)]">
                {item.eventTitle}
              </span>
            </div>

            <div className="flex shrink-0 flex-wrap items-baseline gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
              <span>
                {formatSiteCopy(P4_UI_COPY.reviews.overviewMetaTemplate, {
                  works: item.workCount,
                  reviews: item.reviewCount,
                  longCount: item.longReviewCount,
                })}
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/**
 * Independent First-Class Reviews Overview (`/reviews`, `06 §3.1`, `06 §6`, `D74`).
 * Strictly `noindex, nofollow`; groups events into `正赛评议` and `活动评议` on elevated pure-white sheets.
 */
export default async function ReviewsOverviewPage() {
  const [siteCopy, overview] = await Promise.all([
    getResolvedSiteCopyCached(),
    loadReviewsOverviewData(),
  ]);
  const copy = siteCopy.pages.reviews;

  const isEmpty = overview.mainEvents.length === 0 && overview.specialEvents.length === 0;
  // Reverse chronological so latest editions appear first (`06 §3.1`)
  const mainEventsDesc = [...overview.mainEvents].reverse();
  const specialEventsDesc = [...overview.specialEvents].reverse();

  return (
    <div
      data-zone="core"
      className="mx-auto w-full max-w-[960px] border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-5 py-7 sm:px-9 sm:py-10"
    >
      <RouteHeadingFocus targetId="reviews-overview-heading" />

      <header className="border-b border-[var(--border-hair)] pb-6">
        <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--accent-vermilion-ink)]">
          {copy.eyebrow}
        </p>
        <h1
          id="reviews-overview-heading"
          tabIndex={-1}
          className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.7rem,3vw,2.25rem)] leading-[1.28] font-normal tracking-[0.04em] text-[var(--ink-primary)] outline-none"
        >
          {copy.overviewTitle}
        </h1>
        <p className="mt-3 mb-0 max-w-[42rem] font-[family-name:var(--font-body-serif)] text-[0.95rem] leading-[1.84] text-[var(--ink-secondary)]">
          {copy.overviewLead}
        </p>
      </header>

      {isEmpty ? (
        <div className="mt-8">
          <EmptyState message={siteCopy.empty.reviewsOverview} />
        </div>
      ) : (
        <div className="mt-8 flex flex-col gap-10">
          {mainEventsDesc.length > 0 ? (
            <section aria-label={copy.groupMainEvents}>
              <SectionRule eyebrow={copy.groupMainEvents} spacingTop="none" className="mb-3" />
              <ReviewsCatalogList items={mainEventsDesc} />
            </section>
          ) : null}

          {specialEventsDesc.length > 0 ? (
            <section aria-label={copy.groupSpecialEvents}>
              <SectionRule eyebrow={copy.groupSpecialEvents} spacingTop="none" className="mb-3" />
              <ReviewsCatalogList items={specialEventsDesc} />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
