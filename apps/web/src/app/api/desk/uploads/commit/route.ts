import { after, NextResponse } from "next/server";
import { getDatabase } from "../../../../../server/db";
import { resolveActor } from "../../../../../server/auth/session";
import { getStorageProvider } from "../../../../../server/storage";
import { authorizeUploadTarget } from "../../../../../server/uploads/authorize";
import { getUploadJob } from "../../../../../server/uploads/lease";
import { processUploadJob } from "../../../../../server/uploads/pipeline";

/** 01 §4 R4 — commit returns 202 immediately; processing runs after the response. */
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
  const jobId = typeof body["jobId"] === "string" ? body["jobId"] : "";
  if (!jobId) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const job = await getUploadJob(handle.client, jobId);
  if (!job) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (job.uploaderUserId !== actor.id && actor.role !== "admin") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (job.status === "committed" || job.status === "failed") {
    return NextResponse.json({ error: "already_terminal", status: job.status }, { status: 409 });
  }
  // Re-check at commit time: authorisation may have changed since presign.
  const authorization = await authorizeUploadTarget(
    handle.client,
    actor,
    job.purpose as Parameters<typeof authorizeUploadTarget>[2],
    job.targetEntityId,
  );
  if (!authorization.ok) {
    const status =
      authorization.reason === "target_required"
        ? 400
        : authorization.reason === "target_not_found"
          ? 404
          : 403;
    return NextResponse.json({ error: authorization.reason }, { status });
  }

  const storage = getStorageProvider();
  const run = async (): Promise<void> => {
    await processUploadJob(jobId, { client: handle.client, storage });
  };
  try {
    after(run);
  } catch {
    void run();
  }
  return NextResponse.json({ jobId, status: "processing" }, { status: 202 });
}
