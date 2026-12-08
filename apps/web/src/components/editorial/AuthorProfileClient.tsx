"use client";

/**
 * Refactoring UI Constraint Brief (`03 §3.2`, `D74`, `D75`):
 * - Primary content: Author Songti masthead + active stateless tab panel (works chronicle / reviews / 28px soft dot-grid reading wall / max-w-[560px] stationery askbox).
 * - Secondary content: On-demand `12×12` monochrome SVG lock private-drawer button (zero guest fetch), related `public_grouped` pen names, 5-tab bar, dot-grid light-card.
 * - Tertiary content: Counts, dates, atmosphere tags, empty-state placeholders (hiding inactive view toggles per `refactoring-ui §8.4`).
 * - Tokens: `--bg-sheet`, `--bg-whisper`, `--surface-mark-done/reading/want`, `--border-mark-done/reading/want`, `--accent-vermilion-ink`, `--ink-primary/secondary/muted`.
 */

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import Link from "next/link";
import type { AuthorOwnershipDto, AuthorProfileViewDto } from "@powlshaw/contracts";
import { P2_UI_COPY, SITE_COPY, formatSiteCopy } from "@/config/site-copy";
import {
  EmptyState,
  HairlineInput,
  HairlineTextarea,
  Icon,
  IndexTab,
  PaperButton,
  PaperDialog,
  SectionRule,
  StatusNotice,
} from "@/components/primitives";
import { WorkIndexRow } from "@/components/editorial/WorkIndexRow";
import { useBinderyBasket } from "@/lib/ui/bindery-basket";

type ProfileTabKey = "overview" | "works" | "reviews" | "reading" | "askbox";
const TAB_ORDER: readonly ProfileTabKey[] = ["overview", "works", "reviews", "reading", "askbox"];

function subscribeAuthCookie(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("focus", onStoreChange);
  window.addEventListener("ps-auth-change", onStoreChange);
  return () => {
    window.removeEventListener("focus", onStoreChange);
    window.removeEventListener("ps-auth-change", onStoreChange);
  };
}

function readLoggedInCookieClient(): boolean {
  if (typeof document === "undefined") return false;
  return /(?:^|;\s*)ps_logged_in=1(?:;|$)/.test(document.cookie);
}

/**
 * Monochrome `12×12` `1.3px` vector padlock SVG (`03 §3.2`, zero color emoji).
 */
function PadlockGlyph12() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="5.4"
        width="8"
        height="5.4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="miter"
      />
      <path
        d="M3.8 5.4V3.7a2.2 2.2 0 0 1 4.4 0v1.7"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="square"
      />
    </svg>
  );
}

export interface AuthorProfileClientProps {
  profile: AuthorProfileViewDto;
}

export function AuthorProfileClient({ profile }: Readonly<AuthorProfileClientProps>) {
  const copy = SITE_COPY.pages.authorProfile;
  const p2Copy = P2_UI_COPY.authorProfile;
  const emptyCopy = SITE_COPY.empty;
  const basket = useBinderyBasket();

  const [activeTab, setActiveTab] = useState<ProfileTabKey>("overview");
  const [readingView, setReadingView] = useState<"grid" | "table">("grid");
  const [marks, setMarks] = useState(() => [...profile.readingMarks]);
  const [selectedMarkIndex, setSelectedMarkIndex] = useState<number | null>(
    profile.readingMarks.length > 0 ? 0 : null,
  );
  const [editingMemo, setEditingMemo] = useState<boolean>(false);
  const [memoDraft, setMemoDraft] = useState<string>("");
  const [tagsDraft, setTagsDraft] = useState<string>("");
  const [savingMemo, setSavingMemo] = useState<boolean>(false);
  const [memoNotice, setMemoNotice] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const [askboxDialogOpen, setAskboxDialogOpen] = useState<boolean>(false);
  const [ownership, setOwnership] = useState<AuthorOwnershipDto | null>(null);

  const tabRefs = useRef<Partial<Record<ProfileTabKey, HTMLButtonElement | null>>>({});

  const isLoggedIn = useSyncExternalStore(
    subscribeAuthCookie,
    readLoggedInCookieClient,
    () => false,
  );

  // Strictly zero private requests for anonymous visitors (`03 §3.2`, `03 §6`)
  useEffect(() => {
    if (!isLoggedIn) return;
    const controller = new AbortController();
    void fetch(`/api/private/author-ownership/${encodeURIComponent(profile.author.slug)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as AuthorOwnershipDto;
      })
      .then((data) => {
        if (data) setOwnership(data);
      })
      .catch(() => {
        // Ignore abort / network errors
      });
    return () => controller.abort();
  }, [isLoggedIn, profile.author.slug]);

  const effectiveOwnership = isLoggedIn ? ownership : null;

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ORDER.indexOf(activeTab);
    if (idx < 0) return;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TAB_ORDER.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TAB_ORDER.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      const targetKey = TAB_ORDER[nextIdx];
      if (targetKey) {
        setActiveTab(targetKey);
        tabRefs.current[targetKey]?.focus();
      }
    }
  };

  const selectedMark = selectedMarkIndex !== null ? (marks[selectedMarkIndex] ?? null) : null;
  const hasAnyReadingData = marks.length > 0 || profile.readingEssays.length > 0;
  const isCompletelyEmpty =
    profile.works.length === 0 &&
    profile.reviews.length === 0 &&
    !hasAnyReadingData &&
    profile.askboxItems.length === 0;

  const startEditingMemo = () => {
    if (!selectedMark) return;
    setMemoDraft(selectedMark.shortMemo);
    setTagsDraft(selectedMark.tags.join(" "));
    setMemoNotice(null);
    setEditingMemo(true);
  };

  const saveOwnerMemo = async () => {
    if (!selectedMark || selectedMark.targetType !== "work" || selectedMarkIndex === null) return;
    const parsedTags = tagsDraft
      .split(/[\s,，、]+/u)
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .slice(0, 5);

    setSavingMemo(true);
    setMemoNotice(null);
    try {
      const res = await fetch(`/api/works/${encodeURIComponent(selectedMark.slug)}/mark`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetType: "work",
          targetSlug: selectedMark.slug,
          authorSlug: profile.author.slug,
          liked: false,
          readStatus: selectedMark.readStatus,
          tags: parsedTags,
          shortMemo: memoDraft.trim(),
          isPublic: true,
        }),
      });
      if (!res.ok) {
        setMemoNotice({ variant: "error", text: SITE_COPY.errors.unexpectedErrorTitle });
        return;
      }
      setMarks((prev) =>
        prev.map((item, idx) =>
          idx === selectedMarkIndex
            ? { ...item, tags: parsedTags, shortMemo: memoDraft.trim() }
            : item,
        ),
      );
      setEditingMemo(false);
      setMemoNotice({ variant: "success", text: p2Copy.memoSavedNotice });
    } catch {
      setMemoNotice({ variant: "error", text: P2_UI_COPY.auth.errorNetwork });
    } finally {
      setSavingMemo(false);
    }
  };

  const statusLabel = (status: "wish" | "reading" | "done") => {
    if (status === "done") return p2Copy.statusDone;
    if (status === "reading") return p2Copy.statusReading;
    return p2Copy.statusWish;
  };

  const renderWorksSection = (limit?: number) => {
    const items = limit ? profile.works.slice(0, limit) : profile.works;
    if (items.length === 0) {
      return <EmptyState message={emptyCopy.authorWorks} showWatermark={false} />;
    }

    return (
      <div className="flex flex-col">
        {items.map((item, idx) => {
          const inBasket = basket.has(item.slug);
          const bylineText =
            item.bylines.kind === "signed"
              ? item.bylines.authors.map((a) => a.displayName).join(" · ")
              : item.bylines.stageAliasCode;
          return (
            <div key={item.slug} className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
              <div className="min-w-0 flex-1">
                <WorkIndexRow
                  indexLabel={item.indexLabel}
                  href={`/works/${encodeURIComponent(item.slug)}`}
                  title={item.title}
                  subtitleHook={item.subtitleHook}
                  motifTag={item.motifTag || null}
                  authorLabel={bylineText}
                  wordCount={item.wordCount}
                  publishedDateLabel={item.publishedDateLabel}
                  stampBadge={item.stampBadge}
                  isFinalist={item.isFinalist}
                  totalRowsInBlock={items.length}
                  isLast={idx === items.length - 1}
                />
              </div>
              <button
                type="button"
                aria-pressed={inBasket}
                onClick={() => basket.toggle(item.slug)}
                className={`mb-2 ml-3 inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1 self-start border-0 bg-transparent px-2 font-[family-name:var(--font-ui)] text-[12px] font-medium sm:mb-0 sm:ml-0 sm:self-center ${
                  inBasket
                    ? "text-[var(--accent-vermilion-ink)] underline"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:underline"
                }`}
              >
                <Icon name="bookmark" size={12} />
                <span>
                  {inBasket
                    ? SITE_COPY.pages.search.removeFromBasket
                    : SITE_COPY.pages.work.addToBasketAction}
                </span>
              </button>
            </div>
          );
        })}

        {limit && profile.works.length > limit ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setActiveTab("works")}
              className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--accent-vermilion-ink)] hover:underline"
            >
              {formatSiteCopy(copy.expandAllTemplate, { count: profile.works.length })}
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const renderReviewsSection = (limit?: number) => {
    const items = limit ? profile.reviews.slice(0, limit) : profile.reviews;
    if (items.length === 0) {
      return <EmptyState message={emptyCopy.authorReviews} showWatermark={false} />;
    }

    return (
      <div className="flex flex-col divide-y divide-[var(--border-hair)]">
        {items.map((rev, idx) => (
          <article key={`${rev.eventSlug}-${rev.workSlug ?? idx}`} className="py-4 first:pt-1">
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium">
              <div className="flex flex-wrap items-baseline gap-2">
                <Link
                  href={`/reviews/${encodeURIComponent(rev.eventSlug)}`}
                  className="text-[var(--ink-muted)] no-underline hover:text-[var(--ink-primary)] hover:underline"
                >
                  {rev.eventTitle}
                </Link>
                <span aria-hidden="true" className="text-[var(--ink-muted)]">
                  ·
                </span>
                {rev.workSlug ? (
                  <Link
                    href={`/works/${encodeURIComponent(rev.workSlug)}`}
                    className="font-[family-name:var(--font-display-serif)] text-[0.98rem] text-[var(--ink-primary)] no-underline hover:underline"
                  >
                    《{rev.workTitle}》
                  </Link>
                ) : (
                  <span className="font-[family-name:var(--font-display-serif)] text-[0.98rem] text-[var(--ink-primary)]">
                    《{rev.workTitle}》
                  </span>
                )}
                {rev.isLongReview ? (
                  <span className="border border-[var(--accent-vermilion)] px-1.5 py-0.5 text-[12px] text-[var(--accent-vermilion-ink)]">
                    {p2Copy.reviewLongBadge}
                  </span>
                ) : null}
              </div>
              <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                {rev.publishedYear}
              </span>
            </div>
            <p className="m-0 font-[family-name:var(--font-body-serif)] text-[0.94rem] leading-[1.82] text-[var(--ink-secondary)]">
              {rev.excerptText}
            </p>
          </article>
        ))}

        {limit && profile.reviews.length > limit ? (
          <div className="flex justify-end pt-3">
            <button
              type="button"
              onClick={() => setActiveTab("reviews")}
              className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--accent-vermilion-ink)] hover:underline"
            >
              {formatSiteCopy(copy.expandAllTemplate, { count: profile.reviews.length })}
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const renderReadingWallSection = (isOverview = false) => {
    // Empty state hides view switchers & filters (`refactoring-ui §8.4`, `03 §3.2`)
    if (!hasAnyReadingData) {
      return <EmptyState message={emptyCopy.authorReading} showWatermark={false} />;
    }

    const displayedMarks = isOverview ? marks.slice(0, 12) : marks;

    return (
      <div className="flex flex-col gap-5">
        {/* View Switcher & Legend (ONLY rendered when marks non-empty!) */}
        {marks.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              <span>
                {formatSiteCopy(p2Copy.readingWallTotalTemplate, { count: marks.length })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 border border-[var(--border-mark-done)] bg-[var(--surface-mark-done)]"
                />
                {p2Copy.statusDone}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 border border-[var(--border-mark-reading)] bg-[var(--surface-mark-reading)]"
                />
                {p2Copy.statusReading}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 border border-[var(--border-mark-want)] bg-[var(--surface-mark-want)]"
                />
                {p2Copy.statusWish}
              </span>
            </div>

            <div className="inline-flex items-center border border-[var(--border-hair)]">
              <button
                type="button"
                aria-pressed={readingView === "grid"}
                onClick={() => setReadingView("grid")}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 border-0 px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium ${
                  readingView === "grid"
                    ? "bg-[var(--ink-primary)] text-[var(--bg-page)]"
                    : "bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Icon name="layout-grid" size={13} />
                <span>{copy.viewGridWall}</span>
              </button>
              <button
                type="button"
                aria-pressed={readingView === "table"}
                onClick={() => setReadingView("table")}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 border-0 px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium ${
                  readingView === "table"
                    ? "bg-[var(--ink-primary)] text-[var(--bg-page)]"
                    : "bg-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Icon name="list" size={13} />
                <span>{copy.viewTextList}</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* Dot-Grid View (`28×28px` visual square + `>= 44×44px` transparent touch hit area, zero black bricks!) */}
        {marks.length > 0 && readingView === "grid" ? (
          <div className="flex flex-col gap-4">
            <div
              role="list"
              aria-label={copy.tabReading}
              className="flex flex-wrap items-center gap-0.5"
            >
              {displayedMarks.map((mark, idx) => {
                const isSelected = selectedMarkIndex === idx;
                const cellClass =
                  mark.readStatus === "done"
                    ? "border-[var(--border-mark-done)] bg-[var(--surface-mark-done)] text-[var(--ink-primary)]"
                    : mark.readStatus === "reading"
                      ? "border-[var(--border-mark-reading)] bg-[var(--surface-mark-reading)] text-[var(--accent-vermilion-ink)]"
                      : "border-[var(--border-mark-want)] bg-[var(--surface-mark-want)] text-[var(--ink-secondary)]";

                return (
                  <div key={`${mark.targetType}-${mark.slug}`} role="listitem">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`${idx + 1}. ${mark.title}（${statusLabel(mark.readStatus)}）`}
                      title={`${mark.title} · ${statusLabel(mark.readStatus)}`}
                      onClick={() => {
                        setSelectedMarkIndex(idx);
                        setEditingMemo(false);
                        setMemoNotice(null);
                      }}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border-0 bg-transparent p-2"
                    >
                      <span
                        className={`inline-flex h-[28px] w-[28px] items-center justify-center border font-[family-name:var(--font-en)] text-[12px] tabular-nums transition-transform duration-[120ms] ${cellClass} ${
                          isSelected
                            ? "outline-2 outline-offset-2 outline-[var(--ink-primary)]"
                            : ""
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Soft Paper Light-Card for Selected Dot Cell (`max-w-xl border-l-2 border-vermilion`, `D75` owner memo edit) */}
            {selectedMark ? (
              <div className="max-w-xl border border-[var(--border-hair)] border-l-2 border-l-[var(--accent-vermilion)] bg-[var(--bg-whisper)] p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link
                    href={
                      selectedMark.targetType === "work"
                        ? `/works/${encodeURIComponent(selectedMark.slug)}`
                        : `/reading/${encodeURIComponent(selectedMark.slug)}`
                    }
                    className="font-[family-name:var(--font-display-serif)] text-[1.02rem] text-[var(--ink-primary)] no-underline hover:underline"
                  >
                    《{selectedMark.title}》
                  </Link>
                  <div className="flex items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium">
                    <span className="text-[var(--accent-vermilion-ink)]">
                      {statusLabel(selectedMark.readStatus)}
                    </span>
                    <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] tabular-nums">
                      {selectedMark.updatedDateLabel}
                    </span>
                  </div>
                </div>

                {selectedMark.tags.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2 font-[family-name:var(--font-marginalia)] text-[0.84rem] text-[var(--ink-secondary)]">
                    {selectedMark.tags.map((tag) => (
                      <span
                        key={tag}
                        className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-2 py-0.5"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}

                {selectedMark.shortMemo ? (
                  <p className="m-0 mt-2.5 font-[family-name:var(--font-body-serif)] text-[0.92rem] leading-[1.78] text-[var(--ink-secondary)]">
                    {selectedMark.shortMemo}
                  </p>
                ) : null}

                {effectiveOwnership?.isOwner &&
                selectedMark.targetType === "work" &&
                !editingMemo ? (
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={startEditingMemo}
                      className="inline-flex min-h-[38px] cursor-pointer items-center border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
                    >
                      [ {p2Copy.memoEditAction} ]
                    </button>
                  </div>
                ) : null}

                {editingMemo ? (
                  <div className="mt-3 flex flex-col gap-3 border-t border-[var(--border-hair)] pt-3">
                    <HairlineInput
                      label={p2Copy.memoTagsLabel}
                      value={tagsDraft}
                      onChange={(e) => setTagsDraft(e.target.value)}
                      placeholder={SITE_COPY.pages.work.markTagsPlaceholder}
                    />
                    <HairlineTextarea
                      label={p2Copy.memoTextLabel}
                      hint={p2Copy.memoGuideHint}
                      rows={2}
                      maxLength={140}
                      value={memoDraft}
                      onChange={(e) => setMemoDraft(e.target.value)}
                      placeholder={SITE_COPY.pages.work.markMemoPlaceholder}
                    />
                    <div className="flex items-center justify-end gap-2">
                      <PaperButton variant="secondary" onClick={() => setEditingMemo(false)}>
                        {p2Copy.memoCancelAction}
                      </PaperButton>
                      <PaperButton
                        variant="primary"
                        busy={savingMemo}
                        onClick={() => void saveOwnerMemo()}
                      >
                        {p2Copy.memoSaveAction}
                      </PaperButton>
                    </div>
                  </div>
                ) : null}

                {memoNotice ? (
                  <div className="mt-3">
                    <StatusNotice variant={memoNotice.variant}>{memoNotice.text}</StatusNotice>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Plain Text Table View */}
        {marks.length > 0 && readingView === "table" ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border-hair)] font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  <th className="py-2 pr-4">{p2Copy.readingWallTableTitle}</th>
                  <th className="py-2 pr-4">{p2Copy.readingWallTableStatus}</th>
                  <th className="py-2 pr-4">{p2Copy.readingWallTableMemo}</th>
                  <th className="py-2 text-right">{p2Copy.readingWallTableDate}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hair)]">
                {displayedMarks.map((mark) => (
                  <tr key={`${mark.targetType}-${mark.slug}`}>
                    <td className="py-2.5 pr-4 font-[family-name:var(--font-display-serif)] text-[0.95rem]">
                      <Link
                        href={
                          mark.targetType === "work"
                            ? `/works/${encodeURIComponent(mark.slug)}`
                            : `/reading/${encodeURIComponent(mark.slug)}`
                        }
                        className="text-[var(--ink-primary)] no-underline hover:underline"
                      >
                        {mark.title}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-4 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                      {statusLabel(mark.readStatus)}
                    </td>
                    <td className="py-2.5 pr-4 font-[family-name:var(--font-body-serif)] text-[0.88rem] text-[var(--ink-secondary)]">
                      {mark.tags.length > 0 ? (
                        <span className="mr-2 font-[family-name:var(--font-marginalia)] text-[var(--ink-muted)]">
                          {mark.tags.map((t) => `#${t}`).join(" ")}
                        </span>
                      ) : null}
                      {mark.shortMemo}
                    </td>
                    <td className="py-2.5 text-right font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                      {mark.updatedDateLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {/* Reading Essays Sub-list */}
        {profile.readingEssays.length > 0 ? (
          <div className="border-t border-[var(--border-hair)] pt-4">
            <h3 className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
              {p2Copy.readingEssaysHeading}
            </h3>
            <ul className="m-0 list-none divide-y divide-[var(--border-hair)] p-0">
              {profile.readingEssays.map((essay) => (
                <li
                  key={essay.essayRef}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2.5"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <Link
                      href={`/reading/${encodeURIComponent(essay.bookSlug)}`}
                      className="font-[family-name:var(--font-display-serif)] text-[0.96rem] text-[var(--ink-primary)] no-underline hover:underline"
                    >
                      {essay.title}
                    </Link>
                    <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                      评《{essay.bookTitle}》
                    </span>
                    {essay.hasSpoilerWarning ? (
                      <span className="border border-[var(--border-control)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                        {p2Copy.readingEssaySpoilerBadge}
                      </span>
                    ) : null}
                  </div>
                  <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                    {essay.publishedDateLabel}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {isOverview && marks.length > 12 ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setActiveTab("reading")}
              className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--accent-vermilion-ink)] hover:underline"
            >
              {formatSiteCopy(copy.expandAllTemplate, { count: marks.length })}
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const renderAskboxSection = (limit?: number) => {
    const items = limit ? profile.askboxItems.slice(0, limit) : profile.askboxItems;

    return (
      /* Strictly constrained `max-w-[560px]` stationery letter measure (`03 §3.2`) */
      <div className="mx-auto w-full max-w-[560px]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hair)] pb-3">
          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
            {copy.tabAskbox}
          </span>
          {profile.author.askboxEnabled ? (
            <button
              type="button"
              onClick={() => setAskboxDialogOpen(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--accent-vermilion-ink)] underline-offset-[0.2em] hover:underline"
            >
              {copy.askboxComposeLink}
            </button>
          ) : (
            <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              {SITE_COPY.pages.reviews.askboxClosedNotice}
            </span>
          )}
        </div>

        {items.length === 0 ? (
          <EmptyState message={emptyCopy.authorAskbox} showWatermark={false} />
        ) : (
          <div className="flex flex-col divide-y divide-[var(--border-hair)]">
            {items.map((item, idx) => (
              <article key={idx} className="py-6 first:pt-2">
                <div className="flex gap-3">
                  <span className="mt-1 shrink-0 font-[family-name:var(--font-display-serif)] text-[0.95rem] font-medium text-[var(--accent-vermilion-ink)]">
                    {p2Copy.askboxQuestionLabel}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 font-[family-name:var(--font-body-serif)] text-[0.96rem] leading-[1.85] text-[var(--ink-primary)]">
                      {item.questionText}
                    </p>
                    <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                      —{" "}
                      {item.senderDisplayName ?? SITE_COPY.pages.reviews.askboxAnonymousDisplayName}
                    </p>
                  </div>
                </div>

                {item.answerHtml ? (
                  <div className="mt-4 flex gap-3 border-t border-dashed border-[var(--border-hair)] pt-4">
                    <span className="mt-1 shrink-0 font-[family-name:var(--font-display-serif)] text-[0.95rem] font-medium text-[var(--ink-secondary)]">
                      {p2Copy.askboxAnswerLabel}
                    </span>
                    <div
                      className="ps-prose min-w-0 flex-1 font-[family-name:var(--font-body-serif)] text-[0.95rem] leading-[1.88] text-[var(--ink-secondary)]"
                      dangerouslySetInnerHTML={{ __html: item.answerHtml }}
                    />
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}

        {limit && profile.askboxItems.length > limit ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setActiveTab("askbox")}
              className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--accent-vermilion-ink)] hover:underline"
            >
              {formatSiteCopy(copy.expandAllTemplate, { count: profile.askboxItems.length })}
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[960px] border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-5 py-7 sm:px-9 sm:py-10">
      {/* Author Masthead + On-Demand Monochrome 12×12 Padlock Private Drawer Entry */}
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-hair)] pb-6 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
            {copy.eyebrow}
          </p>
          <h1
            tabIndex={-1}
            className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.75rem,3.2vw,2.35rem)] font-normal tracking-[0.04em] text-[var(--ink-primary)] outline-none"
          >
            {profile.author.displayName}
          </h1>

          {profile.author.bioMarkdown.trim().length > 0 ? (
            <div className="mt-3 max-w-[40rem] space-y-2 font-[family-name:var(--font-marginalia)] text-[0.96rem] leading-[1.82] text-[var(--ink-secondary)]">
              {profile.author.bioMarkdown
                .trim()
                .split(/\n{2,}/)
                .map((para, idx) => (
                  <p key={idx} className="m-0 whitespace-pre-wrap">
                    {para}
                  </p>
                ))}
            </div>
          ) : null}

          {/* Related `public_grouped` pen names (zero for `strictly_isolated`) */}
          {profile.relatedAuthors.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              <span>{copy.relatedAuthorsLabel}：</span>
              {profile.relatedAuthors.map((rel) => (
                <Link
                  key={rel.slug}
                  href={`/authors/${encodeURIComponent(rel.slug)}`}
                  className="text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  {rel.displayName}
                </Link>
              ))}
            </div>
          ) : null}
        </div>

        {/* Owner-Only Frameless Bottom-Line Private Drawer Button (`12×12` Monochrome SVG Lock) */}
        {effectiveOwnership?.isOwner && effectiveOwnership.drawerHref ? (
          <div className="shrink-0">
            <Link
              href={effectiveOwnership.drawerHref}
              aria-label={p2Copy.privateDrawerAria}
              className="inline-flex min-h-[44px] items-center gap-1.5 border-b border-[var(--border-control)] px-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[140ms] hover:border-[var(--accent-vermilion)] hover:text-[var(--accent-vermilion-ink)]"
            >
              <PadlockGlyph12 />
              <span>{copy.privateDrawerEntry}</span>
            </Link>
          </div>
        ) : null}
      </header>

      {/* Stateless Five-Tab `IndexTab` Navigation Bar (`modern-web-guidance` `tabs` single-row scroll) */}
      <div
        role="tablist"
        aria-label={copy.eyebrow}
        onKeyDown={handleTabKeyDown}
        className="mb-8 flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-[var(--border-hair)]"
      >
        <div
          ref={(el) => {
            tabRefs.current.overview = el?.querySelector("button") ?? null;
          }}
          className="shrink-0"
        >
          <IndexTab active={activeTab === "overview"} onClick={() => setActiveTab("overview")}>
            {copy.tabOverview}
          </IndexTab>
        </div>
        <div
          ref={(el) => {
            tabRefs.current.works = el?.querySelector("button") ?? null;
          }}
          className="shrink-0"
        >
          <IndexTab
            active={activeTab === "works"}
            count={profile.works.length}
            onClick={() => setActiveTab("works")}
          >
            {copy.tabWorks}
          </IndexTab>
        </div>
        <div
          ref={(el) => {
            tabRefs.current.reviews = el?.querySelector("button") ?? null;
          }}
          className="shrink-0"
        >
          <IndexTab
            active={activeTab === "reviews"}
            count={profile.reviews.length}
            onClick={() => setActiveTab("reviews")}
          >
            {copy.tabReviews}
          </IndexTab>
        </div>
        <div
          ref={(el) => {
            tabRefs.current.reading = el?.querySelector("button") ?? null;
          }}
          className="shrink-0"
        >
          <IndexTab active={activeTab === "reading"} onClick={() => setActiveTab("reading")}>
            {copy.tabReading}
          </IndexTab>
        </div>
        <div
          ref={(el) => {
            tabRefs.current.askbox = el?.querySelector("button") ?? null;
          }}
          className="shrink-0"
        >
          <IndexTab
            active={activeTab === "askbox"}
            count={profile.askboxItems.length}
            onClick={() => setActiveTab("askbox")}
          >
            {copy.tabAskbox}
          </IndexTab>
        </div>
      </div>

      {/* Tab Panels */}
      <div role="tabpanel">
        {activeTab === "overview" ? (
          isCompletelyEmpty ? (
            <EmptyState message={emptyCopy.authorProfilePreparing} />
          ) : (
            <div className="flex flex-col gap-10">
              {profile.works.length > 0 ? (
                <section>
                  <SectionRule eyebrow={copy.tabWorks} spacingTop="none" className="mb-4" />
                  {renderWorksSection(6)}
                </section>
              ) : null}

              {profile.reviews.length > 0 ? (
                <section>
                  <SectionRule eyebrow={copy.tabReviews} spacingTop="none" className="mb-4" />
                  {renderReviewsSection(6)}
                </section>
              ) : null}

              {hasAnyReadingData ? (
                <section>
                  <SectionRule eyebrow={copy.tabReading} spacingTop="none" className="mb-4" />
                  {renderReadingWallSection(true)}
                </section>
              ) : null}

              {profile.askboxItems.length > 0 || profile.author.askboxEnabled ? (
                <section>
                  <SectionRule eyebrow={copy.tabAskbox} spacingTop="none" className="mb-5" />
                  {renderAskboxSection(6)}
                </section>
              ) : null}
            </div>
          )
        ) : null}

        {activeTab === "works" ? renderWorksSection() : null}
        {activeTab === "reviews" ? renderReviewsSection() : null}
        {activeTab === "reading" ? renderReadingWallSection(false) : null}
        {activeTab === "askbox" ? renderAskboxSection() : null}
      </div>

      {/* Askbox Compose Info Dialog (Askbox submission backend arrives in P4) */}
      <PaperDialog
        open={askboxDialogOpen}
        onClose={() => setAskboxDialogOpen(false)}
        title={`${profile.author.displayName} · ${copy.tabAskbox}`}
        eyebrow={copy.eyebrow}
      >
        <div className="flex flex-col gap-3">
          <p className="m-0 font-[family-name:var(--font-body-serif)] text-[0.94rem] leading-[1.8] text-[var(--ink-secondary)]">
            {p2Copy.askboxComposeHint}
          </p>
          <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            {SITE_COPY.pages.reviews.askboxLimitHint}
          </p>
        </div>
      </PaperDialog>
    </div>
  );
}
