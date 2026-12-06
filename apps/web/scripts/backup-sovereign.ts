#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createDatabase } from "../../../packages/db/src/client";
import {
  backupDateKey,
  dumpDatabase,
  sanitizeSovereignDump,
  verifyDailyBackup,
  writeSovereignArchive,
} from "../src/server/backup/bundle";
import { LocalStorageProvider } from "../src/server/storage/local-storage";

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf("--" + name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const dateKey = readArg("date") ?? backupDateKey();
  const dest = resolve(readArg("dest") ?? join(".local-backups", "sovereign"));
  const backupRoot = join(dest, "backups");
  await mkdir(backupRoot, { recursive: true });

  const remote = readArg("remote") ?? process.env["SOVEREIGN_RCLONE_REMOTE"];
  const sourceDir = readArg("source-dir");
  const databaseUrl = readArg("database-url") ?? process.env["TURSO_DATABASE_URL"];
  if (!remote && !sourceDir && !databaseUrl) {
    throw new Error("provide --remote <rclone:path>, --source-dir <dir> or --database-url <url>");
  }

  const summary: Record<string, unknown> = { dateKey, dest };

  if (remote) {
    const result = spawnSync(
      "rclone",
      ["copy", remote, backupRoot, "--immutable", "--checksum", "--include", `*-${dateKey}*`],
      { stdio: "inherit" },
    );
    if (result.error || result.status !== 0) {
      throw new Error(`rclone copy failed: ${result.error?.message ?? result.status}`);
    }
  } else if (sourceDir) {
    const source = resolve(sourceDir);
    for (const name of await readdir(source)) {
      if (!name.includes(dateKey)) continue;
      await copyFile(join(source, name), join(backupRoot, name));
    }
  }

  if (remote || sourceDir) {
    const provider = new LocalStorageProvider(dest);
    const gate = await verifyDailyBackup({ provider, dateKey });
    summary["backup"] = {
      ok: gate.ok,
      reason: gate.reason,
      artifact: gate.artifactKey,
      manifest: gate.manifestKey,
    };
    if (!gate.ok) process.exitCode = 1;
  }

  if (databaseUrl) {
    const handle = await createDatabase({
      url: databaseUrl,
      ...(process.env["TURSO_AUTH_TOKEN"] ? { authToken: process.env["TURSO_AUTH_TOKEN"] } : {}),
    });
    try {
      const dump = await dumpDatabase(handle.client);
      const archive = sanitizeSovereignDump(dump, dateKey);
      const written = await writeSovereignArchive(archive, dest);
      summary["sovereign"] = {
        path: written.path,
        sha256: written.sha256,
        bytes: written.bytes,
        tables: archive.tables.length,
        rows: archive.tables.reduce((total, table) => total + table.rows.length, 0),
      };
    } finally {
      handle.client.close();
    }
  }

  console.log(JSON.stringify({ ok: process.exitCode !== 1, ...summary }, null, 2));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
