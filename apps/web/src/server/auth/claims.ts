/**
 * 03 §4 R3 — historical pen-name claims.
 *
 * A claim is a short, atomic workflow: submit validates the pen name and the
 * credited works, approval flips `authors.claimed_by_user_id` only when it is
 * still empty, and auto-rejects every other pending claim for the same pen name
 * in the same transaction. Notifications and cache tags are produced by the
 * decision itself so callers cannot forget them.
 */
import { randomUUID } from "node:crypto";
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import { submitPenNameClaimInputSchema, type AuthorRow, type CacheTag } from "@powlshaw/contracts";
import { withWriteTransaction } from "./identity";
import { mergePendingTagsInTransaction, type PendingTagsSnapshot } from "../cache/pending-tags.ts";
import { enforceNamedAction } from "./rate-limit";

type RowRecord = Record<string, unknown>;
type Executor = Pick<LibsqlClient, "execute">;

const CLAIM_EXCERPT_MAX = 100;
const CLAIMABLE_AUTHORS_LIMIT = 20;
const CLAIM_TARGET_URL = "/desk/claims";

export type ClaimErrorCode =
  | "invalid_input"
  | "not_found"
  | "forbidden"
  | "claim_exists"
  | "author_not_claimable"
  | "author_already_claimed"
  | "invalid_target"
  | "claim_not_pending"
  | "rate_limited";

export interface ClaimFailure {
  ok: false;
  code: ClaimErrorCode;
  status: 400 | 403 | 404 | 409 | 429;
  retryAfterSeconds?: number;
}

export type ClaimResult<T> = ({ ok: true } & T) | ClaimFailure;

export interface SubmitPenNameClaimInput {
  userId: string;
  rawInput: unknown;
  now: Date;
}

export interface SubmitPenNameClaimSuccess {
  claimId: string;
  authorSlug: string;
}

export interface ClaimDecisionSuccess {
  authorSlug: string;
  affectedUserIds: string[];
  cacheTags: CacheTag[];
  /** Generation snapshot committed with the ownership change, for confirmation. */
  cacheSnapshot: PendingTagsSnapshot | null;
}

export interface OwnPenNameClaim {
  claimId: string;
  authorSlug: string;
  authorDisplayName: string;
  requestedLinkVisibility: AuthorRow["link_visibility"];
  proofNote: string;
  targetWorkIds: readonly string[];
  status: "pending" | "approved" | "rejected";
  reviewedAt: string | null;
  createdAt: string;
}

export interface ClaimableAuthor {
  slug: string;
  displayName: string;
}

function readString(row: RowRecord, key: string): string {
  const value = row[key];
  return typeof value === "string" ? value : "";
}

function readNullableString(row: RowRecord, key: string): string | null {
  const value = row[key];
  return typeof value === "string" ? value : null;
}

function readNumber(row: RowRecord, key: string): number {
  const value = row[key];
  return typeof value === "number" ? value : Number(value ?? 0) || 0;
}

function failure(
  code: ClaimErrorCode,
  status: ClaimFailure["status"],
  retryAfterSeconds?: number,
): ClaimFailure {
  return retryAfterSeconds === undefined
    ? { ok: false, code, status }
    : { ok: false, code, status, retryAfterSeconds };
}

function isClaimUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    /UNIQUE constraint failed/i.test(message) &&
    (message.includes("pen_name_claims.user_id") ||
      message.includes("pen_name_claims.author_id") ||
      message.includes("uniq_pen_name_claims_pending"))
  );
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/gu, (match) => `\\${match}`);
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function parseTargetWorkIds(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    return [];
  }
}

function toLinkVisibility(value: string): AuthorRow["link_visibility"] {
  return value === "strictly_isolated" ? "strictly_isolated" : "public_grouped";
}

async function insertClaimNotification(
  executor: Executor,
  input: {
    recipientUserId: string;
    authorId: string;
    authorDisplayName: string;
    claimId: string;
    approved: boolean;
    now: Date;
  },
): Promise<void> {
  const excerpt = `认领「${input.authorDisplayName}」${input.approved ? "已获批准" : "未获批准"}`;
  await executor.execute({
    sql: `INSERT INTO notifications
            (id, recipient_user_id, recipient_author_id, type, actor_display, target_type,
             target_id, target_url, excerpt, created_at, read_at)
          VALUES (?, ?, ?, 'claim_decided', '管理员', 'claim', ?, ?, ?, ?, NULL)`,
    args: [
      randomUUID(),
      input.recipientUserId,
      input.authorId,
      input.claimId,
      CLAIM_TARGET_URL,
      excerpt.length <= CLAIM_EXCERPT_MAX ? excerpt : excerpt.slice(0, CLAIM_EXCERPT_MAX),
      input.now.toISOString(),
    ],
  });
}

async function resolveTargetWorkIds(
  executor: Executor,
  authorId: string,
  slugs: readonly string[],
): Promise<{ ok: true; ids: string[] } | ClaimFailure> {
  if (slugs.length === 0) return { ok: true, ids: [] };
  const uniqueSlugs = [...new Set(slugs)];
  const result = await executor.execute({
    sql: `SELECT DISTINCT w.id AS id, w.slug AS slug
            FROM works w
            JOIN work_authors wa ON wa.work_id = w.id AND wa.author_id = ?
           WHERE w.slug IN (${placeholders(uniqueSlugs.length)})`,
    args: [authorId, ...uniqueSlugs],
  });
  const idBySlug = new Map<string, string>();
  for (const row of result.rows) {
    const record: RowRecord = row;
    idBySlug.set(readString(record, "slug"), readString(record, "id"));
  }
  if (idBySlug.size !== uniqueSlugs.length) return failure("invalid_target", 400);
  const ids = uniqueSlugs.map((slug) => idBySlug.get(slug) ?? "");
  return { ok: true, ids: [...new Set(ids)] };
}

/**
 * Submit a historical pen-name claim. Duplicate *pending* claims are rejected;
 * a rejected claim may be resubmitted because the partial index only covers
 * `status = 'pending'`.
 */
export async function submitPenNameClaim(
  client: LibsqlClient,
  input: SubmitPenNameClaimInput,
): Promise<ClaimResult<SubmitPenNameClaimSuccess>> {
  const parsed = submitPenNameClaimInputSchema.safeParse(input.rawInput);
  if (!parsed.success) return failure("invalid_input", 400);

  const limited = await enforceNamedAction(client, "claim_submit", input.userId, input.now);
  if (!limited.allowed) {
    return failure("rate_limited", 429, limited.retryAfterSeconds);
  }

  const data = parsed.data;
  const authorResult = await client.execute({
    sql: "SELECT id, slug, display_name, is_claimable, claimed_by_user_id FROM authors WHERE slug = ? LIMIT 1",
    args: [data.authorSlug],
  });
  const authorRow = authorResult.rows[0];
  if (!authorRow) return failure("not_found", 404);

  const authorRecord: RowRecord = authorRow;
  const authorId = readString(authorRecord, "id");
  const authorSlug = readString(authorRecord, "slug");
  if (readNumber(authorRecord, "is_claimable") !== 1) {
    return failure("author_not_claimable", 409);
  }
  if (readNullableString(authorRecord, "claimed_by_user_id") !== null) {
    return failure("author_already_claimed", 409);
  }

  const resolved = await resolveTargetWorkIds(client, authorId, data.targetWorkSlugs);
  if (!resolved.ok) return resolved;

  try {
    return await withWriteTransaction(client, async (tx) => {
      const pending = await tx.execute({
        sql: `SELECT id FROM pen_name_claims
               WHERE user_id = ? AND author_id = ? AND status = 'pending'
               LIMIT 1`,
        args: [input.userId, authorId],
      });
      if (pending.rows.length > 0) return failure("claim_exists", 409);

      const claimId = randomUUID();
      await tx.execute({
        sql: `INSERT INTO pen_name_claims
                (id, user_id, author_id, target_work_ids_json, requested_link_visibility,
                 proof_note, status, reviewed_by_id, reviewed_at, created_at)
              VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?)`,
        args: [
          claimId,
          input.userId,
          authorId,
          JSON.stringify(resolved.ids),
          data.requestedLinkVisibility,
          data.proofNote,
          input.now.toISOString(),
        ],
      });
      return { ok: true, claimId, authorSlug };
    });
  } catch (error) {
    if (isClaimUniqueViolation(error)) return failure("claim_exists", 409);
    throw error;
  }
}

async function loadPendingClaim(
  executor: Executor,
  claimId: string,
): Promise<{
  claimId: string;
  userId: string;
  authorId: string;
  authorSlug: string;
  authorDisplayName: string;
  requestedLinkVisibility: AuthorRow["link_visibility"];
  status: "pending" | "approved" | "rejected";
} | null> {
  const result = await executor.execute({
    sql: `SELECT c.id AS claim_id,
                 c.user_id AS user_id,
                 c.author_id AS author_id,
                 c.requested_link_visibility AS requested_link_visibility,
                 c.status AS status,
                 a.slug AS author_slug,
                 a.display_name AS author_display_name
            FROM pen_name_claims c
            JOIN authors a ON a.id = c.author_id
           WHERE c.id = ?
           LIMIT 1`,
    args: [claimId],
  });
  const row = result.rows[0];
  if (!row) return null;
  const record: RowRecord = row;
  const status = readString(record, "status");
  return {
    claimId: readString(record, "claim_id"),
    userId: readString(record, "user_id"),
    authorId: readString(record, "author_id"),
    authorSlug: readString(record, "author_slug"),
    authorDisplayName: readString(record, "author_display_name"),
    requestedLinkVisibility: toLinkVisibility(readString(record, "requested_link_visibility")),
    status: status === "approved" ? "approved" : status === "rejected" ? "rejected" : "pending",
  };
}

/** Approve one pending claim atomically; every other pending claim for the pen name is rejected. */
export async function approvePenNameClaim(
  client: LibsqlClient,
  input: { claimId: string; reviewerId: string; now: Date },
): Promise<ClaimResult<ClaimDecisionSuccess>> {
  return withWriteTransaction(client, async (tx) => {
    const claim = await loadPendingClaim(tx, input.claimId);
    if (claim === null) return failure("not_found", 404);
    if (claim.status !== "pending") return failure("claim_not_pending", 409);

    const claimed = await tx.execute({
      sql: `UPDATE authors
               SET claimed_by_user_id = ?, link_visibility = ?
             WHERE id = ? AND claimed_by_user_id IS NULL`,
      args: [claim.userId, claim.requestedLinkVisibility, claim.authorId],
    });
    if (claimed.rowsAffected !== 1) return failure("author_already_claimed", 409);

    await tx.execute({
      sql: `UPDATE pen_name_claims
               SET status = 'approved', reviewed_by_id = ?, reviewed_at = ?
             WHERE id = ?`,
      args: [input.reviewerId, input.now.toISOString(), claim.claimId],
    });
    await insertClaimNotification(tx, {
      recipientUserId: claim.userId,
      authorId: claim.authorId,
      authorDisplayName: claim.authorDisplayName,
      claimId: claim.claimId,
      approved: true,
      now: input.now,
    });

    const otherPending = await tx.execute({
      sql: `SELECT id, user_id FROM pen_name_claims
             WHERE author_id = ? AND status = 'pending' AND id <> ?`,
      args: [claim.authorId, claim.claimId],
    });
    const affectedUserIds: string[] = [claim.userId];
    for (const row of otherPending.rows) {
      const record: RowRecord = row;
      const otherClaimId = readString(record, "id");
      const otherUserId = readString(record, "user_id");
      await tx.execute({
        sql: `UPDATE pen_name_claims
                 SET status = 'rejected', reviewed_by_id = ?, reviewed_at = ?
               WHERE id = ? AND status = 'pending'`,
        args: [input.reviewerId, input.now.toISOString(), otherClaimId],
      });
      await insertClaimNotification(tx, {
        recipientUserId: otherUserId,
        authorId: claim.authorId,
        authorDisplayName: claim.authorDisplayName,
        claimId: otherClaimId,
        approved: false,
        now: input.now,
      });
      if (!affectedUserIds.includes(otherUserId)) affectedUserIds.push(otherUserId);
    }

    // 03 §4 R2/R3: only the claiming account's own public_grouped profiles are
    // aggregated partners. The reviewer's unrelated pen names must not leak into
    // this tag set (otherwise an unrelated profile gets flushed on every claim).
    const related = await tx.execute({
      sql: `SELECT slug FROM authors
             WHERE claimed_by_user_id = ?
               AND link_visibility = 'public_grouped'`,
      args: [claim.userId],
    });
    const cacheTags = new Set<CacheTag>([`author:${claim.authorSlug}`]);
    for (const row of related.rows) {
      const slug = readString(row as RowRecord, "slug");
      if (slug.length > 0) cacheTags.add(`author:${slug}`);
    }

    const merge = await mergePendingTagsInTransaction(tx, [...cacheTags], input.now);
    return {
      ok: true,
      authorSlug: claim.authorSlug,
      affectedUserIds,
      cacheTags: [...cacheTags],
      cacheSnapshot: merge.snapshot,
    };
  });
}

/** Reject one pending claim and notify its owner. */
export async function rejectPenNameClaim(
  client: LibsqlClient,
  input: { claimId: string; reviewerId: string; now: Date },
): Promise<ClaimResult<ClaimDecisionSuccess>> {
  return withWriteTransaction(client, async (tx) => {
    const claim = await loadPendingClaim(tx, input.claimId);
    if (claim === null) return failure("not_found", 404);
    if (claim.status !== "pending") return failure("claim_not_pending", 409);

    await tx.execute({
      sql: `UPDATE pen_name_claims
               SET status = 'rejected', reviewed_by_id = ?, reviewed_at = ?
             WHERE id = ? AND status = 'pending'`,
      args: [input.reviewerId, input.now.toISOString(), claim.claimId],
    });
    await insertClaimNotification(tx, {
      recipientUserId: claim.userId,
      authorId: claim.authorId,
      authorDisplayName: claim.authorDisplayName,
      claimId: claim.claimId,
      approved: false,
      now: input.now,
    });

    return {
      ok: true,
      authorSlug: claim.authorSlug,
      affectedUserIds: [claim.userId],
      cacheTags: [],
      cacheSnapshot: null,
    };
  });
}

/** Claims submitted by one account, newest first. */
export async function listOwnClaims(
  client: LibsqlClient,
  userId: string,
): Promise<OwnPenNameClaim[]> {
  const result = await client.execute({
    sql: `SELECT c.id AS claim_id,
                 c.target_work_ids_json AS target_work_ids_json,
                 c.requested_link_visibility AS requested_link_visibility,
                 c.proof_note AS proof_note,
                 c.status AS status,
                 c.reviewed_at AS reviewed_at,
                 c.created_at AS created_at,
                 a.slug AS author_slug,
                 a.display_name AS author_display_name
            FROM pen_name_claims c
            JOIN authors a ON a.id = c.author_id
           WHERE c.user_id = ?
           ORDER BY c.created_at DESC, c.id DESC`,
    args: [userId],
  });
  return result.rows.map((row) => {
    const record: RowRecord = row;
    const status = readString(record, "status");
    return {
      claimId: readString(record, "claim_id"),
      authorSlug: readString(record, "author_slug"),
      authorDisplayName: readString(record, "author_display_name"),
      requestedLinkVisibility: toLinkVisibility(readString(record, "requested_link_visibility")),
      proofNote: readString(record, "proof_note"),
      targetWorkIds: parseTargetWorkIds(readString(record, "target_work_ids_json")),
      status: status === "approved" ? "approved" : status === "rejected" ? "rejected" : "pending",
      reviewedAt: readNullableString(record, "reviewed_at"),
      createdAt: readString(record, "created_at"),
    };
  });
}

/**
 * Unclaimed, claimable pen names matching a literal search term. `%` and `_`
 * are escaped so a user query can never become a wildcard scan.
 */
export async function listClaimableAuthors(
  client: LibsqlClient,
  query: string,
): Promise<ClaimableAuthor[]> {
  const term = query.trim();
  if (term.length === 0) return [];
  const pattern = `%${escapeLike(term)}%`;
  const result = await client.execute({
    sql: `SELECT slug, display_name
            FROM authors
           WHERE is_claimable = 1
             AND claimed_by_user_id IS NULL
             AND (display_name LIKE ? ESCAPE '\\' OR slug LIKE ? ESCAPE '\\')
           ORDER BY display_name ASC, id ASC
           LIMIT ?`,
    args: [pattern, pattern, CLAIMABLE_AUTHORS_LIMIT],
  });
  return result.rows.map((row) => {
    const record: RowRecord = row;
    return {
      slug: readString(record, "slug"),
      displayName: readString(record, "display_name"),
    };
  });
}
