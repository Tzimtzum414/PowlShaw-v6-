import { randomUUID } from "node:crypto";

import { cacheTag, type ReadingScheduleWeekDto } from "@powlshaw/contracts";

import { withWriteTransaction } from "../auth/identity.ts";
import { mergePendingTagsInTransaction } from "../cache/pending-tags.ts";
import type { LibsqlClient } from "../db/index.ts";
import { parseScheduleWeeks, type PublicReadingBookListItemDto } from "./queries.ts";

type Reader = Pick<LibsqlClient, "execute">;

export interface AdminReadingBookInput {
  readonly slug: string;
  readonly title: string;
  readonly bookAuthor: string;
  readonly introMarkdown: string;
  readonly scheduleWeeks: readonly ReadingScheduleWeekDto[];
  readonly status: "recruiting" | "active" | "concluded";
  readonly accessMode: "enrolled_only" | "concluded_members_readonly";
  readonly copyrightBasis: "public_domain" | "licensed" | "club_internal_study";
  readonly copyrightNote: string;
}

export interface AdminReadingBookListItemDto extends Omit<
  PublicReadingBookListItemDto,
  "accessMode" | "totalEssaysCount"
> {
  readonly id: string;
  readonly copyrightBasis: string;
  readonly copyrightNote: string;
  readonly takenDownAt: string | null;
}

export type ReadingAdminResult =
  | { readonly ok: true; readonly bookSlug: string }
  | { readonly ok: false; readonly code: string; readonly status: 400 | 401 | 403 | 404 | 409 };

const ADMIN_SELECT = `SELECT b.*,
  (SELECT COUNT(*) FROM reading_enrollments e WHERE e.book_id = b.id) AS enrolled_member_count,
  (SELECT COUNT(*) FROM margin_bubbles m
    WHERE m.target_type = 'book_chapter' AND m.visibility = 'co_reading_shared'
      AND m.target_id IN (SELECT id FROM reading_chapters WHERE book_id = b.id)) AS shared_bubbles_count`;

function validScheduleWeeks(value: unknown): value is readonly ReadingScheduleWeekDto[] {
  return (
    Array.isArray(value) &&
    value.every((entry) => {
      if (typeof entry !== "object" || entry === null) return false;
      const week = entry as Record<string, unknown>;
      return (
        Number.isInteger(week["weekNumber"]) &&
        Number(week["weekNumber"]) > 0 &&
        Number.isInteger(week["targetChapterIndex"]) &&
        Number(week["targetChapterIndex"]) >= 0 &&
        typeof week["label"] === "string" &&
        (week["dueAt"] === null || week["dueAt"] === undefined || typeof week["dueAt"] === "string")
      );
    })
  );
}

function validInput(input: AdminReadingBookInput): boolean {
  return (
    typeof input.slug === "string" &&
    /^[a-z0-9-]+$/.test(input.slug) &&
    input.slug.length >= 2 &&
    input.slug.length <= 80 &&
    typeof input.title === "string" &&
    input.title.trim().length >= 1 &&
    input.title.length <= 200 &&
    typeof input.bookAuthor === "string" &&
    input.bookAuthor.trim().length >= 1 &&
    input.bookAuthor.length <= 120 &&
    typeof input.introMarkdown === "string" &&
    input.introMarkdown.length <= 10000 &&
    validScheduleWeeks(input.scheduleWeeks) &&
    ["recruiting", "active", "concluded"].includes(input.status) &&
    ["enrolled_only", "concluded_members_readonly"].includes(input.accessMode) &&
    ["public_domain", "licensed", "club_internal_study"].includes(input.copyrightBasis) &&
    typeof input.copyrightNote === "string" &&
    input.copyrightNote.length <= 500
  );
}

async function requireAdmin(client: Reader, actorId: string): Promise<boolean> {
  const result = await client.execute({
    sql: "SELECT role, status FROM users WHERE id = ? LIMIT 1",
    args: [actorId],
  });
  const actor = result.rows[0];
  return actor?.["role"] === "admin" && actor["status"] === "active";
}

export async function listAdminReadingBooks(
  client: Reader,
): Promise<AdminReadingBookListItemDto[]> {
  const result = await client.execute({
    sql: `${ADMIN_SELECT} FROM reading_books b ORDER BY b.created_at DESC, b.id DESC`,
  });
  return result.rows.map((row) => ({
    id: String(row["id"]),
    slug: String(row["slug"]),
    title: String(row["title"]),
    bookAuthor: String(row["book_author"]),
    introMarkdown: String(row["intro_markdown"]),
    scheduleWeeks: parseScheduleWeeks(String(row["schedule_weeks_json"] ?? "[]")),
    status: String(row["status"]) as AdminReadingBookListItemDto["status"],
    accessMode: String(row["access_mode"]),
    copyrightBasis: String(row["copyright_basis"]),
    copyrightNote: String(row["copyright_note"]),
    takenDownAt: row["taken_down_at"] === null ? null : String(row["taken_down_at"]),
    totalChapters: Number(row["total_chapters"] ?? 0),
    enrolledMemberCount: Number(row["enrolled_member_count"] ?? 0),
    totalSharedBubblesCount: Number(row["shared_bubbles_count"] ?? 0),
    createdDateLabel: String(row["created_at"]).slice(0, 10),
  }));
}

export async function upsertReadingBook(
  client: LibsqlClient,
  actorId: string,
  input: AdminReadingBookInput,
): Promise<ReadingAdminResult> {
  if (!(await requireAdmin(client, actorId))) return { ok: false, code: "forbidden", status: 403 };
  if (typeof input !== "object" || input === null || !validInput(input)) {
    return { ok: false, code: "invalid_input", status: 400 };
  }
  try {
    return await withWriteTransaction(client, async (tx) => {
      const existing = await tx.execute({
        sql: "SELECT id, status FROM reading_books WHERE slug = ? LIMIT 1",
        args: [input.slug],
      });
      const book = existing.rows[0];
      if (book?.["status"] === "taken_down") {
        return { ok: false, code: "book_taken_down", status: 403 } as const;
      }
      const scheduleWeeks = input.scheduleWeeks.map((week) => ({
        weekNumber: week.weekNumber,
        label: week.label,
        targetChapterIndex: week.targetChapterIndex,
        dueAt: week.dueAt ?? null,
      }));
      const values = [
        input.title,
        input.bookAuthor,
        input.introMarkdown,
        JSON.stringify(scheduleWeeks),
        input.status,
        input.accessMode,
        input.copyrightBasis,
        input.copyrightNote,
      ];
      if (book) {
        await tx.execute({
          sql: `UPDATE reading_books SET title = ?, book_author = ?, intro_markdown = ?,
                       schedule_weeks_json = ?, status = ?, access_mode = ?, copyright_basis = ?,
                       copyright_note = ? WHERE id = ? AND status <> 'taken_down'`,
          args: [...values, String(book["id"])],
        });
      } else {
        await tx.execute({
          sql: `INSERT INTO reading_books
                  (id, slug, title, book_author, intro_markdown, schedule_weeks_json, status,
                   access_mode, copyright_basis, copyright_note, taken_down_at, total_chapters,
                   uploaded_by_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)`,
          args: [randomUUID(), input.slug, ...values, actorId, new Date().toISOString()],
        });
      }
      await mergePendingTagsInTransaction(tx, [cacheTag.reading(input.slug)]);
      return { ok: true, bookSlug: input.slug } as const;
    });
  } catch (error) {
    if (error instanceof Error && /UNIQUE constraint failed/i.test(error.message)) {
      return { ok: false, code: "slug_taken", status: 409 };
    }
    throw error;
  }
}

export async function takeDownReadingBook(
  client: LibsqlClient,
  actorId: string,
  bookSlug: string,
  now = new Date(),
): Promise<ReadingAdminResult> {
  if (!(await requireAdmin(client, actorId))) return { ok: false, code: "forbidden", status: 403 };
  return withWriteTransaction(client, async (tx) => {
    const result = await tx.execute({
      sql: "SELECT id, slug FROM reading_books WHERE slug = ? LIMIT 1",
      args: [bookSlug],
    });
    const book = result.rows[0];
    if (!book) return { ok: false, code: "not_found", status: 404 } as const;
    const bookId = String(book["id"]);
    await tx.execute({
      sql: `DELETE FROM search_documents_fts WHERE rowid IN (
              SELECT d.rowid FROM search_documents d
               WHERE (d.doc_type = 'book_chapter' AND d.entity_id IN
                        (SELECT id FROM reading_chapters WHERE book_id = ?))
                  OR (d.doc_type = 'essay' AND d.entity_id IN
                        (SELECT id FROM reading_essays WHERE book_id = ?)))`,
      args: [bookId, bookId],
    });
    await tx.execute({
      sql: `DELETE FROM search_documents WHERE
              (doc_type = 'book_chapter' AND entity_id IN
                (SELECT id FROM reading_chapters WHERE book_id = ?))
              OR (doc_type = 'essay' AND entity_id IN
                (SELECT id FROM reading_essays WHERE book_id = ?))`,
      args: [bookId, bookId],
    });
    await tx.execute({
      sql: "UPDATE reading_books SET status = 'taken_down', taken_down_at = ? WHERE id = ?",
      args: [now.toISOString(), bookId],
    });
    await mergePendingTagsInTransaction(tx, [
      cacheTag.reading(String(book["slug"])),
      cacheTag.searchFacets(),
    ]);
    return { ok: true, bookSlug: String(book["slug"]) } as const;
  });
}
