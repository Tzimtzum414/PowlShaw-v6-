import "server-only";

import { createHash } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import {
  CACHE_TAGS,
  countNetWords,
  extractReviewExcerpt,
  toPublicWorkBylinesDto,
  type PublicAuthorLinkDto,
  type ReviewCitationDto,
  type ReviewEntryViewDto,
  type ReviewEventViewDto,
  type ReviewHotCitedParagraphDto,
  type ReviewPassVote,
  type ReviewPostscriptDto,
  type ReviewSecondDto,
  type ReviewWorkGroupDto,
  type TrackVariant,
  type WorkRow,
} from "@powlshaw/contracts";
import {
  loadEventPublicAskbox,
  type EventPublicAskboxEntry,
} from "@/app/(editorial)/_lib/events-data";
import { getDatabase } from "@/server/db";
import {
  getReviewEventView,
  getReviewsIndexView,
  type ReviewsIndexView,
} from "@/server/reviews/queries";
import { realJudgeExistsSql } from "@/server/events/judge-visibility";
import { blindOrderKey, isBlindEvent } from "@/server/works/adjacent";
import { loadWorkCreditsByWorkIds } from "@/server/works/credits";

export const REVIEWS_PAGE_BATCH_SIZE = 30;

/**
 * Round 6 data migration moved three archived fifth-edition friendship works into
 * the main edition's `友谊赛` track. Their old review bookmarks still arrive with
 * `legacy-5-friendship`, so only these exact works are re-pointed; every other
 * archived bookmark keeps its own event (the star-girl work still lives there).
 */
export const LEGACY_FRIENDSHIP_REVIEW_ALIAS = {
  eventSlug: "legacy-5-friendship",
  archivedTrackSlug: "legacy-5-friendship-special",
  targetEventSlug: "legacy-5",
  targetTrackSlug: "legacy-5-friendship",
  workSlugs: ["legacy-5-79c23dff", "legacy-5-b6e0d944", "legacy-5-33132594"],
} as const;

export interface ReviewDeepLinkAlias {
  readonly eventSlug: string;
  readonly trackSlug: string;
  readonly workSlug: string;
}

/** Pure matcher; the caller still has to confirm the target in the public projection. */
export function resolveLegacyFriendshipAlias(input: {
  readonly eventSlug: string;
  readonly workSlug?: string | null | undefined;
  readonly trackSlug?: string | null | undefined;
}): ReviewDeepLinkAlias | null {
  if (input.eventSlug !== LEGACY_FRIENDSHIP_REVIEW_ALIAS.eventSlug) return null;
  const workSlug = input.workSlug ?? "";
  if (!LEGACY_FRIENDSHIP_REVIEW_ALIAS.workSlugs.some((slug) => slug === workSlug)) return null;
  const trackSlug = input.trackSlug ?? null;
  if (
    trackSlug !== null &&
    trackSlug.length > 0 &&
    trackSlug !== LEGACY_FRIENDSHIP_REVIEW_ALIAS.archivedTrackSlug
  ) {
    return null;
  }
  return {
    eventSlug: LEGACY_FRIENDSHIP_REVIEW_ALIAS.targetEventSlug,
    trackSlug: LEGACY_FRIENDSHIP_REVIEW_ALIAS.targetTrackSlug,
    workSlug,
  };
}

/** Remounts the workspace when the explicit target changes, so two same-track URLs
 *  can never inherit each other's selection or unfolded state. The accepted unfold
 *  state is part of the identity too: a back/forward step or an explicit close must
 *  remount instead of keeping the previous page's unfolded projection. */
export function reviewWorkspaceKey(input: {
  readonly eventSlug: string;
  readonly trackSlug: string;
  readonly workSlug?: string | undefined;
  readonly peersRevealed?: boolean | undefined;
}): string {
  return `${input.eventSlug}:${input.trackSlug}:${input.workSlug ?? ""}:${
    input.peersRevealed === true ? "unfolded" : "folded"
  }`;
}

export interface ReviewEventPageBundle {
  readonly view: ReviewEventViewDto;
  readonly totalWorksInTrack: number;
  readonly hasMoreGroups: boolean;
  /**
   * The deep-linked target when it sits past the continuous first batch. It is
   * deliberately kept out of `view.workGroups`: the client derives its next
   * `offset` from the rendered batch, so an injected group would shift the cursor.
   */
  readonly pinnedGroup: ReviewWorkGroupDto | null;
  /**
   * The explicit unfold is only accepted together with the server-verified session:
   * `?reveal=1` is a request, never a read grant. This seeds the client's initial
   * state so a refresh does not silently fall back to a folded projection.
   */
  readonly revealAccepted: boolean;
  readonly viewerRole: "member" | "curator" | "admin" | null;
  readonly viewerOwnAuthors: readonly {
    readonly slug: string;
    readonly displayName: string;
  }[];
  readonly viewerReviewedWorkSlugs: readonly string[];
  readonly askboxItems: readonly EventPublicAskboxEntry[];
}

async function getReviewsIndexCached(): Promise<ReviewsIndexView> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CACHE_TAGS.reviewsIndex());
  const handle = await getDatabase();
  return getReviewsIndexView(handle.client);
}

export async function loadReviewsOverviewData(): Promise<ReviewsIndexView> {
  await connection();
  return getReviewsIndexCached();
}

function opaqueTrailKey(trackSlug: string, judgeId: string): string {
  return `trail_${createHash("sha256").update(`${trackSlug}:${judgeId}`).digest("hex").slice(0, 16)}`;
}

async function loadPublicReviewEventViewCached(
  eventSlug: string,
  trackSlug?: string,
): Promise<ReviewEventViewDto | null> {
  "use cache";
  cacheLife("minutes");
  try {
    cacheTag(CACHE_TAGS.event(eventSlug), CACHE_TAGS.reviewsIndex());
  } catch {
    cacheTag(CACHE_TAGS.reviewsIndex());
  }
  const handle = await getDatabase();
  const idRes = await handle.client.execute({
    sql: "SELECT id FROM events WHERE slug = ? LIMIT 1",
    args: [eventSlug],
  });
  const eventId = idRes.rows[0]?.["id"];
  if (typeof eventId === "string" && eventId.length > 0) {
    try {
      cacheTag(CACHE_TAGS.reviews(eventId));
    } catch {
      // Ignore invalid legacy id formats
    }
  }
  return getReviewEventView(handle.client, {
    eventSlug,
    ...(trackSlug ? { trackSlug } : {}),
  });
}

function stripMarkdownPlain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~>]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Loads an additional paginated slice of `ReviewWorkGroupDto` beyond the first 30 works
 * returned by Core's `getReviewEventView()` (e.g. large historical rounds), preserving the exact
 * public/revealed/blind-order/anti-conformity rules without touching `reviewer_user_id`.
 */
export async function loadPaginatedReviewWorkGroups(options: {
  readonly eventSlug: string;
  readonly trackSlug: string;
  readonly offset: number;
  readonly limit?: number;
  readonly actorId?: string | undefined;
  readonly revealFolded?: boolean | undefined;
  /** Trusted Core view already proved an active viewer; otherwise the same row is re-checked. */
  readonly viewerIsActive?: boolean | undefined;
  /** Locate this work inside the already-published, already-ordered track set. */
  readonly targetWorkSlug?: string | undefined;
  /** Fetch only the located target; the continuous batch stays empty. */
  readonly targetOnly?: boolean | undefined;
}): Promise<{
  readonly groups: readonly ReviewWorkGroupDto[];
  readonly totalWorks: number;
  readonly hasMore: boolean;
  readonly targetGroup: ReviewWorkGroupDto | null;
}> {
  const handle = await getDatabase();
  const client = handle.client;
  const limit = Math.max(1, Math.min(options.limit ?? REVIEWS_PAGE_BATCH_SIZE, 60));

  const evRes = await client.execute({
    sql: "SELECT id, status, review_deadline_at, blind_release_mode, capabilities_config_json FROM events WHERE slug = ? LIMIT 1",
    args: [options.eventSlug],
  });
  const evRow = evRes.rows[0];
  if (!evRow) return { groups: [], totalWorks: 0, hasMore: false, targetGroup: null };
  const eventId = String(evRow["id"]);
  const nowIso = new Date().toISOString();
  const reviewDeadlineAt =
    typeof evRow["review_deadline_at"] === "string" ? evRow["review_deadline_at"] : null;
  const isBeforeReviewDeadline = reviewDeadlineAt !== null && nowIso < reviewDeadlineAt;

  const trackRes = await client.execute({
    sql: "SELECT id, slug, track_variant FROM event_tracks WHERE event_id = ? AND slug = ? LIMIT 1",
    args: [eventId, options.trackSlug],
  });
  const trackRow = trackRes.rows[0];
  if (!trackRow) return { groups: [], totalWorks: 0, hasMore: false, targetGroup: null };
  const trackId = String(trackRow["id"]);
  const trackVariant = String(trackRow["track_variant"]) as TrackVariant;

  const workRes = await client.execute({
    sql: `SELECT w.*
            FROM event_submissions es
            JOIN works w ON w.id = es.work_id
           WHERE es.event_id = ?
             AND es.track_id = ?
             AND es.advancement_status <> 'withdrawn'
             AND w.visibility = 'published'
           ORDER BY es.sort_order ASC, COALESCE(w.initial_published_at, '') ASC, w.id ASC`,
    args: [eventId, trackId],
  });

  const eventWorkIdRes = await client.execute({
    sql: `SELECT w.id FROM event_submissions es JOIN works w ON w.id = es.work_id
           WHERE es.event_id = ?
             AND es.advancement_status <> 'withdrawn'
             AND w.visibility = 'published'`,
    args: [eventId],
  });
  // Core derives the blind flag from every work in the event, never from one track.
  const credits = await loadWorkCreditsByWorkIds(
    client,
    eventWorkIdRes.rows.map((row) => String(row["id"])),
  );
  const blind =
    isBlindEvent(evRow as never, nowIso) ||
    [...credits.values()].some((bylines) => bylines.some(({ credit }) => credit.is_revealed !== 1));

  const orderedRows = blind
    ? workRes.rows
        .map((row) => ({ row, key: blindOrderKey(eventId, String(row["id"])) }))
        .sort((a, b) => a.key.localeCompare(b.key))
        .map(({ row }) => row)
    : workRes.rows;

  // Filter strictly to publicly revealed works (matching Core `getReviewEventView` `scopeReadable`)
  const eligibleWorks: {
    work: WorkRow;
    bylines: NonNullable<ReturnType<typeof toPublicWorkBylinesDto>>;
    indexLabel: string;
  }[] = [];
  for (const raw of orderedRows) {
    const work = raw as unknown as WorkRow;
    const workCredits = credits.get(work.id) ?? [];
    const bylines = toPublicWorkBylinesDto(work, workCredits);
    if (!bylines) continue;
    const allRevealed = workCredits.every((c) => c.credit.is_revealed === 1);
    if (!allRevealed) continue;
    eligibleWorks.push({
      work,
      bylines,
      indexLabel: String(eligibleWorks.length + 1),
    });
  }

  const totalWorks = eligibleWorks.length;
  const targetEntry =
    options.targetWorkSlug === undefined
      ? null
      : (eligibleWorks.find((entry) => entry.work.slug === options.targetWorkSlug) ?? null);
  const slice =
    options.targetOnly === true ? [] : eligibleWorks.slice(options.offset, options.offset + limit);
  const pageWorkIds = slice.map((entry) => entry.work.id);
  const targetOutsideSlice = targetEntry !== null && !pageWorkIds.includes(targetEntry.work.id);
  const buildEntries = targetOutsideSlice ? [...slice, targetEntry] : slice;
  if (buildEntries.length === 0) {
    return { groups: [], totalWorks, hasMore: false, targetGroup: null };
  }

  // Core folds only for an active viewer; an inactive or unknown session must never
  // inherit an unfolded read, so the same predicate is re-checked when the caller
  // cannot hand over the trusted view.
  const viewerIsActive =
    options.viewerIsActive === true ||
    (options.viewerIsActive === undefined &&
      options.actorId !== undefined &&
      (
        await client.execute({
          sql: "SELECT 1 FROM users WHERE id = ? AND status = 'active' AND is_active = 1 LIMIT 1",
          args: [options.actorId],
        })
      ).rows.length > 0);

  // Optional viewer anti-conformity & editable refs
  let viewerIsJudge = false;
  let viewerSubmittedSlugs = new Set<string>();
  let viewerEditableRefs = new Set<string>();
  if (options.actorId) {
    const [subRes, editRes, judgeRes] = await Promise.all([
      client.execute({
        sql: `SELECT DISTINCT w.slug FROM event_submissions es
                JOIN works w ON w.id = es.work_id
                JOIN work_authors wa ON wa.work_id = w.id
                JOIN authors a ON a.id = wa.author_id
               WHERE es.event_id = ? AND a.claimed_by_user_id = ?`,
        args: [eventId, options.actorId],
      }),
      client.execute({
        sql: "SELECT id FROM reviews WHERE event_id = ? AND reviewer_user_id = ? AND deleted_at IS NULL",
        args: [eventId, options.actorId],
      }),
      client.execute({
        sql: realJudgeExistsSql(),
        args: [eventId, options.actorId],
      }),
    ]);
    viewerSubmittedSlugs = new Set(subRes.rows.map((r) => String(r["slug"])));
    viewerEditableRefs = new Set(editRes.rows.map((r) => String(r["id"])));
    viewerIsJudge = judgeRes.rows.length > 0;
  }

  const batchedWorkIds = buildEntries.map((s) => s.work.id);
  const placeholders = batchedWorkIds.map(() => "?").join(", ");
  const reviewRes = await client.execute({
    sql: `SELECT r.id, r.judge_id, r.judge_display_name, r.body_markdown, r.body_html,
                 r.pass_vote, r.is_long_review, r.created_at,
                 es.work_id,
                 a.slug AS judge_author_slug, a.display_name AS judge_author_name
            FROM reviews r
            JOIN event_submissions es ON es.id = r.submission_id
            LEFT JOIN event_judges ej ON ej.id = r.judge_id AND ej.event_id = r.event_id
            LEFT JOIN authors a ON a.id = ej.author_id
           WHERE r.event_id = ?
             AND r.track_id = ?
             AND r.deleted_at IS NULL
             AND es.event_id = r.event_id
             AND es.track_id = r.track_id
             AND es.work_id IN (${placeholders})
           ORDER BY r.created_at ASC, r.id ASC`,
    args: [eventId, trackId, ...batchedWorkIds],
  });

  const reviewIds = reviewRes.rows.map((r) => String(r["id"]));
  const citationsByFrom = new Map<
    string,
    {
      citationRef: string;
      targetReviewRef: string | null;
      targetJudgeDisplayName: string | null;
      targetWorkSlug: string | null;
      targetWorkTitle: string | null;
      citation: ReviewCitationDto;
    }[]
  >();
  const citationsByTo = new Map<
    string,
    {
      citationRef: string;
      fromReviewRef: string;
      fromJudgeDisplayName: string;
      fromWorkSlug: string | null;
      fromWorkTitle: string | null;
      quotedExcerpt: string;
      quotePrefix: string;
      quoteSuffix: string;
      targetParagraphIndex: number;
    }[]
  >();
  const postscriptsByReview = new Map<
    string,
    {
      postscriptRef: string;
      postscript: ReviewPostscriptDto;
      createdDateLabel: string;
    }[]
  >();
  const secondsByReview = new Map<string, ReviewSecondDto[]>();

  if (reviewIds.length > 0) {
    const revPlaceholders = reviewIds.map(() => "?").join(", ");
    const [citRes, psRes, secRes] = await Promise.all([
      client.execute({
        // The citing review only has to belong to the event through its own track: a
        // review written in another track of the same event, or a free-standing
        // same-event review with no submission, is still a legitimate incoming
        // citation. Its submission gate (when one exists) is unchanged, and the
        // cited target keeps the same strict gate below.
        sql: `SELECT c.*, fr.judge_display_name AS from_name
                FROM review_citations c
                JOIN reviews fr ON fr.id = c.from_review_id
                JOIN event_tracks fet ON fet.id = fr.track_id
                LEFT JOIN event_submissions fes ON fes.id = fr.submission_id
                LEFT JOIN works fw ON fw.id = fes.work_id
                LEFT JOIN reviews tr ON tr.id = c.to_review_id
                LEFT JOIN event_tracks tet ON tet.id = tr.track_id
                LEFT JOIN event_submissions tes ON tes.id = tr.submission_id
                LEFT JOIN works tw ON tw.id = tes.work_id
               WHERE fr.deleted_at IS NULL
                 AND fr.event_id = ?
                 AND fet.event_id = fr.event_id
                 AND (fr.submission_id IS NULL OR (
                   fes.id IS NOT NULL
                   AND fes.event_id = fr.event_id
                   AND fes.track_id = fr.track_id
                   AND fes.advancement_status <> 'withdrawn'
                   AND fw.visibility = 'published'
                   AND NOT EXISTS (
                     SELECT 1 FROM work_authors fwa WHERE fwa.work_id = fw.id AND fwa.is_revealed <> 1
                   )
                 ))
                 AND (c.to_review_id IS NULL OR (
                   tr.deleted_at IS NULL
                   AND tr.event_id = fr.event_id
                   AND tet.event_id = tr.event_id
                   AND (tr.submission_id IS NULL OR (
                     tes.event_id = tr.event_id
                     AND tes.track_id = tr.track_id
                     AND tes.advancement_status <> 'withdrawn'
                     AND tw.visibility = 'published'
                     AND NOT EXISTS (
                       SELECT 1 FROM work_authors wa WHERE wa.work_id = tw.id AND wa.is_revealed <> 1
                     )
                   ))
                 ))
                 AND (c.from_review_id IN (${revPlaceholders})
                  OR c.to_review_id IN (${revPlaceholders}))`,
        args: [eventId, ...reviewIds, ...reviewIds],
      }),
      client.execute({
        sql: `SELECT id, review_id, display_alias, is_work_author, content_text, created_at
                FROM review_postscripts
               WHERE review_id IN (${revPlaceholders})
               ORDER BY created_at ASC`,
        args: reviewIds,
      }),
      client.execute({
        sql: `SELECT rs.review_id, ej.judge_persona_alias AS alias
                FROM review_seconds rs
                LEFT JOIN event_judges ej ON ej.event_id = ? AND ej.user_id = rs.judge_id
               WHERE rs.review_id IN (${revPlaceholders})`,
        args: [eventId, ...reviewIds],
      }),
    ]);

    for (const c of citRes.rows) {
      const fromId = String(c["from_review_id"]);
      const toId = typeof c["to_review_id"] === "string" ? c["to_review_id"] : null;
      const quotedExcerpt = String(c["quoted_excerpt"] ?? "");
      const quotePrefix = String(c["quote_prefix"] ?? "");
      const quoteSuffix = String(c["quote_suffix"] ?? "");
      const targetParagraphIndex = Number(c["target_paragraph_index"] ?? 0);

      const outList = citationsByFrom.get(fromId) ?? [];
      outList.push({
        citationRef: String(c["id"]),
        targetReviewRef: toId,
        targetJudgeDisplayName: null,
        targetWorkSlug: null,
        targetWorkTitle: null,
        citation: {
          kind: "quote",
          quotedExcerpt,
          quotePrefix,
          quoteSuffix,
          targetParagraphIndex,
        },
      });
      citationsByFrom.set(fromId, outList);

      if (toId) {
        const inList = citationsByTo.get(toId) ?? [];
        inList.push({
          citationRef: String(c["id"]),
          fromReviewRef: fromId,
          fromJudgeDisplayName: String(c["from_name"] ?? ""),
          fromWorkSlug: null,
          fromWorkTitle: null,
          quotedExcerpt,
          quotePrefix,
          quoteSuffix,
          targetParagraphIndex,
        });
        citationsByTo.set(toId, inList);
      }
    }

    for (const p of psRes.rows) {
      const rid = String(p["review_id"]);
      const list = postscriptsByReview.get(rid) ?? [];
      list.push({
        postscriptRef: String(p["id"]),
        postscript: {
          displayAlias: String(p["display_alias"] ?? ""),
          isWorkAuthor: Number(p["is_work_author"] ?? 0) === 1,
          contentText: String(p["content_text"] ?? ""),
        },
        createdDateLabel: String(p["created_at"] ?? "").slice(0, 10),
      });
      postscriptsByReview.set(rid, list);
    }

    for (const sec of secRes.rows) {
      const rid = String(sec["review_id"]);
      const list = secondsByReview.get(rid) ?? [];
      const alias =
        typeof sec["alias"] === "string" && sec["alias"].length > 0 ? sec["alias"] : "匿名附议者";
      list.push({ judgeDisplayName: alias });
      secondsByReview.set(rid, list);
    }
  }

  const rowsByWork = new Map<string, (typeof reviewRes.rows)[number][]>();
  for (const r of reviewRes.rows) {
    const wid = String(r["work_id"]);
    const list = rowsByWork.get(wid) ?? [];
    list.push(r);
    rowsByWork.set(wid, list);
  }

  const built: ReviewWorkGroupDto[] = buildEntries.map(({ work, bylines, indexLabel }) => {
    const workRevs = rowsByWork.get(work.id) ?? [];
    const folded =
      isBeforeReviewDeadline &&
      options.revealFolded !== true &&
      viewerIsActive &&
      !viewerIsJudge &&
      !viewerSubmittedSlugs.has(work.slug);

    const hotMap = new Map<number, ReviewHotCitedParagraphDto>();
    const entries: ReviewEntryViewDto[] = [];

    for (const r of workRevs) {
      const id = String(r["id"]);
      const incoming = citationsByTo.get(id) ?? [];
      for (const cit of incoming) {
        const cur = hotMap.get(cit.targetParagraphIndex);
        hotMap.set(cit.targetParagraphIndex, {
          paragraphIndex: cit.targetParagraphIndex,
          citationCount: (cur?.citationCount ?? 0) + 1,
          sampleExcerpt: cur?.sampleExcerpt ?? cit.quotedExcerpt,
        });
      }
      if (folded) continue;
      const md = String(r["body_markdown"] ?? "");
      const plain = stripMarkdownPlain(md);
      const judgeAuthorLink: PublicAuthorLinkDto | null =
        typeof r["judge_author_slug"] === "string"
          ? {
              slug: r["judge_author_slug"],
              displayName: String(r["judge_author_name"] ?? ""),
            }
          : null;
      const isBound = typeof r["judge_id"] === "string" && r["judge_id"].length > 0;
      entries.push({
        reviewRef: id,
        reviewerTrailKey: isBound
          ? opaqueTrailKey(options.trackSlug, String(r["judge_id"]))
          : `review:${id}`,
        judgeDisplayName: String(r["judge_display_name"] ?? ""),
        isBoundJudge: isBound,
        judgeAuthorLink,
        publishedDateLabel: String(r["created_at"] ?? "").slice(0, 10),
        bodyHtml: String(r["body_html"] ?? ""),
        excerpt60To85: extractReviewExcerpt(plain),
        netWordCount: countNetWords(md),
        isLongReview: Number(r["is_long_review"] ?? 0) === 1,
        canVerticalShort: Array.from(plain).length <= 36 && Array.from(plain).length > 0,
        passVote: (typeof r["pass_vote"] === "string"
          ? r["pass_vote"]
          : null) as ReviewPassVote | null,
        isEditableByViewer: viewerEditableRefs.has(id),
        outgoingCitations: citationsByFrom.get(id) ?? [],
        incomingCitations: incoming,
        seconds: secondsByReview.get(id) ?? [],
        postscripts: postscriptsByReview.get(id) ?? [],
        archivedRemovedReviews: [],
      });
    }

    return {
      groupKey: `work:${work.slug}`,
      work: {
        kind: "work",
        indexLabel,
        workSlug: work.slug,
        trackVariant,
        title: work.title,
        byline: bylines,
        reviewCount: workRevs.length,
      },
      hotCitedParagraphs: [...hotMap.values()].sort((a, b) => b.citationCount - a.citationCount),
      reviews: entries,
    };
  });

  const groups = built.slice(0, slice.length);
  // The located target is returned separately so the continuation cursor and the
  // rendered batch length never include it.
  const targetGroup = targetOutsideSlice ? (built[built.length - 1] ?? null) : null;

  return {
    groups,
    totalWorks,
    hasMore: options.targetOnly !== true && options.offset + slice.length < totalWorks,
    targetGroup,
  };
}

/**
 * Confirms an aliased deep link through the very same public projection used to
 * render the receiving page: same event, same track, not withdrawn, published,
 * every credit revealed, judged with the caller's actual viewer context. A link
 * parameter never upgrades into a read grant.
 */
export async function confirmReviewDeepLinkTarget(input: {
  readonly eventSlug: string;
  readonly trackSlug: string;
  readonly workSlug: string;
  readonly actorId?: string | undefined;
}): Promise<boolean> {
  const handle = await getDatabase();
  const view = await getReviewEventView(handle.client, {
    eventSlug: input.eventSlug,
    trackSlug: input.trackSlug,
    ...(input.actorId === undefined ? {} : { actorId: input.actorId }),
  });
  if (view === null) return false;
  // Presence in the already-qualified public projection is the whole check: no body,
  // no `reveal` parameter and no wider read is needed to decide the destination.
  return view.workGroups.some(
    (group) => group.work.kind === "work" && group.work.workSlug === input.workSlug,
  );
}

export async function loadReviewEventPageBundle(options: {
  readonly eventSlug: string;
  readonly trackSlug?: string | undefined;
  readonly revealFolded?: boolean | undefined;
  /** Deep-linked work from `?work=`; only fetched when it sits past the first batch. */
  readonly initialWorkSlug?: string | undefined;
  readonly actor: { readonly id: string; readonly role: "member" | "curator" | "admin" } | null;
}): Promise<ReviewEventPageBundle | null> {
  await connection();
  const handle = await getDatabase();
  const client = handle.client;

  // A bare `?reveal=1` never grants the unfold on its own: it is only honored for a
  // server-verified session, and the resulting projection is what accepts it.
  const unfoldRequested = options.revealFolded === true && options.actor !== null;

  const view = options.actor
    ? await getReviewEventView(client, {
        eventSlug: options.eventSlug,
        actorId: options.actor.id,
        ...(options.trackSlug ? { trackSlug: options.trackSlug } : {}),
        ...(unfoldRequested ? { revealFolded: true } : {}),
      })
    : await loadPublicReviewEventViewCached(options.eventSlug, options.trackSlug);

  if (!view) return null;
  const revealAccepted = unfoldRequested && view.viewerState !== null;

  const activeTrackSlug = view.activeTrackSlug;

  // Count total eligible works in the active track & fetch viewer auxiliary metadata
  const [trackTotalRes, askboxItems, viewerAux] = await Promise.all([
    activeTrackSlug
      ? client.execute({
          sql: `SELECT COUNT(*) AS n
                  FROM event_submissions es
                  JOIN events e ON e.id = es.event_id
                  JOIN event_tracks et ON et.id = es.track_id
                  JOIN works w ON w.id = es.work_id
                 WHERE e.slug = ? AND et.slug = ?
                   AND es.advancement_status <> 'withdrawn'
                   AND w.visibility = 'published'
                   AND NOT EXISTS (
                     SELECT 1 FROM work_authors wa WHERE wa.work_id = w.id AND wa.is_revealed <> 1
                   )`,
          args: [options.eventSlug, activeTrackSlug],
        })
      : Promise.resolve({ rows: [{ n: view.workGroups.length }] }),
    loadEventPublicAskbox(client, options.eventSlug, options.actor ? "member" : "guest"),
    options.actor
      ? Promise.all([
          client.execute({
            sql: "SELECT slug, display_name FROM authors WHERE claimed_by_user_id = ? ORDER BY created_at ASC",
            args: [options.actor.id],
          }),
          client.execute({
            sql: `SELECT DISTINCT w.slug
                    FROM reviews r
                    JOIN events e ON e.id = r.event_id
                    JOIN event_submissions es ON es.id = r.submission_id
                    JOIN works w ON w.id = es.work_id
                   WHERE e.slug = ? AND r.reviewer_user_id = ? AND r.deleted_at IS NULL`,
            args: [options.eventSlug, options.actor.id],
          }),
        ])
      : Promise.resolve(null),
  ]);

  const totalWorksInTrack = Math.max(
    view.workGroups.length,
    Number(trackTotalRes.rows[0]?.["n"] ?? view.workGroups.length),
  );

  const viewerOwnAuthors = viewerAux
    ? viewerAux[0].rows.map((r) => ({
        slug: String(r["slug"] ?? ""),
        displayName: String(r["display_name"] ?? ""),
      }))
    : [];

  const viewerReviewedWorkSlugs = viewerAux
    ? viewerAux[1].rows.map((r) => String(r["slug"] ?? "")).filter(Boolean)
    : [];

  // Deep link beyond the continuous first batch: fetch that single eligible target
  // only. Ordinary visits and in-batch targets cost no extra query.
  const initialWorkSlug = options.initialWorkSlug;
  const needsPinnedTarget =
    initialWorkSlug !== undefined &&
    initialWorkSlug.length > 0 &&
    activeTrackSlug !== undefined &&
    !view.workGroups.some(
      (group) => group.work.kind === "work" && group.work.workSlug === initialWorkSlug,
    );
  const pinnedGroup = needsPinnedTarget
    ? (
        await loadPaginatedReviewWorkGroups({
          eventSlug: options.eventSlug,
          trackSlug: activeTrackSlug,
          offset: 0,
          targetWorkSlug: initialWorkSlug,
          targetOnly: true,
          viewerIsActive: view.viewerState !== null,
          ...(options.actor ? { actorId: options.actor.id } : {}),
          ...(revealAccepted ? { revealFolded: true } : {}),
        })
      ).targetGroup
    : null;

  return {
    view,
    totalWorksInTrack,
    hasMoreGroups: totalWorksInTrack > view.workGroups.length,
    pinnedGroup,
    revealAccepted,
    viewerRole: options.actor?.role ?? null,
    viewerOwnAuthors,
    viewerReviewedWorkSlugs,
    askboxItems,
  };
}
