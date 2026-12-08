import { authenticateRequest } from "../../../../server/auth/session-store";
import { schedulePendingTagDrain } from "../../../../server/cache/drain";
import { getDatabase } from "../../../../server/db";
import { privateJson } from "../../../../server/http/private-response";
import { listAdminReadingBooks, upsertReadingBook } from "../../../../server/reading/admin";

export async function GET(request: Request): Promise<Response> {
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);
  if (actor.role !== "admin") return privateJson({ error: "forbidden" }, 403);
  return privateJson(await listAdminReadingBooks(handle.client));
}

export async function POST(request: Request): Promise<Response> {
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);
  if (actor.role !== "admin") return privateJson({ error: "forbidden" }, 403);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "invalid_json" }, 400);
  }
  const result = await upsertReadingBook(
    handle.client,
    actor.id,
    body as Parameters<typeof upsertReadingBook>[2],
  );
  if (!result.ok) return privateJson({ error: result.code }, result.status);
  schedulePendingTagDrain();
  return privateJson(result);
}
