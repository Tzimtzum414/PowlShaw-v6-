"use client";

import { useState } from "react";
import Link from "next/link";
import type {
  PrivateWorkViewerStateDto,
  WorkBacklinksDto,
  WorkReadingViewDto,
} from "@powlshaw/contracts";
import { P2_UI_COPY, SITE_COPY, formatSiteCopy } from "@/config/site-copy";
import {
  HairlineInput,
  HairlineSelect,
  HairlineTextarea,
  Icon,
  PaperButton,
  StatusNotice,
} from "@/components/primitives";
import { useBinderyBasket } from "@/lib/ui/bindery-basket";
import { formatRetryAfterMessage, parseRetryAfterSeconds } from "@/lib/ui/rate-limit-notice";

export interface WorkBacklinksBarProps {
  workSlug: string;
  backlinks: WorkBacklinksDto;
  adjacentNavigation: WorkReadingViewDto["adjacentNavigation"];
  markSummary: WorkReadingViewDto["markSummary"];
  viewerState: PrivateWorkViewerStateDto | null;
  isLoggedIn: boolean;
}

type ReadStatusValue = "wish" | "reading" | "done" | null;

/**
 * End-of-Work Four-Way Silent Intertextual Backlinks + Adjacent Volume & Random Stroll (`04 §3.2`, V6 Innovation ③, `D75`).
 * Automatically hides empty backlink items so zero empty shells or visual noise remain.
 */
export function WorkBacklinksBar({
  workSlug,
  backlinks,
  adjacentNavigation,
  markSummary,
  viewerState,
  isLoggedIn,
}: Readonly<WorkBacklinksBarProps>) {
  const workCopy = SITE_COPY.pages.work;
  const p2Work = P2_UI_COPY.work;
  const basket = useBinderyBasket();

  const [expandAllSalon, setExpandAllSalon] = useState(false);
  const [liked, setLiked] = useState<boolean>(viewerState?.myMark?.liked ?? false);
  const [likesCount, setLikesCount] = useState<number>(markSummary.likesCount);
  const [readStatus, setReadStatus] = useState<ReadStatusValue>(
    viewerState?.myMark?.readStatus ?? null,
  );
  const [tagsInput, setTagsInput] = useState<string>(viewerState?.myMark?.tags.join(" ") ?? "");
  const [shortMemo, setShortMemo] = useState<string>(viewerState?.myMark?.shortMemo ?? "");
  const [isPublic, setIsPublic] = useState<boolean>(viewerState?.myMark?.isPublic ?? true);
  const [selectedAuthorSlug, setSelectedAuthorSlug] = useState<string>(
    viewerState?.myMark?.authorSlug ?? viewerState?.ownAuthors[0]?.slug ?? "",
  );
  const [markEditorOpen, setMarkEditorOpen] = useState<boolean>(false);
  const [savingMark, setSavingMark] = useState<boolean>(false);
  const [notice, setNotice] = useState<{
    variant: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const [prevViewerState, setPrevViewerState] = useState(viewerState);
  if (prevViewerState !== viewerState) {
    setPrevViewerState(viewerState);
    if (viewerState) {
      setLiked(viewerState.myMark?.liked ?? false);
      setReadStatus(viewerState.myMark?.readStatus ?? null);
      setTagsInput(viewerState.myMark?.tags.join(" ") ?? "");
      setShortMemo(viewerState.myMark?.shortMemo ?? "");
      setIsPublic(viewerState.myMark?.isPublic ?? true);
      setSelectedAuthorSlug(
        viewerState.myMark?.authorSlug ?? viewerState.ownAuthors[0]?.slug ?? "",
      );
    }
  }

  const inBasket = basket.has(workSlug);

  const persistMark = async (overrides?: { liked?: boolean; readStatus?: ReadStatusValue }) => {
    if (!isLoggedIn) {
      setNotice({ variant: "info", text: p2Work.markLoginHint });
      return;
    }
    const nextLiked = overrides?.liked ?? liked;
    const nextStatus = overrides?.readStatus !== undefined ? overrides.readStatus : readStatus;
    const parsedTags = tagsInput
      .split(/[\s,，、]+/u)
      .map((t) => t.trim())
      .filter((t) => t.length > 0)
      .slice(0, 5);

    setSavingMark(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/works/${encodeURIComponent(workSlug)}/mark`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetType: "work",
          targetSlug: workSlug,
          authorSlug: selectedAuthorSlug || null,
          liked: nextLiked,
          readStatus: nextStatus,
          tags: parsedTags,
          shortMemo: shortMemo.trim(),
          isPublic,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          error?: string;
          retryAfterSeconds?: number;
        };
        if (res.status === 429 || err.error === "rate_limited") {
          const seconds = parseRetryAfterSeconds(res, err);
          setNotice({ variant: "error", text: formatRetryAfterMessage(seconds) });
        } else {
          setNotice({
            variant: "error",
            text: `保存阅读标记失败（${err.error ?? res.status}）。`,
          });
        }
        return;
      }

      if (overrides?.liked !== undefined && overrides.liked !== liked) {
        setLikesCount((c) => Math.max(0, c + (overrides.liked ? 1 : -1)));
        setLiked(overrides.liked);
      }
      if (overrides?.readStatus !== undefined) {
        setReadStatus(overrides.readStatus);
      }
      setNotice({ variant: "success", text: p2Work.markSavedNotice });
    } catch {
      setNotice({ variant: "error", text: P2_UI_COPY.auth.errorNetwork });
    } finally {
      setSavingMark(false);
    }
  };

  const handleToggleBasket = () => {
    const outcome = basket.toggle(workSlug);
    if (outcome === "full") {
      setNotice({ variant: "error", text: p2Work.basketFullNotice });
    } else if (outcome === "added") {
      setNotice({ variant: "success", text: p2Work.basketAddedNotice });
    } else {
      setNotice({ variant: "info", text: p2Work.basketRemovedNotice });
    }
  };

  const visibleSalonEchoes = expandAllSalon
    ? backlinks.salonEchoes
    : backlinks.salonEchoes.slice(0, 3);
  const hasAdjacentRow = Boolean(
    adjacentNavigation.prevWork || adjacentNavigation.nextWork || adjacentNavigation.randomWorkHref,
  );

  return (
    <section
      aria-label={workCopy.backlinksHeading}
      className="mt-[var(--spacing-2)] border-t border-[var(--border-hair)] pt-[var(--spacing-1)]"
    >
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
          {workCopy.backlinksHeading}
        </h2>
        {markSummary.topTags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 font-[family-name:var(--font-marginalia)] text-[0.84rem] text-[var(--ink-muted)]">
            {markSummary.topTags.slice(0, 4).map((t) => (
              <span key={t.tag}>#{t.tag}</span>
            ))}
          </div>
        ) : null}
      </div>

      {/* Backlinks 1 & 2: Volume + Event Reviews (auto-hidden when null) */}
      {backlinks.volume || backlinks.eventReviews ? (
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[var(--border-hair)] pb-4 font-[family-name:var(--font-ui)] text-[12.5px] font-medium">
          {backlinks.volume ? (
            <div className="flex items-center gap-2">
              <span className="text-[var(--ink-muted)]">{workCopy.backlinkVolumeLabel}</span>
              <Link
                href={backlinks.volume.href}
                className="text-[var(--ink-primary)] no-underline underline-offset-[0.2em] hover:text-[var(--accent-vermilion-ink)] hover:underline"
              >
                {backlinks.volume.title}
              </Link>
            </div>
          ) : null}

          {backlinks.eventReviews && backlinks.eventReviews.count > 0 ? (
            <Link
              href={backlinks.eventReviews.href}
              className="inline-flex min-h-[36px] items-center gap-1 text-[var(--accent-vermilion-ink)] no-underline underline-offset-[0.2em] hover:underline"
            >
              <span>
                {formatSiteCopy(workCopy.backlinkReviewsTemplate, {
                  count: backlinks.eventReviews.count,
                })}
              </span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* Backlink 3: Salon Echoes (`NOTES` / `THREADS`, strictly audience-filtered by server) */}
      {backlinks.salonEchoes.length > 0 ? (
        <div className="mb-4 border-b border-[var(--border-hair)] pb-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--zone-salon-ink)]">
              {workCopy.backlinkSalonHeading}
              <span className="ml-1.5 font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] tabular-nums">
                {backlinks.totalSalonEchoCount}
              </span>
            </h3>
            {backlinks.salonEchoes.length > 3 ? (
              <button
                type="button"
                onClick={() => setExpandAllSalon((prev) => !prev)}
                className="min-h-[36px] cursor-pointer border-0 bg-transparent px-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:underline"
              >
                {expandAllSalon
                  ? p2Work.backlinkCollapseSalon
                  : formatSiteCopy(p2Work.backlinkExpandSalonTemplate, {
                      count: backlinks.salonEchoes.length - 3,
                    })}
              </button>
            ) : null}
          </div>

          <ul className="m-0 list-none space-y-2.5 p-0">
            {visibleSalonEchoes.map((echo) => (
              <li
                key={echo.postRef}
                className="border-l-2 border-[var(--zone-salon-accent)] bg-[var(--bg-whisper)] px-3 py-2"
              >
                <Link
                  href={echo.href}
                  className="block text-[var(--ink-primary)] no-underline hover:underline"
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium">
                    <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase text-[var(--zone-salon-ink)]">
                      {echo.channel}
                    </span>
                    {echo.title ? (
                      <span className="font-[family-name:var(--font-display-serif)] text-[0.92rem] text-[var(--ink-primary)]">
                        {echo.title}
                      </span>
                    ) : null}
                    <span className="text-[var(--ink-muted)]">· {echo.displayName}</span>
                    <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] tabular-nums">
                      {echo.dateLabel}
                    </span>
                  </div>
                  <p className="m-0 font-[family-name:var(--font-body-serif)] text-[0.88rem] leading-[1.65] text-[var(--ink-secondary)]">
                    {echo.excerpt}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Backlink 4: Single-Line Like, 3-State Reading Marks & Bindery Basket */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savingMark}
            aria-pressed={liked}
            onClick={() => void persistMark({ liked: !liked })}
            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 border px-3 transition-colors duration-[120ms] ${
              liked
                ? "border-[var(--accent-vermilion)] bg-[var(--surface-mark-reading)] text-[var(--accent-vermilion-ink)]"
                : "border-[var(--border-control)] bg-transparent text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Icon name="heart" size={14} />
            <span>{workCopy.likeAction}</span>
            <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums">
              {likesCount}
            </span>
          </button>

          <div className="inline-flex items-center border border-[var(--border-hair)]">
            {(
              [
                { value: "wish", label: workCopy.markWish },
                { value: "reading", label: workCopy.markReading },
                { value: "done", label: workCopy.markDone },
              ] as const
            ).map((opt) => {
              const active = readStatus === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={savingMark}
                  aria-pressed={active}
                  onClick={() => {
                    const next = active ? null : opt.value;
                    void persistMark({ readStatus: next });
                  }}
                  className={`inline-flex min-h-[44px] cursor-pointer items-center border-0 px-3 transition-colors duration-[120ms] ${
                    active
                      ? opt.value === "reading"
                        ? "bg-[var(--surface-mark-reading)] text-[var(--accent-vermilion-ink)]"
                        : "bg-[var(--surface-mark-done)] text-[var(--ink-primary)]"
                      : "bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-whisper)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {isLoggedIn ? (
            <button
              type="button"
              aria-expanded={markEditorOpen}
              onClick={() => setMarkEditorOpen((prev) => !prev)}
              className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-1.5 text-[12px] text-[var(--ink-secondary)] underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
            >
              [ {p2Work.markEditTrigger} ]
            </button>
          ) : null}
        </div>

        <button
          type="button"
          aria-pressed={inBasket}
          onClick={handleToggleBasket}
          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 border px-3 transition-colors duration-[120ms] ${
            inBasket
              ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-page)]"
              : "border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
          }`}
        >
          <Icon name="bookmark" size={14} />
          <span>
            {inBasket ? SITE_COPY.pages.search.removeFromBasket : workCopy.addToBasketAction}
          </span>
          {basket.count > 0 ? (
            <span className="font-[family-name:var(--font-mono)] text-[11px] tabular-nums">
              ({basket.count})
            </span>
          ) : null}
        </button>
      </div>

      {/* Inline Reading Mark Drawer (tags + 140-char memo -> syncs to author 28px reading wall) */}
      {markEditorOpen && isLoggedIn ? (
        <div className="mt-3 flex flex-col gap-3 border border-[var(--border-hair)] border-l-2 border-l-[var(--accent-vermilion)] bg-[var(--bg-whisper)] p-4">
          <p className="m-0 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)]">
            {workCopy.markDrawerTitle}
          </p>
          <HairlineInput
            label="氛围词（最多 5 枚）"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder={workCopy.markTagsPlaceholder}
          />
          <HairlineTextarea
            label="随手短评"
            rows={2}
            maxLength={140}
            value={shortMemo}
            onChange={(e) => setShortMemo(e.target.value)}
            placeholder={workCopy.markMemoPlaceholder}
          />
          {viewerState && viewerState.ownAuthors.length > 0 ? (
            <HairlineSelect
              label={p2Work.markAuthorLabel}
              value={selectedAuthorSlug}
              onChange={(e) => setSelectedAuthorSlug(e.target.value)}
            >
              {viewerState.ownAuthors.map((au) => (
                <option key={au.slug} value={au.slug}>
                  {au.displayName}
                </option>
              ))}
            </HairlineSelect>
          ) : null}
          <label className="flex min-h-[38px] cursor-pointer items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent-vermilion)]"
            />
            <span>{workCopy.markPublicLabel}</span>
          </label>
          <div className="flex items-center justify-end gap-2">
            <PaperButton variant="secondary" onClick={() => setMarkEditorOpen(false)}>
              {SITE_COPY.chrome.nav.mobileDrawerClose}
            </PaperButton>
            <PaperButton variant="primary" busy={savingMark} onClick={() => void persistMark()}>
              {workCopy.markSaveAction}
            </PaperButton>
          </div>
        </div>
      ) : null}

      {notice ? (
        <div className="mt-3">
          <StatusNotice variant={notice.variant}>{notice.text}</StatusNotice>
        </div>
      ) : null}

      {/* Adjacent Volume Works + `✜ 随机串门` Micro-Navigation (`04 §3.2`, `D75`) */}
      {hasAdjacentRow ? (
        <nav
          aria-label="卷内前后邻篇与随机串门"
          className="mt-5 grid grid-cols-1 items-center gap-2 border-t border-[var(--border-hair)] pt-4 font-[family-name:var(--font-ui)] text-[12.5px] font-medium sm:grid-cols-3"
        >
          <div className="text-left">
            {adjacentNavigation.prevWork ? (
              <Link
                href={adjacentNavigation.prevWork.href}
                className="inline-flex min-h-[44px] max-w-full flex-col justify-center text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline"
              >
                <span className="text-[12px] text-[var(--ink-muted)]">
                  {workCopy.prevWorkInVolume}
                </span>
                <span className="truncate font-[family-name:var(--font-display-serif)] text-[0.94rem] text-[var(--ink-primary)]">
                  {adjacentNavigation.prevWork.title}
                </span>
              </Link>
            ) : null}
          </div>

          <div className="text-left sm:text-center">
            {adjacentNavigation.randomWorkHref ? (
              <Link
                href={adjacentNavigation.randomWorkHref}
                aria-label={p2Work.randomStrollAria}
                className="inline-flex min-h-[44px] items-center justify-center px-3 text-[var(--accent-vermilion-ink)] no-underline underline-offset-[0.2em] hover:underline"
              >
                {workCopy.randomWalkAction}
              </Link>
            ) : null}
          </div>

          <div className="text-left sm:text-right">
            {adjacentNavigation.nextWork ? (
              <Link
                href={adjacentNavigation.nextWork.href}
                className="inline-flex min-h-[44px] max-w-full flex-col justify-center text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline sm:items-end"
              >
                <span className="text-[12px] text-[var(--ink-muted)]">
                  {workCopy.nextWorkInVolume}
                </span>
                <span className="truncate font-[family-name:var(--font-display-serif)] text-[0.94rem] text-[var(--ink-primary)]">
                  {adjacentNavigation.nextWork.title}
                </span>
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </section>
  );
}
