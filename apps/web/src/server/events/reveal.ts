/**
 * 05 §R4 / D22 — short reveal transaction.
 *
 * Revealing credits is only meaningful for a still-public work: the askbox may
 * move `answered_held → answered_public` solely when the work itself is
 * `published`. A work that was taken down or withdrawn between sealing and the
 * reveal ceremony keeps its answers held, and the first-byte/read projections
 * re-check the live `works.visibility` instead of trusting the answer status.
 *
 * The caller owns the surrounding transaction, the `after()` FTS rebuild and
 * the tag drain, so this helper stays pure and testable.
 */
import { CACHE_TAGS, type CacheTag } from "@powlshaw/contracts";

import type { LibsqlClient } from "../../../../../packages/db/src/client";
import { rebuildReviewSearchDocument } from "../search/documents.ts";

type Executor = Pick<LibsqlClient, "execute">;

/**
 * Spec 01 §R7 — a sealed review document carries only the shared stage alias, so
 * the same transaction that flips the work to `published` must rebuild each of its
 * review documents with the real title. Chapters and the work doc converge through
 * `needs_search_reindex` + the cron drain; review titles would otherwise stay
 * alias-only forever because the work reindex does not touch `review` docs.
 */
async function rebuildWorkReviewDocuments(
  tx: Executor,
  workIds: readonly string[],
  nowIso: string,
): Promise<void> {
  if (workIds.length === 0) return;
  const placeholders = workIds.map(() => "?").join(", ");
  const reviews = await tx.execute({
    sql: `SELECT r.id
            FROM reviews r
            JOIN event_submissions es ON es.id = r.submission_id
           WHERE es.work_id IN (${placeholders}) AND r.deleted_at IS NULL`,
    args: [...workIds],
  });
  for (const row of reviews.rows) {
    await rebuildReviewSearchDocument(tx, String(row["id"]), nowIso);
  }
}

/** Caller checks the writing cutoff; releasing a seal never reveals credits. */
export async function releaseEventSealsInTransaction(
  tx: Executor,
  eventId: string,
  nowIso: string,
): Promise<string[]> {
  const released = await tx.execute({
    sql: `UPDATE works
             SET visibility = 'published', version = version + 1, needs_search_reindex = 1,
                 initial_published_at = COALESCE(initial_published_at, ?)
           WHERE visibility = 'submitted_sealed'
             AND id IN (SELECT work_id FROM event_submissions
                         WHERE event_id = ? AND advancement_status <> 'withdrawn')
           RETURNING id, slug`,
    args: [nowIso, eventId],
  });
  if (released.rows.length > 0) {
    await rebuildWorkReviewDocuments(
      tx,
      released.rows.map((row) => String(row["id"])),
      nowIso,
    );
  }
  return released.rows.map((row) => String(row["slug"]));
}

export interface RevealWorkResult {
  readonly ok: true;
  readonly workId: string;
  readonly workSlug: string;
  readonly published: boolean;
  readonly creditsRevealed: number;
  readonly askboxItemsPublished: number;
  readonly cacheTags: CacheTag[];
}

export type RevealWorkFailureCode = "not_found" | "not_public" | "not_submitted";

export interface RevealWorkFailure {
  readonly ok: false;
  readonly code: RevealWorkFailureCode;
}

export type RevealWorkOutcome = RevealWorkResult | RevealWorkFailure;

const ONE_PUBLIC_WORK = "SELECT id FROM works WHERE id = ? AND visibility = 'published'";
const PUBLIC_EVENT_WORKS = `SELECT w.id FROM event_submissions es JOIN works w ON w.id = es.work_id
                             WHERE es.event_id = ? AND es.advancement_status <> 'withdrawn'
                               AND w.visibility = 'published'`;

async function revealPublishedScope(
  tx: Executor,
  workScope: typeof ONE_PUBLIC_WORK | typeof PUBLIC_EVENT_WORKS,
  scopeRef: string,
  eventId: string | null,
  nowIso: string = new Date().toISOString(),
): Promise<{
  revealedWorks: number;
  creditsRevealed: number;
  askboxItemsPublished: number;
  cacheTags: CacheTag[];
}> {
  const works = await tx.execute({
    sql: `UPDATE works SET needs_search_reindex = 1 WHERE id IN (${workScope}) RETURNING id, slug`,
    args: [scopeRef],
  });
  if (works.rows.length === 0) {
    return { revealedWorks: 0, creditsRevealed: 0, askboxItemsPublished: 0, cacheTags: [] };
  }
  await rebuildWorkReviewDocuments(
    tx,
    works.rows.map((row) => String(row["id"])),
    nowIso,
  );

  const credits = await tx.execute({
    sql: `UPDATE work_authors SET is_revealed = 1
           WHERE is_revealed <> 1 AND work_id IN (${workScope})`,
    args: [scopeRef],
  });
  const authors = await tx.execute({
    sql: `WITH scope AS (${workScope})
          SELECT a.slug FROM work_authors wa JOIN authors a ON a.id = wa.author_id
           WHERE wa.work_id IN (SELECT id FROM scope)
          UNION
          SELECT a.slug FROM askbox_items i JOIN authors a ON a.id = i.target_author_id
           WHERE i.target_work_id IN (SELECT id FROM scope) AND i.status = 'answered_held'
             AND (? IS NULL OR i.target_event_id = ?)`,
    args: [scopeRef, eventId, eventId],
  });
  // Revealing one event must not publish held answers from another event in
  // which the same work appears. Public reads also recheck work visibility.
  const askbox = await tx.execute({
    sql: `UPDATE askbox_items SET status = 'answered_public'
           WHERE status = 'answered_held' AND target_work_id IN (${workScope})
             AND (? IS NULL OR target_event_id = ?)`,
    args: [scopeRef, eventId, eventId],
  });
  const events = await tx.execute({
    sql: `SELECT DISTINCT e.slug, e.id
            FROM event_submissions es JOIN events e ON e.id = es.event_id
           WHERE es.work_id IN (${workScope})`,
    args: [scopeRef],
  });
  const cacheTags = new Set<CacheTag>([
    CACHE_TAGS.feed(),
    CACHE_TAGS.searchFacets(),
    CACHE_TAGS.wander(),
    CACHE_TAGS.home(),
    CACHE_TAGS.reviewsIndex(),
    CACHE_TAGS.eventsIndex(),
  ]);
  for (const row of works.rows) cacheTags.add(CACHE_TAGS.work(String(row["slug"])));
  for (const row of authors.rows) cacheTags.add(CACHE_TAGS.author(String(row["slug"])));
  for (const row of events.rows) {
    cacheTags.add(CACHE_TAGS.event(String(row["slug"])));
    cacheTags.add(CACHE_TAGS.reviews(String(row["id"])));
  }
  return {
    revealedWorks: works.rows.length,
    creditsRevealed: credits.rowsAffected,
    askboxItemsPublished: askbox.rowsAffected,
    cacheTags: [...cacheTags],
  };
}

/** Fixed number of SQL statements regardless of the number of submissions. */
export async function revealEventCreditsInTransaction(
  tx: Executor,
  eventId: string,
): Promise<{ revealedWorks: number; cacheTags: CacheTag[] }> {
  return revealPublishedScope(tx, PUBLIC_EVENT_WORKS, eventId, eventId);
}

export async function revealWorkCreditsInTransaction(
  tx: Executor,
  workId: string,
  options: { readonly eventId?: string } = {},
): Promise<RevealWorkOutcome> {
  const workResult = await tx.execute({
    sql: "SELECT slug, visibility FROM works WHERE id = ? LIMIT 1",
    args: [workId],
  });
  const work = workResult.rows[0];
  if (work === undefined) return { ok: false, code: "not_found" };
  if (work["visibility"] !== "published") return { ok: false, code: "not_public" };

  if (options.eventId !== undefined) {
    const submission = await tx.execute({
      sql: `SELECT 1 FROM event_submissions
             WHERE event_id = ? AND work_id = ? AND advancement_status <> 'withdrawn' LIMIT 1`,
      args: [options.eventId, workId],
    });
    if (submission.rows.length === 0) return { ok: false, code: "not_submitted" };
  }

  const revealed = await revealPublishedScope(tx, ONE_PUBLIC_WORK, workId, options.eventId ?? null);
  return {
    ok: true,
    workId,
    workSlug: String(work["slug"]),
    published: true,
    creditsRevealed: revealed.creditsRevealed,
    askboxItemsPublished: revealed.askboxItemsPublished,
    cacheTags: revealed.cacheTags,
  };
}
