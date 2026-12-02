/**
 * db-fk-check — rebuilds a throwaway database from migrations/*.sql and asserts
 * the P1 schema invariants (50 TABLE_NAMES, FTS5 virtual table, FK integrity).
 * Run with: node scripts/db-fk-check.mjs [--url <libsql-url>] [--keep]
 */
import { createClient } from "@libsql/client";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const EXPECTED_TABLES = [
  "action_rate_limits",
  "askbox_items",
  "askbox_mutes",
  "auth_rate_limits",
  "authors",
  "bulletins",
  "comments",
  "event_judges",
  "event_match_groups",
  "event_match_votes",
  "event_participations",
  "event_submissions",
  "event_tracks",
  "events",
  "invite_codes",
  "legacy_redirects",
  "lore_entries",
  "lore_revisions",
  "lore_universes",
  "margin_bubble_reactions",
  "margin_bubble_replies",
  "margin_bubbles",
  "media_assets",
  "notifications",
  "pen_name_claims",
  "reading_books",
  "reading_chapters",
  "reading_enrollments",
  "reading_essays",
  "review_citations",
  "review_postscripts",
  "review_seconds",
  "reviews",
  "rule_snapshots",
  "salon_posts",
  "salon_replies",
  "search_documents",
  "search_documents_fts",
  "sessions",
  "site_settings",
  "upload_jobs",
  "users",
  "work_authors",
  "work_chapters",
  "work_drafts",
  "work_lore_links",
  "work_marks",
  "work_relations",
  "work_revisions",
  "works",
] as const;

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const BREAKPOINT = "--> statement-breakpoint";

interface CheckReport {
  tables: string[];
  foreignKeyViolations: number;
  integrity: string;
}

function splitStatements(sql: string): string[] {
  return sql
    .split(BREAKPOINT)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);
}

export async function applyMigrations(url: string, dir = MIGRATIONS_DIR): Promise<string[]> {
  const client = createClient({ url });
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    for (const statement of splitStatements(readFileSync(join(dir, file), "utf8"))) {
      await client.execute(statement);
    }
  }
  await client.execute("PRAGMA foreign_keys = ON");
  client.close();
  return files;
}

export async function checkDatabase(url: string): Promise<CheckReport> {
  const client = createClient({ url });
  try {
    const fk = await client.execute("PRAGMA foreign_keys");
    if (Number(fk.rows[0]?.["foreign_keys"]) !== 1) {
      throw new Error("PRAGMA foreign_keys is not enabled");
    }
    const tablesResult = await client.execute(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'search_documents_fts_%' AND name NOT LIKE '__powlshaw_%' ORDER BY name",
    );
    const tables = tablesResult.rows.map((row) => String(row["name"]));
    const missing = EXPECTED_TABLES.filter((name) => !tables.includes(name));
    const extra = tables.filter((name) => !(EXPECTED_TABLES as readonly string[]).includes(name));
    if (missing.length > 0 || extra.length > 0) {
      throw new Error(`table mismatch missing=[${missing.join(",")}] extra=[${extra.join(",")}]`);
    }
    const violations = await client.execute("PRAGMA foreign_key_check");
    const integrity = await client.execute("PRAGMA integrity_check");
    const integrityValue = String(integrity.rows[0]?.["integrity_check"] ?? "");
    if (violations.rows.length > 0) {
      throw new Error(`PRAGMA foreign_key_check returned ${violations.rows.length} row(s)`);
    }
    if (integrityValue !== "ok") {
      throw new Error(`PRAGMA integrity_check returned ${integrityValue}`);
    }
    return { tables, foreignKeyViolations: violations.rows.length, integrity: integrityValue };
  } finally {
    client.close();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const urlIndex = args.indexOf("--url");
  const explicitUrl = urlIndex >= 0 ? args[urlIndex + 1] : undefined;
  const keep = args.includes("--keep");
  const dir = mkdtempSync(join(tmpdir(), "powlshaw-fk-"));
  const url = explicitUrl ?? `file:${join(dir, "check.db").replace(/\\/g, "/")}`;
  try {
    if (!explicitUrl) {
      const files = await applyMigrations(url);
      console.log(`db:fk-check — applied ${files.length} migration file(s)`);
    }
    const report = await checkDatabase(url);
    console.log(
      `db:fk-check — ${report.tables.length} tables, FTS5 ok, ${report.foreignKeyViolations} FK violation(s), integrity ${report.integrity}`,
    );
  } finally {
    if (!explicitUrl && !keep) {
      // libsql may hold the Windows file handle for a tick after close().
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch {
        console.warn(`db:fk-check — could not remove temp dir ${dir} (ignored)`);
      }
    }
    if (keep) {
      console.log(`db:fk-check — kept database at ${url}`);
    }
  }
}

await main();
