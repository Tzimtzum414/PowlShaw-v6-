"use client";

/**
 * Unified Dual-Mode Review Workspace (`/reviews/[eventSlug]`, `06 §3.1`, `D71`, `D72`, `D74`, `D75`):
 * - Desktop `>= 1024px` defaults to Mode 1 (2D Catenary Red Silk Canvas); `< 1024px` defaults to Mode 2 (Frameless Magazine Book Reader).
 * - Guest DOM strictly renders ZERO write-review CTA buttons and ZERO blank spacer (`viewerState === null`).
 * - Member-only `ArictiaButton` `写评议` expands `ReviewComposerPanel` in-place above the main content.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReviewEntryViewDto, ReviewWorkGroupDto, SiteCopyCatalog } from "@powlshaw/contracts";
import type { ReviewEventPageBundle } from "@/app/(editorial)/reviews/_data";
import {
  loadMoreReviewGroupsAction,
  revealPeerReviewsAction,
} from "@/app/(editorial)/reviews/[eventSlug]/actions";
import { WashiAskbox } from "@/components/askbox/WashiAskbox";
import { BreadcrumbBar } from "@/components/editorial/BreadcrumbBar";
import { ArictiaButton, EmptyState, Icon, IndexTab } from "@/components/primitives";
import { ReviewBookReader } from "@/components/reviews/ReviewBookReader";
import {
  ReviewComposerPanel,
  type ComposerEditingSeed,
  type ComposerWorkOption,
} from "@/components/reviews/ReviewComposerPanel";
import { ReviewSilkCanvas } from "@/components/reviews/ReviewSilkCanvas";
import { SITE_COPY } from "@/config/site-copy";
import type { ReviewDraftCitation } from "@/lib/ui/review-draft-idb";

export interface ReviewWorkspaceClientProps {
  readonly initialBundle: ReviewEventPageBundle;
  readonly initialWorkSlug?: string | undefined;
  readonly siteCopy?: SiteCopyCatalog;
}

type ReviewMode = "silk" | "reader";

function subscribeDesktop(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(min-width: 1024px)").matches;
}

export function ReviewWorkspaceClient({
  initialBundle,
  initialWorkSlug,
  siteCopy = SITE_COPY,
}: Readonly<ReviewWorkspaceClientProps>) {
  const router = useRouter();
  const revCopy = siteCopy.pages.reviews;
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => true);

  const [revealedView, setRevealedView] = useState<typeof initialBundle.view | null>(null);
  const [extraGroups, setExtraGroups] = useState<readonly ReviewWorkGroupDto[]>([]);
  const [totalWorksOverride, setTotalWorksOverride] = useState<number | null>(null);
  const [hasMoreOverride, setHasMoreOverride] = useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [peersRevealed, setPeersRevealed] = useState(false);
  const [revealingPeers, setRevealingPeers] = useState(false);

  const [manualMode, setManualMode] = useState<ReviewMode | null>(
    initialWorkSlug ? "reader" : null,
  );
  const [selectedWorkSlug, setSelectedWorkSlug] = useState<string | null>(() => {
    if (initialWorkSlug) return initialWorkSlug;
    const first = initialBundle.view.workGroups.find((g) => g.work.kind === "work");
    return first?.work.kind === "work" ? first.work.workSlug : null;
  });

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingSeed, setEditingSeed] = useState<ComposerEditingSeed | null>(null);
  const [pendingCitations, setPendingCitations] = useState<readonly ReviewDraftCitation[]>([]);
  const [localReviewedSlugs, setLocalReviewedSlugs] = useState<readonly string[]>([]);

  const view = revealedView ?? initialBundle.view;
  const workGroups = useMemo(() => {
    if (extraGroups.length === 0) return view.workGroups;
    const existingKeys = new Set(view.workGroups.map((g) => g.groupKey));
    const merged = [...view.workGroups];
    for (const g of extraGroups) {
      if (!existingKeys.has(g.groupKey)) merged.push(g);
    }
    return merged;
  }, [extraGroups, view.workGroups]);
  const totalWorksInTrack = totalWorksOverride ?? initialBundle.totalWorksInTrack;
  const hasMoreGroups = hasMoreOverride ?? totalWorksInTrack > workGroups.length;
  const reviewedWorkSlugs = useMemo(
    () => Array.from(new Set([...initialBundle.viewerReviewedWorkSlugs, ...localReviewedSlugs])),
    [initialBundle.viewerReviewedWorkSlugs, localReviewedSlugs],
  );

  const activeMode: ReviewMode = manualMode ?? (isDesktop ? "silk" : "reader");
  const activeTrack = view.tracks.find((t) => t.slug === view.activeTrackSlug) ?? view.tracks[0];
  const isTeaRoomTrack = Boolean(activeTrack?.isTeaRoom);

  const workOptions: readonly ComposerWorkOption[] = useMemo(() => {
    const opts: ComposerWorkOption[] = [];
    for (const g of workGroups) {
      if (g.work.kind === "work") {
        opts.push({
          slug: g.work.workSlug,
          title: g.work.title,
          indexLabel: g.work.indexLabel,
        });
      }
    }
    return opts;
  }, [workGroups]);

  const totalReviewCount = useMemo(
    () =>
      workGroups.reduce(
        (sum, g) => sum + (g.work.kind === "work" ? g.work.reviewCount : 0),
        view.teaRoomReviews.length,
      ),
    [view.teaRoomReviews.length, workGroups],
  );

  const isEventCompletelyEmpty = totalReviewCount === 0;
  const canMemberWrite = Boolean(view.viewerState?.canWriteReview);

  const [focusedReviewRef, setFocusedReviewRef] = useState<string | null>(null);
  const [matrixOpen, setMatrixOpen] = useState(false);

  const handleSelectWorkSlug = (workSlug: string) => {
    setSelectedWorkSlug(workSlug);
    setFocusedReviewRef(null);
  };

  const handleSelectReview = (workSlug: string, reviewRef: string) => {
    setSelectedWorkSlug(workSlug);
    setFocusedReviewRef(reviewRef);
    setManualMode("reader");
    setMatrixOpen(false);
  };

  const handleLoadMore = async () => {
    if (loadingMore || !hasMoreGroups) return;
    setLoadingMore(true);
    try {
      const res = await loadMoreReviewGroupsAction({
        eventSlug: view.event.slug,
        trackSlug: view.activeTrackSlug,
        offset: workGroups.length,
        revealFolded: peersRevealed,
      });
      if (res.ok) {
        setExtraGroups((prev) => {
          const existingKeys = new Set(prev.map((g) => g.groupKey));
          const merged = [...prev];
          for (const g of res.data.groups) {
            if (!existingKeys.has(g.groupKey)) merged.push(g);
          }
          return merged;
        });
        setTotalWorksOverride(res.data.totalWorks);
        setHasMoreOverride(res.data.hasMore);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRevealPeerReviews = async () => {
    if (revealingPeers) return;
    setRevealingPeers(true);
    try {
      const res = await revealPeerReviewsAction(view.event.slug, view.activeTrackSlug);
      if (res.ok) {
        setRevealedView(res.data.view);
        setExtraGroups([]);
        setHasMoreOverride(totalWorksInTrack > res.data.view.workGroups.length);
        setPeersRevealed(true);
      }
    } finally {
      setRevealingPeers(false);
    }
  };

  const handleComposerSubmitted = (submittedWorkSlug: string | null) => {
    if (submittedWorkSlug && !reviewedWorkSlugs.includes(submittedWorkSlug)) {
      setLocalReviewedSlugs((prev) => [...prev, submittedWorkSlug]);
    }
    setComposerOpen(false);
    setEditingSeed(null);
    setPendingCitations([]);
    // Unfold peer reviews immediately after submitting own review (`06 §3.1`)
    void handleRevealPeerReviews();
    router.refresh();
  };

  const handleStartEdit = (review: ReviewEntryViewDto, workSlug: string | null) => {
    const plainBody = review.bodyHtml
      .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    setEditingSeed({
      reviewRef: review.reviewRef,
      workSlug,
      judgeDisplayName: review.judgeDisplayName,
      bodyMarkdown: plainBody,
      passVote: review.passVote,
      isBoundJudge: review.isBoundJudge,
      boundAuthorSlug: review.judgeAuthorLink?.slug ?? null,
    });
    if (workSlug) setSelectedWorkSlug(workSlug);
    setComposerOpen(true);
  };

  const handleStartCite = (citation: ReviewDraftCitation, targetWorkSlug: string) => {
    setSelectedWorkSlug(targetWorkSlug);
    setPendingCitations((prev) => [...prev, citation]);
    setEditingSeed(null);
    setComposerOpen(true);
  };

  return (
    <div className="flex min-h-[68vh] flex-col gap-6">
      <BreadcrumbBar
        items={[
          { label: "首页", href: "/home" },
          { label: "评议", href: "/reviews" },
          { label: view.event.title },
        ]}
        backHref="/reviews"
      />

      {/* Top Dual-Mode Switcher + Track Switcher + Strictly Member-Only Write Review CTA */}
      <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-3 border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-4 py-3 shadow-[var(--shadow-sheet-subtle)]">
        <div className="flex flex-wrap items-center gap-4">
          {!isEventCompletelyEmpty ? (
            <div role="tablist" aria-label={revCopy.eyebrow} className="flex items-center gap-1">
              <IndexTab active={activeMode === "silk"} onClick={() => setManualMode("silk")}>
                <Icon name="layers" size={13} /> {revCopy.modeSilkCanvas}
              </IndexTab>
              <IndexTab active={activeMode === "reader"} onClick={() => setManualMode("reader")}>
                <Icon name="book-open" size={13} /> {revCopy.modeBookReader}
              </IndexTab>
            </div>
          ) : null}

          {view.tracks.length > 1 ? (
            <nav aria-label="赛道切换" className="flex flex-wrap items-center gap-1.5">
              {view.tracks.map((track) => {
                const isActive = track.slug === view.activeTrackSlug;
                return (
                  <Link
                    key={track.slug}
                    href={`/reviews/${encodeURIComponent(view.event.slug)}?track=${encodeURIComponent(track.slug)}`}
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex min-h-[44px] items-center border px-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium no-underline transition-colors duration-[140ms] lg:min-h-[38px] ${
                      isActive
                        ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)] text-[var(--accent-vermilion-ink)]"
                        : "border-[var(--border-hair)] bg-[var(--bg-sheet)] text-[var(--ink-secondary)] hover:border-[var(--border-control)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {track.name}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>

        {/* STRICTLY MEMBER-ONLY WRITE REVIEW CTA: ZERO button & ZERO blank spacer in guest DOM (`06 §3.1`, `D71`) */}
        {canMemberWrite ? (
          <ArictiaButton
            type="button"
            leadingGlyph="✥"
            onClick={() => {
              setEditingSeed(null);
              setComposerOpen((prev) => !prev);
            }}
          >
            {revCopy.writeReviewAction}
          </ArictiaButton>
        ) : null}
      </div>

      {/* Member-Only In-Place Wide Stationery Composer (slides out above content) */}
      {canMemberWrite && composerOpen && view.viewerState ? (
        <ReviewComposerPanel
          key={editingSeed?.reviewRef ?? `new:${selectedWorkSlug ?? "tea"}`}
          eventSlug={view.event.slug}
          trackSlug={view.activeTrackSlug}
          isTeaRoomTrack={isTeaRoomTrack}
          enablePassTicket={view.enablePassTicket}
          workOptions={workOptions}
          initialWorkSlug={selectedWorkSlug}
          mySelfWorkSlugs={view.viewerState.mySelfWorkSlugs}
          ownAuthors={initialBundle.viewerOwnAuthors}
          pendingCitations={pendingCitations}
          onRemoveCitation={(idx) =>
            setPendingCitations((prev) => prev.filter((_, i) => i !== idx))
          }
          editingSeed={editingSeed}
          onClose={() => {
            setComposerOpen(false);
            setEditingSeed(null);
          }}
          onSubmitted={handleComposerSubmitted}
          siteCopy={siteCopy}
        />
      ) : null}

      {/* Main Content Area: Empty State vs Silk Canvas vs Magazine Book Reader */}
      {totalReviewCount === 0 && !composerOpen ? (
        <div className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-6 py-12">
          <EmptyState
            message={siteCopy.empty.reviewsEventEmpty}
            action={
              canMemberWrite ? (
                <ArictiaButton
                  type="button"
                  leadingGlyph="✥"
                  onClick={() => {
                    setEditingSeed(null);
                    setComposerOpen(true);
                  }}
                >
                  {revCopy.writeReviewAction}
                </ArictiaButton>
              ) : undefined
            }
          />
        </div>
      ) : activeMode === "silk" ? (
        <ReviewSilkCanvas
          workGroups={workGroups}
          teaRoomReviews={view.teaRoomReviews}
          totalWorksInTrack={totalWorksInTrack}
          hasMoreGroups={hasMoreGroups}
          loadingMore={loadingMore}
          onLoadMore={() => void handleLoadMore()}
          onJumpToReaderWork={(slug) => {
            handleSelectWorkSlug(slug);
            setManualMode("reader");
          }}
          onJumpToReaderReview={handleSelectReview}
          siteCopy={siteCopy}
        />
      ) : (
        <ReviewBookReader
          eventSlug={view.event.slug}
          activeTrackSlug={view.activeTrackSlug}
          enablePassTicket={view.enablePassTicket}
          isBeforeReviewDeadline={view.isBeforeReviewDeadline}
          workGroups={workGroups}
          matrixRows={view.matrixRows}
          teaRoomReviews={view.teaRoomReviews}
          totalWorksInTrack={totalWorksInTrack}
          hasMoreGroups={hasMoreGroups}
          loadingMore={loadingMore}
          selectedWorkSlug={selectedWorkSlug}
          focusedReviewRef={focusedReviewRef}
          matrixOpen={matrixOpen}
          onMatrixOpenChange={setMatrixOpen}
          onSelectWorkSlug={handleSelectWorkSlug}
          onSelectReview={handleSelectReview}
          onLoadMore={() => void handleLoadMore()}
          viewerState={view.viewerState}
          viewerRole={initialBundle.viewerRole}
          viewerOwnAuthors={initialBundle.viewerOwnAuthors}
          viewerReviewedWorkSlugs={reviewedWorkSlugs}
          revealingPeers={revealingPeers}
          onRevealPeerReviews={() => void handleRevealPeerReviews()}
          onStartCite={handleStartCite}
          onStartEditReview={handleStartEdit}
          onRefreshAfterWrite={() => {
            void handleRevealPeerReviews();
            router.refresh();
          }}
          siteCopy={siteCopy}
        />
      )}

      {/* Event Talk Washi Askbox Anchor (`#askbox`, linked directly from `/home` & `/powlshaw`) */}
      <div className="mt-4 border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-5 py-8 sm:px-9">
        <WashiAskbox
          id="askbox"
          scopeType="event_talk"
          targetEventSlug={view.event.slug}
          targetEventTitle={view.event.title}
          workOptions={workOptions.map((w) => ({ slug: w.slug, title: w.title }))}
          publicItems={initialBundle.askboxItems}
        />
      </div>
    </div>
  );
}
