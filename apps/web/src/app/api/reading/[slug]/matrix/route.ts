/**
 * P5.2 — `GET /api/reading/[slug]/matrix` (`07 §3.2`).
 *
 * Private per-viewer progress matrix: `no-store`, login required, and no row
 * ever carries a `user_id`.
 */
import { getDatabase } from "../../../../../server/db";
import { authenticateRequest } from "../../../../../server/auth/session-store";
import { privateJson } from "../../../../../server/http/private-response";
import { loadReadingProgressMatrix } from "../../../../../server/reading/queries";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await context.params;
  const handle = await getDatabase();
  const { actor } = await authenticateRequest(handle.client, request);
  if (!actor) return privateJson({ error: "unauthorized" }, 401);

  const matrix = await loadReadingProgressMatrix(handle.client, actor.id, slug);
  if (!matrix) return privateJson({ error: "not_found" }, 404);
  return privateJson(matrix, 200);
}
