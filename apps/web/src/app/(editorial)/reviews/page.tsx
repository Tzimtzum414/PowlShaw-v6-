import type { Metadata } from "next";
import Link from "next/link";
import { loadReviewsOverviewData } from "@/app/(editorial)/reviews/_data";
import { BreadcrumbBar } from "@/components/editorial/BreadcrumbBar";
import { ArictiaButton, EmptyState, RouteHeadingFocus } from "@/components/primitives";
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
  const copy = (await getResolvedSiteCopyCached()).pages.reviews;
  return {
    title: copy.overviewTitle,
    description: copy.overviewLead,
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
            className="ps-work-row group relative flex min-h-[56px] flex-col justify-between gap-2 px-4 py-3 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--bg-whisper)] sm:flex-row sm:items-baseline sm:gap-4"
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
                })}
              </span>
              <span aria-hidden="true" className="text-[var(--border-control)]">
                →
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function ArchiveGroup({
  title,
  items,
}: Readonly<{ title: string; items: readonly ReviewsIndexItem[] }>) {
  if (items.length === 0) return null;
  return (
    <section className="border border-[var(--border-hair)] bg-[var(--bg-sheet)]">
      <div className="border-b border-[var(--border-hair)] bg-[var(--bg-panel)] px-4 py-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.1em] text-[var(--ink-muted)]">
        {title}
      </div>
      <ReviewsCatalogList items={items} />
    </section>
  );
}

/**
 * Independent reviews overview (`/reviews`, `06 §3.1`, `06 §6`, `D74`).
 * Strictly `noindex, nofollow`; anchors for the header hover menu (`当期评议` / `往届评议`).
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
  const featured = mainEventsDesc[0] ?? specialEventsDesc[0] ?? null;
  const pastMain = mainEventsDesc.slice(mainEventsDesc.length > 0 ? 1 : 0);
  const pastSpecial = mainEventsDesc.length > 0 ? specialEventsDesc : specialEventsDesc.slice(1);
  const hasPast = pastMain.length > 0 || pastSpecial.length > 0;

  return (
    <div data-zone="core" className="flex w-full flex-col gap-6">
      <RouteHeadingFocus targetId="reviews-overview-heading" />

      <BreadcrumbBar items={[{ label: "首页", href: "/home" }, { label: "评议" }]} />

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
        <EmptyState message={siteCopy.empty.reviewsOverview} />
      ) : (
        <div className="flex flex-col gap-10">
          {featured ? (
            <section
              id="current-reviews"
              aria-label={P4_UI_COPY.reviews.currentReviewsLabel}
              className="scroll-mt-[calc(var(--shell-total-h)+1.5rem)]"
            >
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border-hair)] pb-2">
                <h2 className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
                  {P4_UI_COPY.reviews.currentReviewsLabel}
                </h2>
                {hasPast ? (
                  <Link
                    href="#past-reviews"
                    className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline"
                  >
                    {P4_UI_COPY.reviews.pastReviewsLabel} ↓
                  </Link>
                ) : null}
              </div>

              <article className="flex flex-col gap-4 border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-5 py-6 shadow-[var(--shadow-sheet-subtle)] transition-colors duration-[140ms] hover:border-[var(--border-subtle-strong)] sm:px-7">
                <div className="flex flex-col gap-2">
                  <p
                    lang="en"
                    className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--accent-vermilion-ink)]"
                  >
                    PAWLSHAWL
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <h3 className="m-0 min-w-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.25rem,2.4vw,1.6rem)] leading-[1.35] font-normal text-[var(--ink-primary)]">
                      <Link
                        href={featured.href}
                        className="text-inherit no-underline transition-colors duration-[140ms] hover:text-[var(--accent-vermilion-ink)]"
                      >
                        {featured.eventTitle}
                      </Link>
                    </h3>
                    <ArictiaButton
                      href={featured.href}
                      tone="zone"
                      leadingGlyph="✥"
                      className="shrink-0"
                    >
                      进入评议 →
                    </ArictiaButton>
                  </div>
                </div>
                <p className="m-0 flex flex-wrap items-baseline gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
                  {formatSiteCopy(P4_UI_COPY.reviews.overviewMetaTemplate, {
                    works: featured.workCount,
                    reviews: featured.reviewCount,
                  })}
                </p>
              </article>
            </section>
          ) : null}

          {hasPast ? (
            <section
              id="past-reviews"
              aria-label={P4_UI_COPY.reviews.pastReviewsLabel}
              className="flex scroll-mt-[calc(var(--shell-total-h)+1.5rem)] flex-col gap-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border-hair)] pb-2">
                <h2 className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
                  {P4_UI_COPY.reviews.pastReviewsLabel}
                </h2>
                {featured ? (
                  <Link
                    href="#current-reviews"
                    className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline"
                  >
                    {P4_UI_COPY.reviews.currentReviewsLabel} ↑
                  </Link>
                ) : null}
              </div>

              <ArchiveGroup title={copy.groupMainEvents} items={pastMain} />
              <ArchiveGroup title={copy.groupSpecialEvents} items={pastSpecial} />
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
