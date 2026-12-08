#!/usr/bin/env node
/**
 * import-bundle — staged, idempotent import of the P3 legacy bundle (10 §R3).
 *
 * Usage (repository root):
 *   node --import ./scripts/ts-run.mjs apps/web/scripts/import-bundle.ts --phase=works [--bundle <dir>] [--json]
 *
 * Phases are FK-staged: `works` imports historical event skeletons, authors,
 * works, work authorships, submissions, flattened comments, orphan
 * announcements (salon THREADS), legacy redirects and media registrations.
 * The P4 `reviews` phase is intentionally absent (D73 keeps it out of P3).
 *
 * Safety rails:
 * - `site_settings['migration.frozen_phases']` may hold `["works","reviews"]`;
 *   a frozen phase is refused before any write.
 * - Duplicate ids are skipped, never overwritten: post-launch operator edits
 *   (claimed pen names, re-published works, version > 1) always win.
 * - Source files are never mutated; only the bundle is read.
 */
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readFile, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import sanitizeHtml from "sanitize-html";

import { getDatabase, type LibsqlClient } from "../../../packages/db/src/client.ts";
import { getStorageProvider, type StorageProvider } from "../src/server/storage/index.ts";
import { sanitizeWorkHtml } from "../src/lib/server/workskin-sandbox.ts";
import { plainText } from "../src/server/works/adjacent.ts";
import { buildSegmentedColumns } from "../src/lib/server/search-segmenter.ts";
import type {
  BundleManifest,
  ImportPhaseResult,
} from "../../../tools/legacy-migration/src/types.ts";

export const DEFAULT_BUNDLE_DIR = ".local-data/migration-bundle";
export const SYSTEM_ARCHIVE_USER_ID = "legacy_site_archive_user";
export const SYSTEM_ARCHIVE_USERNAME = "legacy-archive";

type SqlArg = string | number | bigint | null;

interface ImportDeps {
  readonly client: LibsqlClient;
  readonly storage: StorageProvider;
  readonly bundleDir: string;
  /** Deterministic timestamp fallback for rows without one. */
  readonly nowIso: string;
}

interface InsertCounter {
  inserted: number;
  skipped: number;
  existing: number;
}

function emptyCounter(): InsertCounter {
  return { inserted: 0, skipped: 0, existing: 0 };
}

const LEGACY_SALON_ALLOWED_TAGS = [
  "article",
  "p",
  "br",
  "blockquote",
  "strong",
  "em",
  "del",
  "ins",
  "a",
  "span",
] as const;

/** Archived WXR HTML is untrusted: enforce the public bulletin allowlist. */
function sanitizeLegacySalonHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [...LEGACY_SALON_ALLOWED_TAGS],
    allowedAttributes: { a: ["href", "rel"], span: ["class"], article: ["class"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesAppliedToAttributes: ["href"],
    allowProtocolRelative: false,
    enforceHtmlBoundary: true,
    disallowedTagsMode: "discard",
    transformTags: {
      a: (tagName, attribs) => {
        const href = typeof attribs["href"] === "string" ? attribs["href"].trim() : "";
        const safeHref =
          /^https?:\/\//i.test(href) || /^mailto:/i.test(href) || href.startsWith("#");
        const out: sanitizeHtml.Attributes = {};
        if (safeHref) out["href"] = href;
        out["rel"] = "noopener noreferrer nofollow";
        return { tagName, attribs: out };
      },
    },
  }).trim();
}

function assertSafeRelative(root: string, relPath: string): string {
  if (isAbsolute(relPath)) throw new Error(`bundle_path_absolute:${relPath}`);
  const absolute = resolve(root, relPath);
  const rel = relative(root, absolute);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    throw new Error(`bundle_path_escape:${relPath}`);
  }
  return absolute;
}

export async function readBundleManifest(bundleDir: string): Promise<BundleManifest> {
  const raw = await readFile(join(bundleDir, "manifest.json"), "utf8");
  const parsed = JSON.parse(raw) as unknown;
  if (typeof parsed !== "object" || parsed === null) throw new Error("bundle_manifest_invalid");
  const manifest = parsed as BundleManifest;
  if (manifest.version !== 1) throw new Error("bundle_manifest_version_unsupported");
  for (const key of [
    "inventory",
    "events",
    "authors",
    "works",
    "workAuthors",
    "submissions",
    "comments",
    "salonPosts",
    "redirects",
    "media",
    "literaryClock",
    "skipped",
  ] as const) {
    if (!Array.isArray(manifest[key])) throw new Error(`bundle_manifest_missing:${key}`);
  }
  return manifest;
}

async function insertOrSkip(
  client: LibsqlClient,
  counter: InsertCounter,
  sql: string,
  args: readonly SqlArg[],
): Promise<boolean> {
  const result = await client.execute({ sql, args: [...args] });
  if (result.rowsAffected === 1) {
    counter.inserted += 1;
    return true;
  }
  counter.skipped += 1;
  return false;
}

function publishedTimestamp(publishedYearMonth: string | null, fallback: string): string {
  if (publishedYearMonth === null) return fallback;
  if (!/^\d{4}-\d{2}$/.test(publishedYearMonth)) return fallback;
  return `${publishedYearMonth}-01T00:00:00.000Z`;
}

async function assertPhaseNotFrozen(client: LibsqlClient, phase: "works"): Promise<void> {
  const row = await client.execute({
    sql: "SELECT value_json FROM site_settings WHERE key = ?",
    args: ["migration.frozen_phases"],
  });
  const raw = row.rows[0]?.value_json;
  if (typeof raw !== "string" || raw.length === 0) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return;
  }
  if (Array.isArray(parsed) && parsed.includes(phase)) {
    throw new Error(`migration_phase_frozen:${phase}`);
  }
}

async function ensureSystemUser(client: LibsqlClient, nowIso: string): Promise<void> {
  await client.execute({
    sql: `INSERT OR IGNORE INTO users (id, username, password_hash, role, status, is_active, created_at)
          VALUES (?, ?, '!login-disabled!', 'member', 'active', 1, ?)`,
    args: [SYSTEM_ARCHIVE_USER_ID, SYSTEM_ARCHIVE_USERNAME, nowIso],
  });
}

async function importEvents(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const event of manifest.events) {
    await insertOrSkip(
      deps.client,
      (counters["events"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO events
         (id, slug, title, category, edition_number, round_code, status, sort_order,
          manifesto_markdown, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'archived', ?, ?, ?)`,
      [
        event.id,
        event.slug,
        event.title,
        event.category,
        event.editionNumber,
        event.roundCode,
        event.sortOrder,
        event.manifestoMarkdown,
        deps.nowIso,
      ],
    );
    for (const track of event.tracks) {
      await insertOrSkip(
        deps.client,
        (counters["event_tracks"] ??= emptyCounter()),
        `INSERT OR IGNORE INTO event_tracks
           (id, event_id, slug, name, track_variant, is_out_of_comp_bucket, is_tea_room, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          track.id,
          event.id,
          track.slug,
          track.name,
          track.trackVariant,
          track.isOutOfCompBucket ? 1 : 0,
          track.isTeaRoom ? 1 : 0,
          track.sortOrder,
        ],
      );
    }
  }
}

async function importAuthors(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const author of manifest.authors) {
    await insertOrSkip(
      deps.client,
      (counters["authors"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO authors
         (id, slug, display_name, is_claimable, link_visibility, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        author.id,
        author.slug,
        author.displayName,
        author.isClaimable ? 1 : 0,
        author.linkVisibility,
        deps.nowIso,
      ],
    );
  }
}

async function importWorks(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const work of manifest.works) {
    const htmlPath = assertSafeRelative(deps.bundleDir, work.contentHtmlPath);
    const rawHtml = await readFile(htmlPath, "utf8");
    const contentHtml = sanitizeWorkHtml(rawHtml, work.slug).html;
    const publishedAt = publishedTimestamp(work.publishedYearMonth, deps.nowIso);
    const inserted = await insertOrSkip(
      deps.client,
      (counters["works"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO works
         (id, slug, title, subtitle_hook, structure_mode, content_html, word_count,
          layout_preset, visibility, allow_robots_index, motif_tag,
          initial_published_at, content_updated_at, created_at)
       VALUES (?, ?, ?, ?, 'single', ?, ?, ?, 'published', 0, '', ?, ?, ?)`,
      [
        work.id,
        work.slug,
        work.title,
        work.subtitleHook,
        contentHtml,
        work.wordCount,
        work.layoutPreset,
        publishedAt,
        publishedAt,
        deps.nowIso,
      ],
    );
    if (inserted) {
      await indexImportedWork(deps, work, contentHtml);
    } else {
      await deps.client.execute({
        sql: `UPDATE search_documents
                 SET visibility_scope = 'public', updated_at = ?
               WHERE doc_type = 'work' AND entity_id = ? AND visibility_scope = 'published'`,
        args: [deps.nowIso, work.id],
      });
    }
  }
}

/**
 * Archived works must be searchable from day one (10 §R1 "抽纯文本建 FTS5").
 * `plainText` is the PDF/scan fallback; HTML works derive text from content.
 */
async function indexImportedWork(
  deps: ImportDeps,
  work: BundleManifest["works"][number],
  contentHtml: string,
): Promise<void> {
  const body = plainText(work.plainText.length > 0 ? work.plainText : contentHtml);
  if (body.length === 0 && work.title.length === 0) return;
  const inserted = await insertOrSkip(
    deps.client,
    { inserted: 0, skipped: 0, existing: 0 },
    `INSERT OR IGNORE INTO search_documents
       (doc_type, entity_id, related_work_id, visibility_scope, is_spoiler_zone,
        plain_excerpt_text, updated_at)
     VALUES ('work', ?, NULL, 'public', 0, ?, ?)`,
    [work.id, body.slice(0, 200), deps.nowIso],
  );
  if (!inserted) return;
  const row = await deps.client.execute({
    sql: "SELECT rowid FROM search_documents WHERE doc_type = 'work' AND entity_id = ? LIMIT 1",
    args: [work.id],
  });
  const rowid = Number(row.rows[0]?.["rowid"] ?? 0);
  if (rowid === 0) return;
  const columns = buildSegmentedColumns(`${work.title}
${body}`);
  await deps.client.execute({
    sql: `INSERT OR REPLACE INTO search_documents_fts
            (rowid, title_seg_tokens, title_bigram_tokens, body_seg_tokens, body_bigram_tokens)
          VALUES (?, ?, ?, ?, ?)`,
    args: [rowid, columns.segTokens, columns.bigramTokens, columns.segTokens, columns.bigramTokens],
  });
}

async function importWorkAuthors(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const link of manifest.workAuthors) {
    await insertOrSkip(
      deps.client,
      (counters["work_authors"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO work_authors
         (id, work_id, author_id, sort_order, role, is_revealed)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [link.id, link.workId, link.authorId, link.sortOrder, link.role, link.isRevealed ? 1 : 0],
    );
  }
}

async function importSubmissions(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  // Historical sheets key the track by its legacy slug; resolve either spelling
  // to the deterministic track id written by `importEvents`.
  const trackIds = new Map<string, string>();
  for (const event of manifest.events) {
    for (const track of event.tracks) {
      trackIds.set(`${event.id}:${track.id}`, track.id);
      trackIds.set(`${event.id}:${track.slug}`, track.id);
    }
  }
  for (const submission of manifest.submissions) {
    const trackId =
      trackIds.get(`${submission.eventId}:${submission.trackId}`) ?? submission.trackId;
    await insertOrSkip(
      deps.client,
      (counters["event_submissions"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO event_submissions
         (id, event_id, track_id, work_id, initial_submitted_at, advancement_status, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        submission.id,
        submission.eventId,
        trackId,
        submission.workId,
        submission.initialSubmittedAt,
        submission.advancementStatus,
        submission.sortOrder,
      ],
    );
  }
}

async function importComments(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const comment of manifest.comments) {
    await insertOrSkip(
      deps.client,
      (counters["comments"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO comments
         (id, work_id, display_name, content_html, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [comment.id, comment.workId, comment.displayName, comment.contentHtml, comment.createdAt],
    );
  }
}

async function importSalonPosts(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const post of manifest.salonPosts) {
    await insertOrSkip(
      deps.client,
      (counters["salon_posts"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO salon_posts
         (id, user_id, display_name, channel, referenced_work_ids_json, title,
          body_markdown, body_html, visibility, created_at, last_activity_at)
       VALUES (?, ?, ?, 'threads', '[]', ?, ?, ?, 'public', ?, ?)`,
      [
        post.id,
        SYSTEM_ARCHIVE_USER_ID,
        post.displayName,
        post.title,
        post.bodyMarkdown,
        sanitizeLegacySalonHtml(post.bodyHtml),
        post.createdAt,
        post.publishedAt ?? post.createdAt,
      ],
    );
  }
}

async function importRedirects(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const redirect of manifest.redirects) {
    await insertOrSkip(
      deps.client,
      (counters["legacy_redirects"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO legacy_redirects (old_path, new_path, status_code, created_at)
       VALUES (?, ?, ?, ?)`,
      [redirect.oldPath, redirect.newPath, redirect.statusCode, deps.nowIso],
    );
  }
}

async function uploadMedia(
  deps: ImportDeps,
  manifest: BundleManifest,
  counters: Record<string, InsertCounter>,
): Promise<void> {
  for (const media of manifest.media) {
    const bundlePath = assertSafeRelative(deps.bundleDir, media.bundlePath);
    const head = await deps.storage.headObject("media", media.storageKey);
    if (head === null) {
      const bytes = await readFile(bundlePath);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (digest !== media.sha256) {
        throw new Error(`bundle_media_digest_mismatch:${media.legacySourceId}`);
      }
      await deps.storage.putObject("media", media.storageKey, bytes, {
        contentType: media.mimeType,
        contentLength: bytes.byteLength,
      });
    }
    await insertOrSkip(
      deps.client,
      (counters["media_assets"] ??= emptyCounter()),
      `INSERT OR IGNORE INTO media_assets
         (id, owner_type, owner_id, file_name, storage_key, mime_type, byte_size, sha256,
          scope, chapter_index, is_bright, status, uploaded_by_user_id, created_at, updated_at)
       VALUES (?, 'work', ?, ?, ?, ?, ?, ?, 'published', NULL, ?, 'active', NULL, ?, ?)`,
      [
        media.id,
        media.ownerId,
        media.fileName,
        media.storageKey,
        media.mimeType,
        media.byteSize,
        media.sha256,
        media.isBright ? 1 : 0,
        deps.nowIso,
        deps.nowIso,
      ],
    );
  }
}

/**
 * Runs the `works` import phase. Exported for the exhaustive test suite; the
 * CLI below is a thin wrapper that resolves the real database and storage.
 */
export async function runImportWorks(deps: ImportDeps): Promise<ImportPhaseResult> {
  await assertPhaseNotFrozen(deps.client, "works");
  const manifest = await readBundleManifest(deps.bundleDir);
  const bundleStat = await stat(deps.bundleDir);
  if (!bundleStat.isDirectory()) throw new Error("bundle_missing");
  const counters: Record<string, InsertCounter> = {};
  const nowIso = deps.nowIso.length > 0 ? deps.nowIso : manifest.generatedAt;

  await ensureSystemUser(deps.client, nowIso);
  await importEvents(deps, manifest, counters);
  await importAuthors(deps, manifest, counters);
  await importWorks(deps, manifest, counters);
  await importWorkAuthors(deps, manifest, counters);
  await importSubmissions(deps, manifest, counters);
  await importComments(deps, manifest, counters);
  await importSalonPosts(deps, manifest, counters);
  await importRedirects(deps, manifest, counters);
  await uploadMedia(deps, manifest, counters);

  const inserted: Record<string, number> = {};
  const skipped: Record<string, number> = {};
  for (const [table, counter] of Object.entries(counters)) {
    inserted[table] = counter.inserted;
    skipped[table] = counter.skipped + counter.existing;
  }
  return { phase: "works", inserted, skipped };
}

function readArg(name: string): string | undefined {
  const prefix = "--" + name + "=";
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  if (inline !== undefined) return inline.slice(prefix.length);
  const index = process.argv.indexOf("--" + name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const phase = readArg("phase");
  if (phase === undefined) throw new Error("missing --phase=works");
  if (phase !== "works") throw new Error(`unsupported_phase:${phase}`);
  const bundleDir = readArg("bundle") ?? DEFAULT_BUNDLE_DIR;
  const { client, url } = await getDatabase();
  const manifest = await readBundleManifest(bundleDir);
  const result = await runImportWorks({
    client,
    storage: getStorageProvider(),
    bundleDir,
    nowIso: new Date().toISOString(),
  });
  const output = {
    phase: result.phase,
    database: url,
    bundleDir,
    manifestGeneratedAt: manifest.generatedAt,
    inserted: result.inserted,
    skipped: result.skipped,
  };
  console.log(JSON.stringify(output, null, 2));
  if (process.argv.includes("--json")) process.exitCode = 0;
}

function isMainEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainEntryPoint()) {
  await main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
