#!/usr/bin/env node
/**
 * repair-search-index — operator repair for the `search_documents` work projection.
 *
 * Usage (repository root):
 *   node --import ./scripts/ts-run.mjs apps/web/scripts/repair-search-index.ts \
 *     --url <libsql-url> [--dry-run] [--json]
 *
 * The target is mandatory: `--url` wins, otherwise `TURSO_DATABASE_URL` or
 * `POWLSHAW_DB_URL` is used. There is deliberately no fallback to the shared
 * local database or to a deployment default, so a forgotten flag can never
 * rewrite the wrong database.
 *
 * Repairs three kinds of `doc_type='work'` drift, all through the canonical
 * writers in `apps/web/src/server/search/documents.ts`:
 *   dead      a work document whose `works` row no longer exists
 *             → delete the document and its FTS row (`deleteSearchDocument`);
 *   missing   a `published`/`members_only` work with no work document
 *             → rebuild it (`rebuildWorkSearchDocument`);
 *   unpaired  a work document that lost its FTS row (a crash between the two
 *             writes) → rebuild the same canonical document.
 * A draft, pending or sealed work is never invented or removed: draft and
 * pending must not be searchable, and a sealed work indexes only its stage
 * alias (01 §R7), which the writer itself decides.
 *
 * Every work is repaired inside its own short write transaction, so a re-run
 * after an interruption converges. Exit codes: 0 = clean (or dry run),
 * 1 = drift remains after a real run / database error, 2 = usage error.
 */
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  createDatabase,
  type DatabaseHandle,
  type LibsqlClient,
} from "../../../packages/db/src/client.ts";
import { deleteSearchDocument, rebuildWorkSearchDocument } from "../src/server/search/documents.ts";

export interface WorkDocumentRef {
  readonly rowid: number;
  readonly entityId: string;
  readonly visibilityScope: string;
  readonly updatedAt: string;
}

export interface MissingWorkRef {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly visibility: string;
}

export interface SearchIndexSnapshot {
  readonly totalWorks: number;
  readonly indexableWorks: number;
  readonly workDocuments: number;
  readonly totalDocuments: number;
  readonly ftsRows: number;
  readonly deadWorkDocuments: number;
  readonly missingIndexableWorks: number;
  readonly workDocumentsWithoutFtsRow: number;
}

export interface SearchIndexDrift {
  readonly dead: readonly WorkDocumentRef[];
  readonly missing: readonly MissingWorkRef[];
  readonly unpaired: readonly WorkDocumentRef[];
}

export interface RepairCounters {
  readonly deletedDeadDocuments: number;
  readonly rebuiltMissingWorks: number;
  readonly rebuiltUnpairedDocuments: number;
}

export interface RepairSearchIndexReport {
  readonly database: string;
  readonly dryRun: boolean;
  readonly before: SearchIndexSnapshot;
  readonly drift: SearchIndexDrift;
  readonly repaired: RepairCounters;
  readonly after: SearchIndexSnapshot;
  readonly remaining: {
    readonly deadWorkDocuments: number;
    readonly missingIndexableWorks: number;
    readonly workDocumentsWithoutFtsRow: number;
  };
  /** True only when no work-document drift remains after the run. */
  readonly ok: boolean;
}

export interface RepairSearchIndexOptions {
  readonly dryRun?: boolean;
  readonly now?: Date;
}

/** Errors that mean "the operator asked for something impossible", exit code 2. */
export class SearchRepairUsageError extends Error {}

type WriteTransaction = Pick<LibsqlClient, "execute"> & {
  commit(): Promise<void>;
  rollback(): Promise<void>;
};

/** Same shape as `withWriteTransaction` in `server/auth/identity.ts`. */
async function withWriteTransaction<T>(
  client: LibsqlClient,
  work: (tx: WriteTransaction) => Promise<T>,
): Promise<T> {
  const tx = (await client.transaction("write")) as unknown as WriteTransaction;
  try {
    const value = await work(tx);
    await tx.commit();
    return value;
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  }
}

function numberValue(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

function textValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

async function countValue(
  client: LibsqlClient,
  sql: string,
  args: readonly (string | number)[] = [],
) {
  const result = await client.execute({ sql, args: [...args] });
  return numberValue(result.rows[0]?.["count"]);
}

async function readSnapshot(client: LibsqlClient): Promise<SearchIndexSnapshot> {
  const workSql = "FROM works w WHERE w.visibility IN ('published', 'members_only')";
  const totalWorks = await countValue(client, "SELECT COUNT(*) AS count FROM works");
  const indexableWorks = await countValue(client, `SELECT COUNT(*) AS count ${workSql}`);
  const workDocuments = await countValue(
    client,
    "SELECT COUNT(*) AS count FROM search_documents WHERE doc_type = 'work'",
  );
  const totalDocuments = await countValue(client, "SELECT COUNT(*) AS count FROM search_documents");
  const ftsRows = await countValue(client, "SELECT COUNT(*) AS count FROM search_documents_fts");
  const deadWorkDocuments = await countValue(
    client,
    `SELECT COUNT(*) AS count
       FROM search_documents sd
      WHERE sd.doc_type = 'work'
        AND NOT EXISTS (SELECT 1 FROM works w WHERE w.id = sd.entity_id)`,
  );
  const missingIndexableWorks = await countValue(
    client,
    `SELECT COUNT(*) AS count
       ${workSql}
       AND NOT EXISTS (
         SELECT 1 FROM search_documents sd
          WHERE sd.doc_type = 'work' AND sd.entity_id = w.id
       )`,
  );
  const workDocumentsWithoutFtsRow = await countValue(
    client,
    `SELECT COUNT(*) AS count
       FROM search_documents sd
       JOIN works w ON w.id = sd.entity_id
      WHERE sd.doc_type = 'work'
        AND NOT EXISTS (SELECT 1 FROM search_documents_fts f WHERE f.rowid = sd.rowid)`,
  );
  return {
    totalWorks,
    indexableWorks,
    workDocuments,
    totalDocuments,
    ftsRows,
    deadWorkDocuments,
    missingIndexableWorks,
    workDocumentsWithoutFtsRow,
  };
}

export async function collectWorkDocumentDrift(client: LibsqlClient): Promise<SearchIndexDrift> {
  const dead = await client.execute(
    `SELECT sd.rowid, sd.entity_id, sd.visibility_scope, sd.updated_at
       FROM search_documents sd
      WHERE sd.doc_type = 'work'
        AND NOT EXISTS (SELECT 1 FROM works w WHERE w.id = sd.entity_id)
      ORDER BY sd.rowid`,
  );
  const missing = await client.execute(
    `SELECT w.id, w.slug, w.title, w.visibility
       FROM works w
      WHERE w.visibility IN ('published', 'members_only')
        AND NOT EXISTS (
          SELECT 1 FROM search_documents sd
           WHERE sd.doc_type = 'work' AND sd.entity_id = w.id
        )
      ORDER BY w.created_at ASC, w.slug ASC`,
  );
  const unpaired = await client.execute(
    `SELECT sd.rowid, sd.entity_id, sd.visibility_scope, sd.updated_at
       FROM search_documents sd
       JOIN works w ON w.id = sd.entity_id
      WHERE sd.doc_type = 'work'
        AND NOT EXISTS (SELECT 1 FROM search_documents_fts f WHERE f.rowid = sd.rowid)
      ORDER BY sd.rowid`,
  );
  return {
    dead: dead.rows.map((row) => ({
      rowid: numberValue(row["rowid"]),
      entityId: textValue(row["entity_id"]),
      visibilityScope: textValue(row["visibility_scope"]),
      updatedAt: textValue(row["updated_at"]),
    })),
    missing: missing.rows.map((row) => ({
      id: textValue(row["id"]),
      slug: textValue(row["slug"]),
      title: textValue(row["title"]),
      visibility: textValue(row["visibility"]),
    })),
    unpaired: unpaired.rows.map((row) => ({
      rowid: numberValue(row["rowid"]),
      entityId: textValue(row["entity_id"]),
      visibilityScope: textValue(row["visibility_scope"]),
      updatedAt: textValue(row["updated_at"]),
    })),
  };
}

/**
 * Converges the work projection on an already-open database. Pure with respect
 * to process state: the CLI owns connecting and printing, the test owns the
 * synthetic database.
 */
export async function repairSearchIndex(
  client: LibsqlClient,
  database: string,
  options: RepairSearchIndexOptions = {},
): Promise<RepairSearchIndexReport> {
  const dryRun = options.dryRun ?? false;
  const nowIso = (options.now ?? new Date()).toISOString();
  const before = await readSnapshot(client);
  const drift = await collectWorkDocumentDrift(client);
  let deletedDeadDocuments = 0;
  let rebuiltMissingWorks = 0;
  let rebuiltUnpairedDocuments = 0;
  if (!dryRun) {
    for (const document of drift.dead) {
      await withWriteTransaction(client, (tx) =>
        deleteSearchDocument(tx, "work", document.entityId),
      );
      deletedDeadDocuments += 1;
    }
    for (const work of drift.missing) {
      await withWriteTransaction(client, (tx) => rebuildWorkSearchDocument(tx, work.id, nowIso));
      rebuiltMissingWorks += 1;
    }
    for (const document of drift.unpaired) {
      await withWriteTransaction(client, (tx) =>
        rebuildWorkSearchDocument(tx, document.entityId, nowIso),
      );
      rebuiltUnpairedDocuments += 1;
    }
  }
  const after = await readSnapshot(client);
  const remaining = {
    deadWorkDocuments: after.deadWorkDocuments,
    missingIndexableWorks: after.missingIndexableWorks,
    workDocumentsWithoutFtsRow: after.workDocumentsWithoutFtsRow,
  };
  return {
    database,
    dryRun,
    before,
    drift,
    repaired: { deletedDeadDocuments, rebuiltMissingWorks, rebuiltUnpairedDocuments },
    after,
    remaining,
    ok:
      remaining.deadWorkDocuments === 0 &&
      remaining.missingIndexableWorks === 0 &&
      remaining.workDocumentsWithoutFtsRow === 0,
  };
}

function readArg(name: string): string | undefined {
  const prefix = "--" + name + "=";
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline !== undefined) return inline.slice(prefix.length);
  const index = process.argv.indexOf("--" + name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

function resolveTarget(): { url: string; authToken?: string } {
  const explicit = readArg("url");
  const url = explicit ?? process.env["TURSO_DATABASE_URL"] ?? process.env["POWLSHAW_DB_URL"];
  if (url === undefined || url.trim() === "") {
    throw new SearchRepairUsageError(
      "missing database target: pass --url <libsql-url> or set TURSO_DATABASE_URL / POWLSHAW_DB_URL",
    );
  }
  const authToken = process.env["TURSO_AUTH_TOKEN"];
  return authToken === undefined || authToken === "" ? { url } : { url, authToken };
}

async function openTarget(): Promise<{ handle: DatabaseHandle; url: string }> {
  const config = resolveTarget();
  if (config.url.startsWith("file:")) {
    const path = config.url.slice("file:".length).split("?")[0] ?? "";
    if (path !== ":memory:" && path !== "" && !existsSync(path)) {
      throw new SearchRepairUsageError(`database file not found: ${path}`);
    }
  }
  const handle = await createDatabase(config);
  return { handle, url: handle.url };
}

function formatCounts(label: string, snapshot: SearchIndexSnapshot): string {
  return [
    `  ${label.padEnd(7)} works=${snapshot.totalWorks}`,
    `indexable=${snapshot.indexableWorks}`,
    `work_docs=${snapshot.workDocuments}`,
    `dead=${snapshot.deadWorkDocuments}`,
    `missing=${snapshot.missingIndexableWorks}`,
    `unpaired=${snapshot.workDocumentsWithoutFtsRow}`,
    `documents=${snapshot.totalDocuments}`,
    `fts=${snapshot.ftsRows}`,
  ].join(" ");
}

function printHuman(report: RepairSearchIndexReport): void {
  console.log(`search:repair — ${report.database}${report.dryRun ? " (dry run: no writes)" : ""}`);
  console.log(formatCounts("before", report.before));
  if (report.drift.dead.length > 0) {
    console.log(`  dead    ${report.drift.dead.length} document(s):`);
    for (const document of report.drift.dead) {
      console.log(
        `          - rowid ${document.rowid} ${document.entityId} [${document.visibilityScope}]`,
      );
    }
  }
  if (report.drift.missing.length > 0) {
    console.log(`  missing ${report.drift.missing.length} work(s):`);
    for (const work of report.drift.missing) {
      console.log(`          - ${work.slug} ${work.title} [${work.visibility}]`);
    }
  }
  if (report.drift.unpaired.length > 0) {
    console.log(`  unpaired ${report.drift.unpaired.length} document(s) without an FTS row:`);
    for (const document of report.drift.unpaired) {
      console.log(`          - rowid ${document.rowid} ${document.entityId}`);
    }
  }
  if (!report.dryRun) {
    console.log(
      `  repaired deleted_dead=${report.repaired.deletedDeadDocuments} ` +
        `rebuilt_missing=${report.repaired.rebuiltMissingWorks} ` +
        `rebuilt_unpaired=${report.repaired.rebuiltUnpairedDocuments}`,
    );
  }
  console.log(formatCounts("after", report.after));
  console.log(
    report.ok
      ? "  result  OK — no work-document drift remains"
      : `  result  DRIFT REMAINS dead=${report.remaining.deadWorkDocuments} ` +
          `missing=${report.remaining.missingIndexableWorks} ` +
          `unpaired=${report.remaining.workDocumentsWithoutFtsRow}`,
  );
}

async function main(): Promise<void> {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log(
      "usage: node --import ./scripts/ts-run.mjs apps/web/scripts/repair-search-index.ts " +
        "--url <libsql-url> [--dry-run] [--json]",
    );
    return;
  }
  const dryRun = process.argv.includes("--dry-run");
  const json = process.argv.includes("--json");
  let opened: { handle: DatabaseHandle; url: string } | undefined;
  try {
    opened = await openTarget();
    const schema = await opened.handle.client.execute(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'works'",
    );
    if (numberValue(schema.rows[0]?.["count"]) === 0) {
      throw new SearchRepairUsageError(`not a Powlshaw database (no works table): ${opened.url}`);
    }
    const report = await repairSearchIndex(opened.handle.client, opened.url, { dryRun });
    if (json) console.log(JSON.stringify(report, null, 2));
    else printHuman(report);
    // A dry run that finds drift is the point of the dry run, not a failure.
    if (!dryRun && !report.ok) process.exitCode = 1;
  } finally {
    if (opened !== undefined) await opened.handle.client.close();
  }
}

function isMainEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainEntryPoint()) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`search:repair — ${message}`);
    process.exitCode = error instanceof SearchRepairUsageError ? 2 : 1;
  });
}
