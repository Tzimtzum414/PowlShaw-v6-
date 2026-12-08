/**
 * P4 — 05 §2 R2/R3 + `GET /api/internal/cron/events-tick`.
 *
 * The tick is idempotent: `cron_notified_flags` bits record fulfilled
 * reminders, sealed works flip exactly once, and every work whose search
 * projection is stale is rebuilt in bounded batches. It never advances a
 * review event into talk: the reveal stays a human decision.
 */
import { cacheTag, type CacheTag } from "@powlshaw/contracts";

import { withWriteTransaction } from "../auth/identity.ts";
import { mergePendingTagsInTransaction } from "../cache/pending-tags.ts";
import {
  rebuildWorkChapterSearchDocument,
  rebuildWorkSearchDocument,
} from "../search/documents.ts";
import type { LibsqlClient } from "../db/index.ts";
import { releaseEventSealsInTransaction } from "./reveal.ts";
import { eventDeadlineReached } from "./visibility.ts";

export const CRON_NOTIFIED_WRITING_REMINDER = 1;
export const CRON_NOTIFIED_REVIEW_REMINDER = 2;

export interface EventsTickResult {
  readonly ok: true;
  readonly writingReminders: number;
  readonly reviewReminders: number;
  readonly releasedSealedWorks: number;
  readonly reindexedWorks: number;
  readonly cacheTags: readonly CacheTag[];
}

interface TickRow {
  readonly id: string;
  readonly slug: string;
  readonly status: string;
  readonly writing_deadline_at: string | null;
  readonly review_deadline_at: string | null;
  readonly blind_release_mode: string;
  readonly cron_notified_flags: number;
}

function numberValue(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

interface ReindexWorkRow {
  readonly id: string;
  readonly slug: string;
}

/**
 * Batched FTS5 rebuild for every work whose `needs_search_reindex` flag is set.
 * Exported so the reveal Server Action can schedule an `after()` drain and the
 * cron route can use the exact same SQL path as a fallback.
 */
export async function reindexPendingWorksInTransaction(
  tx: Pick<LibsqlClient, "execute">,
  nowIso: string,
  limit: number,
): Promise<{ reindexedWorks: number; cacheTags: string[] }> {
  const stale = await tx.execute({
    sql: `SELECT w.id, w.slug
            FROM works w
           WHERE w.needs_search_reindex = 1
           ORDER BY w.content_updated_at ASC
           LIMIT ?`,
    args: [limit],
  });
  const cacheTags: string[] = [];
  let reindexedWorks = 0;
  for (const raw of stale.rows) {
    const work = raw as unknown as ReindexWorkRow;
    await rebuildWorkSearchDocument(tx, work.id, nowIso);
    // Chapters follow their parent: the same stale bit rebuilds (or deletes) each
    // chapter document so a reveal/narrow/withdraw never leaves a chapter title or
    // body behind that the work row no longer allows.
    const chapters = await tx.execute({
      sql: "SELECT id FROM work_chapters WHERE work_id = ?",
      args: [work.id],
    });
    for (const chapter of chapters.rows) {
      await rebuildWorkChapterSearchDocument(tx, String(chapter["id"]), nowIso);
    }
    await tx.execute({
      sql: "UPDATE works SET needs_search_reindex = 0 WHERE id = ?",
      args: [work.id],
    });
    reindexedWorks += 1;
    cacheTags.push(
      cacheTag.work(work.slug),
      cacheTag.searchFacets(),
      cacheTag.home(),
      cacheTag.feed(),
    );
  }
  return { reindexedWorks, cacheTags };
}

/** Standalone drain used by `after()`; never called on a read path. */
export async function reindexPendingWorks(
  client: LibsqlClient,
  options: { readonly now?: Date; readonly limit?: number } = {},
): Promise<{ ok: true; reindexedWorks: number; cacheTags: readonly string[] }> {
  const now = options.now ?? new Date();
  const limit = Math.max(1, Math.min(options.limit ?? 200, 500));
  const outcome = await withWriteTransaction(client, async (tx) => {
    const drained = await reindexPendingWorksInTransaction(tx, now.toISOString(), limit);
    const merge = await mergePendingTagsInTransaction(tx, [...new Set(drained.cacheTags)], now);
    return { reindexedWorks: drained.reindexedWorks, cacheTags: merge.requested };
  });
  return { ok: true, ...outcome };
}

export async function runEventsTick(
  client: LibsqlClient,
  options: { readonly now?: Date; readonly reindexLimit?: number } = {},
): Promise<EventsTickResult> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const reindexLimit = Math.max(1, Math.min(options.reindexLimit ?? 50, 500));

  const outcome = await withWriteTransaction(client, async (tx) => {
    const tags: string[] = [];
    let writingReminders = 0;
    let reviewReminders = 0;
    let releasedSealedWorks = 0;
    let reindexedWorks = 0;

    const events = await tx.execute({
      sql: `SELECT id, slug, status, writing_deadline_at, review_deadline_at,
                   blind_release_mode, cron_notified_flags
              FROM events
             WHERE status IN ('writing', 'review')
             ORDER BY sort_order ASC, created_at ASC`,
    });
    for (const raw of events.rows) {
      const event = raw as unknown as TickRow;
      const flags = numberValue(event.cron_notified_flags);
      let nextFlags = flags;

      if (
        event.status === "writing" &&
        eventDeadlineReached(event.writing_deadline_at, now) &&
        (flags & CRON_NOTIFIED_WRITING_REMINDER) === 0
      ) {
        nextFlags |= CRON_NOTIFIED_WRITING_REMINDER;
        writingReminders += 1;
        tags.push(cacheTag.event(event.slug));
      }

      if (
        event.status === "review" &&
        eventDeadlineReached(event.review_deadline_at, now) &&
        (flags & CRON_NOTIFIED_REVIEW_REMINDER) === 0
      ) {
        nextFlags |= CRON_NOTIFIED_REVIEW_REMINDER;
        reviewReminders += 1;
      }

      // Legacy review rows may have only a review deadline. Never prefer it to a writing cutoff.
      const sealCutoff =
        event.writing_deadline_at ?? (event.status === "review" ? event.review_deadline_at : null);
      if (event.blind_release_mode === "at_deadline" && eventDeadlineReached(sealCutoff, now)) {
        const released = await releaseEventSealsInTransaction(tx, event.id, nowIso);
        if (released.length > 0) {
          releasedSealedWorks += released.length;
          tags.push(
            cacheTag.event(event.slug),
            cacheTag.eventsIndex(),
            cacheTag.reviewsIndex(),
            cacheTag.reviews(event.id),
            cacheTag.home(),
            cacheTag.feed(),
          );
          for (const slug of released) tags.push(cacheTag.work(slug));
        }
      }

      if (nextFlags !== flags) {
        await tx.execute({
          sql: "UPDATE events SET cron_notified_flags = ? WHERE id = ?",
          args: [nextFlags, event.id],
        });
      }
    }

    const reindex = await reindexPendingWorksInTransaction(tx, nowIso, reindexLimit);
    reindexedWorks += reindex.reindexedWorks;
    tags.push(...reindex.cacheTags);

    const merge = await mergePendingTagsInTransaction(tx, [...new Set(tags)], now);
    return {
      writingReminders,
      reviewReminders,
      releasedSealedWorks,
      reindexedWorks,
      cacheTags: merge.requested,
    };
  });

  return { ok: true, ...outcome };
}
