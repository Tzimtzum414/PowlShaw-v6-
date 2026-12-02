import type { LibsqlClient } from "../../../../../packages/db/src/client";
import { hashSessionToken } from "../auth/session";
import { isAdminEngagedWithWork, isWorkAuthor } from "../media/access";
import { FORBIDDEN_TARGET, LOGIN_FALLBACK, LORE_TEASER_TARGET } from "./internal-signature";

export interface ProxyActor {
  id: string;
  username: string;
  role: string;
  status: string;
  sessionId: string;
}

export type ProxyDecision =
  | {
      kind: "pass";
      actor: ProxyActor | null;
      privateNoStore: boolean;
      noindex: boolean;
      clearCookies: boolean;
      reason: string;
    }
  | {
      kind: "redirect";
      location: string;
      privateNoStore: boolean;
      clearCookies: boolean;
      reason: string;
    }
  | {
      kind: "rewrite";
      targetPath: typeof FORBIDDEN_TARGET | typeof LORE_TEASER_TARGET;
      status: 403 | 200;
      privateNoStore: boolean;
      noindex: boolean;
      clearCookies: boolean;
      reason: string;
    }
  | {
      kind: "deny";
      status: 404 | 503;
      privateNoStore: boolean;
      noindex: boolean;
      clearCookies: boolean;
      reason: string;
    };

export interface GateInput {
  client: LibsqlClient;
  pathname: string;
  search?: string;
  sessionToken: string | null;
  nowSeconds: number;
}

const FAIL_CLOSED_PREFIXES = [
  "/desk",
  "/inbox",
  "/reading",
  "/lore",
  "/works",
  "/api/desk",
  "/api/media",
  "/api/private",
  "/api/internal",
] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isFailClosedPath(pathname: string): boolean {
  return FAIL_CLOSED_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
}

function segmentsOf(pathname: string): string[] {
  return pathname.split("/").filter(Boolean);
}

function deny(
  status: 404 | 503,
  reason: string,
  extra: { clearCookies?: boolean; noindex?: boolean } = {},
): ProxyDecision {
  return {
    kind: "deny",
    status,
    privateNoStore: true,
    noindex: false,
    clearCookies: false,
    reason,
    ...extra,
  };
}

function pass(
  actor: ProxyActor | null,
  reason: string,
  options: { noindex?: boolean; clearCookies?: boolean } = {},
): ProxyDecision {
  return {
    kind: "pass",
    actor,
    privateNoStore: actor !== null,
    noindex: options.noindex ?? false,
    clearCookies: options.clearCookies ?? false,
    reason,
  };
}

function forbidden(reason: string, clearCookies = false, noindex = false): ProxyDecision {
  return {
    kind: "rewrite",
    targetPath: FORBIDDEN_TARGET,
    status: 403,
    privateNoStore: true,
    noindex,
    clearCookies,
    reason,
  };
}

function loginRedirect(pathname: string, search: string, clearCookies: boolean): ProxyDecision {
  const next = `${pathname}${search}`;
  const location = `/login?next=${encodeURIComponent(next.length > 0 ? next : LOGIN_FALLBACK)}`;
  return {
    kind: "redirect",
    location,
    privateNoStore: true,
    clearCookies,
    reason: "login_required",
  };
}

export async function resolveProxyActor(
  client: LibsqlClient,
  sessionToken: string | null,
  nowSeconds: number,
): Promise<ProxyActor | null> {
  if (!sessionToken) return null;
  const nowIso = new Date(nowSeconds * 1000).toISOString();
  const result = await client.execute({
    sql: `SELECT s.id AS session_id, u.id AS user_id, u.username, u.role, u.status
            FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ? AND s.expires_at > ?`,
    args: [hashSessionToken(sessionToken), nowIso],
  });
  const row = result.rows[0];
  if (!row) return null;
  if (row["status"] !== "active") return null;
  return {
    id: String(row["user_id"]),
    username: String(row["username"]),
    role: String(row["role"]),
    status: String(row["status"]),
    sessionId: String(row["session_id"]),
  };
}

async function gateDesk(
  pathname: string,
  search: string,
  actor: ProxyActor | null,
): Promise<ProxyDecision | null> {
  if (matchesPrefix(pathname, "/inbox")) {
    if (!actor) return loginRedirect(pathname, search, false);
    return pass(actor, "inbox_member");
  }
  if (!matchesPrefix(pathname, "/desk")) return null;
  if (!actor) return loginRedirect(pathname, search, false);
  if (matchesPrefix(pathname, "/desk/admin") && actor.role !== "admin")
    return forbidden("admin_role_required");
  if (
    matchesPrefix(pathname, "/desk/curator") &&
    actor.role !== "admin" &&
    actor.role !== "curator"
  ) {
    return forbidden("curator_role_required");
  }
  return pass(actor, "desk_member");
}

async function gateWorks(
  client: LibsqlClient,
  pathname: string,
  actor: ProxyActor | null,
): Promise<ProxyDecision | null> {
  if (!matchesPrefix(pathname, "/works")) return null;
  const segments = segmentsOf(pathname);
  const slug = segments[1];
  if (!slug) return pass(actor, "works_index");
  const works = await client.execute({
    sql: "SELECT id, visibility FROM works WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  const work = works.rows[0];
  if (!work) return pass(actor, "work_not_found_passthrough");
  const workId = String(work["id"]);
  const visibility = String(work["visibility"]);

  if (visibility === "draft" || visibility === "pending_review") {
    if (actor && (actor.role === "admin" || (await isWorkAuthor(client, workId, actor.id)))) {
      return pass(actor, "work_unpublished_author");
    }
    return forbidden("work_unpublished");
  }
  if (visibility === "members_only") {
    if (actor) return pass(actor, "work_members_only");
    return forbidden("work_members_only_guest");
  }
  if (visibility === "submitted_sealed") {
    if (!actor) return forbidden("work_sealed_guest");
    if (await isWorkAuthor(client, workId, actor.id)) return pass(actor, "work_sealed_author");
    if (actor.role === "admin" && !(await isAdminEngagedWithWork(client, workId, actor.id))) {
      return pass(actor, "work_sealed_neutral_admin");
    }
    return forbidden("work_sealed_conflict");
  }

  const chapterSlug = segments[2];
  if (chapterSlug) {
    const chapters = await client.execute({
      sql: "SELECT visibility FROM work_chapters WHERE work_id = ? AND slug = ? LIMIT 1",
      args: [workId, chapterSlug],
    });
    const chapter = chapters.rows[0];
    if (chapter && chapter["visibility"] !== "published") {
      if (actor && (actor.role === "admin" || (await isWorkAuthor(client, workId, actor.id)))) {
        return pass(actor, "chapter_author");
      }
      return forbidden("chapter_unpublished");
    }
  }
  return pass(actor, "work_public");
}

async function gateReading(
  client: LibsqlClient,
  pathname: string,
  actor: ProxyActor | null,
): Promise<ProxyDecision | null> {
  if (!matchesPrefix(pathname, "/reading")) return null;
  const segments = segmentsOf(pathname);
  const slug = segments[1];
  if (!slug) {
    if (!actor) return forbidden("reading_index_guest");
    return pass(actor, "reading_index");
  }
  if (!actor) return forbidden("reading_guest");

  const books = await client.execute({
    sql: "SELECT id, status, access_mode FROM reading_books WHERE slug = ? LIMIT 1",
    args: [slug],
  });
  const book = books.rows[0];
  if (!book) return pass(actor, "reading_book_not_found_passthrough");
  if (book["status"] === "taken_down") return forbidden("reading_book_taken_down");
  const bookId = String(book["id"]);

  const enrollments = await client.execute({
    sql: `SELECT last_chapter_index, spoiler_lock_enabled FROM reading_enrollments
           WHERE book_id = ? AND user_id = ? LIMIT 1`,
    args: [bookId, actor.id],
  });
  const enrollment = enrollments.rows[0];
  if (!enrollment) {
    if (book["access_mode"] === "concluded_members_readonly")
      return pass(actor, "reading_concluded_readonly");
    return forbidden("reading_not_enrolled");
  }
  if (Number(enrollment["spoiler_lock_enabled"]) === 1) {
    const chapterSegment = segments[2];
    const chapterIndex =
      chapterSegment && /^\d+$/.test(chapterSegment) ? Number(chapterSegment) : null;
    if (chapterIndex !== null && chapterIndex > Number(enrollment["last_chapter_index"])) {
      return forbidden("reading_spoiler_lock");
    }
  }
  return pass(actor, "reading_enrolled");
}

async function loreMode(
  client: LibsqlClient,
): Promise<"hidden" | "teaser_gray_test" | "public_open"> {
  const rows = await client.execute({
    sql: "SELECT value_json FROM site_settings WHERE key = 'lore.mode' LIMIT 1",
    args: [],
  });
  const raw = rows.rows[0]?.["value_json"];
  if (typeof raw !== "string") return "hidden";
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === "teaser_gray_test" || parsed === "public_open" || parsed === "hidden")
      return parsed;
  } catch {
    return "hidden";
  }
  return "hidden";
}

async function loreWhitelisted(client: LibsqlClient, actor: ProxyActor | null): Promise<boolean> {
  if (!actor) return false;
  if (actor.role === "admin") return true;
  const rows = await client.execute({
    sql: "SELECT gray_test_user_ids_json FROM lore_universes",
    args: [],
  });
  for (const row of rows.rows) {
    const raw = row["gray_test_user_ids_json"];
    if (typeof raw !== "string") continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.includes(actor.id)) return true;
    } catch {
      continue;
    }
  }
  return false;
}

async function gateLore(
  client: LibsqlClient,
  pathname: string,
  actor: ProxyActor | null,
): Promise<ProxyDecision | null> {
  if (!matchesPrefix(pathname, "/lore")) return null;
  const segments = segmentsOf(pathname);
  const mode = await loreMode(client);

  if (mode === "hidden") {
    if (actor?.role === "admin") return pass(actor, "lore_hidden_admin", { noindex: true });
    return deny(404, "lore_hidden");
  }

  if (mode === "teaser_gray_test") {
    if (await loreWhitelisted(client, actor))
      return pass(actor, "lore_gray_whitelisted", { noindex: true });
    if (segments.length <= 1) {
      return {
        kind: "rewrite",
        targetPath: LORE_TEASER_TARGET,
        status: 200,
        privateNoStore: true,
        noindex: true,
        clearCookies: false,
        reason: "lore_teaser",
      };
    }
    return forbidden("lore_gray_deep", false, true);
  }

  const universe = segments[1];
  if (universe) {
    const rows = await client.execute({
      sql: "SELECT visibility_state, gray_test_user_ids_json FROM lore_universes WHERE slug = ? OR id = ? LIMIT 1",
      args: [universe, universe],
    });
    const row = rows.rows[0];
    if (row) {
      const visibility = String(row["visibility_state"]);
      let whitelisted = actor?.role === "admin";
      if (!whitelisted && actor && typeof row["gray_test_user_ids_json"] === "string") {
        try {
          const parsed: unknown = JSON.parse(String(row["gray_test_user_ids_json"]));
          whitelisted = Array.isArray(parsed) && parsed.includes(actor.id);
        } catch {
          whitelisted = false;
        }
      }
      if (visibility === "hidden" && !whitelisted) return deny(404, "lore_universe_hidden");
      if (visibility === "teaser_gray_test" && !whitelisted) {
        if (segments.length <= 2) {
          return {
            kind: "rewrite",
            targetPath: LORE_TEASER_TARGET,
            status: 200,
            privateNoStore: true,
            noindex: true,
            clearCookies: false,
            reason: "lore_universe_teaser",
          };
        }
        return forbidden("lore_universe_gray_deep", false, true);
      }
    }
  }
  return pass(actor, "lore_public", { noindex: true });
}

/**
 * Evaluates the authoritative first-byte gate for a request path.
 * Writes must still call getSession() in their handlers; this only routes pages.
 */
export async function evaluateGate(input: GateInput): Promise<ProxyDecision> {
  const { client, pathname, sessionToken, nowSeconds } = input;
  const search = input.search ?? "";
  let actor: ProxyActor | null = null;
  let invalidSession = false;

  try {
    if (sessionToken) {
      actor = await resolveProxyActor(client, sessionToken, nowSeconds);
      invalidSession = actor === null;
    }
  } catch {
    if (isFailClosedPath(pathname)) return deny(503, "db_unavailable_fail_closed");
    return pass(null, "db_unavailable_public");
  }

  const clearCookies = invalidSession;
  try {
    const desk = await gateDesk(pathname, search, actor);
    if (desk) {
      if (desk.kind === "pass") desk.clearCookies = clearCookies;
      if (desk.kind === "redirect") desk.clearCookies = clearCookies;
      return desk;
    }

    const lore = await gateLore(client, pathname, actor);
    if (lore) return { ...lore, clearCookies } as ProxyDecision;

    const reading = await gateReading(client, pathname, actor);
    if (reading) return { ...reading, clearCookies } as ProxyDecision;

    const works = await gateWorks(client, pathname, actor);
    if (works) return { ...works, clearCookies } as ProxyDecision;

    return pass(actor, "public", { clearCookies });
  } catch {
    if (isFailClosedPath(pathname)) return deny(503, "db_unavailable_fail_closed");
    return pass(actor, "db_unavailable_public", { clearCookies });
  }
}
