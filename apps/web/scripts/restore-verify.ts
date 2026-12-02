#!/usr/bin/env node
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { restoreDisasterBundle } from "../src/server/backup/bundle";

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf("--" + name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const bundleDirArg = readArg("bundle-dir");
  if (!bundleDirArg) throw new Error("--bundle-dir is required");
  const bundleDir = resolve(bundleDirArg);
  const workDir = resolve(
    readArg("work-dir") ?? (await mkdtemp(join(tmpdir(), "powlshaw-restore-"))),
  );
  await mkdir(workDir, { recursive: true });
  const databaseUrl =
    readArg("database-url") ?? "file:" + join(workDir, "restore.db").replaceAll("\\", "/");
  const mediaDir = resolve(readArg("media-dir") ?? join(workDir, "media"));
  const report = await restoreDisasterBundle({
    bundleDir,
    databaseUrl,
    mediaDir,
    cleanMediaDir: process.argv.includes("--clean"),
  });
  console.log(JSON.stringify({ ...report, workDir, databaseUrl, mediaDir }, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
