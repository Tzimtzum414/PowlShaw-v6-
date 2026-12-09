"use client";

import Link from "next/link";
import type { SalonPortalViewDto } from "@powlshaw/contracts";
import { WorkHoverPreviewScope } from "@/components/editorial/WorkHoverPreview";
import { EmptyState, RouteHeadingFocus } from "@/components/primitives";
import { SalonHtmlProse } from "@/components/salon/SalonHtmlProse";
import { SalonWorkMicroCard } from "@/components/salon/SalonWorkMicroCard";
import { formatSiteCopy, P6_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface SalonPortalClientProps {
  readonly view: SalonPortalViewDto;
}

/**
 * `/salon` 12-Col Dual-Cabin Portal (`08 §3.1`, `D68`, `D71`):
 * - Shared four-paper ground (`--bg-page`), both cabins elevated on pure white (`--bg-sheet`), ZERO green background fills.
 * - Left 5 cols: `◇ NOTES` (`1px dashed` celadon top rule + left vertical celadon silk hairline + Kai/Fangsong notes).
 * - Right 7 cols: `THREADS` (`2px solid` celadon top bar + numbered catalog + vermilion single-work micro-card + anthology hint).
 */
export function SalonPortalClient({ view }: Readonly<SalonPortalClientProps>) {
  const salonCopy = SITE_COPY.pages.salon;
  const emptyCopy = SITE_COPY.empty;
  const p6 = P6_UI_COPY.salon;

  return (
    <WorkHoverPreviewScope>
      <div data-zone="salon" className="flex flex-col gap-7">
        <RouteHeadingFocus targetId="salon-portal-heading" />

        <header className="border-b border-[var(--border-hair)] pb-5">
          <p className="m-0 mb-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--zone-accent-ink)]">
            {salonCopy.eyebrow}
          </p>
          <h1
            id="salon-portal-heading"
            tabIndex={-1}
            className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.7rem,3vw,2.25rem)] leading-[1.28] font-normal tracking-[0.04em] text-[var(--ink-primary)] outline-none"
          >
            {salonCopy.title}
          </h1>
          <p className="mt-2.5 mb-0 max-w-[44rem] font-[family-name:var(--font-body-serif)] text-[0.95rem] leading-[1.84] text-[var(--ink-secondary)]">
            {salonCopy.lead}
          </p>
        </header>

        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
          {/* LEFT 5 COLS: NOTES (`1px dashed` celadon top rule + vertical celadon silk) */}
          <section
            aria-labelledby="salon-notes-cabin-heading"
            className="border border-[var(--border-hair)] border-t border-t-[var(--zone-accent)] [border-top-style:dashed] bg-[var(--bg-sheet)] px-5 py-6 sm:px-6 lg:col-span-5"
          >
            <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border-hair)] pb-3">
              <h2
                id="salon-notes-cabin-heading"
                className="m-0 flex items-center gap-2 font-[family-name:var(--font-mono)] text-[13px] font-medium tracking-[0.16em] text-[var(--zone-accent-ink)]"
              >
                <span aria-hidden="true">◇</span>
                <span>{salonCopy.notesHeading}</span>
              </h2>
              <Link
                href="/salon/notes"
                className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--zone-accent-ink)] hover:underline"
              >
                {p6.allLinkLabel}
              </Link>
            </div>

            {view.latestNotes.length === 0 ? (
              <div className="mt-5">
                <EmptyState message={emptyCopy.salonNotes} />
              </div>
            ) : (
              <ol className="relative m-0 mt-5 list-none space-y-5 border-l border-[color-mix(in_oklab,var(--zone-accent)_30%,transparent)] pl-4">
                {view.latestNotes.map((item) => (
                  <li key={item.postRef} className="relative">
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 -left-[1.35rem] bg-[var(--bg-sheet)] px-0.5 text-[11px] leading-none text-[var(--zone-accent-ink)]"
                    >
                      ◇
                    </span>
                    <div className="flex flex-wrap items-baseline gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                      <span className="text-[var(--ink-primary)]">{item.post.displayName}</span>
                      <span className="font-[family-name:var(--font-mono)] tabular-nums">
                        {item.post.postedOn}
                      </span>
                      {item.visibility === "members_only" ? (
                        <span className="text-[var(--zone-accent-ink)]">{p6.membersOnlyBadge}</span>
                      ) : null}
                    </div>
                    {item.post.bodyHtml ? (
                      <SalonHtmlProse
                        html={item.post.bodyHtml}
                        className="ps-prose mt-1.5 font-[family-name:var(--font-marginalia)] text-[0.94rem] leading-[1.82] text-[var(--ink-primary)] [&_p]:my-1"
                      />
                    ) : null}
                    {item.post.referencedWorks.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                        {item.post.referencedWorks.map((work) => (
                          <Link
                            key={work.slug}
                            href={`/works/${encodeURIComponent(work.slug)}`}
                            className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--accent-vermilion-ink)] no-underline hover:underline"
                          >
                            {salonCopy.workMentionPrefix} 《{work.title}》
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}

            <div className="mt-6 border-t border-[var(--border-hair)] pt-4">
              <Link
                href="/salon/notes"
                className="inline-flex min-h-[38px] items-center border border-dashed border-[var(--zone-accent)] px-4 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--zone-accent-ink)] no-underline transition-colors duration-[140ms] hover:bg-[var(--bg-whisper)] [@media(pointer:coarse)]:min-h-[44px]"
              >
                {salonCopy.enterNotesAction}
              </Link>
            </div>
          </section>

          {/* RIGHT 7 COLS: THREADS (`2px solid` celadon top bar + numbered catalog) */}
          <section
            aria-labelledby="salon-threads-cabin-heading"
            className="border border-[var(--border-hair)] border-t-2 border-t-[var(--zone-accent)] bg-[var(--bg-sheet)] px-5 py-6 sm:px-7 lg:col-span-7"
          >
            <div className="flex items-baseline justify-between gap-3 border-b border-[var(--border-hair)] pb-3">
              <h2
                id="salon-threads-cabin-heading"
                className="m-0 font-[family-name:var(--font-mono)] text-[13px] font-medium tracking-[0.16em] text-[var(--zone-accent-ink)]"
              >
                {salonCopy.threadsHeading}
              </h2>
              <Link
                href="/salon/threads"
                className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--zone-accent-ink)] hover:underline"
              >
                {p6.allLinkLabel}
              </Link>
            </div>

            {view.latestThreads.length === 0 ? (
              <div className="mt-5">
                <EmptyState message={emptyCopy.salonThreads} />
              </div>
            ) : (
              <ol className="m-0 mt-2 list-none divide-y divide-[var(--border-hair)] p-0">
                {view.latestThreads.map((item, idx) => {
                  const numeral = String(idx + 1).padStart(2, "0");
                  const singleCard =
                    item.post.referencedWorks.length === 1
                      ? (item.post.referencedWorks[0] ?? null)
                      : null;
                  return (
                    <li key={item.postRef} className="py-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
                          <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--zone-accent-ink)] tabular-nums">
                            {numeral}
                          </span>
                          {item.post.isPinned ? (
                            <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--zone-accent-ink)]">
                              〔{salonCopy.pinnedBadge}〕
                            </span>
                          ) : null}
                          <Link
                            href={`/salon/threads/${encodeURIComponent(item.postRef)}`}
                            className="font-[family-name:var(--font-display-serif)] text-[1.06rem] tracking-[0.02em] text-[var(--ink-primary)] no-underline hover:text-[var(--zone-accent-ink)]"
                          >
                            {item.post.title || salonCopy.threadsHeading}
                          </Link>
                        </div>
                        <div className="flex shrink-0 items-baseline gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
                          <span>{item.post.displayName}</span>
                          <span>
                            {formatSiteCopy(p6.repliesCountTemplate, {
                              count: item.post.repliesCount,
                            })}
                          </span>
                        </div>
                      </div>

                      {singleCard ? (
                        <div className="mt-2.5 pl-[1.95rem]">
                          <SalonWorkMicroCard card={singleCard} compact />
                        </div>
                      ) : null}

                      {item.hasAnthologyBundle ? (
                        <p className="mt-2 mb-0 pl-[1.95rem] font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--accent-vermilion-ink)]">
                          {formatSiteCopy(p6.anthologyHintTemplate, {
                            count: item.post.referencedWorks.length,
                          })}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}

            <div className="mt-5 border-t border-[var(--border-hair)] pt-4">
              <Link
                href="/salon/threads"
                className="inline-flex min-h-[38px] items-center border border-[var(--zone-accent)] px-4 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--zone-accent-ink)] no-underline transition-colors duration-[140ms] hover:bg-[var(--bg-whisper)] [@media(pointer:coarse)]:min-h-[44px]"
              >
                {salonCopy.enterThreadsAction}
              </Link>
            </div>
          </section>
        </div>
      </div>
    </WorkHoverPreviewScope>
  );
}
