/**
 * P2 — 01 §5.1 / 04 §4 R4 / D22 durable cache-invalidation queue.
 *
 * `cache.pending_tags` is a set of `CacheTag`s that still need an off-request
 * `revalidateTag()`. Every write path registers its intent here, then hands the
 * same tags to `next/cache`. Writes and confirms use a `BEGIN IMMEDIATE`
 * transaction so a read-modify-write can never overwrite a concurrent writer.
 *
 * Re-registration of an already queued tag is tracked in
 * `cache.pending_tags_gen`: every merge assigns a fresh generation to each of
 * its requested tags, and a confirm/drain only removes a tag whose generation
 * still matches the snapshot taken before it was revalidated. A removed and
 * later re-registered tag must never reuse its prior generation.
 */
import { randomUUID } from "node:crypto";

import { isCacheTag, type CacheTag } from "../../../../../packages/contracts/src/cache-tags";
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import { withWriteTransaction } from "../auth/identity.ts";

export const PENDING_TAGS_KEY = "cache.pending_tags";
export const PENDING_TAGS_GEN_KEY = "cache.pending_tags_gen";
export const PENDING_TAGS_CORRUPT_KEY = "cache.pending_tags_corrupt";
/** One drain batch / soft queue size. The queue is never truncated to this. */
export const MAX_PENDING_TAGS = 500;
/** Hard ceiling: an explicit, typed failure instead of silently dropping tags. */
export const PENDING_TAGS_HARD_LIMIT = 2_000;
const MAX_DRAIN_ROUNDS = 8;
const CONFIRM_RETRIES = 3;
const WRITE_TX_ATTEMPTS = 24;

export type SqlExecutor = Pick<LibsqlClient, "execute">;

/** SQLite / libSQL contention is retryable; a caller-level CAS conflict is not. */
function isRetryableWriteError(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  const rawCode = (error as { rawCode?: unknown }).rawCode;
  return (
    code === "SQLITE_BUSY" ||
    code === "SQLITE_LOCKED" ||
    code === "SQLITE_BUSY_SNAPSHOT" ||
    code === "TRANSACTION_ACTIVE" ||
    rawCode === 5 ||
    rawCode === 6 ||
    rawCode === 517
  );
}

/**
 * `BEGIN IMMEDIATE` on an embedded/file database can surface `SQLITE_BUSY` when
 * another writer commits between attempts. Retry with a short jittered backoff;
 * the transaction body re-reads the queue every time, so a retry is always safe.
 */
async function withWriteRetry<T>(
  client: LibsqlClient,
  work: (tx: SqlExecutor) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < WRITE_TX_ATTEMPTS; attempt += 1) {
    try {
      return await withWriteTransaction(client, work);
    } catch (error) {
      if (!isRetryableWriteError(error) || attempt === WRITE_TX_ATTEMPTS - 1) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(2 ** attempt, 10) + Math.floor(Math.random() * 5)),
      );
    }
  }
  throw new Error("unreachable");
}

export class PendingTagsCapacityError extends Error {
  readonly code = "pending_tags_capacity";

  constructor(readonly pendingCount: number) {
    super(
      `Pending cache invalidation queue exceeded ${PENDING_TAGS_HARD_LIMIT} entries; drain it before adding more`,
    );
    this.name = "PendingTagsCapacityError";
  }
}

// Keep numeric generations readable for rows from before this change. All new
// registrations use UUIDs, so draining a tag cannot reset its generation.
type RegistrationGeneration = string | number;
type Registrations = Record<string, RegistrationGeneration>;

export interface PendingTagsSnapshot {
  readonly raw: string;
  /** tag → generation at the moment the merge committed. */
  readonly registrations: Readonly<Registrations>;
}

export interface PendingTagsMerge {
  /** Operation's own tags (not the whole queue), for responses and revalidation. */
  readonly requested: CacheTag[];
  readonly tags: CacheTag[];
  readonly snapshot: PendingTagsSnapshot | null;
  readonly overCapacity: boolean;
}

interface PendingTagsState {
  readonly tags: CacheTag[];
  readonly raw: string | null;
  readonly registrations: Registrations;
  readonly corrupt: boolean;
}

function normalizeTags(tags: readonly string[]): CacheTag[] {
  const accepted = new Set<CacheTag>();
  for (const tag of tags) {
    if (isCacheTag(tag)) accepted.add(tag);
  }
  return Array.from(accepted);
}

function parseRegistrations(raw: unknown): Registrations {
  if (typeof raw !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const registrations: Registrations = {};
    for (const [tag, value] of Object.entries(parsed)) {
      if (!isCacheTag(tag)) continue;
      if (
        (typeof value === "string" && value.length > 0) ||
        (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
      ) {
        registrations[tag] = value;
      }
    }
    return registrations;
  } catch {
    return {};
  }
}

async function readState(executor: SqlExecutor): Promise<PendingTagsState> {
  const result = await executor.execute({
    sql: "SELECT key, value_json FROM site_settings WHERE key IN (?, ?)",
    args: [PENDING_TAGS_KEY, PENDING_TAGS_GEN_KEY],
  });
  let raw: string | null = null;
  let registrationsRaw: unknown = null;
  for (const row of result.rows) {
    if (row["key"] === PENDING_TAGS_KEY) {
      raw = typeof row["value_json"] === "string" ? row["value_json"] : null;
    } else if (row["key"] === PENDING_TAGS_GEN_KEY) {
      registrationsRaw = row["value_json"];
    }
  }

  let tags: CacheTag[] = [];
  let corrupt = false;
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        tags = normalizeTags(parsed.filter((value): value is string => typeof value === "string"));
      } else {
        corrupt = true;
      }
    } catch {
      corrupt = true;
    }
  }

  return { tags, raw, registrations: parseRegistrations(registrationsRaw), corrupt };
}

async function quarantineCorrupt(
  executor: SqlExecutor,
  raw: string,
  nowIso: string,
): Promise<void> {
  await executor.execute({
    sql: `INSERT INTO site_settings (key, value_json, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [PENDING_TAGS_CORRUPT_KEY, JSON.stringify({ detectedAt: nowIso, raw }), nowIso],
  });
}

/** Persists queue + generations together; callers must already hold a write tx. */
async function writeState(
  executor: SqlExecutor,
  tags: readonly CacheTag[],
  registrations: Readonly<Registrations>,
  nowIso: string,
): Promise<void> {
  const kept: Registrations = {};
  for (const tag of tags) {
    const generation = registrations[tag];
    if (generation !== undefined) kept[tag] = generation;
  }
  await executor.execute({
    sql: `INSERT INTO site_settings (key, value_json, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [PENDING_TAGS_KEY, JSON.stringify(tags), nowIso],
  });
  await executor.execute({
    sql: `INSERT INTO site_settings (key, value_json, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [PENDING_TAGS_GEN_KEY, JSON.stringify(kept), nowIso],
  });
}

export async function loadPendingTags(client: SqlExecutor): Promise<CacheTag[]> {
  const state = await readState(client);
  return state.tags;
}

/**
 * Transactional read-merge-write. Re-registering an existing tag bumps its
 * generation, which keeps a concurrent confirm from clearing the newer intent.
 */
export async function mergePendingTagsInTransaction(
  tx: SqlExecutor,
  tags: readonly string[],
  now = new Date(),
): Promise<PendingTagsMerge> {
  const accepted = normalizeTags(tags);
  const nowIso = now.toISOString();
  const state = await readState(tx);
  if (state.corrupt && state.raw !== null) {
    await quarantineCorrupt(tx, state.raw, nowIso);
  }

  if (accepted.length === 0 && !state.corrupt) {
    return {
      requested: [],
      tags: state.tags,
      snapshot:
        state.raw === null ? null : { raw: state.raw, registrations: { ...state.registrations } },
      overCapacity: state.tags.length > MAX_PENDING_TAGS,
    };
  }

  const merged = Array.from(new Set<CacheTag>([...(state.corrupt ? [] : state.tags), ...accepted]));
  if (merged.length > PENDING_TAGS_HARD_LIMIT) {
    throw new PendingTagsCapacityError(merged.length);
  }

  const registrations: Registrations = state.corrupt ? {} : { ...state.registrations };
  if (accepted.length > 0) {
    const generation = randomUUID();
    for (const tag of accepted) registrations[tag] = generation;
  }
  await writeState(tx, merged, registrations, nowIso);
  return {
    requested: accepted,
    tags: merged,
    snapshot: { raw: JSON.stringify(merged), registrations: { ...registrations } },
    overCapacity: merged.length > MAX_PENDING_TAGS,
  };
}

export async function mergePendingTags(
  client: LibsqlClient,
  tags: readonly string[],
  now = new Date(),
): Promise<PendingTagsMerge> {
  return withWriteRetry(client, (tx) => mergePendingTagsInTransaction(tx, tags, now));
}

/**
 * Removes tags that were revalidated successfully, but only when their
 * generation has not changed since the snapshot. Re-registered tags survive.
 */
export async function confirmPendingTags(
  client: LibsqlClient,
  confirmed: readonly CacheTag[],
  snapshot: PendingTagsSnapshot | null,
  now = new Date(),
): Promise<CacheTag[]> {
  if (snapshot === null || confirmed.length === 0) return [];
  const remove = new Set(confirmed);

  for (let attempt = 0; attempt < CONFIRM_RETRIES; attempt += 1) {
    try {
      return await withWriteRetry(client, async (tx) => {
        const state = await readState(tx);
        if (state.corrupt) return [];
        const cleared = state.tags.filter((tag) => {
          const generation = snapshot.registrations[tag];
          return (
            remove.has(tag) && generation !== undefined && state.registrations[tag] === generation
          );
        });
        if (cleared.length === 0) return [];
        const clearedSet = new Set(cleared);
        const remaining = state.tags.filter((tag) => !clearedSet.has(tag));
        await writeState(tx, remaining, state.registrations, now.toISOString());
        return cleared;
      });
    } catch (error) {
      if (attempt === CONFIRM_RETRIES - 1) throw error;
    }
  }
  return [];
}

export interface DrainResult {
  revalidated: CacheTag[];
  remaining: CacheTag[];
  conflicts: number;
  /** True when a corrupt `cache.pending_tags` value was quarantined and reset. */
  corrupt: boolean;
  /** Number of batch transactions committed. */
  batches: number;
}

interface DrainAttempt {
  readonly applied: boolean;
  readonly cleared: CacheTag[];
}

async function applyDrainBatch(
  client: LibsqlClient,
  done: readonly CacheTag[],
  snapshot: PendingTagsState,
  nowIso: string,
): Promise<DrainAttempt> {
  return withWriteRetry(client, async (tx) => {
    const fresh = await readState(tx);
    if (fresh.corrupt || fresh.raw !== snapshot.raw) return { applied: false, cleared: [] };
    const cleared = done.filter((tag) => fresh.registrations[tag] === snapshot.registrations[tag]);
    if (cleared.length === 0) {
      return { applied: true, cleared: [] };
    }
    const clearedSet = new Set(cleared);
    const remaining = fresh.tags.filter((tag) => !clearedSet.has(tag));
    await writeState(tx, remaining, fresh.registrations, nowIso);
    return { applied: true, cleared };
  });
}

/**
 * Drains `cache.pending_tags` in bounded batches. Each tag is revalidated
 * before the queue is rewritten; a failed or re-registered tag stays queued.
 * Concurrent writers are detected through the raw queue CAS and retried.
 */
export async function drainPendingTags(
  client: LibsqlClient,
  revalidate: (tag: CacheTag) => void | Promise<void>,
  maxRetries = 3,
): Promise<DrainResult> {
  const revalidated: CacheTag[] = [];
  let conflicts = 0;
  let corrupt = false;
  let batches = 0;
  const revalidatedGenerations = new Map<CacheTag, RegistrationGeneration>();

  for (let round = 0; round < MAX_DRAIN_ROUNDS; round += 1) {
    let state: PendingTagsState | null = null;
    for (let attempt = 0; attempt < maxRetries; attempt += 1) {
      state = await readState(client);
      if (state.corrupt) break;
      if (state.tags.length === 0) {
        return { revalidated, remaining: [], conflicts, corrupt, batches };
      }
      const nowIso = new Date().toISOString();
      const batch = state.tags.slice(0, MAX_PENDING_TAGS);
      const done: CacheTag[] = [];
      for (const tag of batch) {
        const generation = state.registrations[tag];
        if (generation !== undefined && revalidatedGenerations.get(tag) === generation) {
          done.push(tag);
          continue;
        }
        try {
          await revalidate(tag);
          // A retry can reuse success only for the same registration. A legacy
          // entry without a generation must be revalidated on every retry.
          if (generation !== undefined) revalidatedGenerations.set(tag, generation);
          done.push(tag);
        } catch {
          // A failed tag stays queued for the next drain.
        }
      }
      const applied = await applyDrainBatch(client, done, state, nowIso);
      if (!applied.applied) {
        conflicts += 1;
        continue;
      }
      batches += 1;
      revalidated.push(...done);
      // No tag could be cleared: every revalidated tag was re-registered
      // concurrently or the whole batch failed. Retrying in this drain would
      // only spin, so report the remaining queue and let the next drain retry.
      if (applied.cleared.length === 0) {
        return {
          revalidated,
          remaining: await loadPendingTags(client),
          conflicts,
          corrupt,
          batches,
        };
      }
      state = null;
      break;
    }
    if (state !== null) {
      // Corrupt queue: quarantine it once, then continue with the next batch.
      const nowIso = new Date().toISOString();
      const raw = state.raw;
      if (raw !== null) {
        const applied = await withWriteRetry(client, async (tx) => {
          const fresh = await readState(tx);
          if (fresh.raw !== raw || !fresh.corrupt) return false;
          await quarantineCorrupt(tx, raw, nowIso);
          await writeState(tx, [], {}, nowIso);
          return true;
        });
        if (applied) {
          corrupt = true;
          batches += 1;
          continue;
        }
      }
      conflicts += 1;
      continue;
    }
  }

  return {
    revalidated,
    remaining: await loadPendingTags(client),
    conflicts,
    corrupt,
    batches,
  };
}
