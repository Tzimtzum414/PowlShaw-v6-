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

type Executor = Pick<LibsqlClient, "execute">;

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

export async function revealWorkCreditsInTransaction(
  tx: Executor,
  workId: string,
  options: { readonly eventId?: string } = {},
): Promise<RevealWorkOutcome> {
  const workResult = await tx.execute({
    sql: "SELECT id, slug, visibility FROM works WHERE id = ? LIMIT 1",
    args: [workId],
  });
  const work = workResult.rows[0];
  if (work === undefined) return { ok: false, code: "not_found" };
  const slug = String(work["slug"]);
  const published = work["visibility"] === "published";
  if (!published) return { ok: false, code: "not_public" };

  if (options.eventId !== undefined) {
    const submission = await tx.execute({
      sql: "SELECT 1 AS present FROM event_submissions WHERE event_id = ? AND work_id = ? LIMIT 1",
      args: [options.eventId, workId],
    });
    if (submission.rows.length === 0) return { ok: false, code: "not_submitted" };
  }

  const credits = await tx.execute({
    sql: "UPDATE work_authors SET is_revealed = 1 WHERE work_id = ? AND is_revealed <> 1",
    args: [workId],
  });

  if (published) {
    await tx.execute({
      sql: "UPDATE works SET needs_search_reindex = 1 WHERE id = ? AND needs_search_reindex <> 1",
      args: [workId],
    });
  }

  const authors = await tx.execute({
    sql: `SELECT a.slug FROM work_authors wa JOIN authors a ON a.id = wa.author_id
           WHERE wa.work_id = ? ORDER BY a.slug ASC`,
    args: [workId],
  });
  const askTargets = await tx.execute({
    sql: `SELECT DISTINCT target_author.slug AS slug
            FROM askbox_items item
            JOIN authors target_author ON target_author.id = item.target_author_id
           WHERE item.target_work_id = ? AND item.status = 'answered_held'`,
    args: [workId],
  });
  // Answers only become public when the work is public at reveal time. The
  // read-side DTO gate checks `works.visibility` again, so a stale
  // `answered_public` row can never leak after a later take-down.
  const askbox = published
    ? await tx.execute({
        sql: `UPDATE askbox_items SET status = 'answered_public'
               WHERE status = 'answered_held' AND target_work_id = ?`,
        args: [workId],
      })
    : { rowsAffected: 0 };
  const events = await tx.execute({
    sql: `SELECT e.slug AS slug, e.id AS id
            FROM event_submissions submission
            JOIN events e ON e.id = submission.event_id
           WHERE submission.work_id = ?`,
    args: [workId],
  });
  const cacheTags = new Set<CacheTag>([
    CACHE_TAGS.work(slug),
    CACHE_TAGS.feed(),
    CACHE_TAGS.searchFacets(),
    CACHE_TAGS.wander(),
    CACHE_TAGS.home(),
    CACHE_TAGS.reviewsIndex(),
    CACHE_TAGS.eventsIndex(),
  ]);
  for (const row of askTargets.rows) {
    const authorSlug = row["slug"];
    if (typeof authorSlug === "string" && authorSlug.length > 0) {
      cacheTags.add(CACHE_TAGS.author(authorSlug));
    }
  }
  for (const row of events.rows) {
    const eventSlug = row["slug"];
    const eventId = row["id"];
    if (typeof eventSlug === "string" && eventSlug.length > 0) {
      cacheTags.add(CACHE_TAGS.event(eventSlug));
    }
    if (typeof eventId === "string" && eventId.length > 0) {
      cacheTags.add(CACHE_TAGS.reviews(eventId));
    }
  }
  for (const row of authors.rows) {
    const authorSlug = row["slug"];
    if (typeof authorSlug === "string" && authorSlug.length > 0) {
      cacheTags.add(CACHE_TAGS.author(authorSlug));
    }
  }

  return {
    ok: true,
    workId,
    workSlug: slug,
    published,
    creditsRevealed: credits.rowsAffected,
    askboxItemsPublished: askbox.rowsAffected,
    cacheTags: [...cacheTags],
  };
}
