/**
 * D22 — regular drain trigger for `cache.pending_tags`.
 *
 * The internal `/api/internal/revalidate` route stays as the cron/operator
 * entry point, but a successful write no longer depends on it: each mutating
 * route schedules one post-response drain with `after()` so the queue is
 * confirmed as soon as Next can run the callback. The drain is best-effort and
 * idempotent; a failure simply leaves the tags in the durable queue.
 */
import { after } from "next/server";

import { getDatabase } from "../db/index.ts";
import { drainPendingTags } from "./pending-tags.ts";

async function revalidateTagViaNext(tag: string): Promise<void> {
  const nextCache: typeof import("next/cache") = await import("next/cache");
  nextCache.revalidateTag(tag, { expire: 0 });
}

/** Runs one bounded drain. Never throws; the queue stays durable on failure. */
export async function drainPendingTagQueue(): Promise<void> {
  try {
    const { client } = await getDatabase();
    await drainPendingTags(client, revalidateTagViaNext);
  } catch {
    // Cron / operator will retry via POST /api/internal/revalidate.
  }
}

/**
 * Registers the post-response drain. `after()` is request-scoped, so callers
 * inside plain unit tests (no Next request store) fall back silently.
 */
export function schedulePendingTagDrain(): void {
  try {
    after(async () => {
      await drainPendingTagQueue();
    });
  } catch {
    // No request scope: the next cron drain will pick the queue up.
  }
}
