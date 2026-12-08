/**
 * P5.2 — `POST /api/reading/[slug]/progress`.
 *
 * The reading room flushes with `navigator.sendBeacon`, so payloads can arrive
 * out of order and with a `text/plain` content type. Parsing tolerates both;
 * the service keeps `last_chapter_index` monotonic and unions the completed set.
 */
import { syncReadingProgressInputSchema } from "@powlshaw/contracts";

import { getDatabase } from "../../../../../server/db";
import { authenticateRequest } from "../../../../../server/auth/session-store";
import { privateJson } from "../../../../../server/http/private-response";
import { schedulePendingTagDrain } from "../../../../../server/cache/drain";
import { PendingTagsCapacityError } from "../../../../../server/cache/pending-tags";
import { syncReadingProgress } from "../../../../../server/reading/enroll";

async function readBody(request: Request): Promise<unknown> {
  const raw = await request.text().catch(() => "");
  if (raw.trim() === "") return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await context.params;
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);

  const body = await readBody(request);
  const parsed = syncReadingProgressInputSchema.safeParse(
    body !== null && typeof body === "object" ? { ...(body as object), bookSlug: slug } : body,
  );
  if (!parsed.success) return privateJson({ error: "invalid_input" }, 400);

  let result: Awaited<ReturnType<typeof syncReadingProgress>>;
  try {
    result = await syncReadingProgress(handle.client, actor.id, parsed.data);
  } catch (error) {
    if (error instanceof PendingTagsCapacityError) {
      return privateJson({ error: "pending_tags_capacity" }, 503);
    }
    throw error;
  }
  if (!result.ok) return privateJson({ error: result.code }, result.status);
  schedulePendingTagDrain();
  return privateJson(result, 200);
}
