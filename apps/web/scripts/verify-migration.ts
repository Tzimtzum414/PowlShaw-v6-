#!/usr/bin/env node
/**
 * verify-migration — acceptance gate for the P3 legacy import (10 §R3).
 *
 * Usage (repository root):
 *   node --import ./scripts/ts-run.mjs apps/web/scripts/verify-migration.ts [--bundle <dir>] [--json]
 *
 * Run against a fresh, isolated P3 works import and its media store. This checks
 * import-time invariants, so later edits, publication changes or extra rows may
 * invalidate the report. The script never repairs or deletes rows and exits
 * non-zero when a check fails.
 */
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getDatabase, type LibsqlClient } from "../../../packages/db/src/client.ts";
import { getStorageProvider, type StorageProvider } from "../src/server/storage/index.ts";
import { readBundleManifest, DEFAULT_BUNDLE_DIR } from "./import-bundle.ts";
import type {
  BundleManifest,
  VerifyMigrationResult,
} from "../../../tools/legacy-migration/src/types.ts";
import { countWords } from "../../../tools/legacy-migration/src/text.ts";

export interface VerifyDeps {
  readonly client: LibsqlClient;
  readonly storage: StorageProvider;
  readonly bundleDir: string;
}

interface Check {
  readonly name: string;
  readonly ok: boolean;
  readonly detail: string;
}

const HIGH_RISK_PATTERNS: readonly { readonly kind: string; readonly pattern: RegExp }[] = [
  { kind: "qq", pattern: /Q{0,2}[Qq]\s*[:：]?\s*\d{5,12}/g },
  { kind: "phone", pattern: /(?<!\d)1[3-9]\d{9}(?!\d)/g },
  { kind: "email", pattern: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
];

async function countWhere(
  client: LibsqlClient,
  sql: string,
  args: readonly (string | number)[] = [],
): Promise<number> {
  const result = await client.execute({ sql, args: [...args] });
  const raw = result.rows[0]?.count;
  return typeof raw === "number" ? raw : Number(raw ?? 0);
}

async function checkManifestRows(client: LibsqlClient, manifest: BundleManifest): Promise<Check> {
  const specs: readonly {
    name: string;
    table: string;
    ids: readonly string[];
    includeStatus?: "active";
  }[] = [
    { name: "events", table: "events", ids: manifest.events.map((row) => row.id) },
    { name: "authors", table: "authors", ids: manifest.authors.map((row) => row.id) },
    { name: "works", table: "works", ids: manifest.works.map((row) => row.id) },
    {
      name: "work_authors",
      table: "work_authors",
      ids: manifest.workAuthors.map((row) => row.id),
    },
    {
      name: "event_submissions",
      table: "event_submissions",
      ids: manifest.submissions.map((row) => row.id),
    },
    { name: "comments", table: "comments", ids: manifest.comments.map((row) => row.id) },
    {
      name: "salon_posts",
      table: "salon_posts",
      ids: manifest.salonPosts.map((row) => row.id),
    },
    {
      name: "media_assets",
      table: "media_assets",
      ids: manifest.media.map((row) => row.id),
      includeStatus: "active",
    },
    {
      name: "reviews",
      table: "reviews",
      ids: (manifest.reviews ?? []).map((row) => row.id),
    },
  ];
  const missing: string[] = [];
  for (const spec of specs) {
    if (spec.ids.length === 0) continue;
    const statusClause = spec.includeStatus ? " AND status = 'active'" : "";
    const chunk = 400;
    let found = 0;
    for (let index = 0; index < spec.ids.length; index += chunk) {
      const slice = spec.ids.slice(index, index + chunk);
      const placeholders = slice.map(() => "?").join(", ");
      found += await countWhere(
        client,
        `SELECT COUNT(*) AS count FROM ${spec.table} WHERE id IN (${placeholders})${statusClause}`,
        slice,
      );
    }
    if (found !== spec.ids.length) {
      missing.push(`${spec.name}:${spec.ids.length - found}/${spec.ids.length}`);
    }
  }
  const redirects = await countWhere(client, "SELECT COUNT(*) AS count FROM legacy_redirects");
  if (manifest.redirects.length > 0) {
    const expected = manifest.redirects.length;
    const present = await countWhere(
      client,
      `SELECT COUNT(*) AS count FROM legacy_redirects WHERE old_path IN (${manifest.redirects
        .map(() => "?")
        .join(", ")})`,
      manifest.redirects.map((row) => row.oldPath),
    );
    if (present !== expected) missing.push(`legacy_redirects:${expected - present}/${expected}`);
  }
  return {
    name: "manifest_rows_present",
    ok: missing.length === 0,
    detail:
      missing.length === 0
        ? `all manifest rows landed (redirects:${redirects})`
        : `missing ${missing.join(" | ")}`,
  };
}

async function checkForeignKeys(client: LibsqlClient): Promise<Check> {
  const result = await client.execute("PRAGMA foreign_key_check");
  return {
    name: "foreign_key_check",
    ok: result.rows.length === 0,
    detail:
      result.rows.length === 0
        ? "PRAGMA foreign_key_check returned no rows"
        : `${result.rows.length} FK violations`,
  };
}

async function checkWorksInvariants(
  client: LibsqlClient,
  manifest: BundleManifest,
): Promise<Check> {
  const violations: string[] = [];
  for (const work of manifest.works) {
    const row = await client.execute({
      sql: `SELECT visibility, allow_robots_index, motif_tag, word_count
              FROM works WHERE id = ?`,
      args: [work.id],
    });
    const record = row.rows[0];
    if (!record) {
      violations.push(`${work.id}:missing`);
      continue;
    }
    if (record.visibility !== "published") violations.push(`${work.id}:visibility`);
    if (Number(record.allow_robots_index) !== 0) violations.push(`${work.id}:robots`);
    if (record.motif_tag !== "") violations.push(`${work.id}:motif_tag`);
  }
  return {
    name: "works_published_invariants",
    ok: violations.length === 0,
    detail:
      violations.length === 0
        ? `${manifest.works.length} works published / noindex / motif_tag=''`
        : violations.slice(0, 8).join(", "),
  };
}

async function checkAuthorshipInvariants(
  client: LibsqlClient,
  manifest: BundleManifest,
): Promise<Check> {
  const violations: string[] = [];
  if (manifest.authors.length > 0) {
    const claimable = await countWhere(
      client,
      `SELECT COUNT(*) AS count FROM authors WHERE id IN (${manifest.authors
        .map(() => "?")
        .join(", ")}) AND is_claimable <> 0`,
      manifest.authors.map((row) => row.id),
    );
    if (claimable > 0) violations.push(`claimable_authors:${claimable}`);
  }
  const unrevealed = await countWhere(
    client,
    `SELECT COUNT(*) AS count FROM work_authors WHERE is_revealed <> 1`,
  );
  if (unrevealed > 0) violations.push(`unrevealed_work_authors:${unrevealed}`);
  return {
    name: "authorship_invariants",
    ok: violations.length === 0,
    detail:
      violations.length === 0
        ? "legacy authors not claimable; every work_author revealed"
        : violations.join(", "),
  };
}

async function checkTenthEditionTrack(
  client: LibsqlClient,
  manifest: BundleManifest,
): Promise<Check> {
  const tenth = manifest.events.find((event) => event.editionNumber === 10);
  if (tenth === undefined) {
    return {
      name: "tenth_edition_literary_track",
      ok: true,
      detail: "no 10th edition in bundle (skipped)",
    };
  }
  const row = await client.execute({
    sql: `SELECT COUNT(*) AS count FROM event_tracks
           WHERE event_id = ? AND track_variant = 'literary'`,
    args: [tenth.id],
  });
  const count = Number(row.rows[0]?.count ?? 0);
  return {
    name: "tenth_edition_literary_track",
    ok: count >= 1,
    detail: count >= 1 ? "10th edition exposes literary track" : "missing literary track",
  };
}

async function checkWordFrequencySkipped(
  client: LibsqlClient,
  manifest: BundleManifest,
): Promise<Check> {
  const skipped = manifest.skipped.filter((row) => row.reason === "word_frequency_sheet");
  if (skipped.length === 0) {
    return {
      name: "word_frequency_sheets_skipped",
      ok: true,
      detail: "bundle reports no word-frequency sheets (empty source)",
    };
  }
  // The 9th edition keeps both `X.docx` (a real work) and `X.xlsx` (a word-frequency
  // analysis of it), so title matching would flag legitimate works. Instead prove the
  // bundle never turned a skipped sheet path into a work and the DB row count matches.
  const skippedSources = new Set(skipped.map((entry) => entry.sourceId));
  const leaked = manifest.works
    .filter((work) => skippedSources.has(work.legacySourceId))
    .map((work) => work.legacySourceId);
  const rows = await client.execute("SELECT COUNT(*) AS count FROM works");
  const dbWorks = Number(rows.rows[0]?.["count"] ?? 0);
  const countsMatch = dbWorks >= manifest.works.length;
  // Real 9th-edition archive carries exactly 8 word-frequency workbooks.
  const ninthEditionFiles = manifest.inventory.filter(
    (entry) => entry.edition === 9 && entry.extension === "xlsx",
  ).length;
  const expectedSheets = ninthEditionFiles > 0 ? 8 : skipped.length;
  const exactSheetCount = skipped.length === expectedSheets;
  return {
    name: "word_frequency_sheets_skipped",
    ok: leaked.length === 0 && exactSheetCount && countsMatch,
    detail:
      leaked.length === 0 && exactSheetCount && countsMatch
        ? `${skipped.length} word-frequency workbooks excluded; ${dbWorks} works imported`
        : `leaked: ${leaked.join(", ") || "none"}; sheets=${skipped.length}/${expectedSheets}; dbWorks=${dbWorks}/${manifest.works.length}`,
  };
}

async function checkMedia(deps: VerifyDeps, manifest: BundleManifest): Promise<Check> {
  const problems: string[] = [];
  for (const media of manifest.media) {
    const row = await deps.client.execute({
      sql: `SELECT status, is_bright, sha256, byte_size FROM media_assets WHERE id = ?`,
      args: [media.id],
    });
    const record = row.rows[0];
    if (!record) {
      problems.push(`${media.id}:missing`);
      continue;
    }
    if (record.status !== "active") problems.push(`${media.id}:status`);
    if (Number(record.is_bright) !== 0 && Number(record.is_bright) !== 1) {
      problems.push(`${media.id}:is_bright`);
    }
    if (record.sha256 !== media.sha256) problems.push(`${media.id}:sha256`);
    const head = await deps.storage.headObject("media", media.storageKey);
    if (head === null || head.byteSize !== media.byteSize) {
      problems.push(`${media.id}:storage`);
    } else {
      const stored = await deps.storage.getObject("media", media.storageKey);
      const digest = stored === null ? null : createHash("sha256").update(stored).digest("hex");
      if (digest !== media.sha256) problems.push(`${media.id}:digest`);
    }
  }
  return {
    name: "media_registered_and_stored",
    ok: problems.length === 0,
    detail:
      problems.length === 0
        ? `${manifest.media.length} media assets active and present in storage`
        : problems.slice(0, 8).join(", "),
  };
}

async function scanPiiInDatabase(client: LibsqlClient): Promise<Check> {
  const sources: readonly { name: string; sql: string }[] = [
    {
      name: "works",
      sql: "SELECT title || ' ' || subtitle_hook || ' ' || content_html AS body FROM works",
    },
    {
      name: "authors",
      sql: "SELECT display_name AS body FROM authors",
    },
    {
      name: "comments",
      sql: "SELECT display_name || ' ' || content_html AS body FROM comments",
    },
    {
      name: "salon_posts",
      sql: `SELECT display_name || ' ' || COALESCE(title, '') || ' ' || body_markdown || ' ' || body_html AS body
              FROM salon_posts`,
    },
    {
      name: "events",
      sql: "SELECT title || ' ' || manifesto_markdown AS body FROM events",
    },
  ];
  const hits: string[] = [];
  for (const source of sources) {
    const rows = await client.execute(source.sql);
    for (const row of rows.rows) {
      const body = typeof row.body === "string" ? row.body : "";
      for (const { kind, pattern } of HIGH_RISK_PATTERNS) {
        pattern.lastIndex = 0;
        const match = pattern.exec(body);
        if (match) hits.push(`${source.name}:${kind}`);
      }
    }
  }
  return {
    name: "high_risk_pii_zero",
    ok: hits.length === 0,
    detail: hits.length === 0 ? "no QQ / phone / email residue" : hits.slice(0, 8).join(", "),
  };
}

async function checkLiteraryClock(client: LibsqlClient, manifest: BundleManifest): Promise<Check> {
  const clockPath = fileURLToPath(
    new URL("../src/lib/server/literary-clock.json", import.meta.url),
  );
  let shipped: readonly { readonly workId?: unknown }[] = [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(clockPath, "utf8"));
    if (Array.isArray(parsed)) {
      shipped = parsed as { readonly workId?: unknown }[];
    } else if (
      parsed !== null &&
      typeof parsed === "object" &&
      Array.isArray((parsed as { entries?: unknown }).entries)
    ) {
      shipped = (parsed as { entries: { readonly workId?: unknown }[] }).entries;
    }
  } catch {
    return {
      name: "literary_clock_workids_valid",
      ok: false,
      detail: "apps/web/src/lib/server/literary-clock.json missing or invalid",
    };
  }
  const missing: string[] = [];
  for (const entry of manifest.literaryClock) {
    const row = await client.execute({
      sql: "SELECT visibility FROM works WHERE id = ?",
      args: [entry.workId],
    });
    if (!row.rows[0] || row.rows[0].visibility !== "published") missing.push(entry.workId);
  }
  const requiresShippedCorpus = manifest.literaryClock.length >= 100;
  if (
    requiresShippedCorpus &&
    shipped.length > 0 &&
    shipped.length !== manifest.literaryClock.length
  ) {
    return {
      name: "literary_clock_workids_valid",
      ok: false,
      detail: `shipped=${shipped.length} manifest=${manifest.literaryClock.length}`,
    };
  }
  for (const entry of shipped) {
    if (typeof entry.workId !== "string" || entry.workId.length !== 26) {
      missing.push(String(entry.workId));
    }
  }
  return {
    name: "literary_clock_workids_valid",
    ok: missing.length === 0,
    detail:
      missing.length === 0
        ? `${manifest.literaryClock.length} clock entries point at published works (shipped=${
            !requiresShippedCorpus ? "fixture-fallback" : shipped.length
          })`
        : `invalid: ${missing.slice(0, 5).join(", ")}`,
  };
}

async function checkReviewInvariants(
  client: LibsqlClient,
  manifest: BundleManifest,
): Promise<Check> {
  const reviews = manifest.reviews ?? [];
  if (reviews.length === 0) {
    return {
      name: "reviews_free_alias_invariants",
      ok: true,
      detail: "bundle has no review rows (works-only bundle)",
    };
  }
  const violations: string[] = [];
  const identityViolations = await countWhere(
    client,
    "SELECT COUNT(*) AS count FROM reviews WHERE reviewer_user_id IS NOT NULL OR judge_id IS NOT NULL",
  );
  if (identityViolations > 0) violations.push(`bound_identity:${identityViolations}`);
  const emptyNames = await countWhere(
    client,
    "SELECT COUNT(*) AS count FROM reviews WHERE judge_display_name = ''",
  );
  if (emptyNames > 0) violations.push(`empty_judge_display_name:${emptyNames}`);
  const emptyBodies = await countWhere(
    client,
    "SELECT COUNT(*) AS count FROM reviews WHERE body_html = ''",
  );
  if (emptyBodies > 0) violations.push(`empty_body_html:${emptyBodies}`);
  const dedupDuplicates = await countWhere(
    client,
    `SELECT COUNT(*) AS count FROM (
       SELECT import_dedup_hash FROM reviews
        WHERE import_dedup_hash IS NOT NULL
        GROUP BY import_dedup_hash HAVING COUNT(*) > 1
     )`,
  );
  if (dedupDuplicates > 0) violations.push(`duplicate_dedup_hash:${dedupDuplicates}`);

  let longMismatch = 0;
  for (let index = 0; index < reviews.length; index += 300) {
    const slice = reviews.slice(index, index + 300);
    const placeholders = slice.map(() => "?").join(", ");
    const rows = await client.execute({
      sql: `SELECT body_markdown, is_long_review FROM reviews WHERE id IN (${placeholders})`,
      args: slice.map((row) => row.id),
    });
    for (const row of rows.rows) {
      const expected = countWords(String(row.body_markdown ?? "")) >= 240 ? 1 : 0;
      if (Number(row.is_long_review) !== expected) longMismatch += 1;
    }
  }
  if (longMismatch > 0) violations.push(`is_long_review_mismatch:${longMismatch}`);

  const imported = await countWhere(
    client,
    "SELECT COUNT(*) AS count FROM reviews WHERE import_dedup_hash IS NOT NULL",
  );
  if (imported < reviews.length) violations.push(`imported:${imported}/${reviews.length}`);
  return {
    name: "reviews_free_alias_invariants",
    ok: violations.length === 0,
    detail:
      violations.length === 0
        ? `${imported} legacy reviews imported; reviewer_user_id/judge_id NULL; long-review threshold exact`
        : violations.join(", "),
  };
}

async function checkBundlePiiReport(manifest: BundleManifest): Promise<Check> {
  return {
    name: "bundle_pii_report_zero",
    ok: manifest.pii.highRiskFindings === 0,
    detail:
      manifest.pii.highRiskFindings === 0
        ? `0 high-risk findings (${manifest.pii.lowRiskMasked} low-risk items masked)`
        : `${manifest.pii.highRiskFindings} high-risk findings remain`,
  };
}

async function checkSlugUniqueness(client: LibsqlClient): Promise<Check> {
  const duplicates = await client.execute(
    `SELECT slug, COUNT(*) AS count FROM works GROUP BY slug HAVING COUNT(*) > 1`,
  );
  return {
    name: "work_slug_uniqueness",
    ok: duplicates.rows.length === 0,
    detail:
      duplicates.rows.length === 0
        ? "works.slug unique"
        : duplicates.rows.map((row) => String(row.slug)).join(", "),
  };
}

async function checkSearchIndex(client: LibsqlClient, manifest: BundleManifest): Promise<Check> {
  const documents = await countWhere(client, "SELECT COUNT(*) AS count FROM search_documents");
  const fts = await countWhere(client, "SELECT COUNT(*) AS count FROM search_documents_fts");
  const works = await countWhere(client, "SELECT COUNT(*) AS count FROM works");
  // Every imported work must own one indexed document whose rowid is shared with a tokenful
  // FTS row. An operator may narrow a work to members_only after import, so coverage is
  // public documents plus legitimately restricted ones — never "every work must be public".
  // Both counts JOIN works so an orphan document cannot mask a missing work document.
  const canonical = await countWhere(
    client,
    `SELECT COUNT(*) AS count
       FROM search_documents sd
       JOIN works w ON w.id = sd.entity_id
      WHERE sd.doc_type = 'work' AND sd.visibility_scope = 'public'
        AND sd.related_work_id IS NULL AND sd.is_spoiler_zone = 0`,
  );
  const operatorRestricted = await countWhere(
    client,
    `SELECT COUNT(*) AS count
       FROM search_documents sd
       JOIN works w ON w.id = sd.entity_id
      WHERE sd.doc_type = 'work' AND sd.visibility_scope = 'members_only'
        AND sd.related_work_id IS NULL AND sd.is_spoiler_zone = 0`,
  );
  const alignedFts = await countWhere(
    client,
    `SELECT COUNT(*) AS count
       FROM search_documents sd
       JOIN works w ON w.id = sd.entity_id
       JOIN search_documents_fts f ON f.rowid = sd.rowid
      WHERE sd.doc_type = 'work' AND sd.visibility_scope IN ('public', 'members_only')
        AND sd.related_work_id IS NULL AND sd.is_spoiler_zone = 0
        AND (length(f.title_seg_tokens) > 0 OR length(f.body_seg_tokens) > 0)`,
  );
  const orphanWorkDocs = await countWhere(
    client,
    `SELECT COUNT(*) AS count
       FROM search_documents sd
       LEFT JOIN works w ON w.id = sd.entity_id
      WHERE sd.doc_type = 'work' AND w.id IS NULL`,
  );
  const invalidScope = await countWhere(
    client,
    "SELECT COUNT(*) AS count FROM search_documents WHERE doc_type = 'work' AND visibility_scope = 'published'",
  );
  const indexed = canonical + operatorRestricted;
  const ok =
    indexed === works &&
    alignedFts === indexed &&
    documents >= indexed &&
    fts >= indexed &&
    works >= manifest.works.length &&
    orphanWorkDocs === 0 &&
    invalidScope === 0;
  return {
    name: "search_index_complete",
    ok,
    detail: ok
      ? `${indexed} indexed work documents (${canonical} public / ${operatorRestricted} operator-restricted) / ${alignedFts} aligned fts rows for ${works} works`
      : `documents=${documents} canonical=${canonical} operator_restricted=${operatorRestricted} aligned_fts=${alignedFts} fts=${fts} works=${works} orphan_work_docs=${orphanWorkDocs} expected>=${manifest.works.length} invalid_scope=${invalidScope}`,
  };
}

async function checkDormantTables(client: LibsqlClient): Promise<Check> {
  const tables = [
    "lore_universes",
    "lore_entries",
    "lore_revisions",
    "work_lore_links",
    "event_participations",
    "rule_snapshots",
    "event_match_groups",
    "event_match_votes",
  ] as const;
  const counts: string[] = [];
  let ok = true;
  for (const table of tables) {
    const exists = await countWhere(
      client,
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name = ?",
      [table],
    );
    if (exists === 0) {
      ok = false;
      counts.push(`${table}=missing`);
      continue;
    }
    const count = await countWhere(client, `SELECT COUNT(*) AS count FROM ${table}`);
    if (count !== 0) ok = false;
    counts.push(`${table}=${count}`);
  }
  return { name: "dormant_tables_untouched", ok, detail: counts.join(", ") };
}

export async function runVerifyMigration(deps: VerifyDeps): Promise<VerifyMigrationResult> {
  const manifest = await readBundleManifest(deps.bundleDir);
  const checks: Check[] = [];
  checks.push(await checkBundlePiiReport(manifest));
  checks.push(await checkManifestRows(deps.client, manifest));
  checks.push(await checkForeignKeys(deps.client));
  checks.push(await checkWorksInvariants(deps.client, manifest));
  checks.push(await checkAuthorshipInvariants(deps.client, manifest));
  checks.push(await checkTenthEditionTrack(deps.client, manifest));
  checks.push(await checkWordFrequencySkipped(deps.client, manifest));
  checks.push(await checkReviewInvariants(deps.client, manifest));
  checks.push(await checkMedia(deps, manifest));
  checks.push(await scanPiiInDatabase(deps.client));
  checks.push(await checkLiteraryClock(deps.client, manifest));
  checks.push(await checkSlugUniqueness(deps.client));
  checks.push(await checkSearchIndex(deps.client, manifest));
  checks.push(await checkDormantTables(deps.client));
  return { ok: checks.every((check) => check.ok), checks };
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
  const bundleDir = readArg("bundle") ?? DEFAULT_BUNDLE_DIR;
  // Fail fast with a readable error before opening the database.
  await readBundleManifest(bundleDir);
  const { client } = await getDatabase();
  const result = await runVerifyMigration({
    client,
    storage: getStorageProvider(),
    bundleDir,
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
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
