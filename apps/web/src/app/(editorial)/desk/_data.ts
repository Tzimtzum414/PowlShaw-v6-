import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  workTypographyConfigSchema,
  type PublicWorkBgmDto,
  type PublicWorkSidenoteDto,
  type WorkLayout,
  type WorkTypographyConfigDto,
  type WorkVisibility,
} from "@powlshaw/contracts";
import { getDatabase } from "@/server/db";
import { getSessionActor, SESSION_COOKIE, type SessionActor } from "@/server/auth/session";
import { listInviteCodes, type InviteCodeRecord } from "@/server/auth/admin";
import { listOwnClaims, type OwnPenNameClaim } from "@/server/auth/claims";
import { parseClaimProofMeta } from "@/server/auth/claims";
import { isWorkOwner } from "@/server/works/drafts";
import { canSelfWithdrawWork } from "@/server/works/withdraw";

type Row = Record<string, unknown>;

function str(row: Row, key: string): string {
  const v = row[key];
  return typeof v === "string" ? v : "";
}

function nullableStr(row: Row, key: string): string | null {
  const v = row[key];
  return typeof v === "string" && v.length > 0 ? v : null;
}

function num(row: Row, key: string): number {
  const v = row[key];
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}

export async function getOptionalServerActor(): Promise<SessionActor | null> {
  await connection();
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value ?? null;
  if (!token) return null;
  const handle = await getDatabase();
  return getSessionActor(handle.client, token);
}

export async function requireDeskActor(nextPath = "/desk"): Promise<SessionActor> {
  const actor = await getOptionalServerActor();
  if (!actor) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
  return actor;
}

export interface DeskAuthorSummary {
  readonly id: string;
  readonly slug: string;
  readonly displayName: string;
  readonly linkVisibility: "public_grouped" | "strictly_isolated";
  readonly askboxEnabled: boolean;
}

export interface DeskWorkSummary {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly motifTag: string;
  readonly visibility: WorkVisibility;
  readonly structureMode: "single" | "multi_chapter";
  readonly layoutPreset: WorkLayout;
  readonly wordCount: number;
  readonly version: number;
  readonly updatedAt: string;
  readonly initialPublishedAt: string | null;
  readonly canSelfWithdraw: boolean;
  readonly authorNames: readonly string[];
}

export interface DeskOverviewData {
  readonly actor: SessionActor;
  readonly authors: readonly DeskAuthorSummary[];
  readonly works: readonly DeskWorkSummary[];
  readonly claims: readonly OwnPenNameClaim[];
}

export async function loadDeskOverviewData(actor: SessionActor): Promise<DeskOverviewData> {
  const handle = await getDatabase();
  const client = handle.client;

  const [authorsRes, worksRes, claims] = await Promise.all([
    client.execute({
      sql: `SELECT id, slug, display_name, link_visibility, askbox_enabled
              FROM authors
             WHERE claimed_by_user_id = ?
             ORDER BY created_at ASC, id ASC`,
      args: [actor.id],
    }),
    client.execute({
      sql: `SELECT DISTINCT w.id, w.slug, w.title, w.motif_tag, w.visibility,
                            w.structure_mode, w.layout_preset, w.word_count,
                            w.version, COALESCE(w.content_updated_at, w.created_at) AS updated_at,
                            w.initial_published_at
              FROM works w
              JOIN work_authors wa ON wa.work_id = w.id
              JOIN authors a ON a.id = wa.author_id
             WHERE a.claimed_by_user_id = ?
             ORDER BY COALESCE(w.content_updated_at, w.created_at) DESC, w.id DESC
             LIMIT 100`,
      args: [actor.id],
    }),
    listOwnClaims(client, actor.id),
  ]);

  const authors: DeskAuthorSummary[] = authorsRes.rows.map((row) => ({
    id: str(row, "id"),
    slug: str(row, "slug"),
    displayName: str(row, "display_name"),
    linkVisibility:
      str(row, "link_visibility") === "strictly_isolated" ? "strictly_isolated" : "public_grouped",
    askboxEnabled: num(row, "askbox_enabled") === 1,
  }));

  const workIds = worksRes.rows.map((row) => str(row, "id"));
  const authorNamesByWork = new Map<string, string[]>();
  if (workIds.length > 0) {
    const placeholders = workIds.map(() => "?").join(", ");
    const creditsRes = await client.execute({
      sql: `SELECT wa.work_id, a.display_name
              FROM work_authors wa
              JOIN authors a ON a.id = wa.author_id
             WHERE wa.work_id IN (${placeholders})
             ORDER BY wa.sort_order ASC, wa.id ASC`,
      args: workIds,
    });
    for (const row of creditsRes.rows) {
      const workId = str(row, "work_id");
      const list = authorNamesByWork.get(workId) ?? [];
      list.push(str(row, "display_name"));
      authorNamesByWork.set(workId, list);
    }
  }

  const works: DeskWorkSummary[] = await Promise.all(
    worksRes.rows.map(async (row) => {
      const id = str(row, "id");
      const canSelfWithdraw = await canSelfWithdrawWork(client, id, actor.id);
      return {
        id,
        slug: str(row, "slug"),
        title: str(row, "title"),
        motifTag: str(row, "motif_tag"),
        visibility: str(row, "visibility") as WorkVisibility,
        structureMode: str(row, "structure_mode") === "multi_chapter" ? "multi_chapter" : "single",
        layoutPreset: (str(row, "layout_preset") || "classic_book") as WorkLayout,
        wordCount: num(row, "word_count"),
        version: num(row, "version") || 1,
        updatedAt: str(row, "updated_at"),
        initialPublishedAt: nullableStr(row, "initial_published_at"),
        canSelfWithdraw,
        authorNames: authorNamesByWork.get(id) ?? [],
      };
    }),
  );

  return { actor, authors, works, claims };
}

export interface StudioEventOption {
  readonly slug: string;
  readonly title: string;
  readonly status: string;
  readonly tracks: readonly { readonly slug: string; readonly name: string }[];
}

export interface StudioChapterRecord {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly sortOrder: number;
  readonly contentHtml: string;
  readonly contentDocJson: string | null;
  readonly sidenotes: readonly PublicWorkSidenoteDto[];
  readonly visibility: string;
}

export interface StudioRevisionRecord {
  readonly id: string;
  readonly chapterId: string | null;
  readonly version: number;
  readonly isMilestone: boolean;
  readonly changeNote: string;
  readonly snapshotHtml: string;
  readonly snapshotRawCss: string;
  readonly createdAt: string;
}

export interface StudioDraftRecord {
  readonly chapterId: string | null;
  readonly baseVersion: number;
  readonly draftTitle: string;
  readonly draftDocJson: string | null;
  readonly draftRawCss: string;
  readonly draftSidenotesJson: string;
  readonly updatedAt: string;
}

export interface StudioInitialData {
  readonly actor: SessionActor;
  readonly ownAuthors: readonly DeskAuthorSummary[];
  readonly events: readonly StudioEventOption[];
  readonly existingWork: {
    readonly id: string;
    readonly slug: string;
    readonly slugLocked: boolean;
    readonly title: string;
    readonly subtitleHook: string;
    readonly motifTag: string;
    readonly structureMode: "single" | "multi_chapter";
    readonly contentHtml: string;
    readonly contentDocJson: string | null;
    readonly rawCustomCss: string;
    readonly layoutPreset: WorkLayout;
    readonly typographyConfig: WorkTypographyConfigDto;
    readonly colorSchemePolicy: "follow_site" | "light_only" | "custom_only";
    readonly visibility: WorkVisibility;
    readonly allowRobotsIndex: boolean;
    readonly version: number;
    readonly authorSlugs: readonly string[];
    readonly sidenotes: readonly PublicWorkSidenoteDto[];
    readonly bgm: PublicWorkBgmDto | null;
    readonly eventSlug: string | null;
    readonly trackSlug: string | null;
    readonly canSelfWithdraw: boolean;
    readonly chapters: readonly StudioChapterRecord[];
    readonly drafts: readonly StudioDraftRecord[];
    readonly revisions: readonly StudioRevisionRecord[];
  } | null;
}

function parseSidenotes(raw: string): PublicWorkSidenoteDto[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PublicWorkSidenoteDto =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>)["id"] === "string" &&
        typeof (item as Record<string, unknown>)["contentHtml"] === "string",
    );
  } catch {
    return [];
  }
}

function parseBgm(raw: string | null): PublicWorkBgmDto | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as Record<string, unknown>)["title"] === "string"
    ) {
      const rec = parsed as Record<string, unknown>;
      return {
        title: String(rec["title"] ?? ""),
        artist: String(rec["artist"] ?? ""),
        lyricQuote: String(rec["lyricQuote"] ?? ""),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function loadStudioInitialData(
  actor: SessionActor,
  workId: string | null,
): Promise<StudioInitialData | null> {
  const handle = await getDatabase();
  const client = handle.client;

  const [authorsRes, eventsRes, tracksRes] = await Promise.all([
    client.execute({
      sql: `SELECT id, slug, display_name, link_visibility, askbox_enabled
              FROM authors
             WHERE claimed_by_user_id = ?
             ORDER BY created_at ASC, id ASC`,
      args: [actor.id],
    }),
    client.execute({
      sql: `SELECT id, slug, title, status
              FROM events
             WHERE status IN ('prep', 'writing', 'review')
             ORDER BY created_at DESC
             LIMIT 30`,
      args: [],
    }),
    client.execute({
      sql: `SELECT event_id, slug, name
              FROM event_tracks
             ORDER BY sort_order ASC, id ASC`,
      args: [],
    }),
  ]);

  const ownAuthors: DeskAuthorSummary[] = authorsRes.rows.map((row) => ({
    id: str(row, "id"),
    slug: str(row, "slug"),
    displayName: str(row, "display_name"),
    linkVisibility:
      str(row, "link_visibility") === "strictly_isolated" ? "strictly_isolated" : "public_grouped",
    askboxEnabled: num(row, "askbox_enabled") === 1,
  }));

  const tracksByEvent = new Map<string, { slug: string; name: string }[]>();
  for (const row of tracksRes.rows) {
    const eventId = str(row, "event_id");
    const list = tracksByEvent.get(eventId) ?? [];
    list.push({ slug: str(row, "slug"), name: str(row, "name") });
    tracksByEvent.set(eventId, list);
  }

  const events: StudioEventOption[] = eventsRes.rows.map((row) => ({
    slug: str(row, "slug"),
    title: str(row, "title"),
    status: str(row, "status"),
    tracks: tracksByEvent.get(str(row, "id")) ?? [],
  }));

  if (!workId) {
    return { actor, ownAuthors, events, existingWork: null };
  }

  const owned = await isWorkOwner(client, workId, actor.id);
  if (!owned && actor.role !== "admin") {
    return null;
  }

  const workRes = await client.execute({
    sql: `SELECT * FROM works WHERE id = ? LIMIT 1`,
    args: [workId],
  });
  const workRow = workRes.rows[0];
  if (!workRow) return null;

  const [creditsRes, chaptersRes, draftsRes, revisionsRes, subRes, canSelfWithdraw] =
    await Promise.all([
      client.execute({
        sql: `SELECT a.slug
                FROM work_authors wa
                JOIN authors a ON a.id = wa.author_id
               WHERE wa.work_id = ?
               ORDER BY wa.sort_order ASC, wa.id ASC`,
        args: [workId],
      }),
      client.execute({
        sql: `SELECT id, slug, title, sort_order, content_html, content_doc_json, sidenotes_json, visibility
                FROM work_chapters
               WHERE work_id = ?
               ORDER BY sort_order ASC, id ASC`,
        args: [workId],
      }),
      client.execute({
        sql: `SELECT chapter_id, base_version, draft_title, draft_doc_json, draft_raw_css, draft_sidenotes_json, updated_at
                FROM work_drafts
               WHERE work_id = ? AND editor_user_id = ?
               ORDER BY updated_at DESC`,
        args: [workId, actor.id],
      }),
      client.execute({
        sql: `SELECT id, chapter_id, is_milestone, change_note, snapshot_html, snapshot_raw_custom_css, created_at
                FROM work_revisions
               WHERE work_id = ?
               ORDER BY created_at DESC, id DESC
               LIMIT 30`,
        args: [workId],
      }),
      client.execute({
        sql: `SELECT e.slug AS event_slug, t.slug AS track_slug
                FROM event_submissions es
                JOIN events e ON e.id = es.event_id
                LEFT JOIN event_tracks t ON t.id = es.track_id
               WHERE es.work_id = ?
               ORDER BY es.initial_submitted_at DESC
               LIMIT 1`,
        args: [workId],
      }),
      canSelfWithdrawWork(client, workId, actor.id),
    ]);

  let typographyConfig: WorkTypographyConfigDto;
  try {
    typographyConfig = workTypographyConfigSchema.parse(
      JSON.parse(str(workRow, "typography_config_json") || "{}"),
    );
  } catch {
    typographyConfig = workTypographyConfigSchema.parse({});
  }

  const subRow = subRes.rows[0];
  const visibility = (str(workRow, "visibility") || "draft") as WorkVisibility;
  const slugLocked =
    nullableStr(workRow, "initial_published_at") !== null ||
    visibility === "published" ||
    visibility === "submitted_sealed";

  return {
    actor,
    ownAuthors,
    events,
    existingWork: {
      id: str(workRow, "id"),
      slug: str(workRow, "slug"),
      slugLocked,
      title: str(workRow, "title"),
      subtitleHook: str(workRow, "subtitle_hook"),
      motifTag: str(workRow, "motif_tag"),
      structureMode:
        str(workRow, "structure_mode") === "multi_chapter" ? "multi_chapter" : "single",
      contentHtml: str(workRow, "content_html"),
      contentDocJson: nullableStr(workRow, "content_doc_json"),
      rawCustomCss: str(workRow, "raw_custom_css"),
      layoutPreset: (str(workRow, "layout_preset") || "classic_book") as WorkLayout,
      typographyConfig,
      colorSchemePolicy:
        (str(workRow, "color_scheme_policy") as "follow_site" | "light_only" | "custom_only") ||
        "follow_site",
      visibility,
      allowRobotsIndex: num(workRow, "allow_robots_index") === 1,
      version: num(workRow, "version") || 1,
      authorSlugs: creditsRes.rows.map((row) => str(row, "slug")),
      sidenotes: parseSidenotes(str(workRow, "sidenotes_json")),
      bgm: parseBgm(nullableStr(workRow, "bgm_meta_json")),
      eventSlug: subRow ? nullableStr(subRow, "event_slug") : null,
      trackSlug: subRow ? nullableStr(subRow, "track_slug") : null,
      canSelfWithdraw,
      chapters: chaptersRes.rows.map((row) => ({
        id: str(row, "id"),
        slug: str(row, "slug"),
        title: str(row, "title"),
        sortOrder: num(row, "sort_order"),
        contentHtml: str(row, "content_html"),
        contentDocJson: nullableStr(row, "content_doc_json"),
        sidenotes: parseSidenotes(str(row, "sidenotes_json")),
        visibility: str(row, "visibility"),
      })),
      drafts: draftsRes.rows.map((row) => ({
        chapterId: nullableStr(row, "chapter_id"),
        baseVersion: num(row, "base_version") || 1,
        draftTitle: str(row, "draft_title"),
        draftDocJson: nullableStr(row, "draft_doc_json"),
        draftRawCss: str(row, "draft_raw_css"),
        draftSidenotesJson: str(row, "draft_sidenotes_json"),
        updatedAt: str(row, "updated_at"),
      })),
      revisions: revisionsRes.rows.map((row, idx, all) => ({
        id: str(row, "id"),
        chapterId: nullableStr(row, "chapter_id"),
        version: all.length - idx,
        isMilestone: num(row, "is_milestone") === 1,
        changeNote: str(row, "change_note"),
        snapshotHtml: str(row, "snapshot_html"),
        snapshotRawCss: str(row, "snapshot_raw_custom_css"),
        createdAt: str(row, "created_at"),
      })),
    },
  };
}

export interface AdminClaimRecord {
  readonly id: string;
  readonly applicantUsername: string;
  readonly authorSlug: string;
  readonly authorDisplayName: string;
  readonly preferredPenName: string | null;
  readonly requestedLinkVisibility: "public_grouped" | "strictly_isolated";
  readonly proofNote: string;
  readonly status: "pending" | "approved" | "rejected";
  readonly createdAt: string;
}

export interface AdminUserRecord {
  readonly id: string;
  readonly username: string;
  readonly role: "member" | "curator" | "admin";
  readonly status: "active" | "suspended" | "deactivated";
  readonly requirePreReview: boolean;
  readonly createdAt: string;
}

export interface AdminWorkRecord {
  readonly slug: string;
  readonly title: string;
  readonly visibility: WorkVisibility;
  readonly updatedAt: string;
}

export interface AdminConsoleData {
  readonly actor: SessionActor;
  readonly invites: readonly InviteCodeRecord[];
  readonly claims: readonly AdminClaimRecord[];
  readonly users: readonly AdminUserRecord[];
  readonly works: readonly AdminWorkRecord[];
}

export async function loadAdminConsoleData(actor: SessionActor): Promise<AdminConsoleData | null> {
  if (actor.role !== "admin") return null;
  const handle = await getDatabase();
  const client = handle.client;

  const [invites, claimsRes, usersRes, worksRes] = await Promise.all([
    listInviteCodes(client, 40),
    client.execute({
      sql: `SELECT c.id, u.username AS applicant_username, a.slug AS author_slug,
                   a.display_name AS author_display_name, c.requested_link_visibility,
                   c.proof_note, c.status, c.created_at
              FROM pen_name_claims c
              JOIN users u ON u.id = c.user_id
              JOIN authors a ON a.id = c.author_id
             ORDER BY CASE WHEN c.status = 'pending' THEN 0 ELSE 1 END ASC,
                      c.created_at DESC
             LIMIT 60`,
      args: [],
    }),
    client.execute({
      sql: `SELECT id, username, role, status, require_pre_review, created_at
              FROM users
             ORDER BY created_at DESC, id ASC
             LIMIT 100`,
      args: [],
    }),
    client.execute({
      sql: `SELECT slug, title, visibility, COALESCE(content_updated_at, created_at) AS updated_at
              FROM works
             WHERE visibility IN ('published', 'members_only')
             ORDER BY COALESCE(content_updated_at, created_at) DESC, id DESC
             LIMIT 60`,
      args: [],
    }),
  ]);

  return {
    actor,
    invites,
    claims: claimsRes.rows.map((row) => {
      const status = str(row, "status");
      const proof = parseClaimProofMeta(str(row, "proof_note"));
      return {
        id: str(row, "id"),
        applicantUsername: str(row, "applicant_username"),
        authorSlug: str(row, "author_slug"),
        authorDisplayName: str(row, "author_display_name"),
        preferredPenName: proof.penName,
        requestedLinkVisibility:
          str(row, "requested_link_visibility") === "strictly_isolated"
            ? "strictly_isolated"
            : "public_grouped",
        proofNote: proof.note,
        status: status === "approved" ? "approved" : status === "rejected" ? "rejected" : "pending",
        createdAt: str(row, "created_at"),
      };
    }),
    users: usersRes.rows.map((row) => ({
      id: str(row, "id"),
      username: str(row, "username"),
      role:
        str(row, "role") === "admin"
          ? "admin"
          : str(row, "role") === "curator"
            ? "curator"
            : "member",
      status:
        str(row, "status") === "suspended"
          ? "suspended"
          : str(row, "status") === "deactivated"
            ? "deactivated"
            : "active",
      requirePreReview: num(row, "require_pre_review") === 1,
      createdAt: str(row, "created_at"),
    })),
    works: worksRes.rows.map((row) => ({
      slug: str(row, "slug"),
      title: str(row, "title"),
      visibility: str(row, "visibility") as WorkVisibility,
      updatedAt: str(row, "updated_at"),
    })),
  };
}
