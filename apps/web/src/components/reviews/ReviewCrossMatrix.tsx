"use client";

/**
 * Collapsible Panorama Cross-Matrix (`06 §3.1`, `D09`, `modern-web-guidance` `responsive-table`):
 * - Sticky column headers & sticky first-column work headers inside keyboard-scrollable region (`tabIndex={0}`).
 * - Displays review density (`·` / `▪` / `◉`) and optional pass-vote glyphs (`✓` / `×` / `—`), NEVER auto-concluding finalists.
 * - Chinese column headers strictly `>= 12px` `--font-ui 500`.
 */

import { useMemo } from "react";
import type { ReviewMatrixRowDto, ReviewWorkGroupDto, SiteCopyCatalog } from "@powlshaw/contracts";
import { formatSiteCopy, P4_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface ReviewCrossMatrixProps {
  readonly matrixRows: readonly ReviewMatrixRowDto[];
  readonly workGroups: readonly ReviewWorkGroupDto[];
  readonly enablePassTicket: boolean;
  readonly onSelectWorkSlug: (workSlug: string) => void;
  readonly siteCopy?: SiteCopyCatalog;
}

interface AggregatedJudgeColumn {
  readonly key: string;
  readonly label: string;
  readonly reviewCount: number;
}

function voteGlyph(vote: "pass" | "fail" | "abstain" | null): string {
  if (vote === "pass") return "✓";
  if (vote === "fail") return "×";
  if (vote === "abstain") return "—";
  return "";
}

export function ReviewCrossMatrix({
  matrixRows,
  workGroups,
  enablePassTicket,
  onSelectWorkSlug,
  siteCopy = SITE_COPY,
}: Readonly<ReviewCrossMatrixProps>) {
  const revCopy = siteCopy.pages.reviews;
  const p4 = P4_UI_COPY.reviews;

  // Aggregate display-name columns across visible workGroups so historical unbound judges align cleanly by column
  const { columns, rowCellsByWorkSlug, totalReviews } = useMemo(() => {
    const colCounts = new Map<string, { label: string; count: number }>();
    const cellLookup = new Map<
      string,
      Map<string, { density: "short" | "long"; passVote: "pass" | "fail" | "abstain" | null }>
    >();
    let reviewTotal = 0;

    for (const group of workGroups) {
      if (group.work.kind !== "work") continue;
      const slug = group.work.workSlug;
      const map = new Map<
        string,
        { density: "short" | "long"; passVote: "pass" | "fail" | "abstain" | null }
      >();
      for (const rev of group.reviews) {
        reviewTotal += 1;
        const colKey = rev.isBoundJudge
          ? rev.reviewerTrailKey
          : `alias:${rev.judgeDisplayName.trim().toLowerCase() || rev.reviewRef}`;
        const label = rev.judgeDisplayName || p4.freeAliasBadge;
        const cur = colCounts.get(colKey);
        colCounts.set(colKey, { label, count: (cur?.count ?? 0) + 1 });
        map.set(colKey, {
          density: rev.isLongReview ? "long" : "short",
          passVote: rev.passVote,
        });
      }
      cellLookup.set(slug, map);
    }

    const sortedCols: AggregatedJudgeColumn[] = [...colCounts.entries()]
      .map(([key, val]) => ({ key, label: val.label, reviewCount: val.count }))
      .sort((a, b) => b.reviewCount - a.reviewCount || a.label.localeCompare(b.label))
      .slice(0, 32);

    return {
      columns: sortedCols,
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
        <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
          {p4.matrixLegend}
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
              const workSlug = row.entry.workSlug;
              const cellMap = rowCellsByWorkSlug.get(workSlug);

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
                      className="inline-flex min-h-[44px] max-w-[200px] cursor-pointer items-baseline gap-1.5 truncate border-0 bg-transparent p-0 text-left font-[family-name:var(--font-display-serif)] text-[0.88rem] text-[var(--ink-primary)] hover:text-[var(--accent-vermilion-ink)] hover:underline lg:min-h-[34px]"
                    >
                      <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {String(row.entry.indexLabel).padStart(2, "0")}
                      </span>
                      <span className="truncate">{row.entry.title}</span>
                    </button>
                  </th>

                  {enablePassTicket ? (
                    <td className="border-b border-[var(--border-hair)] px-2.5 py-2 text-center font-[family-name:var(--font-mono)] text-[12px] whitespace-nowrap text-[var(--ink-secondary)] tabular-nums">
                      {row.voteSummary.passCount}/{row.voteSummary.failCount}/
                      {row.voteSummary.abstainCount}
                    </td>
                  ) : null}

                  {columns.map((col) => {
                    const cell = cellMap?.get(col.key);
                    const legacyCell = row.cellsByReviewerKey[col.key];
                    const density =
                      cell?.density ??
                      (legacyCell && legacyCell.density !== "none" ? legacyCell.density : null);
                    const vote = cell?.passVote ?? legacyCell?.passVote ?? null;
                    return (
                      <td
                        key={col.key}
                        className="border-b border-[var(--border-hair)] px-2.5 py-2 text-center font-[family-name:var(--font-mono)] text-[12px] whitespace-nowrap"
                      >
                        {density === "long" ? (
                          <span className="text-[var(--accent-vermilion-ink)]">
                            ◉{enablePassTicket ? voteGlyph(vote) : ""}
                          </span>
                        ) : density === "short" ? (
                          <span className="text-[var(--ink-primary)]">
                            ▪{enablePassTicket ? voteGlyph(vote) : ""}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-muted)]">·</span>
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
