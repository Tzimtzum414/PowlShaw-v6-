import { randomUUID } from "node:crypto";
import { CHAPTER_NOTE_PARAGRAPH_INDEX, rebindTextAnchor } from "@powlshaw/contracts";
import { extractVisibleText } from "../../../../../packages/contracts/src/algorithms/word-count";
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import {
  decodeHtmlEntities,
  epubWordCount,
  splitEpub,
  type EpubChapter,
} from "../../lib/server/epub-splitter";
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

interface StoredChapterImage {
  url: string;
  width?: number;
  height?: number;
}

const IMG_TAG = /<img\b[^>]*>/giu;
const SRC_ATTR = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu;

/**
 * Points sanitized `<img>` tags at the URLs minted for this upload and stamps
 * the intrinsic dimensions sharp reported. Dimensions are rendered as
 * `width`/`height` attributes (EPUB content has no CSS constraint), which keeps
 * CLS at zero without touching the frozen `media_assets` contract.
 */
function rewriteImageSources(html: string, images: Map<string, StoredChapterImage>): string {
  return html.replace(IMG_TAG, (tag) => {
    const src = SRC_ATTR.exec(tag);
    if (!src) return tag;
    const raw = src[1] ?? src[2] ?? src[3] ?? "";
    const stored = images.get(decodeHtmlEntities(raw)) ?? images.get(raw);
    if (!stored) return tag;
    let next = tag.replace(src[0], `src="${stored.url}"`);
    if (stored.width && stored.height) {
      next = next
        .replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu, "")
        .replace(/\s*\/?>$/u, "");
      next += ` width="${stored.width}" height="${stored.height}" />`;
    }
    return next;
  });
}

async function storeChapterImages(
  chapter: EpubChapter,
  fence: number,
  bookId: string,
  deps: ProcessDeps,
  written: string[],
  assets: ReadingBookAsset[],
): Promise<Map<string, StoredChapterImage>> {
  const images = new Map<string, StoredChapterImage>();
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
    images.set(image.src, {
      url: `/api/private/media/books/${encodeURIComponent(bookId)}/${fileName}`,
      width: processed.width,
      height: processed.height,
    });
  }
  return images;
}

/** 07 §4 R2 / D75 — split, sanitize and index a book; the original package is never persisted. */
interface RetiredChapterBubble {
  id: string;
  quoteExact: string;
  quotePrefix: string;
  quoteSuffix: string;
  paragraphIndex: number;
}

function compactForMatch(text: string): string {
  return text.replace(/\s+/gu, "");
}

/**
 * D75 / 07 R1 — a re-split may retire a chapter. A bubble is moved only when
 * its quote anchors with confidence in exactly one new chapter; ambiguous or
 * unmatched bubbles stay on the retired chapter id (the historical fold)
 * instead of being force-migrated to an unrelated chapter.
 */
function planChapterBubbleRebinds(
  chapters: readonly EpubChapter[],
  chapterIds: readonly string[],
  bubbles: readonly RetiredChapterBubble[],
): Map<string, string> {
  const candidates = chapters
    .map((chapter, position) => ({
      id: chapterIds[position]!,
      visibleText: extractVisibleText(chapter.html, "anchor"),
    }))
    .filter((candidate) => candidate.visibleText.trim().length > 0)
    .map((candidate) => ({ ...candidate, compact: compactForMatch(candidate.visibleText) }));
  const moves = new Map<string, string>();
  for (const bubble of bubbles) {
    const exact = bubble.quoteExact.trim();
    if (!exact || bubble.paragraphIndex === CHAPTER_NOTE_PARAGRAPH_INDEX) continue;
    const compactQuote = compactForMatch(exact);
    if (!compactQuote) continue;
    const matches = new Set<string>();
    for (const candidate of candidates) {
      if (!candidate.compact.includes(compactQuote)) continue;
      const result = rebindTextAnchor(
        [candidate.visibleText],
        {
          paragraphIndex: 0,
          start: -1,
          end: -1,
          exact,
          ...(bubble.quotePrefix ? { prefix: bubble.quotePrefix } : {}),
          ...(bubble.quoteSuffix ? { suffix: bubble.quoteSuffix } : {}),
        },
        "bubble",
      );
      if (result.status === "exact" || result.status === "context" || result.status === "fuzzy") {
        matches.add(candidate.id);
      }
    }
    if (matches.size === 1) moves.set(bubble.id, [...matches][0]!);
  }
  return moves;
}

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
    sql: "SELECT id, status, copyright_basis FROM reading_books WHERE id = ?",
    args: [bookId],
  });
  const bookRow = book.rows[0];
  if (!bookRow) {
    throw new UploadValidationError("target_missing", "reading book not found");
  }
  // D07/D75 — a taken-down book keeps its chapters and media untouched: the
  // rejection must happen before any write or storage deletion below.
  if (String(bookRow["status"]) === "taken_down") {
    // `UploadValidationError` carries (code, message); its code is a free-form
    // string and the presign route maps `target_not_found` to 404.
    throw new UploadValidationError("target_not_found", "Reading book is taken down");
  }
  const copyrightBasis = String(bookRow["copyright_basis"] ?? "");
  if (
    copyrightBasis !== "public_domain" &&
    copyrightBasis !== "licensed" &&
    copyrightBasis !== "club_internal_study"
  ) {
    throw new UploadValidationError(
      "copyright_basis_invalid",
      "reading book copyright_basis is not publishable",
    );
  }

  // Capture the current chapter/media inventory *before* the split so a
  // re-upload can reuse chapter ids (margin bubbles point at them by id) and
  // can retire the storage objects of the superseded version.
  const previousChapters = await deps.client.execute({
    sql: "SELECT id, chapter_index FROM reading_chapters WHERE book_id = ? ORDER BY chapter_index",
    args: [bookId],
  });
  const previousAssets = await deps.client.execute({
    sql: "SELECT storage_key FROM media_assets WHERE owner_type = 'reading_book' AND owner_id = ?",
    args: [bookId],
  });
  // D75: bubbles on a retired chapter are re-anchored by quote below; capture
  // them before the chapter rows disappear.
  const previousBubbles = await deps.client.execute({
    sql: `SELECT b.id, b.quote_exact, b.quote_prefix, b.quote_suffix, b.paragraph_index
            FROM margin_bubbles b
            JOIN reading_chapters c ON c.id = b.target_id
           WHERE b.target_type = 'book_chapter' AND c.book_id = ?`,
    args: [bookId],
  });

  const chapters = await splitEpub(staged);
  const chapterIdByIndex = new Map<number, string>();
  for (const row of previousChapters.rows) {
    const index = Number(row.chapter_index);
    if (Number.isInteger(index) && index >= 1) chapterIdByIndex.set(index, String(row.id));
  }
  const chapterIds = chapters.map((chapter) => chapterIdByIndex.get(chapter.index) ?? randomUUID());
  const previousStorageKeys = previousAssets.rows
    .map((row) => String(row.storage_key))
    .filter((key) => key.length > 0);

  const written: string[] = [];
  const assets: ReadingBookAsset[] = [];
  try {
    for (const chapter of chapters) {
      const images = await storeChapterImages(chapter, fence, bookId, deps, written, assets);
      chapter.html = rewriteImageSources(chapter.html, images);
    }

    const bubbleRebinds = planChapterBubbleRebinds(
      chapters,
      chapterIds,
      previousBubbles.rows.map((row) => ({
        id: String(row.id),
        quoteExact: String(row.quote_exact ?? ""),
        quotePrefix: String(row.quote_prefix ?? ""),
        quoteSuffix: String(row.quote_suffix ?? ""),
        paragraphIndex: Number(row.paragraph_index ?? 0),
      })),
    );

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
      // Retire every previous asset row, including legacy whole-package
      // originals that carried no chapter index.
      await tx.execute({
        sql: "DELETE FROM media_assets WHERE owner_type = 'reading_book' AND owner_id = ?",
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
      for (let position = 0; position < chapters.length; position += 1) {
        const chapter = chapters[position]!;
        await tx.execute({
          sql: `INSERT INTO reading_chapters
                  (id, book_id, chapter_index, title, sanitized_html, word_count)
                VALUES (?, ?, ?, ?, ?, ?)`,
          args: [
            chapterIds[position]!,
            bookId,
            chapter.index,
            chapter.title,
            chapter.html,
            epubWordCount(chapter.html),
          ],
        });
      }
      // D75: bubbles are keyed by chapter id. Chapters that survived the
      // re-split keep their id; only a quote that anchors unambiguously in a
      // single new chapter is moved. Everything else deliberately stays on the
      // retired id so the reader's note is preserved in the historical fold.
      for (const [bubbleId, targetId] of bubbleRebinds) {
        await tx.execute({
          sql: `UPDATE margin_bubbles
                   SET target_id = ?, updated_at = ?
                 WHERE id = ? AND target_type = 'book_chapter'`,
          args: [targetId, timestamp, bubbleId],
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

    // The commit is the point of no return; the previous blobs are unlinked
    // best-effort so a storage hiccup cannot undo a successful re-upload.
    await Promise.all(
      previousStorageKeys.map((key) =>
        deps.storage.deleteObject("media", key).catch(() => undefined),
      ),
    );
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
