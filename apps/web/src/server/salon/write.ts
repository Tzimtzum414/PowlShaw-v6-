/**
 * P6 — 08 §4 R1 salon write paths (`NOTES` / `THREADS`).
 *
 * Every entry point follows the same shape: parse raw input locally, enforce the
 * named action limiter, resolve server-side identity (never a client-supplied
 * display name), sanitize the body, re-resolve references and quote sources,
 * then write inside one transaction. Business failures are returned as
 * structured values — never thrown — so route handlers can map them to status
 * codes without a try/catch.
 */
import { randomUUID } from "node:crypto";

import { createSalonPostInputSchema, type CreateSalonPostInput } from "@powlshaw/contracts";

import { withWriteTransaction } from "../auth/identity.ts";
import { enforceNamedAction } from "../auth/rate-limit.ts";
import type { SessionActor } from "../auth/session.ts";
import type { LibsqlClient } from "../db/index.ts";
import { sanitizeCommentHtml } from "../works/comment-html.ts";
import { loadAuthorBySlug } from "../works/credits.ts";
import { insertSalonReplyNotification } from "./notify.ts";
import { resolveSalonQuoteSource } from "./quotes.ts";
import type { SalonQuoteErrorCode } from "./quotes.ts";
import { extractAndResolveSalonReferences, serializeSalonReferenceIds } from "./references.ts";

/** `08 §4 R1` — the author may edit their own post for thirty minutes. */
export const SALON_EDIT_WINDOW_MS = 30 * 60 * 1000;

/** Reply bodies are capped at 4000 characters (the comment editor ceiling). */
export const SALON_REPLY_MAX_LENGTH = 4000;

export type SalonWriteErrorCode =
  | "invalid_input"
  | "forbidden"
  | "not_found"
  | "edit_window_expired"
  | "rate_limited"
  | "author_not_owned"
  | "post_not_found"
  | SalonQuoteErrorCode;

export interface SalonWriteFailure {
  readonly ok: false;
  readonly status: 400 | 403 | 404 | 409 | 429;
  readonly code: SalonWriteErrorCode;
  readonly retryAfterSeconds: number | null;
}

export type CreateSalonPostResult =
  { readonly ok: true; readonly postId: string; readonly postRef: string } | SalonWriteFailure;

export type UpdateSalonPostResult =
  { readonly ok: true; readonly postId: string } | SalonWriteFailure;

export type DeleteSalonPostResult =
  { readonly ok: true; readonly mode: "soft" | "hard" } | SalonWriteFailure;

export type CreateSalonReplyResult =
  { readonly ok: true; readonly replyId: string } | SalonWriteFailure;

export type DeleteSalonReplyResult = { readonly ok: true } | SalonWriteFailure;

/**
 * Local reply schema: the shared contract only pins the post input shape.
 *
 * `@powlshaw/web` deliberately has no `zod` dependency of its own (only
 * `@powlshaw/contracts` does), so this mirrors `z.string().min(1).max(4000)`
 * with the same `safeParse` result contract the contract schemas expose.
 */
export interface SalonReplyInput {
  readonly contentMarkdown: string;
}

export type SalonReplyParseResult =
  { readonly success: true; readonly data: SalonReplyInput } | { readonly success: false };

export const salonReplyInputSchema: {
  safeParse(value: unknown): SalonReplyParseResult;
} = {
  safeParse(value: unknown): SalonReplyParseResult {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { success: false };
    }
    const content = (value as { contentMarkdown?: unknown }).contentMarkdown;
    if (typeof content !== "string") return { success: false };
    if (content.length < 1 || content.length > SALON_REPLY_MAX_LENGTH) return { success: false };
    return { success: true, data: { contentMarkdown: content } };
  },
};

function fail(
  status: 400 | 403 | 404 | 409 | 429,
  code: SalonWriteErrorCode,
  retryAfterSeconds: number | null = null,
): SalonWriteFailure {
  return { ok: false, status, code, retryAfterSeconds };
}

type Row = Record<string, unknown>;

function str(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function num(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Reads `targetType` out of a stored `source_ref_json` snapshot; malformed JSON is null. */
function sourceTargetType(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  try {
    const parsed = JSON.parse(raw) as { targetType?: unknown };
    return typeof parsed.targetType === "string" ? parsed.targetType : null;
  } catch {
    return null;
  }
}

/**
 * Rebuilds a resolver input from a stored §1.3 snapshot, so an edit that only
 * flips `members_only` → `public` still passes the §1.4 visibility gate. Book
 * chapter snapshots are intentionally unsupported: they can never be public.
 */
function quoteSourceFromSnapshot(
  raw: string,
): NonNullable<CreateSalonPostInput["quoteSource"]> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const snapshot = parsed as Record<string, unknown>;
  const quoteText = snapshot["quoteText"];
  if (typeof quoteText !== "string" || quoteText.length === 0) return null;
  const targetType = snapshot["targetType"];
  const slug = snapshot["slug"];
  if (typeof slug !== "string" || slug.length === 0) return null;
  if (targetType === "work") return { targetType, slug, quoteText };
  const chapterIndex = snapshot["chapterIndex"];
  if (
    targetType === "work_chapter" &&
    Number.isInteger(chapterIndex) &&
    (chapterIndex as number) >= 1
  ) {
    return { targetType, slug, chapterIndex: chapterIndex as number, quoteText };
  }
  return null;
}

/**
 * §1.2 identity: `authorSlug` is only usable when the actor claimed that author
 * **and** the author is credited on at least one work the post references —
 * same double check as `works/comments.ts` (claimed + credited on the target).
 * A claimed pen name with no referenced credit is rejected, never shown.
 */
async function requireReferencedOwnedAuthor(
  client: LibsqlClient,
  actor: SessionActor,
  authorSlug: string,
  workIds: readonly string[],
): Promise<{ ok: true; authorId: string; displayName: string } | SalonWriteFailure> {
  const author = await loadAuthorBySlug(client, authorSlug);
  if (!author || author.claimed_by_user_id !== actor.id) {
    return fail(403, "author_not_owned");
  }
  const unique = Array.from(
    new Set(workIds.filter((id): id is string => typeof id === "string" && id.length > 0)),
  );
  if (unique.length === 0) return fail(403, "author_not_owned");
  const placeholders = unique.map(() => "?").join(", ");
  const credited = await client.execute({
    sql: `SELECT 1 AS hit FROM work_authors WHERE author_id = ? AND work_id IN (${placeholders}) LIMIT 1`,
    args: [author.id, ...unique],
  });
  if (credited.rows.length === 0) return fail(403, "author_not_owned");
  return { ok: true, authorId: author.id, displayName: author.display_name };
}

function titleOrNull(title: string | null | undefined): string | null {
  return typeof title === "string" && title.length > 0 ? title : null;
}

export interface CreateSalonPostParams {
  readonly actor: SessionActor;
  readonly rawInput: unknown;
  readonly now?: Date;
}

export async function createSalonPost(
  client: LibsqlClient,
  params: CreateSalonPostParams,
): Promise<CreateSalonPostResult> {
  const parsed = createSalonPostInputSchema.safeParse(params.rawInput);
  if (!parsed.success) return fail(400, "invalid_input");
  const input = parsed.data;
  const now = params.now ?? new Date();

  const limited = await enforceNamedAction(client, "salon_post", params.actor.id, now);
  if (!limited.allowed) return fail(429, "rate_limited", limited.retryAfterSeconds);

  if (input.visibility === "members_only" && params.actor.status !== "active") {
    return fail(403, "forbidden");
  }

  const body = sanitizeCommentHtml(input.bodyMarkdown);
  if (body.html.trim().length === 0) return fail(400, "invalid_input");

  const references = await extractAndResolveSalonReferences(client, input.bodyMarkdown, {
    allowMembersOnly: input.visibility === "members_only",
  });

  let sourceWorkId: string | null = null;
  let sourceRefJson: string | null = null;
  let quoteDisplayName: string | null = null;
  if (input.quoteSource !== null && input.quoteSource !== undefined) {
    const quote = await resolveSalonQuoteSource(
      client,
      params.actor,
      input.quoteSource,
      input.visibility,
    );
    if (!quote.ok) return fail(quote.status, quote.code);
    sourceWorkId = quote.value.sourceWorkId;
    sourceRefJson = quote.value.sourceRefJson;
    quoteDisplayName = quote.value.displayNameOverride;
  }

  let authorId: string | null = null;
  let displayName = params.actor.username;
  if (input.authorSlug !== null) {
    const owned = await requireReferencedOwnedAuthor(client, params.actor, input.authorSlug, [
      ...references.map((reference) => reference.workId),
      ...(sourceWorkId === null ? [] : [sourceWorkId]),
    ]);
    if (!owned.ok) return owned;
    authorId = owned.authorId;
    displayName = owned.displayName;
  }
  if (quoteDisplayName !== null) displayName = quoteDisplayName;

  const id = randomUUID();
  const createdAt = now.toISOString();
  const prefixTag = input.prefixTag ?? null;
  const proposalStatus = prefixTag === "提案" ? "open" : null;

  await withWriteTransaction(client, async (tx) => {
    await tx.execute({
      sql: `INSERT INTO salon_posts (
              id, user_id, author_id, display_name, prefix_tag, channel,
              referenced_work_ids_json, proposal_status, title, body_markdown, body_html,
              source_work_id, source_ref_json, visibility, is_pinned, is_collapsed,
              collapsed_reason, replies_count, deleted_at, updated_at, last_activity_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, 0, NULL, NULL, ?, ?)`,
      args: [
        id,
        params.actor.id,
        authorId,
        displayName,
        prefixTag,
        input.channel,
        serializeSalonReferenceIds(references),
        proposalStatus,
        titleOrNull(input.title),
        input.bodyMarkdown,
        body.html,
        sourceWorkId,
        sourceRefJson,
        input.visibility,
        createdAt,
        createdAt,
      ],
    });
  });

  return { ok: true, postId: id, postRef: id };
}

export interface UpdateSalonPostParams {
  readonly actor: SessionActor;
  readonly postId: string;
  readonly rawInput: unknown;
  readonly now?: Date;
}

export async function updateSalonPost(
  client: LibsqlClient,
  params: UpdateSalonPostParams,
): Promise<UpdateSalonPostResult> {
  const parsed = createSalonPostInputSchema.safeParse(params.rawInput);
  if (!parsed.success) return fail(400, "invalid_input");
  const input = parsed.data;
  const now = params.now ?? new Date();

  const found = await client.execute({
    sql: "SELECT * FROM salon_posts WHERE id = ? LIMIT 1",
    args: [params.postId],
  });
  const row = found.rows[0] as Row | undefined;
  if (!row) return fail(404, "post_not_found");
  if (str(row["user_id"]) !== params.actor.id) return fail(403, "forbidden");
  if (row["deleted_at"] !== null) return fail(404, "post_not_found");

  const createdAtMs = Date.parse(str(row["created_at"]));
  if (!Number.isFinite(createdAtMs) || now.getTime() - createdAtMs > SALON_EDIT_WINDOW_MS) {
    return fail(403, "edit_window_expired");
  }

  const limited = await enforceNamedAction(client, "salon_post_update", params.actor.id, now);
  if (!limited.allowed) return fail(429, "rate_limited", limited.retryAfterSeconds);

  if (str(row["channel"]) !== input.channel) return fail(400, "invalid_input");
  if (input.visibility === "members_only" && params.actor.status !== "active") {
    return fail(403, "forbidden");
  }

  // A quote lifted from a co-reading book may never surface on the public stream,
  // even if a later edit drops the quote: the visibility switch itself is denied.
  if (
    input.visibility === "public" &&
    sourceTargetType(row["source_ref_json"]) === "book_chapter"
  ) {
    return fail(403, "reading_book_public_quote_blocked");
  }

  const body = sanitizeCommentHtml(input.bodyMarkdown);
  if (body.html.trim().length === 0) return fail(400, "invalid_input");

  const references = await extractAndResolveSalonReferences(client, input.bodyMarkdown, {
    allowMembersOnly: input.visibility === "members_only",
  });

  let authorId: string | null = null;
  let displayName = params.actor.username;
  let quoteOverrodeDisplayName = false;

  let sourceWorkId =
    typeof row["source_work_id"] === "string" ? (row["source_work_id"] as string) : null;
  let sourceRefJson =
    typeof row["source_ref_json"] === "string" ? (row["source_ref_json"] as string) : null;
  if (input.quoteSource === null) {
    sourceWorkId = null;
    sourceRefJson = null;
  } else if (input.quoteSource !== undefined) {
    const quote = await resolveSalonQuoteSource(
      client,
      params.actor,
      input.quoteSource,
      input.visibility,
    );
    if (!quote.ok) return fail(quote.status, quote.code);
    sourceWorkId = quote.value.sourceWorkId;
    sourceRefJson = quote.value.sourceRefJson;
    if (quote.value.displayNameOverride !== null) {
      displayName = quote.value.displayNameOverride;
      quoteOverrodeDisplayName = true;
    }
  } else if (
    input.visibility === "public" &&
    str(row["visibility"]) !== "public" &&
    sourceRefJson !== null
  ) {
    // No new quote was supplied but the stored one becomes public: re-run §1.4 on
    // the frozen snapshot so a blind-work quote can never ride a visibility flip.
    const existing = quoteSourceFromSnapshot(sourceRefJson);
    if (existing !== null) {
      const revalidated = await resolveSalonQuoteSource(client, params.actor, existing, "public");
      if (!revalidated.ok) return fail(revalidated.status, revalidated.code);
      sourceWorkId = revalidated.value.sourceWorkId;
      sourceRefJson = revalidated.value.sourceRefJson;
      if (revalidated.value.displayNameOverride !== null) {
        displayName = revalidated.value.displayNameOverride;
        quoteOverrodeDisplayName = true;
      }
    }
  }

  // F1 privacy: an edit that neither re-supplies the quote nor names a new byline
  // keeps the frozen byline snapshot (members_only blind-work stage alias / 匿名).
  // Only explicit new identity information may replace it; a §1.4 visibility
  // revalidation override still wins over the retained snapshot.
  if (input.authorSlug !== null) {
    const owned = await requireReferencedOwnedAuthor(client, params.actor, input.authorSlug, [
      ...references.map((reference) => reference.workId),
      ...(sourceWorkId === null ? [] : [sourceWorkId]),
    ]);
    if (!owned.ok) return owned;
    authorId = owned.authorId;
    if (!quoteOverrodeDisplayName) displayName = owned.displayName;
  }

  if (input.authorSlug === null && input.quoteSource === undefined && sourceRefJson !== null) {
    if (!quoteOverrodeDisplayName) {
      const retainedDisplayName = str(row["display_name"]).trim();
      displayName = retainedDisplayName.length > 0 ? retainedDisplayName : params.actor.username;
    }
    const retainedAuthorId = row["author_id"];
    authorId = typeof retainedAuthorId === "string" ? retainedAuthorId : null;
  }

  const prefixTag = input.prefixTag ?? null;
  await withWriteTransaction(client, async (tx) => {
    await tx.execute({
      sql: `UPDATE salon_posts
               SET author_id = ?, display_name = ?, prefix_tag = ?, proposal_status = ?,
                   title = ?, body_markdown = ?, body_html = ?, referenced_work_ids_json = ?,
                   source_work_id = ?, source_ref_json = ?, visibility = ?, updated_at = ?
             WHERE id = ?`,
      args: [
        authorId,
        displayName,
        prefixTag,
        prefixTag === "提案" ? str(row["proposal_status"]) || "open" : null,
        titleOrNull(input.title),
        input.bodyMarkdown,
        body.html,
        serializeSalonReferenceIds(references),
        sourceWorkId,
        sourceRefJson,
        input.visibility,
        now.toISOString(),
        params.postId,
      ],
    });
  });

  return { ok: true, postId: params.postId };
}

export interface DeleteSalonPostParams {
  readonly actor: SessionActor;
  readonly postId: string;
  readonly now?: Date;
}

export async function deleteSalonPost(
  client: LibsqlClient,
  params: DeleteSalonPostParams,
): Promise<DeleteSalonPostResult> {
  const now = params.now ?? new Date();
  const found = await client.execute({
    sql: "SELECT * FROM salon_posts WHERE id = ? LIMIT 1",
    args: [params.postId],
  });
  const row = found.rows[0] as Row | undefined;
  if (!row) return fail(404, "post_not_found");

  const isOwner = str(row["user_id"]) === params.actor.id;
  const isAdmin = params.actor.role === "admin";
  if (!isOwner && !isAdmin) return fail(403, "forbidden");

  if (row["deleted_at"] !== null) return { ok: true, mode: "soft" };

  const limited = await enforceNamedAction(client, "salon_delete", params.actor.id, now);
  if (!limited.allowed) return fail(429, "rate_limited", limited.retryAfterSeconds);

  const replies = await client.execute({
    sql: "SELECT COUNT(*) AS n FROM salon_replies WHERE post_id = ?",
    args: [params.postId],
  });
  const actualReplies = num(replies.rows[0]?.["n"]);
  const counter = num(row["replies_count"]);

  if (actualReplies > 0 || counter > 0) {
    await softDeletePost(client, params.postId, now);
    return { ok: true, mode: "soft" };
  }

  // Hard delete only when no reply survived; re-check inside the transaction so a
  // concurrent reply cannot be orphaned by a stale count.
  const mode = await withWriteTransaction(client, async (tx) => {
    const again = await tx.execute({
      sql: "SELECT COUNT(*) AS n FROM salon_replies WHERE post_id = ?",
      args: [params.postId],
    });
    if (num(again.rows[0]?.["n"]) > 0) {
      await softDeletePost(tx, params.postId, now);
      return "soft" as const;
    }
    await tx.execute({ sql: "DELETE FROM salon_posts WHERE id = ?", args: [params.postId] });
    // F3: a hard delete must not leave inbox rows pointing at a vanished post.
    // Soft delete keeps the placeholder, so it keeps the notifications too.
    await tx.execute({
      sql: "DELETE FROM notifications WHERE target_type = 'salon_post' AND target_id = ?",
      args: [params.postId],
    });
    return "hard" as const;
  });

  return { ok: true, mode };
}

async function softDeletePost(
  client: Pick<LibsqlClient, "execute">,
  postId: string,
  now: Date,
): Promise<void> {
  await client.execute({
    sql: `UPDATE salon_posts
             SET deleted_at = ?, is_collapsed = 1, collapsed_reason = 'deleted',
                 title = NULL, body_markdown = '', body_html = '',
                 source_work_id = NULL, source_ref_json = NULL,
                 referenced_work_ids_json = '[]'
           WHERE id = ? AND deleted_at IS NULL`,
    args: [now.toISOString(), postId],
  });
}

export interface CreateSalonReplyParams {
  readonly actor: SessionActor;
  readonly postId: string;
  readonly rawInput: unknown;
  readonly now?: Date;
}

export async function createSalonReply(
  client: LibsqlClient,
  params: CreateSalonReplyParams,
): Promise<CreateSalonReplyResult> {
  const parsed = salonReplyInputSchema.safeParse(params.rawInput);
  if (!parsed.success) return fail(400, "invalid_input");
  const input = parsed.data;
  const now = params.now ?? new Date();

  const found = await client.execute({
    sql: "SELECT id, user_id, visibility, deleted_at FROM salon_posts WHERE id = ? LIMIT 1",
    args: [params.postId],
  });
  const post = found.rows[0] as Row | undefined;
  if (!post || post["deleted_at"] !== null) return fail(404, "post_not_found");
  if (str(post["visibility"]) === "members_only" && params.actor.status !== "active") {
    return fail(403, "forbidden");
  }

  const limited = await enforceNamedAction(client, "salon_reply", params.actor.id, now);
  if (!limited.allowed) return fail(429, "rate_limited", limited.retryAfterSeconds);

  const body = sanitizeCommentHtml(input.contentMarkdown);
  if (body.html.trim().length === 0) return fail(400, "invalid_input");

  const id = randomUUID();
  const createdAt = now.toISOString();

  await withWriteTransaction(client, async (tx) => {
    await tx.execute({
      sql: `INSERT INTO salon_replies
              (id, post_id, user_id, author_id, display_name, content_html, created_at)
            VALUES (?, ?, ?, NULL, ?, ?, ?)`,
      args: [id, params.postId, params.actor.id, params.actor.username, body.html, createdAt],
    });
    await tx.execute({
      sql: `UPDATE salon_posts
               SET replies_count = replies_count + 1, last_activity_at = ?
             WHERE id = ?`,
      args: [createdAt, params.postId],
    });
    await insertSalonReplyNotification(tx as unknown as LibsqlClient, {
      postId: params.postId,
      replyUserId: params.actor.id,
      replyDisplayName: params.actor.username,
      replyHtml: body.html,
      now,
    });
  });

  return { ok: true, replyId: id };
}

export interface DeleteSalonReplyParams {
  readonly actor: SessionActor;
  readonly postId: string;
  readonly replyId: string;
  readonly now?: Date;
}

export async function deleteSalonReply(
  client: LibsqlClient,
  params: DeleteSalonReplyParams,
): Promise<DeleteSalonReplyResult> {
  const now = params.now ?? new Date();

  const postResult = await client.execute({
    sql: "SELECT id, user_id FROM salon_posts WHERE id = ? LIMIT 1",
    args: [params.postId],
  });
  const post = postResult.rows[0] as Row | undefined;
  if (!post) return fail(404, "post_not_found");

  const replyResult = await client.execute({
    sql: `SELECT id, user_id, display_name, created_at
            FROM salon_replies WHERE id = ? AND post_id = ? LIMIT 1`,
    args: [params.replyId, params.postId],
  });
  const reply = replyResult.rows[0] as Row | undefined;
  if (!reply) return fail(404, "post_not_found");

  const isOwner = str(reply["user_id"]) === params.actor.id;
  const isAdmin = params.actor.role === "admin";
  if (!isOwner && !isAdmin) return fail(403, "forbidden");

  const limited = await enforceNamedAction(client, "salon_delete", params.actor.id, now);
  if (!limited.allowed) return fail(429, "rate_limited", limited.retryAfterSeconds);

  await withWriteTransaction(client, async (tx) => {
    await tx.execute({
      sql: "DELETE FROM salon_replies WHERE id = ? AND post_id = ?",
      args: [params.replyId, params.postId],
    });
    await tx.execute({
      sql: `UPDATE salon_posts
               SET replies_count = MAX(COALESCE(replies_count, 0) - 1, 0),
                   last_activity_at = MAX(
                     created_at,
                     COALESCE(
                       (SELECT MAX(created_at) FROM salon_replies WHERE post_id = ?),
                       created_at
                     )
                   )
             WHERE id = ?`,
      args: [params.postId, params.postId],
    });

    // F2: the notification is written with the reply's own `now`, so the exact
    // (recipient, actor_display, created_at) key identifies it. Delete only when
    // the key resolves to a single row; an ambiguous or empty key is left alone.
    const recipientUserId = str(post["user_id"]);
    const actorDisplay = str(reply["display_name"]);
    const repliedAt = str(reply["created_at"]);
    if (recipientUserId.length > 0 && actorDisplay.length > 0 && repliedAt.length > 0) {
      const matches = await tx.execute({
        sql: `SELECT id FROM notifications
               WHERE type = 'salon_replied' AND target_type = 'salon_post'
                 AND target_id = ? AND recipient_user_id = ?
                 AND actor_display = ? AND created_at = ?
               LIMIT 2`,
        args: [params.postId, recipientUserId, actorDisplay, repliedAt],
      });
      if (matches.rows.length === 1) {
        await tx.execute({
          sql: "DELETE FROM notifications WHERE id = ?",
          args: [str(matches.rows[0]?.["id"])],
        });
      }
    }
  });

  return { ok: true };
}
