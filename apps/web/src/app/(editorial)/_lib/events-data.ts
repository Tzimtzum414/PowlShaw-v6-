import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import {
  CACHE_TAGS,
  EVENT_ACTIVITY_META,
  toAskboxItemDto,
  type AskboxItemDto,
  type AskboxItemRow,
  type EventCategory,
  type EventRow,
  type EventVolumeViewDto,
} from "@powlshaw/contracts";
import type { CycleWheelItem } from "@/components/primitives/CycleWheel";
import { getOptionalServerActor } from "@/app/(editorial)/desk/_data";
import { getDatabase } from "@/server/db";
import { getEventVolumeView, selectEditionEntry } from "@/server/events/queries";

export interface EventCatalogEntry {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly category: EventCategory;
  readonly editionNumber: number | null;
  readonly roundCode: string | null;
  readonly status: EventRow["status"];
  readonly coverNumeral: string | null;
  readonly createdAt: string;
  readonly sortOrder: number;
  readonly workCount: number;
}

export interface EventPublicAskboxEntry extends AskboxItemDto {
  readonly answeredAt: string | null;
}

export interface EventVolumePageBundle {
  readonly volume: EventVolumeViewDto;
  readonly wheelItems: readonly CycleWheelItem[];
  readonly activeWheelId: string;
  readonly anthologySlugs: readonly string[];
  readonly askboxItems: readonly EventPublicAskboxEntry[];
  readonly workOptions: readonly { readonly slug: string; readonly title: string }[];
  readonly isBlindImmediate: boolean;
}

const SEASON_GLYPHS = [
  [/友谊|friendship/iu, "友"],
  [/人月|human[-\s]+moon/iu, "月"],
  [/舒适圈|破壁|comfort[-\s]+zone/iu, "破"],
  [/实验室|writing[-\s]+lab/iu, "实"],
  [/虚构|fiction/iu, "虚"],
  [/冬|winter/iu, "冬"],
  [/夏|summer/iu, "夏"],
  [/秋|autumn|fall/iu, "秋"],
  [/春|spring/iu, "春"],
] as const;

function activityYear(row: EventCatalogEntry): number {
  const meta = EVENT_ACTIVITY_META[row.slug];
  if (meta !== undefined) return meta.year;
  const match = /(20\d{2})/u.exec(`${row.title} ${row.slug}`);
  return match?.[1] === undefined ? 0 : Number.parseInt(match[1], 10);
}

function extractSeasonGlyph(row: EventCatalogEntry): string {
  const meta = EVENT_ACTIVITY_META[row.slug];
  if (meta !== undefined) return meta.season;

  const theme = `${row.title} ${row.slug}`;
  const matched = SEASON_GLYPHS.find(([pattern]) => pattern.test(theme));
  if (matched) return matched[1];

  const title = row.title
    .trim()
    .replace(/^(?:(?:第[0-9一二三四五六七八九十百]+届破晓|20\d{2}年?)[·\s]*)+/u, "");
  return /(?!第)\p{L}/u.exec(title)?.[0] ?? "活";
}

function extractTwoDigitYear(row: EventCatalogEntry): string | undefined {
  const meta = EVENT_ACTIVITY_META[row.slug];
  if (meta !== undefined) return String(meta.year).slice(2);

  // Migrated legacy rows share an import timestamp, not a historical event date.
  if (/^legacy-\d+(?:-|$)/.test(row.slug)) return undefined;
  const fromSlug = /(20\d{2})/.exec(row.slug);
  if (fromSlug?.[1]) return fromSlug[1].slice(2);
  const fromTitle = /(20\d{2})/.exec(row.title);
  if (fromTitle?.[1]) return fromTitle[1].slice(2);
  return undefined;
}

function buildCategoryWheelItems(
  rows: readonly EventCatalogEntry[],
  category: EventCategory,
): CycleWheelItem[] {
  if (category === "powlshaw_main") {
    // One wheel item per edition, newest first (10 -> 01). The canonical
    // `legacy-<n>` row wins; otherwise use the same-edition activity with the
    // most distinct works, never a zero-work sub-activity.
    const editions = [
      ...new Set(
        rows
          .filter((row) => row.editionNumber !== null && row.workCount > 0)
          .map((row) => row.editionNumber!),
      ),
    ].sort((a, b) => b - a);
    return editions.flatMap((editionNum) => {
      const row = selectEditionEntry(rows, editionNum);
      if (row === undefined) return [];
      const padded = String(editionNum).padStart(2, "0");
      return [
        {
          id: row.slug,
          label: padded,
          href: `/powlshaw/${editionNum}`,
          ariaLabel: `${row.title}（第 ${editionNum} 届）`,
        },
      ];
    });
  }

  const sorted = [...rows]
    .filter((row) => row.workCount > 0)
    .sort(
      (a, b) =>
        activityYear(b) - activityYear(a) ||
        b.createdAt.localeCompare(a.createdAt) ||
        b.sortOrder - a.sortOrder,
    );
  return sorted.map((row) => {
    const glyph = extractSeasonGlyph(row);
    const sup = extractTwoDigitYear(row);
    return {
      id: row.slug,
      label: glyph,
      ...(sup === undefined ? {} : { sup }),
      title: row.title,
      ...(row.editionNumber === null ? {} : { editionNumber: row.editionNumber }),
      href: `/events/${encodeURIComponent(row.slug)}`,
      ariaLabel: `${row.title}（${sup === undefined ? glyph : `${glyph} 20${sup}`}）`,
    };
  });
}

async function listEventsByCategoryCached(
  category: EventCategory,
): Promise<readonly EventCatalogEntry[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CACHE_TAGS.eventsIndex());
  const handle = await getDatabase();
  const res = await handle.client.execute({
    sql: `SELECT id, slug, title, category, edition_number, round_code, status,
                 cover_numeral, created_at, sort_order,
                 (SELECT COUNT(DISTINCT es.work_id) FROM event_submissions es
                   JOIN works w ON w.id = es.work_id
                   WHERE es.event_id = events.id
                     AND es.advancement_status <> 'withdrawn'
                     AND w.visibility IN ('published', 'members_only')) AS work_count
            FROM events
           WHERE category = ?
           ORDER BY edition_number DESC, sort_order DESC, created_at DESC`,
    args: [category],
  });
  return res.rows.map((row) => ({
    id: String(row["id"] ?? ""),
    slug: String(row["slug"] ?? ""),
    title: String(row["title"] ?? ""),
    category: row["category"] === "powlshaw_main" ? "powlshaw_main" : "special_event",
    editionNumber:
      row["edition_number"] === null || row["edition_number"] === undefined
        ? null
        : Number(row["edition_number"]),
    roundCode: typeof row["round_code"] === "string" ? row["round_code"] : null,
    status: String(row["status"] ?? "archived") as EventRow["status"],
    coverNumeral: typeof row["cover_numeral"] === "string" ? row["cover_numeral"] : null,
    createdAt: String(row["created_at"] ?? ""),
    sortOrder: Number(row["sort_order"] ?? 0),
    workCount: Number(row["work_count"] ?? 0),
  }));
}

/** Resolve a main-edition target through the same selector used by the wheel. */
export async function loadMainEditionEntry(
  editionNumber: number,
): Promise<EventCatalogEntry | null> {
  await connection();
  const catalog = await listEventsByCategoryCached("powlshaw_main");
  return selectEditionEntry(catalog, editionNumber) ?? null;
}

async function loadPublicEventVolumeCached(eventSlug: string): Promise<{
  readonly volume: EventVolumeViewDto | null;
  readonly askboxItems: readonly EventPublicAskboxEntry[];
  readonly isBlindImmediate: boolean;
}> {
  "use cache";
  cacheLife("hours");
  try {
    cacheTag(CACHE_TAGS.event(eventSlug), CACHE_TAGS.eventsIndex());
  } catch {
    cacheTag(CACHE_TAGS.eventsIndex());
  }
  const handle = await getDatabase();
  const volume = await getEventVolumeView(handle.client, {
    eventSlug,
    audience: "guest",
  });
  if (!volume) {
    return { volume: null, askboxItems: [], isBlindImmediate: false };
  }
  const [askboxItems, isBlindImmediate] = await Promise.all([
    loadEventPublicAskbox(handle.client, eventSlug, "guest"),
    checkBlindImmediate(handle.client, eventSlug),
  ]);
  return { volume, askboxItems, isBlindImmediate };
}

async function checkBlindImmediate(
  client: Awaited<ReturnType<typeof getDatabase>>["client"],
  eventSlug: string,
): Promise<boolean> {
  const res = await client.execute({
    sql: "SELECT blind_release_mode, capabilities_config_json, status FROM events WHERE slug = ? LIMIT 1",
    args: [eventSlug],
  });
  const row = res.rows[0];
  if (!row) return false;
  const status = String(row["status"] ?? "");
  if (status === "talk" || status === "archived") return false;
  if (String(row["blind_release_mode"] ?? "") !== "immediate") return false;
  try {
    const parsed = JSON.parse(String(row["capabilities_config_json"] ?? "{}")) as {
      visibilityMode?: string;
    };
    return parsed.visibilityMode === "stage_anonymous";
  } catch {
    return false;
  }
}

export async function loadEventPublicAskbox(
  client: Awaited<ReturnType<typeof getDatabase>>["client"],
  eventSlug: string,
  audience: "guest" | "member",
): Promise<readonly EventPublicAskboxEntry[]> {
  const res = await client.execute({
    sql: `SELECT i.*, w.visibility AS work_visibility
            FROM askbox_items i
            JOIN events e ON e.id = i.target_event_id
            LEFT JOIN works w ON w.id = i.target_work_id
           WHERE e.slug = ?
             AND i.scope_type = 'event_talk'
             AND i.status = 'answered_public'
             AND i.answer_html IS NOT NULL
             AND (i.target_work_id IS NULL OR (
               w.visibility IN ('published', ?)
               AND NOT EXISTS (
                 SELECT 1 FROM work_authors wa
                  WHERE wa.work_id = w.id AND wa.is_revealed <> 1
               )
             ))
           ORDER BY COALESCE(i.answered_at, i.created_at) DESC, i.id DESC
           LIMIT 50`,
    args: [eventSlug, audience === "member" ? "members_only" : "published"],
  });

  const result: EventPublicAskboxEntry[] = [];
  for (const row of res.rows) {
    const record = row as unknown as AskboxItemRow;
    let work: { visibility: "published" | "members_only"; isRevealed: boolean } | null = null;
    if (record.target_work_id !== null) {
      const vis = String(row["work_visibility"] ?? "");
      if (vis !== "published" && vis !== "members_only") continue;
      if (audience === "guest" && vis !== "published") continue;
      work = { visibility: vis, isRevealed: true };
    }
    const dto = toAskboxItemDto(record, work, audience);
    if (!dto) continue;
    result.push({
      ...dto,
      answeredAt: record.answered_at,
    });
  }
  return result;
}

export async function loadEventVolumePageBundle(options: {
  readonly category: EventCategory;
  /** Either an exact event slug or (for `powlshaw_main`) a numeric edition parameter like `"10"` or `"04"`. */
  readonly targetParam?: string | null;
}): Promise<EventVolumePageBundle | null> {
  await connection();
  const catalog = await listEventsByCategoryCached(options.category);
  if (catalog.length === 0) return null;

  // Six archived friendship events now live at the end of their main edition; an
  // exact old permalink still resolves from the full catalog below.
  const listed = catalog.filter(
    (row) =>
      !(
        row.category === "special_event" &&
        row.status === "archived" &&
        /^legacy-[2-7]-friendship$/.test(row.slug)
      ),
  );

  const wheelItems = buildCategoryWheelItems(listed, options.category);

  let targetEntry: EventCatalogEntry | undefined;
  const rawParam = options.targetParam?.trim() ?? "";
  if (rawParam.length === 0) {
    // Prefer a currently active event; otherwise resolve the newest edition's
    // canonical main activity instead of whatever `sort_order` happens to win.
    targetEntry = catalog.find(
      (row) => row.status === "writing" || row.status === "review" || row.status === "talk",
    );
    if (targetEntry === undefined) {
      if (options.category === "special_event") {
        // Activities read newest-first by real run year, so the default page is
        // the latest activity rather than whatever was imported last.
        targetEntry = listed.find((row) => row.slug === wheelItems[0]?.id);
      } else {
        const latestEdition = catalog.reduce<number | null>(
          (max, row) =>
            row.editionNumber !== null && (max === null || row.editionNumber > max)
              ? row.editionNumber
              : max,
          null,
        );
        targetEntry =
          latestEdition === null ? undefined : selectEditionEntry(listed, latestEdition);
      }
    }
  } else if (options.category === "powlshaw_main" && /^\d+$/.test(rawParam)) {
    const edNum = Number.parseInt(rawParam, 10);
    targetEntry = selectEditionEntry(catalog, edNum);
  } else {
    targetEntry = catalog.find((row) => row.slug === rawParam);
  }

  if (!targetEntry) return null;

  const actor = await getOptionalServerActor();
  let volume: EventVolumeViewDto | null;
  let askboxItems: readonly EventPublicAskboxEntry[];
  let isBlindImmediate: boolean;

  if (actor) {
    const handle = await getDatabase();
    volume = await getEventVolumeView(handle.client, {
      eventSlug: targetEntry.slug,
      audience: "member",
    });
    if (!volume) return null;
    [askboxItems, isBlindImmediate] = await Promise.all([
      loadEventPublicAskbox(handle.client, targetEntry.slug, "member"),
      checkBlindImmediate(handle.client, targetEntry.slug),
    ]);
  } else {
    const cached = await loadPublicEventVolumeCached(targetEntry.slug);
    if (!cached.volume) return null;
    volume = cached.volume;
    askboxItems = cached.askboxItems;
    isBlindImmediate = cached.isBlindImmediate;
  }

  const anthologySlugs: string[] = [];
  const workOptions: { slug: string; title: string }[] = [];
  const enrichedSections = volume.sections.map((section) => {
    // The public single-event projection keys a section as `trackSlug:roundCode`.
    // Remove only that documented suffix to keep the original track slug.
    const suffix = `:${section.roundCode ?? ""}`;
    const track = section.sectionKey.endsWith(suffix)
      ? section.sectionKey.slice(0, -suffix.length)
      : section.sectionKey;
    return {
      ...section,
      entries: section.entries.map((entry) => {
        if ("kind" in entry) return entry;
        anthologySlugs.push(entry.slug);
        workOptions.push({ slug: entry.slug, title: entry.title });
        return {
          ...entry,
          reviewsHref:
            volume.reviewCount > 0
              ? `/reviews/${encodeURIComponent(volume.event.slug)}?${new URLSearchParams({ track, work: entry.slug })}`
              : null,
        };
      }),
    };
  });

  // The wheel is keyed by edition, so a direct sub-activity URL still lights the
  // canonical main-edition slot instead of none.
  let activeWheelId =
    options.category === "powlshaw_main" && targetEntry.editionNumber !== null
      ? (selectEditionEntry(catalog, targetEntry.editionNumber)?.slug ?? targetEntry.slug)
      : targetEntry.slug;
  if (!wheelItems.some((item) => item.id === activeWheelId) && wheelItems.length > 0) {
    activeWheelId = wheelItems[0]!.id;
  }

  return {
    volume: {
      ...volume,
      sections: enrichedSections,
      anthologyWorkSlugs: anthologySlugs,
    },
    wheelItems,
    activeWheelId,
    anthologySlugs,
    askboxItems,
    workOptions,
    isBlindImmediate,
  };
}
