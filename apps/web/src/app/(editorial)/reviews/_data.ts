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
import { loadEditionEventIds } from "@/server/events/queries";
import {
  getReviewEventView,
  getReviewsIndexView,
  type ReviewsIndexView,
} from "@/server/reviews/queries";
import { blindOrderKey, isBlindEvent } from "@/server/works/adjacent";
import { loadWorkCreditsByWorkIds } from "@/server/works/credits";

export const REVIEWS_PAGE_BATCH_SIZE = 30;

export interface ReviewEventPageBundle {
  readonly view: ReviewEventViewDto;
  readonly totalWorksInTrack: number;
  readonly hasMoreGroups: boolean;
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
}): Promise<{
  readonly groups: readonly ReviewWorkGroupDto[];
  readonly totalWorks: number;
  readonly hasMore: boolean;
}> {
  const handle = await getDatabase();
  const client = handle.client;
  const limit = Math.max(1, Math.min(options.limit ?? REVIEWS_PAGE_BATCH_SIZE, 60));

  const evRes = await client.execute({
    sql: "SELECT id, slug, edition_number, status, review_deadline_at, blind_release_mode, capabilities_config_json FROM events WHERE slug = ? LIMIT 1",
    args: [options.eventSlug],
  });
  const evRow = evRes.rows[0];
  if (!evRow) return { groups: [], totalWorks: 0, hasMore: false };
  const eventId = String(evRow["id"]);
  const eventIds = await loadEditionEventIds(client, {
    id: eventId,
    slug: String(evRow["slug"] ?? ""),
    edition_number:
      evRow["edition_number"] === null || evRow["edition_number"] === undefined
        ? null
        : Number(evRow["edition_number"]),
  });
  const eventIdsSql = eventIds.map(() => "?").join(", ");
  const nowIso = new Date().toISOString();
  const reviewDeadlineAt =
    typeof evRow["review_deadline_at"] === "string" ? evRow["review_deadline_at"] : null;
  const isBeforeReviewDeadline = reviewDeadlineAt !== null && nowIso < reviewDeadlineAt;

  const trackRes = await client.execute({
    sql: `SELECT id, slug, track_variant FROM event_tracks
           WHERE event_id IN (${eventIdsSql}) AND slug = ?
           ORDER BY sort_order ASC, id ASC LIMIT 1`,
    args: [...eventIds, options.trackSlug],
  });
  const trackRow = trackRes.rows[0];
  if (!trackRow) return { groups: [], totalWorks: 0, hasMore: false };
  const trackVariant = String(trackRow["track_variant"]) as TrackVariant;

  const workRes = await client.execute({
    sql: `WITH dedup AS (
            SELECT w.*, es.sort_order AS submission_order,
                   ROW_NUMBER() OVER (
                     PARTITION BY w.id
                     ORDER BY es.sort_order ASC, w.id ASC
                   ) AS dedup_rank
              FROM event_submissions es
              JOIN works w ON w.id = es.work_id
              JOIN event_tracks et ON et.id = es.track_id
             WHERE es.event_id IN (${eventIdsSql})
               AND et.slug = ?
               AND es.advancement_status <> 'withdrawn'
               AND w.visibility = 'published'
          )
          SELECT * FROM dedup
           WHERE dedup_rank = 1
           ORDER BY submission_order ASC, COALESCE(initial_published_at, '') ASC, id ASC`,
    args: [...eventIds, options.trackSlug],
  });

  const workIds = workRes.rows.map((r) => String(r["id"]));
  const credits = await loadWorkCreditsByWorkIds(client, workIds);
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
  const slice = eligibleWorks.slice(options.offset, options.offset + limit);
  if (slice.length === 0) {
    return { groups: [], totalWorks, hasMore: false };
  }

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
               WHERE es.event_id IN (${eventIdsSql}) AND a.claimed_by_user_id = ?`,
        args: [...eventIds, options.actorId],
      }),
      client.execute({
        sql: `SELECT id FROM reviews
               WHERE event_id IN (${eventIdsSql})
                 AND reviewer_user_id = ? AND deleted_at IS NULL`,
        args: [...eventIds, options.actorId],
      }),
      client.execute({
        sql: `SELECT 1 FROM event_judges
               WHERE event_id IN (${eventIdsSql}) AND user_id = ? LIMIT 1`,
        args: [...eventIds, options.actorId],
      }),
    ]);
    viewerSubmittedSlugs = new Set(subRes.rows.map((r) => String(r["slug"])));
    viewerEditableRefs = new Set(editRes.rows.map((r) => String(r["id"])));
    viewerIsJudge = judgeRes.rows.length > 0;
  }

  const sliceWorkIds = slice.map((s) => s.work.id);
  const placeholders = sliceWorkIds.map(() => "?").join(", ");
  const reviewRes = await client.execute({
    sql: `SELECT r.id, r.judge_id, r.judge_display_name, r.body_markdown, r.body_html,
                 r.pass_vote, r.is_long_review, r.created_at,
                 es.work_id,
                 a.slug AS judge_author_slug, a.display_name AS judge_author_name
            FROM reviews r
            JOIN event_submissions es ON es.id = r.submission_id
            JOIN event_tracks et ON et.id = r.track_id
            LEFT JOIN event_judges ej ON ej.id = r.judge_id
            LEFT JOIN authors a ON a.id = ej.author_id
           WHERE r.event_id IN (${eventIdsSql})
             AND et.slug = ?
             AND r.deleted_at IS NULL
             AND es.work_id IN (${placeholders})
           ORDER BY r.created_at ASC, r.id ASC`,
    args: [...eventIds, options.trackSlug, ...sliceWorkIds],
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
        sql: `SELECT c.*, fr.judge_display_name AS from_name
                FROM review_citations c
                JOIN reviews fr ON fr.id = c.from_review_id
                LEFT JOIN reviews tr ON tr.id = c.to_review_id
                LEFT JOIN event_submissions tes ON tes.id = tr.submission_id
                LEFT JOIN works tw ON tw.id = tes.work_id
               WHERE fr.deleted_at IS NULL
                 AND (c.to_review_id IS NULL OR (
                   tr.deleted_at IS NULL
                   AND (tr.submission_id IS NULL OR (
                     tes.advancement_status <> 'withdrawn'
                     AND tw.visibility = 'published'
                     AND NOT EXISTS (
                       SELECT 1 FROM work_authors wa WHERE wa.work_id = tw.id AND wa.is_revealed <> 1
                     )
                   ))
                 ))
                 AND (c.from_review_id IN (${revPlaceholders})
                  OR c.to_review_id IN (${revPlaceholders}))`,
        args: [...reviewIds, ...reviewIds],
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

  const groups: ReviewWorkGroupDto[] = slice.map(({ work, bylines, indexLabel }) => {
    const workRevs = rowsByWork.get(work.id) ?? [];
    const folded =
      isBeforeReviewDeadline &&
      options.revealFolded !== true &&
      options.actorId !== undefined &&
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

  return {
    groups,
    totalWorks,
    hasMore: options.offset + slice.length < totalWorks,
  };
}

export async function loadReviewEventPageBundle(options: {
  readonly eventSlug: string;
  readonly trackSlug?: string | undefined;
  readonly revealFolded?: boolean | undefined;
  readonly actor: { readonly id: string; readonly role: "member" | "curator" | "admin" } | null;
}): Promise<ReviewEventPageBundle | null> {
  await connection();
  const handle = await getDatabase();
  const client = handle.client;

  const view = options.actor
    ? await getReviewEventView(client, {
        eventSlug: options.eventSlug,
        actorId: options.actor.id,
        ...(options.trackSlug ? { trackSlug: options.trackSlug } : {}),
        ...(options.revealFolded ? { revealFolded: true } : {}),
      })
    : await loadPublicReviewEventViewCached(options.eventSlug, options.trackSlug);

  if (!view) return null;

  const activeTrackSlug = view.activeTrackSlug;
  const scopeRes = await client.execute({
    sql: "SELECT id, slug, edition_number FROM events WHERE slug = ? LIMIT 1",
    args: [options.eventSlug],
  });
  const scopeRow = scopeRes.rows[0];
  const eventIds = scopeRow
    ? await loadEditionEventIds(client, {
        id: String(scopeRow["id"]),
        slug: String(scopeRow["slug"] ?? ""),
        edition_number:
          scopeRow["edition_number"] === null || scopeRow["edition_number"] === undefined
            ? null
            : Number(scopeRow["edition_number"]),
      })
    : [];
  const eventIdsSql = eventIds.map(() => "?").join(", ");

  // Count total eligible works in the active track & fetch viewer auxiliary metadata
  const [trackTotalRes, askboxItems, viewerAux] = await Promise.all([
    activeTrackSlug
      ? client.execute({
          sql: `SELECT COUNT(DISTINCT w.id) AS n
                  FROM event_submissions es
                  JOIN event_tracks et ON et.id = es.track_id
                  JOIN works w ON w.id = es.work_id
                 WHERE es.event_id IN (${eventIdsSql}) AND et.slug = ?
                   AND es.advancement_status <> 'withdrawn'
                   AND w.visibility = 'published'
                   AND NOT EXISTS (
                     SELECT 1 FROM work_authors wa WHERE wa.work_id = w.id AND wa.is_revealed <> 1
                   )`,
          args: [...eventIds, activeTrackSlug],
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
                   WHERE r.event_id IN (${eventIdsSql})
                     AND r.reviewer_user_id = ? AND r.deleted_at IS NULL`,
            args: [...eventIds, options.actor.id],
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

  return {
    view,
    totalWorksInTrack,
    hasMoreGroups: totalWorksInTrack > view.workGroups.length,
    viewerRole: options.actor?.role ?? null,
    viewerOwnAuthors,
    viewerReviewedWorkSlugs,
    askboxItems,
  };
}
