import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import {
  CACHE_TAGS,
  isCopyOverrideKey,
  MAX_COPY_OVERRIDE_LENGTH,
  type CopyOverridesMap,
  type SiteCopyCatalog,
} from "@powlshaw/contracts";
import { getDatabase } from "@/server/db";
import { resolveSiteCopy, SITE_COPY } from "@/config/site-copy";

function sanitizeOverrides(raw: unknown): CopyOverridesMap | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isCopyOverrideKey(key)) continue;
    if (
      typeof value !== "string" ||
      value.length === 0 ||
      value.length > MAX_COPY_OVERRIDE_LENGTH
    ) {
      continue;
    }
    clean[key] = value;
  }
  return Object.keys(clean).length > 0 ? (clean as CopyOverridesMap) : null;
}

/**
 * Loads raw `site_settings['site.copy_overrides']` under `'use cache'` (`cacheTag('site-copy')`).
 * Safely returns `{}` when unconfigured or DB is empty.
 */
export async function getSiteCopyOverridesCached(): Promise<CopyOverridesMap> {
  "use cache";
  cacheLife("days");
  cacheTag(CACHE_TAGS.siteCopy());
  try {
    const handle = await getDatabase();
    const res = await handle.client.execute({
      sql: "SELECT value_json FROM site_settings WHERE key = ? LIMIT 1",
      args: ["site.copy_overrides"],
    });
    const raw = res.rows[0]?.["value_json"];
    if (typeof raw !== "string") return {};
    const parsed: unknown = JSON.parse(raw);
    return sanitizeOverrides(parsed) ?? {};
  } catch {
    return {};
  }
}

/**
 * Resolves full runtime `SiteCopyCatalog` merged with live `site.copy_overrides` (`D67`).
 */
export async function getResolvedSiteCopyCached(): Promise<SiteCopyCatalog> {
  const overrides = await getSiteCopyOverridesCached();
  return Object.keys(overrides).length === 0 ? SITE_COPY : resolveSiteCopy(overrides);
}
