#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { backupDateKey, verifyDailyBackup } from "../src/server/backup/bundle";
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
  if (remote) {
    const result = spawnSync(
      "rclone",
      ["copy", remote, backupRoot, "--immutable", "--checksum", "--include", `*-${dateKey}*`],
      {
        stdio: "inherit",
      },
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
  } else {
    throw new Error("provide --remote <rclone:path> or --source-dir <dir>");
  }

  const provider = new LocalStorageProvider(dest);
  const gate = await verifyDailyBackup({ provider, dateKey });
  console.log(
    JSON.stringify(
      {
        ok: gate.ok,
        reason: gate.reason,
        dateKey,
        artifact: gate.artifactKey,
        manifest: gate.manifestKey,
      },
      null,
      2,
    ),
  );
  if (!gate.ok) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
