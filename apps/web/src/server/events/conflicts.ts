import type { LibsqlClient } from "../db/index.ts";

type Executor = Pick<LibsqlClient, "execute">;

// Direct event and parent only. These are internal SQL fragments; IDs are bound below.
const EVENT_SCOPE = `SELECT id, parent_event_id FROM events WHERE id = ?`;
const WORK_SCOPE = `SELECT e.id, e.parent_event_id FROM event_submissions es
                     JOIN events e ON e.id = es.event_id WHERE es.work_id = ?`;

function engagedUsers(scope: typeof EVENT_SCOPE | typeof WORK_SCOPE): string {
  return `WITH scope(event_id, parent_id) AS (${scope}), event_ids(id) AS (
            SELECT event_id FROM scope UNION SELECT parent_id FROM scope WHERE parent_id IS NOT NULL
          ), engaged(user_id) AS (
            -- Alias-less event_judges rows (the review_seconds FK sentinel written
            -- by reviewers/seconders) count on purpose: taking part is engagement.
            SELECT ej.user_id FROM event_judges ej WHERE ej.event_id IN (SELECT id FROM event_ids)
            UNION ALL
            SELECT a.claimed_by_user_id FROM event_submissions es
              JOIN work_authors wa ON wa.work_id = es.work_id
              JOIN authors a ON a.id = wa.author_id
             WHERE es.event_id IN (SELECT id FROM event_ids)
               AND es.advancement_status <> 'withdrawn'
            UNION ALL
            SELECT r.reviewer_user_id FROM reviews r
             WHERE r.event_id IN (SELECT id FROM event_ids) AND r.deleted_at IS NULL
          )`;
}

export async function isAdminEngagedWithEvent(
  tx: Executor,
  eventId: string,
  userId: string,
): Promise<boolean> {
  const result = await tx.execute({
    sql: `${engagedUsers(EVENT_SCOPE)} SELECT 1 FROM engaged WHERE user_id = ? LIMIT 1`,
    args: [eventId, userId],
  });
  return result.rows.length > 0;
}

export async function isAdminEngagedWithWork(
  tx: Executor,
  workId: string,
  userId: string,
): Promise<boolean> {
  const result = await tx.execute({
    sql: `${engagedUsers(WORK_SCOPE)} SELECT 1 FROM engaged WHERE user_id = ? LIMIT 1`,
    args: [workId, userId],
  });
  return result.rows.length > 0;
}

export async function hasNeutralTrustee(tx: Executor, eventId: string): Promise<boolean> {
  const result = await tx.execute({
    sql: `${engagedUsers(EVENT_SCOPE)}
          SELECT 1 FROM users u
           WHERE u.role IN ('curator', 'admin') AND u.status = 'active' AND u.is_active = 1
             AND NOT EXISTS (SELECT 1 FROM engaged WHERE user_id = u.id)
           LIMIT 1`,
    args: [eventId],
  });
  return result.rows.length > 0;
}
