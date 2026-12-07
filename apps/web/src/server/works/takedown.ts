/**
 * P2 — 04 §4 R4 / D22 0 秒下架级联.
 *
 * One write transaction downgrades every surface that can leak a taken-down
 * work: the work and its chapters, search documents that reference it, salon
 * quote snippets, guest-visible askbox Q&A, plus the literary-clock exclusion
 * list in `site_settings`. Cache invalidation intent commits with the visibility
 * changes. Only after commit does Next expire the corresponding cache tags.
 *
 * The operation is idempotent: the work id is appended to
 * `clock.excluded_work_ids` only when absent, so a second call leaves the list
 * unchanged while still re-asserting the members-only visibility.
 */
import type { CacheTag } from "@powlshaw/contracts";

import { withWriteTransaction } from "../auth/identity.ts";
import { schedulePendingTagDrain } from "../cache/drain.ts";
import { mergePendingTagsInTransaction, type PendingTagsSnapshot } from "../cache/pending-tags.ts";
import type { LibsqlClient } from "../db/index.ts";
import {
  readNumber,
  readString,
  worksWriteFailure,
  type Executor,
  type WorksWriteFailure,
} from "./drafts.ts";
import { isUlidLike } from "./ids.ts";
import { buildWorkWriteTags, revalidateWorkTags, type WorkWriteCacheEvent } from "./write-cache.ts";

const CLOCK_EXCLUDED_KEY = "clock.excluded_work_ids";

export interface TakeDownWorkParams {
  readonly actorId: string;
  readonly workSlug: string;
  readonly now?: Date;
}

export interface TakeDownAffected {
  readonly chapters: number;
  readonly searchDocs: number;
  readonly salonPosts: number;
  readonly askboxItems: number;
}

export interface TakeDownWorkSuccess {
  readonly ok: true;
  readonly workId: string;
  readonly workSlug: string;
  readonly version: number;
  readonly excluded: true;
  readonly affected: TakeDownAffected;
  readonly cacheTags: readonly CacheTag[];
  /** Generation snapshot of the queue entry committed with the visibility change. */
  readonly cacheSnapshot: PendingTagsSnapshot | null;
}

export type TakeDownWorkOutcome = TakeDownWorkSuccess | WorksWriteFailure;

interface TakeDownWorkRow {
  readonly id: string;
  readonly slug: string;
  readonly visibility: string;
  readonly version: number;
}

async function isAdmin(client: Executor, actorId: string): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 FROM users
           WHERE id = ? AND role = 'admin' AND status = 'active' AND is_active = 1
           LIMIT 1`,
    args: [actorId],
  });
  return result.rows.length === 1;
}

async function loadWorkBySlug(client: Executor, slug: string): Promise<TakeDownWorkRow | null> {
  const result = await client.execute({
    sql: "SELECT id, slug, visibility, version FROM works WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: readString(row["id"]),
    slug: readString(row["slug"]),
    visibility: readString(row["visibility"]),
    version: readNumber(row["version"]),
  };
}

async function loadEvents(client: Executor, workId: string): Promise<WorkWriteCacheEvent[]> {
  const result = await client.execute({
    sql: `SELECT e.id, e.slug
            FROM event_submissions es
            JOIN events e ON e.id = es.event_id
           WHERE es.work_id = ?`,
    args: [workId],
  });
  return result.rows.map((row) => ({
    id: readString(row["id"]),
    slug: readString(row["slug"]),
  }));
}

async function downgradeSearchDocuments(
  client: Executor,
  workId: string,
  salonReference: string,
  nowIso: string,
): Promise<number> {
  // 01 §5.5: use the index's related-work binding, including every document
  // that depends on the work. Also cover legacy rows and multi-work salon posts
  // that can lack this particular related_work_id. Never promote a private row.
  const result = await client.execute({
    sql: `UPDATE search_documents
             SET visibility_scope = 'members_only', updated_at = ?
           WHERE visibility_scope = 'public' AND (
             (doc_type = 'work' AND entity_id = ?) OR related_work_id = ?
             OR (doc_type = 'work_chapter' AND entity_id IN (
               SELECT id FROM work_chapters WHERE work_id = ?
             ))
             OR (doc_type = 'review' AND entity_id IN (
               SELECT r.id FROM reviews r
               JOIN event_submissions es ON es.id = r.submission_id
               WHERE es.work_id = ?
             ))
             OR (doc_type = 'salon' AND entity_id IN (
               SELECT id FROM salon_posts
               WHERE source_work_id = ? OR referenced_work_ids_json LIKE ?
             ))
           )`,
    args: [nowIso, workId, workId, workId, workId, workId, salonReference],
  });
  return result.rowsAffected;
}

async function appendClockExclusion(
  client: Executor,
  actorId: string,
  workId: string,
  nowIso: string,
): Promise<void> {
  const existing = await client.execute({
    sql: "SELECT value_json FROM site_settings WHERE key = ? LIMIT 1",
    args: [CLOCK_EXCLUDED_KEY],
  });
  const raw = existing.rows[0]?.["value_json"];
  let ids: string[] = [];
  if (raw !== undefined && raw !== null) {
    try {
      const parsed: unknown = JSON.parse(readString(raw));
      if (Array.isArray(parsed)) {
        ids = parsed.filter((value): value is string => typeof value === "string");
      }
    } catch {
      ids = [];
    }
  }
  if (ids.includes(workId)) return;
  const next = [...ids, workId];
  await client.execute({
    sql: `INSERT INTO site_settings (key, value_json, updated_by_id, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET
            value_json = excluded.value_json,
            updated_by_id = excluded.updated_by_id,
            updated_at = excluded.updated_at`,
    args: [CLOCK_EXCLUDED_KEY, JSON.stringify(next), actorId, nowIso],
  });
}

export async function takeDownWork(
  client: LibsqlClient,
  params: TakeDownWorkParams,
): Promise<TakeDownWorkOutcome> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  if (isUlidLike(params.workSlug)) return worksWriteFailure("invalid_input", 400);
  const outcome = await withWriteTransaction(client, async (tx) => {
    if (!(await isAdmin(tx, params.actorId))) return worksWriteFailure("forbidden", 403);
    const current = await loadWorkBySlug(tx, params.workSlug);
    // D22 only narrows a readable audience; it never releases an unpublished work.
    if (
      current === null ||
      (current.visibility !== "published" && current.visibility !== "members_only")
    ) {
      return worksWriteFailure("not_found", 404);
    }

    const nextVersion = current.version + 1;
    const updated = await tx.execute({
      sql: `UPDATE works
               SET visibility = 'members_only', version = ?, needs_search_reindex = 1
             WHERE id = ? AND version = ?`,
      args: [nextVersion, current.id, current.version],
    });
    if (updated.rowsAffected === 0) {
      const fresh = await loadWorkBySlug(tx, params.workSlug);
      return worksWriteFailure("version_conflict", 409, fresh?.version ?? current.version);
    }

    const chapters = await tx.execute({
      sql: `UPDATE work_chapters SET visibility = 'members_only', updated_at = ?
             WHERE work_id = ? AND visibility = 'published'`,
      args: [nowIso, current.id],
    });

    const salonReference = `%"${current.id}"%`;
    const searchDocs = await downgradeSearchDocuments(tx, current.id, salonReference, nowIso);

    const salonPosts = await tx.execute({
      sql: `UPDATE salon_posts
               SET visibility = 'members_only', updated_at = ?
             WHERE visibility = 'public'
               AND (source_work_id = ? OR referenced_work_ids_json LIKE ?)`,
      args: [nowIso, current.id, salonReference],
    });

    const askboxItems = await tx.execute({
      sql: `UPDATE askbox_items
               SET status = 'answered_held'
             WHERE target_work_id = ? AND status = 'answered_public'`,
      args: [current.id],
    });

    await appendClockExclusion(tx, params.actorId, current.id, nowIso);

    const events = await loadEvents(tx, current.id);
    const authors = await tx.execute({
      sql: `SELECT a.slug FROM work_authors wa JOIN authors a ON a.id = wa.author_id
             WHERE wa.work_id = ? ORDER BY wa.sort_order ASC, wa.id ASC`,
      args: [current.id],
    });
    const tags = buildWorkWriteTags({
      workSlug: current.slug,
      authorSlugs: authors.rows.map((row) => readString(row["slug"])),
      events,
      includeEventsIndex: true,
      includeSalon: true,
    });
    const merge = await mergePendingTagsInTransaction(tx, tags, now);
    return {
      ok: true as const,
      workId: current.id,
      workSlug: current.slug,
      version: nextVersion,
      excluded: true as const,
      affected: {
        chapters: chapters.rowsAffected,
        searchDocs,
        salonPosts: salonPosts.rowsAffected,
        askboxItems: askboxItems.rowsAffected,
      },
      cacheTags: tags,
      cacheSnapshot: merge.snapshot,
    };
  });
  if (outcome.ok) {
    // Best-effort expiry for the current request. The durable queue keeps the
    // registrations until the two-pass drain observes a later dispatch; never
    // confirm from a single synchronous expiry (it is not a backend ack).
    await revalidateWorkTags(outcome.cacheTags);
    schedulePendingTagDrain();
  }
  return outcome;
}
