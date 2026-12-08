/**
 * P4 — 05 §3/§4 event volume, cycle wheel and event index projections.
 *
 * Public projections exclude sealed rows and use deterministic hash order
 * rather than submission chronology while entries are anonymous.
 */
import {
  toEventDto,
  toPublicWorkBylinesDto,
  toWorkIndexListEntryDto,
  type CycleWheelItemDto,
  type EventDto,
  type EventRow,
  type EventVolumeViewDto,
  type TrackVariant,
  type EventVolumeSectionDto,
  type WorkIndexListEntryDto,
  type WorkRow,
} from "@powlshaw/contracts";

import type { LibsqlClient } from "../db/index.ts";
import { blindOrderKey, isBlindEvent } from "../works/adjacent.ts";
import { loadWorkCreditsByWorkIds } from "../works/credits.ts";
import { readEventVisibility } from "./visibility.ts";

const STATUS_LABELS: Record<string, string> = {
  prep: "筹备",
  writing: "征稿",
  review: "评议",
  talk: "创作谈",
  archived: "归档",
};

const NUMERALS = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"] as const;

function numeral(index: number): string {
  return NUMERALS[index] ?? String(index + 1);
}

export async function loadEventRowBySlug(
  client: LibsqlClient,
  slug: string,
): Promise<EventRow | null> {
  const result = await client.execute({
    sql: "SELECT * FROM events WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  return (result.rows[0] as unknown as EventRow | undefined) ?? null;
}

export async function getEventDto(client: LibsqlClient, slug: string): Promise<EventDto | null> {
  const row = await loadEventRowBySlug(client, slug);
  return row === null ? null : toEventDto(row);
}

interface EventCounts {
  readonly workCount: number;
  readonly reviewCount: number;
  readonly longReviewCount: number;
}

export async function loadEventCountsById(
  client: LibsqlClient,
  eventId?: string,
): Promise<ReadonlyMap<string, EventCounts>> {
  const counts = await client.execute({
    sql: `WITH scope AS (
            SELECT id, blind_release_mode = 'at_deadline' OR CASE
              WHEN json_valid(capabilities_config_json) THEN COALESCE(
                json_extract(capabilities_config_json, '$.visibilityMode') = 'stage_anonymous', 0
              ) ELSE 0 END AS is_protected
              FROM events ${eventId === undefined ? "" : "WHERE id = ?"}
          ), work_counts AS (
            SELECT es.event_id, COUNT(*) AS works
              FROM event_submissions es
              JOIN scope s ON s.id = es.event_id
              JOIN works w ON w.id = es.work_id
             WHERE es.advancement_status <> 'withdrawn'
               AND (s.is_protected = 0 OR w.visibility = 'published')
             GROUP BY es.event_id
          ), review_counts AS (
            SELECT r.event_id, COUNT(*) AS reviews, SUM(r.is_long_review = 1) AS long_reviews
              FROM reviews r
              JOIN scope s ON s.id = r.event_id
              LEFT JOIN event_submissions es ON es.id = r.submission_id AND es.event_id = r.event_id
              LEFT JOIN works w ON w.id = es.work_id
             WHERE r.deleted_at IS NULL AND (r.submission_id IS NULL OR (
               es.advancement_status <> 'withdrawn' AND w.visibility = 'published' AND NOT EXISTS (
                 SELECT 1 FROM work_authors wa WHERE wa.work_id = w.id AND wa.is_revealed <> 1
               )
             ))
             GROUP BY r.event_id
          )
          SELECT s.id, w.works, r.reviews, r.long_reviews FROM scope s
            LEFT JOIN work_counts w ON w.event_id = s.id
            LEFT JOIN review_counts r ON r.event_id = s.id`,
    args: eventId === undefined ? [] : [eventId],
  });
  return new Map(
    counts.rows.map((row) => [
      String(row["id"]),
      {
        workCount: Number(row["works"] ?? 0),
        reviewCount: Number(row["reviews"] ?? 0),
        longReviewCount: Number(row["long_reviews"] ?? 0),
      },
    ]),
  );
}

export interface ReviewsIndexItem {
  readonly eventSlug: string;
  readonly eventTitle: string;
  readonly category: "powlshaw_main" | "special_event";
  readonly displayCode: string;
  readonly status: string;
  readonly workCount: number;
  readonly reviewCount: number;
  readonly longReviewCount: number;
  readonly href: string;
}

export interface ReviewsIndexView {
  readonly mainEvents: readonly ReviewsIndexItem[];
  readonly specialEvents: readonly ReviewsIndexItem[];
}

function displayCode(row: EventRow): string {
  const edition = row.edition_number === null ? "" : `第${numeral(row.edition_number - 1)}届`;
  const round = row.round_code === null ? "" : ` · ${row.round_code}`;
  return `${edition}${round}`.trim();
}

/**
 * Independent `/reviews` overview (`06 §2`): both event categories, grouped by
 * category, with counts computed server-side and no viewer identity.
 */
export async function getReviewsIndexView(client: LibsqlClient): Promise<ReviewsIndexView> {
  const result = await client.execute({
    sql: `SELECT * FROM events ORDER BY sort_order ASC, created_at ASC`,
  });
  const rows = result.rows as unknown as EventRow[];
  const mainEvents: ReviewsIndexItem[] = [];
  const specialEvents: ReviewsIndexItem[] = [];
  const countsById = await loadEventCountsById(client);
  for (const row of rows) {
    const counts = countsById.get(row.id);
    if (!counts || counts.reviewCount === 0) continue;
    const item: ReviewsIndexItem = {
      eventSlug: row.slug,
      eventTitle: row.title,
      category: row.category,
      displayCode: displayCode(row),
      status: row.status,
      workCount: counts.workCount,
      reviewCount: counts.reviewCount,
      longReviewCount: counts.longReviewCount,
      href: `/reviews/${row.slug}`,
    };
    if (row.category === "powlshaw_main") mainEvents.push(item);
    else specialEvents.push(item);
  }
  return { mainEvents, specialEvents };
}

export type CycleWheelItem = CycleWheelItemDto;

function wheelItem(row: EventRow, isCurrent: boolean, index: number): CycleWheelItem {
  return {
    slug: row.slug,
    href: `/events/${row.slug}`,
    category: row.category,
    primaryGlyph: row.cover_numeral ?? numeral(index),
    superscriptYear:
      row.edition_number === null ? row.created_at.slice(0, 4) : String(row.edition_number),
    accessibleLabel: `${row.title}·${STATUS_LABELS[row.status] ?? row.status}`,
    status: row.status,
    isCurrent,
  };
}

/**
 * CycleWheel (`05 §3.1`, D74): a 7-slot window [-2..+4] that loops over the
 * sorted event list and includes a dashed seam when the window wraps.
 */
export async function getCycleWheelItems(
  client: LibsqlClient,
  options: { readonly now?: Date; readonly windowSize?: number } = {},
): Promise<readonly CycleWheelItem[]> {
  const size = Math.max(1, Math.min(options.windowSize ?? 7, 9));
  const result = await client.execute({
    sql: "SELECT * FROM events ORDER BY sort_order ASC, created_at ASC",
  });
  const rows = result.rows as unknown as EventRow[];
  if (rows.length === 0) return [];

  const nowIso = (options.now ?? new Date()).toISOString();
  let currentIndex = rows.findIndex(
    (row) =>
      row.status !== "archived" &&
      row.writing_deadline_at !== null &&
      row.writing_deadline_at <= nowIso,
  );
  if (currentIndex < 0) {
    currentIndex = rows.findLastIndex((row) => row.status !== "archived");
  }
  if (currentIndex < 0) currentIndex = rows.length - 1;

  const before = Math.floor(size / 2);
  const items: CycleWheelItem[] = [];
  for (let offset = -before; offset < size - before; offset += 1) {
    const index = (((currentIndex + offset) % rows.length) + rows.length) % rows.length;
    const row = rows[index]!;
    items.push(wheelItem(row, index === currentIndex, index));
  }
  return items;
}

export async function getEventVolumeView(
  client: LibsqlClient,
  options: {
    readonly eventSlug: string;
    readonly trackSlug?: string;
    readonly audience?: "guest" | "member";
  },
): Promise<EventVolumeViewDto | null> {
  const eventRow = await loadEventRowBySlug(client, options.eventSlug);
  if (eventRow === null) return null;
  const audience = options.audience ?? "guest";
  const visibility = readEventVisibility(eventRow.capabilities_config_json);

  const submissions = await client.execute({
    sql: `SELECT w.*, es.selected_keywords_json, et.sort_order AS track_order,
                 et.slug AS track_slug, et.name AS track_name,
                 et.track_variant AS track_variant
            FROM event_submissions es
            JOIN works w ON w.id = es.work_id
            JOIN event_tracks et ON et.id = es.track_id
           WHERE es.event_id = ? AND es.advancement_status <> 'withdrawn'
             AND w.visibility IN ('published', 'members_only') AND (? IS NULL OR et.slug = ?)
           ORDER BY et.sort_order ASC, et.slug ASC, es.sort_order ASC, w.initial_published_at ASC, w.id ASC`,
    args: [eventRow.id, options.trackSlug ?? null, options.trackSlug ?? null],
  });
  const workIds = submissions.rows.map((row) => String(row["id"]));
  const credits = await loadWorkCreditsByWorkIds(client, workIds);

  type VolumeBucket = { header: EventVolumeSectionDto; entries: WorkIndexListEntryDto[] };
  const sectionsByKey = new Map<string, VolumeBucket>();
  const keywords = new Set<string>();
  const blind =
    isBlindEvent(eventRow, new Date().toISOString()) ||
    [...credits.values()].some((bylines) => bylines.some(({ credit }) => credit.is_revealed !== 1));
  const rows = blind
    ? submissions.rows
        .map((row) => ({ row, key: blindOrderKey(eventRow.id, String(row["id"])) }))
        .sort(
          (a, b) =>
            Number(a.row["track_order"]) - Number(b.row["track_order"]) ||
            String(a.row["track_slug"]).localeCompare(String(b.row["track_slug"])) ||
            a.key.localeCompare(b.key),
        )
        .map(({ row }) => row)
    : submissions.rows;
  for (const row of rows) {
    const work = row as unknown as WorkRow;
    const trackSlug = String(row["track_slug"]);
    const roundCode = eventRow.round_code;
    // A guest D22 placeholder must not depend on the private byline being available.
    const bylines =
      work.visibility === "members_only" && audience === "guest"
        ? { kind: "signed" as const, authors: [] }
        : toPublicWorkBylinesDto(
            work.visibility === "members_only" ? { ...work, visibility: "published" } : work,
            credits.get(work.id) ?? [],
          );
    if (bylines === null) continue;
    const key = `${trackSlug}:${roundCode ?? ""}`;
    let bucket = sectionsByKey.get(key);
    if (bucket === undefined) {
      bucket = {
        header: {
          sectionKey: key,
          roundCode,
          title: String(row["track_name"]),
          trackVariant: row["track_variant"] as TrackVariant,
          entries: [],
        },
        entries: [],
      };
      sectionsByKey.set(key, bucket);
    }
    const entry = toWorkIndexListEntryDto({
      indexLabel: String(bucket.entries.length + 1),
      work,
      bylines,
      trackVariant: row["track_variant"] as TrackVariant,
      trackName: String(row["track_name"]),
      publishedDateLabel:
        blind || work.initial_published_at === null ? null : work.initial_published_at.slice(0, 7),
      eventBadge: {
        slug: eventRow.slug,
        title: eventRow.title,
        editionNumber: eventRow.edition_number,
        roundCode: eventRow.round_code,
      },
      reviewsHref: null,
      audience,
    });
    if (entry === null) continue;
    bucket.entries.push(entry);
    if (work.visibility === "members_only" && audience === "guest") continue;
    const selected = row["selected_keywords_json"];
    if (!blind && visibility.allowOfflineKeywordsDisplay && typeof selected === "string") {
      try {
        const parsed = JSON.parse(selected) as unknown;
        if (Array.isArray(parsed)) {
          for (const keyword of parsed) {
            if (typeof keyword === "string" && keyword.trim().length > 0) keywords.add(keyword);
          }
        }
      } catch {
        // A malformed legacy keyword list never blocks the volume.
      }
    }
  }

  const sections: EventVolumeSectionDto[] = [...sectionsByKey.values()].map(
    ({ header, entries }) => ({ ...header, entries }),
  );
  const reviewCount =
    (await loadEventCountsById(client, eventRow.id)).get(eventRow.id)?.reviewCount ?? 0;
  return {
    event: toEventDto(eventRow),
    wheelItems: await getCycleWheelItems(client),
    keywords: [...keywords],
    sections,
    reviewsHref: reviewCount > 0 ? `/reviews/${eventRow.slug}` : null,
    reviewCount,
    anthologyWorkSlugs: [],
  };
}
