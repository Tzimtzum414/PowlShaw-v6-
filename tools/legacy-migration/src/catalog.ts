/**
 * 活动/赛道/作者骨架（10 届全量合成）。
 *
 * 历史目录没有 `events_catalog.yaml`，所以届次、赛道一律从只读清单推导：
 * - 每届固定生成 1 个 `legacy-<n>` 活动；
 * - 赛道按路径中的 `奇幻组/科幻组/外场/文学组` 发现；
 * - 第 10 届无分类主赛道映射到 `literary`，外场映射到 `out_of_comp`；
 * - 无任何赛道提示的届次回退 `fantasy + scifi`。
 */
import { deterministicId, shortHash8 } from "./ids.js";
import type { InventoryEntry } from "./types.js";
import type { BundleAuthor, BundleEvent, BundleEventTrack, BundleWork } from "./types.js";

export type TrackVariant = BundleEventTrack["trackVariant"];

export interface Catalog {
  readonly events: readonly BundleEvent[];
  readonly eventByEdition: ReadonlyMap<number, BundleEvent>;
  readonly tracksByEdition: ReadonlyMap<number, readonly BundleEventTrack[]>;
  readonly trackById: ReadonlyMap<string, BundleEventTrack>;
}

const TRACK_ORDER: readonly TrackVariant[] = [
  "fantasy",
  "scifi",
  "literary",
  "out_of_comp",
  "special",
];

const TRACK_LABEL: Readonly<Record<TrackVariant, string>> = {
  fantasy: "奇幻组",
  scifi: "科幻组",
  literary: "文学组",
  out_of_comp: "外场",
  special: "特别活动",
};

const TRACK_HINT_TO_VARIANT: Readonly<Record<string, TrackVariant>> = {
  奇幻组: "fantasy",
  科幻组: "scifi",
  文学组: "literary",
  外场: "out_of_comp",
};

export const LEGACY_EDITORIAL_NAME = "破晓编辑室";
export const ANONYMOUS_AUTHOR_NAME = "佚名";

export function eventSlug(edition: number): string {
  return `legacy-${edition}`;
}

export function trackSlug(edition: number, variant: TrackVariant): string {
  return `legacy-${edition}-${variant}`;
}

export function buildTrack(
  edition: number,
  variant: TrackVariant,
  sortOrder: number,
): BundleEventTrack {
  const slug = trackSlug(edition, variant);
  return {
    id: deterministicId("event_track", `${edition}:${variant}`),
    slug,
    name: TRACK_LABEL[variant],
    trackVariant: variant,
    isOutOfCompBucket: variant === "out_of_comp",
    isTeaRoom: false,
    sortOrder,
  };
}

function discoverVariants(edition: number, inventory: readonly InventoryEntry[]): TrackVariant[] {
  const found = new Set<TrackVariant>();
  for (const entry of inventory) {
    if (entry.edition !== edition) continue;
    if (entry.trackHint !== null) {
      const variant = TRACK_HINT_TO_VARIANT[entry.trackHint];
      if (variant !== undefined) found.add(variant);
    }
    if (edition === 10 && /正赛/u.test(entry.sourceId)) {
      found.add("literary");
    }
    if (edition === 10 && /外场/u.test(entry.sourceId)) {
      found.add("out_of_comp");
    }
  }
  if (edition === 10) {
    found.add("literary");
    if (inventory.some((entry) => entry.edition === 10 && /外场/u.test(entry.sourceId))) {
      found.add("out_of_comp");
    }
  }
  if (found.size === 0) {
    found.add("fantasy");
    found.add("scifi");
  }
  return TRACK_ORDER.filter((variant) => found.has(variant));
}

export function buildCatalog(inventory: readonly InventoryEntry[]): Catalog {
  const editions = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const entry of inventory) {
    if (entry.edition !== null) editions.add(entry.edition);
  }

  const events: BundleEvent[] = [];
  const eventByEdition = new Map<number, BundleEvent>();
  const tracksByEdition = new Map<number, readonly BundleEventTrack[]>();
  const trackById = new Map<string, BundleEventTrack>();

  for (const edition of [...editions].sort((a, b) => a - b)) {
    const variants = discoverVariants(edition, inventory);
    const tracks = variants.map((variant, index) => buildTrack(edition, variant, index + 1));
    for (const track of tracks) {
      trackById.set(track.slug, track);
    }
    const slug = eventSlug(edition);
    const event: BundleEvent = {
      id: deterministicId("event", slug),
      legacySourceId: slug,
      slug,
      title: `第${edition}届破晓`,
      category: "powlshaw_main",
      editionNumber: edition,
      roundCode: null,
      status: "archived",
      sortOrder: edition,
      manifestoMarkdown: "",
      tracks,
    };
    events.push(event);
    eventByEdition.set(edition, event);
    tracksByEdition.set(edition, tracks);
  }

  return { events, eventByEdition, tracksByEdition, trackById };
}

/**
 * 从文件名提取作品标题：优先 `《...》`；否则剥掉组别/轮次/编号/字数/版本后缀。
 */
export function extractWorkTitle(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/u, "").trim();
  const bracket = /《([^《》]+)》/u.exec(stem);
  if (bracket?.[1] !== undefined) {
    const inner = bracket[1].trim();
    if (inner.length > 0) return inner;
  }

  let title = stem
    .replace(/^【[^】]*】\s*/u, "")
    .replace(/^\[[^\]]*\]\s*/u, "")
    .replace(/^第[一二三四五六七八九十0-9]+届/u, "")
    .replace(
      /^(?:奇幻组|科幻组|文学组|外场)?(?:第?[一二三四五六七八九十0-9]+轮|预赛|初赛|半决赛|决赛|终极对决|正赛)?(?:第[一二三四五六七八九十0-9]+组)?(?:[A-Za-z]\d{1,3})?[-—·、_\s]*/u,
      "",
    )
    .replace(/^[A-Za-z]\d{1,3}\s+/u, "")
    .replace(/【\d{2,7}】\s*$/u, "")
    .replace(/[（(]\s*\d{2,7}\s*字\s*[)）]\s*$/u, "")
    .replace(/[（(]\s*(?:终|改|修|修订|排版修正版|完)\s*[)）]\s*$/u, "")
    .replace(/\s*[(（]\d{1,2}[)）]\s*$/u, "")
    .replace(/\s*ver\d+(?:\.\d+)*\s*$/iu, "")
    .replace(/[-—_·、\s]+$/u, "")
    .trim();

  if (title.length === 0) title = stem;
  return title.length > 0 ? title : "未命名稿件";
}

/** 归一化标题，用于评议表标题 ↔ 作品文件匹配。 */
export function normalizeTitle(title: string): string {
  return title
    .replace(/^[A-Za-z]\d{1,3}\s*/u, "")
    .replace(/[\s《》〈〉【】[\]（）()·、,，。.！!？?：:；;“”‘’"'—_-]/gu, "")
    .toLowerCase();
}

/**
 * 尝试从 `作者-《标题》.docx` / `作者—标题.docx` 识别署名。
 * 识别不到时返回 null（调用方落 `佚名`）。
 */
export function guessAuthorName(fileName: string): string | null {
  const stem = fileName.replace(/\.[^.]+$/u, "");
  const bracketIndex = stem.indexOf("《");
  if (bracketIndex > 0) {
    const prefix = stem.slice(0, bracketIndex);
    const match = /([\p{L}·]{1,12})[-—_－]\s*$/u.exec(prefix);
    if (match?.[1] !== undefined) return match[1].trim();
  }
  const direct = /^([\p{L}·]{1,12})[-—_－](?!《)/u.exec(stem);
  if (direct?.[1] !== undefined) {
    const name = direct[1].trim();
    if (!/(组|轮|赛|届|第)/u.test(name)) return name;
  }
  return null;
}

export function buildOwnerAuthor(
  edition: number,
  workSourceId: string,
  displayName: string,
): BundleAuthor {
  return {
    id: deterministicId("author", `owner:${workSourceId}`),
    legacySourceId: `owner:${workSourceId}`,
    slug: `legacy-a-${shortHash8(workSourceId)}`,
    displayName,
    isClaimable: false,
    linkVisibility: "strictly_isolated",
  };
}

export function buildOfficialAuthor(edition: number): BundleAuthor {
  return {
    id: deterministicId("author", `official:${edition}`),
    legacySourceId: `official:${edition}`,
    slug: `legacy-editorial-${edition}`,
    displayName: LEGACY_EDITORIAL_NAME,
    isClaimable: false,
    linkVisibility: "strictly_isolated",
  };
}

/** 依据路径提示为作品选赛道；第 10 届 `正赛` → literary，`外场` → out_of_comp。 */
export function resolveTrackForSource(
  catalog: Catalog,
  edition: number,
  sourceId: string,
  trackHint: string | null,
): BundleEventTrack | null {
  const tracks = catalog.tracksByEdition.get(edition) ?? [];
  if (tracks.length === 0) return null;
  const hintVariant = trackHint === null ? null : TRACK_HINT_TO_VARIANT[trackHint];
  if (hintVariant !== null && hintVariant !== undefined) {
    const byHint = tracks.find((track) => track.trackVariant === hintVariant);
    if (byHint) return byHint;
  }
  if (edition === 10 && /正赛/u.test(sourceId)) {
    const literary = tracks.find((track) => track.trackVariant === "literary");
    if (literary) return literary;
  }
  if (edition === 10 && /外场/u.test(sourceId)) {
    const out = tracks.find((track) => track.trackVariant === "out_of_comp");
    if (out) return out;
  }
  return tracks[0] ?? null;
}

/** 历史作品首次投稿时间：按届次派生，跨轮稳定。 */
export function editionSubmittedAt(edition: number): string {
  const year = 2016 + Math.max(1, Math.min(edition, 10));
  return `${year}-01-01T00:00:00.000Z`;
}

export function editionPublishedYearMonth(edition: number): string {
  return `${2016 + Math.max(1, Math.min(edition, 10))}-01`;
}

export type WorkLayoutPreset = BundleWork["layoutPreset"];
