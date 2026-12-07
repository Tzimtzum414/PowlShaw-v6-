/**
 * P2 — 04 §4 R4 publish / merge with optimistic concurrency.
 *
 * Publishing is the only path that advances `works.version`. It seals the
 * authored body through the workskin sandbox (`<script>` stripped, `ws-` CSS
 * scoped and `position:fixed` downgraded), replaces the credit list with the
 * caller's own pen names, locks the slug forever on the first publication,
 * records a revision snapshot and clears the merged whole-work drafts — all in
 * one write transaction. Event submissions are bound in the same transaction so
 * a published competition entry can never exist without its `initial_submitted_at`.
 *
 * Blind-review decision (explicit, per 05 R1/R2/R4 + D48): when the caller asks
 * for `published` and the targeted event is still in `writing`/`review` with
 * `blind_release_mode = 'at_deadline'`, the stored visibility is demoted to
 * `submitted_sealed`. The slug lock is recorded through `initial_published_at`
 * at seal time because I-05 makes the slug immutable from the first seal
 * onwards, even after the cron release flips the row to `published`.
 */
import { randomUUID } from "node:crypto";

import {
  WORK_MOTIF_TAG_MAX_LENGTH,
  type CacheTag,
  type CssSandboxWarningDto,
  type PublishWorkResultDto,
  type WorkLayout,
  type WorkTypographyConfigDto,
  type WorkVisibility,
} from "@powlshaw/contracts";

import { countWorkskinWords, sanitizeWorkDocument } from "../../lib/server/workskin-sandbox.ts";
import { withWriteTransaction } from "../auth/identity.ts";
import type { LibsqlClient } from "../db/index.ts";
import {
  isUniqueViolation,
  readNumber,
  readString,
  worksWriteFailure,
  type Executor,
  type WorksWriteFailure,
} from "./drafts.ts";
import { deriveWorkSlug, isReservedWorkSlug, normalizeWorkSlug } from "./ids.ts";
import {
  completeWorkWriteCache,
  queueWorkWriteTags,
  type WorkWriteCacheEvent,
} from "./write-cache.ts";

/** Post-`zod.parse` shape of `publishWorkInputSchema` (all defaults applied). */
export interface PublishWorkPayload {
  readonly workId?: string | undefined;
  readonly expectedVersion?: number | undefined;
  readonly slug?: string | undefined;
  readonly title: string;
  readonly subtitleHook: string;
  readonly motifTag: string;
  readonly structureMode: "single" | "multi_chapter";
  readonly contentDocJson: string | null;
  readonly contentHtml: string;
  readonly rawCustomCss: string;
  readonly layoutPreset: WorkLayout;
  readonly typographyConfig: WorkTypographyConfigDto;
  readonly colorSchemePolicy: "follow_site" | "light_only" | "custom_only";
  readonly visibility: WorkVisibility;
  readonly allowRobotsIndex: boolean;
  readonly authorSlugs: readonly string[];
  readonly eventSlug?: string | null | undefined;
  readonly trackSlug?: string | null | undefined;
  readonly isMilestone: boolean;
  readonly changeNote: string;
}

export interface PublishWorkParams {
  readonly actorId: string;
  /** `null` creates a new work; any other value must be the caller's owned work id. */
  readonly existingWorkId: string | null;
  readonly payload: PublishWorkPayload;
  readonly now?: Date;
}

export interface PublishWorkSuccess {
  readonly ok: true;
  readonly workId: string;
  readonly workSlug: string;
  readonly result: PublishWorkResultDto;
  readonly cacheTags: readonly CacheTag[];
}

export type PublishWorkOutcome = PublishWorkSuccess | WorksWriteFailure;

interface ExistingWork {
  readonly id: string;
  readonly slug: string;
  readonly visibility: WorkVisibility;
  readonly version: number;
  readonly initialPublishedAt: string | null;
  readonly sidenotesJson: string;
}

interface EventRow {
  readonly id: string;
  readonly slug: string;
  readonly status: string;
  readonly blindReleaseMode: string;
  readonly writingDeadlineAt: string | null;
}

interface TrackRow {
  readonly id: string;
  readonly trackVariant: string;
  readonly isOutOfCompBucket: number;
}

interface OwnedAuthors {
  readonly ids: readonly string[];
  readonly slugs: readonly string[];
}

interface PublishCoreSuccess {
  readonly ok: true;
  readonly workId: string;
  readonly workSlug: string;
  readonly authorSlugs: readonly string[];
  readonly events: readonly WorkWriteCacheEvent[];
  readonly result: PublishWorkResultDto;
}

type PublishCoreOutcome = PublishCoreSuccess | WorksWriteFailure;

interface PublishDatabaseInput {
  readonly actorId: string;
  readonly workId: string;
  readonly workSlug: string;
  readonly existing: ExistingWork | null;
  readonly payload: PublishWorkPayload;
  readonly authorSlugs: readonly string[];
  readonly contentHtml: string;
  readonly compiledCss: string;
  readonly wordCount: number;
  readonly cssWarnings: readonly CssSandboxWarningDto[];
  readonly now: Date;
}

const PUBLISH_LIKE_VISIBILITIES: ReadonlySet<WorkVisibility> = new Set<WorkVisibility>([
  "published",
  "members_only",
  "submitted_sealed",
]);

const RETENTION_LIMIT = 30;

function isPublishedLike(visibility: WorkVisibility): boolean {
  return PUBLISH_LIKE_VISIBILITIES.has(visibility);
}

function dedupeAuthorSlugs(slugs: readonly string[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const raw of slugs) {
    const slug = raw.trim();
    if (slug.length === 0 || seen.has(slug)) continue;
    seen.add(slug);
    ordered.push(slug);
  }
  return ordered;
}

async function loadExistingWork(client: Executor, workId: string): Promise<ExistingWork | null> {
  const result = await client.execute({
    sql: `SELECT id, slug, visibility, version, initial_published_at, sidenotes_json
            FROM works WHERE id = ? LIMIT 1`,
    args: [workId],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: readString(row["id"]),
    slug: readString(row["slug"]),
    visibility: readString(row["visibility"]) as WorkVisibility,
    version: readNumber(row["version"]),
    initialPublishedAt:
      row["initial_published_at"] === null ? null : readString(row["initial_published_at"]),
    sidenotesJson: readString(row["sidenotes_json"]),
  };
}

async function isWorkOwner(client: Executor, workId: string, actorId: string): Promise<boolean> {
  const result = await client.execute({
    sql: `SELECT 1 AS owned
            FROM work_authors wa
            JOIN authors a ON a.id = wa.author_id
           WHERE wa.work_id = ?
             AND wa.role = 'owner'
             AND a.claimed_by_user_id = ?
           LIMIT 1`,
    args: [workId, actorId],
  });
  return result.rows.length > 0;
}

async function slugTaken(client: Executor, slug: string): Promise<boolean> {
  const result = await client.execute({
    sql: "SELECT 1 AS taken FROM works WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  return result.rows.length > 0;
}

type SlugDecision =
  | { readonly ok: true; readonly slug: string }
  | {
      readonly ok: false;
      readonly failure: WorksWriteFailure;
    };

async function resolveTargetSlug(
  client: Executor,
  existing: ExistingWork | null,
  payload: PublishWorkPayload,
): Promise<SlugDecision> {
  if (existing !== null) {
    const locked =
      existing.visibility === "submitted_sealed" || existing.initialPublishedAt !== null;
    if (payload.slug === undefined) return { ok: true, slug: existing.slug };
    const normalized = normalizeWorkSlug(payload.slug);
    if (normalized === null || normalized.length < 2 || isReservedWorkSlug(normalized)) {
      return { ok: false, failure: worksWriteFailure("invalid_input", 400) };
    }
    if (normalized === existing.slug) return { ok: true, slug: existing.slug };
    if (locked) return { ok: false, failure: worksWriteFailure("slug_immutable", 409) };
    if (await slugTaken(client, normalized)) {
      return { ok: false, failure: worksWriteFailure("slug_taken", 409) };
    }
    return { ok: true, slug: normalized };
  }

  if (payload.slug !== undefined) {
    const normalized = normalizeWorkSlug(payload.slug);
    if (normalized === null || normalized.length < 2 || isReservedWorkSlug(normalized)) {
      return { ok: false, failure: worksWriteFailure("invalid_input", 400) };
    }
    if (await slugTaken(client, normalized)) {
      return { ok: false, failure: worksWriteFailure("slug_taken", 409) };
    }
    return { ok: true, slug: normalized };
  }

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = deriveWorkSlug(payload.title, randomUUID());
    if (!(await slugTaken(client, candidate))) return { ok: true, slug: candidate };
  }
  return { ok: false, failure: worksWriteFailure("slug_taken", 409) };
}

async function isAdminUser(client: Executor, userId: string): Promise<boolean> {
  const result = await client.execute({
    sql: "SELECT role FROM users WHERE id = ? LIMIT 1",
    args: [userId],
  });
  const row = result.rows[0];
  return row !== undefined && readString(row["role"]) === "admin";
}

/**
 * D48: an existing coauthor's pen name may belong to another user. Republishing
 * the same credit list must not 403; only pen names that are *newly added* to an
 * existing work must be claimed by the actor (admins are exempt).
 */
async function loadOwnedAuthors(
  client: Executor,
  slugs: readonly string[],
  actorId: string,
  alreadyCredited: ReadonlySet<string>,
  actorIsAdmin: boolean,
): Promise<OwnedAuthors | WorksWriteFailure> {
  const placeholders = slugs.map(() => "?").join(", ");
  const result = await client.execute({
    sql: `SELECT id, slug, claimed_by_user_id FROM authors WHERE slug IN (${placeholders})`,
    args: [...slugs],
  });
  const bySlug = new Map<string, { id: string; claimedBy: string | null }>();
  for (const row of result.rows) {
    bySlug.set(readString(row["slug"]), {
      id: readString(row["id"]),
      claimedBy: row["claimed_by_user_id"] === null ? null : readString(row["claimed_by_user_id"]),
    });
  }
  const ids: string[] = [];
  const ordered: string[] = [];
  for (const slug of slugs) {
    const author = bySlug.get(slug);
    if (!author) {
      return worksWriteFailure("author_not_owned", 403);
    }
    const retainedCredit = author.claimedBy !== actorId && alreadyCredited.has(author.id);
    if (author.claimedBy !== actorId && !retainedCredit && !actorIsAdmin) {
      return worksWriteFailure("author_not_owned", 403);
    }
    ids.push(author.id);
    ordered.push(slug);
  }
  return { ids, slugs: ordered };
}

interface ExistingCredit {
  readonly sortOrder: number;
  readonly role: string;
  readonly postscript: string;
  readonly stageAlias: string | null;
  readonly isRevealed: number;
}

/**
 * D48/I-05: a republish must never reset blind-review aliases or coauthor
 * postscripts. Existing credits are read before the delete/insert and their
 * visibility-relevant columns are carried over for every retained pen name.
 */
async function loadExistingCredits(
  client: Executor,
  workId: string,
): Promise<Map<string, ExistingCredit>> {
  const result = await client.execute({
    sql: `SELECT author_id, sort_order, role, coauthor_postscript_md,
                 stage_alias_code, is_revealed
            FROM work_authors WHERE work_id = ?`,
    args: [workId],
  });
  const credits = new Map<string, ExistingCredit>();
  for (const row of result.rows) {
    credits.set(readString(row["author_id"]), {
      sortOrder: readNumber(row["sort_order"]),
      role: readString(row["role"]),
      postscript: readString(row["coauthor_postscript_md"]),
      stageAlias: row["stage_alias_code"] === null ? null : readString(row["stage_alias_code"]),
      isRevealed: readNumber(row["is_revealed"]),
    });
  }
  return credits;
}

interface EventDecision {
  readonly event: EventRow | null;
  readonly track: TrackRow | null;
}

async function resolveEvent(
  client: Executor,
  payload: PublishWorkPayload,
): Promise<{ ok: true; decision: EventDecision } | { ok: false; failure: WorksWriteFailure }> {
  const eventSlug = payload.eventSlug ?? null;
  if (eventSlug === null) {
    return { ok: true, decision: { event: null, track: null } };
  }
  const eventResult = await client.execute({
    sql: `SELECT id, slug, status, blind_release_mode, writing_deadline_at
            FROM events WHERE slug = ? LIMIT 1`,
    args: [eventSlug],
  });
  const eventRow = eventResult.rows[0];
  if (!eventRow) return { ok: false, failure: worksWriteFailure("event_not_found", 404) };
  const event: EventRow = {
    id: readString(eventRow["id"]),
    slug: readString(eventRow["slug"]),
    status: readString(eventRow["status"]),
    blindReleaseMode: readString(eventRow["blind_release_mode"]),
    writingDeadlineAt:
      eventRow["writing_deadline_at"] === null ? null : readString(eventRow["writing_deadline_at"]),
  };

  const trackSlug = payload.trackSlug ?? null;
  if (trackSlug !== null) {
    const trackResult = await client.execute({
      sql: `SELECT id, track_variant, is_out_of_comp_bucket
              FROM event_tracks WHERE event_id = ? AND slug = ? LIMIT 1`,
      args: [event.id, trackSlug],
    });
    const trackRow = trackResult.rows[0];
    if (!trackRow) return { ok: false, failure: worksWriteFailure("track_not_found", 400) };
    return { ok: true, decision: { event, track: toTrack(trackRow) } };
  }

  const defaultResult = await client.execute({
    sql: `SELECT id, track_variant, is_out_of_comp_bucket
            FROM event_tracks
           WHERE event_id = ?
           ORDER BY is_out_of_comp_bucket ASC, sort_order ASC, id ASC
           LIMIT 1`,
    args: [event.id],
  });
  const defaultRow = defaultResult.rows[0];
  if (!defaultRow) return { ok: false, failure: worksWriteFailure("track_not_found", 400) };
  return { ok: true, decision: { event, track: toTrack(defaultRow) } };
}

function toTrack(row: Record<string, unknown>): TrackRow {
  return {
    id: readString(row["id"]),
    trackVariant: readString(row["track_variant"]),
    isOutOfCompBucket: readNumber(row["is_out_of_comp_bucket"]),
  };
}

/** D48: a blind event that is still collecting/reviewing seals the work body. */
function decideVisibility(requested: WorkVisibility, event: EventRow | null): WorkVisibility {
  if (event === null || requested !== "published") return requested;
  const blindActive =
    event.blindReleaseMode === "at_deadline" &&
    (event.status === "writing" || event.status === "review");
  return blindActive ? "submitted_sealed" : requested;
}

/** 05 R2/R4: out-of-comp bucket tracks and late submissions stay unranked. */
function computeOutOfComp(track: TrackRow | null, event: EventRow, nowIso: string): boolean {
  if (track === null) return false;
  if (track.isOutOfCompBucket === 1 || track.trackVariant === "out_of_comp") return true;
  if (event.writingDeadlineAt === null) return false;
  const deadlineMs = Date.parse(event.writingDeadlineAt);
  return Number.isFinite(deadlineMs) && Date.parse(nowIso) > deadlineMs;
}

async function publishIntoDatabase(
  client: LibsqlClient,
  input: PublishDatabaseInput,
): Promise<PublishCoreOutcome> {
  const nowIso = input.now.toISOString();
  try {
    return await withWriteTransaction(client, async (tx) => {
      const current = input.existing === null ? null : await loadExistingWork(tx, input.workId);
      if (input.existing !== null && current === null) {
        return worksWriteFailure("not_found", 404);
      }
      if (current !== null) {
        if (
          input.payload.expectedVersion !== undefined &&
          input.payload.expectedVersion !== current.version
        ) {
          return worksWriteFailure("version_conflict", 409, current.version);
        }
        const lockedNow =
          current.visibility === "submitted_sealed" || current.initialPublishedAt !== null;
        if (lockedNow && input.payload.slug !== undefined) {
          const normalized = normalizeWorkSlug(input.payload.slug);
          if (normalized !== null && normalized !== current.slug) {
            return worksWriteFailure("slug_immutable", 409);
          }
        }
      }

      const existingCredits =
        current === null
          ? new Map<string, ExistingCredit>()
          : await loadExistingCredits(tx, input.workId);
      const actorIsAdmin = await isAdminUser(tx, input.actorId);
      const authors = await loadOwnedAuthors(
        tx,
        input.authorSlugs,
        input.actorId,
        new Set(existingCredits.keys()),
        actorIsAdmin,
      );
      if (!("ids" in authors)) return authors;
      if (current !== null && current.visibility === "submitted_sealed") {
        const existingIds = [...existingCredits.keys()].sort().join("|");
        const submittedIds = [...authors.ids].sort().join("|");
        if (existingIds !== submittedIds) {
          return worksWriteFailure("authors_immutable", 409);
        }
      }

      if (input.payload.structureMode === "multi_chapter") {
        if (current === null) return worksWriteFailure("chapters_required", 400);
        const chapterResult = await tx.execute({
          sql: `SELECT COUNT(*) AS count FROM work_chapters
                 WHERE work_id = ? AND visibility = 'published'`,
          args: [input.workId],
        });
        if (readNumber(chapterResult.rows[0]?.["count"]) === 0) {
          return worksWriteFailure("chapters_required", 400);
        }
      }

      const eventOutcome = await resolveEvent(tx, input.payload);
      if (!eventOutcome.ok) return eventOutcome.failure;
      const { event, track } = eventOutcome.decision;

      const requestedVisibility = decideVisibility(input.payload.visibility, event);
      // D48/I-07: sealing is one-way until the system release path runs; an
      // ordinary publish must never unseal a blind work, even without an event.
      const finalVisibility =
        current?.visibility === "submitted_sealed" ? "submitted_sealed" : requestedVisibility;
      const assignedOutOfComp = event === null ? false : computeOutOfComp(track, event, nowIso);
      const nextVersion = current === null ? 1 : current.version + 1;
      const initialPublishedAt =
        current?.initialPublishedAt ?? (isPublishedLike(finalVisibility) ? nowIso : null);
      const typographyJson = JSON.stringify(input.payload.typographyConfig);
      const sidenotesJson = current?.sidenotesJson ?? "[]";

      if (current === null) {
        await tx.execute({
          sql: `INSERT INTO works
                  (id, slug, title, subtitle_hook, motif_tag, structure_mode, toc_json,
                   content_html, content_doc_json, sidenotes_json, word_count, layout_preset,
                   typography_config_json, raw_custom_css, compiled_scoped_css,
                   color_scheme_policy, bgm_meta_json, attachment_keys_json, lore_universe_id,
                   visibility, allow_robots_index, needs_search_reindex, version,
                   initial_published_at, content_updated_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '[]', NULL,
                        ?, ?, 1, 1, ?, ?, ?)`,
          args: [
            input.workId,
            input.workSlug,
            input.payload.title,
            input.payload.subtitleHook,
            input.payload.motifTag,
            input.payload.structureMode,
            input.contentHtml,
            input.payload.contentDocJson,
            sidenotesJson,
            input.wordCount,
            input.payload.layoutPreset,
            typographyJson,
            input.payload.rawCustomCss,
            input.compiledCss,
            input.payload.colorSchemePolicy,
            finalVisibility,
            input.payload.allowRobotsIndex ? 1 : 0,
            initialPublishedAt,
            nowIso,
            nowIso,
          ],
        });
      } else {
        const updated = await tx.execute({
          sql: `UPDATE works
                   SET slug = ?, title = ?, subtitle_hook = ?, motif_tag = ?,
                       structure_mode = ?, content_html = ?, content_doc_json = ?,
                       sidenotes_json = ?, word_count = ?, layout_preset = ?,
                       typography_config_json = ?, raw_custom_css = ?, compiled_scoped_css = ?,
                       color_scheme_policy = ?, visibility = ?, allow_robots_index = ?,
                       needs_search_reindex = 1, version = ?, initial_published_at = ?,
                       content_updated_at = ?
                 WHERE id = ? AND version = ?`,
          args: [
            input.workSlug,
            input.payload.title,
            input.payload.subtitleHook,
            input.payload.motifTag,
            input.payload.structureMode,
            input.contentHtml,
            input.payload.contentDocJson,
            sidenotesJson,
            input.wordCount,
            input.payload.layoutPreset,
            typographyJson,
            input.payload.rawCustomCss,
            input.compiledCss,
            input.payload.colorSchemePolicy,
            finalVisibility,
            input.payload.allowRobotsIndex ? 1 : 0,
            nextVersion,
            initialPublishedAt,
            nowIso,
            input.workId,
            current.version,
          ],
        });
        if (updated.rowsAffected === 0) {
          const fresh = await loadExistingWork(tx, input.workId);
          return worksWriteFailure("version_conflict", 409, fresh?.version ?? current.version);
        }
      }

      await tx.execute({
        sql: "DELETE FROM work_authors WHERE work_id = ?",
        args: [input.workId],
      });
      for (let index = 0; index < authors.ids.length; index += 1) {
        const authorId = authors.ids[index] ?? "";
        const preserved = existingCredits.get(authorId);
        await tx.execute({
          sql: `INSERT INTO work_authors
                  (id, work_id, author_id, sort_order, role, coauthor_postscript_md,
                   stage_alias_code, is_revealed)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            randomUUID(),
            input.workId,
            authorId,
            preserved?.sortOrder ?? index,
            preserved?.role ?? (index === 0 ? "owner" : "coauthor"),
            preserved?.postscript ?? "",
            preserved?.stageAlias ?? null,
            preserved?.isRevealed ?? 1,
          ],
        });
      }

      let isFirstEventSubmission = false;
      if (event !== null && track !== null) {
        const inserted = await tx.execute({
          sql: `INSERT OR IGNORE INTO event_submissions
                  (id, event_id, track_id, match_group_id, work_id, initial_submitted_at,
                   advancement_status, selected_keywords_json, sort_order)
                VALUES (?, ?, ?, NULL, ?, ?, 'none', '[]', 0)`,
          args: [randomUUID(), event.id, track.id, input.workId, nowIso],
        });
        isFirstEventSubmission = inserted.rowsAffected > 0;
      }

      await tx.execute({
        sql: `INSERT INTO work_revisions
                (id, work_id, chapter_id, editor_user_id, snapshot_title, snapshot_html,
                 snapshot_raw_custom_css, snapshot_scoped_css, snapshot_sidenotes_json,
                 snapshot_typography_config_json, snapshot_doc_json, is_milestone,
                 change_note, created_at)
              VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          randomUUID(),
          input.workId,
          input.actorId,
          input.payload.title,
          input.contentHtml,
          input.payload.rawCustomCss,
          input.compiledCss,
          sidenotesJson,
          typographyJson,
          input.payload.contentDocJson,
          input.payload.isMilestone ? 1 : 0,
          input.payload.changeNote,
          nowIso,
        ],
      });
      // Retention is keyed by (work_id, chapter_id): this whole-work publish path
      // only ever writes chapter_id IS NULL rows, so per-chapter revision history
      // written by chapter routes is pruned there with the same 30-row rule.
      await tx.execute({
        sql: `DELETE FROM work_revisions
               WHERE work_id = ?
                 AND chapter_id IS NULL
                 AND is_milestone = 0
                 AND id NOT IN (
                   SELECT id FROM work_revisions
                    WHERE work_id = ? AND chapter_id IS NULL AND is_milestone = 0
                    ORDER BY created_at DESC, id DESC
                    LIMIT ?
                 )`,
        args: [input.workId, input.workId, RETENTION_LIMIT],
      });

      await tx.execute({
        sql: "DELETE FROM work_drafts WHERE work_id = ? AND chapter_id IS NULL",
        args: [input.workId],
      });

      return {
        ok: true as const,
        workId: input.workId,
        workSlug: input.workSlug,
        authorSlugs: authors.slugs,
        events: event === null ? [] : [{ id: event.id, slug: event.slug }],
        result: {
          workSlug: input.workSlug,
          version: nextVersion,
          visibility: finalVisibility,
          isFirstEventSubmission,
          assignedOutOfComp,
          cssWarnings: input.cssWarnings,
        },
      };
    });
  } catch (error) {
    if (isUniqueViolation(error, "works.slug")) {
      return worksWriteFailure("slug_taken", 409);
    }
    if (isUniqueViolation(error, "event_submissions")) {
      return worksWriteFailure("event_conflict", 409);
    }
    throw error;
  }
}

async function finalizePublish(
  client: LibsqlClient,
  outcome: PublishCoreOutcome,
  scope: {
    readonly workSlug: string;
    readonly authorSlugs: readonly string[];
    readonly events: readonly WorkWriteCacheEvent[];
  },
  now: Date,
): Promise<PublishWorkOutcome> {
  if (!outcome.ok) return outcome;
  const merge = await queueWorkWriteTags(
    client,
    { workSlug: scope.workSlug, authorSlugs: scope.authorSlugs, events: scope.events },
    now,
  );
  const tags = await completeWorkWriteCache(client, merge, now);
  return { ...outcome, cacheTags: tags };
}

export async function publishWork(
  client: LibsqlClient,
  params: PublishWorkParams,
): Promise<PublishWorkOutcome> {
  const now = params.now ?? new Date();
  const payload = params.payload;
  const authorSlugs = dedupeAuthorSlugs(payload.authorSlugs);
  if (authorSlugs.length === 0 || payload.authorSlugs.length > 12) {
    return worksWriteFailure("invalid_input", 400);
  }
  if (payload.title.trim().length === 0) return worksWriteFailure("invalid_input", 400);
  if (payload.motifTag.length > WORK_MOTIF_TAG_MAX_LENGTH) {
    return worksWriteFailure("invalid_input", 400);
  }
  const hasTrack = payload.trackSlug !== undefined && payload.trackSlug !== null;
  const hasEvent = payload.eventSlug !== undefined && payload.eventSlug !== null;
  if (hasTrack && !hasEvent) return worksWriteFailure("invalid_input", 400);

  const existing =
    params.existingWorkId === null ? null : await loadExistingWork(client, params.existingWorkId);
  if (params.existingWorkId !== null && existing === null) {
    return worksWriteFailure("not_found", 404);
  }
  if (existing !== null && !(await isWorkOwner(client, existing.id, params.actorId))) {
    return worksWriteFailure("forbidden", 403);
  }

  const slugDecision = await resolveTargetSlug(client, existing, payload);
  if (!slugDecision.ok) return slugDecision.failure;

  const workId = existing?.id ?? randomUUID();
  const sanitized = sanitizeWorkDocument(
    { html: payload.contentHtml, css: payload.rawCustomCss },
    {
      workId,
      workSlug: slugDecision.slug,
      colorSchemePolicy: payload.colorSchemePolicy,
    },
  );
  const wordCount = countWorkskinWords(sanitized.html);
  let databaseInput: PublishDatabaseInput = {
    actorId: params.actorId,
    workId,
    workSlug: slugDecision.slug,
    existing,
    payload,
    authorSlugs,
    contentHtml: sanitized.html,
    compiledCss: sanitized.css,
    wordCount,
    cssWarnings: sanitized.warnings,
    now,
  };

  if (existing !== null) {
    const core = await publishIntoDatabase(client, databaseInput);
    return finalizePublish(
      client,
      core,
      {
        workSlug: slugDecision.slug,
        authorSlugs,
        events: core.ok ? core.events : [],
      },
      now,
    );
  }

  // A derived slug is the only retryable UNIQUE collision: regenerate entropy
  // and rerun the whole transaction (the failed attempt rolled back).
  const explicitSlug = payload.slug !== undefined;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidateDecision =
      attempt === 0 ? slugDecision : await resolveTargetSlug(client, null, payload);
    if (!candidateDecision.ok) return candidateDecision.failure;
    if (attempt > 0) {
      const retried = sanitizeWorkDocument(
        { html: payload.contentHtml, css: payload.rawCustomCss },
        {
          workId,
          workSlug: candidateDecision.slug,
          colorSchemePolicy: payload.colorSchemePolicy,
        },
      );
      databaseInput = {
        ...databaseInput,
        workSlug: candidateDecision.slug,
        contentHtml: retried.html,
        compiledCss: retried.css,
        cssWarnings: retried.warnings,
        wordCount: countWorkskinWords(retried.html),
      };
    }
    const core = await publishIntoDatabase(client, databaseInput);
    if (core.ok) {
      return finalizePublish(
        client,
        core,
        {
          workSlug: core.workSlug,
          authorSlugs,
          events: core.events,
        },
        now,
      );
    }
    if (core.code === "slug_taken" && !explicitSlug) continue;
    return core;
  }
  return worksWriteFailure("slug_taken", 409);
}
