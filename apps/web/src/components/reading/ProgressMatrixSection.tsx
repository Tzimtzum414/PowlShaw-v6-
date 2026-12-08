"use client";

import { useMemo, useState } from "react";
import type { ReadingProgressMatrixPrivateDto } from "@powlshaw/contracts";
import { Icon, PaperButton, PaperDialog, StatusNotice } from "@/components/primitives";
import { formatSiteCopy, P5_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface ProgressMatrixSectionProps {
  readonly bookSlug: string;
  readonly totalChapters: number;
  readonly enrolledMemberCount: number;
  readonly isLoggedIn: boolean;
  readonly actorUsername: string | null;
  readonly myEnrolledAuthorSlug: string | null;
  readonly matrix: ReadingProgressMatrixPrivateDto | null;
  readonly onMatrixUpdated: (next: ReadingProgressMatrixPrivateDto) => void;
  readonly onOpenEnroll: () => void;
}

/**
 * Private Collapsible Weekly Reading Progress Matrix (`07 §3.2`, `D75`).
 * - Strictly isolated in private `<Suspense>` — zero member rows exposed to un-enrolled or anonymous viewers.
 * - Uses soft `28×28px` ink/vermilion cells (`--surface-mark-done/reading/want`, zero black bricks)
 *   inside transparent `>= 44×44px` touch hit targets.
 * - Viewer's own row supports forward-push ("向前顺推标记至此章") with native `<dialog>` confirmation
 *   whenever `spoilerLockEnabled` is ON and advancing `> 1` chapter ahead.
 */
export function ProgressMatrixSection({
  bookSlug,
  totalChapters,
  enrolledMemberCount,
  isLoggedIn,
  actorUsername,
  myEnrolledAuthorSlug,
  matrix,
  onMatrixUpdated,
  onOpenEnroll,
}: Readonly<ProgressMatrixSectionProps>) {
  const readingCopy = SITE_COPY.pages.reading;
  const p5 = P5_UI_COPY.reading;

  const [expanded, setExpanded] = useState<boolean>(false);
  const [pendingConfirmChapter, setPendingConfirmChapter] = useState<number | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<{
    readonly variant: "success" | "error";
    readonly text: string;
  } | null>(null);

  const chapterIndices = useMemo(
    () => Array.from({ length: Math.max(0, totalChapters) }, (_, idx) => idx + 1),
    [totalChapters],
  );

  const myEnrollment = matrix?.myEnrollment ?? null;
  const isEnrolled = myEnrollment !== null;

  const executeForwardMark = async (targetChapter: number) => {
    if (!myEnrollment || !matrix || saving) return;
    setSaving(true);
    setNotice(null);
    const fillRange = Array.from({ length: targetChapter }, (_, idx) => idx + 1);
    const mergedCompleted = Array.from(
      new Set([...myEnrollment.completedChapterIndices, ...fillRange]),
    ).sort((a, b) => a - b);
    const nextLastChapter = Math.max(myEnrollment.lastChapterIndex, targetChapter);

    try {
      const response = await fetch(`/api/reading/${encodeURIComponent(bookSlug)}/progress`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookSlug,
          lastChapterIndex: nextLastChapter,
          lastScrollParagraph: 0,
          completedChapterIndices: mergedCompleted,
          clientRecordedAt: new Date().toISOString(),
        }),
      });
      if (!response.ok) {
        setNotice({ variant: "error", text: SITE_COPY.errors.unexpectedErrorDescription });
        return;
      }
      const updated = (await response.json()) as {
        lastChapterIndex: number;
        lastScrollParagraph: number;
        completedChapterIndices: number[];
        spoilerLockEnabled: boolean;
      };

      const refreshedMatrixRes = await fetch(
        `/api/reading/${encodeURIComponent(bookSlug)}/matrix`,
        {
          cache: "no-store",
        },
      );
      if (refreshedMatrixRes.ok) {
        const refreshed = (await refreshedMatrixRes.json()) as ReadingProgressMatrixPrivateDto;
        onMatrixUpdated(refreshed);
      } else {
        onMatrixUpdated({
          ...matrix,
          myEnrollment: {
            lastChapterIndex: updated.lastChapterIndex,
            lastScrollParagraph: updated.lastScrollParagraph,
            completedChapterIndices: updated.completedChapterIndices,
            spoilerLockEnabled: updated.spoilerLockEnabled,
          },
        });
      }
      setNotice({
        variant: "success",
        text: formatSiteCopy(p5.matrixForwardSavedTemplate, { chapter: targetChapter }),
      });
    } catch {
      setNotice({ variant: "error", text: SITE_COPY.errors.serviceUnavailableDescription });
    } finally {
      setSaving(false);
      setPendingConfirmChapter(null);
    }
  };

  const handleSelfCellClick = (chapter: number) => {
    if (!myEnrollment || saving) return;
    const jumpDelta = chapter - myEnrollment.lastChapterIndex;
    if (myEnrollment.spoilerLockEnabled && jumpDelta > 1) {
      setPendingConfirmChapter(chapter);
      return;
    }
    void executeForwardMark(chapter);
  };

  if (!isEnrolled) {
    return (
      <section
        aria-label={readingCopy.progressMatrixTitle}
        className="border border-dashed border-[var(--border-control)] bg-[var(--bg-whisper)] px-5 py-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="m-0 flex items-center gap-2 font-[family-name:var(--font-display-serif)] text-[1.02rem] font-normal text-[var(--ink-primary)]">
              <Icon name="grid-3x3" size={15} className="text-[var(--ink-muted)]" />
              <span>{readingCopy.progressMatrixTitle}</span>
            </h2>
            <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              {formatSiteCopy(readingCopy.publicEnrolledCountTemplate, {
                count: enrolledMemberCount,
              })}
              {" · "}
              {p5.matrixPrivateNotice}
            </p>
          </div>
          {isLoggedIn ? (
            <PaperButton variant="secondary" onClick={onOpenEnroll}>
              {readingCopy.enrollAction}
            </PaperButton>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={readingCopy.progressMatrixTitle}
      className="border border-[var(--border-hair)] bg-[var(--bg-sheet)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 flex items-center gap-2 font-[family-name:var(--font-display-serif)] text-[1.05rem] font-normal text-[var(--ink-primary)]">
            <Icon name="grid-3x3" size={15} className="text-[var(--accent-vermilion-ink)]" />
            <span>{readingCopy.progressMatrixTitle}</span>
          </h2>
          <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            {p5.matrixEnrolledHint}
          </p>
        </div>

        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 border border-[var(--border-control)] bg-transparent px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
        >
          <span>{expanded ? p5.matrixCollapseLabel : p5.matrixExpandLabel}</span>
          <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14} />
        </button>
      </div>

      {expanded && matrix ? (
        <div className="border-t border-[var(--border-hair)] px-5 py-4">
          {notice ? (
            <div className="mb-3">
              <StatusNotice variant={notice.variant}>{notice.text}</StatusNotice>
            </div>
          ) : null}

          <div className="mb-3 flex flex-wrap items-center gap-4 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3.5 w-3.5 border border-[var(--border-mark-done)] bg-[var(--surface-mark-done)]"
              />
              <span>{p5.matrixLegendDone}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3.5 w-3.5 border border-[var(--border-mark-reading)] bg-[var(--surface-mark-reading)]"
              />
              <span>{p5.matrixLegendCurrent}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-3.5 w-3.5 border border-[var(--border-mark-want)] bg-[var(--surface-mark-want)]"
              />
              <span>{p5.matrixLegendUnread}</span>
            </span>
          </div>

          {chapterIndices.length > 0 ? (
            <div className="ps-matrix-wrap ps-thin-scroll">
              <table className="ps-matrix-table">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="min-w-[120px] px-3 py-2 text-left font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]"
                    >
                      {readingCopy.eyebrow}
                    </th>
                    {chapterIndices.map((chapter) => (
                      <th
                        key={chapter}
                        scope="col"
                        className="px-1 py-2 text-center font-[family-name:var(--font-en)] text-[12px] font-normal text-[var(--ink-muted)] tabular-nums"
                      >
                        {String(chapter).padStart(2, "0")}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.memberProgressRows.map((row, rowIndex) => {
                    const isSelf =
                      (myEnrolledAuthorSlug !== null && row.authorSlug === myEnrolledAuthorSlug) ||
                      (myEnrolledAuthorSlug === null &&
                        actorUsername !== null &&
                        row.displayName === actorUsername);
                    const doneSet = new Set(
                      isSelf ? myEnrollment.completedChapterIndices : row.completedChapterIndices,
                    );
                    const frontier = isSelf ? myEnrollment.lastChapterIndex : row.lastChapterIndex;

                    return (
                      <tr
                        key={`${row.authorSlug ?? row.displayName}-${rowIndex}`}
                        className="border-t border-[var(--border-hair)]"
                      >
                        <th
                          scope="row"
                          className="px-3 py-1.5 text-left font-[family-name:var(--font-ui)] text-[12px] font-medium whitespace-nowrap text-[var(--ink-primary)]"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <span>{row.displayName}</span>
                            {isSelf ? (
                              <span className="border border-[var(--accent-vermilion)] px-1 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-none text-[var(--accent-vermilion-ink)]">
                                {p5.matrixSelfBadge}
                              </span>
                            ) : null}
                          </span>
                        </th>
                        {chapterIndices.map((chapter) => {
                          const isDone = doneSet.has(chapter);
                          const isCurrent = !isDone && chapter === frontier;
                          const stateLabel = isDone
                            ? p5.matrixStateDone
                            : isCurrent
                              ? p5.matrixStateCurrent
                              : p5.matrixStateUnread;
                          const cellBoxClass = isDone
                            ? "border-[var(--border-mark-done)] bg-[var(--surface-mark-done)] text-[var(--ink-primary)]"
                            : isCurrent
                              ? "border-[var(--border-mark-reading)] bg-[var(--surface-mark-reading)] text-[var(--accent-vermilion-ink)]"
                              : "border-[var(--border-mark-want)] bg-[var(--surface-mark-want)] text-[var(--ink-muted)]";

                          return (
                            <td key={chapter} className="p-0 text-center">
                              {isSelf ? (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handleSelfCellClick(chapter)}
                                  aria-label={formatSiteCopy(p5.matrixCellAriaTemplate, {
                                    chapter,
                                    state: stateLabel,
                                  })}
                                  title={formatSiteCopy(p5.matrixCellAriaTemplate, {
                                    chapter,
                                    state: stateLabel,
                                  })}
                                  className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border-0 bg-transparent p-1.5 hover:bg-[var(--bg-whisper)] disabled:cursor-not-allowed"
                                >
                                  <span
                                    className={`inline-flex h-[28px] w-[28px] items-center justify-center border font-[family-name:var(--font-en)] text-[12px] leading-none tabular-nums transition-colors duration-[140ms] ${cellBoxClass}`}
                                  >
                                    {chapter}
                                  </span>
                                </button>
                              ) : (
                                <span
                                  aria-label={formatSiteCopy(p5.matrixCellAriaTemplate, {
                                    chapter,
                                    state: stateLabel,
                                  })}
                                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-1.5"
                                >
                                  <span
                                    className={`inline-flex h-[28px] w-[28px] items-center justify-center border font-[family-name:var(--font-en)] text-[12px] leading-none tabular-nums ${cellBoxClass}`}
                                  >
                                    {chapter}
                                  </span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* D75 Forward-Push Confirmation Dialog when Spoiler Lock is ON and jumping > 1 chapter */}
      <PaperDialog
        open={pendingConfirmChapter !== null}
        onClose={() => setPendingConfirmChapter(null)}
        title={p5.matrixForwardDialogTitle}
        closedBy="closerequest"
        footer={
          <>
            <PaperButton
              variant="secondary"
              data-dialog-autofocus=""
              onClick={() => setPendingConfirmChapter(null)}
            >
              {p5.matrixForwardCancelAction}
            </PaperButton>
            <PaperButton
              variant="primary"
              disabled={saving}
              onClick={() => {
                if (pendingConfirmChapter !== null) {
                  void executeForwardMark(pendingConfirmChapter);
                }
              }}
            >
              {p5.matrixForwardConfirmAction}
            </PaperButton>
          </>
        }
      >
        <p className="m-0 font-[family-name:var(--font-body-serif)] leading-[1.85] text-[var(--ink-primary)]">
          {pendingConfirmChapter !== null
            ? formatSiteCopy(readingCopy.forwardMarkConfirmTemplate, {
                chapter: pendingConfirmChapter,
              })
            : ""}
        </p>
      </PaperDialog>
    </section>
  );
}
