/**
 * Explicit activity metadata for the migrated `special_event` rows.
 *
 * The legacy migration used to derive an activity's title and year from its
 * source folder name (`2022冬活-交换写作` → 「第5届破晓 · 2022年冬季活动」). That
 * guess is wrong for several activities: the folder year is the folder's
 * season, not the year the activity actually ran, and several activities were
 * renamed after the fact.
 *
 * This table is the single source of truth for those rows. `events.title` is
 * kept in step by `apps/web/scripts/apply-event-corrections.ts`, while the
 * wheel's glyph and superscript year are read from here directly, so neither
 * depends on re-parsing a slug.
 */
export interface EventActivityMeta {
  /** Canonical activity title written back to `events.title`. */
  readonly title: string;
  /** Calendar year the activity actually ran (two-digit superscript on the wheel). */
  readonly year: number;
  /** Wheel glyph: 冬 / 夏 / 秋 / 春. */
  readonly season: "冬" | "夏" | "秋" | "春";
}

export const EVENT_ACTIVITY_META: Readonly<Record<string, EventActivityMeta>> = Object.freeze({
  "legacy-2-writing-group-summer": { title: "第2届破晓·夏季活动", year: 2019, season: "夏" },
  "legacy-2-writing-lab": { title: "第2届破晓·疯狂写作实验室", year: 2019, season: "夏" },

  "legacy-3-winter-2020": { title: "第3届破晓 · 交换写作", year: 2020, season: "冬" },

  "legacy-4-human-moon": { title: "第4届破晓·危机合约1期·人月计划", year: 2021, season: "夏" },
  "legacy-4-winter-2021": { title: "第4届破晓 · 交换写作", year: 2020, season: "冬" },
  "legacy-4-summer-2021": { title: "第4届破晓 · 二段渐进作战", year: 2021, season: "夏" },
  "legacy-4-summer-2020": { title: "第4届破晓 · 2020年夏季活动", year: 2020, season: "夏" },

  "legacy-5-winter-2022": { title: "第5届破晓 · 交换写作", year: 2021, season: "冬" },
  "legacy-5-fiction-2022": { title: "第5届破晓 · 虚构写作", year: 2022, season: "夏" },
  "legacy-5-comfort-zone": {
    title: "第5届破晓·危机合约2期·舒适圈破壁机",
    year: 2022,
    season: "夏",
  },

  "legacy-6-winter-2023": { title: "第6届破晓 · 交换写作", year: 2022, season: "冬" },
  "legacy-6-summer-2023": { title: "第6届破晓 · 夏季活动", year: 2023, season: "夏" },
  "legacy-6-mid-autumn": { title: "第6届破晓·中秋活动·合写", year: 2023, season: "秋" },

  "legacy-7-winter-2024": { title: "第7届破晓 · 交换写作", year: 2023, season: "冬" },
  "legacy-7-summer-2024": { title: "第7届破晓 · 沙盒写作", year: 2024, season: "夏" },

  "legacy-8-winter-2025": { title: "第8届破晓 · 交换写作", year: 2024, season: "冬" },
  "legacy-8-summer-2025": { title: "第8届破晓 · 文学地图", year: 2025, season: "夏" },

  "legacy-9-winter-2026": {
    title: "第9届破晓 · 危机合约3期·异世界转生",
    year: 2025,
    season: "冬",
  },
  "legacy-9-summer-2026": { title: "第9届破晓 · 融合召唤", year: 2026, season: "夏" },
});

/** Activities whose runs are split into 原稿 / 活动稿 sections inside one track. */
export const EXCHANGE_WRITING_SLUGS: readonly string[] = Object.freeze([
  "legacy-8-winter-2025",
  "legacy-7-winter-2024",
  "legacy-6-winter-2023",
  "legacy-5-winter-2022",
  "legacy-4-winter-2021",
]);
