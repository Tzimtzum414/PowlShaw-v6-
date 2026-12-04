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

export async function POST(request: Request): Promise<Response> {
  const handle = await getDatabase();
  const actor = await resolveActor(handle.client, request);
  if (!actor) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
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
