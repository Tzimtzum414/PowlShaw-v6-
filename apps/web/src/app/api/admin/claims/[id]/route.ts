/**
 * 03 §4 R3 — admin-only pen-name claim review.
 *
 * Curators cannot decide claims: ownership transfer is account security and is
 * reserved to `admin`. The route never trusts client headers; it DB-verifies
 * the session through `authenticateRequest`.
 */
import { getDatabase } from "../../../../../server/db";
import { authenticateRequest } from "../../../../../server/auth/session-store";
import { approvePenNameClaim, rejectPenNameClaim } from "../../../../../server/auth/claims";
import { privateJson } from "../../../../../server/http/private-response";

type ClaimAction = "approve" | "reject";

function parseAction(rawInput: unknown): ClaimAction | null {
  if (typeof rawInput !== "object" || rawInput === null) return null;
  const action = (rawInput as Record<string, unknown>).action;
  return action === "approve" || action === "reject" ? action : null;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);
  if (actor.role !== "admin") return privateJson({ error: "forbidden" }, 403);

  let rawInput: unknown;
  try {
    rawInput = await request.json();
  } catch {
    return privateJson({ error: "invalid_json" }, 400);
  }
  const action = parseAction(rawInput);
  if (action === null) return privateJson({ error: "invalid_action" }, 400);

  const result =
    action === "approve"
      ? await approvePenNameClaim(handle.client, {
          claimId: id,
          reviewerId: actor.id,
          now: new Date(),
        })
      : await rejectPenNameClaim(handle.client, {
          claimId: id,
          reviewerId: actor.id,
          now: new Date(),
        });
  if (!result.ok) return privateJson({ error: result.code }, result.status);
  return privateJson(
    {
      authorSlug: result.authorSlug,
      affectedUserIds: result.affectedUserIds,
      cacheTags: result.cacheTags,
    },
    200,
  );
}
