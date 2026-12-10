/**
 * 03 §4 R3 — the account's own pen-name claims (`GET`) and new submissions (`POST`).
 * Both responses are private/no-store because the payload is account-scoped.
 */
import { getDatabase } from "../../../../server/db";
import { authenticateRequest } from "../../../../server/auth/session-store";
import { listOwnClaims, submitPenNameClaim } from "../../../../server/auth/claims";
import { privateJson } from "../../../../server/http/private-response";

export async function GET(request: Request): Promise<Response> {
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);

  const claims = await listOwnClaims(handle.client, actor.id);
  return privateJson({ claims }, 200);
}

export async function POST(request: Request): Promise<Response> {
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);

  let rawInput: unknown;
  try {
    rawInput = await request.json();
  } catch {
    return privateJson({ error: "invalid_json" }, 400);
  }

  const result = await submitPenNameClaim(handle.client, {
    userId: actor.id,
    rawInput,
    now: new Date(),
  });
  if (!result.ok) {
    const retryAfter = result.retryAfterSeconds ?? null;
    return privateJson(
      { error: result.code, retryAfterSeconds: retryAfter },
      result.status,
      retryAfter === null ? undefined : { "retry-after": String(retryAfter) },
    );
  }
  return privateJson(
    {
      claimId: result.claimId,
      authorSlug: result.authorSlug,
      preferredPenName: result.preferredPenName,
    },
    201,
  );
}
