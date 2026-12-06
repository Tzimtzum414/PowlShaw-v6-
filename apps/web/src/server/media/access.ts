import type { LibsqlClient } from "../../../../../packages/db/src/client";
import type { SessionActor } from "../auth/session";

export type MediaDenialStatus = 403 | 404;
export type MediaDecision =
  | { allow: true; storageKey: string; fileName: string }
  | { allow: false; status: MediaDenialStatus; reason: string };

const DENY_NOT_FOUND: MediaDecision = { allow: false, status: 404, reason: "not_found" };
const DENY_FORBIDDEN: MediaDecision = { allow: false, status: 403, reason: "forbidden" };

interface AssetRow {
  storage_key: unknown;
  file_name: unknown;
  mime_type: unknown;
  scope: unknown;
  chapter_index: unknown;
  status: unknown;
}

async function findAsset(
  client: LibsqlClient,
  ownerType: string,
  ownerId: string,
  fileName: string,
): Promise<AssetRow | null> {
  const result = await client.execute({
    sql: `SELECT storage_key, file_name, mime_type, scope, chapter_index, status
            FROM media_assets
           WHERE owner_type = ? AND owner_id = ? AND file_name = ? AND status = 'active'
           LIMIT 1`,
    args: [ownerType, ownerId, fileName],
  });
  return (result.rows[0] as AssetRow | undefined) ?? null;
}

function allow(asset: AssetRow): MediaDecision {
  return { allow: true, storageKey: String(asset.storage_key), fileName: String(asset.file_name) };
}

export async function isWorkAuthor(
  client: LibsqlClient,
  workId: string,
  userId: string,
): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 AS ok FROM work_authors wa
            JOIN authors a ON a.id = wa.author_id
           WHERE wa.work_id = ? AND a.claimed_by_user_id = ? LIMIT 1`,
    args: [workId, userId],
  });
  return result.rows.length > 0;
}

/**
 * True when the admin is conflicted in the blind review of this work: a judge
 * of the containing event, an active contestant in that event (co-authors
 * included through `authors.claimed_by_user_id`, strict alias isolation), or a
 * recorded reviewer vote. 05 §4 R4 / D71 — a contestant curator/admin is
 * read-only for every work of that event, never a neutral staff reader.
 * `event_participations` stays dormant (D73) and is never consulted.
 */
export async function isAdminEngagedWithWork(
  client: LibsqlClient,
  workId: string,
  userId: string,
): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 AS ok FROM event_submissions target
           WHERE target.work_id = ?
             AND (
               EXISTS (SELECT 1 FROM event_judges ej
                        WHERE ej.event_id = target.event_id AND ej.user_id = ?)
               OR EXISTS (SELECT 1 FROM event_submissions peer
                            JOIN work_authors wa ON wa.work_id = peer.work_id
                            JOIN authors a ON a.id = wa.author_id
                           WHERE peer.event_id = target.event_id
                             AND peer.advancement_status <> 'withdrawn'
                             AND a.claimed_by_user_id = ?)
               OR EXISTS (SELECT 1 FROM reviews r
                           WHERE r.event_id = target.event_id
                             AND r.reviewer_user_id = ?
                             AND r.deleted_at IS NULL)
             )
           LIMIT 1`,
    args: [workId, userId, userId, userId],
  });
  return result.rows.length > 0;
}

/**
 * True when the admin or curator is engaged in the blind review of an event:
 * a judge, an active contestant (co-authors included), or a recorded reviewer.
 * 05 §6 — the editorial desk degrades to blind read-only for such staff, so
 * event-level imports (reviews xlsx) must be refused at presign and commit.
 */
export async function isAdminEngagedWithEvent(
  client: LibsqlClient,
  eventId: string,
  userId: string,
): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 AS ok WHERE EXISTS (
            SELECT 1 FROM event_judges ej
             WHERE ej.event_id = ? AND ej.user_id = ?
          ) OR EXISTS (
            SELECT 1 FROM event_submissions peer
              JOIN work_authors wa ON wa.work_id = peer.work_id
              JOIN authors a ON a.id = wa.author_id
             WHERE peer.event_id = ?
               AND peer.advancement_status <> 'withdrawn'
               AND a.claimed_by_user_id = ?
          ) OR EXISTS (
            SELECT 1 FROM reviews r
             WHERE r.event_id = ?
               AND r.reviewer_user_id = ?
               AND r.deleted_at IS NULL
          )`,
    args: [eventId, userId, eventId, userId, eventId, userId],
  });
  return result.rows.length > 0;
}

/**
 * 01 §4 R4 + 04 — workRef is the immutable slug, never the work id.
 * draft_only: author or staff. submitted_sealed: author + staff not engaged.
 */
export async function resolveWorkMedia(
  client: LibsqlClient,
  input: { workRef: string; fileName: string; actor: SessionActor | null },
): Promise<MediaDecision> {
  const works = await client.execute({
    sql: "SELECT id, visibility FROM works WHERE slug = ? LIMIT 1",
    args: [input.workRef],
  });
  const work = works.rows[0];
  if (!work) return DENY_NOT_FOUND;
  const workId = String(work["id"]);
  const visibility = String(work["visibility"]);
  const actor = input.actor;

  const isAuthor = actor ? await isWorkAuthor(client, workId, actor.id) : false;
  const isAdmin = actor?.role === "admin";

  if (visibility === "draft" || visibility === "pending_review") {
    if (!isAuthor && !isAdmin) return DENY_NOT_FOUND;
  }
  if (visibility === "submitted_sealed") {
    if (!isAuthor && !isAdmin) return DENY_FORBIDDEN;
    if (isAdmin && !isAuthor && (await isAdminEngagedWithWork(client, workId, actor!.id))) {
      return DENY_FORBIDDEN;
    }
  }
  if (visibility === "members_only" && actor === null) return DENY_FORBIDDEN;

  const asset = await findAsset(client, "work", workId, input.fileName);
  if (!asset) return DENY_NOT_FOUND;
  if (asset.scope === "draft_only" && !isAuthor && !isAdmin) return DENY_FORBIDDEN;
  return allow(asset);
}

/**
 * 07 §4 — double-branch anti-spoiler SQL (I-08): taken_down hides everything;
 * concluded members may read without enrollment; enrolled readers are capped
 * by last_chapter_index while spoiler_lock_enabled = 1.
 */
export async function resolveBookMedia(
  client: LibsqlClient,
  input: { bookId: string; fileName: string; actor: SessionActor | null },
): Promise<MediaDecision> {
  const bookResult = await client.execute({
    sql: "SELECT * FROM reading_books WHERE id = ? AND status <> 'taken_down' LIMIT 1",
    args: [input.bookId],
  });
  const book = bookResult.rows[0];
  if (!book) return DENY_NOT_FOUND;
  if (!input.actor) return DENY_FORBIDDEN;

  const accessMode = String(book["access_mode"]);
  const enrollment = await client.execute({
    sql: "SELECT * FROM reading_enrollments WHERE book_id = ? AND user_id = ? LIMIT 1",
    args: [input.bookId, input.actor.id],
  });
  const row = enrollment.rows[0];
  if (!row && accessMode !== "concluded_members_readonly") return DENY_FORBIDDEN;

  const asset = await findAsset(client, "reading_book", input.bookId, input.fileName);
  if (!asset) return DENY_NOT_FOUND;
  const chapterIndex = asset.chapter_index === null ? null : Number(asset.chapter_index);
  // 07 §4 R2 — only per-chapter illustrations are routable. A legacy whole-book
  // package (chapter_index NULL) or a non-image asset never serves bytes.
  if (
    chapterIndex === null ||
    !Number.isSafeInteger(chapterIndex) ||
    chapterIndex < 1 ||
    !String(asset.mime_type).startsWith("image/")
  ) {
    return DENY_NOT_FOUND;
  }

  if (row) {
    const lockEnabled = Number(row["spoiler_lock_enabled"]) === 1;
    const lastChapter = Number(row["last_chapter_index"]);
    if (lockEnabled && chapterIndex > lastChapter) {
      return DENY_FORBIDDEN;
    }
  }
  return allow(asset);
}

/** 01 §4 — the private drawer is visible to its owner only. */
export async function resolveDrawerMedia(
  client: LibsqlClient,
  input: { userId: string; fileName: string; actor: SessionActor | null },
): Promise<MediaDecision> {
  if (!input.actor) return DENY_FORBIDDEN;
  if (input.actor.id !== input.userId) return DENY_FORBIDDEN;
  const asset = await findAsset(client, "private_drawer", input.userId, input.fileName);
  return asset ? allow(asset) : DENY_NOT_FOUND;
}
