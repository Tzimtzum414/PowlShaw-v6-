import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { CACHE_TAGS, type WorkReadingViewDto } from "@powlshaw/contracts";
import { getDatabase } from "@/server/db";
import { getSessionActor, SESSION_COOKIE } from "@/server/auth/session";
import { loadWorkReadingView } from "@/server/works/reading";

async function loadCachedPublicWorkView(
  slug: string,
  chapterSlug?: string,
): Promise<WorkReadingViewDto | null> {
  "use cache";
  cacheLife("hours");
  try {
    // Sol Ticket #9: also depend on `salon` tag so D22 multi-work salon narrowing invalidates backlinks
    cacheTag(CACHE_TAGS.work(slug), CACHE_TAGS.salon());
  } catch {
    // Malformed slugs still fail closed in loadWorkReadingView
  }
  const handle = await getDatabase();
  return loadWorkReadingView(handle.client, {
    slug,
    viewer: null,
    ...(chapterSlug ? { chapterSlug } : {}),
  });
}

/**
 * Resolves the work reading view for `/works/[slug]` & `/works/[slug]/[chapterSlug]` (`04 §6`).
 * - Anonymous guests hit the pure stateless `'use cache'` path keyed by `cacheTag('work:' + slug)`.
 * - Signed-in sessions resolve via DB-verified `getSessionActor` so `members_only` works,
 *   member-visible salon echoes, and opted-in author `rawCustomCssSource` render accurately.
 */
export async function resolveWorkReadingPageView(
  slug: string,
  chapterSlug?: string,
): Promise<WorkReadingViewDto | null> {
  await connection();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value ?? null;
  if (!token) {
    return loadCachedPublicWorkView(slug, chapterSlug);
  }
  const handle = await getDatabase();
  const actor = await getSessionActor(handle.client, token);
  if (!actor) {
    return loadCachedPublicWorkView(slug, chapterSlug);
  }
  return loadWorkReadingView(handle.client, {
    slug,
    viewer: { id: actor.id, status: actor.status },
    ...(chapterSlug ? { chapterSlug } : {}),
  });
}

export async function resolveCachedPublicWorkMetadata(slug: string): Promise<{
  readonly title: string;
  readonly description: string;
  readonly allowRobotsIndex: boolean;
} | null> {
  const view = await loadCachedPublicWorkView(slug);
  if (!view) return null;
  return {
    title: view.work.title,
    description: view.work.subtitleHook || view.work.title,
    allowRobotsIndex: view.work.allowRobotsIndex,
  };
}
