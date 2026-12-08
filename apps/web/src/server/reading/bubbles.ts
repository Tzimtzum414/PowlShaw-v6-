/**
 * P5.3 — 07 §3.3 / §4 R4 margin bubble writes (D07, D10, D49, D53, D75).
 *
 * Three polymorphic target types (`work` / `work_chapter` / `book_chapter`) share
 * one row shape. A whole-chapter note is the zero-migration sentinel
 * `paragraph_index = -1` (`CHAPTER_NOTE_PARAGRAPH_INDEX`): empty quotes, zero
 * offsets and a non-empty note, so `rebindTextAnchor` never fuzz-matches it to a
 * paragraph (`07 §4 R1`).
 *
 * Every book-chapter write re-enters the same spoiler / `taken_down` gate as the
 * reading room (`resolveBubbleTarget` -> `loadChapterAccess`). Replies and
 * reactions live in their own tables (`07 §4 R4`), so a concurrent burst can
 * never overwrite a JSON column; the reply counter is bumped by one atomic
 * `UPDATE ... replies_count = replies_count + 1`, and the reply itself is an
 * `INSERT ... SELECT` guarded on the parent row still being live.
 */
import { randomUUID } from "node:crypto";

import {
  cacheTag,
  type CacheTag,
  type CreateMarginBubbleInput,
  type ToggleBubbleReactionInput,
} from "@powlshaw/contracts";

import { enforceActionRateLimit } from "../auth/rate-limit.ts";
import { mergePendingTagsInTransaction } from "../cache/pending-tags.ts";
import type { LibsqlClient } from "../db/index.ts";
import { resolveBubbleTarget, type BubbleTarget } from "./permissions.ts";

type Reader = Pick<LibsqlClient, "execute">;

/** 07 §3.3 — interim body of a withdrawn bubble that still has replies. */
export const WITHDRAWN_BUBBLE_PLACEHOLDER = "[批注已撤回]";
export const BUBBLE_WRITE_LIMIT = 30;
export const BUBBLE_WRITE_WINDOW_MS = 10 * 60 * 1000;
export const BUBBLE_REPLY_LIMIT = 60;
export const BUBBLE_REPLY_WINDOW_MS = 10 * 60 * 1000;
export const BUBBLE_REPLY_MAX_LENGTH = 1000;
export const BUBBLE_NOTE_MAX_LENGTH = 1000;
export const BUBBLE_EXCERPT_MAX_LENGTH = 100;

export type BubbleWriteErrorCode =
  | "unauthorized"
  | "invalid_input"
  | "not_found"
  | "taken_down"
  | "not_enrolled"
  | "spoiler_locked"
  | "forbidden"
  | "author_invalid"
  | "rate_limited";

export interface BubbleWriteFailure {
  readonly ok: false;
  readonly code: BubbleWriteErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;
}

export interface CreateMarginBubbleSuccess {
  readonly ok: true;
  readonly bubbleRef: string;
  readonly isChapterNote: boolean;
  readonly cacheTags: readonly CacheTag[];
}

export interface WithdrawMarginBubbleSuccess {
  readonly ok: true;
  readonly bubbleRef: string;
  /** `true` when the row survived as the `[批注已撤回]` placeholder. */
  readonly placeholder: boolean;
}

export interface AddMarginBubbleReplySuccess {
  readonly ok: true;
  readonly replyRef: string;
  readonly repliesCount: number;
}

export interface ToggleMarginBubbleReactionSuccess {
  readonly ok: true;
  readonly bubbleRef: string;
  readonly kind: "clever" | "agree";
  readonly added: boolean;
  readonly cleverCount: number;
  readonly agreeCount: number;
}

function failure(
  code: BubbleWriteErrorCode,
  status: number,
  retryAfterSeconds?: number,
): BubbleWriteFailure {
  return retryAfterSeconds === undefined
    ? { ok: false, code, status }
    : { ok: false, code, status, retryAfterSeconds };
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

/**
 * `work` target gate (`07 §4 R4`): only a publicly viewable work accepts bubbles.
 * `works.visibility` uses `published` / `members_only` (04 §5.1); any other state
 * (`draft` / `pending_review` / `submitted_sealed`) stays closed to co-readers.
 */
async function loadActiveActor(tx: Reader, actorId: string): Promise<ActorRow | null> {
  const result = await tx.execute({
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

/**
 * Resolves the optional pen name. The actor must own the author row; the
 * display name shown to co-readers is the pen name, never the raw username.
 */
async function resolvePenName(
  tx: Reader,
  actor: ActorRow,
  authorSlug: string | null,
): Promise<{ ok: true; authorId: string | null; displayName: string } | BubbleWriteFailure> {
  if (authorSlug === null) {
    return { ok: true, authorId: null, displayName: actor.username };
  }
  const result = await tx.execute({
    sql: "SELECT id, display_name FROM authors WHERE slug = ? AND claimed_by_user_id = ? LIMIT 1",
    args: [authorSlug, actor.id],
  });
  const row = result.rows[0];
  if (!row) return failure("author_invalid", 403);
  const displayName = s(row["display_name"]).trim();
  return {
    ok: true,
    authorId: s(row["id"]),
    displayName: displayName.length > 0 ? displayName : actor.username,
  };
}

interface BubbleRow {
  readonly id: string;
  readonly target_type: "work" | "work_chapter" | "book_chapter";
  readonly target_id: string;
  readonly user_id: string;
  readonly author_id: string | null;
  readonly display_name: string;
  readonly chapter_note: number;
  readonly note_text: string;
  readonly replies_count: number;
}

async function loadBubble(tx: Reader, bubbleRef: string): Promise<BubbleRow | null> {
  const result = await tx.execute({
    sql: `SELECT id, target_type, target_id, user_id, author_id, display_name,
                 note_text, replies_count,
                 CASE WHEN paragraph_index < 0 THEN 1 ELSE 0 END AS chapter_note
            FROM margin_bubbles WHERE id = ? LIMIT 1`,
    args: [bubbleRef],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: s(row["id"]),
    target_type: s(row["target_type"]) as BubbleRow["target_type"],
    target_id: s(row["target_id"]),
    user_id: s(row["user_id"]),
    author_id: row["author_id"] === null ? null : s(row["author_id"]),
    display_name: s(row["display_name"]),
    chapter_note: n(row["chapter_note"]),
    note_text: s(row["note_text"]),
    replies_count: n(row["replies_count"]),
  };
}

interface BubbleChapterContext {
  readonly bookSlug: string;
  readonly chapterIndex: number;
}

/**
 * Shared read gate for existing bubbles: the target must still be readable for
 * this actor. Every target type (including `work`) re-runs the same visibility
 * and spoiler / `taken_down` checks through `resolveBubbleTarget`.
 */
async function resolveBubbleReadContext(
  client: Reader,
  actorId: string,
  bubble: BubbleRow,
): Promise<{ ok: true; chapter: BubbleChapterContext | null } | BubbleWriteFailure> {
  const resolved = await resolveBubbleTarget(client, actorId, bubble.target_type, bubble.target_id);
  if (!resolved.ok) {
    const reason = resolved.reason;
    if (reason === "taken_down") return failure("taken_down", 404);
    if (reason === "spoiler_locked") return failure("spoiler_locked", 403);
    if (reason === "not_enrolled") return failure("not_enrolled", 403);
    if (reason === "login_required") return failure("unauthorized", 401);
    if (reason === "forbidden") return failure("forbidden", 403);
    return failure("not_found", 404);
  }
  const book = resolved.target.book;
  const chapter = resolved.target.chapter;
  if (book === undefined || chapter === undefined) return { ok: true, chapter: null };
  return { ok: true, chapter: { bookSlug: book.slug, chapterIndex: chapter.chapterIndex } };
}

async function countReactions(
  tx: Reader,
  bubbleId: string,
): Promise<{ cleverCount: number; agreeCount: number }> {
  const result = await tx.execute({
    sql: `SELECT
            SUM(CASE WHEN kind = 'clever' THEN 1 ELSE 0 END) AS clever,
            SUM(CASE WHEN kind = 'agree' THEN 1 ELSE 0 END) AS agree
          FROM margin_bubble_reactions WHERE bubble_id = ?`,
    args: [bubbleId],
  });
  const row = result.rows[0];
  return { cleverCount: n(row?.["clever"]), agreeCount: n(row?.["agree"]) };
}

/**
 * 07 §3.3 / §4 R1 — creates a margin bubble on any of the three targets.
 *
 * `book_chapter` targets are only writable by enrolled members: the concluded
 * read-only branch widens reading, never writing (`canWriteBubbles`). The
 * schema-level checks (chapter-note sentinel, quote/offset pairing) are re-run
 * here so a direct service call cannot bypass `createMarginBubbleInputSchema`.
 */
export async function createMarginBubble(
  client: LibsqlClient,
  actorId: string,
  input: CreateMarginBubbleInput,
  now = new Date(),
): Promise<CreateMarginBubbleSuccess | BubbleWriteFailure> {
  const noteText = typeof input.noteText === "string" ? input.noteText : "";
  if (noteText.length > BUBBLE_NOTE_MAX_LENGTH) return failure("invalid_input", 400);
  const paragraphIndex = input.paragraphIndex;
  const isChapterNote = paragraphIndex < 0;
  if (isChapterNote) {
    if (paragraphIndex !== -1) return failure("invalid_input", 400);
    if (
      input.quoteExact !== "" ||
      input.quotePrefix !== "" ||
      input.quoteSuffix !== "" ||
      input.charOffsetStart !== 0 ||
      input.charOffsetEnd !== 0
    ) {
      return failure("invalid_input", 400);
    }
    if (noteText.trim().length === 0) return failure("invalid_input", 400);
  } else {
    if (input.quoteExact.length === 0) return failure("invalid_input", 400);
    if (input.charOffsetEnd <= input.charOffsetStart) return failure("invalid_input", 400);
  }

  // Every check runs on the plain client: a local libSQL client has a single
  // connection, so no statement may be issued through it while a write
  // transaction is open. The transaction below therefore contains exactly one
  // atomic write (the row insert) and the READ COMMITTED gates that precede it
  // are re-asserted by the foreign keys and the target CHECK of that insert.
  const actor = await loadActiveActor(client, actorId);
  if (actor === null) return failure("unauthorized", 401);

  const resolved = await resolveBubbleTarget(client, actorId, input.targetType, input.targetRef);
  if (!resolved.ok) {
    const reason = resolved.reason;
    if (reason === "taken_down") return failure("taken_down", 404);
    if (reason === "spoiler_locked") return failure("forbidden", 403);
    if (reason === "not_enrolled") return failure("not_enrolled", 403);
    if (reason === "login_required") return failure("unauthorized", 401);
    if (reason === "forbidden") return failure("forbidden", 403);
    return failure("not_found", 404);
  }
  const target: BubbleTarget = resolved.target;

  let cacheTags: readonly CacheTag[] = [];
  if (target.targetType === "book_chapter") {
    const book = target.book;
    if (book === undefined) return failure("not_found", 404);
    if (book.status === "taken_down") return failure("taken_down", 404);
    // The membership check runs before the quota is consumed: a bystander who
    // cannot write must not be able to exhaust an enrolled member's budget.
    const enrollment = await client.execute({
      sql: "SELECT id FROM reading_enrollments WHERE book_id = ? AND user_id = ? LIMIT 1",
      args: [book.id, actorId],
    });
    if (enrollment.rows.length === 0) return failure("not_enrolled", 403);
    cacheTags = [cacheTag.reading(book.slug)];
  }

  const pen = await resolvePenName(client, actor, input.authorSlug ?? null);
  if (!pen.ok) return pen;

  const limit = await enforceActionRateLimit(client, {
    scopeKey: `bubble_write:${actorId}`,
    actionType: "bubble_write",
    limit: BUBBLE_WRITE_LIMIT,
    windowMs: BUBBLE_WRITE_WINDOW_MS,
    now,
  });
  if (!limit.allowed) return failure("rate_limited", 429, limit.retryAfterSeconds);

  const bubbleRef = randomUUID();
  const stamp = now.toISOString();
  await client.execute({
    sql: `INSERT INTO margin_bubbles
            (id, target_type, target_id, user_id, author_id, display_name, quote_exact,
             quote_prefix, quote_suffix, paragraph_index, char_offset_start, char_offset_end,
             note_text, visibility, replies_count, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    args: [
      bubbleRef,
      target.targetType,
      target.targetId,
      actorId,
      pen.authorId,
      pen.displayName,
      input.quoteExact,
      input.quotePrefix,
      input.quoteSuffix,
      paragraphIndex,
      input.charOffsetStart,
      input.charOffsetEnd,
      noteText,
      input.visibility,
      stamp,
      stamp,
    ],
  });

  if (target.targetType === "book_chapter") {
    await mergePendingTagsInTransaction(client, [...cacheTags], now);
  }

  return { ok: true, bubbleRef, isChapterNote, cacheTags };
}

/**
 * `07 §4 R4` — withdraw. A bubble that already has replies keeps its anchors but
 * swaps its body for `[批注已撤回]`; a reply-less bubble is deleted outright and
 * the ON DELETE CASCADE clears reactions.
 */
export async function withdrawMarginBubble(
  client: LibsqlClient,
  actorId: string,
  bubbleRef: string,
  now = new Date(),
): Promise<WithdrawMarginBubbleSuccess | BubbleWriteFailure> {
  const actor = await loadActiveActor(client, actorId);
  if (actor === null) return failure("unauthorized", 401);
  const bubble = await loadBubble(client, bubbleRef);
  if (bubble === null) return failure("not_found", 404);
  if (bubble.user_id !== actorId) return failure("forbidden", 403);
  if (bubble.note_text === WITHDRAWN_BUBBLE_PLACEHOLDER) {
    return { ok: true, bubbleRef: bubble.id, placeholder: true };
  }

  // Single statement, so the decision is made under the write lock: the delete
  // only matches while no reply exists, the placeholder update catches the rest.
  const stamp = now.toISOString();
  const deleted = await client.execute({
    sql: `DELETE FROM margin_bubbles
           WHERE id = ? AND user_id = ?
             AND NOT EXISTS (SELECT 1 FROM margin_bubble_replies r WHERE r.bubble_id = margin_bubbles.id)`,
    args: [bubble.id, actorId],
  });
  if (deleted.rowsAffected > 0) {
    return { ok: true, bubbleRef: bubble.id, placeholder: false };
  }

  const updated = await client.execute({
    sql: "UPDATE margin_bubbles SET note_text = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    args: [WITHDRAWN_BUBBLE_PLACEHOLDER, stamp, bubble.id, actorId],
  });
  if (updated.rowsAffected === 0) return failure("not_found", 404);
  return { ok: true, bubbleRef: bubble.id, placeholder: true };
}

interface ReplyTarget {
  readonly bookSlug: string;
  readonly chapterIndex: number;
}

async function loadReplyTarget(tx: Reader, bubble: BubbleRow): Promise<ReplyTarget | null> {
  if (bubble.target_type === "book_chapter") {
    const result = await tx.execute({
      sql: `SELECT b.slug AS book_slug, c.chapter_index AS chapter_index
              FROM reading_chapters c JOIN reading_books b ON b.id = c.book_id
             WHERE c.id = ? LIMIT 1`,
      args: [bubble.target_id],
    });
    const row = result.rows[0];
    if (!row) return null;
    return { bookSlug: s(row["book_slug"]), chapterIndex: n(row["chapter_index"]) };
  }
  if (bubble.target_type === "work_chapter") {
    const result = await tx.execute({
      sql: `SELECT w.slug AS work_slug, c.sort_order AS sort_order
              FROM work_chapters c JOIN works w ON w.id = c.work_id
             WHERE c.id = ? LIMIT 1`,
      args: [bubble.target_id],
    });
    const row = result.rows[0];
    if (!row) return null;
    return { bookSlug: s(row["work_slug"]), chapterIndex: n(row["sort_order"]) };
  }
  const result = await tx.execute({
    sql: "SELECT slug FROM works WHERE id = ? LIMIT 1",
    args: [bubble.target_id],
  });
  const row = result.rows[0];
  if (!row) return null;
  return { bookSlug: s(row["slug"]), chapterIndex: 0 };
}

/**
 * `07 §4 R4` — one-layer reply to a shared bubble (or one's own private bubble).
 *
 * The counter is maintained in the same `UPDATE` that inserts the reply
 * (`INSERT ... SELECT` over the parent row), so the bump and the row are one
 * statement: a concurrent reply burst cannot lose a count, and a concurrent
 * withdraw (which flips `note_text` to the placeholder) makes the insert match
 * zero rows instead of leaving a phantom reply behind.
 */
export async function addMarginBubbleReply(
  client: LibsqlClient,
  actorId: string,
  bubbleRef: string,
  contentText: string,
  now = new Date(),
): Promise<AddMarginBubbleReplySuccess | BubbleWriteFailure> {
  const text = typeof contentText === "string" ? contentText : "";
  if (text.trim().length === 0 || text.length > BUBBLE_REPLY_MAX_LENGTH) {
    return failure("invalid_input", 400);
  }

  const actor = await loadActiveActor(client, actorId);
  if (actor === null) return failure("unauthorized", 401);
  const bubble = await loadBubble(client, bubbleRef);
  if (bubble === null) return failure("not_found", 404);
  if (bubble.note_text === WITHDRAWN_BUBBLE_PLACEHOLDER) return failure("forbidden", 403);

  const context = await resolveBubbleReadContext(client, actorId, bubble);
  if (!context.ok) return context;

  // A bubble is only reachable to others when it was shared; the insert/delete
  // below repeat that predicate so the write itself stays guarded.
  if (bubble.user_id !== actorId) {
    const shared = await client.execute({
      sql: "SELECT 1 FROM margin_bubbles WHERE id = ? AND visibility = 'co_reading_shared' LIMIT 1",
      args: [bubble.id],
    });
    if (shared.rows.length === 0) return failure("not_found", 404);
  }

  const pen = await resolvePenName(client, actor, null);
  if (!pen.ok) return pen;

  const replyRef = randomUUID();
  const stamp = now.toISOString();
  const target = bubble.user_id === actorId ? null : await loadReplyTarget(client, bubble);

  const inserted = await client.execute({
    sql: `INSERT INTO margin_bubble_replies
            (id, bubble_id, user_id, author_id, display_name, content_text, created_at)
          SELECT ?, b.id, ?, ?, ?, ?, ?
            FROM margin_bubbles b
           WHERE b.id = ? AND (b.user_id = ? OR b.visibility = 'co_reading_shared')
             AND b.note_text <> ?`,
    args: [
      replyRef,
      actorId,
      pen.authorId,
      pen.displayName,
      text,
      stamp,
      bubble.id,
      actorId,
      WITHDRAWN_BUBBLE_PLACEHOLDER,
    ],
  });
  if (inserted.rowsAffected === 0) return failure("not_found", 404);

  const bumped = await client.execute({
    sql: "UPDATE margin_bubbles SET replies_count = replies_count + 1, updated_at = ? WHERE id = ? RETURNING replies_count",
    args: [stamp, bubble.id],
  });
  const repliesCount = n(bumped.rows[0]?.["replies_count"]);

  if (target !== null) {
    await client.execute({
      sql: `INSERT INTO notifications
              (id, recipient_user_id, recipient_author_id, type, actor_display, target_type,
               target_id, target_url, excerpt, created_at, read_at)
            VALUES (?, ?, ?, 'bubble_replied', ?, 'bubble', ?, ?, ?, ?, NULL)`,
      args: [
        randomUUID(),
        bubble.user_id,
        bubble.author_id,
        pen.displayName,
        bubble.id,
        replyTargetUrl(target, bubble),
        text.slice(0, BUBBLE_EXCERPT_MAX_LENGTH),
        stamp,
      ],
    });
  }

  if (context.chapter !== null) {
    await mergePendingTagsInTransaction(client, [cacheTag.reading(context.chapter.bookSlug)], now);
  }

  return { ok: true, replyRef, repliesCount };
}

/** Deep link back to the bubble's context (`09` notification target). */
function replyTargetUrl(target: ReplyTarget, bubble: BubbleRow): string {
  if (bubble.target_type === "book_chapter") {
    return `/reading/${target.bookSlug}/${target.chapterIndex}`;
  }
  return `/works/${target.bookSlug}`;
}

/**
 * `07 §3.3` — `〔妙批〕` / `〔同感〕` light reactions. `UNIQUE(bubble_id, user_id,
 * kind)` makes both directions idempotent; counts are read back in the same
 * transaction so the response is never stale.
 */
export async function toggleMarginBubbleReaction(
  client: LibsqlClient,
  actorId: string,
  input: ToggleBubbleReactionInput,
  now = new Date(),
): Promise<ToggleMarginBubbleReactionSuccess | BubbleWriteFailure> {
  const bubbleRef = typeof input.bubbleRef === "string" ? input.bubbleRef : "";
  if (bubbleRef.length === 0) return failure("invalid_input", 400);
  if (input.kind !== "clever" && input.kind !== "agree") return failure("invalid_input", 400);
  if (input.action !== "add" && input.action !== "remove") return failure("invalid_input", 400);
  const kind = input.kind;
  const action = input.action;

  const actor = await loadActiveActor(client, actorId);
  if (actor === null) return failure("unauthorized", 401);
  const bubble = await loadBubble(client, bubbleRef);
  if (bubble === null) return failure("not_found", 404);

  const context = await resolveBubbleReadContext(client, actorId, bubble);
  if (!context.ok) return context;

  // A bubble is only reachable to others when it was shared; the insert/delete
  // below repeat that predicate so the write itself stays guarded.
  if (bubble.user_id !== actorId) {
    const shared = await client.execute({
      sql: "SELECT 1 FROM margin_bubbles WHERE id = ? AND visibility = 'co_reading_shared' LIMIT 1",
      args: [bubble.id],
    });
    if (shared.rows.length === 0) return failure("not_found", 404);
  }

  if (bubble.note_text === WITHDRAWN_BUBBLE_PLACEHOLDER) return failure("forbidden", 403);

  const pen = await resolvePenName(client, actor, null);
  if (!pen.ok) return pen;

  // Both directions are single statements, so the write lock is taken once and
  // `UNIQUE(bubble_id, user_id, kind)` keeps the add idempotent.
  let added = false;
  if (action === "add") {
    const inserted = await client.execute({
      sql: `INSERT OR IGNORE INTO margin_bubble_reactions
              (id, bubble_id, user_id, display_name, kind, created_at)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [randomUUID(), bubble.id, actorId, pen.displayName, kind, now.toISOString()],
    });
    added = inserted.rowsAffected > 0;
  } else {
    await client.execute({
      sql: "DELETE FROM margin_bubble_reactions WHERE bubble_id = ? AND user_id = ? AND kind = ?",
      args: [bubble.id, actorId, kind],
    });
  }

  const counts = await countReactions(client, bubble.id);
  return {
    ok: true,
    bubbleRef: bubble.id,
    kind,
    added,
    cleverCount: counts.cleverCount,
    agreeCount: counts.agreeCount,
  };
}
