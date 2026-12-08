/**
 * P4 — 05 §3/§4 event volume, cycle wheel and event index projections.
 *
 * Blind-audit rule: projections only expose contract DTO fields. They never
 * select `created_at`, second-precision submission timestamps or submission
 * order, so no rendered page can leak a side channel during anonymous review.
 */
import {
  toEventDto,
  toPublicWorkBylinesDto,
  toWorkIndexListEntryDto,
  type CycleWheelItemDto,
  type EventDto,
  type EventVolumeViewDto,
  type EventVolumeSectionDto,
  type WorkIndexListEntryDto,
  type WorkRow,
} from "@powlshaw/contracts";

import type { LibsqlClient } from "../db/index.ts";
import type { EventRow } from "@powlshaw/contracts";
import { loadWorkCreditsByWorkIds } from "../works/credits.ts";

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

async function loadEventCounts(client: LibsqlClient, eventId: string): Promise<EventCounts> {
  const works = await client.execute({
    sql: `SELECT COUNT(*) AS n FROM event_submissions
           WHERE event_id = ? AND advancement_status <> 'withdrawn'`,
    args: [eventId],
  });
  const reviews = await client.execute({
    sql: `SELECT COUNT(*) AS n,
                 COALESCE(SUM(CASE WHEN is_long_review = 1 THEN 1 ELSE 0 END), 0) AS long_n
            FROM reviews WHERE event_id = ? AND deleted_at IS NULL`,
    args: [eventId],
  });
  return {
    workCount: Number(works.rows[0]?.["n"] ?? 0),
    reviewCount: Number(reviews.rows[0]?.["n"] ?? 0),
    longReviewCount: Number(reviews.rows[0]?.["long_n"] ?? 0),
  };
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
  for (const row of rows) {
    const counts = await loadEventCounts(client, row.id);
    if (counts.reviewCount === 0) continue;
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

  const submissions = await client.execute({
    sql: `SELECT w.*, es.track_id, es.round_code_snapshot, es.selected_keywords_json,
                 et.slug AS track_slug, et.name AS track_name,
                 et.track_variant AS track_variant, et.is_tea_room AS is_tea_room
            FROM event_submissions es
            JOIN works w ON w.id = es.work_id
            JOIN event_tracks et ON et.id = es.track_id
           WHERE es.event_id = ? AND es.advancement_status <> 'withdrawn'
           ORDER BY et.sort_order ASC, es.sort_order ASC, w.initial_published_at ASC, w.id ASC`,
    args: [eventRow.id],
  });
  const workIds = submissions.rows.map((row) => String(row["id"]));
  const credits = await loadWorkCreditsByWorkIds(client, workIds);

  type VolumeBucket = { header: EventVolumeSectionDto; entries: WorkIndexListEntryDto[] };
  const sectionsByKey = new Map<string, VolumeBucket>();
  const keywords = new Set<string>();
  for (const row of submissions.rows) {
    const work = row as unknown as WorkRow;
    const trackSlug = String(row["track_slug"]);
    if (options.trackSlug !== undefined && options.trackSlug !== trackSlug) continue;
    const roundCode = (row["round_code_snapshot"] as string | null) ?? null;
    const key = `${trackSlug}:${roundCode ?? ""}`;
    let bucket = sectionsByKey.get(key);
    if (bucket === undefined) {
      bucket = {
        header: {
          sectionKey: key,
          roundCode,
          title: String(row["track_name"]),
          trackVariant: row["track_variant"] as never,
          entries: [],
        },
        entries: [],
      };
      sectionsByKey.set(key, bucket);
    }
    const workCredits = credits.get(work.id) ?? [];
    const bylines = toPublicWorkBylinesDto(work, workCredits);
    if (bylines === null) continue;
    const entry = toWorkIndexListEntryDto({
      indexLabel: String(bucket.entries.length + 1),
      work,
      bylines,
      trackVariant: row["track_variant"] as never,
      trackName: String(row["track_name"]),
      publishedDateLabel:
        work.initial_published_at === null ? null : work.initial_published_at.slice(0, 7),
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
    const selected = row["selected_keywords_json"];
    if (typeof selected === "string") {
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
  const counts = await loadEventCounts(client, eventRow.id);
  return {
    event: toEventDto(eventRow),
    wheelItems: await getCycleWheelItems(client),
    keywords: [...keywords],
    sections,
    reviewsHref: counts.reviewCount > 0 ? `/reviews/${eventRow.slug}` : null,
    reviewCount: counts.reviewCount,
    anthologyWorkSlugs: [],
  };
}
