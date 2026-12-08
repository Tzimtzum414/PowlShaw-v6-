/**
 * P4 — 05 §2 R2/R3 + `GET /api/internal/cron/events-tick`.
 *
 * The tick is idempotent: `cron_notified_flags` bits record fulfilled
 * reminders, sealed works flip exactly once, and every work whose search
 * projection is stale is rebuilt in bounded batches. It never advances a
 * review event into talk: the reveal stays a human decision.
 */
import { cacheTag, type CacheTag } from "@powlshaw/contracts";
import { extractVisibleText } from "../../../../../packages/contracts/src/algorithms/word-count";

import { withWriteTransaction } from "../auth/identity.ts";
import { mergePendingTagsInTransaction } from "../cache/pending-tags.ts";
import { buildSegmentedColumns } from "../../lib/server/search-segmenter.ts";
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

function excerpt(text: string): string {
  return Array.from(text.replace(/\s+/g, " ").trim()).slice(0, 120).join("");
}

interface ReindexWorkRow {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly subtitle_hook: string;
  readonly content_html: string;
  readonly visibility: string;
}

async function rebuildSearchDocument(
  tx: Pick<LibsqlClient, "execute">,
  work: ReindexWorkRow,
  nowIso: string,
): Promise<void> {
  const readable = work.visibility === "published" || work.visibility === "members_only";
  const existing = await tx.execute({
    sql: `SELECT rowid FROM search_documents
           WHERE doc_type = 'work' AND entity_id = ? LIMIT 1`,
    args: [work.id],
  });
  const existingRowid = numberValue(existing.rows[0]?.["rowid"]);

  if (!readable) {
    if (existingRowid > 0) {
      await tx.execute({
        sql: "DELETE FROM search_documents_fts WHERE rowid = ?",
        args: [existingRowid],
      });
      await tx.execute({
        sql: "DELETE FROM search_documents WHERE rowid = ?",
        args: [existingRowid],
      });
    }
    await tx.execute({
      sql: "UPDATE works SET needs_search_reindex = 0 WHERE id = ?",
      args: [work.id],
    });
    return;
  }

  const bodyPlain = extractVisibleText(work.content_html, "count");
  const titleText = `${work.title} ${work.subtitle_hook}`.trim();
  const title = buildSegmentedColumns(titleText);
  const body = buildSegmentedColumns(bodyPlain);
  const visibilityScope = work.visibility === "published" ? "public" : "members_only";

  let rowid = existingRowid;
  if (rowid === 0) {
    await tx.execute({
      sql: `INSERT INTO search_documents
              (doc_type, entity_id, related_work_id, visibility_scope, is_spoiler_zone,
               plain_excerpt_text, updated_at)
            VALUES ('work', ?, NULL, ?, 0, ?, ?)`,
      args: [work.id, visibilityScope, excerpt(bodyPlain), nowIso],
    });
    const inserted = await tx.execute({
      sql: `SELECT rowid FROM search_documents
             WHERE doc_type = 'work' AND entity_id = ? LIMIT 1`,
      args: [work.id],
    });
    rowid = numberValue(inserted.rows[0]?.["rowid"]);
    if (rowid === 0) return;
  } else {
    await tx.execute({
      sql: `UPDATE search_documents
               SET visibility_scope = ?, plain_excerpt_text = ?, updated_at = ?
             WHERE rowid = ?`,
      args: [visibilityScope, excerpt(bodyPlain), nowIso, rowid],
    });
  }

  await tx.execute({
    sql: "DELETE FROM search_documents_fts WHERE rowid = ?",
    args: [rowid],
  });
  await tx.execute({
    sql: `INSERT INTO search_documents_fts
            (rowid, title_seg_tokens, title_bigram_tokens, body_seg_tokens, body_bigram_tokens)
          VALUES (?, ?, ?, ?, ?)`,
    args: [rowid, title.segTokens, title.bigramTokens, body.segTokens, body.bigramTokens],
  });
  await tx.execute({
    sql: "UPDATE works SET needs_search_reindex = 0 WHERE id = ?",
    args: [work.id],
  });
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
    sql: `SELECT w.id, w.slug, w.title, w.subtitle_hook, w.content_html, w.visibility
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
    await rebuildSearchDocument(tx, work, nowIso);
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
