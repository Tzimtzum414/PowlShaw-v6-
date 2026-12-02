#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { createDatabase } from "../../../packages/db/src/client";
import {
  backupDateKey,
  finalizeManifest,
  writeDisasterBundle,
  type BackupArtifact,
} from "../src/server/backup/bundle";

interface Args {
  databaseUrl: string;
  authToken: string | undefined;
  bundleDir: string;
  mediaDir: string;
  dateKey: string;
}

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf("--" + name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

function resolveArgs(): Args {
  const dateKey = readArg("date") ?? backupDateKey();
  return {
    databaseUrl:
      readArg("database-url") ?? process.env["TURSO_DATABASE_URL"] ?? "file:.local-data/local.db",
    authToken: readArg("auth-token") ?? process.env["TURSO_AUTH_TOKEN"],
    bundleDir: resolve(readArg("bundle-dir") ?? join(".local-backups", "bundles", dateKey)),
    mediaDir: resolve(readArg("media-dir") ?? join(".local-storage", "media")),
    dateKey,
  };
}

function run(command: string, args: string[], cwd?: string): number {
  const result = spawnSync(command, args, { stdio: "inherit", ...(cwd ? { cwd } : {}) });
  if (result.error) return -1;
  return result.status ?? -1;
}

function has(command: string): boolean {
  const result = spawnSync(command, ["--version"], { stdio: "ignore" });
  return !result.error && result.status === 0;
}

async function sha256File(path: string): Promise<{ sha256: string; bytes: number }> {
  const bytes = new Uint8Array(await readFile(path));
  return { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.byteLength };
}

async function main(): Promise<void> {
  const args = resolveArgs();
  await mkdir(args.bundleDir, { recursive: true });
  const handle = await createDatabase({
    url: args.databaseUrl,
    ...(args.authToken ? { authToken: args.authToken } : {}),
  });
  const written = await writeDisasterBundle({
    client: handle.client,
    bundleDir: args.bundleDir,
    mediaDir: args.mediaDir,
    dateKey: args.dateKey,
  });
  handle.client.close();

  const parent = resolve(args.bundleDir, "..");
  const bundleName = basename(args.bundleDir);
  const gzName = `disaster-${args.dateKey}.tar.gz`;
  const gzPath = join(parent, gzName);
  const tarStatus = run("tar", ["-czf", gzName, bundleName], parent);
  if (tarStatus !== 0) throw new Error(`tar failed with status ${tarStatus}`);

  const ageKey = process.env["AGE_PUBLIC_KEY"];
  let artifactPath = gzPath;
  let codec: BackupArtifact["codec"] = "gzip";
  let encrypted = false;
  const temporary: string[] = [];
  try {
    if (ageKey) {
      if (!has("age")) throw new Error("AGE_PUBLIC_KEY is set but the age binary is missing");
      let sourceName = gzName;
      if (has("zstd")) {
        const zstName = `disaster-${args.dateKey}.tar.zst`;
        temporary.push(join(parent, zstName));
        if (run("zstd", ["-19", "-f", "-o", zstName, gzName], parent) !== 0)
          throw new Error("zstd compression failed");
        sourceName = zstName;
        codec = "zstd";
      }
      const ageName = `disaster-${args.dateKey}.tar.${codec === "zstd" ? "zst" : "gz"}.age`;
      const agePath = join(parent, ageName);
      temporary.push(agePath);
      if (run("age", ["-r", ageKey, "-o", ageName, sourceName], parent) !== 0)
        throw new Error("age encryption failed");
      artifactPath = agePath;
      encrypted = true;
    }

    const digest = await sha256File(artifactPath);
    const artifact: BackupArtifact = {
      name: artifactPath.split(/[\\/]/).pop() ?? `disaster-${args.dateKey}.tar.gz`,
      sha256: digest.sha256,
      bytes: digest.bytes,
      codec,
      encrypted,
    };
    await finalizeManifest(join(args.bundleDir, "manifest.json"), artifact);
    const info = await stat(artifactPath);
    console.log(
      JSON.stringify(
        {
          ok: true,
          dateKey: args.dateKey,
          bundleDir: args.bundleDir,
          tables: written.manifest.tables.length,
          media: written.manifest.media.length,
          artifact: artifact.name,
          artifactBytes: info.size,
          sha256: artifact.sha256,
          codec,
          encrypted,
        },
        null,
        2,
      ),
    );
  } finally {
    for (const path of [gzPath, ...temporary]) {
      if (path !== artifactPath) await rm(path, { force: true });
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
