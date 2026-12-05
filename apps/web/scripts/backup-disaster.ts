#!/usr/bin/env node
import { mkdir, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { createDatabase } from "../../../packages/db/src/client";
import { R2StorageProvider, r2ConfigFromEnv } from "../src/server/storage";
import { writeEncryptedArtifact } from "../src/server/backup/archive";
import {
  backupDateKey,
  finalizeManifest,
  materializeCasPool,
  writeDisasterBundle,
  type BackupArtifact,
} from "../src/server/backup/bundle";

interface Args {
  databaseUrl: string;
  authToken: string | undefined;
  bundleDir: string;
  mediaDir: string;
  mediaSource: "r2" | "local";
  dateKey: string;
  recipient: string;
  artifactPath: string;
  casDir: string;
}

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf("--" + name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function readRecipient(): Promise<string> {
  const value = readArg("recipient") ?? process.env["AGE_PUBLIC_KEY"];
  if (!value || value.trim().length === 0) {
    throw new Error(
      "AGE_PUBLIC_KEY (or --recipient) is required: daily backups must be age-encrypted",
    );
  }
  const trimmed = value.trim();
  if (/^age1/i.test(trimmed)) return trimmed;
  const text = await readFile(resolve(trimmed), "utf8");
  for (const line of text.split(/\r?\n/)) {
    const candidate = line.trim();
    if (/^age1/i.test(candidate)) return candidate;
  }
  throw new Error("no age1 recipient found in " + trimmed);
}

async function resolveArgs(): Promise<Args> {
  const dateKey = readArg("date") ?? backupDateKey();
  const bundleDir = resolve(readArg("bundle-dir") ?? join(".local-backups", "bundles", dateKey));
  // Keep the artifact beside the date bundles; the workflow globs the same
  // bundles/ directory so the upload can never publish an empty artifact set.
  const artifactPath = resolve(
    readArg("artifact") ?? join(bundleDir, "..", `disaster-${dateKey}.tar.zst.age`),
  );
  const mediaSource = (readArg("media-source") ??
    (r2ConfigFromEnv() ? "r2" : "local")) as Args["mediaSource"];
  if (mediaSource !== "r2" && mediaSource !== "local") {
    throw new Error("--media-source must be r2 or local");
  }
  return {
    databaseUrl:
      readArg("database-url") ?? process.env["TURSO_DATABASE_URL"] ?? "file:.local-data/local.db",
    authToken: readArg("auth-token") ?? process.env["TURSO_AUTH_TOKEN"],
    bundleDir,
    mediaDir: resolve(readArg("media-dir") ?? join(".local-storage", "media")),
    mediaSource,
    dateKey,
    recipient: await readRecipient(),
    artifactPath,
    casDir: resolve(readArg("cas-dir") ?? join(bundleDir, "..", "cas")),
  };
}

async function main(): Promise<void> {
  const args = await resolveArgs();
  await mkdir(args.bundleDir, { recursive: true });
  const handle = await createDatabase({
    url: args.databaseUrl,
    ...(args.authToken ? { authToken: args.authToken } : {}),
  });
  const r2 = args.mediaSource === "r2" ? r2ConfigFromEnv() : null;
  if (args.mediaSource === "r2" && !r2) {
    throw new Error("--media-source r2 requires all R2_* environment variables");
  }
  const provider = r2 ? new R2StorageProvider(r2) : null;
  try {
    const written = await writeDisasterBundle({
      client: handle.client,
      bundleDir: args.bundleDir,
      dateKey: args.dateKey,
      ...(provider
        ? { mediaSource: { get: (key: string) => provider.getObject("media", key) } }
        : { mediaDir: args.mediaDir }),
    });
    const cas = await materializeCasPool({
      bundleDir: args.bundleDir,
      casDir: args.casDir,
      manifest: written.manifest,
      recipient: args.recipient,
    });
    const encrypted = await writeEncryptedArtifact({
      bundleDir: args.bundleDir,
      artifactPath: args.artifactPath,
      recipient: args.recipient,
    });
    const artifact: BackupArtifact = {
      name: basename(args.artifactPath),
      sha256: encrypted.sha256,
      bytes: encrypted.bytes,
      codec: "zstd",
      encrypted: true,
    };
    await finalizeManifest(join(args.bundleDir, "manifest.json"), artifact);
    console.log(
      JSON.stringify(
        {
          ok: true,
          dateKey: args.dateKey,
          bundleDir: args.bundleDir,
          mediaSource: args.mediaSource,
          tables: written.manifest.tables.length,
          media: written.manifest.media.length,
          artifact: artifact.name,
          artifactBytes: artifact.bytes,
          casDir: args.casDir,
          casObjects: cas.objects,
          casBytes: cas.bytes,
          sha256: artifact.sha256,
          codec: artifact.codec,
          encrypted: artifact.encrypted,
        },
        null,
        2,
      ),
    );
  } finally {
    handle.client.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
