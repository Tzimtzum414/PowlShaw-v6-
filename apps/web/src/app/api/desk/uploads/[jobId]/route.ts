import { NextResponse } from "next/server";
import { getDatabase } from "../../../../../server/db";
import { resolveActor } from "../../../../../server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
): Promise<Response> {
  const { jobId } = await context.params;
  const handle = await getDatabase();
  const actor = await resolveActor(handle.client, request);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const result = await handle.client.execute({
    sql: "SELECT * FROM upload_jobs WHERE id = ? LIMIT 1",
    args: [jobId],
  });
  const row = result.rows[0];
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (String(row["uploader_user_id"] ?? "") !== actor.id && actor.role !== "admin") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  let payload: unknown = null;
  if (typeof row["result_json"] === "string") {
    try {
      payload = JSON.parse(row["result_json"] as string);
    } catch {
      payload = null;
    }
  }
  return NextResponse.json({
    jobId,
    status: row["status"],
    attemptCount: Number(row["attempt_count"]),
    progress: row["progress_json"] === null ? null : JSON.parse(String(row["progress_json"])),
    result: payload,
    error: row["error_message"],
    expiresAt: row["expires_at"],
  });
}
