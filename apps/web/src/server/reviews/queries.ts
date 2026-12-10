/**
 * P4 — 06 §2/§3 review read models.
 *
 * Every projection is assembled server-side from joined rows and contract DTOs.
 * `reviewer_user_id` never leaves this module: reviewer trails use an opaque
 * per-event key, and a free alias is never joined to its account.
 */
import { createHash } from "node:crypto";

import {
  countNetWords,
  extractReviewExcerpt,
  extractVisibleText,
  toEventDto,
  toPublicAuthorLinkDto,
  toPublicWorkBylinesDto,
  type EventBlindReleaseMode,
  type EventDto,
  type EventStatus,
  type EventCategory,
  type PublicAuthorLinkDto,
  type ReviewCitationDto,
  type ReviewEntryViewDto,
  type ReviewEventViewDto,
  type ReviewHotCitedParagraphDto,
  type ReviewMatrixCellDto,
  type ReviewMatrixRowDto,
  type ReviewPassVote,
  type ReviewPostscriptDto,
  type ReviewSecondDto,
  type ReviewWorkGroupDto,
  type WorkRow,
} from "@powlshaw/contracts";

import type { LibsqlClient } from "../db/index.ts";
import { loadEditionEventIds, loadEventCountsById } from "../events/queries.ts";
import { blindOrderKey, isBlindEvent } from "../works/adjacent.ts";
import { loadWorkCreditsByWorkIds } from "../works/credits.ts";

export { extractVisibleText };

interface EventRowLite {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly status: EventStatus;
  readonly review_deadline_at: string | null;
  readonly blind_release_mode: EventBlindReleaseMode;
  readonly enable_pass_ticket: number;
  readonly category: EventCategory;
  readonly edition_number: number | null;
  readonly round_code: string | null;
  readonly manifesto_markdown: string;
  readonly writing_deadline_at: string | null;
  readonly emblem_asset_key: string | null;
  readonly cover_numeral: string | null;
  readonly capabilities_config_json: string;
  readonly errata_log_json: string;
  readonly sort_order: number;
  readonly created_at: string;
}

function s(value: unknown): string {
  return typeof value === "string" ? value : String(value ?? "");
}

function opaqueTrail(seed: string): string {
  return `trail_${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}

async function loadEvent(client: LibsqlClient, slug: string): Promise<EventRowLite | null> {
  const result = await client.execute({
    sql: "SELECT * FROM events WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  const row = result.rows[0];
  return row ? (row as unknown as EventRowLite) : null;
}

export interface ReviewsIndexItem {
  readonly eventSlug: string;
  readonly eventTitle: string;
  readonly category: EventCategory;
  readonly editionNumber: number | null;
  readonly displayCode: string;
  readonly status: EventStatus;
  readonly workCount: number;
  readonly reviewCount: number;
  readonly longReviewCount: number;
  readonly href: string;
}

export interface ReviewsIndexView {
  readonly mainEvents: readonly ReviewsIndexItem[];
  readonly specialEvents: readonly ReviewsIndexItem[];
}

const NUMERALS = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"] as const;

function editionCode(row: EventRowLite): string {
  const edition =
    row.edition_number === null
      ? ""
      : `第${NUMERALS[row.edition_number - 1] ?? row.edition_number}届`;
  const round = row.round_code === null ? "" : ` · ${row.round_code}`;
  return `${edition}${round}`.trim();
}

/** Independent `/reviews` overview: both categories, counts, no viewer identity. */
export async function getReviewsIndexView(client: LibsqlClient): Promise<ReviewsIndexView> {
  const result = await client.execute({
    sql: "SELECT * FROM events ORDER BY sort_order ASC, created_at ASC",
  });
  const rows = result.rows as unknown as EventRowLite[];
  const mainEvents: ReviewsIndexItem[] = [];
  const specialEvents: ReviewsIndexItem[] = [];
  const countsById = await loadEventCountsById(client);
  for (const row of rows) {
    // The archived friendship events live inside their edition's main volume as a
    // track; their standalone pages stay reachable, but they are not catalog
    // rows. This mirrors the event catalogue filter (`legacy-[2-7]-friendship`).
    if (/^legacy-[2-7]-friendship$/.test(row.slug)) continue;
    const counts = countsById.get(row.id);
    if (!counts || counts.reviewCount === 0) continue;
    const { workCount, reviewCount, longReviewCount } = counts;
    const item: ReviewsIndexItem = {
      eventSlug: row.slug,
      eventTitle: row.title,
      category: row.category,
      editionNumber: row.edition_number,
      displayCode: editionCode(row),
      status: row.status,
      workCount,
      reviewCount,
      longReviewCount,
      href: `/reviews/${row.slug}`,
    };
    if (row.category === "powlshaw_main") mainEvents.push(item);
    else specialEvents.push(item);
  }
  return { mainEvents, specialEvents };
}

interface TrackRow {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly track_variant: "fantasy" | "scifi" | "out_of_comp" | "special" | "literary";
  readonly is_tea_room: number;
}

interface ReviewJoinRow {
  readonly id: string;
  readonly event_id: string;
  readonly judge_id: string | null;
  readonly judge_display_name: string;
  readonly body_markdown: string;
  readonly body_html: string;
  readonly pass_vote: ReviewPassVote | null;
  readonly is_long_review: number;
  readonly created_at: string;
  readonly track_id: string;
  readonly track_slug: string;
  readonly submission_id: string | null;
  readonly work_id: string | null;
  readonly work_slug: string | null;
  readonly work_title: string | null;
  readonly work_visibility: string | null;
  readonly judge_author_id: string | null;
  readonly judge_author_slug: string | null;
  readonly judge_author_name: string | null;
}

const ELIGIBLE_REVIEW_PREDICATE_SQL = `
  et.event_id = r.event_id
  AND (r.submission_id IS NULL OR (
    es.event_id = r.event_id
    AND es.track_id = r.track_id
    AND es.advancement_status <> 'withdrawn'
    AND w.visibility = 'published'
  ))
`;

function sqlPlaceholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

async function loadReviewRows(
  client: LibsqlClient,
  eventIds: readonly string[],
): Promise<ReviewJoinRow[]> {
  const result = await client.execute({
    sql: `SELECT r.id, r.event_id, r.judge_id, r.judge_display_name,
                 r.body_markdown, r.body_html, r.pass_vote, r.is_long_review, r.created_at,
                 r.track_id, et.slug AS track_slug, r.submission_id,
                 w.id AS work_id, w.slug AS work_slug, w.title AS work_title,
                 w.visibility AS work_visibility,
                 ej.author_id AS judge_author_id,
                 a.slug AS judge_author_slug, a.display_name AS judge_author_name
            FROM reviews r
            JOIN event_tracks et ON et.id = r.track_id
            LEFT JOIN event_submissions es ON es.id = r.submission_id
            LEFT JOIN works w ON w.id = es.work_id
            LEFT JOIN event_judges ej ON ej.id = r.judge_id AND ej.event_id = r.event_id
            LEFT JOIN authors a ON a.id = ej.author_id
           WHERE r.event_id IN (${sqlPlaceholders(eventIds.length)}) AND r.deleted_at IS NULL
             AND ${ELIGIBLE_REVIEW_PREDICATE_SQL}
           ORDER BY et.sort_order ASC, r.created_at ASC, r.id ASC`,
    args: [...eventIds],
  });
  return result.rows as unknown as ReviewJoinRow[];
}

interface CitationRow {
  readonly id: string;
  readonly from_review_id: string;
  readonly to_review_id: string | null;
  readonly quoted_excerpt: string;
  readonly quote_prefix: string;
  readonly quote_suffix: string;
  readonly target_paragraph_index: number;
  readonly from_judge_display_name: string;
  readonly from_work_slug: string | null;
  readonly from_work_title: string | null;
}

async function loadCitationRows(
  client: LibsqlClient,
  eventIds: readonly string[],
): Promise<CitationRow[]> {
  const result = await client.execute({
    sql: `SELECT c.id, c.from_review_id, c.to_review_id, c.quoted_excerpt,
                 c.quote_prefix, c.quote_suffix, c.target_paragraph_index,
                 r.judge_display_name AS from_judge_display_name,
                 w.slug AS from_work_slug, w.title AS from_work_title
            FROM review_citations c
            JOIN reviews r ON r.id = c.from_review_id
            JOIN event_tracks et ON et.id = r.track_id
            LEFT JOIN event_submissions es ON es.id = r.submission_id
            LEFT JOIN works w ON w.id = es.work_id
            LEFT JOIN reviews tr ON tr.id = c.to_review_id
            LEFT JOIN event_tracks tet ON tet.id = tr.track_id
            LEFT JOIN event_submissions tes ON tes.id = tr.submission_id
            LEFT JOIN works tw ON tw.id = tes.work_id
           WHERE r.event_id IN (${sqlPlaceholders(eventIds.length)}) AND r.deleted_at IS NULL
             AND ${ELIGIBLE_REVIEW_PREDICATE_SQL}
             AND (c.to_review_id IS NULL OR (
               tr.id IS NOT NULL AND tr.event_id = r.event_id AND tr.deleted_at IS NULL
               AND tet.event_id = tr.event_id
               AND (tr.submission_id IS NULL OR (
                 tes.event_id = tr.event_id AND tes.track_id = tr.track_id
                 AND tes.advancement_status <> 'withdrawn' AND tw.visibility = 'published'
               ))
             ))`,
    args: [...eventIds],
  });
  return result.rows as unknown as CitationRow[];
}

interface PostscriptRow {
  readonly id: string;
  readonly review_id: string;
  readonly user_id: string | null;
  readonly author_id: string | null;
  readonly display_alias: string;
  readonly is_work_author: number;
  readonly content_text: string;
  readonly created_at: string;
}

async function loadPostscriptRows(
  client: LibsqlClient,
  eventIds: readonly string[],
): Promise<PostscriptRow[]> {
  const result = await client.execute({
    sql: `SELECT p.id, p.review_id, p.user_id, p.author_id, p.display_alias,
                 p.is_work_author, p.content_text, p.created_at
            FROM review_postscripts p
            JOIN reviews r ON r.id = p.review_id
            JOIN event_tracks et ON et.id = r.track_id
            LEFT JOIN event_submissions es ON es.id = r.submission_id
            LEFT JOIN works w ON w.id = es.work_id
           WHERE r.event_id IN (${sqlPlaceholders(eventIds.length)}) AND r.deleted_at IS NULL
             AND ${ELIGIBLE_REVIEW_PREDICATE_SQL}
           ORDER BY p.created_at ASC`,
    args: [...eventIds],
  });
  return result.rows as unknown as PostscriptRow[];
}

interface SecondRow {
  readonly review_id: string;
  readonly judge_id: string;
  readonly alias: string | null;
}

async function loadSecondRows(
  client: LibsqlClient,
  eventIds: readonly string[],
): Promise<SecondRow[]> {
  const result = await client.execute({
    sql: `SELECT rs.review_id, rs.judge_id, ej.judge_persona_alias AS alias
            FROM review_seconds rs
            JOIN reviews r ON r.id = rs.review_id
            LEFT JOIN event_judges ej ON ej.event_id = r.event_id AND ej.user_id = rs.judge_id
           WHERE r.event_id IN (${sqlPlaceholders(eventIds.length)}) AND r.deleted_at IS NULL
           ORDER BY rs.created_at ASC`,
    args: [...eventIds],
  });
  return result.rows as unknown as SecondRow[];
}

function scopeReadable(visibility: string | null, isRevealed: boolean): boolean {
  if (visibility === null) return true;
  if (visibility !== "published" && visibility !== "members_only") return false;
  return isRevealed;
}

function excerptFor(bodyMarkdown: string): string {
  return extractReviewExcerpt(extractVisibleText(bodyMarkdown, "count"));
}

function cellFor(row: ReviewJoinRow, folded: boolean, excerpt: string): ReviewMatrixCellDto {
  if (folded) return { reviewRef: row.id, density: "none", passVote: null, excerpt85: "" };
  return {
    reviewRef: row.id,
    density: row.is_long_review === 1 ? "long" : "short",
    passVote: row.pass_vote,
    excerpt85: excerpt,
  };
}

export interface ReviewEventViewOptions {
  readonly eventSlug: string;
  readonly actorId?: string;
  readonly trackSlug?: string;
  readonly now?: Date;
  /** Explicit "手动展开查看" override for the pre-deadline anti-conformity fold. */
  readonly revealFolded?: boolean;
}

interface ViewerContext {
  readonly canWriteReview: boolean;
  readonly submittedWorkSlugs: readonly string[];
  readonly mySelfWorkSlugs: readonly string[];
  readonly mySecondedReviewRefs: readonly string[];
  readonly myEditableReviewRefs: readonly string[];
  readonly isEventJudge: boolean;
}

async function loadViewerContext(
  client: LibsqlClient,
  eventIds: readonly string[],
  eventStatus: EventStatus,
  actorId: string | undefined,
): Promise<ViewerContext | null> {
  if (actorId === undefined) return null;
  const user = await client.execute({
    sql: "SELECT 1 FROM users WHERE id = ? AND status = 'active' AND is_active = 1 LIMIT 1",
    args: [actorId],
  });
  if (user.rows.length === 0) return null;
  const submitted = await client.execute({
    sql: `SELECT DISTINCT w.slug FROM event_submissions es
            JOIN works w ON w.id = es.work_id
            JOIN work_authors wa ON wa.work_id = w.id
            JOIN authors a ON a.id = wa.author_id
           WHERE es.event_id IN (${sqlPlaceholders(eventIds.length)})
             AND a.claimed_by_user_id = ?`,
    args: [...eventIds, actorId],
  });
  const seconded = await client.execute({
    sql: `SELECT rs.review_id FROM review_seconds rs
            JOIN reviews r ON r.id = rs.review_id
           WHERE r.event_id IN (${sqlPlaceholders(eventIds.length)}) AND rs.judge_id = ?`,
    args: [...eventIds, actorId],
  });
  const editable = await client.execute({
    sql: `SELECT id FROM reviews
           WHERE event_id IN (${sqlPlaceholders(eventIds.length)})
             AND reviewer_user_id = ? AND deleted_at IS NULL`,
    args: [...eventIds, actorId],
  });
  // Only an alias-bearing judge row is a real judge. `loadBoundJudgeId` in
  // `write.ts` materialises an empty-alias row as the `review_seconds` FK
  // sentinel when any member writes with time-on-task or seconds a review;
  // counting those rows here would let a member bypass the sealed fold.
  const judge = await client.execute({
    sql: `SELECT 1 FROM event_judges
           WHERE event_id IN (${sqlPlaceholders(eventIds.length)})
             AND user_id = ? AND judge_persona_alias IS NOT NULL
             AND judge_persona_alias <> ''
           LIMIT 1`,
    args: [...eventIds, actorId],
  });
  const slugs = submitted.rows.map((row) => s(row["slug"]));
  return {
    canWriteReview: eventStatus === "review",
    submittedWorkSlugs: slugs,
    mySelfWorkSlugs: slugs,
    mySecondedReviewRefs: seconded.rows.map((row) => s(row["review_id"])),
    myEditableReviewRefs: editable.rows.map((row) => s(row["id"])),
    isEventJudge: judge.rows.length > 0,
  };
}

function emptyView(event: EventDto): ReviewEventViewDto {
  return {
    event,
    enablePassTicket: false,
    isBeforeReviewDeadline: false,
    tracks: [],
    activeTrackSlug: "",
    reviewerTrails: [],
    matrixRows: [],
    workGroups: [],
    teaRoomReviews: [],
    nextCursor: null,
    viewerState: null,
  };
}

/**
 * Per-event review view (`06 §3`). Both desktop matrix and mobile silk canvas
 * consume the same DTO; the server folds free-alias bodies before the review
 * deadline for a viewer who has not submitted that work.
 */
export async function getReviewEventView(
  client: LibsqlClient,
  options: ReviewEventViewOptions,
): Promise<ReviewEventViewDto | null> {
  const eventRow = await loadEvent(client, options.eventSlug);
  if (eventRow === null) return null;
  const event = toEventDto(eventRow as never);
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const isBeforeReviewDeadline =
    eventRow.review_deadline_at !== null && nowIso < eventRow.review_deadline_at;
  // The edition envelope is resolved by the shared closure helper: only the main
  // round and its companions (friendship / 外场) belong to the volume, never the
  // winter, summer or crisis rounds that happen to share `edition_number`.
  const scopedEventIds = await loadEditionEventIds(client, eventRow);
  const tracksResult = await client.execute({
    sql: `SELECT * FROM event_tracks
           WHERE event_id IN (${sqlPlaceholders(scopedEventIds.length)})
           ORDER BY sort_order ASC, slug ASC`,
    args: scopedEventIds,
  });
  const tracksBySlug = new Map<string, TrackRow>();
  for (const track of tracksResult.rows as unknown as TrackRow[]) {
    if (!tracksBySlug.has(track.slug)) tracksBySlug.set(track.slug, track);
  }
  const tracks = [...tracksBySlug.values()];
  if (tracks.length === 0) return emptyView(event);

  const viewer = await loadViewerContext(client, scopedEventIds, eventRow.status, options.actorId);
  const reviews = await loadReviewRows(client, scopedEventIds);
  const citations = await loadCitationRows(client, scopedEventIds);
  const postscripts = await loadPostscriptRows(client, scopedEventIds);
  const seconds = await loadSecondRows(client, scopedEventIds);
  const workRows = await client.execute({
    sql: `WITH dedup AS (
            SELECT w.*, es.track_id, et.slug AS track_slug,
                   ROW_NUMBER() OVER (
                     PARTITION BY w.id
                     ORDER BY et.sort_order ASC, et.slug ASC, es.sort_order ASC
                   ) AS dedup_rank
              FROM event_submissions es
              JOIN works w ON w.id = es.work_id
              JOIN event_tracks et ON et.id = es.track_id
             WHERE es.event_id IN (${sqlPlaceholders(scopedEventIds.length)})
               AND es.advancement_status <> 'withdrawn' AND w.visibility = 'published'
          )
          SELECT * FROM dedup
           WHERE dedup_rank = 1
           ORDER BY COALESCE(initial_published_at, '') ASC, id ASC`,
    args: scopedEventIds,
  });
  const credits = await loadWorkCreditsByWorkIds(
    client,
    workRows.rows.map((row) => s(row["id"])),
  );

  const citationBySource = new Map<string, CitationRow[]>();
  const citationByTarget = new Map<string, CitationRow[]>();
  for (const citation of citations) {
    const source = citationBySource.get(citation.from_review_id) ?? [];
    source.push(citation);
    citationBySource.set(citation.from_review_id, source);
    if (citation.to_review_id !== null) {
      const target = citationByTarget.get(citation.to_review_id) ?? [];
      target.push(citation);
      citationByTarget.set(citation.to_review_id, target);
    }
  }
  const postscriptByReview = new Map<string, PostscriptRow[]>();
  for (const postscript of postscripts) {
    const list = postscriptByReview.get(postscript.review_id) ?? [];
    list.push(postscript);
    postscriptByReview.set(postscript.review_id, list);
  }
  const secondByReview = new Map<string, SecondRow[]>();
  for (const second of seconds) {
    const list = secondByReview.get(second.review_id) ?? [];
    list.push(second);
    secondByReview.set(second.review_id, list);
  }

  // Resolve every readable work once, so the per-track counts and the rendered
  // rows share one visibility decision. Tracks are keyed by slug because the
  // edition envelope spans several events whose sibling rows carry different
  // `track_id` values for the same logical track.
  const workCountByTrack = new Map<string, number>();
  for (const raw of workRows.rows) {
    const work = raw as unknown as WorkRow & { track_id: string; track_slug: string };
    const workCredits = credits.get(work.id) ?? [];
    const bylines = toPublicWorkBylinesDto(work, workCredits);
    if (bylines === null) continue;
    const workRevealed = workCredits.every((credit) => credit.credit.is_revealed === 1);
    if (!scopeReadable(work.visibility, workRevealed)) continue;
    workCountByTrack.set(work.track_slug, (workCountByTrack.get(work.track_slug) ?? 0) + 1);
  }
  const freeReviewCountByTrack = new Map<string, number>();
  for (const row of reviews) {
    if (row.submission_id !== null) continue;
    freeReviewCountByTrack.set(
      row.track_slug,
      (freeReviewCountByTrack.get(row.track_slug) ?? 0) + 1,
    );
  }

  // The bare event URL must open a track that actually has something to read.
  // Historical editions carry theme root tracks (`奇幻组`/`科幻组`) sorted before
  // their round tracks and holding no submissions, so "first non-tea-room"
  // landed on an empty page. A track with no visible work and no submission-less
  // review is not offered at all; an explicit `?track=` pointing at one falls
  // back to the default instead of presenting an empty tab.
  const trackHasContent = (track: TrackRow): boolean =>
    (workCountByTrack.get(track.slug) ?? 0) > 0 ||
    (freeReviewCountByTrack.get(track.slug) ?? 0) > 0;
  const requestedTrack =
    options.trackSlug === undefined
      ? undefined
      : tracks.find((track) => track.slug === options.trackSlug);
  const defaultTrack =
    tracks.find((track) => (workCountByTrack.get(track.slug) ?? 0) > 0) ??
    tracks.find((track) => (freeReviewCountByTrack.get(track.slug) ?? 0) > 0) ??
    tracks.find((track) => track.is_tea_room !== 1) ??
    tracks[0]!;
  const activeTrack =
    requestedTrack !== undefined && trackHasContent(requestedTrack) ? requestedTrack : defaultTrack;
  // Keep the active track in the DTO even when the whole event is empty, so the
  // reader always has a valid `activeTrackSlug` to fall back to.
  const visibleTracks = tracks.filter(
    (track) => trackHasContent(track) || track.slug === activeTrack.slug,
  );

  const reviewsByWork = new Map<string, ReviewJoinRow[]>();
  const teaRoomReviews: ReviewEntryViewDto[] = [];
  // 06 §3.1 / D71 anti-conformity: before the review deadline a member who has
  // not written any review for this edition must not read peer bodies, including
  // submission-less entries that have no work scope to check. The fold is decided
  // per row by the *source* event, not by the page event: a volume that carries a
  // friendship round must not fold that round's tea-room bodies (it is a
  // non-competitive special event), while the competitive round keeps folding.
  const foldPrecondition =
    isBeforeReviewDeadline &&
    options.revealFolded !== true &&
    viewer !== null &&
    !viewer.isEventJudge &&
    viewer.myEditableReviewRefs.length === 0;
  const mainRoundEventIds = new Set<string>();
  if (foldPrecondition) {
    const competitive = await client.execute({
      sql: `SELECT id FROM events
             WHERE id IN (${sqlPlaceholders(scopedEventIds.length)})
               AND category = 'powlshaw_main'`,
      args: scopedEventIds,
    });
    for (const row of competitive.rows) mainRoundEventIds.add(s(row["id"]));
  }
  const reviewerTrailMap = new Map<
    string,
    { judgeDisplayName: string; authorLink: PublicAuthorLinkDto | null; reviewCount: number }
  >();
  const trackCounts = new Map<string, number>();

  for (const row of reviews) {
    if (row.submission_id === null) {
      if (row.track_slug !== activeTrack.slug) continue;
      if (mainRoundEventIds.has(row.event_id)) continue;
      const entry = buildEntry(row, [], [], []);
      if (entry !== null) teaRoomReviews.push(entry);
      continue;
    }
    const allRevealed = (credits.get(row.work_id ?? "") ?? []).every(
      (credit) => credit.credit.is_revealed === 1,
    );
    if (!scopeReadable(row.work_visibility, allRevealed)) continue;
    if (row.track_slug !== activeTrack.slug) continue;
    const list = reviewsByWork.get(row.work_id ?? "") ?? [];
    list.push(row);
    reviewsByWork.set(row.work_id ?? "", list);
    trackCounts.set(row.track_slug, (trackCounts.get(row.track_slug) ?? 0) + 1);

    const trail = trailKeyFor(row, activeTrack.slug);
    if (!reviewerTrailMap.has(trail)) {
      const link =
        row.judge_author_id !== null &&
        row.judge_author_slug !== null &&
        row.judge_author_name !== null
          ? toPublicAuthorLinkDto({
              id: row.judge_author_id,
              slug: row.judge_author_slug,
              display_name: row.judge_author_name,
            } as never)
          : null;
      reviewerTrailMap.set(trail, {
        judgeDisplayName: row.judge_display_name,
        authorLink: link,
        reviewCount: 0,
      });
    }
    const meta = reviewerTrailMap.get(trail)!;
    reviewerTrailMap.set(trail, { ...meta, reviewCount: meta.reviewCount + 1 });
  }

  const matrixRows: ReviewMatrixRowDto[] = [];
  const workGroups: ReviewWorkGroupDto[] = [];
  const blind =
    isBlindEvent(eventRow, nowIso) ||
    [...credits.values()].some((bylines) => bylines.some(({ credit }) => credit.is_revealed !== 1));
  const rows = blind
    ? workRows.rows
        .map((row) => ({ row, key: blindOrderKey(eventRow.id, s(row["id"])) }))
        .sort((a, b) => a.key.localeCompare(b.key))
        .map(({ row }) => row)
    : workRows.rows;
  let index = 0;
  for (const raw of rows) {
    const work = raw as unknown as WorkRow & { track_id: string; track_slug: string };
    if (work.track_slug !== activeTrack.slug) continue;
    const workCredits = credits.get(work.id) ?? [];
    const bylines = toPublicWorkBylinesDto(work, workCredits);
    if (bylines === null) continue;
    const workRevealed = workCredits.every((credit) => credit.credit.is_revealed === 1);
    if (!scopeReadable(work.visibility, workRevealed)) continue;
    index += 1;
    const workReviewRows = reviewsByWork.get(work.id) ?? [];
    const folded =
      isBeforeReviewDeadline &&
      options.revealFolded !== true &&
      viewer !== null &&
      !viewer.isEventJudge &&
      !viewer.submittedWorkSlugs.includes(work.slug);
    const cells: Record<string, ReviewMatrixCellDto> = {};
    for (const reviewRow of workReviewRows) {
      const trail = trailKeyFor(reviewRow, activeTrack.slug);
      cells[trail] ??= cellFor(reviewRow, folded, excerptFor(reviewRow.body_markdown));
    }
    const voteSummary = { passCount: 0, failCount: 0, abstainCount: 0 };
    for (const cell of Object.values(cells)) {
      if (cell.passVote === "pass") voteSummary.passCount += 1;
      else if (cell.passVote === "fail") voteSummary.failCount += 1;
      else if (cell.passVote === "abstain") voteSummary.abstainCount += 1;
    }
    matrixRows.push({
      rowKey: `work:${work.slug}`,
      entry: {
        kind: "work",
        indexLabel: String(index),
        workSlug: work.slug,
        trackVariant: activeTrack.track_variant,
        title: work.title,
        byline: bylines,
      },
      cellsByReviewerKey: cells,
      voteSummary,
    });

    const hotByParagraph = new Map<number, ReviewHotCitedParagraphDto>();
    const entries: ReviewEntryViewDto[] = [];
    for (const reviewRow of workReviewRows) {
      const incoming = citationByTarget.get(reviewRow.id) ?? [];
      for (const citation of incoming) {
        const paragraphIndex = citation.target_paragraph_index;
        const current = hotByParagraph.get(paragraphIndex);
        hotByParagraph.set(paragraphIndex, {
          paragraphIndex,
          citationCount: (current?.citationCount ?? 0) + 1,
          sampleExcerpt: current?.sampleExcerpt ?? citation.quoted_excerpt,
        });
      }
      if (folded) continue;
      const entry = buildEntry(
        reviewRow,
        citationBySource.get(reviewRow.id) ?? [],
        citationByTarget.get(reviewRow.id) ?? [],
        postscriptByReview.get(reviewRow.id) ?? [],
        secondByReview.get(reviewRow.id) ?? [],
        viewer,
      );
      if (entry !== null) entries.push(entry);
    }
    workGroups.push({
      groupKey: `work:${work.slug}`,
      work: {
        kind: "work",
        indexLabel: String(index),
        workSlug: work.slug,
        trackVariant: activeTrack.track_variant,
        title: work.title,
        byline: bylines,
        reviewCount: workReviewRows.length,
      },
      hotCitedParagraphs: [...hotByParagraph.values()].sort(
        (a, b) => b.citationCount - a.citationCount,
      ),
      reviews: entries,
    });
  }

  const trackDtos = visibleTracks.map((track) => {
    return {
      slug: track.slug,
      name: track.name,
      variant: track.track_variant,
      isTeaRoom: track.is_tea_room === 1,
      workCount: workCountByTrack.get(track.slug) ?? 0,
      reviewCount: trackCounts.get(track.slug) ?? 0,
    };
  });

  const viewerState =
    viewer === null
      ? null
      : {
          canWriteReview: viewer.canWriteReview,
          submittedWorkSlugs: viewer.submittedWorkSlugs,
          mySelfWorkSlugs: viewer.mySelfWorkSlugs,
          mySecondedReviewRefs: viewer.mySecondedReviewRefs,
          myEditableReviewRefs: viewer.myEditableReviewRefs,
        };

  return {
    event,
    enablePassTicket: eventRow.enable_pass_ticket === 1,
    isBeforeReviewDeadline,
    tracks: trackDtos,
    activeTrackSlug: activeTrack.slug,
    reviewerTrails: [...reviewerTrailMap.entries()].map(([reviewerTrailKey, meta]) => ({
      reviewerTrailKey,
      judgeDisplayName: meta.judgeDisplayName,
      authorLink: meta.authorLink,
      reviewCount: meta.reviewCount,
    })),
    matrixRows,
    workGroups,
    teaRoomReviews,
    // The contract field stays (`string | null`), but this projection is no
    // longer paged: everything visible is already in the arrays above. A
    // core-side truncation made the tail of a long round unreachable (e.g. works
    // #31..N of a 39-work round), so the reader batches its own rendering.
    nextCursor: null,
    viewerState,
  };
}

function trailKeyFor(row: ReviewJoinRow, trackSlug: string): string {
  // A bound judge is stable per event; a free alias is per review so two pen
  // names owned by the same account can never be linked publicly.
  return row.judge_id === null ? `review:${row.id}` : opaqueTrail(`${trackSlug}:${row.judge_id}`);
}

function buildEntry(
  row: ReviewJoinRow,
  outgoing: readonly CitationRow[],
  incoming: readonly CitationRow[],
  postscripts: readonly PostscriptRow[],
  seconds: readonly SecondRow[] = [],
  viewer?: ViewerContext | null,
): ReviewEntryViewDto | null {
  const plain = extractVisibleText(row.body_markdown, "count");
  const outgoingDtos: {
    citationRef: string;
    targetReviewRef: string | null;
    targetJudgeDisplayName: string | null;
    targetWorkSlug: string | null;
    targetWorkTitle: string | null;
    citation: ReviewCitationDto;
  }[] = outgoing.map((citation) => ({
    citationRef: citation.id,
    targetReviewRef: citation.to_review_id,
    targetJudgeDisplayName: null,
    targetWorkSlug: row.work_slug,
    targetWorkTitle: row.work_title,
    citation: {
      kind: "quote",
      quotedExcerpt: citation.quoted_excerpt,
      quotePrefix: citation.quote_prefix,
      quoteSuffix: citation.quote_suffix,
      targetParagraphIndex: citation.target_paragraph_index,
    },
  }));
  const incomingDtos = incoming.map((citation) => ({
    citationRef: citation.id,
    fromReviewRef: citation.from_review_id,
    fromJudgeDisplayName: citation.from_judge_display_name,
    fromWorkSlug: citation.from_work_slug,
    fromWorkTitle: citation.from_work_title,
    quotedExcerpt: citation.quoted_excerpt,
    quotePrefix: citation.quote_prefix,
    quoteSuffix: citation.quote_suffix,
    targetParagraphIndex: citation.target_paragraph_index,
  }));
  const postscriptDtos: {
    postscriptRef: string;
    postscript: ReviewPostscriptDto;
    createdDateLabel: string;
  }[] = postscripts.map((postscript) => ({
    postscriptRef: postscript.id,
    postscript: {
      displayAlias: postscript.display_alias,
      isWorkAuthor: postscript.is_work_author === 1,
      contentText: postscript.content_text,
    },
    createdDateLabel: postscript.created_at.slice(0, 10),
  }));
  const secondDtos: ReviewSecondDto[] = seconds.map((second) => ({
    judgeDisplayName: second.alias === null || second.alias === "" ? "匿名附议者" : second.alias,
  }));
  return {
    reviewRef: row.id,
    reviewerTrailKey:
      row.judge_id === null ? `review:${row.id}` : opaqueTrail(`${row.track_slug}:${row.judge_id}`),
    judgeDisplayName: row.judge_display_name,
    isBoundJudge: row.judge_id !== null,
    judgeAuthorLink:
      row.judge_author_slug === null
        ? null
        : { slug: row.judge_author_slug, displayName: row.judge_author_name ?? "" },
    publishedDateLabel: row.created_at.slice(0, 10),
    bodyHtml: row.body_html,
    excerpt60To85: excerptFor(row.body_markdown),
    netWordCount: countNetWords(row.body_markdown),
    isLongReview: row.is_long_review === 1,
    canVerticalShort: Array.from(plain.replace(/\s+/g, " ").trim()).length <= 36,
    passVote: row.pass_vote,
    isEditableByViewer: viewer?.myEditableReviewRefs.includes(row.id) === true,
    outgoingCitations: outgoingDtos,
    incomingCitations: incomingDtos,
    seconds: secondDtos,
    postscripts: postscriptDtos,
    archivedRemovedReviews: [],
  };
}
