import type { MetadataRoute } from "next";

import type { DatabaseHandle, LibsqlClient } from "../../../../../packages/db/src/client";
import { getDatabase } from "../db/index.ts";

const INDEXABLE_PUBLIC_PATHS = ["/", "/home", "/about", "/powlshaw", "/events"] as const;

/** Public slugs are immutable and lowercase kebab; reject anything else before emitting a URL. */
const SAFE_SLUG_SQL = "slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*'";

export function resolveSiteOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (raw) {
    try {
      return new URL(raw).origin;
    } catch {
      // Ignore malformed env during local offline builds.
    }
  }
  return "https://powlshaw.com";
}

function toLastModified(value: unknown): Date | undefined {
  if (typeof value !== "string" || value.length === 0) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function staticEntries(origin: string): MetadataRoute.Sitemap {
  return INDEXABLE_PUBLIC_PATHS.map((path) => ({
    url: `${origin}${path === "/" ? "" : path}`,
    changeFrequency: path === "/home" ? "daily" : "weekly",
    priority: path === "/" || path === "/home" ? 1 : 0.8,
  }));
}

function appendUnique(
  entries: MetadataRoute.Sitemap,
  seen: Set<string>,
  entry: MetadataRoute.Sitemap[number],
): void {
  if (seen.has(entry.url)) return;
  seen.add(entry.url);
  entries.push(entry);
}
/**
 * D05 / 09 §4 R4: the 5 whitelisted public index pages, then opt-in public works
 * and authors (`allow_robots_index = 1`). Static first, works by slug, authors by
 * slug, URLs deduped — deterministic so sitemap snapshots stay stable.
 */
export async function loadSitemapEntries(client: LibsqlClient): Promise<MetadataRoute.Sitemap> {
  const origin = resolveSiteOrigin();
  const entries = staticEntries(origin);
  const seen = new Set(entries.map((entry) => entry.url));

  const works = await client.execute({
    sql: `SELECT slug, COALESCE(content_updated_at, initial_published_at) AS last_modified
            FROM works
           WHERE visibility = 'published'
             AND allow_robots_index = 1
             AND ${SAFE_SLUG_SQL}
           ORDER BY slug ASC`,
    args: [],
  });
  for (const row of works.rows) {
    const record = row as Record<string, unknown>;
    const slug = typeof record["slug"] === "string" ? record["slug"] : "";
    if (slug.length === 0) continue;
    appendUnique(entries, seen, {
      url: `${origin}/works/${slug}`,
      lastModified: toLastModified(record["last_modified"]),
      changeFrequency: "weekly",
      priority: 0.7,
    });
  }

  const authors = await client.execute({
    sql: `SELECT slug, created_at AS last_modified
            FROM authors
           WHERE allow_robots_index = 1
             AND ${SAFE_SLUG_SQL}
           ORDER BY slug ASC`,
    args: [],
  });
  for (const row of authors.rows) {
    const record = row as Record<string, unknown>;
    const slug = typeof record["slug"] === "string" ? record["slug"] : "";
    if (slug.length === 0) continue;
    appendUnique(entries, seen, {
      url: `${origin}/authors/${slug}`,
      lastModified: toLastModified(record["last_modified"]),
      changeFrequency: "monthly",
      priority: 0.5,
    });
  }
  return entries;
}

/**
 * The route-facing entry point. Only a failure to *open* the database degrades to
 * the 5 static paths; query failures must surface instead of being swallowed.
 */
export async function getSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  let handle: DatabaseHandle;
  try {
    handle = await getDatabase();
  } catch {
    return staticEntries(resolveSiteOrigin());
  }
  return loadSitemapEntries(handle.client);
}
