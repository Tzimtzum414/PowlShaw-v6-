import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { TABLE_NAMES, type TableName } from "@powlshaw/contracts";
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import { createDatabase, migrate } from "../../../../../packages/db/src/index";
import { assertSafeKey, type StorageProvider } from "../storage/types";

export const BACKUP_FORMAT = "powlshaw-disaster-manifest";
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_HASH_ALGORITHM = "sha256";
export const BACKUP_ARTIFACT_MIME = "application/octet-stream";
export const MAX_CLEANUP_HASH_BYTES = 5 * 1024 * 1024;

const TABLE_SET = new Set<string>(TABLE_NAMES);

export interface TableDump {
  name: TableName;
  rows: Array<Record<string, unknown>>;
}

export interface DatabaseDump {
  formatVersion: number;
  capturedAt: string;
  tables: TableDump[];
}

export interface MediaEntry {
  storageKey: string;
  sha256: string;
  bytes: number;
  casKey: string;
}

export interface BackupArtifact {
  name: string;
  sha256: string;
  bytes: number;
  codec: "zstd" | "gzip" | "none";
  encrypted: boolean;
}

export interface DisasterManifest {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  dateKey: string;
  createdAt: string;
  databaseSha256: string;
  databaseBytes: number;
  tables: Array<{ name: string; rows: number }>;
  media: MediaEntry[];
  artifact: BackupArtifact | null;
}

export interface RestoreReport {
  ok: boolean;
  tables: Record<string, number>;
  expectedTables: number;
  fkViolations: number;
  mediaVerified: number;
  mediaFailed: string[];
  ftsAvailable: boolean;
  errors: string[];
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function casObjectKey(plainSha256: string, hmacKey: string): string {
  const digest = createHmac("sha256", hmacKey).update(plainSha256).digest("hex");
  return `cas/${digest}.age`;
}

/** 01 §R8 — daily backup names use Beijing calendar days. */
export function backupDateKey(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts.replaceAll("-", "");
}

function encodeValue(value: unknown): unknown {
  if (value instanceof Uint8Array) {
    return { __blob: Buffer.from(value).toString("base64") };
  }
  if (typeof value === "bigint") return { __bigint: value.toString() };
  return value;
}

function decodeValue(value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (typeof record["__blob"] === "string")
      return new Uint8Array(Buffer.from(record["__blob"], "base64"));
    if (typeof record["__bigint"] === "string") return BigInt(record["__bigint"]);
  }
  return value;
}

function quoteIdentifier(name: string): string {
  if (!/^[a-zA-Z0-9_]+$/.test(name)) throw new Error(`unsafe table name: ${name}`);
  return `"${name}"`;
}

export async function dumpDatabase(
  client: LibsqlClient,
  now: Date = new Date(),
): Promise<DatabaseDump> {
  const tables: TableDump[] = [];
  for (const name of TABLE_NAMES) {
    const result = await client.execute(`SELECT rowid AS __rowid, * FROM ${quoteIdentifier(name)}`);
    const rows = result.rows.map((row) => {
      const encoded: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) encoded[key] = encodeValue(value);
      return encoded;
    });
    tables.push({ name, rows });
  }
  return { formatVersion: BACKUP_FORMAT_VERSION, capturedAt: now.toISOString(), tables };
}

async function walkFiles(root: string): Promise<string[]> {
  const found: string[] = [];
  async function visit(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) found.push(path);
    }
  }
  await visit(root);
  return found.sort();
}

export async function collectMedia(
  mediaDir: string,
  hmacKey: string,
): Promise<{ entries: MediaEntry[]; files: Array<{ path: string; storageKey: string }> }> {
  const root = resolve(mediaDir);
  const files: Array<{ path: string; storageKey: string }> = [];
  const entries: MediaEntry[] = [];
  for (const path of await walkFiles(root)) {
    const storageKey = relative(root, path).split(sep).join("/");
    if (storageKey.length === 0) continue;
    assertSafeKey(storageKey);
    const bytes = new Uint8Array(await readFile(path));
    const sha256 = sha256Hex(bytes);
    files.push({ path, storageKey });
    entries.push({
      storageKey,
      sha256,
      bytes: bytes.byteLength,
      casKey: casObjectKey(sha256, hmacKey),
    });
  }
  return { entries, files };
}

export interface WriteBundleInput {
  client: LibsqlClient;
  bundleDir: string;
  mediaDir: string;
  dateKey?: string;
  now?: Date;
  casHmacKey?: string;
}

export interface WriteBundleResult {
  manifest: DisasterManifest;
  databasePath: string;
  manifestPath: string;
}

export function devCasHmacKey(): string {
  return process.env["BACKUP_CAS_HMAC_KEY"] ?? "powlshaw-local-backup-cas-key";
}

export async function writeDisasterBundle(input: WriteBundleInput): Promise<WriteBundleResult> {
  const now = input.now ?? new Date();
  const dateKey = input.dateKey ?? backupDateKey(now);
  const bundleDir = resolve(input.bundleDir);
  const manifestPath = join(bundleDir, "manifest.json");
  await mkdir(bundleDir, { recursive: true });

  const dump = await dumpDatabase(input.client, now);
  const databaseBytes = Buffer.from(JSON.stringify(dump));
  const databasePath = join(bundleDir, "database.json");
  await writeFile(databasePath, databaseBytes);
  const databaseSha256 = sha256Hex(new Uint8Array(databaseBytes));

  const { entries, files } = await collectMedia(
    input.mediaDir,
    input.casHmacKey ?? devCasHmacKey(),
  );
  const mediaRoot = join(bundleDir, "media");
  for (const file of files) {
    const target = join(mediaRoot, file.storageKey);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, new Uint8Array(await readFile(file.path)));
  }

  const manifest: DisasterManifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    dateKey,
    createdAt: now.toISOString(),
    databaseSha256,
    databaseBytes: databaseBytes.byteLength,
    tables: dump.tables.map((table) => ({ name: table.name, rows: table.rows.length })),
    media: entries,
    artifact: null,
  };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  return { manifest, databasePath, manifestPath };
}

export async function finalizeManifest(
  manifestPath: string,
  artifact: BackupArtifact,
): Promise<DisasterManifest> {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as DisasterManifest;
  manifest.artifact = artifact;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  return manifest;
}

export interface RestoreInput {
  bundleDir: string;
  databaseUrl: string;
  mediaDir: string;
  cleanMediaDir?: boolean;
}

/** Empty-database / empty-bucket drill used by restore-verify.ts and P1/P7 tests. */
export async function restoreDisasterBundle(input: RestoreInput): Promise<RestoreReport> {
  const bundleDir = resolve(input.bundleDir);
  const mediaDir = resolve(input.mediaDir);
  const errors: string[] = [];
  const manifest = JSON.parse(
    await readFile(join(bundleDir, "manifest.json"), "utf8"),
  ) as DisasterManifest;
  if (manifest.format !== BACKUP_FORMAT || manifest.formatVersion !== BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      tables: {},
      expectedTables: TABLE_NAMES.length,
      fkViolations: 0,
      mediaVerified: 0,
      mediaFailed: [],
      ftsAvailable: false,
      errors: ["unsupported manifest format"],
    };
  }
  const dump = JSON.parse(await readFile(join(bundleDir, "database.json"), "utf8")) as DatabaseDump;
  if (dump.tables.length !== TABLE_NAMES.length)
    errors.push(`table count mismatch: ${dump.tables.length}`);

  if (input.cleanMediaDir) await rm(mediaDir, { recursive: true, force: true });
  await mkdir(mediaDir, { recursive: true });

  const handle = await createDatabase({ url: input.databaseUrl });
  const client = handle.client;
  const counts: Record<string, number> = {};
  let fkViolations = 0;
  let ftsAvailable = false;
  try {
    await migrate(client);
    await client.execute("PRAGMA foreign_keys = OFF");
    for (const table of dump.tables) {
      if (!TABLE_SET.has(table.name)) {
        errors.push(`unknown table in dump: ${table.name}`);
        continue;
      }
      if (table.rows.length === 0) {
        counts[table.name] = 0;
        continue;
      }
      const first = table.rows[0] ?? {};
      const columns = Object.keys(first).filter((column) => column !== "__rowid");
      const isFts = table.name === "search_documents_fts";
      const columnSql = columns.map(quoteIdentifier).join(", ");
      const placeholders = columns.map(() => "?").join(", ");
      const sql = isFts
        ? `INSERT INTO ${quoteIdentifier(table.name)}(rowid, ${columnSql}) VALUES (?, ${placeholders})`
        : `INSERT INTO ${quoteIdentifier(table.name)}(${columnSql}) VALUES (${placeholders})`;
      for (const row of table.rows) {
        const args = columns.map((column) => decodeValue(row[column]) as string | number | null);
        if (isFts) args.unshift(Number(row["__rowid"] ?? 0));
        await client.execute({ sql, args });
      }
      counts[table.name] = table.rows.length;
    }
    await client.execute("PRAGMA foreign_keys = ON");
    const fk = await client.execute("PRAGMA foreign_key_check");
    fkViolations = fk.rows.length;
    if (fkViolations > 0) errors.push(`foreign_key_check returned ${fkViolations} rows`);

    for (const name of TABLE_NAMES) {
      const result = await client.execute(`SELECT count(*) AS c FROM ${quoteIdentifier(name)}`);
      const actual = Number(result.rows[0]?.["c"] ?? 0);
      if (actual !== counts[name])
        errors.push(`count mismatch for ${name}: ${actual} != ${counts[name]}`);
    }
    try {
      await client.execute(
        "SELECT count(*) FROM search_documents_fts WHERE search_documents_fts MATCH 'verification'",
      );
      ftsAvailable = true;
    } catch {
      ftsAvailable = false;
      errors.push("fts5 query failed");
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  } finally {
    client.close();
  }

  let mediaVerified = 0;
  const mediaFailed: string[] = [];
  for (const entry of manifest.media) {
    try {
      const bytes = new Uint8Array(await readFile(join(bundleDir, "media", entry.storageKey)));
      if (sha256Hex(bytes) !== entry.sha256) throw new Error("sha256 mismatch");
      const target = join(mediaDir, entry.storageKey);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
      mediaVerified += 1;
    } catch (error) {
      mediaFailed.push(
        `${entry.storageKey}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (mediaFailed.length > 0) errors.push(`${mediaFailed.length} media files failed verification`);

  return {
    ok: errors.length === 0,
    tables: counts,
    expectedTables: TABLE_NAMES.length,
    fkViolations,
    mediaVerified,
    mediaFailed,
    ftsAvailable,
    errors,
  };
}

export interface BackupGateResult {
  ok: boolean;
  reason: string;
  artifactKey: string;
  manifestKey: string;
  artifactSha256: string | null;
  manifest: DisasterManifest | null;
}

/** 01 §R8 — cleanup never trusts request claims; it re-reads the backups bucket itself. */
export async function verifyDailyBackup(input: {
  provider: StorageProvider;
  dateKey: string;
  maxHashBytes?: number;
}): Promise<BackupGateResult> {
  const artifactKey = `disaster-${input.dateKey}.tar.zst.age`;
  const fallbackKey = `disaster-${input.dateKey}.tar.gz`;
  const manifestKey = `manifest-${input.dateKey}.json`;
  const manifestHead = await input.provider.headObject("backups", manifestKey);
  if (!manifestHead || manifestHead.byteSize <= 0) {
    return {
      ok: false,
      reason: "manifest_missing",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest: null,
    };
  }
  const manifestBytes = await input.provider.getObject("backups", manifestKey);
  if (!manifestBytes) {
    return {
      ok: false,
      reason: "manifest_unreadable",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest: null,
    };
  }
  let manifest: DisasterManifest;
  try {
    manifest = JSON.parse(Buffer.from(manifestBytes).toString("utf8")) as DisasterManifest;
  } catch {
    return {
      ok: false,
      reason: "manifest_invalid_json",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest: null,
    };
  }
  if (manifest.format !== BACKUP_FORMAT || manifest.formatVersion !== BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      reason: "manifest_unsupported",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  if (manifest.tables.length !== TABLE_NAMES.length) {
    return {
      ok: false,
      reason: "manifest_table_count",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }

  const key =
    (manifest.artifact?.name ?? (await input.provider.headObject("backups", artifactKey)))
      ? artifactKey
      : fallbackKey;
  const head = await input.provider.headObject("backups", key);
  if (!head || head.byteSize <= 0) {
    return {
      ok: false,
      reason: "artifact_missing",
      artifactKey: key,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  const expectedSha = manifest.artifact?.sha256 ?? null;
  let actualSha: string | null = null;
  if (expectedSha && head.byteSize <= (input.maxHashBytes ?? MAX_CLEANUP_HASH_BYTES)) {
    const bytes = await input.provider.getObject("backups", key);
    if (!bytes) {
      return {
        ok: false,
        reason: "artifact_unreadable",
        artifactKey: key,
        manifestKey,
        artifactSha256: null,
        manifest,
      };
    }
    actualSha = sha256Hex(bytes);
    if (actualSha !== expectedSha) {
      return {
        ok: false,
        reason: "artifact_checksum_mismatch",
        artifactKey: key,
        manifestKey,
        artifactSha256: actualSha,
        manifest,
      };
    }
  }
  return {
    ok: true,
    reason: "verified",
    artifactKey: key,
    manifestKey,
    artifactSha256: actualSha ?? expectedSha,
    manifest,
  };
}

export async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}
