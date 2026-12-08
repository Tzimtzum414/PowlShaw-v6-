/**
 * P5.2 — 07 §4 R3 co-reading enrollment and monotonic progress sync.
 *
 * Enrollment is idempotent (`UNIQUE(book_id, user_id)`): re-enrolling refreshes
 * the optional pen name and the spoiler switch without resetting progress.
 * Progress is merge-only — `last_chapter_index` never moves backwards and the
 * completed set is a union — because the reading room flushes with
 * `navigator.sendBeacon` and those requests can arrive out of order.
 */
import { randomUUID } from "node:crypto";

import {
  cacheTag,
  CHAPTER_NOTE_PARAGRAPH_INDEX,
  type EnrollReadingBookInput,
  type SyncReadingProgressInput,
} from "@powlshaw/contracts";

import { withWriteTransaction } from "../auth/identity.ts";
import { mergePendingTagsInTransaction } from "../cache/pending-tags.ts";
import type { LibsqlClient } from "../db/index.ts";
import {
  findEnrollment,
  findReadingBookBySlug,
  mergeCompletedIndices,
  parseCompletedIndices,
  serializeCompletedIndices,
} from "./permissions.ts";

type Reader = Pick<LibsqlClient, "execute">;

export type ReadingWriteErrorCode =
  "unauthorized" | "invalid_input" | "not_found" | "not_enrolled" | "author_invalid";

export interface ReadingWriteFailure {
  readonly ok: false;
  readonly code: ReadingWriteErrorCode;
  readonly status: number;
}

export interface EnrollmentSuccess {
  readonly ok: true;
  readonly bookSlug: string;
  readonly enrollmentRef: string;
  readonly alreadyEnrolled: boolean;
  readonly spoilerLockEnabled: boolean;
}

export interface ProgressSuccess {
  readonly ok: true;
  readonly lastChapterIndex: number;
  readonly lastScrollParagraph: number;
  readonly completedChapterIndices: readonly number[];
  readonly spoilerLockEnabled: boolean;
  readonly updatedAt: string;
}

function failure(code: ReadingWriteErrorCode, status: number): ReadingWriteFailure {
  return { ok: false, code, status };
}

function s(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function n(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

interface ActorRow {
  readonly id: string;
  readonly username: string;
  readonly status: string;
  readonly is_active: number;
}

export async function loadActiveActor(
  client: Pick<LibsqlClient, "execute">,
  actorId: string,
): Promise<ActorRow | null> {
  const result = await client.execute({
    sql: "SELECT id, username, status, is_active FROM users WHERE id = ? LIMIT 1",
    args: [actorId],
  });
  const row = result.rows[0];
  if (!row) return null;
  if (s(row["status"]) !== "active" || n(row["is_active"]) !== 1) return null;
  return {
    id: s(row["id"]),
    username: s(row["username"]),
    status: s(row["status"]),
    is_active: n(row["is_active"]),
  };
}

async function resolveClaimedAuthorId(
  tx: Reader,
  actorId: string,
  authorSlug: string | null | undefined,
): Promise<{ ok: true; authorId: string | null } | ReadingWriteFailure> {
  if (!authorSlug) return { ok: true, authorId: null };
  const result = await tx.execute({
    sql: "SELECT id, claimed_by_user_id FROM authors WHERE slug = ? LIMIT 1",
    args: [authorSlug],
  });
  const row = result.rows[0];
  if (!row) return failure("author_invalid", 403);
  if (s(row["claimed_by_user_id"]) !== actorId) return failure("author_invalid", 403);
  return { ok: true, authorId: s(row["id"]) };
}

export async function enrollReadingBook(
  client: LibsqlClient,
  actorId: string,
  input: EnrollReadingBookInput,
  now: Date = new Date(),
): Promise<EnrollmentSuccess | ReadingWriteFailure> {
  const actor = await loadActiveActor(client, actorId);
  if (!actor) return failure("unauthorized", 401);

  const book = await findReadingBookBySlug(client, input.bookSlug);
  // A withdrawn book answers exactly like a book that never existed (`07 §4 R2`).
  if (!book || book.status === "taken_down") return failure("not_found", 404);

  const author = await resolveClaimedAuthorId(client, actorId, input.authorSlug);
  if (!author.ok) return author;

  const timestamp = now.toISOString();
  return withWriteTransaction(client, async (tx) => {
    const existing = await findEnrollment(tx, book.id, actorId);
    if (existing) {
      await tx.execute({
        sql: "UPDATE reading_enrollments SET author_id = ?, spoiler_lock_enabled = ?, updated_at = ? WHERE id = ? AND user_id = ?",
        args: [
          author.authorId ?? existing.author_id,
          (input.spoilerLockEnabled ?? true) ? 1 : 0,
          timestamp,
          existing.id,
          actorId,
        ],
      });
      await mergePendingTagsInTransaction(tx, [cacheTag.reading(book.slug)], now);
      return {
        ok: true,
        bookSlug: book.slug,
        enrollmentRef: existing.id,
        alreadyEnrolled: true,
        spoilerLockEnabled: input.spoilerLockEnabled ?? true,
      };
    }

    const enrollmentId = randomUUID();
    await tx.execute({
      sql: `INSERT INTO reading_enrollments
              (id, book_id, user_id, author_id, last_chapter_index, last_scroll_paragraph,
               completed_chapters_json, spoiler_lock_enabled, enrolled_at, updated_at)
            VALUES (?, ?, ?, ?, 1, 0, '[]', ?, ?, ?)`,
      args: [
        enrollmentId,
        book.id,
        actorId,
        author.authorId,
        (input.spoilerLockEnabled ?? true) ? 1 : 0,
        timestamp,
        timestamp,
      ],
    });
    await mergePendingTagsInTransaction(tx, [cacheTag.reading(book.slug)], now);
    return {
      ok: true,
      bookSlug: book.slug,
      enrollmentRef: enrollmentId,
      alreadyEnrolled: false,
      spoilerLockEnabled: input.spoilerLockEnabled ?? true,
    };
  });
}

export async function syncReadingProgress(
  client: LibsqlClient,
  actorId: string,
  input: SyncReadingProgressInput,
  now: Date = new Date(),
): Promise<ProgressSuccess | ReadingWriteFailure> {
  const actor = await loadActiveActor(client, actorId);
  if (!actor) return failure("unauthorized", 401);

  const book = await findReadingBookBySlug(client, input.bookSlug);
  if (!book || book.status === "taken_down") return failure("not_found", 404);
  if (book.total_chapters > 0 && input.lastChapterIndex > book.total_chapters) {
    return failure("invalid_input", 400);
  }

  const timestamp = now.toISOString();
  return withWriteTransaction(client, async (tx) => {
    const enrollment = await findEnrollment(tx, book.id, actorId);
    if (!enrollment) return failure("not_enrolled", 403);

    const nextLastChapter = Math.max(enrollment.last_chapter_index, input.lastChapterIndex);
    const merged = mergeCompletedIndices(
      parseCompletedIndices(enrollment.completed_chapters_json),
      input.completedChapterIndices,
      book.total_chapters,
    );
    // A stale beacon from an earlier chapter must not rewind the scroll position
    // of the frontier chapter; a beacon at or past the frontier may move it
    // forward or backwards (the reader scrolled up).
    const nextScroll =
      input.lastChapterIndex >= enrollment.last_chapter_index
        ? Math.max(0, input.lastScrollParagraph)
        : enrollment.last_scroll_paragraph;
    const nextSpoilerLock =
      input.spoilerLockEnabled === undefined
        ? enrollment.spoiler_lock_enabled
        : input.spoilerLockEnabled
          ? 1
          : 0;

    await tx.execute({
      sql: `UPDATE reading_enrollments
               SET last_chapter_index = ?, last_scroll_paragraph = ?,
                   completed_chapters_json = ?, spoiler_lock_enabled = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`,
      args: [
        nextLastChapter,
        nextScroll,
        serializeCompletedIndices(merged),
        nextSpoilerLock,
        timestamp,
        enrollment.id,
        actorId,
      ],
    });
    await mergePendingTagsInTransaction(tx, [cacheTag.reading(book.slug)], now);
    return {
      ok: true,
      lastChapterIndex: nextLastChapter,
      lastScrollParagraph: nextScroll,
      completedChapterIndices: merged,
      spoilerLockEnabled: nextSpoilerLock === 1,
      updatedAt: timestamp,
    };
  });
}

/**
 * Chapter-note toggle keeps the sentinel (`paragraph_index = -1`) out of normal
 * anchor validation; the route reuses this to decide chapter-note mode.
 */
export function isChapterNoteParagraph(paragraphIndex: number): boolean {
  return paragraphIndex === CHAPTER_NOTE_PARAGRAPH_INDEX;
}
