#!/usr/bin/env node
/**
 * Applies pending SQL migrations to the configured libSQL database.
 *
 * Usage:
 *   node --import ./scripts/ts-run.mjs apps/web/scripts/db-migrate.ts
 *   node --import ./scripts/ts-run.mjs apps/web/scripts/db-migrate.ts --url file:E:/tmp/replay.db
 *
 * Connection resolution matches the runtime: TURSO_DATABASE_URL, then
 * POWLSHAW_DB_URL, then the local .local-data/local.db file.
 *
 * Root package.json is contract-frozen (AGENTS §2.1), so this CLI is the
 * canonical `db:migrate` entry point until a main-window change adds an alias.
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createDatabase, resolveDatabaseConfig } from "../../../packages/db/src/client";
import { migrate } from "../../../packages/db/src/migrate";

export interface DbMigrateResult {
  url: string;
  applied: string[];
}

function readUrl(argv: string[]): string | undefined {
  const index = argv.indexOf("--url");
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error("--url requires a value");
  return value;
}

export async function runDbMigrateCli(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): Promise<DbMigrateResult> {
  const explicitUrl = readUrl(argv);
  const config = resolveDatabaseConfig(env);
  const url = explicitUrl ?? config.url;
  if (!url) throw new Error("no database URL: set TURSO_DATABASE_URL or pass --url");

  // A production process must never silently migrate a throwaway local file.
  if (!explicitUrl && env["NODE_ENV"] === "production" && url.startsWith("file:")) {
    throw new Error("refusing to migrate a file: database with NODE_ENV=production");
  }

  const handle = await createDatabase({
    url,
    ...(config.authToken ? { authToken: config.authToken } : {}),
  });
  try {
    const applied = await migrate(handle.client);
    return { url, applied };
  } finally {
    handle.client.close();
  }
}

const entry = process.argv[1];
const isMain = entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href;

if (isMain) {
  runDbMigrateCli()
    .then((result) => {
      process.stdout.write(
        JSON.stringify({ url: result.url, applied: result.applied, count: result.applied.length }) +
          "\n",
      );
    })
    .catch((error: unknown) => {
      process.stderr.write(
        `db-migrate failed: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    });
}
