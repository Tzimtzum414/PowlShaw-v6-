import type { LibsqlClient } from "../../../../../packages/db/src/client";
import type { SessionActor } from "../auth/session";
import type { UploadPurpose } from "./jobs";

export type UploadTargetDenial = "target_required" | "target_not_found" | "forbidden";
export type UploadTargetAuthorization = { ok: true } | { ok: false; reason: UploadTargetDenial };

async function workVisibility(client: LibsqlClient, workId: string): Promise<string | null> {
  const result = await client.execute({
    sql: "SELECT visibility FROM works WHERE id = ? LIMIT 1",
    args: [workId],
  });
  const row = result.rows[0];
  return row ? String(row["visibility"]) : null;
}

/** 04 §4 R4 / D71 — judges of an event containing the sealed work are conflicted. */
async function isJudgeOfWorkEvent(
  client: LibsqlClient,
  workId: string,
  userId: string,
): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 AS ok FROM event_submissions es
            JOIN event_judges ej ON ej.event_id = es.event_id
           WHERE es.work_id = ? AND ej.user_id = ?
           LIMIT 1`,
    args: [workId, userId],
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
/** 04 §4 R4 — the exact role matrix, re-checked at presign and at commit. */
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
      const visibility = await workVisibility(client, targetEntityId);
      if (visibility === null) return { ok: false, reason: "target_not_found" };
      const author = await isWorkAuthor(client, targetEntityId, actor.id);
      if (admin) {
        // 04 §4 R4 / D71: a contestant or judge admin never touches a sealed
        // work that is not theirs, even through the upload pipeline.
        if (visibility === "submitted_sealed" && !author) {
          if (await isJudgeOfWorkEvent(client, targetEntityId, actor.id)) {
            return { ok: false, reason: "forbidden" };
          }
        }
        return { ok: true };
      }
      return author ? { ok: true } : { ok: false, reason: "forbidden" };
    }
    case "reading_book": {
      const result = await client.execute({
        sql: "SELECT uploaded_by_id FROM reading_books WHERE id = ? LIMIT 1",
        args: [targetEntityId],
      });
      const row = result.rows[0];
      if (!row) return { ok: false, reason: "target_not_found" };
      // 07 §4 R2 — only an admin may upload a reading book, regardless of who
      // registered the book row.
      return admin ? { ok: true } : { ok: false, reason: "forbidden" };
    }
    case "reviews_xlsx": {
      const event = await client.execute({
        sql: "SELECT id FROM events WHERE id = ? LIMIT 1",
        args: [targetEntityId],
      });
      if (event.rows.length === 0) return { ok: false, reason: "target_not_found" };
      // 06 §4 R2 — only the editorial workbench (curator/admin) imports workbooks.
      if (admin || actor.role === "curator") return { ok: true };
      return { ok: false, reason: "forbidden" };
    }
  }
}
