import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Client } from "@libsql/client";

const BREAKPOINT = "--> statement-breakpoint";
export const MIGRATIONS_LEDGER = "__powlshaw_migrations";

// Resolve through dirname so Turbopack does not statically trace the migrations folder.
export const DEFAULT_MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), "migrations");

export function splitMigrationStatements(sql: string): string[] {
  return sql
    .split(BREAKPOINT)
    .map((chunk) =>
      chunk
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter((chunk) => chunk.length > 0);
}

async function ensureLedger(client: Client): Promise<void> {
  await client.execute(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_LEDGER} (filename TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)`,
  );
}

async function appliedMigrations(client: Client): Promise<Set<string>> {
  const rows = await client.execute(`SELECT filename FROM ${MIGRATIONS_LEDGER}`);
  return new Set(rows.rows.map((row) => String(row["filename"])));
}

/** Applies every sorted .sql migration once, tracked in __powlshaw_migrations. */
export async function migrate(client: Client, dir = DEFAULT_MIGRATIONS_DIR): Promise<string[]> {
  await ensureLedger(client);
  const done = await appliedMigrations(client);
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const applied: string[] = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = readFileSync(`${dir}/${file}`, "utf8");
    const statements = splitMigrationStatements(sql);
    const markApplied = {
      sql: `INSERT INTO ${MIGRATIONS_LEDGER} (filename, applied_at) VALUES (?, ?)`,
      args: [file, new Date().toISOString()],
    };
    if (/^-- powlshaw:atomic\r?\n/.test(sql)) {
      // Table rebuilds must commit together with their ledger entry.
      await client.batch([...statements, markApplied], "write");
    } else {
      // The bootstrap migrations include PRAGMAs that are only effective outside a transaction.
      for (const statement of statements) await client.execute(statement);
      await client.execute(markApplied);
    }
    applied.push(file);
  }
  // Migrations may toggle foreign_keys; always restore the production invariant.
  await client.execute("PRAGMA foreign_keys = ON");
  return applied;
}
