import { randomUUID } from "node:crypto";
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import type { StorageProvider } from "../storage/types";
import { randomMediaFileName } from "../storage/types";
import { processImage } from "./image";
import { claimUploadJob, failUploadJob, getUploadJob, type UploadJobRow } from "./lease";
import { assertZipSafe, inspectZip, UploadValidationError, validateUpload } from "./validation";

export type OwnerType = "work" | "lore" | "reading_book" | "private_drawer";

export function ownerTypeForPurpose(purpose: string): OwnerType {
  switch (purpose) {
    case "lore_media":
      return "lore";
    case "reading_book":
      return "reading_book";
    case "reviews_xlsx":
      return "private_drawer";
    default:
      return "work";
  }
}

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "application/epub+zip": "epub",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/zip": "zip",
};

export interface ProcessDeps {
  client: LibsqlClient;
  storage: StorageProvider;
  now?: () => Date;
  pro?: boolean;
}

export type ProcessOutcome =
  | { status: "committed"; jobId: string; fence: number; mediaAssetId: string; storageKey: string }
  | { status: "fenced_out"; jobId: string }
  | { status: "busy"; jobId: string; reason: string }
  | { status: "failed"; jobId: string; error: string };

/**
 * 01 §4 R4 — claim (fencing) → validate → transform → fenced commit.
 * Every terminal write is conditional on attempt_count = :mine.
 */
export async function processUploadJob(jobId: string, deps: ProcessDeps): Promise<ProcessOutcome> {
  const now = deps.now ?? (() => new Date());
  const claim = await claimUploadJob(deps.client, jobId, now());
  if (!claim.claimed) {
    return claim.reason === "not_found"
      ? { status: "busy", jobId, reason: "not_found" }
      : { status: "busy", jobId, reason: claim.reason };
  }
  const fence = claim.attemptCount;

  const job = await getUploadJob(deps.client, jobId);
  if (!job) return { status: "busy", jobId, reason: "not_found" };

  let writtenKey: string | null = null;
  try {
    const staged = await deps.storage.getObject("staging", job.stagingKey);
    if (!staged) throw new UploadValidationError("staging_missing", "staged object not found");
    if (staged.byteLength !== job.declaredBytes) {
      throw new UploadValidationError(
        "length_mismatch",
        `declared ${job.declaredBytes} bytes but staged ${staged.byteLength}`,
      );
    }

    const validation = validateUpload({
      purpose: job.purpose,
      expectedMime: job.expectedMime,
      bytes: staged,
      declaredBytes: job.declaredBytes,
      maxBytes: job.maxBytes,
      ...(deps.pro === undefined ? {} : { pro: deps.pro }),
    });

    let outputBytes = staged;
    let outputMime: string = validation.mime;
    let isBright = 0;

    if (validation.mime === "application/zip") {
      throw new UploadValidationError("mime_mismatch", "unlabelled ZIP archives are not accepted");
    }
    if (validation.mime.startsWith("image/")) {
      const processed = await processImage(staged);
      outputBytes = processed.bytes;
      outputMime = processed.mime;
      isBright = processed.isBright ? 1 : 0;
    } else if (
      validation.mime ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      validation.mime === "application/epub+zip" ||
      validation.mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ) {
      assertZipSafe(inspectZip(staged));
    }

    const extension = EXTENSION_BY_MIME[outputMime] ?? "bin";
    const fileName = randomMediaFileName(extension);
    const ownerType = ownerTypeForPurpose(job.purpose);
    const storageKey = `cas/${ownerType}/${fence}/${fileName}`;
    const stored = await deps.storage.putObject("media", storageKey, outputBytes, {
      contentType: outputMime,
    });
    writtenKey = storageKey;

    const mediaAssetId = randomUUID();
    const timestamp = now().toISOString();
    const resultJson = JSON.stringify({
      mediaAssetId,
      storageKey,
      mime: outputMime,
      byteSize: stored.byteSize,
      isBright,
      fileName,
    });

    const tx = await deps.client.transaction("write");
    let transitioned = false;
    try {
      const update = await tx.execute({
        sql: `UPDATE upload_jobs
                 SET status = 'committed', result_json = ?, error_message = NULL, updated_at = ?
               WHERE id = ? AND status = 'processing' AND attempt_count = ?`,
        args: [resultJson, timestamp, jobId, fence],
      });
      if (update.rowsAffected !== 1) {
        await tx.rollback();
        await deps.storage.deleteObject("media", storageKey).catch(() => undefined);
        writtenKey = null;
        return { status: "fenced_out", jobId };
      }
      await tx.execute({
        sql: `INSERT INTO media_assets
                (id, owner_type, owner_id, file_name, storage_key, mime_type, byte_size, sha256,
                 scope, chapter_index, is_bright, status, uploaded_by_user_id, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'active', ?, ?, ?)`,
        args: [
          mediaAssetId,
          ownerType,
          job.targetEntityId ?? job.uploaderUserId ?? "unassigned",
          fileName,
          storageKey,
          outputMime,
          stored.byteSize,
          stored.sha256,
          job.purpose === "work_docx" || job.purpose === "work_pdf" ? "draft_only" : "published",
          isBright,
          job.uploaderUserId,
          timestamp,
          timestamp,
        ],
      });
      await tx.commit();
      transitioned = true;
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }

    if (!transitioned) return { status: "fenced_out", jobId };
    await deps.storage.deleteObject("staging", job.stagingKey).catch(() => undefined);
    return { status: "committed", jobId, fence, mediaAssetId, storageKey };
  } catch (error) {
    const message = error instanceof Error ? error.message : "upload processing failed";
    if (writtenKey) await deps.storage.deleteObject("media", writtenKey).catch(() => undefined);
    const failed = await failUploadJob(deps.client, jobId, fence, message, now()).catch(
      () => false,
    );
    // Only the worker that won the terminal transition may delete the staging
    // object; a fenced-out worker must not destroy the new worker's input.
    if (failed) {
      await deps.storage.deleteObject("staging", job.stagingKey).catch(() => undefined);
    }
    return { status: "failed", jobId, error: message };
  }
}

export async function listUploadJob(
  client: LibsqlClient,
  jobId: string,
): Promise<UploadJobRow | null> {
  return getUploadJob(client, jobId);
}
