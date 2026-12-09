"use server";

import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import {
  appendEventErratumInputSchema,
  cacheTag,
  countNetWords,
  isLongReviewWordCount,
  REVIEW_DISPLAY_NAME_MAX_LENGTH,
  upsertEventInputSchema,
  type ActionResult,
  type AppendEventErratumInput,
  type EventStatus,
  type ReviewPassVote,
  type UpsertEventInput,
} from "@powlshaw/contracts";
import { SITE_COPY } from "@/config/site-copy";
import { renderReviewBodyHtml } from "@/lib/server/review-body-html";
import {
  buildReviewWorkbook,
  parseReviewWorkbook,
  type ReviewWorkbookCitation,
  type ReviewWorkbookPostscript,
  type ReviewWorkbookRecord,
} from "@/lib/server/xlsx-bridge";
import { withWriteTransaction } from "@/server/auth/identity";
import { getSessionActor, SESSION_COOKIE } from "@/server/auth/session";
import { mergePendingTagsInTransaction } from "@/server/cache/pending-tags";
import { getDatabase } from "@/server/db";
import { isAdminEngagedWithEvent } from "@/server/events/conflicts";
import { advanceEvent, appendEventErratum, createEvent, updateEvent } from "@/server/events/state";

export type CuratorTracksPreset = "tenth_literary" | "legacy_dual" | "special_single";

export interface SaveCuratorEventPayload extends UpsertEventInput {
  readonly mode: "create" | "update";
  readonly tracksPreset?: CuratorTracksPreset;
}

export interface WorkbookDiffPreviewRow {
  readonly rowIndex: number;
  readonly reviewRef: string;
  readonly workSlug: string | null;
  readonly workTitle: string;
  readonly trackSlug: string;
  readonly trackName: string;
  readonly judgeDisplayName: string;
  readonly passVote: ReviewPassVote | null;
  readonly version: number;
  readonly status: "create" | "update" | "unchanged" | "conflict" | "error";
  readonly reason: string | null;
  readonly oldBodyMarkdown: string;
  readonly newBodyMarkdown: string;
}

export interface WorkbookImportPreviewResult {
  readonly eventSlug: string;
  readonly rows: readonly WorkbookDiffPreviewRow[];
  readonly parseErrors: readonly string[];
  readonly counts: {
    readonly total: number;
    readonly create: number;
    readonly update: number;
    readonly unchanged: number;
    readonly errors: number;
  };
}

function validateWorkbookCommitRow(
  raw: WorkbookDiffPreviewRow,
):
  | { readonly ok: true; readonly row: WorkbookDiffPreviewRow }
  | { readonly ok: false; readonly message: string } {
  const reviewRef = typeof raw.reviewRef === "string" ? raw.reviewRef.trim() : "";
  const trackSlug = typeof raw.trackSlug === "string" ? raw.trackSlug.trim() : "";
  const judgeDisplayName =
    typeof raw.judgeDisplayName === "string" ? raw.judgeDisplayName.trim() : "";
  const newBodyMarkdown = typeof raw.newBodyMarkdown === "string" ? raw.newBodyMarkdown.trim() : "";
  if (reviewRef.length === 0 || reviewRef.length > 128) {
    return { ok: false, message: "无效的评议编号（reviewRef）。" };
  }
  if (trackSlug.length === 0 || trackSlug.length > 128) {
    return { ok: false, message: "缺少有效赛道标识（trackSlug）。" };
  }
  if (judgeDisplayName.length === 0 || judgeDisplayName.length > REVIEW_DISPLAY_NAME_MAX_LENGTH) {
    return { ok: false, message: `评议署名须为 1–${REVIEW_DISPLAY_NAME_MAX_LENGTH} 字。` };
  }
  if (newBodyMarkdown.length === 0 || newBodyMarkdown.length > 50_000) {
    return { ok: false, message: "评议正文不能为空且不超过 50,000 字。" };
  }
  if (
    raw.passVote !== null &&
    raw.passVote !== "pass" &&
    raw.passVote !== "fail" &&
    raw.passVote !== "abstain"
  ) {
    return { ok: false, message: "无效的通过票枚举值。" };
  }
  if (!Number.isInteger(raw.version) || raw.version < 1) {
    return { ok: false, message: "无效的评议版本号。" };
  }
  return {
    ok: true,
    row: {
      ...raw,
      reviewRef,
      trackSlug,
      judgeDisplayName,
      newBodyMarkdown,
    },
  };
}

async function isEventBlindConflictBlocked(
  client: Pick<Awaited<ReturnType<typeof getDatabase>>["client"], "execute">,
  eventSlug: string,
  actorId: string,
): Promise<{
  readonly eventId: string | null;
  readonly eventTitle: string;
  readonly blocked: boolean;
}> {
  const evRes = await client.execute({
    sql: "SELECT id, title, status, blind_release_mode, capabilities_config_json FROM events WHERE slug = ? LIMIT 1",
    args: [eventSlug],
  });
  const ev = evRes.rows[0];
  if (!ev) return { eventId: null, eventTitle: "", blocked: false };
  const eventId = String(ev["id"]);
  const eventTitle = String(ev["title"] ?? "");
  const status = String(ev["status"] ?? "");
  const isBlindPhase =
    status !== "talk" &&
    status !== "archived" &&
    (ev["blind_release_mode"] === "at_deadline" ||
      String(ev["capabilities_config_json"] ?? "").includes('"stage_anonymous"'));
  if (!isBlindPhase) {
    return { eventId, eventTitle, blocked: false };
  }
  const engaged = await isAdminEngagedWithEvent(client as never, eventId, actorId);
  return { eventId, eventTitle, blocked: engaged };
}

async function revalidateBestEffort(tags: readonly string[]): Promise<void> {
  try {
    const nextCache = await import("next/cache");
    for (const tag of tags) {
      nextCache.revalidateTag(tag, { expire: 0 });
    }
  } catch {
    // Ignore outside request cache context.
  }
}

async function requireStaffSession() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE)?.value;
  const token = typeof rawToken === "string" && rawToken.length > 0 ? rawToken : null;
  if (!token) return null;
  const handle = await getDatabase();
  const actor = await getSessionActor(handle.client, token);
  if (!actor || (actor.role !== "curator" && actor.role !== "admin")) return null;
  return { actor, client: handle.client };
}

function buildTracksForPreset(
  eventSlug: string,
  preset: CuratorTracksPreset,
): readonly {
  readonly slug: string;
  readonly name: string;
  readonly variant: "literary" | "fantasy" | "scifi" | "out_of_comp" | "special";
  readonly isOutOfComp: number;
  readonly isTeaRoom: number;
  readonly sortOrder: number;
}[] {
  if (preset === "legacy_dual") {
    return [
      {
        slug: `${eventSlug}-fantasy`,
        name: "奇幻组",
        variant: "fantasy",
        isOutOfComp: 0,
        isTeaRoom: 0,
        sortOrder: 1,
      },
      {
        slug: `${eventSlug}-scifi`,
        name: "科幻组",
        variant: "scifi",
        isOutOfComp: 0,
        isTeaRoom: 0,
        sortOrder: 2,
      },
      {
        slug: `${eventSlug}-out-of-comp`,
        name: "破晓外场",
        variant: "out_of_comp",
        isOutOfComp: 1,
        isTeaRoom: 0,
        sortOrder: 3,
      },
    ];
  }
  if (preset === "special_single") {
    return [
      {
        slug: `${eventSlug}-special`,
        name: "活动主赛道",
        variant: "special",
        isOutOfComp: 0,
        isTeaRoom: 0,
        sortOrder: 1,
      },
      {
        slug: `${eventSlug}-tearoom`,
        name: "茶水间",
        variant: "special",
        isOutOfComp: 0,
        isTeaRoom: 1,
        sortOrder: 2,
      },
    ];
  }
  return [
    {
      slug: `${eventSlug}-literary`,
      name: "文学组",
      variant: "literary",
      isOutOfComp: 0,
      isTeaRoom: 0,
      sortOrder: 1,
    },
    {
      slug: `${eventSlug}-out-of-comp`,
      name: "破晓外场",
      variant: "out_of_comp",
      isOutOfComp: 1,
      isTeaRoom: 0,
      sortOrder: 2,
    },
  ];
}

function mapEventError(code: string, reason?: string): string {
  switch (code) {
    case "forbidden":
      return SITE_COPY.desk.curator.conflictOfInterestBanner;
    case "version_conflict":
      return SITE_COPY.errors.versionConflict;
    case "no_eligible_curator":
      return SITE_COPY.errors.missingNonCompetingTrustee;
    case "deferred_dimension":
      return SITE_COPY.errors.capabilityDeferredBlocked;
    case "slug_taken":
      return "该活动 Slug 已被占用，请更换一个新的唯一标识。";
    case "parent_not_found":
      return "指定的父活动 Slug 不存在。";
    case "deadline_not_reached":
      return "尚未到达该阶段对应的 UTC 截止时间，暂不可推进。";
    case "deadline_not_extended":
      return "改期重开征稿必须填写晚于当前时间及原截稿时间的 UTC 毫秒时间戳。";
    case "has_submissions":
      return "当前活动已有投稿，不允许回退至筹备状态。";
    case "immutable_after_start":
      return `开赛后关键属性不可更改（${reason ?? "locked"}）。`;
    default:
      return reason
        ? `${SITE_COPY.errors.unexpectedErrorTitle}（${reason}）`
        : SITE_COPY.errors.unexpectedErrorDescription;
  }
}

export async function saveCuratorEventAction(
  payload: SaveCuratorEventPayload,
): Promise<ActionResult<{ readonly eventSlug: string; readonly version: number }>> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }

    // D73 strict capability allowlist: ONLY visibilityMode, allowOfflineKeywordsDisplay, talkSummaryThreadId
    const sanitizedInput: UpsertEventInput = {
      ...payload,
      capabilities: {
        visibilityMode: payload.capabilities.visibilityMode,
        allowOfflineKeywordsDisplay: Boolean(payload.capabilities.allowOfflineKeywordsDisplay),
        talkSummaryThreadId:
          payload.capabilities.talkSummaryThreadId &&
          payload.capabilities.talkSummaryThreadId.trim().length > 0
            ? payload.capabilities.talkSummaryThreadId.trim()
            : null,
      },
    };

    const parsed = upsertEventInputSchema.safeParse(sanitizedInput);
    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: "invalid_input",
          message: parsed.error.issues[0]?.message ?? SITE_COPY.errors.unexpectedErrorDescription,
        },
      };
    }

    if (payload.mode === "create") {
      const outcome = await createEvent(staff.client, staff.actor.id, parsed.data);
      if (!outcome.ok) {
        return {
          ok: false,
          error: { code: outcome.code, message: mapEventError(outcome.code, outcome.reason) },
        };
      }

      const preset: CuratorTracksPreset =
        payload.tracksPreset ??
        (parsed.data.category === "special_event" ? "special_single" : "tenth_literary");
      const defaultTracks = buildTracksForPreset(outcome.eventSlug, preset);

      await withWriteTransaction(staff.client, async (tx) => {
        for (const t of defaultTracks) {
          await tx.execute({
            sql: `INSERT OR IGNORE INTO event_tracks
                    (id, event_id, slug, name, track_variant, is_out_of_comp_bucket, is_tea_room, sort_order)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              randomUUID(),
              outcome.eventId,
              t.slug,
              t.name,
              t.variant,
              t.isOutOfComp,
              t.isTeaRoom,
              t.sortOrder,
            ],
          });
        }
      });

      await revalidateBestEffort(outcome.cacheTags);
      return { ok: true, data: { eventSlug: outcome.eventSlug, version: outcome.version } };
    }

    const conflictCheck = await isEventBlindConflictBlocked(
      staff.client,
      parsed.data.slug,
      staff.actor.id,
    );
    if (conflictCheck.blocked) {
      return {
        ok: false,
        error: { code: "forbidden", message: mapEventError("forbidden") },
      };
    }

    const expectedVersion = parsed.data.expectedVersion ?? 1;
    const outcome = await updateEvent(staff.client, staff.actor.id, {
      ...parsed.data,
      expectedVersion,
    });
    if (!outcome.ok) {
      return {
        ok: false,
        error: { code: outcome.code, message: mapEventError(outcome.code, outcome.reason) },
      };
    }
    await revalidateBestEffort(outcome.cacheTags);
    return { ok: true, data: { eventSlug: outcome.eventSlug, version: outcome.version } };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: SITE_COPY.errors.unexpectedErrorDescription },
    };
  }
}

const VALID_EVENT_STATUSES = new Set<EventStatus>([
  "prep",
  "writing",
  "review",
  "talk",
  "archived",
]);
const VALID_ADVANCEMENT_STATUSES = new Set<
  "none" | "passed" | "finalist" | "loss_once" | "eliminated"
>(["none", "passed", "finalist", "loss_once", "eliminated"]);

function parseCloneCuratorEventInput(raw: unknown):
  | {
      readonly ok: true;
      readonly data: {
        readonly sourceSlug: string;
        readonly newSlug: string;
        readonly newTitle: string;
        readonly editionNumber: number | null;
      };
    }
  | { readonly ok: false; readonly message: string } {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: SITE_COPY.errors.unexpectedErrorDescription };
  }
  const obj = raw as Record<string, unknown>;
  const sourceSlug = typeof obj["sourceSlug"] === "string" ? obj["sourceSlug"].trim() : "";
  const newSlug = typeof obj["newSlug"] === "string" ? obj["newSlug"].trim() : "";
  const newTitle = typeof obj["newTitle"] === "string" ? obj["newTitle"].trim() : "";
  const ed = obj["editionNumber"];
  const editionOk =
    ed === null || (typeof ed === "number" && Number.isInteger(ed) && ed >= 1 && ed <= 999);
  if (
    !sourceSlug ||
    sourceSlug.length > 128 ||
    !newSlug ||
    newSlug.length > 128 ||
    !newTitle ||
    newTitle.length > 200 ||
    !editionOk
  ) {
    return { ok: false, message: SITE_COPY.errors.unexpectedErrorDescription };
  }
  return {
    ok: true,
    data: {
      sourceSlug,
      newSlug,
      newTitle,
      editionNumber: ed as number | null,
    },
  };
}

function parseAdvanceCuratorEventInput(raw: unknown):
  | {
      readonly ok: true;
      readonly data: {
        readonly eventSlug: string;
        readonly targetStatus: EventStatus;
        readonly expectedVersion: number;
        readonly newWritingDeadlineAt: string | null;
      };
    }
  | { readonly ok: false; readonly message: string } {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: SITE_COPY.errors.unexpectedErrorDescription };
  }
  const obj = raw as Record<string, unknown>;
  const eventSlug = typeof obj["eventSlug"] === "string" ? obj["eventSlug"].trim() : "";
  const targetStatus = obj["targetStatus"];
  const expectedVersion = obj["expectedVersion"];
  const newWritingDeadlineAt = obj["newWritingDeadlineAt"];
  if (
    !eventSlug ||
    eventSlug.length > 128 ||
    typeof targetStatus !== "string" ||
    !VALID_EVENT_STATUSES.has(targetStatus as EventStatus) ||
    typeof expectedVersion !== "number" ||
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 1 ||
    (newWritingDeadlineAt !== undefined &&
      newWritingDeadlineAt !== null &&
      typeof newWritingDeadlineAt !== "string")
  ) {
    return { ok: false, message: SITE_COPY.errors.unexpectedErrorDescription };
  }
  return {
    ok: true,
    data: {
      eventSlug,
      targetStatus: targetStatus as EventStatus,
      expectedVersion,
      newWritingDeadlineAt: typeof newWritingDeadlineAt === "string" ? newWritingDeadlineAt : null,
    },
  };
}

function parseConfirmSubmissionAdvancementInput(raw: unknown):
  | {
      readonly ok: true;
      readonly data: {
        readonly eventSlug: string;
        readonly submissionId: string;
        readonly advancementStatus: "none" | "passed" | "finalist" | "loss_once" | "eliminated";
        readonly manualResultLabel: string;
      };
    }
  | { readonly ok: false; readonly message: string } {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: SITE_COPY.errors.unexpectedErrorDescription };
  }
  const obj = raw as Record<string, unknown>;
  const eventSlug = typeof obj["eventSlug"] === "string" ? obj["eventSlug"].trim() : "";
  const submissionId = typeof obj["submissionId"] === "string" ? obj["submissionId"].trim() : "";
  const advancementStatus = obj["advancementStatus"];
  const manualResultLabel = obj["manualResultLabel"];
  if (
    !eventSlug ||
    eventSlug.length > 128 ||
    !submissionId ||
    submissionId.length > 128 ||
    typeof advancementStatus !== "string" ||
    !VALID_ADVANCEMENT_STATUSES.has(
      advancementStatus as "none" | "passed" | "finalist" | "loss_once" | "eliminated",
    ) ||
    typeof manualResultLabel !== "string" ||
    manualResultLabel.length > 200
  ) {
    return { ok: false, message: SITE_COPY.errors.unexpectedErrorDescription };
  }
  return {
    ok: true,
    data: {
      eventSlug,
      submissionId,
      advancementStatus: advancementStatus as
        "none" | "passed" | "finalist" | "loss_once" | "eliminated",
      manualResultLabel,
    },
  };
}

export async function cloneCuratorEventAction(options: {
  readonly sourceSlug: string;
  readonly newSlug: string;
  readonly newTitle: string;
  readonly editionNumber: number | null;
}): Promise<ActionResult<{ readonly eventSlug: string }>> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }
    const parsed = parseCloneCuratorEventInput(options);
    if (!parsed.ok) {
      return {
        ok: false,
        error: {
          code: "invalid_input",
          message: parsed.message,
        },
      };
    }
    const srcRes = await staff.client.execute({
      sql: "SELECT * FROM events WHERE slug = ? LIMIT 1",
      args: [parsed.data.sourceSlug],
    });
    const src = srcRes.rows[0];
    if (!src) {
      return { ok: false, error: { code: "not_found", message: SITE_COPY.errors.notFoundTitle } };
    }
    const srcTracksRes = await staff.client.execute({
      sql: "SELECT slug, name, track_variant, is_out_of_comp_bucket, is_tea_room, sort_order FROM event_tracks WHERE event_id = ? ORDER BY sort_order ASC",
      args: [String(src["id"])],
    });

    let visibilityMode: "public_signed" | "stage_anonymous" = "public_signed";
    let allowOfflineKeywordsDisplay = false;
    try {
      const parsed = JSON.parse(String(src["capabilities_config_json"] ?? "{}")) as Record<
        string,
        unknown
      >;
      if (parsed["visibilityMode"] === "stage_anonymous") visibilityMode = "stage_anonymous";
      allowOfflineKeywordsDisplay = Boolean(parsed["allowOfflineKeywordsDisplay"]);
    } catch {
      // ignore
    }

    const createOutcome = await createEvent(staff.client, staff.actor.id, {
      parentEventSlug: null,
      slug: parsed.data.newSlug.toLowerCase(),
      title: parsed.data.newTitle,
      category: src["category"] === "powlshaw_main" ? "powlshaw_main" : "special_event",
      editionNumber: parsed.data.editionNumber,
      roundCode: typeof src["round_code"] === "string" ? src["round_code"] : null,
      blindReleaseMode: src["blind_release_mode"] === "at_deadline" ? "at_deadline" : "immediate",
      requireSubmissionAudit: Number(src["require_submission_audit"] ?? 0) === 1,
      enablePassTicket: Number(src["enable_pass_ticket"] ?? 0) === 1,
      capabilities: {
        visibilityMode,
        allowOfflineKeywordsDisplay,
        talkSummaryThreadId: null,
      },
      manifestoMarkdown: String(src["manifesto_markdown"] ?? ""),
      writingDeadlineAt: null,
      reviewDeadlineAt: null,
      emblemAssetKey: (typeof src["emblem_asset_key"] === "string"
        ? src["emblem_asset_key"]
        : null) as UpsertEventInput["emblemAssetKey"],
      coverNumeral: typeof src["cover_numeral"] === "string" ? src["cover_numeral"] : null,
    });

    if (!createOutcome.ok) {
      return {
        ok: false,
        error: {
          code: createOutcome.code,
          message: mapEventError(createOutcome.code, createOutcome.reason),
        },
      };
    }

    await withWriteTransaction(staff.client, async (tx) => {
      for (const t of srcTracksRes.rows) {
        const suffix = String(t["slug"]).replace(`${parsed.data.sourceSlug}-`, "");
        const nextTrackSlug = `${createOutcome.eventSlug}-${suffix}`.slice(0, 80);
        await tx.execute({
          sql: `INSERT OR IGNORE INTO event_tracks
                  (id, event_id, slug, name, track_variant, is_out_of_comp_bucket, is_tea_room, sort_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            randomUUID(),
            createOutcome.eventId,
            nextTrackSlug,
            String(t["name"]),
            String(t["track_variant"]),
            Number(t["is_out_of_comp_bucket"] ?? 0),
            Number(t["is_tea_room"] ?? 0),
            Number(t["sort_order"] ?? 0),
          ],
        });
      }
    });

    await revalidateBestEffort(createOutcome.cacheTags);
    return { ok: true, data: { eventSlug: createOutcome.eventSlug } };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: SITE_COPY.errors.unexpectedErrorDescription },
    };
  }
}

export async function advanceCuratorEventAction(options: {
  readonly eventSlug: string;
  readonly targetStatus: EventStatus;
  readonly expectedVersion: number;
  readonly newWritingDeadlineAt?: string | null;
}): Promise<
  ActionResult<{
    readonly status: EventStatus;
    readonly version: number;
    readonly revealedWorks: number;
    readonly releasedWorks: number;
  }>
> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }
    const parsed = parseAdvanceCuratorEventInput(options);
    if (!parsed.ok) {
      return {
        ok: false,
        error: {
          code: "invalid_input",
          message: parsed.message,
        },
      };
    }
    const conflictCheck = await isEventBlindConflictBlocked(
      staff.client,
      parsed.data.eventSlug,
      staff.actor.id,
    );
    if (conflictCheck.blocked) {
      return {
        ok: false,
        error: { code: "forbidden", message: mapEventError("forbidden") },
      };
    }

    const outcome = await advanceEvent(staff.client, {
      actorId: staff.actor.id,
      eventSlug: parsed.data.eventSlug,
      targetStatus: parsed.data.targetStatus,
      expectedVersion: parsed.data.expectedVersion,
      newWritingDeadlineAt: parsed.data.newWritingDeadlineAt ?? null,
    });
    if (!outcome.ok) {
      return {
        ok: false,
        error: { code: outcome.code, message: mapEventError(outcome.code, outcome.reason) },
      };
    }
    await revalidateBestEffort(outcome.cacheTags);
    return {
      ok: true,
      data: {
        status: outcome.status,
        version: outcome.version,
        revealedWorks: outcome.revealedWorks,
        releasedWorks: outcome.releasedWorks,
      },
    };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: SITE_COPY.errors.unexpectedErrorDescription },
    };
  }
}

export async function appendCuratorErratumAction(
  input: AppendEventErratumInput,
): Promise<ActionResult<{ readonly version: number; readonly errataCount: number }>> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }
    const parsed = appendEventErratumInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: "invalid_input",
          message: parsed.error.issues[0]?.message ?? SITE_COPY.errors.unexpectedErrorDescription,
        },
      };
    }
    const outcome = await appendEventErratum(staff.client, staff.actor.id, parsed.data);
    if (!outcome.ok) {
      return {
        ok: false,
        error: { code: outcome.code, message: mapEventError(outcome.code, outcome.reason) },
      };
    }
    await revalidateBestEffort(outcome.cacheTags);
    return { ok: true, data: { version: outcome.version, errataCount: outcome.errataCount } };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: SITE_COPY.errors.unexpectedErrorDescription },
    };
  }
}

/**
 * Manual Finalist / Advancement Confirmation (`05 §4 R3`, `D09`):
 * Never automatic; strictly records explicit curator/admin confirmation and rejects competing staff during blind phase.
 */
export async function confirmSubmissionAdvancementAction(options: {
  readonly eventSlug: string;
  readonly submissionId: string;
  readonly advancementStatus: "none" | "passed" | "finalist" | "loss_once" | "eliminated";
  readonly manualResultLabel: string;
}): Promise<ActionResult<{ readonly submissionId: string }>> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }
    const parsed = parseConfirmSubmissionAdvancementInput(options);
    if (!parsed.ok) {
      return {
        ok: false,
        error: {
          code: "invalid_input",
          message: parsed.message,
        },
      };
    }
    const now = new Date();
    const trimmedLabel = parsed.data.manualResultLabel.trim().slice(0, 80);

    const outcome = await withWriteTransaction(staff.client, async (tx) => {
      const evRes = await tx.execute({
        sql: "SELECT id, slug, status, blind_release_mode, capabilities_config_json FROM events WHERE slug = ? LIMIT 1",
        args: [parsed.data.eventSlug],
      });
      const ev = evRes.rows[0];
      if (!ev) return { ok: false as const, code: "not_found" as const };
      const eventId = String(ev["id"]);
      const status = String(ev["status"]);
      const isBlindPhase =
        status !== "talk" &&
        status !== "archived" &&
        (ev["blind_release_mode"] === "at_deadline" ||
          String(ev["capabilities_config_json"] ?? "").includes('"stage_anonymous"'));

      if (isBlindPhase && (await isAdminEngagedWithEvent(tx, eventId, staff.actor.id))) {
        return { ok: false as const, code: "forbidden" as const };
      }

      const updated = await tx.execute({
        sql: `UPDATE event_submissions
                 SET advancement_status = ?,
                     manual_result_label = ?,
                     decided_by_id = ?,
                     decided_at = ?
               WHERE id = ? AND event_id = ? AND advancement_status <> 'withdrawn'`,
        args: [
          parsed.data.advancementStatus,
          trimmedLabel.length > 0 ? trimmedLabel : null,
          staff.actor.id,
          now.toISOString(),
          parsed.data.submissionId,
          eventId,
        ],
      });
      if (updated.rowsAffected === 0) {
        return { ok: false as const, code: "not_found" as const };
      }

      const tags = [
        cacheTag.event(parsed.data.eventSlug),
        cacheTag.eventsIndex(),
        cacheTag.reviews(eventId),
        cacheTag.home(),
      ];
      const merge = await mergePendingTagsInTransaction(tx, tags, now);
      return { ok: true as const, cacheTags: merge.requested };
    });

    if (!outcome.ok) {
      return {
        ok: false,
        error: { code: outcome.code, message: mapEventError(outcome.code) },
      };
    }
    await revalidateBestEffort(outcome.cacheTags);
    return { ok: true, data: { submissionId: parsed.data.submissionId } };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: SITE_COPY.errors.unexpectedErrorDescription },
    };
  }
}

/**
 * Editorial-track `.xlsx` export with `_ps_meta` (`06 §4 R2`):
 * Strictly staff-only, formula-escaped, ZERO `user_id` or `reviewer_user_id`.
 */
export async function exportEditorialWorkbookAction(
  eventSlug: string,
): Promise<ActionResult<{ readonly fileName: string; readonly base64: string }>> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }
    const conflictCheck = await isEventBlindConflictBlocked(
      staff.client,
      eventSlug,
      staff.actor.id,
    );
    if (!conflictCheck.eventId) {
      return { ok: false, error: { code: "not_found", message: SITE_COPY.errors.notFoundTitle } };
    }
    if (conflictCheck.blocked) {
      return {
        ok: false,
        error: { code: "forbidden", message: mapEventError("forbidden") },
      };
    }
    const eventId = conflictCheck.eventId;
    const eventTitle = conflictCheck.eventTitle;

    const rowsRes = await staff.client.execute({
      sql: `SELECT r.id, r.judge_display_name, r.body_markdown, r.pass_vote,
                   r.is_long_review, r.version, r.created_at,
                   et.slug AS track_slug, et.name AS track_name,
                   w.slug AS work_slug, w.title AS work_title,
                   (SELECT COUNT(*) FROM review_seconds rs WHERE rs.review_id = r.id) AS seconds_count
              FROM reviews r
              JOIN event_tracks et ON et.id = r.track_id
              LEFT JOIN event_submissions es ON es.id = r.submission_id
              LEFT JOIN works w ON w.id = es.work_id
             WHERE r.event_id = ? AND r.deleted_at IS NULL
               AND (r.submission_id IS NULL OR (
                 es.advancement_status <> 'withdrawn'
                 AND w.visibility IN ('published', 'members_only')
               ))
             ORDER BY et.sort_order ASC, r.created_at ASC, r.id ASC
             LIMIT 3000`,
      args: [eventId],
    });

    const [citRes, psRes] = await Promise.all([
      staff.client.execute({
        sql: `SELECT c.from_review_id, c.quoted_excerpt,
                     tr.judge_display_name AS target_judge,
                     tw.title AS target_work_title
                FROM review_citations c
                JOIN reviews fr ON fr.id = c.from_review_id
                JOIN reviews tr ON tr.id = c.to_review_id
                LEFT JOIN event_submissions tes ON tes.id = tr.submission_id
                LEFT JOIN works tw ON tw.id = tes.work_id
               WHERE fr.event_id = ? AND fr.deleted_at IS NULL
                 AND tr.deleted_at IS NULL
                 AND (tr.submission_id IS NULL OR (
                   tes.advancement_status <> 'withdrawn'
                   AND tw.visibility IN ('published', 'members_only')
                 ))`,
        args: [eventId],
      }),
      staff.client.execute({
        sql: `SELECT p.review_id, p.display_alias, p.content_text
                FROM review_postscripts p
                JOIN reviews r ON r.id = p.review_id
               WHERE r.event_id = ? AND r.deleted_at IS NULL
               ORDER BY p.created_at ASC`,
        args: [eventId],
      }),
    ]);

    const citByReview = new Map<string, ReviewWorkbookCitation[]>();
    for (const c of citRes.rows) {
      const fromId = String(c["from_review_id"]);
      const list = citByReview.get(fromId) ?? [];
      list.push({
        judgeDisplayName: String(c["target_judge"] ?? ""),
        workTitle: String(c["target_work_title"] ?? ""),
        fragment: String(c["quoted_excerpt"] ?? ""),
      });
      citByReview.set(fromId, list);
    }

    const psByReview = new Map<string, ReviewWorkbookPostscript[]>();
    for (const p of psRes.rows) {
      const rid = String(p["review_id"]);
      const list = psByReview.get(rid) ?? [];
      list.push({
        displayAlias: String(p["display_alias"] ?? ""),
        contentText: String(p["content_text"] ?? ""),
      });
      psByReview.set(rid, list);
    }

    const records: ReviewWorkbookRecord[] = rowsRes.rows.map((r) => {
      const id = String(r["id"]);
      return {
        reviewRef: id,
        eventSlug,
        eventTitle,
        trackSlug: String(r["track_slug"] ?? ""),
        trackName: String(r["track_name"] ?? ""),
        workSlug: typeof r["work_slug"] === "string" ? r["work_slug"] : null,
        workTitle: typeof r["work_title"] === "string" ? r["work_title"] : "茶水间",
        judgeDisplayName: String(r["judge_display_name"] ?? ""),
        publishedDateLabel: String(r["created_at"] ?? "").slice(0, 10),
        passVote: (typeof r["pass_vote"] === "string"
          ? r["pass_vote"]
          : null) as ReviewPassVote | null,
        isLongReview: Number(r["is_long_review"] ?? 0) === 1,
        version: Number(r["version"] ?? 1),
        bodyMarkdown: String(r["body_markdown"] ?? ""),
        citations: citByReview.get(id) ?? [],
        postscripts: psByReview.get(id) ?? [],
        secondsCount: Number(r["seconds_count"] ?? 0),
      };
    });

    const bytes = await buildReviewWorkbook(records, {
      mode: "editorial",
      eventTitle,
    });

    return {
      ok: true,
      data: {
        fileName: `${eventSlug}-editorial-reviews.xlsx`,
        base64: Buffer.from(bytes).toString("base64"),
      },
    };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: SITE_COPY.errors.unexpectedErrorDescription },
    };
  }
}

export async function previewEditorialWorkbookImportAction(
  eventSlug: string,
  formData: FormData,
): Promise<ActionResult<WorkbookImportPreviewResult>> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0 || file.size > 10 * 1024 * 1024) {
      return {
        ok: false,
        error: { code: "invalid_input", message: "请上传 10MB 以内的有效 .xlsx 编务工作簿。" },
      };
    }

    const conflictCheck = await isEventBlindConflictBlocked(
      staff.client,
      eventSlug,
      staff.actor.id,
    );
    if (!conflictCheck.eventId) {
      return { ok: false, error: { code: "not_found", message: SITE_COPY.errors.notFoundTitle } };
    }
    if (conflictCheck.blocked) {
      return {
        ok: false,
        error: { code: "forbidden", message: mapEventError("forbidden") },
      };
    }
    const eventId = conflictCheck.eventId;

    const bytes = new Uint8Array(await file.arrayBuffer());
    const parsed = await parseReviewWorkbook(bytes);

    const [existingRes, tracksRes] = await Promise.all([
      staff.client.execute({
        sql: `SELECT id, judge_display_name, body_markdown, pass_vote, version, deleted_at
                FROM reviews
               WHERE event_id = ?`,
        args: [eventId],
      }),
      staff.client.execute({
        sql: "SELECT slug, name FROM event_tracks WHERE event_id = ?",
        args: [eventId],
      }),
    ]);

    const existingById = new Map<
      string,
      {
        judgeDisplayName: string;
        bodyMarkdown: string;
        passVote: string | null;
        version: number;
        deleted: boolean;
      }
    >();
    for (const r of existingRes.rows) {
      existingById.set(String(r["id"]), {
        judgeDisplayName: String(r["judge_display_name"] ?? ""),
        bodyMarkdown: String(r["body_markdown"] ?? ""),
        passVote: typeof r["pass_vote"] === "string" ? r["pass_vote"] : null,
        version: Number(r["version"] ?? 1),
        deleted: r["deleted_at"] !== null,
      });
    }

    const trackSlugByName = new Map<string, string>();
    const validTrackSlugs = new Set<string>();
    for (const t of tracksRes.rows) {
      const slug = String(t["slug"]);
      validTrackSlugs.add(slug);
      trackSlugByName.set(String(t["name"]), slug);
    }

    const previewRows: WorkbookDiffPreviewRow[] = [];
    let createCount = 0;
    let updateCount = 0;
    let unchangedCount = 0;
    let errorCount = parsed.errors.length;

    parsed.records.forEach((rec, idx) => {
      const resolvedTrackSlug =
        (rec.trackSlug && validTrackSlugs.has(rec.trackSlug) ? rec.trackSlug : null) ??
        trackSlugByName.get(rec.trackName) ??
        [...validTrackSlugs][0] ??
        "";

      if (rec.eventSlug && rec.eventSlug !== eventSlug) {
        errorCount += 1;
        previewRows.push({
          rowIndex: idx + 2,
          reviewRef: rec.reviewRef,
          workSlug: rec.workSlug,
          workTitle: rec.workTitle,
          trackSlug: resolvedTrackSlug,
          trackName: rec.trackName,
          judgeDisplayName: rec.judgeDisplayName,
          passVote: rec.passVote,
          version: rec.version,
          status: "error",
          reason: `工作簿归属活动为 ${rec.eventSlug}，与当前活动 ${eventSlug} 不符`,
          oldBodyMarkdown: "",
          newBodyMarkdown: rec.bodyMarkdown,
        });
        return;
      }

      const existing = existingById.get(rec.reviewRef);
      if (existing) {
        if (existing.deleted) {
          errorCount += 1;
          previewRows.push({
            rowIndex: idx + 2,
            reviewRef: rec.reviewRef,
            workSlug: rec.workSlug,
            workTitle: rec.workTitle,
            trackSlug: resolvedTrackSlug,
            trackName: rec.trackName,
            judgeDisplayName: rec.judgeDisplayName,
            passVote: rec.passVote,
            version: rec.version,
            status: "conflict",
            reason: "原评议已被软删除，不可覆盖恢复",
            oldBodyMarkdown: existing.bodyMarkdown,
            newBodyMarkdown: rec.bodyMarkdown,
          });
          return;
        }
        if (existing.version !== rec.version) {
          errorCount += 1;
          previewRows.push({
            rowIndex: idx + 2,
            reviewRef: rec.reviewRef,
            workSlug: rec.workSlug,
            workTitle: rec.workTitle,
            trackSlug: resolvedTrackSlug,
            trackName: rec.trackName,
            judgeDisplayName: rec.judgeDisplayName,
            passVote: rec.passVote,
            version: rec.version,
            status: "conflict",
            reason: `版本冲突：库内为 v${existing.version}，表格为 v${rec.version}`,
            oldBodyMarkdown: existing.bodyMarkdown,
            newBodyMarkdown: rec.bodyMarkdown,
          });
          return;
        }
        const same =
          existing.bodyMarkdown === rec.bodyMarkdown &&
          existing.judgeDisplayName === rec.judgeDisplayName &&
          existing.passVote === rec.passVote;
        if (same) {
          unchangedCount += 1;
          previewRows.push({
            rowIndex: idx + 2,
            reviewRef: rec.reviewRef,
            workSlug: rec.workSlug,
            workTitle: rec.workTitle,
            trackSlug: resolvedTrackSlug,
            trackName: rec.trackName,
            judgeDisplayName: rec.judgeDisplayName,
            passVote: rec.passVote,
            version: rec.version,
            status: "unchanged",
            reason: null,
            oldBodyMarkdown: existing.bodyMarkdown,
            newBodyMarkdown: rec.bodyMarkdown,
          });
        } else {
          updateCount += 1;
          previewRows.push({
            rowIndex: idx + 2,
            reviewRef: rec.reviewRef,
            workSlug: rec.workSlug,
            workTitle: rec.workTitle,
            trackSlug: resolvedTrackSlug,
            trackName: rec.trackName,
            judgeDisplayName: rec.judgeDisplayName,
            passVote: rec.passVote,
            version: rec.version,
            status: "update",
            reason: null,
            oldBodyMarkdown: existing.bodyMarkdown,
            newBodyMarkdown: rec.bodyMarkdown,
          });
        }
        return;
      }

      if (!resolvedTrackSlug) {
        errorCount += 1;
        previewRows.push({
          rowIndex: idx + 2,
          reviewRef: rec.reviewRef,
          workSlug: rec.workSlug,
          workTitle: rec.workTitle,
          trackSlug: "",
          trackName: rec.trackName,
          judgeDisplayName: rec.judgeDisplayName,
          passVote: rec.passVote,
          version: rec.version,
          status: "error",
          reason: "未能匹配到有效赛道",
          oldBodyMarkdown: "",
          newBodyMarkdown: rec.bodyMarkdown,
        });
        return;
      }

      createCount += 1;
      previewRows.push({
        rowIndex: idx + 2,
        reviewRef: rec.reviewRef,
        workSlug: rec.workSlug,
        workTitle: rec.workTitle,
        trackSlug: resolvedTrackSlug,
        trackName: rec.trackName,
        judgeDisplayName: rec.judgeDisplayName,
        passVote: rec.passVote,
        version: rec.version,
        status: "create",
        reason: null,
        oldBodyMarkdown: "",
        newBodyMarkdown: rec.bodyMarkdown,
      });
    });

    return {
      ok: true,
      data: {
        eventSlug,
        rows: previewRows,
        parseErrors: parsed.errors,
        counts: {
          total: previewRows.length,
          create: createCount,
          update: updateCount,
          unchanged: unchangedCount,
          errors: errorCount,
        },
      },
    };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: "解析 .xlsx 文件失败，请确认文件格式有效。" },
    };
  }
}

export async function commitEditorialWorkbookImportAction(options: {
  readonly eventSlug: string;
  readonly rows: readonly WorkbookDiffPreviewRow[];
}): Promise<
  ActionResult<{ readonly created: number; readonly updated: number; readonly skipped: number }>
> {
  try {
    const staff = await requireStaffSession();
    if (!staff) {
      return { ok: false, error: { code: "forbidden", message: SITE_COPY.errors.unauthorized } };
    }
    const conflictCheck = await isEventBlindConflictBlocked(
      staff.client,
      options.eventSlug,
      staff.actor.id,
    );
    if (!conflictCheck.eventId) {
      return { ok: false, error: { code: "not_found", message: SITE_COPY.errors.notFoundTitle } };
    }
    if (conflictCheck.blocked) {
      return {
        ok: false,
        error: { code: "forbidden", message: mapEventError("forbidden") },
      };
    }

    const parsedActionable: WorkbookDiffPreviewRow[] = [];
    for (const rawRow of options.rows) {
      if (rawRow.status !== "create" && rawRow.status !== "update") continue;
      const checked = validateWorkbookCommitRow(rawRow);
      if (!checked.ok) {
        return {
          ok: false,
          error: {
            code: "invalid_input",
            message: checked.message,
          },
        };
      }
      parsedActionable.push(checked.row);
    }
    const actionable = parsedActionable;
    if (actionable.length === 0) {
      return { ok: true, data: { created: 0, updated: 0, skipped: options.rows.length } };
    }

    const now = new Date();
    const nowIso = now.toISOString();

    const outcome = await withWriteTransaction(staff.client, async (tx) => {
      const evRes = await tx.execute({
        sql: "SELECT id, slug FROM events WHERE slug = ? LIMIT 1",
        args: [options.eventSlug],
      });
      const ev = evRes.rows[0];
      if (!ev) return null;
      const eventId = String(ev["id"]);

      const [tracksRes, subsRes] = await Promise.all([
        tx.execute({
          sql: "SELECT id, slug FROM event_tracks WHERE event_id = ?",
          args: [eventId],
        }),
        tx.execute({
          sql: `SELECT es.id, w.slug AS work_slug, w.title AS work_title
                  FROM event_submissions es
                  JOIN works w ON w.id = es.work_id
                 WHERE es.event_id = ?`,
          args: [eventId],
        }),
      ]);

      const trackIdBySlug = new Map<string, string>();
      for (const t of tracksRes.rows) trackIdBySlug.set(String(t["slug"]), String(t["id"]));
      const subIdByWorkSlug = new Map<string, string>();
      const subIdByTitle = new Map<string, string>();
      for (const s of subsRes.rows) {
        subIdByWorkSlug.set(String(s["work_slug"]), String(s["id"]));
        subIdByTitle.set(String(s["work_title"]), String(s["id"]));
      }

      let created = 0;
      let updated = 0;
      let skipped = options.rows.length - actionable.length;

      for (const row of actionable) {
        const netWords = countNetWords(row.newBodyMarkdown);
        const isLong = isLongReviewWordCount(netWords) ? 1 : 0;
        const bodyHtml = renderReviewBodyHtml(row.newBodyMarkdown);

        if (row.status === "update") {
          const upd = await tx.execute({
            sql: `UPDATE reviews
                     SET judge_display_name = ?,
                         body_markdown = ?,
                         body_html = ?,
                         pass_vote = ?,
                         is_long_review = ?,
                         version = version + 1,
                         updated_at = ?
                   WHERE id = ? AND event_id = ? AND version = ? AND deleted_at IS NULL`,
            args: [
              row.judgeDisplayName.trim() || "匿名评委",
              row.newBodyMarkdown,
              bodyHtml,
              row.passVote,
              isLong,
              nowIso,
              row.reviewRef,
              eventId,
              row.version,
            ],
          });
          if (upd.rowsAffected > 0) updated += 1;
          else skipped += 1;
        } else {
          const trackId = trackIdBySlug.get(row.trackSlug);
          if (!trackId) {
            skipped += 1;
            continue;
          }
          const submissionId =
            (row.workSlug ? subIdByWorkSlug.get(row.workSlug) : undefined) ??
            subIdByTitle.get(row.workTitle) ??
            null;
          const dedupHash = createHash("sha256")
            .update(
              `${eventId}:${trackId}:${submissionId ?? "tea"}:${row.judgeDisplayName}:${row.newBodyMarkdown}`,
            )
            .digest("hex");
          const insertId = randomUUID();
          const ins = await tx.execute({
            sql: `INSERT OR IGNORE INTO reviews
                    (id, event_id, track_id, submission_id, judge_id, judge_display_name,
                     reviewer_user_id, body_markdown, body_html, pass_vote, is_long_review,
                     import_dedup_hash, version, deleted_at, updated_at, created_at)
                  VALUES (?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
            args: [
              insertId,
              eventId,
              trackId,
              submissionId,
              row.judgeDisplayName.trim() || "匿名评委",
              row.newBodyMarkdown,
              bodyHtml,
              row.passVote,
              isLong,
              dedupHash,
              nowIso,
              nowIso,
            ],
          });
          if (ins.rowsAffected > 0) created += 1;
          else skipped += 1;
        }
      }

      const tags = [
        cacheTag.event(options.eventSlug),
        cacheTag.eventsIndex(),
        cacheTag.reviews(eventId),
        cacheTag.reviewsIndex(),
      ];
      const merge = await mergePendingTagsInTransaction(tx, tags, now);
      return { created, updated, skipped, cacheTags: merge.requested };
    });

    if (!outcome) {
      return { ok: false, error: { code: "not_found", message: SITE_COPY.errors.notFoundTitle } };
    }
    await revalidateBestEffort(outcome.cacheTags);
    return {
      ok: true,
      data: { created: outcome.created, updated: outcome.updated, skipped: outcome.skipped },
    };
  } catch {
    return {
      ok: false,
      error: { code: "server_error", message: SITE_COPY.errors.unexpectedErrorDescription },
    };
  }
}
