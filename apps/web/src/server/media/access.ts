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
    sql: `SELECT storage_key, file_name, scope, chapter_index, status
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

/** True when the admin is a judge or participant of an event containing the work. */
export async function isAdminEngagedWithWork(
  client: LibsqlClient,
  workId: string,
  userId: string,
): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 AS ok FROM event_submissions es
           WHERE es.work_id = ?
             AND (EXISTS (SELECT 1 FROM event_judges ej WHERE ej.event_id = es.event_id AND ej.user_id = ?)
               OR EXISTS (SELECT 1 FROM event_participations ep WHERE ep.event_id = es.event_id AND ep.user_id = ?))
           LIMIT 1`,
    args: [workId, userId, userId],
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

/** 01 §5.1 + 08 — lore media follows lore.mode: hidden/teaser_gray_test/public_open. */
export async function resolveLoreMedia(
  client: LibsqlClient,
  input: { universeId: string; fileName: string; actor: SessionActor | null },
): Promise<MediaDecision> {
  const universe = await client.execute({
    sql: "SELECT id FROM lore_universes WHERE id = ? LIMIT 1",
    args: [input.universeId],
  });
  if (universe.rows.length === 0) return DENY_NOT_FOUND;

  const modeRow = await client.execute({
    sql: "SELECT value_json FROM site_settings WHERE key = 'lore.mode' LIMIT 1",
    args: [],
  });
  let mode = "hidden";
  try {
    const parsed = JSON.parse(String(modeRow.rows[0]?.["value_json"] ?? '"hidden"'));
    if (typeof parsed === "string") mode = parsed;
  } catch {
    mode = "hidden";
  }

  const staff = input.actor?.role === "admin" || input.actor?.role === "curator";
  if (mode === "hidden" && !staff) return DENY_FORBIDDEN;
  if (mode === "teaser_gray_test" && !staff) return DENY_FORBIDDEN;

  const asset = await findAsset(client, "lore", input.universeId, input.fileName);
  if (!asset) return DENY_NOT_FOUND;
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

  if (row) {
    const lockEnabled = Number(row["spoiler_lock_enabled"]) === 1;
    const lastChapter = Number(row["last_chapter_index"]);
    const chapterIndex = asset.chapter_index === null ? null : Number(asset.chapter_index);
    if (lockEnabled && chapterIndex !== null && chapterIndex > lastChapter) {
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
