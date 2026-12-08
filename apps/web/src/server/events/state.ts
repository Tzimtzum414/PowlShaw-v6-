/**
 * P4 — 05 §2 R1/R3: human-driven event state machine.
 *
 * Every transition is a compare-and-swap on `events.version` inside one write
 * transaction. Destructive/irreversible moves (review→talk→archived) are
 * explicit staff actions; nothing here reads or writes the eight D73 dormant
 * tables (`event_participations`, `rule_snapshots`, ...).
 */
import { randomUUID } from "node:crypto";

import {
  cacheTag,
  validateEventCapabilities,
  type CacheTag,
  type EventStatus,
  type UpsertEventInput,
  type AppendEventErratumInput,
} from "@powlshaw/contracts";

import { withWriteTransaction } from "../auth/identity.ts";
import { mergePendingTagsInTransaction } from "../cache/pending-tags.ts";
import type { LibsqlClient } from "../db/index.ts";
import { hasNeutralTrustee, isAdminEngagedWithEvent } from "./conflicts.ts";
import { scheduleRevealSearchReindex } from "./reveal-drain.ts";
import { releaseEventSealsInTransaction, revealEventCreditsInTransaction } from "./reveal.ts";
import { eventDeadlineReached, readEventVisibility } from "./visibility.ts";

export type EventWriteErrorCode =
  | "invalid_input"
  | "forbidden"
  | "not_found"
  | "version_conflict"
  | "invalid_transition"
  | "deadline_not_reached"
  | "deadline_not_extended"
  | "has_submissions"
  | "no_eligible_curator"
  | "deferred_dimension"
  | "immutable_after_start"
  | "slug_taken"
  | "parent_not_found";

export interface EventWriteFailure {
  readonly ok: false;
  readonly code: EventWriteErrorCode;
  readonly status: number;
  readonly currentVersion?: number;
  readonly reason?: string;
}

export function eventWriteFailure(
  code: EventWriteErrorCode,
  status: number,
  extra: { currentVersion?: number; reason?: string } = {},
): EventWriteFailure {
  return { ok: false, code, status, ...extra };
}

interface StaffRow {
  readonly role: "member" | "curator" | "admin";
}

type EventStateRow = {
  readonly id: string;
  readonly slug: string;
  readonly status: EventStatus;
  readonly version: number;
  readonly parent_event_id: string | null;
  readonly category: "powlshaw_main" | "special_event";
  readonly edition_number: number | null;
  readonly blind_release_mode: "immediate" | "at_deadline";
  readonly capabilities_config_json: string;
  readonly writing_deadline_at: string | null;
  readonly review_deadline_at: string | null;
  readonly errata_log_json: string;
};

const UTC_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** `05 §2` UTC guard: every persisted deadline is an ISO string with millisecond precision. */
export function normalizeUtcMilliseconds(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (!UTC_MS.test(value)) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  const iso = parsed.toISOString();
  return iso === value ? iso : null;
}

export async function loadStaffRole(
  tx: Pick<LibsqlClient, "execute">,
  actorId: string,
): Promise<StaffRow["role"] | null> {
  const result = await tx.execute({
    sql: `SELECT role FROM users
           WHERE id = ? AND status = 'active' AND is_active = 1
           LIMIT 1`,
    args: [actorId],
  });
  const role = result.rows[0]?.["role"];
  return role === "admin" || role === "curator" ? role : role === "member" ? "member" : null;
}

async function loadEventBySlug(
  tx: Pick<LibsqlClient, "execute">,
  slug: string,
): Promise<EventStateRow | null> {
  const result = await tx.execute({
    sql: `SELECT id, slug, status, version, parent_event_id, category, edition_number,
                 blind_release_mode, capabilities_config_json, writing_deadline_at,
                 review_deadline_at, errata_log_json
            FROM events WHERE slug = ? LIMIT 1`,
    args: [slug],
  });
  const row = result.rows[0];
  if (!row) return null;
  return row as unknown as EventStateRow;
}

async function countSubmissions(
  tx: Pick<LibsqlClient, "execute">,
  eventId: string,
): Promise<number> {
  const result = await tx.execute({
    sql: "SELECT COUNT(*) AS n FROM event_submissions WHERE event_id = ? AND advancement_status <> 'withdrawn'",
    args: [eventId],
  });
  return Number(result.rows[0]?.["n"] ?? 0);
}

function readCapabilities(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function assertCapabilities(text: string): EventWriteFailure | null {
  const parsed = readCapabilities(text);
  const result = validateEventCapabilities(parsed);
  if (result.ok) return null;
  return eventWriteFailure("deferred_dimension", 400, { reason: result.reason });
}

function eventTags(slug: string, eventId: string): CacheTag[] {
  return [
    cacheTag.event(slug),
    cacheTag.eventsIndex(),
    cacheTag.reviewsIndex(),
    cacheTag.reviews(eventId),
    cacheTag.home(),
    cacheTag.feed(),
  ];
}

function dedupeTags(tags: readonly string[]): CacheTag[] {
  return [...new Set(tags)] as CacheTag[];
}

function normalizeDeadline(
  value: string | null | undefined,
  field: string,
): { ok: true; value: string | null } | { ok: false; failure: EventWriteFailure } {
  const normalized = normalizeUtcMilliseconds(value);
  if (value !== null && value !== undefined && normalized === null) {
    return {
      ok: false,
      failure: eventWriteFailure("invalid_input", 400, { reason: `invalid_utc_ms:${field}` }),
    };
  }
  return { ok: true, value: normalized };
}

export interface EventWriteSuccessBase {
  readonly eventId: string;
  readonly eventSlug: string;
  readonly status: EventStatus;
  readonly version: number;
  readonly cacheTags: readonly CacheTag[];
}

export interface CreateEventSuccess extends EventWriteSuccessBase {
  readonly ok: true;
}

export interface EventAdvanceSuccess extends EventWriteSuccessBase {
  readonly ok: true;
  readonly revealedWorks: number;
  readonly releasedWorks: number;
}

export type CreateEventOutcome = CreateEventSuccess | EventWriteFailure;
export type UpdateEventOutcome = CreateEventSuccess | EventWriteFailure;
export type AdvanceEventOutcome = EventAdvanceSuccess | EventWriteFailure;
export type AppendErratumOutcome =
  (EventWriteSuccessBase & { ok: true; errataCount: number }) | EventWriteFailure;

export interface AdvanceEventParams {
  readonly actorId: string;
  readonly eventSlug: string;
  readonly targetStatus: EventStatus;
  readonly expectedVersion: number;
  /** Required for `review → writing`: the new writing deadline must move forward. */
  readonly newWritingDeadlineAt?: string | null;
  readonly now?: Date;
}

/**
 * R1: prep→writing→review→(talk)→archived. Backward edges exist only when the
 * guard holds (writing→prep with zero submissions; review→writing with an
 * explicit, forward deadline extension).
 */
export async function advanceEvent(
  client: LibsqlClient,
  params: AdvanceEventParams,
): Promise<AdvanceEventOutcome> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const outcome = await withWriteTransaction(client, async (tx): Promise<AdvanceEventOutcome> => {
    const role = await loadStaffRole(tx, params.actorId);
    if (role !== "admin" && role !== "curator") {
      return eventWriteFailure("forbidden", 403);
    }
    const event = await loadEventBySlug(tx, params.eventSlug);
    if (!event) return eventWriteFailure("not_found", 404);
    if (event.version !== params.expectedVersion) {
      return eventWriteFailure("version_conflict", 409, { currentVersion: event.version });
    }

    const from = event.status;
    const to = params.targetStatus;
    const allowed =
      (from === "prep" && to === "writing") ||
      (from === "writing" && to === "prep") ||
      (from === "writing" && to === "review") ||
      (from === "review" && to === "writing") ||
      (from === "review" && to === "talk") ||
      (from === "talk" && to === "archived");
    if (!allowed) {
      return eventWriteFailure("invalid_transition", 409, { reason: `${from}->${to}` });
    }

    const stageAnonymous =
      readEventVisibility(event.capabilities_config_json).visibilityMode === "stage_anonymous";
    if (
      from === "prep" &&
      to === "writing" &&
      (stageAnonymous || event.blind_release_mode === "at_deadline")
    ) {
      if (!(await hasNeutralTrustee(tx, event.id))) {
        return eventWriteFailure("no_eligible_curator", 409);
      }
    }

    if (from === "writing" && to === "prep") {
      const submissions = await countSubmissions(tx, event.id);
      if (submissions > 0) return eventWriteFailure("has_submissions", 409);
    }

    if (from === "writing" && to === "review") {
      if (!eventDeadlineReached(event.writing_deadline_at, now)) {
        return eventWriteFailure("deadline_not_reached", 409);
      }
    }

    let nextWritingDeadline: string | null = event.writing_deadline_at;
    if (from === "review" && to === "writing") {
      const extended = normalizeDeadline(params.newWritingDeadlineAt, "newWritingDeadlineAt");
      if (!extended.ok) return extended.failure;
      if (extended.value === null || extended.value <= nowIso) {
        return eventWriteFailure("deadline_not_extended", 409);
      }
      if (
        event.writing_deadline_at !== null &&
        Date.parse(extended.value) <= Date.parse(event.writing_deadline_at)
      ) {
        return eventWriteFailure("deadline_not_extended", 409);
      }
      nextWritingDeadline = extended.value;
    }

    if (from === "review" && to === "talk") {
      if (
        !eventDeadlineReached(event.review_deadline_at, now) ||
        (event.writing_deadline_at !== null &&
          !eventDeadlineReached(event.writing_deadline_at, now))
      ) {
        return eventWriteFailure("deadline_not_reached", 409);
      }
      const hasBlindEntries =
        stageAnonymous ||
        event.blind_release_mode === "at_deadline" ||
        (
          await tx.execute({
            sql: `SELECT 1 FROM event_submissions es JOIN works w ON w.id = es.work_id
                 WHERE es.event_id = ? AND es.advancement_status <> 'withdrawn'
                   AND (w.visibility = 'submitted_sealed' OR EXISTS (
                     SELECT 1 FROM work_authors wa WHERE wa.work_id = w.id AND wa.is_revealed <> 1
                   )) LIMIT 1`,
            args: [event.id],
          })
        ).rows.length > 0;
      if (hasBlindEntries && (await isAdminEngagedWithEvent(tx, event.id, params.actorId))) {
        return eventWriteFailure("forbidden", 403);
      }
    }

    const nextVersion = event.version + 1;
    const update = await tx.execute({
      sql: `UPDATE events
               SET status = ?, version = ?, writing_deadline_at = ?
             WHERE id = ? AND version = ?`,
      args: [to, nextVersion, nextWritingDeadline, event.id, event.version],
    });
    if (update.rowsAffected === 0) {
      return eventWriteFailure("version_conflict", 409, { currentVersion: event.version });
    }

    const tags: string[] = eventTags(event.slug, event.id);
    const released =
      to === "review" || to === "talk"
        ? await releaseEventSealsInTransaction(tx, event.id, nowIso)
        : [];
    for (const slug of released) tags.push(cacheTag.work(slug));
    if (released.length > 0) tags.push(cacheTag.home(), cacheTag.feed());

    const reveal = to === "talk" ? await revealEventCreditsInTransaction(tx, event.id) : null;
    for (const tag of reveal?.cacheTags ?? []) tags.push(tag);

    const merge = await mergePendingTagsInTransaction(tx, dedupeTags(tags), now);
    return {
      ok: true as const,
      eventId: event.id,
      eventSlug: event.slug,
      status: to,
      version: nextVersion,
      revealedWorks: reveal?.revealedWorks ?? 0,
      releasedWorks: released.length,
      cacheTags: merge.requested,
    };
  });
  if (outcome.ok && (outcome.revealedWorks > 0 || outcome.releasedWorks > 0)) {
    scheduleRevealSearchReindex(client);
  }
  return outcome;
}

export async function createEvent(
  client: LibsqlClient,
  actorId: string,
  input: UpsertEventInput,
  now = new Date(),
): Promise<CreateEventOutcome> {
  const writeDeadline = normalizeDeadline(input.writingDeadlineAt, "writingDeadlineAt");
  if (!writeDeadline.ok) return writeDeadline.failure;
  const reviewDeadline = normalizeDeadline(input.reviewDeadlineAt, "reviewDeadlineAt");
  if (!reviewDeadline.ok) return reviewDeadline.failure;
  const capabilitiesJson = JSON.stringify(input.capabilities ?? {});
  const deferred = assertCapabilities(capabilitiesJson);
  if (deferred) return deferred;

  return withWriteTransaction(client, async (tx) => {
    const role = await loadStaffRole(tx, actorId);
    if (role !== "admin" && role !== "curator") return eventWriteFailure("forbidden", 403);

    const existing = await tx.execute({
      sql: "SELECT 1 FROM events WHERE slug = ? LIMIT 1",
      args: [input.slug],
    });
    if (existing.rows.length > 0) return eventWriteFailure("slug_taken", 409);

    let parentId: string | null = null;
    if (input.parentEventSlug !== null && input.parentEventSlug !== undefined) {
      const parent = await loadEventBySlug(tx, input.parentEventSlug);
      if (!parent) return eventWriteFailure("parent_not_found", 400);
      parentId = parent.id;
    }

    const id = randomUUID();
    const nowIso = now.toISOString();
    await tx.execute({
      sql: `INSERT INTO events
              (id, parent_event_id, slug, title, category, edition_number, round_code, status,
               version, cron_notified_flags, blind_release_mode, require_submission_audit,
               enable_pass_ticket, capabilities_config_json, manifesto_markdown,
               errata_log_json, writing_deadline_at, review_deadline_at, emblem_asset_key,
               cover_numeral, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'prep', 1, 0, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?)`,
      args: [
        id,
        parentId,
        input.slug,
        input.title,
        input.category,
        input.editionNumber ?? null,
        input.roundCode ?? null,
        input.blindReleaseMode ?? "immediate",
        (input.requireSubmissionAudit ?? false) ? 1 : 0,
        (input.enablePassTicket ?? false) ? 1 : 0,
        capabilitiesJson,
        input.manifestoMarkdown ?? "",
        writeDeadline.value,
        reviewDeadline.value,
        input.emblemAssetKey ?? null,
        input.coverNumeral ?? null,
        nowIso,
      ],
    });
    const merge = await mergePendingTagsInTransaction(
      tx,
      dedupeTags(eventTags(input.slug, id)),
      now,
    );
    return {
      ok: true as const,
      eventId: id,
      eventSlug: input.slug,
      status: "prep" as const,
      version: 1,
      cacheTags: merge.requested,
    };
  });
}

export async function updateEvent(
  client: LibsqlClient,
  actorId: string,
  input: UpsertEventInput & { expectedVersion: number },
  now = new Date(),
): Promise<UpdateEventOutcome> {
  const writeDeadline = normalizeDeadline(input.writingDeadlineAt, "writingDeadlineAt");
  if (!writeDeadline.ok) return writeDeadline.failure;
  const reviewDeadline = normalizeDeadline(input.reviewDeadlineAt, "reviewDeadlineAt");
  if (!reviewDeadline.ok) return reviewDeadline.failure;
  const capabilitiesJson = JSON.stringify(input.capabilities ?? {});
  const deferred = assertCapabilities(capabilitiesJson);
  if (deferred) return deferred;

  return withWriteTransaction(client, async (tx) => {
    const role = await loadStaffRole(tx, actorId);
    if (role !== "admin" && role !== "curator") return eventWriteFailure("forbidden", 403);
    const event = await loadEventBySlug(tx, input.slug);
    if (!event) return eventWriteFailure("not_found", 404);
    if (event.version !== input.expectedVersion) {
      return eventWriteFailure("version_conflict", 409, { currentVersion: event.version });
    }
    if (event.status !== "prep") {
      if (event.slug !== input.slug) {
        return eventWriteFailure("immutable_after_start", 409, { reason: "slug" });
      }
      const sameVisibility =
        readCapabilities(event.capabilities_config_json) !== null &&
        JSON.stringify(
          (readCapabilities(event.capabilities_config_json) as { visibilityMode?: unknown })
            ?.visibilityMode,
        ) === JSON.stringify(input.capabilities.visibilityMode);
      if (!sameVisibility) {
        return eventWriteFailure("immutable_after_start", 409, { reason: "visibility" });
      }
      if (
        event.category !== input.category ||
        event.edition_number !== (input.editionNumber ?? null) ||
        event.blind_release_mode !== input.blindReleaseMode
      ) {
        return eventWriteFailure("immutable_after_start", 409, { reason: "identity" });
      }
    }

    let parentId: string | null = null;
    if (input.parentEventSlug !== null && input.parentEventSlug !== undefined) {
      const parent = await loadEventBySlug(tx, input.parentEventSlug);
      if (!parent) return eventWriteFailure("parent_not_found", 400);
      if (parent.id === event.id) return eventWriteFailure("invalid_input", 400);
      parentId = parent.id;
    }

    const nextVersion = event.version + 1;
    const updated = await tx.execute({
      sql: `UPDATE events
               SET parent_event_id = ?, title = ?, category = ?, edition_number = ?,
                   round_code = ?, blind_release_mode = ?, require_submission_audit = ?,
                   enable_pass_ticket = ?, capabilities_config_json = ?, manifesto_markdown = ?,
                   writing_deadline_at = ?, review_deadline_at = ?, emblem_asset_key = ?,
                   cover_numeral = ?, version = ?
             WHERE id = ? AND version = ?`,
      args: [
        parentId,
        input.title,
        input.category,
        input.editionNumber ?? null,
        input.roundCode ?? null,
        input.blindReleaseMode ?? "immediate",
        (input.requireSubmissionAudit ?? false) ? 1 : 0,
        (input.enablePassTicket ?? false) ? 1 : 0,
        capabilitiesJson,
        input.manifestoMarkdown ?? "",
        writeDeadline.value,
        reviewDeadline.value,
        input.emblemAssetKey ?? null,
        input.coverNumeral ?? null,
        nextVersion,
        event.id,
        event.version,
      ],
    });
    if (updated.rowsAffected === 0) {
      return eventWriteFailure("version_conflict", 409, { currentVersion: event.version });
    }
    const merge = await mergePendingTagsInTransaction(
      tx,
      dedupeTags(eventTags(event.slug, event.id)),
      now,
    );
    return {
      ok: true as const,
      eventId: event.id,
      eventSlug: event.slug,
      status: event.status,
      version: nextVersion,
      cacheTags: merge.requested,
    };
  });
}

export async function appendEventErratum(
  client: LibsqlClient,
  actorId: string,
  input: AppendEventErratumInput,
  now = new Date(),
): Promise<AppendErratumOutcome> {
  return withWriteTransaction(client, async (tx) => {
    const role = await loadStaffRole(tx, actorId);
    if (role !== "admin") return eventWriteFailure("forbidden", 403);
    const event = await loadEventBySlug(tx, input.eventSlug);
    if (!event) return eventWriteFailure("not_found", 404);
    if (event.status !== "archived") {
      return eventWriteFailure("invalid_transition", 409, { reason: "errata_requires_archived" });
    }
    if (event.version !== input.expectedVersion) {
      return eventWriteFailure("version_conflict", 409, { currentVersion: event.version });
    }
    const participating = await isAdminEngagedWithEvent(tx, event.id, actorId);
    if (participating) {
      return eventWriteFailure("forbidden", 403, { reason: "participating_staff" });
    }

    const entries = (() => {
      try {
        const parsed = JSON.parse(event.errata_log_json) as unknown;
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    })();
    entries.push({ reason: input.reason, changesSummary: input.changesSummary });
    const nextVersion = event.version + 1;
    const updated = await tx.execute({
      sql: `UPDATE events
               SET errata_log_json = ?, version = ?
             WHERE id = ? AND version = ?`,
      args: [JSON.stringify(entries), nextVersion, event.id, event.version],
    });
    if (updated.rowsAffected === 0) {
      return eventWriteFailure("version_conflict", 409, { currentVersion: event.version });
    }
    const merge = await mergePendingTagsInTransaction(
      tx,
      dedupeTags(eventTags(event.slug, event.id)),
      now,
    );
    return {
      ok: true as const,
      eventId: event.id,
      eventSlug: event.slug,
      status: event.status,
      version: nextVersion,
      errataCount: entries.length,
      cacheTags: merge.requested,
    };
  });
}
