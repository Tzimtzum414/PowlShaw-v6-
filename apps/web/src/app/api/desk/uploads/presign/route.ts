import { NextResponse } from "next/server";
import { getDatabase } from "../../../../../server/db";
import { resolveActor } from "../../../../../server/auth/session";
import { getStorageProvider } from "../../../../../server/storage";
import { authorizeUploadTarget } from "../../../../../server/uploads/authorize";
import {
  createUploadJob,
  isUploadPurpose,
  UploadJobInputError,
} from "../../../../../server/uploads/jobs";

const PRESIGN_TTL_SECONDS = 900;
const PRESIGN_WINDOW_MS = 15 * 60 * 1000;
const PRESIGN_LIMIT = 30;

export async function POST(request: Request): Promise<Response> {
  const handle = await getDatabase();
  const actor = await resolveActor(handle.client, request);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const now = Date.now();
  const stamp = new Date(now).toISOString();
  const expiresAt = new Date(now + PRESIGN_WINDOW_MS).toISOString();
  const allowed = await handle.client.execute({
    sql: `INSERT INTO action_rate_limits (scope_key, action_type, hit_count, window_started_at, expires_at, updated_at)
          VALUES (?, 'upload_presign', 1, ?, ?, ?)
          ON CONFLICT(scope_key) DO UPDATE SET
            hit_count = CASE WHEN expires_at <= excluded.updated_at THEN 1 ELSE hit_count + 1 END,
            window_started_at = CASE WHEN expires_at <= excluded.updated_at THEN excluded.window_started_at ELSE window_started_at END,
            expires_at = CASE WHEN expires_at <= excluded.updated_at THEN excluded.expires_at ELSE expires_at END,
            updated_at = excluded.updated_at
          WHERE expires_at <= excluded.updated_at OR hit_count < ?`,
    args: [`upload_presign:${actor.id}`, stamp, expiresAt, stamp, PRESIGN_LIMIT],
  });
  if (!allowed.rowsAffected) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "invalid_request" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const purpose = typeof body["purpose"] === "string" ? body["purpose"] : "";
  const expectedMime = typeof body["mimeType"] === "string" ? body["mimeType"] : "";
  const declaredBytes = Number(body["byteLength"]);
  const targetEntityId = typeof body["targetEntityId"] === "string" ? body["targetEntityId"] : null;
  if (!isUploadPurpose(purpose) || expectedMime.length === 0 || !Number.isFinite(declaredBytes)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const authorization = await authorizeUploadTarget(handle.client, actor, purpose, targetEntityId);
  if (!authorization.ok) {
    const status =
      authorization.reason === "target_required"
        ? 400
        : authorization.reason === "target_not_found"
          ? 404
          : 403;
    return NextResponse.json({ error: authorization.reason }, { status });
  }

  try {
    const job = await createUploadJob(handle.client, {
      uploaderUserId: actor.id,
      purpose,
      targetEntityId,
      expectedMime,
      declaredBytes,
    });
    const uploadUrl = await getStorageProvider().signPutUrl("staging", job.stagingKey, {
      expiresInSeconds: PRESIGN_TTL_SECONDS,
      contentLength: declaredBytes,
      contentType: expectedMime,
    });
    return NextResponse.json(
      { jobId: job.jobId, uploadUrl, maxBytes: job.maxBytes, expiresAt: job.expiresAt },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof UploadJobInputError) {
      return NextResponse.json({ error: error.code, message: error.message }, { status: 400 });
    }
    throw error;
  }
}
