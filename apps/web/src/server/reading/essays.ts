/**
 * P5.3 — 07 §4 R4: author-owned reading essay upsert and public overview rows.
 *
 * The client-declared quote count is only a lower bound. The server counts every
 * blockquote itself so edited or lying clients cannot bypass the public limit.
 */
import { randomUUID } from "node:crypto";
import sanitizeHtml from "sanitize-html";

import {
  cacheTag,
  countNetWords,
  READING_ESSAY_MAX_PUBLIC_QUOTE_WORDS,
  toPublicReadingEssayDto,
  type PublicReadingEssayDto,
  type ReadingBookRow,
  type ReadingEssayRow,
  type UpsertReadingEssayInput,
} from "@powlshaw/contracts";

import type { LibsqlClient } from "../db/index.ts";
import { withWriteTransaction } from "../auth/identity.ts";
import { mergePendingTagsInTransaction } from "../cache/pending-tags.ts";
import { findReadingBookBySlug } from "./permissions.ts";

type Reader = Pick<LibsqlClient, "execute">;

export type UpsertReadingEssayResult =
  | { readonly ok: true; readonly essayRef: string; readonly created: boolean }
  | {
      readonly ok: false;
      readonly code:
        "book_unavailable" | "author_invalid" | "quote_limit_exceeded" | "invalid_chapter";
      readonly status: 400 | 403 | 404;
    };

function asEssay(row: Record<string, unknown>): ReadingEssayRow {
  return {
    id: String(row["id"] ?? ""),
    book_id: String(row["book_id"] ?? ""),
    author_id: String(row["author_id"] ?? ""),
    title: String(row["title"] ?? ""),
    content_html: sanitizeReadingEssayHtml(String(row["content_html"] ?? "")),
    content_doc_json: String(row["content_doc_json"] ?? "{}"),
    has_spoiler_warning: Number(row["has_spoiler_warning"] ?? 0) === 1 ? 1 : 0,
    max_spoiler_chapter_index:
      row["max_spoiler_chapter_index"] === null ? null : Number(row["max_spoiler_chapter_index"]),
    likes_count: Number(row["likes_count"] ?? 0),
    visibility: String(row["visibility"]) as ReadingEssayRow["visibility"],
    created_at: String(row["created_at"] ?? ""),
    updated_at: String(row["updated_at"] ?? ""),
  };
}

export function sanitizeReadingEssayHtml(contentHtml: string): string {
  return sanitizeHtml(contentHtml, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "ruby", "rt", "rp"],
    allowedAttributes: { a: ["href", "title"], blockquote: ["cite", "data-chapter-index"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
  });
}

/** Count each outermost quotation once, including text after nested quotations. */
export function countQuotedBlockquoteWords(contentHtml: string): number {
  let total = 0;
  let depth = 0;
  let start = 0;
  for (const match of contentHtml.matchAll(
    /<(\/?)blockquote(?=[\s>])(?:[^<>"']|"[^"]*"|'[^']*')*>/giu,
  )) {
    if (match[1] !== "/") {
      if (depth++ === 0) start = match.index + match[0].length;
    } else if (depth > 0 && --depth === 0) {
      total += countNetWords(contentHtml.slice(start, match.index));
    }
  }
  return depth === 0 ? total : total + countNetWords(contentHtml.slice(start));
}

export async function upsertReadingEssay(
  client: LibsqlClient,
  actorId: string,
  input: UpsertReadingEssayInput,
  now: Date = new Date(),
): Promise<UpsertReadingEssayResult> {
  const book = await findReadingBookBySlug(client, input.bookSlug);
  if (!book || book.status === "taken_down") {
    return { ok: false, code: "book_unavailable", status: 404 };
  }

  const author = await client.execute({
    sql: "SELECT id FROM authors WHERE slug = ? AND claimed_by_user_id = ? LIMIT 1",
    args: [input.authorSlug, actorId],
  });
  const authorId = author.rows[0]?.["id"];
  if (typeof authorId !== "string") {
    return { ok: false, code: "author_invalid", status: 403 };
  }

  const contentHtml = sanitizeReadingEssayHtml(input.contentHtml);
  const quotedWords = Math.max(
    countQuotedBlockquoteWords(contentHtml),
    input.quotedOriginalWordsCount,
  );
  if (input.visibility === "public" && quotedWords > READING_ESSAY_MAX_PUBLIC_QUOTE_WORDS) {
    return { ok: false, code: "quote_limit_exceeded", status: 400 };
  }

  const chapter = input.maxSpoilerChapterIndex;
  if (
    chapter !== null &&
    (!Number.isInteger(chapter) || chapter < 1 || chapter > book.total_chapters)
  ) {
    return { ok: false, code: "invalid_chapter", status: 400 };
  }

  const nowIso = now.toISOString();
  const result = await withWriteTransaction(client, async (tx) => {
    const current = await findReadingBookBySlug(tx, input.bookSlug);
    if (!current || current.id !== book.id || current.status === "taken_down") {
      return { ok: false, code: "book_unavailable", status: 404 } as const;
    }
    const existing = await tx.execute({
      sql: "SELECT id FROM reading_essays WHERE book_id = ? AND author_id = ? ORDER BY created_at DESC LIMIT 1",
      args: [book.id, authorId],
    });
    const existingId = existing.rows[0]?.["id"];
    const created = typeof existingId !== "string";
    const essayRef = created ? randomUUID() : existingId;
    if (created) {
      await tx.execute({
        sql: `INSERT INTO reading_essays
                (id, book_id, author_id, title, content_html, content_doc_json, has_spoiler_warning,
                 max_spoiler_chapter_index, likes_count, visibility, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        args: [
          essayRef,
          book.id,
          authorId,
          input.title,
          contentHtml,
          input.contentDocJson,
          input.hasSpoilerWarning ? 1 : 0,
          chapter,
          input.visibility,
          nowIso,
          nowIso,
        ],
      });
    } else {
      await tx.execute({
        sql: `UPDATE reading_essays
                 SET title = ?, content_html = ?, content_doc_json = ?, has_spoiler_warning = ?,
                     max_spoiler_chapter_index = ?, visibility = ?, updated_at = ?
               WHERE book_id = ? AND author_id = ?`,
        args: [
          input.title,
          contentHtml,
          input.contentDocJson,
          input.hasSpoilerWarning ? 1 : 0,
          chapter,
          input.visibility,
          nowIso,
          book.id,
          authorId,
        ],
      });
    }
    await mergePendingTagsInTransaction(tx, [cacheTag.reading(book.slug)]);
    return { ok: true, essayRef, created } as const;
  });

  return result;
}

/** Public overview projection: spoiler HTML is folded and taken-down books resolve to no rows. */
export async function listPublicReadingEssays(
  client: Reader,
  bookSlug: string,
): Promise<PublicReadingEssayDto[]> {
  const book: ReadingBookRow | null = await findReadingBookBySlug(client, bookSlug);
  if (!book || book.status === "taken_down") return [];
  const result = await client.execute({
    sql: `SELECT e.* FROM reading_essays e JOIN reading_books b ON b.id = e.book_id
           WHERE e.book_id = ? AND e.visibility = 'public' AND b.status <> 'taken_down'
           ORDER BY e.created_at DESC, e.id DESC`,
    args: [book.id],
  });
  const essays: PublicReadingEssayDto[] = [];
  for (const row of result.rows) {
    const essay = toPublicReadingEssayDto(asEssay(row), book);
    if (essay) essays.push(essay);
  }
  return essays;
}
