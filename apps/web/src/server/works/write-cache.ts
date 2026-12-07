/**
 * P2 — 04 §4 R4 / R6 cache intent for the works write chain.
 *
 * Publishing, self-withdrawal and the D22 takedown all mutate data that is
 * fanned out across the editorial reading surfaces. The write path never
 * revalidates before the DB commit: it records the exact tag set in
 * `cache.pending_tags` (so nothing is lost when a request dies between the DB
 * commit and the cache call) and only then asks `next/cache` on a best-effort
 * basis. Tags whose generation is unchanged after a successful revalidation are
 * confirmed out of the queue; a concurrent re-registration keeps them pending.
 */
import { cacheTag, isCacheTag, type CacheTag } from "@powlshaw/contracts";

import type { LibsqlClient } from "../db/index.ts";
import {
  confirmPendingTags,
  mergePendingTags,
  PendingTagsCapacityError,
  type PendingTagsMerge,
} from "../cache/pending-tags.ts";

export interface WorkWriteCacheEvent {
  readonly id: string;
  readonly slug: string;
}

export interface WorkWriteCacheScope {
  /** Immutable public slug of the written work. */
  readonly workSlug: string;
  /** Every credited pen name; the public profile and feed rows are derived from these. */
  readonly authorSlugs?: readonly string[];
  /** Event affiliations currently bound to the work (event page + review index). */
  readonly events?: readonly WorkWriteCacheEvent[];
  /** D22 downgrades the events-index listing, a publish does not. */
  readonly includeEventsIndex?: boolean;
  /** D22 downgrades discussion-room quote snippets, a publish does not. */
  readonly includeSalon?: boolean;
}

function dedupe(tags: readonly string[]): CacheTag[] {
  const accepted = new Set<CacheTag>();
  for (const tag of tags) {
    if (isCacheTag(tag)) accepted.add(tag);
  }
  return Array.from(accepted);
}

/**
 * The authoritative tag list for one work write.
 *
 * `work:<slug>` covers the reading page, every pen name owns a profile row,
 * and the five editorial surfaces (`home`, `prologue`, `search-facets`,
 * `wander`, `feed`) plus `reviews-index` re-render from any visibility change.
 * Event-bound writes add the event page and the per-event review index.
 */
export function buildWorkWriteTags(scope: WorkWriteCacheScope): CacheTag[] {
  const tags: string[] = [
    cacheTag.work(scope.workSlug),
    cacheTag.home(),
    cacheTag.prologue(),
    cacheTag.searchFacets(),
    cacheTag.wander(),
    cacheTag.feed(),
    cacheTag.reviewsIndex(),
  ];
  for (const authorSlug of scope.authorSlugs ?? []) {
    tags.push(cacheTag.author(authorSlug));
  }
  for (const event of scope.events ?? []) {
    tags.push(cacheTag.event(event.slug), cacheTag.reviews(event.id));
  }
  if (scope.includeEventsIndex === true) tags.push(cacheTag.eventsIndex());
  if (scope.includeSalon === true) tags.push(cacheTag.salon());
  return dedupe(tags);
}

/**
 * Records the tag set in `cache.pending_tags` and returns the merged queue.
 *
 * If the queue write fails the freshly computed tags are still returned with a
 * null snapshot so the caller can hand them to `revalidateWorkTags` and keep the
 * response shape (the write itself already committed).
 */
export async function queueWorkWriteTags(
  client: LibsqlClient,
  scope: WorkWriteCacheScope,
  now: Date = new Date(),
): Promise<PendingTagsMerge> {
  const tags = buildWorkWriteTags(scope);
  try {
    return await mergePendingTags(client, tags, now);
  } catch (error) {
    // The domain write already committed. Degrade to a best-effort revalidation
    // (the caller does that next) but make the durable-queue loss observable
    // instead of silently pretending the tags were queued.
    const overCapacity = error instanceof PendingTagsCapacityError;
    console.error(
      overCapacity ? "pending tag queue is over capacity" : "pending tag merge failed",
      error,
    );
    return { requested: tags, tags, snapshot: null, overCapacity };
  }
}

export interface RevalidateTagsResult {
  readonly revalidated: CacheTag[];
  readonly failed: CacheTag[];
}

/**
 * Best-effort `revalidateTag`; a missing request scope must never fail a write.
 *
 * `next/cache` is imported lazily so the domain layer stays importable from
 * plain Node scripts and tests, where the module (and the request cache store)
 * does not exist. Failures of either the import or the call are reported as
 * failed tags so the caller leaves them in the queue.
 */
export async function revalidateWorkTags(tags: readonly CacheTag[]): Promise<RevalidateTagsResult> {
  const result: { revalidated: CacheTag[]; failed: CacheTag[] } = {
    revalidated: [],
    failed: [],
  };
  if (tags.length === 0) return result;
  let revalidateTag: typeof import("next/cache").revalidateTag | null = null;
  try {
    const nextCache: typeof import("next/cache") = await import("next/cache");
    revalidateTag = nextCache.revalidateTag;
  } catch {
    result.failed.push(...tags);
    return result;
  }
  if (revalidateTag === null) {
    result.failed.push(...tags);
    return result;
  }
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 });
      result.revalidated.push(tag);
    } catch {
      // Tests and cron-less scripts have no Next request/cache store.
      result.failed.push(tag);
    }
  }
  return result;
}

/**
 * Revalidates the merged tag intent and confirms the successfully revalidated
 * tags out of the durable queue. Confirmation never fails the write.
 */
export async function completeWorkWriteCache(
  client: LibsqlClient,
  merge: PendingTagsMerge,
  now: Date = new Date(),
): Promise<CacheTag[]> {
  const result = await revalidateWorkTags(merge.requested);
  if (result.revalidated.length > 0 && merge.snapshot !== null) {
    try {
      await confirmPendingTags(client, result.revalidated, merge.snapshot, now);
    } catch {
      // The queue keeps the tags for the next drain.
    }
  }
  return merge.requested;
}
