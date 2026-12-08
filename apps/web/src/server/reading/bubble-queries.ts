/**
 * P5.3 — 07 §3.3 co-reading bubble list for one chapter.
 *
 * The list obeys the same gate as the chapter page (`loadChapterAccess`, the
 * I-08 double branch): a spoiler-locked chapter returns `spoiler_locked` and a
 * `taken_down` book returns `taken_down`, byte-for-byte like the reading room.
 *
 * Visibility: only `co_reading_shared` rows are shown to other members; a
 * `private_self` row is visible to its owner alone. Whole-chapter notes
 * (`paragraph_index = -1`) are ordinary rows of the same list, flagged as
 * `isChapterNote` so the drawer can pin them into the dedicated slot.
 *
 * Reads are batched — every bubble, every reaction and every set of replies for
 * the whole chapter arrive in a fixed number of statements, never one per row —
 * and `user_id` never leaves this module: ownership is reduced to `isMine`.
 */
import { CHAPTER_NOTE_PARAGRAPH_INDEX, type MarginBubbleViewDto } from "@powlshaw/contracts";

import type { LibsqlClient } from "../db/index.ts";
import { WITHDRAWN_BUBBLE_PLACEHOLDER } from "./bubbles.ts";
import { findReadingBookBySlug, loadChapterAccess, type ReadingDenial } from "./permissions.ts";

type Reader = Pick<LibsqlClient, "execute">;

export type BubbleListErrorCode =
  Exclude<ReadingDenial, "forbidden" | "login_required"> | "invalid_input";

export interface BubbleListFailure {
  readonly ok: false;
  readonly code: BubbleListErrorCode;
  readonly status: number;
}

export interface BubbleListSuccess {
  readonly ok: true;
  readonly bubbles: readonly MarginBubbleViewDto[];
}

function failure(code: BubbleListErrorCode, status: number): BubbleListFailure {
  return { ok: false, code, status };
}

function s(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function n(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

/** libSQL caps bound parameters per statement; chunk the `IN (...)` lists. */
const IN_CHUNK = 400;

function chunked(values: readonly string[], size = IN_CHUNK): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}

/**
 * Every gate denial the list can surface. `forbidden` is the catch-all denial for
 * a closed target and maps to 403; `login_required` is impossible for a reader
 * already holding a session, so it folds into `not_found` instead of leaking.
 */
const GATE_DENIAL: Readonly<Record<ReadingDenial, BubbleListErrorCode>> = Object.freeze({
  not_found: "not_found",
  taken_down: "taken_down",
  login_required: "not_found",
  not_enrolled: "not_enrolled",
  spoiler_locked: "spoiler_locked",
  forbidden: "not_found",
});

export interface ListMarginBubblesQuery {
  readonly bookSlug: string;
  readonly chapterIndex: number;
}

interface BubbleRow {
  readonly id: string;
  readonly display_name: string;
  readonly author_slug: string | null;
  readonly user_id: string;
  readonly visibility: "co_reading_shared" | "private_self";
  readonly paragraph_index: number;
  readonly char_offset_start: number;
  readonly char_offset_end: number;
  readonly quote_exact: string;
  readonly quote_prefix: string;
  readonly quote_suffix: string;
  readonly note_text: string;
  readonly created_at: string;
  readonly updated_at: string;
}

interface ReactionRow {
  readonly bubble_id: string;
  readonly user_id: string;
  readonly display_name: string;
  readonly kind: "clever" | "agree";
}

interface ReplyRow {
  readonly id: string;
  readonly bubble_id: string;
  readonly user_id: string;
  readonly display_name: string;
  readonly author_slug: string | null;
  readonly content_text: string;
  readonly created_at: string;
}

/**
 * Lists every bubble anchored to one chapter of one book. `actorId === null`
 * short-circuits at the gate (`login_required`) — bubbles are never public.
 */
export async function listMarginBubbles(
  client: Reader,
  actorId: string | null,
  query: ListMarginBubblesQuery,
): Promise<BubbleListSuccess | BubbleListFailure> {
  if (!Number.isInteger(query.chapterIndex)) return failure("invalid_input", 400);
  const book = await findReadingBookBySlug(client, query.bookSlug);
  if (book === null) return failure("not_found", 404);
  if (book.status === "taken_down") return failure("taken_down", 404);

  const lookup = await loadChapterAccess(client, book.id, actorId, query.chapterIndex);
  if (!lookup.ok) {
    const reason = lookup.reason;
    if (reason === "taken_down" || reason === "not_found") return failure(GATE_DENIAL[reason], 404);
    return failure(GATE_DENIAL[reason], 403);
  }

  const rows = await client.execute({
    sql: `SELECT m.id AS id, m.display_name AS display_name, m.user_id AS user_id,
                 m.visibility AS visibility, m.paragraph_index AS paragraph_index,
                 m.char_offset_start AS char_offset_start, m.char_offset_end AS char_offset_end,
                 m.quote_exact AS quote_exact, m.quote_prefix AS quote_prefix,
                 m.quote_suffix AS quote_suffix, m.note_text AS note_text,
                 m.created_at AS created_at, m.updated_at AS updated_at,
                 a.slug AS author_slug
            FROM margin_bubbles m
            LEFT JOIN authors a ON a.id = m.author_id
           WHERE m.target_type = 'book_chapter' AND m.target_id = ?
             AND (m.visibility = 'co_reading_shared' OR m.user_id = ?)
           ORDER BY (CASE WHEN m.paragraph_index = ? THEN 0 ELSE 1 END),
                    m.paragraph_index ASC, m.created_at ASC, m.id ASC`,
    args: [lookup.chapter.id, actorId, CHAPTER_NOTE_PARAGRAPH_INDEX],
  });

  const bubbles: BubbleRow[] = rows.rows.map((row) => ({
    id: s(row["id"]),
    display_name: s(row["display_name"]),
    author_slug: row["author_slug"] === null ? null : s(row["author_slug"]),
    user_id: s(row["user_id"]),
    visibility: s(row["visibility"]) === "private_self" ? "private_self" : "co_reading_shared",
    paragraph_index: n(row["paragraph_index"]),
    char_offset_start: n(row["char_offset_start"]),
    char_offset_end: n(row["char_offset_end"]),
    quote_exact: s(row["quote_exact"]),
    quote_prefix: s(row["quote_prefix"]),
    quote_suffix: s(row["quote_suffix"]),
    note_text: s(row["note_text"]),
    created_at: s(row["created_at"]),
    updated_at: s(row["updated_at"]),
  }));
  if (bubbles.length === 0) return { ok: true, bubbles: [] };

  const ids = bubbles.map((bubble) => bubble.id);
  const reactions: ReactionRow[] = [];
  for (const chunk of chunked(ids)) {
    const placeholders = chunk.map(() => "?").join(", ");
    const result = await client.execute({
      sql: `SELECT bubble_id, user_id, display_name, kind
              FROM margin_bubble_reactions
             WHERE bubble_id IN (${placeholders})
             ORDER BY created_at ASC, id ASC`,
      args: [...chunk],
    });
    for (const row of result.rows) {
      reactions.push({
        bubble_id: s(row["bubble_id"]),
        user_id: s(row["user_id"]),
        display_name: s(row["display_name"]),
        kind: s(row["kind"]) === "agree" ? "agree" : "clever",
      });
    }
  }

  const replyRows: ReplyRow[] = [];
  for (const chunk of chunked(ids)) {
    const placeholders = chunk.map(() => "?").join(", ");
    const result = await client.execute({
      sql: `SELECT r.id, r.bubble_id, r.user_id, r.display_name, r.content_text, r.created_at,
                   a.slug AS author_slug
              FROM margin_bubble_replies r
              LEFT JOIN authors a ON a.id = r.author_id
             WHERE r.bubble_id IN (${placeholders})
             ORDER BY r.created_at ASC, r.id ASC`,
      args: [...chunk],
    });
    for (const row of result.rows) {
      replyRows.push({
        id: s(row["id"]),
        bubble_id: s(row["bubble_id"]),
        user_id: s(row["user_id"]),
        display_name: s(row["display_name"]),
        author_slug: row["author_slug"] === null ? null : s(row["author_slug"]),
        content_text: s(row["content_text"]),
        created_at: s(row["created_at"]),
      });
    }
  }

  const reactionsByBubble = new Map<string, ReactionRow[]>();
  for (const reaction of reactions) {
    const bucket = reactionsByBubble.get(reaction.bubble_id);
    if (bucket) bucket.push(reaction);
    else reactionsByBubble.set(reaction.bubble_id, [reaction]);
  }
  const repliesByBubble = new Map<string, ReplyRow[]>();
  for (const reply of replyRows) {
    const bucket = repliesByBubble.get(reply.bubble_id);
    if (bucket) bucket.push(reply);
    else repliesByBubble.set(reply.bubble_id, [reply]);
  }

  const views: MarginBubbleViewDto[] = bubbles.map((bubble) => {
    const own = reactionsByBubble.get(bubble.id) ?? [];
    const cleverNames = own
      .filter((reaction) => reaction.kind === "clever")
      .map((reaction) => reaction.display_name);
    const agreeNames = own
      .filter((reaction) => reaction.kind === "agree")
      .map((reaction) => reaction.display_name);
    const replies = repliesByBubble.get(bubble.id) ?? [];
    return {
      bubbleRef: bubble.id,
      displayName: bubble.display_name,
      authorSlug: bubble.author_slug,
      isMine: actorId !== null && bubble.user_id === actorId,
      isChapterNote: bubble.paragraph_index === CHAPTER_NOTE_PARAGRAPH_INDEX,
      visibility: bubble.visibility,
      anchor: {
        paragraphIndex: bubble.paragraph_index,
        start: bubble.char_offset_start,
        end: bubble.char_offset_end,
        exact: bubble.quote_exact,
        prefix: bubble.quote_prefix,
        suffix: bubble.quote_suffix,
      },
      noteText: bubble.note_text,
      isWithdrawnPlaceholder: bubble.note_text === WITHDRAWN_BUBBLE_PLACEHOLDER,
      createdDateLabel: bubble.created_at.slice(0, 10),
      updatedAt: bubble.updated_at,
      reactions: {
        cleverCount: cleverNames.length,
        cleverNames,
        myClever: actorId !== null && own.some((r) => r.kind === "clever" && r.user_id === actorId),
        agreeCount: agreeNames.length,
        agreeNames,
        myAgree: actorId !== null && own.some((r) => r.kind === "agree" && r.user_id === actorId),
      },
      replies: replies.map((reply) => ({
        replyRef: reply.id,
        displayName: reply.display_name,
        authorSlug: reply.author_slug,
        isMine: actorId !== null && reply.user_id === actorId,
        contentText: reply.content_text,
        createdDateLabel: reply.created_at.slice(0, 10),
      })),
    };
  });

  return { ok: true, bubbles: views };
}
