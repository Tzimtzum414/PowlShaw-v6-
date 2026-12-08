"use client";

/**
 * Refactoring UI Workflow B Constraint Brief (`06 §3.1`, `D74`, `D75`):
 * - Primary content: Frameless staggered 12-col review clusters on pure-white sheet (`--bg-sheet`), alternating semi-transparent `46px font-light` vermilion `Newsreader` work indices (`01/02/03`), heavy review `60–85` char excerpts (`15px`), optional same-serif vertical short reviews (`<= 36` chars), driven by P1-signed-off pure `<svg>` `SilkLayer`.
 * - Secondary content: Top reviewer constellation trail rail (`全览丝络` + `◇` display-name/bound-judge chips), `[ 混排短竖 / 全部横排 ]` toggle, full-review `PaperDrawer`, paginated `继续展卷` button.
 * - Tertiary content: Narrow `< 1024px` degradation to single-column cluster stream with intra-cluster silk threads.
 */

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { ReviewEntryViewDto, ReviewWorkGroupDto, SiteCopyCatalog } from "@powlshaw/contracts";
import { EmptyState, Icon, PaperDrawer } from "@/components/primitives";
import { SilkLayer, type SilkTrail } from "@/components/reviews/SilkLayer";
import { formatSiteCopy, P4_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface DisplayReviewerTrail {
  readonly trailId: string;
  readonly judgeDisplayName: string;
  readonly reviewCount: number;
}

export interface ReviewSilkCanvasProps {
  readonly workGroups: readonly ReviewWorkGroupDto[];
  readonly teaRoomReviews?: readonly ReviewEntryViewDto[];
  readonly totalWorksInTrack: number;
  readonly hasMoreGroups: boolean;
  readonly loadingMore: boolean;
  readonly onLoadMore: () => void;
  readonly onJumpToReaderWork: (workSlug: string) => void;
  readonly siteCopy?: SiteCopyCatalog;
}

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

/**
 * Groups reviews for constellation highlighting strictly on public data:
 * - Bound judges keep their opaque Core `reviewerTrailKey`;
 * - Unbound/historical free-alias reviews aggregate by normalized public `judgeDisplayName`
 *   (NEVER touches `reviewer_user_id`), enabling real cross-work red silk constellations across all 5,133 historical reviews.
 */
function resolveDisplayTrailId(review: ReviewEntryViewDto): string {
  if (review.isBoundJudge) {
    return review.reviewerTrailKey;
  }
  const normalized = review.judgeDisplayName.trim().toLowerCase() || review.reviewRef;
  return `alias:${normalized}`;
}

function workBylineLabel(group: ReviewWorkGroupDto): string {
  if (group.work.kind !== "work") return "";
  if (group.work.byline.kind === "anonymous") return group.work.byline.stageAliasCode;
  return group.work.byline.authors.map((a) => a.displayName).join(" · ");
}

export function ReviewSilkCanvas({
  workGroups,
  teaRoomReviews = [],
  totalWorksInTrack,
  hasMoreGroups,
  loadingMore,
  onLoadMore,
  onJumpToReaderWork,
  siteCopy = SITE_COPY,
}: Readonly<ReviewSilkCanvasProps>) {
  const revCopy = siteCopy.pages.reviews;
  const p4 = P4_UI_COPY.reviews;
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const isDesktop = useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => true);

  const [selectedTrailId, setSelectedTrailId] = useState<string | null>(null);
  const [selectedWorkKey, setSelectedWorkKey] = useState<string | null>(null);
  const [allowVerticalShort, setAllowVerticalShort] = useState(true);
  const [drawerReview, setDrawerReview] = useState<{
    readonly workTitle: string;
    readonly workSlug: string;
    readonly review: ReviewEntryViewDto;
  } | null>(null);

  const visibleGroups = useMemo(
    () => workGroups.filter((g) => g.work.kind === "work" && g.reviews.length > 0),
    [workGroups],
  );

  // Build reviewer constellation directory + SilkLayer trails (desktop cross-work vs narrow intra-cluster)
  const { reviewerDirectory, silkTrails, workTrailIdsMap } = useMemo(() => {
    const dirMap = new Map<string, { judgeDisplayName: string; anchorIds: string[] }>();
    const intraClusterTrails: SilkTrail[] = [];
    const workTrailMap = new Map<string, Set<string>>();

    for (const group of visibleGroups) {
      if (group.work.kind !== "work") continue;
      const clusterAnchors: string[] = [];
      const workTrails = new Set<string>();

      for (const review of group.reviews) {
        const anchorId = `rev:${review.reviewRef}`;
        clusterAnchors.push(anchorId);
        const tId = resolveDisplayTrailId(review);
        workTrails.add(tId);

        const existing = dirMap.get(tId);
        if (existing) {
          existing.anchorIds.push(anchorId);
        } else {
          dirMap.set(tId, {
            judgeDisplayName: review.judgeDisplayName || p4.freeAliasBadge,
            anchorIds: [anchorId],
          });
        }
      }

      workTrailMap.set(group.groupKey, workTrails);
      if (clusterAnchors.length >= 2) {
        intraClusterTrails.push({
          id: `cluster:${group.groupKey}`,
          label: group.work.title,
          anchorIds: clusterAnchors,
        });
      }
    }

    const directory: DisplayReviewerTrail[] = [...dirMap.entries()]
      .map(([trailId, meta]) => ({
        trailId,
        judgeDisplayName: meta.judgeDisplayName,
        reviewCount: meta.anchorIds.length,
      }))
      .sort(
        (a, b) =>
          b.reviewCount - a.reviewCount || a.judgeDisplayName.localeCompare(b.judgeDisplayName),
      );

    const desktopTrails: SilkTrail[] = [];
    for (const [trailId, meta] of dirMap.entries()) {
      if (meta.anchorIds.length >= 2) {
        desktopTrails.push({
          id: trailId,
          label: meta.judgeDisplayName,
          anchorIds: meta.anchorIds,
        });
      }
    }
    // Always also include subtle intra-cluster threads for works with single-review judges so no cluster looks orphaned
    const combinedDesktopTrails = desktopTrails.length > 0 ? desktopTrails : intraClusterTrails;

    return {
      reviewerDirectory: directory,
      silkTrails: isDesktop ? combinedDesktopTrails : intraClusterTrails,
      workTrailIdsMap: workTrailMap,
    };
  }, [isDesktop, p4.freeAliasBadge, visibleGroups]);

  const activeTrailIds = useMemo(() => {
    if (selectedTrailId) {
      return new Set<string>([selectedTrailId]);
    }
    if (selectedWorkKey) {
      if (!isDesktop) return new Set<string>([`cluster:${selectedWorkKey}`]);
      return workTrailIdsMap.get(selectedWorkKey) ?? new Set<string>();
    }
    return undefined;
  }, [isDesktop, selectedTrailId, selectedWorkKey, workTrailIdsMap]);

  if (visibleGroups.length === 0) {
    if (teaRoomReviews.length > 0) {
      return (
        <div className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-6 py-8">
          <h3 className="m-0 mb-4 font-[family-name:var(--font-ui)] text-[12.5px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
            {p4.teaRoomHeading}
          </h3>
          <div className="flex flex-col divide-y divide-[var(--border-hair)]">
            {teaRoomReviews.map((review) => (
              <article key={review.reviewRef} className="py-5 first:pt-1">
                <div className="mb-1.5 flex items-baseline justify-between gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium">
                  <span className="text-[var(--ink-primary)]">{review.judgeDisplayName}</span>
                  <span className="font-[family-name:var(--font-mono)] text-[var(--ink-muted)] tabular-nums">
                    {review.publishedDateLabel}
                  </span>
                </div>
                <div
                  className="ps-prose font-[family-name:var(--font-body-serif)] text-[0.94rem] leading-[1.85] text-[var(--ink-secondary)]"
                  dangerouslySetInnerHTML={{ __html: review.bodyHtml }}
                />
              </article>
            ))}
          </div>
        </div>
      );
    }
    return <EmptyState message={siteCopy.empty.reviewsEventEmpty} />;
  }

  const activeTrailMeta = selectedTrailId
    ? (reviewerDirectory.find((d) => d.trailId === selectedTrailId) ?? null)
    : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Top Control Header: Reviewer Constellation Rail + Vertical Short Review Toggle */}
      <div className="flex flex-col justify-between gap-3 border-b border-[var(--border-hair)] pb-3 lg:flex-row lg:items-center">
        <div
          role="region"
          aria-label={revCopy.allTrailsLabel}
          className="ps-thin-scroll flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0"
        >
          <button
            type="button"
            aria-pressed={selectedTrailId === null && selectedWorkKey === null}
            onClick={() => {
              setSelectedTrailId(null);
              setSelectedWorkKey(null);
            }}
            className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 border px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium transition-colors duration-[140ms] lg:min-h-[34px] ${
              selectedTrailId === null && selectedWorkKey === null
                ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)] text-[var(--accent-vermilion-ink)]"
                : "border-[var(--border-hair)] bg-[var(--bg-sheet)] text-[var(--ink-secondary)] hover:border-[var(--border-control)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <span aria-hidden="true">◇</span>
            <span>{revCopy.allTrailsLabel}</span>
          </button>

          {reviewerDirectory.slice(0, 36).map((item) => {
            const active = selectedTrailId === item.trailId;
            return (
              <button
                key={item.trailId}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedWorkKey(null);
                  setSelectedTrailId(active ? null : item.trailId);
                }}
                className={`inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 border px-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium transition-colors duration-[140ms] lg:min-h-[34px] ${
                  active
                    ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)] text-[var(--accent-vermilion-ink)]"
                    : "border-[var(--border-hair)] bg-[var(--bg-sheet)] text-[var(--ink-secondary)] hover:border-[var(--accent-vermilion)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span aria-hidden="true">◇</span>
                <span>{item.judgeDisplayName}</span>
                <span className="font-[family-name:var(--font-mono)] text-[11px] opacity-80 tabular-nums">
                  {item.reviewCount}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-pressed={!allowVerticalShort}
          title={p4.silkShortVerticalTitle}
          onClick={() => setAllowVerticalShort((prev) => !prev)}
          className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 self-end border border-[var(--border-control)] bg-[var(--bg-sheet)] px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] transition-colors duration-[140ms] hover:border-[var(--accent-vermilion)] hover:text-[var(--accent-vermilion-ink)] lg:min-h-[36px] lg:self-auto"
        >
          <Icon name="type" size={13} />
          <span>
            {allowVerticalShort ? revCopy.toggleVerticalShortOn : revCopy.toggleVerticalShortOff}
          </span>
        </button>
      </div>

      {activeTrailMeta ? (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-whisper)] px-4 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--accent-vermilion-ink)]">
          <span>
            {formatSiteCopy(p4.silkActiveFilterTemplate, {
              name: activeTrailMeta.judgeDisplayName,
            })}
          </span>
          <button
            type="button"
            onClick={() => setSelectedTrailId(null)}
            className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] underline hover:text-[var(--ink-primary)] lg:min-h-[34px]"
          >
            {p4.silkResetTrail}
          </button>
        </div>
      ) : null}

      {/* Main 2D Pure-SVG Silk Canvas (`outer 4rem > inner 1.25rem` per `refactoring-ui §3.6`) */}
      <div
        ref={canvasRef}
        data-component="review-silk-canvas"
        data-vertical-short={allowVerticalShort ? "on" : "off"}
        className="relative overflow-x-clip border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-5 py-8 sm:px-8 sm:py-10"
      >
        <SilkLayer
          containerRef={canvasRef}
          trails={silkTrails}
          {...(activeTrailIds ? { activeTrailIds } : {})}
        />

        <div className="relative z-[2] flex flex-col gap-16">
          {visibleGroups.map((group, gIdx) => {
            if (group.work.kind !== "work") return null;
            const paddedIdx = String(group.work.indexLabel).padStart(2, "0");
            const isWorkHighlighted = selectedWorkKey === group.groupKey;
            const alignRight = isDesktop && gIdx % 2 === 1;
            const byline = workBylineLabel(group);

            return (
              <section
                key={group.groupKey}
                aria-label={formatSiteCopy(p4.silkWorkClusterAriaTemplate, {
                  index: paddedIdx,
                  title: group.work.title,
                })}
                className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start"
              >
                {/* Work Core Header (`46px font-light Newsreader` semi-transparent vermilion numeral) */}
                <div
                  className={`flex flex-col gap-1.5 lg:col-span-3 ${
                    alignRight ? "lg:order-2 lg:items-end lg:text-right" : "lg:order-1"
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isWorkHighlighted}
                    onClick={() => {
                      setSelectedTrailId(null);
                      setSelectedWorkKey(isWorkHighlighted ? null : group.groupKey);
                    }}
                    className={`w-fit cursor-pointer border-0 bg-transparent p-0 font-[family-name:var(--font-en)] text-[46px] leading-[0.95] font-light tracking-[-0.03em] text-[var(--accent-vermilion)] tabular-nums transition-opacity duration-[160ms] ${
                      isWorkHighlighted ? "opacity-95" : "opacity-40 hover:opacity-85"
                    }`}
                  >
                    {paddedIdx}
                  </button>

                  <h3 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.1rem] leading-[1.35] font-normal text-[var(--ink-primary)]">
                    <Link
                      href={`/works/${encodeURIComponent(group.work.workSlug)}`}
                      className="text-[var(--ink-primary)] no-underline hover:text-[var(--accent-vermilion-ink)] hover:underline"
                    >
                      《{group.work.title}》
                    </Link>
                  </h3>

                  {byline ? (
                    <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                      {byline}
                    </p>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      if (group.work.kind === "work") {
                        onJumpToReaderWork(group.work.workSlug);
                      }
                    }}
                    className="mt-1 inline-flex min-h-[44px] w-fit cursor-pointer items-center border-0 bg-transparent px-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] underline-offset-[0.2em] hover:text-[var(--accent-vermilion-ink)] hover:underline lg:min-h-[36px]"
                  >
                    {revCopy.modeBookReader} →
                  </button>
                </div>

                {/* Frameless Staggered Review Constellation Stream */}
                <div
                  className={`grid grid-cols-1 gap-x-6 gap-y-5 lg:col-span-9 lg:grid-cols-9 ${
                    alignRight ? "lg:order-1" : "lg:order-2"
                  }`}
                >
                  {group.reviews.map((review, rIdx) => {
                    const trailId = resolveDisplayTrailId(review);
                    const isHighlighted =
                      selectedTrailId === trailId ||
                      (selectedWorkKey === group.groupKey && selectedTrailId === null);
                    const isDimmed =
                      (selectedTrailId !== null && selectedTrailId !== trailId) ||
                      (selectedWorkKey !== null && selectedWorkKey !== group.groupKey);

                    const useVertical =
                      allowVerticalShort &&
                      review.canVerticalShort &&
                      !review.isLongReview &&
                      rIdx % 2 === 1;

                    // Desktop 9-col staggered span geometry (heavy reviews claim wider measure, short vertical sits compact)
                    const colSpanClass = useVertical
                      ? "lg:col-span-2"
                      : review.isLongReview
                        ? "lg:col-span-5"
                        : "lg:col-span-4";

                    const staggerClass =
                      isDesktop && rIdx % 3 === 1
                        ? "lg:pt-5"
                        : isDesktop && rIdx % 3 === 2
                          ? "lg:pt-2"
                          : "";

                    return (
                      <article
                        key={review.reviewRef}
                        data-review-ref={review.reviewRef}
                        data-vertical-layout={useVertical ? "true" : "false"}
                        className={`flex flex-col gap-1.5 transition-opacity duration-[160ms] ${colSpanClass} ${staggerClass} ${
                          isDimmed ? "opacity-35" : "opacity-100"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            data-silk-anchor={`rev:${review.reviewRef}`}
                            aria-hidden="true"
                            className={`inline-block h-2 w-2 shrink-0 border transition-colors duration-[140ms] ${
                              isHighlighted
                                ? "border-[var(--accent-vermilion)] bg-[var(--accent-vermilion)]"
                                : "border-[var(--accent-vermilion)] bg-[var(--bg-sheet)]"
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedWorkKey(null);
                              setSelectedTrailId(selectedTrailId === trailId ? null : trailId);
                            }}
                            className={`cursor-pointer border-0 bg-transparent p-0 font-[family-name:var(--font-ui)] text-[12px] font-medium transition-colors duration-[140ms] ${
                              isHighlighted || review.isLongReview
                                ? "text-[var(--accent-vermilion-ink)]"
                                : "text-[var(--ink-secondary)] hover:text-[var(--accent-vermilion-ink)]"
                            }`}
                          >
                            {review.judgeDisplayName}
                          </button>
                          {review.isLongReview ? (
                            <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--accent-vermilion-ink)]">
                              ◉
                            </span>
                          ) : null}
                        </div>

                        {review.isLongReview ? (
                          <div className="font-[family-name:var(--font-body-serif)] text-[15px] leading-[1.82] text-[var(--ink-primary)]">
                            <p className="m-0">{review.excerpt60To85}</p>
                          </div>
                        ) : useVertical ? (
                          <div className="ps-vertical-short-review text-[0.94rem] text-[var(--ink-primary)]">
                            <p className="m-0">{review.excerpt60To85}</p>
                          </div>
                        ) : (
                          <div
                            className="ps-prose font-[family-name:var(--font-body-serif)] text-[0.92rem] leading-[1.78] text-[var(--ink-secondary)] [&_p]:my-1"
                            dangerouslySetInnerHTML={{ __html: review.bodyHtml }}
                          />
                        )}

                        {review.isLongReview ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (group.work.kind === "work") {
                                setDrawerReview({
                                  workTitle: group.work.title,
                                  workSlug: group.work.workSlug,
                                  review,
                                });
                              }
                            }}
                            className="inline-flex min-h-[44px] w-fit cursor-pointer items-center border-0 bg-transparent px-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)] underline-offset-[0.2em] hover:text-[var(--accent-vermilion-ink)] hover:underline lg:min-h-[36px]"
                          >
                            {p4.silkOpenFullAction} →
                          </button>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Paginated Load More for Large Historical Rounds */}
        {hasMoreGroups ? (
          <div className="relative z-[2] mt-10 flex justify-center border-t border-[var(--border-hair)] pt-6">
            <button
              type="button"
              disabled={loadingMore}
              onClick={onLoadMore}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 border border-[var(--border-control)] bg-[var(--bg-sheet)] px-5 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)] transition-colors duration-[140ms] hover:border-[var(--accent-vermilion)] hover:text-[var(--accent-vermilion-ink)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>
                {loadingMore
                  ? siteCopy.chrome.status.loadingDelayed
                  : formatSiteCopy(p4.silkLoadMoreTemplate, {
                      loaded: workGroups.length,
                      total: totalWorksInTrack,
                    })}
              </span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Full Review Drawer (when clicking any heavy review excerpt on the Silk Canvas) */}
      <PaperDrawer
        open={drawerReview !== null}
        onClose={() => setDrawerReview(null)}
        title={
          drawerReview
            ? formatSiteCopy(p4.silkDrawerTitleTemplate, {
                judge: drawerReview.review.judgeDisplayName,
                work: drawerReview.workTitle,
              })
            : ""
        }
        side="right"
      >
        {drawerReview ? (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border-hair)] pb-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              <span>{drawerReview.review.judgeDisplayName}</span>
              <span className="inline-flex items-baseline gap-1">
                <span className="font-[family-name:var(--font-mono)] tabular-nums">
                  {drawerReview.review.publishedDateLabel} · {drawerReview.review.netWordCount}
                </span>
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium">
                  字
                </span>
              </span>
            </div>

            <div
              className="ps-prose font-[family-name:var(--font-body-serif)] text-[0.96rem] leading-[1.9] text-[var(--ink-primary)]"
              dangerouslySetInnerHTML={{ __html: drawerReview.review.bodyHtml }}
            />

            {drawerReview.review.postscripts.length > 0 ? (
              <div className="border-t border-[var(--border-hair)] pt-4">
                <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  {p4.readerPostscriptHeading}
                </p>
                <div className="flex flex-col gap-2">
                  {drawerReview.review.postscripts.map((ps) => (
                    <div
                      key={ps.postscriptRef}
                      className="border-l-2 border-[var(--border-hair)] pl-3 text-[0.88rem] leading-[1.75] text-[var(--ink-secondary)]"
                    >
                      <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                        {ps.postscript.displayAlias}：
                      </span>
                      <span className="font-[family-name:var(--font-body-serif)]">
                        {ps.postscript.contentText}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="border-t border-[var(--border-hair)] pt-4">
              <button
                type="button"
                onClick={() => {
                  const slug = drawerReview.workSlug;
                  setDrawerReview(null);
                  onJumpToReaderWork(slug);
                }}
                className="inline-flex min-h-[44px] cursor-pointer items-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-4 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent-vermilion)] hover:text-[var(--accent-vermilion-ink)]"
              >
                {revCopy.modeBookReader} →
              </button>
            </div>
          </div>
        ) : null}
      </PaperDrawer>
    </div>
  );
}
