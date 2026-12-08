/** P5.3 — private essay upsert; all responses are user-specific and no-store. */
import { upsertReadingEssayInputSchema } from "@powlshaw/contracts";

import { authenticateRequest } from "../../../../../server/auth/session-store";
import { getDatabase } from "../../../../../server/db";
import { privateJson } from "../../../../../server/http/private-response";
import { upsertReadingEssay } from "../../../../../server/reading/essays";
import { schedulePendingTagDrain } from "../../../../../server/cache/drain";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);
  const { slug } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "invalid_json" }, 400);
  }
  const parsed = upsertReadingEssayInputSchema.safeParse(body);
  if (!parsed.success) {
    return privateJson({ error: "invalid_input", issues: parsed.error.issues }, 400);
  }
  const input = { ...parsed.data, bookSlug: slug };
  const result = await upsertReadingEssay(handle.client, actor.id, input);
  if (!result.ok) return privateJson({ error: result.code }, result.status);
  schedulePendingTagDrain();
  return privateJson(result);
}
