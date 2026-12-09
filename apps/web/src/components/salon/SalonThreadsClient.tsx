"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SalonThreadsSmartFilter, SalonThreadsViewDto } from "@powlshaw/contracts";
import type { ViewerAuthorOption } from "@/app/(editorial)/reading/_data";
import { WorkHoverPreviewScope } from "@/components/editorial/WorkHoverPreview";
import { EmptyState, RouteHeadingFocus } from "@/components/primitives";
import { SalonComposer } from "@/components/salon/SalonComposer";
import { SalonWorkMicroCard } from "@/components/salon/SalonWorkMicroCard";
import { formatSiteCopy, P6_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface SalonThreadsClientProps {
  readonly view: SalonThreadsViewDto;
  readonly isLoggedIn: boolean;
  readonly ownAuthors: readonly ViewerAuthorOption[];
}

function buildThreadsHref(
  filter: SalonThreadsSmartFilter,
  sort: "activity" | "created",
  cursor?: string | null,
): string {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (sort !== "activity") params.set("sort", sort);
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return qs ? `/salon/threads?${qs}` : "/salon/threads";
}

/**
 * `/salon/threads` Catalog with Smart Underline Filters & Celadon 2px Top Bar (`08 §3.3`).
 */
export function SalonThreadsClient({
  view,
  isLoggedIn,
  ownAuthors,
}: Readonly<SalonThreadsClientProps>) {
  const router = useRouter();
  const salonCopy = SITE_COPY.pages.salon;
  const emptyCopy = SITE_COPY.empty;
  const p6 = P6_UI_COPY.salon;

  const [composerOpen, setComposerOpen] = useState(false);

  const filterTabs: readonly { readonly key: SalonThreadsSmartFilter; readonly label: string }[] = [
    { key: "all", label: salonCopy.filterAll },
    { key: "single_work", label: salonCopy.filterSingleWork },
    { key: "anthology", label: salonCopy.filterAnthology },
    { key: "free", label: salonCopy.filterFree },
  ];

  const isTrulyEmpty = view.items.length === 0 && view.smartFilter === "all" && !view.nextCursor;

  const proposalBadgeLabel = (status: "open" | "adopted" | "archived" | null): string | null => {
    if (status === "open") return salonCopy.proposalOpenBadge;
    if (status === "adopted") return salonCopy.proposalAdoptedBadge;
    if (status === "archived") return salonCopy.proposalArchivedBadge;
    return null;
  };

  return (
    <WorkHoverPreviewScope>
      <div data-zone="salon" className="flex flex-col gap-6">
        <RouteHeadingFocus targetId="salon-threads-heading" />

        <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border-hair)] pb-4">
          <Link
            href="/salon"
            className="inline-flex min-h-[36px] items-center font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--zone-accent-ink)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
          >
            {salonCopy.backToPortal}
          </Link>
          <h1
            id="salon-threads-heading"
            tabIndex={-1}
            className="m-0 font-[family-name:var(--font-mono)] text-[1rem] font-medium tracking-[0.18em] text-[var(--zone-accent-ink)] outline-none"
          >
            {salonCopy.threadsHeading}
          </h1>
          <button
            type="button"
            onClick={() => setComposerOpen((prev) => !prev)}
            className="inline-flex min-h-[36px] cursor-pointer items-center border border-[var(--zone-accent)] bg-transparent px-4 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--zone-accent-ink)] transition-colors duration-[140ms] hover:bg-[var(--bg-whisper)] [@media(pointer:coarse)]:min-h-[44px]"
          >
            {composerOpen ? p6.cancelAction : salonCopy.newThreadAction}
          </button>
        </header>

        {composerOpen ? (
          <SalonComposer
            channel="threads"
            isLoggedIn={isLoggedIn}
            ownAuthors={ownAuthors}
            onCancel={() => setComposerOpen(false)}
            onSuccess={(postRef) => {
              setComposerOpen(false);
              router.push(`/salon/threads/${encodeURIComponent(postRef)}`);
            }}
          />
        ) : null}

        <section
          aria-label={salonCopy.threadsHeading}
          className="border border-[var(--border-hair)] border-t-2 border-t-[var(--zone-accent)] bg-[var(--bg-sheet)] px-5 py-6 sm:px-8"
        >
          {/* Hide redundant filter bar when catalog is completely empty (`08 §3.3`, `refactoring-ui §8.4`) */}
          {!isTrulyEmpty ? (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hair)] pb-3">
              <nav
                aria-label={salonCopy.threadsHeading}
                className="flex flex-wrap items-center gap-5"
              >
                {filterTabs.map((tab) => {
                  const active = view.smartFilter === tab.key;
                  return (
                    <Link
                      key={tab.key}
                      href={buildThreadsHref(tab.key, view.sort)}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex min-h-[36px] items-center border-b-2 font-[family-name:var(--font-ui)] text-[12.5px] font-medium no-underline transition-colors duration-[120ms] [@media(pointer:coarse)]:min-h-[44px] ${
                        active
                          ? "border-[var(--zone-accent)] text-[var(--zone-accent-ink)]"
                          : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {tab.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="flex items-center gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium">
                <Link
                  href={buildThreadsHref(view.smartFilter, "activity")}
                  className={`no-underline ${
                    view.sort === "activity"
                      ? "text-[var(--zone-accent-ink)] underline underline-offset-[0.24em]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {salonCopy.sortByActivity}
                </Link>
                <span aria-hidden="true" className="text-[var(--border-control)]">
                  /
                </span>
                <Link
                  href={buildThreadsHref(view.smartFilter, "created")}
                  className={`no-underline ${
                    view.sort === "created"
                      ? "text-[var(--zone-accent-ink)] underline underline-offset-[0.24em]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {salonCopy.sortByCreated}
                </Link>
              </div>
            </div>
          ) : null}

          {view.items.length === 0 ? (
            <EmptyState message={emptyCopy.salonThreads} />
          ) : (
            <ol className="m-0 list-none divide-y divide-[var(--border-hair)] p-0">
              {view.items.map((item, idx) => {
                const numeral = String(idx + 1).padStart(2, "0");
                const singleCard =
                  item.post.referencedWorks.length === 1
                    ? (item.post.referencedWorks[0] ?? null)
                    : null;
                return (
                  <li key={item.postRef} className="py-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-2.5">
                        <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--zone-accent-ink)] tabular-nums">
                          {numeral}
                        </span>
                        {item.post.isPinned ? (
                          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--zone-accent-ink)]">
                            〔{salonCopy.pinnedBadge}〕
                          </span>
                        ) : null}
                        {item.visibility === "members_only" ? (
                          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                            〔{p6.membersOnlyBadge}〕
                          </span>
                        ) : null}
                        {item.post.proposalStatus ? (
                          <span className="border border-[var(--border-control)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] leading-none font-medium text-[var(--ink-secondary)]">
                            {proposalBadgeLabel(item.post.proposalStatus)}
                          </span>
                        ) : null}
                        <Link
                          href={`/salon/threads/${encodeURIComponent(item.postRef)}`}
                          className="font-[family-name:var(--font-display-serif)] text-[1.08rem] tracking-[0.02em] text-[var(--ink-primary)] no-underline hover:text-[var(--zone-accent-ink)]"
                        >
                          {item.post.title || salonCopy.threadsHeading}
                        </Link>
                      </div>

                      <div className="flex shrink-0 items-baseline gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)] tabular-nums">
                        <span>{item.post.displayName}</span>
                        <span className="font-[family-name:var(--font-mono)]">
                          {item.post.postedOn}
                        </span>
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

          {view.nextCursor ? (
            <div className="mt-6 border-t border-[var(--border-hair)] pt-4">
              <Link
                href={buildThreadsHref(view.smartFilter, view.sort, view.nextCursor)}
                className="inline-flex min-h-[36px] items-center border border-[var(--border-control)] px-4 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline hover:border-[var(--zone-accent)] hover:text-[var(--zone-accent-ink)] [@media(pointer:coarse)]:min-h-[44px]"
              >
                {p6.loadMoreAction}
              </Link>
            </div>
          ) : null}
        </section>
      </div>
    </WorkHoverPreviewScope>
  );
}
