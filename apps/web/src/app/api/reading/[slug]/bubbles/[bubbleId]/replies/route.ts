/**
 * P5.3 — one-layer reply under a margin bubble (07 §3.3). Replies bump the
 * parent counter inside the same transaction and raise a `bubble_replied`
 * notification for the bubble owner.
 */
import { authenticateRequest } from "../../../../../../../server/auth/session-store";
import { getDatabase } from "../../../../../../../server/db";
import { privateJson } from "../../../../../../../server/http/private-response";
import { addMarginBubbleReply } from "../../../../../../../server/reading/bubbles";
import { schedulePendingTagDrain } from "../../../../../../../server/cache/drain";

function readContentText(body: unknown): unknown {
  if (typeof body !== "object" || body === null) return undefined;
  const record = body as Record<string, unknown>;
  return record["contentText"] ?? record["content_text"];
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string; bubbleId: string }> },
): Promise<Response> {
  const { bubbleId } = await context.params;
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (actor === null) return privateJson({ error: "unauthorized" }, 401);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return privateJson({ error: "invalid_json" }, 400);
  }
  const contentText = readContentText(raw);
  if (typeof contentText !== "string" || contentText.trim().length === 0) {
    return privateJson({ error: "invalid_input" }, 400);
  }

  const outcome = await addMarginBubbleReply(handle.client, actor.id, bubbleId, contentText);
  if (!outcome.ok) {
    return outcome.retryAfterSeconds === undefined
      ? privateJson({ error: outcome.code }, outcome.status)
      : privateJson(
          { error: outcome.code, retryAfterSeconds: outcome.retryAfterSeconds },
          outcome.status,
          { "retry-after": String(outcome.retryAfterSeconds) },
        );
  }
  schedulePendingTagDrain();
  return privateJson({ ok: true, replyRef: outcome.replyRef }, 200);
}
