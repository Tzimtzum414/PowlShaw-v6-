"use client";

import { useMemo } from "react";
import type { ReviewMatrixRowDto, ReviewWorkGroupDto, SiteCopyCatalog } from "@powlshaw/contracts";
import { formatSiteCopy, P4_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface ReviewCrossMatrixProps {
  readonly matrixRows: readonly ReviewMatrixRowDto[];
  readonly workGroups: readonly ReviewWorkGroupDto[];
  readonly enablePassTicket: boolean;
  readonly onSelectWorkSlug: (workSlug: string) => void;
  readonly onSelectReview?: ((workSlug: string, reviewRef: string) => void) | undefined;
  readonly siteCopy?: SiteCopyCatalog;
}

type PassVote = "pass" | "fail" | "abstain";

interface ReviewCell {
  readonly reviewRef: string;
  readonly passVote: PassVote | null;
}

const VOTE_MARKS = {
  pass: { glyph: "✓", className: "text-[var(--zone-salon-ink)]" },
  fail: { glyph: "×", className: "text-[var(--accent-vermilion-ink)]" },
  abstain: { glyph: "—", className: "text-[var(--ink-muted)]" },
} as const satisfies Record<PassVote, { glyph: string; className: string }>;

function MatrixFeatherGlyph({ vote }: { readonly vote: PassVote | null }) {
  const mark = vote === null ? null : VOTE_MARKS[vote];

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center gap-1 ${mark?.className ?? "text-[var(--ink-primary)]"}`}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 15 15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="square"
        strokeLinejoin="miter"
      >
        <path d="M12.5 2.5C9.5 2.7 6.5 4.7 4.7 8.1L3 12.5l4.4-1.7c3.4-1.8 5.4-4.8 5.1-8.3Z" />
        <path d="M3 12.5L9.5 6" />
      </svg>
      {mark ? <span>{mark.glyph}</span> : null}
    </span>
  );
}

function MatrixEmptyRing() {
  return (
    <svg aria-hidden="true" className="inline-block" width="12" height="12" viewBox="0 0 12 12">
      <circle
        cx="6"
        cy="6"
        r="1.75"
        fill="none"
        stroke="var(--border-control)"
        strokeWidth="1.15"
      />
    </svg>
  );
}

export function ReviewCrossMatrix({
  matrixRows,
  workGroups,
  enablePassTicket,
  onSelectWorkSlug,
  onSelectReview,
  siteCopy = SITE_COPY,
}: Readonly<ReviewCrossMatrixProps>) {
  const revCopy = siteCopy.pages.reviews;
  const p4 = P4_UI_COPY.reviews;

  const { columns, rowCellsByWorkSlug, totalReviews } = useMemo(() => {
    const columnCounts = new Map<string, { label: string; reviewCount: number }>();
    const cellLookup = new Map<string, Map<string, ReviewCell>>();
    let reviewTotal = 0;

    for (const group of workGroups) {
      if (group.work.kind !== "work") continue;
      const cells = new Map<string, ReviewCell>();

      for (const review of group.reviews) {
        reviewTotal += 1;
        const columnKey = review.isBoundJudge
          ? review.reviewerTrailKey
          : `alias:${review.judgeDisplayName.trim().toLowerCase() || review.reviewRef}`;
        const column = columnCounts.get(columnKey);
        columnCounts.set(columnKey, {
          label: review.judgeDisplayName || p4.freeAliasBadge,
          reviewCount: (column?.reviewCount ?? 0) + 1,
        });
        cells.set(columnKey, { reviewRef: review.reviewRef, passVote: review.passVote });
      }

      cellLookup.set(group.work.workSlug, cells);
    }

    const sortedColumns = [...columnCounts.entries()]
      .map(([key, column]) => ({ key, ...column }))
      .sort((a, b) => b.reviewCount - a.reviewCount || a.label.localeCompare(b.label))
      .slice(0, 32);

    return {
      columns: sortedColumns,
      rowCellsByWorkSlug: cellLookup,
      totalReviews: reviewTotal,
    };
  }, [p4.freeAliasBadge, workGroups]);

  return (
    <section
      aria-label={p4.matrixHeading}
      className="border border-[var(--border-control)] bg-[var(--bg-sheet)] p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="m-0 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)]">
            {p4.matrixHeading}
          </h3>
          <p className="mt-1 mb-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            {formatSiteCopy(revCopy.matrixStatsTemplate, {
              works: matrixRows.length,
              judges: columns.length,
              reviews: totalReviews,
            })}
          </p>
        </div>
        <span className="inline-flex flex-wrap items-center gap-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
          {p4.matrixLegend.split(/(羽印(?= 已评)|空环(?= 未评))/).map((part, index) => {
            if (part === "羽印") {
              return <MatrixFeatherGlyph key={index} vote={null} />;
            }
            return part === "空环" ? <MatrixEmptyRing key={index} /> : part;
          })}
        </span>
      </div>

      <div tabIndex={0} role="region" aria-label={p4.matrixHeading} className="ps-matrix-wrap">
        <table className="ps-matrix-table text-left">
          <thead>
            <tr>
              <th
                scope="col"
                className="min-w-[160px] px-3 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]"
              >
                {p4.matrixWorkCol}
              </th>
              {enablePassTicket ? (
                <th
                  scope="col"
                  className="px-2.5 py-2 text-center font-[family-name:var(--font-ui)] text-[12px] font-medium whitespace-nowrap text-[var(--ink-muted)]"
                >
                  {p4.matrixVotesCol}
                </th>
              ) : null}
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  title={`${col.label}（${col.reviewCount}）`}
                  className="max-w-[96px] truncate px-2.5 py-2 text-center font-[family-name:var(--font-ui)] text-[12px] font-medium whitespace-nowrap text-[var(--ink-secondary)]"
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrixRows.map((row) => {
              if (row.entry.kind !== "work") {
                return (
                  <tr key={row.rowKey} className="border-b border-[var(--border-hair)]">
                    <th
                      scope="row"
                      colSpan={columns.length + (enablePassTicket ? 2 : 1)}
                      className="px-3 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]"
                    >
                      {row.entry.label}
                    </th>
                  </tr>
                );
              }

              const { workSlug, title, indexLabel } = row.entry;
              const cells = rowCellsByWorkSlug.get(workSlug);

              return (
                <tr
                  key={row.rowKey}
                  className="border-b border-[var(--border-hair)] hover:bg-[var(--bg-whisper)]"
                >
                  <th
                    scope="row"
                    className="border-b border-[var(--border-hair)] px-3 py-2 font-normal"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectWorkSlug(workSlug)}
                      className="inline-flex min-h-[44px] min-w-[44px] max-w-[200px] cursor-pointer items-baseline gap-1.5 truncate border-0 bg-transparent p-0 text-left font-[family-name:var(--font-display-serif)] text-[0.88rem] text-[var(--ink-primary)] hover:text-[var(--accent-vermilion-ink)] hover:underline"
                    >
                      <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {String(indexLabel).padStart(2, "0")}
                      </span>
                      <span className="truncate">{title}</span>
                    </button>
                  </th>

                  {enablePassTicket ? (
                    <td className="border-b border-[var(--border-hair)] px-2.5 py-2 text-center font-[family-name:var(--font-mono)] text-[12px] whitespace-nowrap text-[var(--ink-secondary)] tabular-nums">
                      {row.voteSummary.passCount}/{row.voteSummary.failCount}/
                      {row.voteSummary.abstainCount}
                    </td>
                  ) : null}

                  {columns.map((col) => {
                    const cell = cells?.get(col.key);
                    const vote = enablePassTicket ? (cell?.passVote ?? null) : null;
                    const voteMark = vote === null ? null : VOTE_MARKS[vote];

                    return (
                      <td
                        key={col.key}
                        className="border-b border-[var(--border-hair)] px-1 text-center font-[family-name:var(--font-mono)] text-[12px] whitespace-nowrap"
                      >
                        {cell ? (
                          <button
                            type="button"
                            aria-label={`${title} · ${col.label} · ${p4.matrixReviewAction}${
                              voteMark ? ` ${voteMark.glyph}` : ""
                            }`}
                            onClick={() =>
                              onSelectReview
                                ? onSelectReview(workSlug, cell.reviewRef)
                                : onSelectWorkSlug(workSlug)
                            }
                            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1 border-0 bg-transparent text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-vermilion-ink)]"
                          >
                            <MatrixFeatherGlyph vote={vote} />
                          </button>
                        ) : (
                          <MatrixEmptyRing />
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
    </section>
  );
}
