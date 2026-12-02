import type { NextRequest } from "next/server";
import { getDatabase } from "../../../../../../server/db";
import { resolveActor } from "../../../../../../server/auth/session";
import { resolveWorkMedia } from "../../../../../../server/media/access";
import { mediaDenied, mediaRedirect } from "../../../../../../server/media/respond";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ workRef: string; file: string }> },
): Promise<Response> {
  const { workRef, file } = await context.params;
  const handle = await getDatabase();
  const actor = await resolveActor(handle.client, request);
  const decision = await resolveWorkMedia(handle.client, {
    workRef: decodeURIComponent(workRef),
    fileName: decodeURIComponent(file),
    actor,
  });
  return decision.allow ? mediaRedirect(decision, request) : mediaDenied(decision);
}
