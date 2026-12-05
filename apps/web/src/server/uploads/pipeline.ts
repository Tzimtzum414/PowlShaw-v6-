import { randomUUID } from "node:crypto";
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import { epubWordCount, splitEpub, type EpubChapter } from "../../lib/server/epub-splitter";
import type { StorageProvider } from "../storage/types";
import { randomMediaFileName } from "../storage/types";
import { processImage } from "./image";
import { claimUploadJob, failUploadJob, getUploadJob, type UploadJobRow } from "./lease";
import { assertZipSafe, inspectZip, UploadValidationError, validateUpload } from "./validation";

export type OwnerType = "work" | "reading_book" | "private_drawer";

export function ownerTypeForPurpose(purpose: string): OwnerType {
  switch (purpose) {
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
    if (job.purpose === "reading_book") {
      assertZipSafe(inspectZip(staged));
      return await commitReadingBook({
        deps,
        job,
        fence,
        staged,
        timestamp: now().toISOString(),
      });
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

interface ReadingBookAsset {
  id: string;
  fileName: string;
  storageKey: string;
  byteSize: number;
  sha256: string;
  chapterIndex: number;
  isBright: number;
}

function rewriteImageSources(html: string, urls: Map<string, string>): string {
  return html.replace(
    /(\bsrc\s*=\s*)(?:"([^"]*)"|'([^']*)')/giu,
    (match, prefix: string, doubleQuoted?: string, singleQuoted?: string) => {
      const url = urls.get(doubleQuoted ?? singleQuoted ?? "");
      return url ? `${prefix}"${url}"` : match;
    },
  );
}

async function storeChapterImages(
  chapter: EpubChapter,
  fence: number,
  bookId: string,
  deps: ProcessDeps,
  written: string[],
  assets: ReadingBookAsset[],
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  for (const image of chapter.images) {
    let processed;
    try {
      processed = await processImage(image.bytes);
    } catch {
      // Vector/unsupported images are left out rather than failing the whole book.
      continue;
    }
    const extension = EXTENSION_BY_MIME[processed.mime] ?? "bin";
    const fileName = randomMediaFileName(extension);
    const storageKey = `cas/reading_book/${fence}/${fileName}`;
    const stored = await deps.storage.putObject("media", storageKey, processed.bytes, {
      contentType: processed.mime,
    });
    written.push(storageKey);
    assets.push({
      id: randomUUID(),
      fileName,
      storageKey,
      byteSize: stored.byteSize,
      sha256: stored.sha256,
      chapterIndex: chapter.index,
      isBright: processed.isBright ? 1 : 0,
    });
    urls.set(image.src, `/api/private/media/books/${encodeURIComponent(bookId)}/${fileName}`);
  }
  return urls;
}

/** 07 §4 R2 — split, sanitize and index a book; the original package is never persisted. */
async function commitReadingBook(input: {
  deps: ProcessDeps;
  job: UploadJobRow;
  fence: number;
  staged: Uint8Array;
  timestamp: string;
}): Promise<ProcessOutcome> {
  const { deps, job, fence, staged, timestamp } = input;
  const bookId = job.targetEntityId;
  if (!bookId) {
    throw new UploadValidationError("missing_target", "reading_book upload requires a book id");
  }
  const book = await deps.client.execute({
    sql: "SELECT id FROM reading_books WHERE id = ?",
    args: [bookId],
  });
  if (book.rows.length === 0) {
    throw new UploadValidationError("target_missing", "reading book not found");
  }

  const chapters = splitEpub(staged);
  const written: string[] = [];
  const assets: ReadingBookAsset[] = [];
  try {
    for (const chapter of chapters) {
      const urls = await storeChapterImages(chapter, fence, bookId, deps, written, assets);
      chapter.html = rewriteImageSources(chapter.html, urls);
    }

    const first = assets[0];
    const resultJson = JSON.stringify({
      mediaAssetId: first?.id ?? "",
      storageKey: first?.storageKey ?? "",
      mime: "application/epub+zip",
      byteSize: 0,
      isBright: 0,
      fileName: "",
      chapters: chapters.length,
    });

    const tx = await deps.client.transaction("write");
    try {
      const update = await tx.execute({
        sql: `UPDATE upload_jobs
                 SET status = 'committed', result_json = ?, error_message = NULL, updated_at = ?
               WHERE id = ? AND status = 'processing' AND attempt_count = ?`,
        args: [resultJson, timestamp, job.id, fence],
      });
      if (update.rowsAffected !== 1) {
        await tx.rollback();
        await Promise.all(
          written.map((key) => deps.storage.deleteObject("media", key).catch(() => undefined)),
        );
        return { status: "fenced_out", jobId: job.id };
      }
      await tx.execute({
        sql: "DELETE FROM reading_chapters WHERE book_id = ?",
        args: [bookId],
      });
      for (const asset of assets) {
        await tx.execute({
          sql: `INSERT INTO media_assets
                  (id, owner_type, owner_id, file_name, storage_key, mime_type, byte_size, sha256,
                   scope, chapter_index, is_bright, status, uploaded_by_user_id, created_at, updated_at)
                VALUES (?, 'reading_book', ?, ?, ?, ?, ?, ?, 'published', ?, ?, 'active', ?, ?, ?)`,
          args: [
            asset.id,
            bookId,
            asset.fileName,
            asset.storageKey,
            "image/webp",
            asset.byteSize,
            asset.sha256,
            asset.chapterIndex,
            asset.isBright,
            job.uploaderUserId,
            timestamp,
            timestamp,
          ],
        });
      }
      for (const chapter of chapters) {
        await tx.execute({
          sql: `INSERT INTO reading_chapters
                  (id, book_id, chapter_index, title, sanitized_html, word_count)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [
            randomUUID(),
            bookId,
            chapter.index,
            chapter.title,
            chapter.html,
            epubWordCount(chapter.html),
          ],
        });
      }
      await tx.execute({
        sql: "UPDATE reading_books SET total_chapters = ? WHERE id = ?",
        args: [chapters.length, bookId],
      });
      await tx.commit();
    } catch (error) {
      await tx.rollback().catch(() => undefined);
      throw error;
    }
  } catch (error) {
    await Promise.all(
      written.map((key) => deps.storage.deleteObject("media", key).catch(() => undefined)),
    );
    throw error;
  }

  await deps.storage.deleteObject("staging", job.stagingKey).catch(() => undefined);
  return {
    status: "committed",
    jobId: job.id,
    fence,
    mediaAssetId: assets[0]?.id ?? "",
    storageKey: assets[0]?.storageKey ?? "",
  };
}

export async function listUploadJob(
  client: LibsqlClient,
  jobId: string,
): Promise<UploadJobRow | null> {
  return getUploadJob(client, jobId);
}
