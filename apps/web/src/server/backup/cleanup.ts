import type { LibsqlClient } from "../../../../../packages/db/src/client";
import type { StorageProvider } from "../storage/types";
import { backupDateKey, type BackupGateResult, verifyDailyBackup } from "./bundle";

export interface CleanupResult {
  ok: boolean;
  gate: BackupGateResult;
  verifiedAt: string | null;
  deleted: Record<string, number>;
  batches: number;
}

export interface CleanupInput {
  client: LibsqlClient;
  provider: StorageProvider;
  now?: Date;
  batchSize?: number;
  /** Injectable for tests; defaults to 01 §R8 daily Beijing date. */
  dateKey?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BATCH_LOOPS = 200;

function isoFrom(now: Date, ageMs = 0): string {
  return new Date(now.getTime() - ageMs).toISOString();
}

async function deleteBatched(
  client: LibsqlClient,
  table: string,
  where: string,
  args: Array<string | number>,
  batchSize: number,
): Promise<{ deleted: number; batches: number }> {
  if (!/^[a-z_]+$/.test(table)) throw new Error(`unsafe cleanup table: ${table}`);
  let deleted = 0;
  let batches = 0;
  const sql = `DELETE FROM "${table}" WHERE rowid IN (SELECT rowid FROM "${table}" WHERE ${where} LIMIT ?)`;
  for (let index = 0; index < MAX_BATCH_LOOPS; index += 1) {
    const result = await client.execute({ sql, args: [...args, batchSize] });
    const affected = result.rowsAffected;
    deleted += affected;
    batches += 1;
    if (affected < batchSize) break;
  }
  return { deleted, batches };
}

async function pruneStagedMedia(
  client: LibsqlClient,
  provider: StorageProvider,
  cutoff: string,
  batchSize: number,
): Promise<{ deleted: number; batches: number; objectErrors: number }> {
  let deleted = 0;
  let batches = 0;
  let objectErrors = 0;
  for (let index = 0; index < MAX_BATCH_LOOPS; index += 1) {
    const pending = await client.execute({
      sql: "SELECT id, storage_key FROM media_assets WHERE status = 'staged' AND created_at < ? LIMIT ?",
      args: [cutoff, batchSize],
    });
    if (pending.rows.length === 0) break;
    const ids: string[] = [];
    for (const row of pending.rows) {
      const storageKey = String(row["storage_key"]);
      try {
        await provider.deleteObject("media", storageKey);
      } catch {
        objectErrors += 1;
      }
      ids.push(String(row["id"]));
    }
    const placeholders = ids.map(() => "?").join(", ");
    const result = await client.execute({
      sql: `DELETE FROM media_assets WHERE id IN (${placeholders})`,
      args: ids,
    });
    deleted += result.rowsAffected;
    batches += 1;
    if (pending.rows.length < batchSize) break;
  }
  return { deleted, batches, objectErrors };
}

/**
 * 01 §R8 — the cleanup job is only allowed to run after the day's disaster
 * backup has been independently verified from the backups bucket.
 */
export async function runCleanupExpired(input: CleanupInput): Promise<CleanupResult> {
  const now = input.now ?? new Date();
  const batchSize = input.batchSize ?? 500;
  const gate = await verifyDailyBackup({
    provider: input.provider,
    dateKey: input.dateKey ?? backupDateKey(now),
  });
  const empty: Record<string, number> = {};
  if (!gate.ok) {
    return { ok: false, gate, verifiedAt: null, deleted: empty, batches: 0 };
  }

  const verifiedAt = now.toISOString();
  await input.client.execute({
    sql: `INSERT INTO site_settings (key, value_json, updated_by_id, updated_at)
          VALUES ('backup.last_verified_at', ?, NULL, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    args: [JSON.stringify(verifiedAt), verifiedAt],
  });

  const deleted: Record<string, number> = {};
  let batches = 1;

  const sessions = await deleteBatched(
    input.client,
    "sessions",
    "expires_at < ?",
    [isoFrom(now)],
    batchSize,
  );
  deleted["sessions"] = sessions.deleted;
  batches += sessions.batches;

  const invites = await deleteBatched(
    input.client,
    "invite_codes",
    "used_count >= max_uses OR (expires_at IS NOT NULL AND expires_at < ?)",
    [isoFrom(now)],
    batchSize,
  );
  deleted["invite_codes"] = invites.deleted;
  batches += invites.batches;

  const reset = await input.client.execute({
    sql: "UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL WHERE reset_expires_at IS NOT NULL AND reset_expires_at < ?",
    args: [isoFrom(now)],
  });
  deleted["reset_tokens"] = reset.rowsAffected;

  const authLimits = await deleteBatched(
    input.client,
    "auth_rate_limits",
    "updated_at < ?",
    [isoFrom(now, DAY_MS)],
    batchSize,
  );
  deleted["auth_rate_limits"] = authLimits.deleted;
  batches += authLimits.batches;

  const actionLimits = await deleteBatched(
    input.client,
    "action_rate_limits",
    "expires_at < ?",
    [isoFrom(now)],
    batchSize,
  );
  deleted["action_rate_limits"] = actionLimits.deleted;
  batches += actionLimits.batches;

  const readOld = await deleteBatched(
    input.client,
    "notifications",
    "read_at IS NOT NULL AND read_at < ?",
    [isoFrom(now, 180 * DAY_MS)],
    batchSize,
  );
  deleted["notifications_read_180d"] = readOld.deleted;
  batches += readOld.batches;

  const perUserOld = await deleteBatched(
    input.client,
    "notifications",
    "rowid IN (SELECT rowid FROM (SELECT rowid, row_number() OVER (PARTITION BY recipient_user_id ORDER BY created_at ASC) AS rn FROM notifications WHERE read_at IS NOT NULL) WHERE rn > 1000)",
    [],
    batchSize,
  );
  deleted["notifications_read_cap"] = perUserOld.deleted;
  batches += perUserOld.batches;

  const unreadOld = await deleteBatched(
    input.client,
    "notifications",
    "read_at IS NULL AND created_at < ?",
    [isoFrom(now, 365 * DAY_MS)],
    batchSize,
  );
  deleted["notifications_unread_365d"] = unreadOld.deleted;
  batches += unreadOld.batches;

  const staged = await pruneStagedMedia(
    input.client,
    input.provider,
    isoFrom(now, 7 * DAY_MS),
    batchSize,
  );
  deleted["media_assets_staged"] = staged.deleted;
  deleted["media_objects_staged"] = staged.deleted - staged.objectErrors;
  batches += staged.batches;

  return { ok: true, gate, verifiedAt, deleted, batches };
}
