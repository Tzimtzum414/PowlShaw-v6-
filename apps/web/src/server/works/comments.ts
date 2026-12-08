import { randomUUID } from "node:crypto";

import type { CommentRow, PublicCommentDto, WorkRow } from "@powlshaw/contracts";
import { createWorkCommentInputSchema, toPublicCommentDto } from "@powlshaw/contracts";

import { enforceNamedAction } from "../auth/rate-limit";
import type { SessionActor } from "../auth/session";
import type { LibsqlClient } from "../db";
import { sanitizeCommentHtml } from "./comment-html";
import { loadAuthorBySlug, loadWorkCredits } from "./credits";
import type { WorkCredit } from "./credits";
import { isPublicWorkSlug } from "./ids";

/**
 * P2 — comments on works: one physical reply layer, three server-derived
 * identities, spoilers derived from the body.
 *
 * Identity precedence:
 * 1. `asAnonymousWorkAuthor` — an author who has an unrevealed credit on this
 *    work may speak through the stage alias. The alias is copied from the credit
 *    server-side; the client never supplies a display name.
 * 2. `authorSlug` — a pen name claimed by the actor and credited on this work.
 *    The `(作者)` badge still depends on every credit being revealed.
 * 3. Ordinary member — the account username.
 */

const COMMENTABLE_WORK_VISIBILITIES = new Set(["published", "members_only"]);

export type CreatedCommentDto = Extract<PublicCommentDto, { kind: "comment" }>;

export type WorkCommentErrorCode =
  | "invalid_input"
  | "target_not_found"
  | "invalid_parent"
  | "author_not_owned"
  | "comment_not_found"
  | "forbidden"
  | "rate_limited";

export type CreateWorkCommentResult =
  | { readonly ok: true; readonly comment: CreatedCommentDto }
  | {
      readonly ok: false;
      readonly status: 400 | 403 | 404 | 429;
      readonly code: WorkCommentErrorCode;
      readonly retryAfterSeconds: number | null;
    };

export type DeleteWorkCommentResult =
  | { readonly ok: true; readonly mode: "soft" | "hard" }
  | {
      readonly ok: false;
      readonly status: 403 | 404;
      readonly code: "forbidden" | "comment_not_found";
    };

export interface CreateWorkCommentParams {
  readonly actor: SessionActor;
  readonly rawInput: unknown;
  readonly now?: Date;
}

export interface DeleteWorkCommentParams {
  readonly actor: SessionActor;
  /** Path slug: the comment must belong to this work before any mutation. */
  readonly workSlug: string;
  readonly commentId: string;
  readonly now?: Date;
}

function createFail(
  status: 400 | 403 | 404 | 429,
  code: WorkCommentErrorCode,
  retryAfterSeconds: number | null = null,
): CreateWorkCommentResult {
  return { ok: false, status, code, retryAfterSeconds };
}

/**
 * Safe projection used when `toPublicCommentDto` refuses a row (for example a
 * members-only work). Every field is already server-derived, so it leaks nothing
 * the harness itself did not write.
 */
function toSafeComment(row: CommentRow, credits: readonly WorkCredit[]): CreatedCommentDto {
  const allRevealed =
    credits.length > 0 &&
    credits.every(
      (entry) => entry.credit.work_id === row.work_id && entry.credit.is_revealed === 1,
    );
  const isWorkAuthor =
    row.is_work_author_anon === 1 ||
    (row.author_id !== null &&
      allRevealed &&
      credits.some((entry) => entry.credit.author_id === row.author_id));
  return {
    kind: "comment",
    displayName: row.display_name,
    contentHtml: row.content_html,
    isWorkAuthor,
    hasHeimuSpoiler: row.has_heimu_spoiler === 1,
  };
}

async function findParentIsValid(
  client: LibsqlClient,
  workId: string,
  parentCommentRef: string,
): Promise<boolean> {
  const result = await client.execute({
    sql: `
      SELECT id, work_id, parent_comment_id, deleted_at
      FROM comments
      WHERE id = ?
      LIMIT 1
    `,
    args: [parentCommentRef],
  });
  const row = result.rows[0];
  if (!row) return false;
  return (
    row["work_id"] === workId && row["parent_comment_id"] === null && row["deleted_at"] === null
  );
}

export async function createWorkComment(
  client: LibsqlClient,
  params: CreateWorkCommentParams,
): Promise<CreateWorkCommentResult> {
  const parsed = createWorkCommentInputSchema.safeParse(params.rawInput);
  if (!parsed.success) return createFail(400, "invalid_input");
  const input = parsed.data;
  const now = params.now ?? new Date();

  const limited = await enforceNamedAction(client, "work_comment", params.actor.id, now);
  if (!limited.allowed) return createFail(429, "rate_limited", limited.retryAfterSeconds);

  if (!isPublicWorkSlug(input.workSlug)) return createFail(404, "target_not_found");
  const workResult = await client.execute({
    sql: "SELECT * FROM works WHERE slug = ? LIMIT 1",
    args: [input.workSlug],
  });
  const workRow = workResult.rows[0];
  if (!workRow) return createFail(404, "target_not_found");
  const work = workRow as unknown as WorkRow;
  if (!COMMENTABLE_WORK_VISIBILITIES.has(work.visibility)) {
    return createFail(404, "target_not_found");
  }

  let parentId: string | null = null;
  if (input.parentCommentRef !== null) {
    const validParent = await findParentIsValid(client, work.id, input.parentCommentRef);
    if (!validParent) return createFail(400, "invalid_parent");
    parentId = input.parentCommentRef;
  }

  const credits = await loadWorkCredits(client, work.id);

  let authorId: string | null = null;
  let displayName: string;
  let isWorkAuthorAnon: 0 | 1 = 0;

  if (input.asAnonymousWorkAuthor) {
    const eligible = credits.find(
      (entry) =>
        entry.author.claimed_by_user_id === params.actor.id &&
        entry.credit.is_revealed === 0 &&
        entry.credit.work_id === work.id,
    );
    const alias = eligible?.credit.stage_alias_code ?? "";
    if (alias.length === 0) return createFail(403, "author_not_owned");
    displayName = alias;
    isWorkAuthorAnon = 1;
  } else if (input.authorSlug !== null) {
    const author = await loadAuthorBySlug(client, input.authorSlug);
    if (!author || author.claimed_by_user_id !== params.actor.id) {
      return createFail(403, "author_not_owned");
    }
    if (!credits.some((entry) => entry.credit.author_id === author.id)) {
      return createFail(403, "author_not_owned");
    }
    authorId = author.id;
    displayName = author.display_name;
  } else {
    displayName = params.actor.username;
  }

  const body = sanitizeCommentHtml(input.contentMarkdown);
  if (body.html.length === 0) return createFail(400, "invalid_input");

  const createdAt = now.toISOString();
  const row: CommentRow = {
    id: randomUUID(),
    work_id: work.id,
    user_id: params.actor.id,
    author_id: authorId,
    display_name: displayName,
    is_work_author_anon: isWorkAuthorAnon,
    parent_comment_id: parentId,
    content_html: body.html,
    has_heimu_spoiler: body.hasHeimuSpoiler ? 1 : 0,
    deleted_at: null,
    created_at: createdAt,
  };

  await client.execute({
    sql: `
      INSERT INTO comments (
        id, work_id, user_id, author_id, display_name, is_work_author_anon,
        parent_comment_id, content_html, has_heimu_spoiler, deleted_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `,
    args: [
      row.id,
      row.work_id,
      row.user_id,
      row.author_id,
      row.display_name,
      row.is_work_author_anon,
      row.parent_comment_id,
      row.content_html,
      row.has_heimu_spoiler,
      row.created_at,
    ],
  });

  const dto = toPublicCommentDto(
    row,
    work,
    credits.map((entry) => entry.credit),
  );
  if (dto !== null && dto.kind === "comment") return { ok: true, comment: dto };
  return { ok: true, comment: toSafeComment(row, credits) };
}

/**
 * Deletes a comment. Owners (and admins) only. A comment with any surviving
 * reply row is soft-deleted (content blanked) so physical one-layer threading is
 * preserved; a leaf comment is removed outright. A soft-deleted row reports
 * `mode: "soft"` again, which keeps retries idempotent.
 */
export async function deleteWorkComment(
  client: LibsqlClient,
  params: DeleteWorkCommentParams,
): Promise<DeleteWorkCommentResult> {
  if (params.commentId.length === 0 || params.commentId.length > 200) {
    return { ok: false, status: 404, code: "comment_not_found" };
  }
  const now = params.now ?? new Date();

  // Bind the path slug to the comment row: a comment id from another work must
  // not be deletable through this work's URL (otherwise the slug is decorative).
  const found = await client.execute({
    sql: `SELECT c.id AS id, c.user_id AS user_id, c.deleted_at AS deleted_at
            FROM comments c
            JOIN works w ON w.id = c.work_id
           WHERE c.id = ? AND w.slug = ?
           LIMIT 1`,
    args: [params.commentId, params.workSlug],
  });
  const foundRow = found.rows[0];
  if (!foundRow) return { ok: false, status: 404, code: "comment_not_found" };

  const ownerId = foundRow["user_id"];
  const isOwner = typeof ownerId === "string" && ownerId === params.actor.id;
  if (!isOwner && params.actor.role !== "admin") {
    return { ok: false, status: 403, code: "forbidden" };
  }
  if (foundRow["deleted_at"] !== null) return { ok: true, mode: "soft" };

  const replies = await client.execute({
    sql: "SELECT COUNT(*) AS count FROM comments WHERE parent_comment_id = ?",
    args: [params.commentId],
  });
  const rawCount = replies.rows[0]?.["count"];
  const replyCount = typeof rawCount === "number" ? rawCount : Number(rawCount ?? 0);

  if (replyCount > 0) {
    await client.execute({
      sql: `
        UPDATE comments
        SET deleted_at = ?, content_html = ''
        WHERE id = ? AND deleted_at IS NULL
      `,
      args: [now.toISOString(), params.commentId],
    });
    return { ok: true, mode: "soft" };
  }

  await client.execute({
    sql: "DELETE FROM comments WHERE id = ?",
    args: [params.commentId],
  });
  return { ok: true, mode: "hard" };
}
