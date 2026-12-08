/**
 * P6 · 08 §4 R1 / §1.4 — salon quote visibility gate (`D48`, `D53`, `D75`).
 *
 * One resolver turns a client-supplied quote target into the frozen
 * `source_work_id` + `source_ref_json` snapshot. It never throws: the caller
 * maps `status`/`code` onto the structured action result.
 *
 * Hard rules encoded here:
 * - A `public` post may only ever expose a source that is already publicly
 *   displayable: `works.visibility='published'`, every credit revealed and,
 *   for chapters, `work_chapters.visibility='published'`. Anything blind is a
 *   flat 403 `blind_work_public_quote_blocked` — the response must not reveal
 *   whether the unrevealed work even exists behind the slug.
 * - A `members_only` post may quote blind work / members-only work or chapter.
 *   Nothing is exposed through `source` (always `null`), the stored snapshot is
 *   still written, and the byline degrades to the actor's own unrevealed
 *   `stage_alias_code`, else `匿名`.
 * - `book_chapter` quotes are never public (the contract schema blocks them
 *   first; a direct call must still 403) and stay behind the co-reading gate:
 *   `reading_enrollments` row + not `taken_down` + spoiler progress. `taken_down`
 *   wins over every other answer (404 for both visibilities, matching `07`), and
 *   the snapshot carries the book identity, so `source_work_id` is always `null`.
 * - Non-published works (draft / pending_review / submitted_sealed) are a flat
 *   404 for both post visibilities: a sealed submission must be as absent as
 *   an unknown slug.
 *
 * Chapter indexing (`work_chapters` has no `chapter_index` column): a
 * `work_chapter` target is addressed by its 1-based position among non-draft
 * chapters ordered by `sort_order ASC, slug ASC, id ASC` — the same order the
 * reading TOC uses once drafts are filtered out. Draft chapters therefore never
 * occupy a slot and can never be quoted. An omitted index means the opening
 * chapter; a malformed or out-of-range index is `chapter_not_found`.
 */
import type { CreateSalonPostInput, PublicSalonQuoteSource } from "@powlshaw/contracts";

import type { SessionActor } from "../auth/session.ts";
import type { LibsqlClient } from "../db/index.ts";
import { findEnrollment, findReadingBookBySlug } from "../reading/permissions.ts";
import { ALL_WORK_CREDITS_REVEALED_SQL, loadWorkCreditsByWorkIds } from "../works/credits.ts";
import { isPublicWorkSlug } from "../works/ids.ts";

export type SalonQuoteErrorCode =
  | "quote_source_not_found"
  | "blind_work_public_quote_blocked"
  | "reading_book_public_quote_blocked"
  | "book_chapter_not_enrolled"
  | "spoiler_locked"
  | "chapter_not_found";

export interface ResolvedSalonQuote {
  /** Publicly displayable projection, or `null` when the source stays members-only. */
  readonly source: PublicSalonQuoteSource | null;
  /** `works.id` for `work` / `work_chapter`; always `null` for `book_chapter`. */
  readonly sourceWorkId: string | null;
  /** Serialized §1.3 snapshot persisted to `salon_posts.source_ref_json`. */
  readonly sourceRefJson: string;
  /** `members_only` blind-work byline override (`stage_alias_code` or `匿名`). */
  readonly displayNameOverride: string | null;
  /** Verbatim client text; persistence is handled by the caller. */
  readonly quoteText: string;
}

export type SalonQuoteResolution =
  | { readonly ok: true; readonly value: ResolvedSalonQuote }
  | { readonly ok: false; readonly status: 400 | 403 | 404; readonly code: SalonQuoteErrorCode };

/** §1.4 — fallback byline when the actor holds no alias on a blind work. */
export const SALON_QUOTE_ANONYMOUS_BYLINE = "匿名";
/** §MT-P6-02 — revealed authors are joined with this separator (micro-card parity). */
export const SALON_QUOTE_BYLINE_SEPARATOR = " · ";

type Reader = Pick<LibsqlClient, "execute">;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const integer = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const fail = (
  status: 400 | 403 | 404,
  code: SalonQuoteErrorCode,
): {
  readonly ok: false;
  readonly status: 400 | 403 | 404;
  readonly code: SalonQuoteErrorCode;
} => ({
  ok: false,
  status,
  code,
});

interface WorkProbe {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly visibility: string;
}

interface CreditProbe {
  readonly displayName: string;
  readonly sortOrder: number;
  readonly isRevealed: boolean;
  readonly stageAliasCode: string | null;
  readonly claimedByUserId: string | null;
}

interface ChapterProbe {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly visibility: string;
}

async function findQuotableWork(client: Reader, slug: string): Promise<WorkProbe | null> {
  const result = await client.execute({
    sql: "SELECT id, slug, title, visibility FROM works WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: text(row["id"]),
    slug: text(row["slug"]),
    title: text(row["title"]),
    visibility: text(row["visibility"]),
  };
}

async function loadCreditProbes(client: Reader, workId: string): Promise<CreditProbe[]> {
  const result = await client.execute({
    sql: `SELECT wa.sort_order AS sort_order,
                 wa.stage_alias_code AS stage_alias_code,
                 wa.is_revealed AS is_revealed,
                 a.display_name AS display_name,
                 a.claimed_by_user_id AS claimed_by_user_id
            FROM work_authors wa
            JOIN authors a ON a.id = wa.author_id
           WHERE wa.work_id = ?
           ORDER BY wa.sort_order ASC, wa.author_id ASC`,
    args: [workId],
  });
  return result.rows.map((row) => ({
    displayName: text(row["display_name"]).trim(),
    sortOrder: integer(row["sort_order"]),
    isRevealed: integer(row["is_revealed"]) === 1,
    stageAliasCode: row["stage_alias_code"] === null ? null : text(row["stage_alias_code"]),
    claimedByUserId: row["claimed_by_user_id"] === null ? null : text(row["claimed_by_user_id"]),
  }));
}

async function loadQuotableChapters(client: Reader, workId: string): Promise<ChapterProbe[]> {
  const result = await client.execute({
    sql: `SELECT id, slug, title, visibility
            FROM work_chapters
           WHERE work_id = ? AND visibility IN ('published', 'members_only')
           ORDER BY sort_order ASC, slug ASC, id ASC`,
    args: [workId],
  });
  return result.rows.map((row) => ({
    id: text(row["id"]),
    slug: text(row["slug"]),
    title: text(row["title"]),
    visibility: text(row["visibility"]),
  }));
}

async function findBookChapter(
  client: Reader,
  bookId: string,
  chapterIndex: number,
): Promise<{ readonly id: string; readonly title: string } | null> {
  const result = await client.execute({
    sql: "SELECT id, title FROM reading_chapters WHERE book_id = ? AND chapter_index = ? LIMIT 1",
    args: [bookId, chapterIndex],
  });
  const row = result.rows[0];
  if (!row) return null;
  return { id: text(row["id"]), title: text(row["title"]) };
}

/** Revealed authors only, in credit order, joined with ` · ` (§MT-P6-02). */
function revealedByline(credits: readonly CreditProbe[]): string {
  return credits
    .filter((credit) => credit.isRevealed && credit.displayName.length > 0)
    .map((credit) => credit.displayName)
    .join(SALON_QUOTE_BYLINE_SEPARATOR);
}

/** §1.4 — the actor's own unrevealed alias, otherwise `匿名`. Never another person's alias. */
function actorBlindByline(credits: readonly CreditProbe[], actor: SessionActor): string {
  const own = credits.find(
    (credit) =>
      !credit.isRevealed &&
      credit.claimedByUserId === actor.id &&
      credit.stageAliasCode !== null &&
      credit.stageAliasCode.trim().length > 0,
  );
  return own?.stageAliasCode?.trim() ?? SALON_QUOTE_ANONYMOUS_BYLINE;
}

const chapterIndexFrom = (value: number | undefined): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 ? value : null;

function publicWorkSource(
  work: WorkProbe,
  credits: readonly CreditProbe[],
  quoteText: string,
  chapterIndex: number | null,
): PublicSalonQuoteSource {
  const base: PublicSalonQuoteSource = {
    slug: work.slug,
    title: work.title,
    quoteText,
    authorDisplayName: revealedByline(credits),
    workId: work.id,
    visibility: "published",
    isRevealed: true,
  };
  return chapterIndex === null ? base : { ...base, chapterIndex };
}

function resolveWorkQuote(
  work: WorkProbe,
  credits: readonly CreditProbe[],
  quoteText: string,
  visibility: "public" | "members_only",
  hasUnrevealed: boolean,
  actor: SessionActor,
): SalonQuoteResolution {
  if (visibility === "public") {
    if (work.visibility === "members_only" || hasUnrevealed) {
      return fail(403, "blind_work_public_quote_blocked");
    }
  }
  const publiclyDisplayable = work.visibility === "published" && !hasUnrevealed;
  return {
    ok: true,
    value: {
      source: publiclyDisplayable ? publicWorkSource(work, credits, quoteText, null) : null,
      sourceWorkId: work.id,
      sourceRefJson: JSON.stringify({
        targetType: "work",
        workId: work.id,
        slug: work.slug,
        chapterIndex: null,
        quoteText,
      }),
      displayNameOverride:
        visibility === "members_only" && hasUnrevealed ? actorBlindByline(credits, actor) : null,
      quoteText,
    },
  };
}

async function resolveWorkChapterQuote(
  client: Reader,
  work: WorkProbe,
  credits: readonly CreditProbe[],
  quoteSource: NonNullable<CreateSalonPostInput["quoteSource"]>,
  visibility: "public" | "members_only",
  hasUnrevealed: boolean,
  actor: SessionActor,
): Promise<SalonQuoteResolution> {
  // A blind work's public answer must not depend on chapter existence.
  if (visibility === "public" && (work.visibility === "members_only" || hasUnrevealed)) {
    return fail(403, "blind_work_public_quote_blocked");
  }
  // An omitted `chapterIndex` means "the work's opening chapter": the contract
  // leaves the field optional, and the chapter gate must still answer without an
  // index. An explicitly malformed index is a hard 404 instead of being coerced.
  const chapterIndex =
    quoteSource.chapterIndex === undefined ? 1 : chapterIndexFrom(quoteSource.chapterIndex);
  if (chapterIndex === null) return fail(404, "chapter_not_found");
  const chapters = await loadQuotableChapters(client, work.id);
  const chapter = chapters[chapterIndex - 1];
  if (!chapter) return fail(404, "chapter_not_found");
  if (visibility === "public" && chapter.visibility !== "published") {
    return fail(403, "blind_work_public_quote_blocked");
  }
  const quoteText = quoteSource.quoteText;
  const publiclyDisplayable =
    work.visibility === "published" && !hasUnrevealed && chapter.visibility === "published";
  return {
    ok: true,
    value: {
      source: publiclyDisplayable ? publicWorkSource(work, credits, quoteText, chapterIndex) : null,
      sourceWorkId: work.id,
      sourceRefJson: JSON.stringify({
        targetType: "work_chapter",
        workId: work.id,
        slug: work.slug,
        chapterIndex,
        quoteText,
      }),
      displayNameOverride:
        visibility === "members_only" && hasUnrevealed ? actorBlindByline(credits, actor) : null,
      quoteText,
    },
  };
}

async function resolveBookChapterQuote(
  client: Reader,
  actor: SessionActor,
  quoteSource: NonNullable<CreateSalonPostInput["quoteSource"]>,
  visibility: "public" | "members_only",
): Promise<SalonQuoteResolution> {
  const book = await findReadingBookBySlug(client, quoteSource.slug);
  // §1.4 last row + `07` §4 R2: a withdrawn book is 404 for both visibilities
  // and indistinguishable from one that never existed. This is checked before
  // the public wall so `taken_down` wins over the generic public 403.
  if (!book || book.status === "taken_down") return fail(404, "quote_source_not_found");
  // §1.4 — public posts can never carry a co-reading chapter (the contract
  // schema blocks the 400 path first; a direct call still lands on the 403 wall).
  if (visibility === "public") return fail(403, "reading_book_public_quote_blocked");
  const chapterIndex = chapterIndexFrom(quoteSource.chapterIndex);
  if (chapterIndex === null) return fail(404, "chapter_not_found");
  const enrollment = await findEnrollment(client, book.id, actor.id);
  if (!enrollment) return fail(403, "book_chapter_not_enrolled");
  if (enrollment.spoiler_lock_enabled === 1 && chapterIndex > enrollment.last_chapter_index) {
    return fail(403, "spoiler_locked");
  }
  const chapter = await findBookChapter(client, book.id, chapterIndex);
  if (!chapter) return fail(404, "chapter_not_found");
  const quoteText = quoteSource.quoteText;
  return {
    ok: true,
    value: {
      source: null,
      sourceWorkId: null,
      sourceRefJson: JSON.stringify({
        targetType: "book_chapter",
        bookId: book.id,
        bookSlug: book.slug,
        chapterIndex,
        quoteText,
      }),
      displayNameOverride: null,
      quoteText,
    },
  };
}

/**
 * §1.4 quote gate. Resolves one quote target into the persisted snapshot or a
 * structured failure; never queries with an unsafe / ULID-shaped work slug.
 */
export async function resolveSalonQuoteSource(
  client: LibsqlClient,
  actor: SessionActor,
  quoteSource: NonNullable<CreateSalonPostInput["quoteSource"]>,
  visibility: "public" | "members_only",
): Promise<SalonQuoteResolution> {
  if (quoteSource.targetType === "book_chapter") {
    return resolveBookChapterQuote(client, actor, quoteSource, visibility);
  }
  const { slug } = quoteSource;
  if (!isPublicWorkSlug(slug)) return fail(404, "quote_source_not_found");
  const work = await findQuotableWork(client, slug);
  if (!work || (work.visibility !== "published" && work.visibility !== "members_only")) {
    return fail(404, "quote_source_not_found");
  }
  const credits = await loadCreditProbes(client, work.id);
  const hasUnrevealed = credits.some((credit) => !credit.isRevealed);
  if (quoteSource.targetType === "work") {
    return resolveWorkQuote(work, credits, quoteSource.quoteText, visibility, hasUnrevealed, actor);
  }
  return resolveWorkChapterQuote(
    client,
    work,
    credits,
    quoteSource,
    visibility,
    hasUnrevealed,
    actor,
  );
}

/**
 * List/detail batch projection: the sources that are *still* publicly
 * displayable right now (`published` + every credit revealed + safe slug).
 * One works query plus one credits query regardless of how many posts point at
 * the same work — callers must not fall back to N+1.
 *
 * `quoteText` is a placeholder (`""`) and `chapterIndex` is omitted because
 * the loader does not see the post: callers overlay the stored
 * `source_ref_json.quoteText` / `.chapterIndex` onto the returned source
 * before projecting `PublicSalonPostDto`.
 */
export async function loadSalonQuoteSourcesByWorkIds(
  client: LibsqlClient,
  workIds: readonly string[],
): Promise<Map<string, PublicSalonQuoteSource>> {
  const map = new Map<string, PublicSalonQuoteSource>();
  const unique = [...new Set(workIds.filter((id) => typeof id === "string" && id.length > 0))];
  if (unique.length === 0) return map;
  const placeholders = unique.map(() => "?").join(",");
  const result = await client.execute({
    sql: `SELECT w.id AS id, w.slug AS slug, w.title AS title
            FROM works w
           WHERE w.id IN (${placeholders})
             AND w.visibility = 'published'
             AND ${ALL_WORK_CREDITS_REVEALED_SQL}`,
    args: unique,
  });
  const rows = result.rows
    .map((row) => ({ id: text(row["id"]), slug: text(row["slug"]), title: text(row["title"]) }))
    .filter((row) => row.id.length > 0 && isPublicWorkSlug(row.slug));
  if (rows.length === 0) return map;
  const credits = await loadWorkCreditsByWorkIds(
    client,
    rows.map((row) => row.id),
  );
  for (const row of rows) {
    const byline = (credits.get(row.id) ?? [])
      .filter((credit) => credit.credit.is_revealed === 1)
      .map((credit) => credit.author.display_name.trim())
      .filter((name) => name.length > 0)
      .join(SALON_QUOTE_BYLINE_SEPARATOR);
    map.set(row.id, {
      slug: row.slug,
      title: row.title,
      quoteText: "",
      authorDisplayName: byline,
      workId: row.id,
      visibility: "published",
      isRevealed: true,
    });
  }
  return map;
}
