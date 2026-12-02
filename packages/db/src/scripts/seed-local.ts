/**
 * seed-local — idempotently seeds the local development database with the
 * minimum rows needed to boot the site (admin user, site settings, one work).
 * Run with: node packages/db/src/scripts/seed-local.ts
 */
import { randomBytes, scryptSync } from "node:crypto";
import { createClient } from "@libsql/client";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "../../../..");
const MIGRATIONS_DIR = join(HERE, "..", "migrations");
const BREAKPOINT = "--> statement-breakpoint";
const NOW = new Date().toISOString();

function splitStatements(sql: string): string[] {
  return sql
    .split(BREAKPOINT)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);
}

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${key.toString("base64")}`;
}

function databaseUrl(): string {
  const dir = process.env["POWLSHAW_LOCAL_DATA_DIR"] ?? join(REPO_ROOT, ".local-data");
  mkdirSync(dir, { recursive: true });
  return `file:${join(dir, "local.db").replace(/\\/g, "/")}`;
}

async function main(): Promise<void> {
  const url = process.env["POWLSHAW_DB_URL"] ?? databaseUrl();
  const client = createClient({ url });
  try {
    if (!existsSync(join(MIGRATIONS_DIR, "0000_wandering_human_fly.sql"))) {
      throw new Error("migrations are missing; run drizzle-kit generate first");
    }
    await client.execute(
      "CREATE TABLE IF NOT EXISTS __powlshaw_migrations (filename TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)",
    );
    const done = new Set(
      (await client.execute("SELECT filename FROM __powlshaw_migrations")).rows.map((row) =>
        String(row["filename"]),
      ),
    );
    for (const file of readdirSync(MIGRATIONS_DIR)
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      if (done.has(file)) continue;
      for (const statement of splitStatements(readFileSync(join(MIGRATIONS_DIR, file), "utf8"))) {
        await client.execute(statement);
      }
      await client.execute({
        sql: "INSERT INTO __powlshaw_migrations (filename, applied_at) VALUES (?, ?)",
        args: [file, NOW],
      });
    }

    const password = process.env["POWLSHAW_SEED_PASSWORD"] ?? "powlshaw-local-dev";
    await client.execute({
      sql: `INSERT INTO users (id, username, password_hash, role, status, is_active, created_at)
            VALUES (?, ?, ?, 'admin', 'active', 1, ?)
            ON CONFLICT(id) DO UPDATE SET role = 'admin', status = 'active', is_active = 1`,
      args: ["seed-admin", "admin", hashPassword(password), NOW],
    });
    await client.execute({
      sql: `INSERT INTO authors (id, slug, display_name, bio_markdown, created_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name`,
      args: ["seed-author", "seed-author", "种子作者", "本地开发用作者。", NOW],
    });
    await client.execute({
      sql: `INSERT INTO works (id, slug, title, subtitle_hook, content_html, visibility, allow_robots_index, initial_published_at, content_updated_at, created_at)
            VALUES (?, ?, ?, ?, ?, 'published', 0, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET title = excluded.title`,
      args: [
        "seed-work",
        "seed-work",
        "破晓：种子作品",
        "用于本地路由与检索冒烟。",
        "<p>破晓之前，长夜未尽。</p>",
        NOW,
        NOW,
        NOW,
      ],
    });
    const settings: Array<[string, string]> = [
      ["lore.mode", JSON.stringify("hidden")],
      ["prologue.epigraph_pool", JSON.stringify(["长夜将尽，破晓未至。"])],
      ["home.featured_event_id", "null"],
      ["site.copy_overrides", "{}"],
      ["backup.last_verified_at", "null"],
      ["cache.pending_tags", "[]"],
    ];
    for (const [key, value] of settings) {
      await client.execute({
        sql: `INSERT INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)
              ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        args: [key, value, NOW],
      });
    }
    console.log(`seed-local — seeded ${url} (admin/password: ${password})`);
  } finally {
    client.close();
  }
}

await main();
