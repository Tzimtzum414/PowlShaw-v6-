import { isCacheTag, type CacheTag } from "../../../../../packages/contracts/src/cache-tags";
import type { LibsqlClient } from "../../../../../packages/db/src/client";

export const PENDING_TAGS_KEY = "cache.pending_tags";
export const MAX_PENDING_TAGS = 500;

export async function loadPendingTags(client: LibsqlClient): Promise<CacheTag[]> {
  const result = await client.execute({
    sql: "SELECT value_json FROM site_settings WHERE key = ? LIMIT 1",
    args: [PENDING_TAGS_KEY],
  });
  const raw = result.rows[0]?.["value_json"];
  if (typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (value): value is CacheTag => typeof value === "string" && isCacheTag(value),
    );
  } catch {
    return [];
  }
}

export async function mergePendingTags(
  client: LibsqlClient,
  tags: readonly string[],
  now = new Date(),
): Promise<CacheTag[]> {
  const accepted = tags.filter(
    (tag): tag is CacheTag => typeof tag === "string" && isCacheTag(tag),
  );
  if (accepted.length === 0) return loadPendingTags(client);
  const merged = Array.from(new Set([...(await loadPendingTags(client)), ...accepted])).slice(
    0,
    MAX_PENDING_TAGS,
  );
  const updatedAt = now.toISOString();
  await client.execute({
    sql: `INSERT INTO site_settings (key, value_json, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [PENDING_TAGS_KEY, JSON.stringify(merged), updatedAt],
  });
  return merged;
}

export interface DrainResult {
  revalidated: CacheTag[];
  remaining: CacheTag[];
  conflicts: number;
}

/**
 * Drains cache.pending_tags by handing every tag to the supplied revalidator.
 * Uses compare-and-swap on the raw JSON so a concurrent writer's tags survive.
 */
export async function drainPendingTags(
  client: LibsqlClient,
  revalidate: (tag: CacheTag) => void,
  maxRetries = 3,
): Promise<DrainResult> {
  let conflicts = 0;
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    const result = await client.execute({
      sql: "SELECT value_json FROM site_settings WHERE key = ? LIMIT 1",
      args: [PENDING_TAGS_KEY],
    });
    const row = result.rows[0];
    const raw = row?.["value_json"];
    if (typeof raw !== "string") return { revalidated: [], remaining: [], conflicts };
    let tags: CacheTag[];
    try {
      const parsed: unknown = JSON.parse(raw);
      tags = Array.isArray(parsed)
        ? parsed.filter(
            (value): value is CacheTag => typeof value === "string" && isCacheTag(value),
          )
        : [];
    } catch {
      tags = [];
    }
    if (tags.length === 0) {
      await client.execute({
        sql: "UPDATE site_settings SET value_json = '[]', updated_at = ? WHERE key = ? AND value_json = ?",
        args: [new Date().toISOString(), PENDING_TAGS_KEY, raw],
      });
      return { revalidated: [], remaining: [], conflicts };
    }

    const failed: CacheTag[] = [];
    const done: CacheTag[] = [];
    for (const tag of tags) {
      try {
        revalidate(tag);
        done.push(tag);
      } catch {
        failed.push(tag);
      }
    }
    const updated = await client.execute({
      sql: "UPDATE site_settings SET value_json = ?, updated_at = ? WHERE key = ? AND value_json = ?",
      args: [JSON.stringify(failed), new Date().toISOString(), PENDING_TAGS_KEY, raw],
    });
    if (updated.rowsAffected === 1) {
      return { revalidated: done, remaining: failed, conflicts };
    }
    conflicts += 1;
  }
  return { revalidated: [], remaining: await loadPendingTags(client), conflicts };
}
