/**
 * 01 §4 R7 — literal LIKE fallback for single-character / pure-symbol queries.
 *
 * FTS5 tokenization cannot express a one-character CJK query or a query made
 * only of punctuation, so those inputs skip MATCH and run a parameterized
 * LIKE scan with wildcard escaping (`LIKE ? ESCAPE '\\'`). The same
 * visibility / reveal / lore-mode filters as the main search apply here.
 *
 * Every piece of user text travels through bound parameters; only
 * code-controlled fragments are concatenated into SQL.
 */
import type { LibsqlClient } from "../../../../../packages/db/src/client";
import type { SessionActor } from "../../server/auth/session";

/** The executor only needs identity + role; a SessionActor satisfies this. */
export type LiteralSearchActor = Pick<SessionActor, "id" | "role"> | null;

export type LiteralSearchKind = "work" | "author" | "lore";

export interface LiteralSearchWorkResult {
  type: "work";
  id: string;
  slug: string;
  title: string;
}

export interface LiteralSearchAuthorResult {
  type: "author";
  id: string;
  slug: string;
  displayName: string;
}

export interface LiteralSearchLoreResult {
  type: "lore";
  id: string;
  universeId: string;
  slug: string;
  title: string;
}

export type LiteralSearchResult =
  LiteralSearchWorkResult | LiteralSearchAuthorResult | LiteralSearchLoreResult;

export interface LiteralSearchStatement {
  kind: LiteralSearchKind;
  sql: string;
  args: (string | number)[];
}

export interface LiteralSearchOutcome {
  /** False when the query is not short/pure-symbol and must go through FTS. */
  applied: boolean;
  normalizedQuery: string;
  results: LiteralSearchResult[];
}

export const LITERAL_SEARCH_DEFAULT_LIMIT = 20;
const LITERAL_SEARCH_MAX_LIMIT = 100;

const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const KIND_ORDER: Record<LiteralSearchKind, number> = { work: 0, author: 1, lore: 2 };

interface ScoredResult {
  result: LiteralSearchResult;
  rank: number;
  order: number;
}

/** NFKC + trim; the sanitized form used for length and literal checks. */
export function normalizeLiteralQuery(raw: string): string {
  return raw.normalize("NFKC").trim();
}

/**
 * True when the sanitized query is exactly one code point or contains no
 * letter/number at all (pure symbols). Blank input is not a literal query.
 */
export function isShortLiteralQuery(raw: string): boolean {
  const normalized = normalizeLiteralQuery(raw);
  if (normalized.length === 0) return false;
  if (Array.from(normalized).length === 1) return true;
  return !WORD_CHARACTER.test(normalized);
}

/** Escapes the LIKE metacharacters \, % and _ for `ESCAPE '\\'`. */
export function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** Static, code-controlled visibility fragment; no user text is interpolated. */
function visibilityPredicate(actor: LiteralSearchActor): string {
  return actor === null
    ? "w.visibility = 'published'"
    : "w.visibility IN ('published', 'members_only')";
}

function isStaffActor(actor: LiteralSearchActor): boolean {
  return actor?.role === "admin" || actor?.role === "curator";
}

function normalizeLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return LITERAL_SEARCH_DEFAULT_LIMIT;
  return Math.max(0, Math.min(LITERAL_SEARCH_MAX_LIMIT, Math.trunc(limit)));
}

function workStatement(
  normalizedQuery: string,
  actor: LiteralSearchActor,
  limit: number,
): LiteralSearchStatement {
  const escaped = escapeLikePattern(normalizedQuery);
  return {
    kind: "work",
    sql: `SELECT w.id AS id, w.slug AS slug, w.title AS title
FROM works w
WHERE w.title LIKE ? ESCAPE '\\'
  AND ${visibilityPredicate(actor)}
ORDER BY CASE
  WHEN w.title = ? THEN 0
  WHEN w.title LIKE ? ESCAPE '\\' THEN 1
  ELSE 2
END, w.initial_published_at DESC, w.id ASC
LIMIT ?`,
    args: [`%${escaped}%`, normalizedQuery, `${escaped}%`, limit],
  };
}

function authorStatement(
  normalizedQuery: string,
  actor: LiteralSearchActor,
  limit: number,
): LiteralSearchStatement {
  const escaped = escapeLikePattern(normalizedQuery);
  return {
    kind: "author",
    sql: `SELECT a.id AS id, a.slug AS slug, a.display_name AS display_name
FROM authors a
WHERE a.display_name LIKE ? ESCAPE '\\'
  AND EXISTS (
    SELECT 1
    FROM work_authors wa
    JOIN works w ON w.id = wa.work_id
    WHERE wa.author_id = a.id
      AND wa.is_revealed = 1
      AND ${visibilityPredicate(actor)}
  )
ORDER BY CASE
  WHEN a.display_name = ? THEN 0
  WHEN a.display_name LIKE ? ESCAPE '\\' THEN 1
  ELSE 2
END, a.display_name ASC, a.id ASC
LIMIT ?`,
    args: [`%${escaped}%`, normalizedQuery, `${escaped}%`, limit],
  };
}

function loreStatement(normalizedQuery: string, limit: number): LiteralSearchStatement {
  const escaped = escapeLikePattern(normalizedQuery);
  return {
    kind: "lore",
    sql: `SELECT e.id AS id, e.universe_id AS universe_id, e.slug AS slug, e.title AS title
FROM lore_entries e
WHERE (e.title LIKE ? ESCAPE '\\' OR e.aliases_json LIKE ? ESCAPE '\\')
ORDER BY CASE
  WHEN e.title = ? THEN 0
  WHEN e.title LIKE ? ESCAPE '\\' THEN 1
  ELSE 2
END, e.title ASC, e.id ASC
LIMIT ?`,
    args: [`%${escaped}%`, `%${escaped}%`, normalizedQuery, `${escaped}%`, limit],
  };
}

/**
 * Builds the parameterized statements for a short/pure-symbol query.
 * Returns an empty list when the query belongs in the FTS path.
 */
export function buildLiteralSearchStatements(
  raw: string,
  options: {
    actor?: LiteralSearchActor;
    includeLore?: boolean;
    limit?: number;
  } = {},
): LiteralSearchStatement[] {
  const normalizedQuery = normalizeLiteralQuery(raw);
  if (!isShortLiteralQuery(normalizedQuery)) return [];
  const limit = normalizeLimit(options.limit);
  if (limit === 0) return [];

  const actor = options.actor ?? null;
  const statements = [
    workStatement(normalizedQuery, actor, limit),
    authorStatement(normalizedQuery, actor, limit),
  ];
  if (options.includeLore === true) {
    statements.push(loreStatement(normalizedQuery, limit));
  }
  return statements;
}

const LORE_MODE_SQL = "SELECT value_json FROM site_settings WHERE key = 'lore.mode' LIMIT 1";

async function readLoreMode(client: LibsqlClient): Promise<string> {
  const result = await client.execute({ sql: LORE_MODE_SQL, args: [] });
  const raw = result.rows[0]?.["value_json"];
  if (typeof raw !== "string") return "hidden";
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "string" ? parsed : "hidden";
  } catch {
    return "hidden";
  }
}

function rankOf(value: string, normalizedQuery: string): number {
  const haystack = value.toLocaleLowerCase();
  const needle = normalizedQuery.toLocaleLowerCase();
  if (haystack === needle) return 0;
  if (haystack.startsWith(needle)) return 1;
  return 2;
}

function toResult(kind: LiteralSearchKind, row: Record<string, unknown>): LiteralSearchResult {
  if (kind === "work") {
    return {
      type: "work",
      id: String(row["id"] ?? ""),
      slug: String(row["slug"] ?? ""),
      title: String(row["title"] ?? ""),
    };
  }
  if (kind === "author") {
    return {
      type: "author",
      id: String(row["id"] ?? ""),
      slug: String(row["slug"] ?? ""),
      displayName: String(row["display_name"] ?? ""),
    };
  }
  return {
    type: "lore",
    id: String(row["id"] ?? ""),
    universeId: String(row["universe_id"] ?? ""),
    slug: String(row["slug"] ?? ""),
    title: String(row["title"] ?? ""),
  };
}

function rankOfRow(
  kind: LiteralSearchKind,
  row: Record<string, unknown>,
  normalizedQuery: string,
): number {
  if (kind === "author") {
    return rankOf(String(row["display_name"] ?? ""), normalizedQuery);
  }
  return rankOf(String(row["title"] ?? ""), normalizedQuery);
}

/**
 * Runs the literal fallback. `applied: false` means the caller should use
 * FTS instead; `applied: true` with an empty list is a genuine no-match.
 */
export async function runLiteralSearch(
  client: LibsqlClient,
  raw: string,
  actor: LiteralSearchActor = null,
  options: { limit?: number } = {},
): Promise<LiteralSearchOutcome> {
  const normalizedQuery = normalizeLiteralQuery(raw);
  if (!isShortLiteralQuery(normalizedQuery)) {
    return { applied: false, normalizedQuery, results: [] };
  }

  const limit = normalizeLimit(options.limit);
  if (limit === 0) {
    return { applied: true, normalizedQuery, results: [] };
  }

  const includeLore = isStaffActor(actor) || (await readLoreMode(client)) === "public_open";
  const statements = buildLiteralSearchStatements(normalizedQuery, {
    actor,
    includeLore,
    limit,
  });

  const scored: ScoredResult[] = [];
  for (const statement of statements) {
    const result = await client.execute({ sql: statement.sql, args: statement.args });
    for (const row of result.rows) {
      scored.push({
        result: toResult(statement.kind, row),
        rank: rankOfRow(statement.kind, row, normalizedQuery),
        order: scored.length,
      });
    }
  }

  const seen = new Set<string>();
  const deduped = scored.filter(({ result }) => {
    const key = `${result.type}:${result.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  deduped.sort(
    (left, right) =>
      left.rank - right.rank ||
      KIND_ORDER[left.result.type] - KIND_ORDER[right.result.type] ||
      left.order - right.order,
  );

  return {
    applied: true,
    normalizedQuery,
    results: deduped.slice(0, limit).map(({ result }) => result),
  };
}
