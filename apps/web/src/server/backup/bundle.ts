import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { TABLE_NAMES, type TableName } from "@powlshaw/contracts";
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import { createDatabase, migrate } from "../../../../../packages/db/src/index";
import { assertSafeKey, type StorageProvider } from "../storage/types";
import { ageDecrypt, ageEncrypt } from "./crypto";

export const BACKUP_FORMAT = "powlshaw-disaster-manifest";
export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_HASH_ALGORITHM = "sha256";
export const BACKUP_ARTIFACT_MIME = "application/octet-stream";
const CAS_KEY_PREFIX = "cas/";
const CAS_FILE_PATTERN = /^[0-9a-f]{64}\.age$/u;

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
  return `${CAS_KEY_PREFIX}${digest}.age`;
}

/** Rejects manifest CAS keys that are not exactly cas/<64 hex>.age. */
export function casFileName(casKey: string): string {
  const safe = assertSafeKey(casKey);
  if (!safe.startsWith(CAS_KEY_PREFIX)) throw new Error(`unsafe CAS key: ${casKey}`);
  const fileName = basename(safe);
  if (safe !== `${CAS_KEY_PREFIX}${fileName}` || !CAS_FILE_PATTERN.test(fileName)) {
    throw new Error(`unsafe CAS key: ${casKey}`);
  }
  return fileName;
}

/** Resolves a restore target below mediaDir and refuses path traversal. */
export function resolveRestoreMediaTarget(mediaDir: string, storageKey: string): string {
  const safe = assertSafeKey(storageKey);
  const root = resolve(mediaDir);
  const target = resolve(root, safe);
  if (target === root || !target.startsWith(root + sep)) {
    throw new Error(`unsafe media storage key: ${storageKey}`);
  }
  return target;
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
  // One read snapshot for all 50 tables, so FK-linked rows cannot be torn
  // between two table reads while uploads are landing.
  const tx = await client.transaction("read");
  const tables: TableDump[] = [];
  try {
    for (const name of TABLE_NAMES) {
      const result = await tx.execute(`SELECT rowid AS __rowid, * FROM ${quoteIdentifier(name)}`);
      const rows = result.rows.map((row) => {
        const encoded: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(row)) encoded[key] = encodeValue(value);
        return encoded;
      });
      tables.push({ name, rows });
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback().catch(() => undefined);
    throw error;
  }
  return { formatVersion: BACKUP_FORMAT_VERSION, capturedAt: now.toISOString(), tables };
}

export const SOVEREIGN_FORMAT = "powlshaw-sovereign-archive";
export const SOVEREIGN_FORMAT_VERSION = 1;

/** Sessions never enter the cultural archive. */
export const SOVEREIGN_STRIPPED_TABLES: readonly TableName[] = Object.freeze(["sessions"]);

/** Identity and ballot columns stripped from the sovereignty archive (`01 §4 R8`). */
export const SOVEREIGN_STRIPPED_COLUMNS: Readonly<Partial<Record<TableName, readonly string[]>>> =
  Object.freeze({
    users: Object.freeze(["password_hash"]),
    authors: Object.freeze(["claimed_by_user_id"]),
    reviews: Object.freeze(["reviewer_user_id"]),
    event_match_votes: Object.freeze(["voter_user_id"]),
  });

export interface SovereignArchive {
  format: typeof SOVEREIGN_FORMAT;
  formatVersion: number;
  dateKey: string;
  capturedAt: string;
  tables: TableDump[];
}

/**
 * 01 §4 R8 — low-frequency cultural archive: drops sessions, private-drawer
 * media rows and the identity columns that must never leave the vault.
 */
export function sanitizeSovereignDump(dump: DatabaseDump, dateKey: string): SovereignArchive {
  const strippedTables = new Set<string>(SOVEREIGN_STRIPPED_TABLES);
  const tables: TableDump[] = [];
  for (const table of dump.tables) {
    if (strippedTables.has(table.name)) continue;
    let rows = table.rows;
    if (table.name === "media_assets") {
      rows = rows.filter((row) => row["owner_type"] !== "private_drawer");
    }
    const removed = SOVEREIGN_STRIPPED_COLUMNS[table.name];
    if (removed && removed.length > 0) {
      rows = rows.map((row) => {
        const copy = { ...row };
        for (const column of removed) delete copy[column];
        return copy;
      });
    }
    tables.push({ name: table.name, rows });
  }
  return {
    format: SOVEREIGN_FORMAT,
    formatVersion: SOVEREIGN_FORMAT_VERSION,
    dateKey,
    capturedAt: dump.capturedAt,
    tables,
  };
}

/** Writes sovereign-<dateKey>.json and returns its digest for the operator log. */
export async function writeSovereignArchive(
  archive: SovereignArchive,
  destDir: string,
): Promise<{ path: string; sha256: string; bytes: number }> {
  const dir = resolve(destDir);
  await mkdir(dir, { recursive: true });
  const bytes = Buffer.from(JSON.stringify(archive), "utf8");
  const path = join(dir, `sovereign-${archive.dateKey}.json`);
  await writeFile(path, bytes);
  return { path, sha256: sha256Hex(bytes), bytes: bytes.byteLength };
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

/** Object source used by the daily job: production must read the R2 media bucket. */
export interface MediaSource {
  get(storageKey: string): Promise<Uint8Array | null>;
}

export interface WriteBundleInput {
  client: LibsqlClient;
  bundleDir: string;
  /** Local development fallback. Ignored when mediaSource is provided. */
  mediaDir?: string;
  /** Authoritative source for the DB snapshot's media_assets rows. */
  mediaSource?: MediaSource;
  dateKey?: string;
  now?: Date;
  casHmacKey?: string;
}

interface ExpectedMedia {
  storageKey: string;
  sha256: string;
  bytes: number;
}

/**
 * 01 §R8 — the backup must read exactly the media rows the database snapshot
 * references. A missing object is a backup failure, never an empty media set.
 */
function expectedMediaFromDump(dump: DatabaseDump): ExpectedMedia[] {
  const rows = dump.tables.find((table) => table.name === "media_assets")?.rows ?? [];
  const expected = new Map<string, ExpectedMedia>();
  for (const row of rows) {
    const rawKey = row["storage_key"];
    if (typeof rawKey !== "string" || rawKey.length === 0) continue;
    if (String(row["status"] ?? "active") === "deleted") continue;
    const storageKey = assertSafeKey(rawKey);
    const sha256 = String(row["sha256"] ?? "");
    const bytes = Number(row["byte_size"] ?? 0);
    if (!/^[0-9a-f]{64}$/u.test(sha256) || !Number.isSafeInteger(bytes) || bytes <= 0) {
      throw new Error(`media_assets row for ${storageKey} has no verifiable checksum`);
    }
    const prior = expected.get(storageKey);
    if (prior && (prior.sha256 !== sha256 || prior.bytes !== bytes)) {
      throw new Error(`conflicting media_assets rows for ${storageKey}`);
    }
    if (!prior) expected.set(storageKey, { storageKey, sha256, bytes });
  }
  return [...expected.values()];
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

  const hmacKey = input.casHmacKey ?? devCasHmacKey();
  const mediaRoot = join(bundleDir, "media");
  let entries: MediaEntry[];
  if (input.mediaSource) {
    entries = [];
    const missing: string[] = [];
    for (const item of expectedMediaFromDump(dump)) {
      const bytes = await input.mediaSource.get(item.storageKey);
      if (!bytes) {
        missing.push(item.storageKey);
        continue;
      }
      if (bytes.byteLength !== item.bytes || sha256Hex(bytes) !== item.sha256) {
        throw new Error(`media checksum mismatch for ${item.storageKey}`);
      }
      const target = join(mediaRoot, item.storageKey);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes);
      entries.push({
        storageKey: item.storageKey,
        sha256: item.sha256,
        bytes: item.bytes,
        casKey: casObjectKey(item.sha256, hmacKey),
      });
    }
    if (missing.length > 0) {
      throw new Error(
        `media objects missing from backup source (${missing.length}): ${missing.slice(0, 5).join(", ")}`,
      );
    }
  } else {
    if (!input.mediaDir) {
      throw new Error("writeDisasterBundle requires mediaDir or mediaSource");
    }
    const collected = await collectMedia(input.mediaDir, hmacKey);
    entries = collected.entries;
    for (const file of collected.files) {
      const target = join(mediaRoot, file.storageKey);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, new Uint8Array(await readFile(file.path)));
    }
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

export interface MaterializeCasInput {
  bundleDir: string;
  casDir: string;
  manifest: DisasterManifest;
  recipient: string;
}

/**
 * 01 §R8 — the recoverable media pool is the encrypted CAS objects, not the
 * plaintext copies used to build the artifact. Each unique casKey is sealed
 * once so restore never needs the plaintext bundle on disk.
 */
export async function materializeCasPool(
  input: MaterializeCasInput,
): Promise<{ objects: number; bytes: number }> {
  const bundleDir = resolve(input.bundleDir);
  const casDir = resolve(input.casDir);
  await mkdir(casDir, { recursive: true });
  const sources = new Map<string, { storageKey: string; sha256: string; bytes: number }>();
  for (const entry of input.manifest.media) {
    const fileName = casFileName(entry.casKey);
    const existing = sources.get(fileName);
    if (existing && existing.sha256 !== entry.sha256) {
      throw new Error(`CAS key collision for ${entry.casKey}`);
    }
    if (!existing) {
      sources.set(fileName, {
        storageKey: assertSafeKey(entry.storageKey),
        sha256: entry.sha256,
        bytes: entry.bytes,
      });
    }
  }
  let bytesTotal = 0;
  for (const [fileName, source] of sources) {
    const target = join(casDir, fileName);
    // Content-addressed and immutable: an object already in the pool is the
    // same plaintext, so the daily job never re-encrypts the whole corpus.
    try {
      const existing = await stat(target);
      if (existing.isFile() && existing.size > 0) {
        bytesTotal += existing.size;
        continue;
      }
    } catch {
      // Missing or unreadable: seal a fresh object below.
    }
    const plaintext = new Uint8Array(
      await readFile(join(bundleDir, "media", assertSafeKey(source.storageKey))),
    );
    if (plaintext.byteLength !== source.bytes || sha256Hex(plaintext) !== source.sha256) {
      throw new Error(`media checksum mismatch while sealing ${source.storageKey}`);
    }
    const sealed = ageEncrypt(plaintext, input.recipient);
    await writeFile(target, sealed);
    bytesTotal += sealed.byteLength;
  }
  return { objects: sources.size, bytes: bytesTotal };
}

export interface RestoreInput {
  bundleDir: string;
  databaseUrl: string;
  mediaDir: string;
  cleanMediaDir?: boolean;
  /** Directory of cas/<digest>.age objects; when set, restore never reads plaintext media. */
  casDir?: string;
  /** age identity used to decrypt casDir objects. */
  identity?: string;
}

/** Empty-database / empty-bucket drill used by restore-verify.ts and P1/P7 tests. */
export async function restoreDisasterBundle(input: RestoreInput): Promise<RestoreReport> {
  const bundleDir = resolve(input.bundleDir);
  const mediaDir = resolve(input.mediaDir);
  const casDir = input.casDir ? resolve(input.casDir) : null;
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
  const databaseBytes = new Uint8Array(await readFile(join(bundleDir, "database.json")));
  if (
    manifest.databaseBytes !== databaseBytes.byteLength ||
    sha256Hex(databaseBytes) !== manifest.databaseSha256
  ) {
    return {
      ok: false,
      tables: {},
      expectedTables: TABLE_NAMES.length,
      fkViolations: 0,
      mediaVerified: 0,
      mediaFailed: [],
      ftsAvailable: false,
      errors: ["database dump checksum mismatch"],
    };
  }
  const dump = JSON.parse(Buffer.from(databaseBytes).toString("utf8")) as DatabaseDump;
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
    // 01 R8 — every live media reference must resolve to a bundled object
    // with the recorded SHA-256, not merely to a file that happens to exist.
    const referenced = await client.execute(
      "SELECT storage_key, sha256 FROM media_assets WHERE status = 'active'",
    );
    const bundled = new Map(manifest.media.map((entry) => [entry.storageKey, entry.sha256]));
    for (const row of referenced.rows) {
      const key = String(row["storage_key"]);
      const expected = bundled.get(key);
      if (!expected) {
        errors.push(`referenced media missing from bundle: ${key}`);
      } else if (expected !== String(row["sha256"])) {
        errors.push(`referenced media checksum differs: ${key}`);
      }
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
      const storageKey = assertSafeKey(entry.storageKey);
      let bytes: Uint8Array;
      if (casDir) {
        if (!input.identity) throw new Error("CAS restore requires an age identity");
        const sealed = new Uint8Array(await readFile(join(casDir, casFileName(entry.casKey))));
        bytes = new Uint8Array(ageDecrypt(sealed, input.identity));
      } else {
        bytes = new Uint8Array(await readFile(join(bundleDir, "media", storageKey)));
      }
      if (bytes.byteLength !== entry.bytes) throw new Error("byte size mismatch");
      if (sha256Hex(bytes) !== entry.sha256) throw new Error("sha256 mismatch");
      const target = resolveRestoreMediaTarget(mediaDir, storageKey);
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
  /** Digest of the exact manifest bytes read by this gate; evidence only (no signature yet). */
  manifestSha256?: string;
  manifest: DisasterManifest | null;
}

/** 01 §R8 — cleanup never trusts request claims; it re-reads the backups bucket itself. */
export async function verifyDailyBackup(input: {
  provider: StorageProvider;
  dateKey: string;
}): Promise<BackupGateResult> {
  const artifactKey = `disaster-${input.dateKey}.tar.zst.age`;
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
  if (manifestHead.byteSize !== manifestBytes.byteLength) {
    return {
      ok: false,
      reason: "manifest_size_mismatch",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest: null,
    };
  }
  const manifestSha256 = sha256Hex(manifestBytes);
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
  // A manifest that does not name a concrete artifact proves nothing about
  // the backup, so the gate refuses instead of synthesising a key.
  if (!manifest.artifact || manifest.artifact.bytes <= 0 || !manifest.artifact.sha256) {
    return {
      ok: false,
      reason: "artifact_not_recorded",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  if (manifest.dateKey !== input.dateKey) {
    return {
      ok: false,
      reason: "manifest_date_mismatch",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  const createdAt = new Date(manifest.createdAt);
  if (Number.isNaN(createdAt.getTime()) || backupDateKey(createdAt) !== manifest.dateKey) {
    return {
      ok: false,
      reason: "manifest_created_at",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  if (!Array.isArray(manifest.tables) || manifest.tables.length !== TABLE_NAMES.length) {
    return {
      ok: false,
      reason: "manifest_tables",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  const tableNames = new Set<string>();
  for (const table of manifest.tables) {
    if (
      !TABLE_SET.has(table.name) ||
      tableNames.has(table.name) ||
      !Number.isInteger(table.rows) ||
      table.rows < 0
    ) {
      return {
        ok: false,
        reason: "manifest_tables",
        artifactKey,
        manifestKey,
        artifactSha256: null,
        manifest,
      };
    }
    tableNames.add(table.name);
  }
  if (tableNames.size !== TABLE_SET.size) {
    return {
      ok: false,
      reason: "manifest_tables",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  if (!Array.isArray(manifest.media)) {
    return {
      ok: false,
      reason: "manifest_media_invalid",
      artifactKey,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  // Every media row in the snapshot must name a distinct, readable CAS
  // ciphertext: a manifest that omits media cannot authorise deletion.
  const seenCas = new Map<string, string>();
  const seenMediaKeys = new Set<string>();
  for (const entry of manifest.media) {
    if (
      !entry ||
      typeof entry.storageKey !== "string" ||
      !/^[0-9a-f]{64}$/u.test(String(entry.sha256)) ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes <= 0
    ) {
      return {
        ok: false,
        reason: "manifest_media_invalid",
        artifactKey,
        manifestKey,
        artifactSha256: null,
        manifest,
      };
    }
    let safeKey: string;
    try {
      safeKey = assertSafeKey(entry.storageKey);
      casFileName(entry.casKey);
    } catch {
      return {
        ok: false,
        reason: "manifest_media_invalid",
        artifactKey,
        manifestKey,
        artifactSha256: null,
        manifest,
      };
    }
    if (seenMediaKeys.has(safeKey)) {
      return {
        ok: false,
        reason: "manifest_media_duplicate",
        artifactKey,
        manifestKey,
        artifactSha256: null,
        manifest,
      };
    }
    seenMediaKeys.add(safeKey);
    const priorSha = seenCas.get(entry.casKey);
    if (priorSha !== undefined) {
      if (priorSha !== entry.sha256) {
        return {
          ok: false,
          reason: "manifest_media_collision",
          artifactKey,
          manifestKey,
          artifactSha256: null,
          manifest,
        };
      }
      continue;
    }
    const casHead = await input.provider.headObject("backups", entry.casKey);
    if (!casHead || casHead.byteSize <= 0) {
      return {
        ok: false,
        reason: "cas_missing",
        artifactKey,
        manifestKey,
        artifactSha256: null,
        manifest,
      };
    }
    seenCas.set(entry.casKey, entry.sha256);
  }

  const key = manifest.artifact.name.length > 0 ? manifest.artifact.name : artifactKey;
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
  if (head.byteSize !== manifest.artifact.bytes) {
    return {
      ok: false,
      reason: "artifact_size_mismatch",
      artifactKey: key,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  const expectedSha = manifest.artifact.sha256;
  const digest = input.provider.hashObject
    ? await input.provider.hashObject("backups", key)
    : await input.provider
        .getObject("backups", key)
        .then((bytes) => (bytes ? { byteSize: bytes.byteLength, sha256: sha256Hex(bytes) } : null));
  if (!digest) {
    return {
      ok: false,
      reason: "artifact_unreadable",
      artifactKey: key,
      manifestKey,
      artifactSha256: null,
      manifest,
    };
  }
  if (digest.byteSize !== head.byteSize) {
    return {
      ok: false,
      reason: "artifact_size_mismatch",
      artifactKey: key,
      manifestKey,
      artifactSha256: digest.sha256,
      manifest,
    };
  }
  if (digest.sha256 !== expectedSha) {
    return {
      ok: false,
      reason: "artifact_checksum_mismatch",
      artifactKey: key,
      manifestKey,
      artifactSha256: digest.sha256,
      manifest,
    };
  }
  return {
    ok: true,
    reason: "verified",
    artifactKey: key,
    manifestKey,
    artifactSha256: digest.sha256,
    manifestSha256,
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
