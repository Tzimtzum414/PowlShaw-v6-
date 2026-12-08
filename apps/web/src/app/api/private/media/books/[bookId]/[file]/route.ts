import type { NextRequest } from "next/server";
import { getDatabase } from "../../../../../../../server/db";
import { resolveActor } from "../../../../../../../server/auth/session";
import { resolveBookMedia } from "../../../../../../../server/media/access";
import { privateJson } from "../../../../../../../server/http/private-response";
import { mediaRedirect } from "../../../../../../../server/media/respond";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ bookId: string; file: string }> },
): Promise<Response> {
  const { bookId, file } = await context.params;
  const handle = await getDatabase();
  const actor = await resolveActor(handle.client, request);
  const decision = await resolveBookMedia(handle.client, {
    bookId,
    fileName: file,
    actor,
  });
  return decision.allow
    ? mediaRedirect(decision, request)
    : privateJson({ error: decision.reason }, decision.status);
}
