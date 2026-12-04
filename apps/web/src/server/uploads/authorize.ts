import type { LibsqlClient } from "../../../../../packages/db/src/client";
import type { SessionActor } from "../auth/session";
import type { UploadPurpose } from "./jobs";

export type UploadTargetDenial = "target_required" | "target_not_found" | "forbidden";
export type UploadTargetAuthorization = { ok: true } | { ok: false; reason: UploadTargetDenial };

async function workExists(client: LibsqlClient, workId: string): Promise<boolean> {
  const result = await client.execute({
    sql: "SELECT id FROM works WHERE id = ? LIMIT 1",
    args: [workId],
  });
  return result.rows.length > 0;
}

async function isWorkAuthor(
  client: LibsqlClient,
  workId: string,
  userId: string,
): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 AS ok FROM work_authors wa
            JOIN authors a ON a.id = wa.author_id
           WHERE wa.work_id = ? AND a.claimed_by_user_id = ?
           LIMIT 1`,
    args: [workId, userId],
  });
  return result.rows.length > 0;
}

/**
 * 01 §4 R4 / P0-08 — a presigned upload may only target a row the actor is
 * allowed to write. Admins bypass ownership but never existence checks.
 */
export async function authorizeUploadTarget(
  client: LibsqlClient,
  actor: SessionActor,
  purpose: UploadPurpose,
  targetEntityId: string | null,
): Promise<UploadTargetAuthorization> {
  if (!targetEntityId) return { ok: false, reason: "target_required" };
  const admin = actor.role === "admin";

  switch (purpose) {
    case "work_docx":
    case "work_pdf":
    case "work_media": {
      if (!(await workExists(client, targetEntityId)))
        return { ok: false, reason: "target_not_found" };
      if (admin) return { ok: true };
      return (await isWorkAuthor(client, targetEntityId, actor.id))
        ? { ok: true }
        : { ok: false, reason: "forbidden" };
    }
    case "lore_media": {
      const result = await client.execute({
        sql: "SELECT edit_policy FROM lore_entries WHERE id = ? LIMIT 1",
        args: [targetEntityId],
      });
      const row = result.rows[0];
      if (!row) return { ok: false, reason: "target_not_found" };
      if (admin || actor.role === "curator") return { ok: true };
      return row["edit_policy"] === "all_members"
        ? { ok: true }
        : { ok: false, reason: "forbidden" };
    }
    case "reading_book": {
      const result = await client.execute({
        sql: "SELECT uploaded_by_id FROM reading_books WHERE id = ? LIMIT 1",
        args: [targetEntityId],
      });
      const row = result.rows[0];
      if (!row) return { ok: false, reason: "target_not_found" };
      if (admin) return { ok: true };
      return String(row["uploaded_by_id"]) === actor.id
        ? { ok: true }
        : { ok: false, reason: "forbidden" };
    }
    case "reviews_xlsx": {
      const event = await client.execute({
        sql: "SELECT id FROM events WHERE id = ? LIMIT 1",
        args: [targetEntityId],
      });
      if (event.rows.length === 0) return { ok: false, reason: "target_not_found" };
      if (admin || actor.role === "curator") return { ok: true };
      const judge = await client.execute({
        sql: "SELECT 1 AS ok FROM event_judges WHERE event_id = ? AND user_id = ? LIMIT 1",
        args: [targetEntityId, actor.id],
      });
      return judge.rows.length > 0 ? { ok: true } : { ok: false, reason: "forbidden" };
    }
  }
}
