import "server-only";

import {
  type EventBlindReleaseMode,
  type EventCategory,
  type EventEmblemAssetKey,
  type EventErratumDto,
  type EventStatus,
  type EventVisibilityMode,
  type TrackVariant,
} from "@powlshaw/contracts";
import { requireDeskActor } from "@/app/(editorial)/desk/_data";
import type { SessionActor } from "@/server/auth/session";
import { getDatabase } from "@/server/db";
import { isAdminEngagedWithEvent } from "@/server/events/conflicts";

export interface CuratorTrackSummary {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly trackVariant: TrackVariant;
  readonly isOutOfCompBucket: boolean;
  readonly isTeaRoom: boolean;
}

export interface CuratorEventRecord {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly category: EventCategory;
  readonly editionNumber: number | null;
  readonly roundCode: string | null;
  readonly status: EventStatus;
  readonly version: number;
  readonly parentEventSlug: string | null;
  readonly blindReleaseMode: EventBlindReleaseMode;
  readonly requireSubmissionAudit: boolean;
  readonly enablePassTicket: boolean;
  readonly visibilityMode: EventVisibilityMode;
  readonly allowOfflineKeywordsDisplay: boolean;
  readonly talkSummaryThreadId: string | null;
  readonly manifestoMarkdown: string;
  readonly writingDeadlineAt: string | null;
  readonly reviewDeadlineAt: string | null;
  readonly emblemAssetKey: EventEmblemAssetKey | null;
  readonly coverNumeral: string | null;
  readonly errata: readonly EventErratumDto[];
  readonly submissionCount: number;
  readonly reviewCount: number;
  readonly longReviewCount: number;
  readonly isEngagedConflict: boolean;
  readonly tracks: readonly CuratorTrackSummary[];
}

export interface CuratorSubmissionRow {
  readonly submissionId: string;
  readonly workSlug: string;
  readonly workTitle: string;
  readonly authorDisplay: string;
  readonly trackName: string;
  readonly trackVariant: TrackVariant;
  readonly advancementStatus: "none" | "passed" | "finalist" | "loss_once" | "eliminated";
  readonly manualResultLabel: string;
  readonly passVotes: number;
  readonly failVotes: number;
  readonly abstainVotes: number;
  readonly reviewCount: number;
  readonly longReviewCount: number;
}

export interface CuratorDashboardData {
  readonly actor: SessionActor;
  readonly events: readonly CuratorEventRecord[];
  readonly salonThreads: readonly { readonly id: string; readonly title: string }[];
}

export interface CuratorEventDetailData {
  readonly actor: SessionActor;
  readonly event: CuratorEventRecord;
  readonly allEventSlugs: readonly { readonly slug: string; readonly title: string }[];
  readonly submissions: readonly CuratorSubmissionRow[];
  readonly blindConflictLocked: boolean;
}

function parseCapabilities(raw: string): {
  visibilityMode: EventVisibilityMode;
  allowOfflineKeywordsDisplay: boolean;
  talkSummaryThreadId: string | null;
} {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      visibilityMode:
        parsed["visibilityMode"] === "stage_anonymous" ? "stage_anonymous" : "public_signed",
      allowOfflineKeywordsDisplay: Boolean(parsed["allowOfflineKeywordsDisplay"]),
      talkSummaryThreadId:
        typeof parsed["talkSummaryThreadId"] === "string" &&
        parsed["talkSummaryThreadId"].trim().length > 0
          ? parsed["talkSummaryThreadId"].trim()
          : null,
    };
  } catch {
    return {
      visibilityMode: "public_signed",
      allowOfflineKeywordsDisplay: false,
      talkSummaryThreadId: null,
    };
  }
}

function parseErrata(raw: string): EventErratumDto[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is { reason: string; changesSummary: string } =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as Record<string, unknown>)["reason"] === "string" &&
          typeof (item as Record<string, unknown>)["changesSummary"] === "string",
      )
      .map((item) => ({ reason: item.reason, changesSummary: item.changesSummary }));
  } catch {
    return [];
  }
}

export async function requireCuratorActor(
  nextPath = "/desk/curator",
): Promise<SessionActor | null> {
  const actor = await requireDeskActor(nextPath);
  if (actor.role !== "curator" && actor.role !== "admin") {
    return null;
  }
  return actor;
}

async function hydrateCuratorEventRow(
  client: Awaited<ReturnType<typeof getDatabase>>["client"],
  row: Record<string, unknown>,
  actorId: string,
  slugById: ReadonlyMap<string, string>,
  tracksByEventId: ReadonlyMap<string, CuratorTrackSummary[]>,
): Promise<CuratorEventRecord> {
  const id = String(row["id"] ?? "");
  const caps = parseCapabilities(String(row["capabilities_config_json"] ?? "{}"));
  const engaged = await isAdminEngagedWithEvent(client, id, actorId);
  const parentId = typeof row["parent_event_id"] === "string" ? row["parent_event_id"] : null;

  return {
    id,
    slug: String(row["slug"] ?? ""),
    title: String(row["title"] ?? ""),
    category: row["category"] === "powlshaw_main" ? "powlshaw_main" : "special_event",
    editionNumber:
      row["edition_number"] === null || row["edition_number"] === undefined
        ? null
        : Number(row["edition_number"]),
    roundCode: typeof row["round_code"] === "string" ? row["round_code"] : null,
    status: String(row["status"] ?? "prep") as EventStatus,
    version: Number(row["version"] ?? 1),
    parentEventSlug: parentId ? (slugById.get(parentId) ?? null) : null,
    blindReleaseMode: row["blind_release_mode"] === "at_deadline" ? "at_deadline" : "immediate",
    requireSubmissionAudit: Number(row["require_submission_audit"] ?? 0) === 1,
    enablePassTicket: Number(row["enable_pass_ticket"] ?? 0) === 1,
    visibilityMode: caps.visibilityMode,
    allowOfflineKeywordsDisplay: caps.allowOfflineKeywordsDisplay,
    talkSummaryThreadId: caps.talkSummaryThreadId,
    manifestoMarkdown: String(row["manifesto_markdown"] ?? ""),
    writingDeadlineAt:
      typeof row["writing_deadline_at"] === "string" ? row["writing_deadline_at"] : null,
    reviewDeadlineAt:
      typeof row["review_deadline_at"] === "string" ? row["review_deadline_at"] : null,
    emblemAssetKey: (typeof row["emblem_asset_key"] === "string"
      ? row["emblem_asset_key"]
      : null) as EventEmblemAssetKey | null,
    coverNumeral: typeof row["cover_numeral"] === "string" ? row["cover_numeral"] : null,
    errata: parseErrata(String(row["errata_log_json"] ?? "[]")),
    submissionCount: Number(row["submission_count"] ?? 0),
    reviewCount: Number(row["review_count"] ?? 0),
    longReviewCount: Number(row["long_review_count"] ?? 0),
    isEngagedConflict: engaged,
    tracks: tracksByEventId.get(id) ?? [],
  };
}

export async function loadCuratorDashboardData(actor: SessionActor): Promise<CuratorDashboardData> {
  const handle = await getDatabase();
  const client = handle.client;

  const [eventsRes, tracksRes, threadsRes] = await Promise.all([
    client.execute({
      sql: `SELECT e.*,
                   (SELECT COUNT(*) FROM event_submissions es
                     WHERE es.event_id = e.id AND es.advancement_status <> 'withdrawn') AS submission_count,
                   (SELECT COUNT(*) FROM reviews r
                     WHERE r.event_id = e.id AND r.deleted_at IS NULL) AS review_count,
                   (SELECT COUNT(*) FROM reviews r
                     WHERE r.event_id = e.id AND r.deleted_at IS NULL AND r.is_long_review = 1) AS long_review_count
              FROM events e
             ORDER BY e.created_at DESC, e.sort_order DESC
             LIMIT 100`,
      args: [],
    }),
    client.execute({
      sql: `SELECT id, event_id, slug, name, track_variant, is_out_of_comp_bucket, is_tea_room
              FROM event_tracks
             ORDER BY sort_order ASC, slug ASC`,
      args: [],
    }),
    client.execute({
      sql: `SELECT id, title
              FROM salon_posts
             WHERE channel = 'threads' AND deleted_at IS NULL AND title IS NOT NULL
             ORDER BY created_at DESC
             LIMIT 40`,
      args: [],
    }),
  ]);

  const slugById = new Map<string, string>();
  for (const r of eventsRes.rows) {
    slugById.set(String(r["id"]), String(r["slug"]));
  }

  const tracksByEventId = new Map<string, CuratorTrackSummary[]>();
  for (const r of tracksRes.rows) {
    const evId = String(r["event_id"]);
    const list = tracksByEventId.get(evId) ?? [];
    list.push({
      id: String(r["id"]),
      slug: String(r["slug"]),
      name: String(r["name"]),
      trackVariant: String(r["track_variant"]) as TrackVariant,
      isOutOfCompBucket: Number(r["is_out_of_comp_bucket"] ?? 0) === 1,
      isTeaRoom: Number(r["is_tea_room"] ?? 0) === 1,
    });
    tracksByEventId.set(evId, list);
  }

  const events = await Promise.all(
    eventsRes.rows.map((r) =>
      hydrateCuratorEventRow(
        client,
        r as Record<string, unknown>,
        actor.id,
        slugById,
        tracksByEventId,
      ),
    ),
  );

  const salonThreads = threadsRes.rows.map((r) => ({
    id: String(r["id"]),
    title: String(r["title"] ?? ""),
  }));

  return { actor, events, salonThreads };
}

export async function loadCuratorEventDetailData(
  actor: SessionActor,
  eventSlug: string,
): Promise<CuratorEventDetailData | null> {
  const dashboard = await loadCuratorDashboardData(actor);
  const event = dashboard.events.find((e) => e.slug === eventSlug);
  if (!event) return null;

  const handle = await getDatabase();
  const client = handle.client;

  const isBlindPhase =
    (event.visibilityMode === "stage_anonymous" || event.blindReleaseMode === "at_deadline") &&
    event.status !== "talk" &&
    event.status !== "archived";
  const blindConflictLocked = isBlindPhase && event.isEngagedConflict;

  // When a curator/admin participates in a blind event, strictly withhold sealed/unrevealed details
  const visibilitySql = blindConflictLocked
    ? "w.visibility = 'published'"
    : "w.visibility IN ('published', 'members_only', 'submitted_sealed', 'pending_review')";

  const subRes = await client.execute({
    sql: `SELECT es.id AS submission_id, es.advancement_status, es.manual_result_label,
                 et.name AS track_name, et.track_variant,
                 w.id AS work_id, w.slug AS work_slug, w.title AS work_title,
                 (SELECT COUNT(*) FROM reviews r WHERE r.submission_id = es.id AND r.deleted_at IS NULL) AS review_count,
                 (SELECT COUNT(*) FROM reviews r WHERE r.submission_id = es.id AND r.deleted_at IS NULL AND r.is_long_review = 1) AS long_review_count,
                 (SELECT COUNT(*) FROM reviews r WHERE r.submission_id = es.id AND r.deleted_at IS NULL AND r.pass_vote = 'pass') AS pass_votes,
                 (SELECT COUNT(*) FROM reviews r WHERE r.submission_id = es.id AND r.deleted_at IS NULL AND r.pass_vote = 'fail') AS fail_votes,
                 (SELECT COUNT(*) FROM reviews r WHERE r.submission_id = es.id AND r.deleted_at IS NULL AND r.pass_vote = 'abstain') AS abstain_votes
            FROM event_submissions es
            JOIN event_tracks et ON et.id = es.track_id
            JOIN works w ON w.id = es.work_id
           WHERE es.event_id = ?
             AND es.advancement_status <> 'withdrawn'
             AND ${visibilitySql}
           ORDER BY et.sort_order ASC, pass_votes DESC, review_count DESC, w.title ASC
           LIMIT 200`,
    args: [event.id],
  });

  const workIds = subRes.rows.map((r) => String(r["work_id"]));
  const authorLabelByWork = new Map<string, string>();
  if (workIds.length > 0) {
    const placeholders = workIds.map(() => "?").join(", ");
    const credRes = await client.execute({
      sql: `SELECT wa.work_id, wa.is_revealed, wa.stage_alias_code, a.display_name
              FROM work_authors wa
              JOIN authors a ON a.id = wa.author_id
             WHERE wa.work_id IN (${placeholders})
             ORDER BY wa.sort_order ASC`,
      args: workIds,
    });
    const buckets = new Map<string, string[]>();
    for (const r of credRes.rows) {
      const wid = String(r["work_id"]);
      const revealed = Number(r["is_revealed"] ?? 0) === 1;
      // Never expose real author names during active blind phase to competing staff!
      const label =
        revealed && !blindConflictLocked
          ? String(r["display_name"] ?? "")
          : String(r["stage_alias_code"] ?? "#隐名");
      const list = buckets.get(wid) ?? [];
      list.push(label);
      buckets.set(wid, list);
    }
    for (const [wid, names] of buckets) {
      authorLabelByWork.set(wid, names.join(" · "));
    }
  }

  const submissions: CuratorSubmissionRow[] = subRes.rows.map((r) => {
    const rawAdv = String(r["advancement_status"] ?? "none");
    const advancementStatus: CuratorSubmissionRow["advancementStatus"] =
      rawAdv === "passed" ||
      rawAdv === "finalist" ||
      rawAdv === "loss_once" ||
      rawAdv === "eliminated"
        ? rawAdv
        : "none";
    return {
      submissionId: String(r["submission_id"]),
      workSlug: String(r["work_slug"]),
      workTitle: String(r["work_title"]),
      authorDisplay: authorLabelByWork.get(String(r["work_id"])) ?? "—",
      trackName: String(r["track_name"]),
      trackVariant: String(r["track_variant"]) as TrackVariant,
      advancementStatus,
      manualResultLabel:
        typeof r["manual_result_label"] === "string" ? r["manual_result_label"] : "",
      passVotes: Number(r["pass_votes"] ?? 0),
      failVotes: Number(r["fail_votes"] ?? 0),
      abstainVotes: Number(r["abstain_votes"] ?? 0),
      reviewCount: Number(r["review_count"] ?? 0),
      longReviewCount: Number(r["long_review_count"] ?? 0),
    };
  });

  return {
    actor,
    event,
    allEventSlugs: dashboard.events.map((e) => ({ slug: e.slug, title: e.title })),
    submissions,
    blindConflictLocked,
  };
}
