/**
 * P4 — reveal post-response drain (`I-12`).
 *
 * The reveal transaction only flips `needs_search_reindex`; this module schedules
 * the batched FTS5 rebuild with `after()` so the request returns immediately and
 * the cron route remains the fallback when a process is cut short.
 */
import { after } from "next/server";

import { getDatabase } from "../db/index.ts";
import { schedulePendingTagDrain } from "../cache/drain.ts";
import { reindexPendingWorks } from "./cron.ts";

export function scheduleRevealSearchReindex(limit = 200): void {
  after(async () => {
    try {
      const { client } = await getDatabase();
      await reindexPendingWorks(client, { limit });
    } catch {
      // The cron route retries; never fail the reveal response for a drain error.
    }
    schedulePendingTagDrain();
  });
}
