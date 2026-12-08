"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  TOWER_TONE_KEYS,
  type EventBlindReleaseMode,
  type EventCategory,
  type EventEmblemAssetKey,
  type EventStatus,
  type EventVisibilityMode,
} from "@powlshaw/contracts";
import type {
  CuratorDashboardData,
  CuratorEventDetailData,
  CuratorEventRecord,
} from "@/app/(editorial)/desk/curator/_data";
import {
  advanceCuratorEventAction,
  appendCuratorErratumAction,
  cloneCuratorEventAction,
  saveCuratorEventAction,
  type CuratorTracksPreset,
} from "@/app/(editorial)/desk/curator/actions";
import { CuratorAdvancementPanel } from "@/components/desk/CuratorAdvancementPanel";
import { CuratorXlsxImportModal } from "@/components/desk/CuratorXlsxImportModal";
import {
  ArictiaButton,
  DangerConfirmAction,
  EmptyState,
  HairlineInput,
  HairlineSelect,
  HairlineTextarea,
  Icon,
  IndexTab,
  PaperButton,
  RouteHeadingFocus,
  SectionRule,
  Stamp,
  StatusNotice,
} from "@/components/primitives";
import { formatSiteCopy, P2_UI_COPY, P4_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface CuratorConsoleClientProps {
  readonly mode?: "dashboard" | "detail";
  readonly dashboard?: CuratorDashboardData;
  readonly detail?: CuratorEventDetailData;
  readonly salonThreads?: readonly { readonly id: string; readonly title: string }[];
}

type DetailTabKey = "config" | "advancement" | "workbook";

interface FeedbackState {
  readonly variant: "success" | "error" | "info";
  readonly message: string;
}

interface EventFormState {
  readonly slug: string;
  readonly title: string;
  readonly category: EventCategory;
  readonly editionNumber: string;
  readonly roundCode: string;
  readonly coverNumeral: string;
  readonly parentEventSlug: string;
  readonly emblemAssetKey: EventEmblemAssetKey | "";
  readonly visibilityMode: EventVisibilityMode;
  readonly blindReleaseMode: EventBlindReleaseMode;
  readonly allowOfflineKeywordsDisplay: boolean;
  readonly enablePassTicket: boolean;
  readonly requireSubmissionAudit: boolean;
  readonly talkSummaryThreadId: string;
  readonly manifestoMarkdown: string;
  readonly writingDeadlineAt: string;
  readonly reviewDeadlineAt: string;
  readonly tracksPreset: CuratorTracksPreset;
}

function formatEventStatusLabel(status: EventStatus): string {
  const eventsCopy = SITE_COPY.pages.events;
  switch (status) {
    case "prep":
      return eventsCopy.statusPrep;
    case "writing":
      return eventsCopy.statusWriting;
    case "review":
      return eventsCopy.statusReview;
    case "talk":
      return eventsCopy.statusTalk;
    case "archived":
      return eventsCopy.statusArchived;
  }
}

function normalizeUtcIsoInput(raw: string): string | null | "invalid" {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "invalid";
  return parsed.toISOString();
}

function buildCreateInitialForm(): EventFormState {
  return {
    slug: "",
    title: "",
    category: "powlshaw_main",
    editionNumber: "",
    roundCode: "",
    coverNumeral: "",
    parentEventSlug: "",
    emblemAssetKey: "vermilion",
    visibilityMode: "stage_anonymous",
    blindReleaseMode: "at_deadline",
    allowOfflineKeywordsDisplay: false,
    enablePassTicket: true,
    requireSubmissionAudit: false,
    talkSummaryThreadId: "",
    manifestoMarkdown: "",
    writingDeadlineAt: "",
    reviewDeadlineAt: "",
    tracksPreset: "tenth_literary",
  };
}

function buildFormFromEvent(event: CuratorEventRecord): EventFormState {
  return {
    slug: event.slug,
    title: event.title,
    category: event.category,
    editionNumber: event.editionNumber !== null ? String(event.editionNumber) : "",
    roundCode: event.roundCode ?? "",
    coverNumeral: event.coverNumeral ?? "",
    parentEventSlug: event.parentEventSlug ?? "",
    emblemAssetKey: event.emblemAssetKey ?? "",
    visibilityMode: event.visibilityMode,
    blindReleaseMode: event.blindReleaseMode,
    allowOfflineKeywordsDisplay: event.allowOfflineKeywordsDisplay,
    enablePassTicket: event.enablePassTicket,
    requireSubmissionAudit: event.requireSubmissionAudit,
    talkSummaryThreadId: event.talkSummaryThreadId ?? "",
    manifestoMarkdown: event.manifestoMarkdown,
    writingDeadlineAt: event.writingDeadlineAt ?? "",
    reviewDeadlineAt: event.reviewDeadlineAt ?? "",
    tracksPreset: event.category === "special_event" ? "special_single" : "tenth_literary",
  };
}

function TalkThreadSelector({
  value,
  salonThreads,
  disabled,
  onChange,
}: Readonly<{
  value: string;
  salonThreads: readonly { readonly id: string; readonly title: string }[];
  disabled: boolean;
  onChange: (nextValue: string) => void;
}>) {
  const copy = P4_UI_COPY.curator;
  const matchedOption = salonThreads.some((t) => t.id === value) ? value : "";

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <HairlineInput
        label={copy.talkSummaryThreadLabel}
        value={value}
        disabled={disabled}
        placeholder="thread-id"
        onChange={(e) => onChange(e.target.value)}
        className="font-[family-name:var(--font-mono)] text-[0.86rem]"
      />
      <HairlineSelect
        label={SITE_COPY.pages.salon.threadsHeading}
        value={matchedOption}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">—</option>
        {salonThreads.map((thread) => (
          <option key={thread.id} value={thread.id}>
            {thread.title} ({thread.id})
          </option>
        ))}
      </HairlineSelect>
    </div>
  );
}

function CuratorDashboardView({ dashboard }: Readonly<{ dashboard: CuratorDashboardData }>) {
  const router = useRouter();
  const copy = P4_UI_COPY.curator;
  const [form, setForm] = useState<EventFormState>(() => buildCreateInitialForm());
  const [createBusy, setCreateBusy] = useState(false);
  const [createFeedback, setCreateFeedback] = useState<FeedbackState | null>(null);
  const [deadlineErrors, setDeadlineErrors] = useState<{
    writing: string | null;
    review: string | null;
  }>({ writing: null, review: null });

  const [cloneSourceSlug, setCloneSourceSlug] = useState<string>(dashboard.events[0]?.slug ?? "");
  const [cloneNewSlug, setCloneNewSlug] = useState("");
  const [cloneNewTitle, setCloneNewTitle] = useState("");
  const [cloneEdition, setCloneEdition] = useState("");
  const [cloneBusy, setCloneBusy] = useState(false);
  const [cloneFeedback, setCloneFeedback] = useState<FeedbackState | null>(null);

  const handleCreateEvent = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (createBusy) return;

    const writingIso = normalizeUtcIsoInput(form.writingDeadlineAt);
    const reviewIso = normalizeUtcIsoInput(form.reviewDeadlineAt);
    if (writingIso === "invalid" || reviewIso === "invalid") {
      setDeadlineErrors({
        writing: writingIso === "invalid" ? P2_UI_COPY.auth.errorInvalidInput : null,
        review: reviewIso === "invalid" ? P2_UI_COPY.auth.errorInvalidInput : null,
      });
      return;
    }

    setDeadlineErrors({ writing: null, review: null });
    setCreateFeedback(null);
    setCreateBusy(true);

    const parsedEdition = form.editionNumber.trim()
      ? Number.parseInt(form.editionNumber.trim(), 10)
      : null;

    try {
      const result = await saveCuratorEventAction({
        mode: "create",
        tracksPreset: form.tracksPreset,
        parentEventSlug: form.parentEventSlug.trim() || null,
        slug: form.slug.trim().toLowerCase(),
        title: form.title.trim(),
        category: form.category,
        editionNumber:
          parsedEdition !== null && Number.isInteger(parsedEdition) ? parsedEdition : null,
        roundCode: form.roundCode.trim() || null,
        blindReleaseMode: form.blindReleaseMode,
        requireSubmissionAudit: form.requireSubmissionAudit,
        enablePassTicket: form.enablePassTicket,
        capabilities: {
          visibilityMode: form.visibilityMode,
          allowOfflineKeywordsDisplay: form.allowOfflineKeywordsDisplay,
          talkSummaryThreadId: form.talkSummaryThreadId.trim() || null,
        },
        manifestoMarkdown: form.manifestoMarkdown,
        writingDeadlineAt: writingIso,
        reviewDeadlineAt: reviewIso,
        emblemAssetKey: form.emblemAssetKey || null,
        coverNumeral: form.coverNumeral.trim() || null,
      });

      if (!result.ok) {
        setCreateFeedback({ variant: "error", message: result.error.message });
        return;
      }

      router.push(`/desk/curator/${result.data.eventSlug}`);
      router.refresh();
    } catch {
      setCreateFeedback({
        variant: "error",
        message: SITE_COPY.errors.unexpectedErrorDescription,
      });
    } finally {
      setCreateBusy(false);
    }
  };

  const handleCloneEvent = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (cloneBusy || !cloneSourceSlug) return;

    setCloneFeedback(null);
    setCloneBusy(true);
    const parsedEdition = cloneEdition.trim() ? Number.parseInt(cloneEdition.trim(), 10) : null;

    try {
      const result = await cloneCuratorEventAction({
        sourceSlug: cloneSourceSlug,
        newSlug: cloneNewSlug.trim().toLowerCase(),
        newTitle: cloneNewTitle.trim(),
        editionNumber:
          parsedEdition !== null && Number.isInteger(parsedEdition) ? parsedEdition : null,
      });

      if (!result.ok) {
        setCloneFeedback({ variant: "error", message: result.error.message });
        return;
      }

      router.push(`/desk/curator/${result.data.eventSlug}`);
      router.refresh();
    } catch {
      setCloneFeedback({
        variant: "error",
        message: SITE_COPY.errors.unexpectedErrorDescription,
      });
    } finally {
      setCloneBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1040px] py-[var(--spacing-1)]">
      <RouteHeadingFocus targetId="desk-curator-heading" />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/desk"
            className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[0.82rem] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            {copy.backToDesk}
          </Link>
          <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
            {copy.eyebrow}
          </p>
          <h1
            id="desk-curator-heading"
            tabIndex={-1}
            className="m-0 mt-1.5 font-[family-name:var(--font-display-serif)] text-[1.75rem] font-normal tracking-[0.03em] text-[var(--ink-primary)] focus:outline-none"
          >
            {SITE_COPY.desk.curator.title}
          </h1>
          <p className="m-0 mt-2 max-w-[46rem] font-[family-name:var(--font-ui)] text-[12px] font-medium leading-[1.65] text-[var(--ink-secondary)]">
            {copy.lead}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
          <span>
            {formatSiteCopy(P2_UI_COPY.desk.welcomeTemplate, {
              username: dashboard.actor.username,
            })}
          </span>
          <span className="border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-primary)]">
            {dashboard.actor.role === "admin"
              ? P2_UI_COPY.desk.roleAdmin
              : P2_UI_COPY.desk.roleCurator}
          </span>
        </div>
      </div>

      <section className="space-y-8 border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8">
        <div className="space-y-4">
          <SectionRule eyebrow={copy.tabEvents} spacingTop="none" />

          {dashboard.events.length === 0 ? (
            <EmptyState message={P4_UI_COPY.events.emptyMainEvents} />
          ) : (
            <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 lg:grid-cols-2">
              {dashboard.events.map((ev) => (
                <li
                  key={ev.id}
                  className="flex flex-col justify-between gap-3 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-4 transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:border-[var(--ink-primary)]"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                        {ev.category === "powlshaw_main" ? copy.categoryMain : copy.categorySpecial}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {ev.isEngagedConflict ? (
                          <Stamp variant="vermilion-ink">
                            {SITE_COPY.chrome.status.errorPrefix}
                          </Stamp>
                        ) : null}
                        <span className="border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                          {formatEventStatusLabel(ev.status)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.15rem] font-normal text-[var(--ink-primary)]">
                        {ev.title}
                      </h2>
                      <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                        {ev.slug}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                      <span>
                        {formatSiteCopy(P4_UI_COPY.events.volumeMetaTemplate, {
                          works: ev.submissionCount,
                          reviews: ev.reviewCount,
                        })}
                      </span>
                      {ev.emblemAssetKey ? (
                        <span className="text-[var(--ink-muted)]">
                          {copy.emblemNames[ev.emblemAssetKey]}
                        </span>
                      ) : null}
                    </div>

                    {ev.isEngagedConflict ? (
                      <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--accent-vermilion-ink)]">
                        {SITE_COPY.desk.curator.conflictOfInterestBanner}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border-hair)] pt-2.5">
                    <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                      v{ev.version}
                    </span>
                    <Link
                      href={`/desk/curator/${ev.slug}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] no-underline underline-offset-[0.2em] hover:underline"
                    >
                      <span>{copy.manageEventLink}</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-4 border-t border-[var(--border-hair)] pt-6">
          <SectionRule eyebrow={copy.cloneFromLabel} spacingTop="none" />

          {cloneFeedback ? (
            <StatusNotice variant={cloneFeedback.variant}>{cloneFeedback.message}</StatusNotice>
          ) : null}

          {dashboard.events.length === 0 ? (
            <EmptyState message={P4_UI_COPY.events.emptySpecialEvents} showWatermark={false} />
          ) : (
            <form
              onSubmit={(e) => void handleCloneEvent(e)}
              className="grid grid-cols-1 gap-4 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-5 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
            >
              <HairlineSelect
                label={copy.cloneFromLabel}
                value={cloneSourceSlug}
                disabled={cloneBusy}
                onChange={(e) => setCloneSourceSlug(e.target.value)}
              >
                {dashboard.events.map((ev) => (
                  <option key={ev.id} value={ev.slug}>
                    {ev.title} ({ev.slug})
                  </option>
                ))}
              </HairlineSelect>

              <HairlineInput
                label={copy.slugLabel}
                required
                pattern="[a-z0-9-]+"
                maxLength={80}
                value={cloneNewSlug}
                disabled={cloneBusy}
                placeholder="powlshaw-11"
                onChange={(e) => setCloneNewSlug(e.target.value)}
                className="font-[family-name:var(--font-mono)]"
              />

              <HairlineInput
                label={copy.titleLabel}
                required
                maxLength={160}
                value={cloneNewTitle}
                disabled={cloneBusy}
                onChange={(e) => setCloneNewTitle(e.target.value)}
              />

              <HairlineInput
                label={copy.editionNumberLabel}
                type="number"
                min={1}
                max={999}
                value={cloneEdition}
                disabled={cloneBusy}
                onChange={(e) => setCloneEdition(e.target.value)}
                className="font-[family-name:var(--font-mono)]"
              />

              <div className="sm:col-span-2 lg:col-span-4">
                <PaperButton type="submit" variant="primary" busy={cloneBusy}>
                  <Icon name="copy" size={14} />
                  <span>{copy.cloneAction}</span>
                </PaperButton>
              </div>
            </form>
          )}
        </div>

        <div className="space-y-5 border-t border-[var(--border-hair)] pt-6">
          <SectionRule eyebrow={copy.newEventHeading} spacingTop="none" />

          <StatusNotice variant="info">{copy.d73Notice}</StatusNotice>

          {createFeedback ? (
            <StatusNotice variant={createFeedback.variant}>{createFeedback.message}</StatusNotice>
          ) : null}

          <form onSubmit={(e) => void handleCreateEvent(e)} className="space-y-5">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <HairlineSelect
                label={copy.defaultTracksLabel}
                value={form.tracksPreset}
                disabled={createBusy}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    tracksPreset: e.target.value as CuratorTracksPreset,
                  }))
                }
              >
                <option value="tenth_literary">{copy.tracksPresetTenth}</option>
                <option value="legacy_dual">{copy.tracksPresetLegacy}</option>
                <option value="special_single">{copy.tracksPresetSpecial}</option>
              </HairlineSelect>

              <HairlineInput
                label={copy.slugLabel}
                required
                pattern="[a-z0-9-]+"
                maxLength={80}
                value={form.slug}
                disabled={createBusy}
                placeholder="powlshaw-10"
                onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                className="font-[family-name:var(--font-mono)]"
              />

              <HairlineInput
                label={copy.titleLabel}
                required
                maxLength={160}
                value={form.title}
                disabled={createBusy}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              />

              <HairlineSelect
                label={copy.categoryLabel}
                value={form.category}
                disabled={createBusy}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    category: e.target.value as EventCategory,
                  }))
                }
              >
                <option value="powlshaw_main">{copy.categoryMain}</option>
                <option value="special_event">{copy.categorySpecial}</option>
              </HairlineSelect>

              <HairlineInput
                label={copy.editionNumberLabel}
                type="number"
                min={1}
                max={999}
                value={form.editionNumber}
                disabled={createBusy}
                onChange={(e) => setForm((prev) => ({ ...prev, editionNumber: e.target.value }))}
                className="font-[family-name:var(--font-mono)]"
              />

              <HairlineInput
                label={copy.roundCodeLabel}
                maxLength={32}
                value={form.roundCode}
                disabled={createBusy}
                onChange={(e) => setForm((prev) => ({ ...prev, roundCode: e.target.value }))}
              />

              <HairlineInput
                label={copy.coverNumeralLabel}
                maxLength={8}
                value={form.coverNumeral}
                disabled={createBusy}
                onChange={(e) => setForm((prev) => ({ ...prev, coverNumeral: e.target.value }))}
              />

              <HairlineSelect
                label={copy.parentSlugLabel}
                value={form.parentEventSlug}
                disabled={createBusy}
                onChange={(e) => setForm((prev) => ({ ...prev, parentEventSlug: e.target.value }))}
              >
                <option value="">{copy.cloneNoneOption}</option>
                {dashboard.events.map((ev) => (
                  <option key={ev.id} value={ev.slug}>
                    {ev.title} ({ev.slug})
                  </option>
                ))}
              </HairlineSelect>

              <HairlineSelect
                label={copy.emblemLabel}
                value={form.emblemAssetKey}
                disabled={createBusy}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    emblemAssetKey: e.target.value as EventEmblemAssetKey | "",
                  }))
                }
              >
                <option value="">—</option>
                {TOWER_TONE_KEYS.map((tone) => (
                  <option key={tone} value={tone}>
                    {copy.emblemNames[tone]}
                  </option>
                ))}
              </HairlineSelect>

              <HairlineSelect
                label={copy.visibilityModeLabel}
                value={form.visibilityMode}
                disabled={createBusy}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    visibilityMode: e.target.value as EventVisibilityMode,
                  }))
                }
              >
                <option value="public_signed">{copy.visibilityPublicSigned}</option>
                <option value="stage_anonymous">{copy.visibilityStageAnonymous}</option>
              </HairlineSelect>

              <HairlineSelect
                label={copy.blindReleaseModeLabel}
                value={form.blindReleaseMode}
                disabled={createBusy}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    blindReleaseMode: e.target.value as EventBlindReleaseMode,
                  }))
                }
              >
                <option value="immediate">{copy.blindImmediate}</option>
                <option value="at_deadline">{copy.blindAtDeadline}</option>
              </HairlineSelect>

              <HairlineInput
                label={copy.writingDeadlineLabel}
                value={form.writingDeadlineAt}
                disabled={createBusy}
                error={deadlineErrors.writing}
                placeholder="2026-12-31T15:59:59.000Z"
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, writingDeadlineAt: e.target.value }))
                }
                className="font-[family-name:var(--font-mono)] text-[0.86rem]"
              />

              <HairlineInput
                label={copy.reviewDeadlineLabel}
                value={form.reviewDeadlineAt}
                disabled={createBusy}
                error={deadlineErrors.review}
                placeholder="2027-01-14T15:59:59.000Z"
                onChange={(e) => setForm((prev) => ({ ...prev, reviewDeadlineAt: e.target.value }))}
                className="font-[family-name:var(--font-mono)] text-[0.86rem]"
              />
            </div>

            <TalkThreadSelector
              value={form.talkSummaryThreadId}
              salonThreads={dashboard.salonThreads}
              disabled={createBusy}
              onChange={(talkSummaryThreadId) =>
                setForm((prev) => ({ ...prev, talkSummaryThreadId }))
              }
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 border border-[var(--border-hair)] px-3.5 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                <input
                  type="checkbox"
                  checked={form.allowOfflineKeywordsDisplay}
                  disabled={createBusy}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      allowOfflineKeywordsDisplay: e.target.checked,
                    }))
                  }
                />
                <span>{copy.allowOfflineKeywordsLabel}</span>
              </label>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 border border-[var(--border-hair)] px-3.5 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                <input
                  type="checkbox"
                  checked={form.enablePassTicket}
                  disabled={createBusy}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      enablePassTicket: e.target.checked,
                    }))
                  }
                />
                <span>{copy.enablePassTicketLabel}</span>
              </label>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 border border-[var(--border-hair)] px-3.5 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                <input
                  type="checkbox"
                  checked={form.requireSubmissionAudit}
                  disabled={createBusy}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      requireSubmissionAudit: e.target.checked,
                    }))
                  }
                />
                <span>{copy.requireSubmissionAuditLabel}</span>
              </label>
            </div>

            <HairlineTextarea
              label={copy.manifestoLabel}
              rows={5}
              maxLength={20000}
              value={form.manifestoMarkdown}
              disabled={createBusy}
              onChange={(e) => setForm((prev) => ({ ...prev, manifestoMarkdown: e.target.value }))}
            />

            <div>
              <ArictiaButton type="submit" tone="zone" disabled={createBusy}>
                <Icon name="plus" size={14} />
                <span>
                  {createBusy ? SITE_COPY.chrome.status.loadingDelayed : copy.createEventAction}
                </span>
              </ArictiaButton>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}

function CuratorDetailView({
  detail,
  salonThreads,
}: Readonly<{
  detail: CuratorEventDetailData;
  salonThreads: readonly { readonly id: string; readonly title: string }[];
}>) {
  const router = useRouter();
  const copy = P4_UI_COPY.curator;
  const { actor, event, allEventSlugs, submissions, blindConflictLocked } = detail;

  const [activeTab, setActiveTab] = useState<DetailTabKey>("config");
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const [form, setForm] = useState<EventFormState>(() => buildFormFromEvent(event));
  const [configBusy, setConfigBusy] = useState(false);
  const [deadlineErrors, setDeadlineErrors] = useState<{
    writing: string | null;
    review: string | null;
    reopenWriting: string | null;
  }>({ writing: null, review: null, reopenWriting: null });

  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [reopenWritingDeadline, setReopenWritingDeadline] = useState("");

  const [errataReason, setErrataReason] = useState("");
  const [errataSummary, setErrataSummary] = useState("");
  const [errataBusy, setErrataBusy] = useState(false);

  const isStarted = event.status !== "prep";
  const canAppendErrata =
    event.status === "archived" && actor.role === "admin" && !event.isEngagedConflict;
  const publicEventHref =
    event.category === "powlshaw_main"
      ? `/powlshaw/${encodeURIComponent(String(event.editionNumber ?? event.slug))}`
      : `/events/${encodeURIComponent(event.slug)}`;

  const handleSaveConfig = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (configBusy || blindConflictLocked) return;

    const writingIso = normalizeUtcIsoInput(form.writingDeadlineAt);
    const reviewIso = normalizeUtcIsoInput(form.reviewDeadlineAt);
    if (writingIso === "invalid" || reviewIso === "invalid") {
      setDeadlineErrors((prev) => ({
        ...prev,
        writing: writingIso === "invalid" ? P2_UI_COPY.auth.errorInvalidInput : null,
        review: reviewIso === "invalid" ? P2_UI_COPY.auth.errorInvalidInput : null,
      }));
      return;
    }

    setDeadlineErrors((prev) => ({ ...prev, writing: null, review: null }));
    setFeedback(null);
    setConfigBusy(true);

    const parsedEdition = form.editionNumber.trim()
      ? Number.parseInt(form.editionNumber.trim(), 10)
      : null;

    try {
      const result = await saveCuratorEventAction({
        mode: "update",
        expectedVersion: event.version,
        parentEventSlug: form.parentEventSlug.trim() || null,
        slug: event.slug,
        title: form.title.trim(),
        category: event.status === "prep" ? form.category : event.category,
        editionNumber:
          event.status === "prep"
            ? parsedEdition !== null && Number.isInteger(parsedEdition)
              ? parsedEdition
              : null
            : event.editionNumber,
        roundCode: form.roundCode.trim() || null,
        blindReleaseMode: event.status === "prep" ? form.blindReleaseMode : event.blindReleaseMode,
        requireSubmissionAudit: form.requireSubmissionAudit,
        enablePassTicket: form.enablePassTicket,
        capabilities: {
          visibilityMode: event.status === "prep" ? form.visibilityMode : event.visibilityMode,
          allowOfflineKeywordsDisplay: form.allowOfflineKeywordsDisplay,
          talkSummaryThreadId: form.talkSummaryThreadId.trim() || null,
        },
        manifestoMarkdown: form.manifestoMarkdown,
        writingDeadlineAt: writingIso,
        reviewDeadlineAt: reviewIso,
        emblemAssetKey: form.emblemAssetKey || null,
        coverNumeral: form.coverNumeral.trim() || null,
      });

      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }

      setFeedback({
        variant: "success",
        message: `${copy.saveEventAction} · v${result.data.version}`,
      });
      router.refresh();
    } catch {
      setFeedback({
        variant: "error",
        message: SITE_COPY.errors.unexpectedErrorDescription,
      });
    } finally {
      setConfigBusy(false);
    }
  };

  const handleAdvanceStatus = async (targetStatus: EventStatus, newWritingDeadlineRaw?: string) => {
    if (lifecycleBusy || blindConflictLocked) return;

    let normalizedDeadline: string | null = null;
    if (targetStatus === "writing" && event.status === "review") {
      const parsed = normalizeUtcIsoInput(newWritingDeadlineRaw ?? "");
      if (parsed === "invalid" || parsed === null) {
        setDeadlineErrors((prev) => ({
          ...prev,
          reopenWriting: P2_UI_COPY.auth.errorInvalidInput,
        }));
        return;
      }
      normalizedDeadline = parsed;
      setDeadlineErrors((prev) => ({ ...prev, reopenWriting: null }));
    }

    setFeedback(null);
    setLifecycleBusy(true);

    try {
      const result = await advanceCuratorEventAction({
        eventSlug: event.slug,
        targetStatus,
        expectedVersion: event.version,
        newWritingDeadlineAt: normalizedDeadline,
      });

      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }

      if (normalizedDeadline !== null) {
        setForm((prev) => ({ ...prev, writingDeadlineAt: normalizedDeadline }));
      }
      setReopenWritingDeadline("");
      setFeedback({
        variant: "success",
        message: `${formatEventStatusLabel(result.data.status)} · v${result.data.version}`,
      });
      router.refresh();
    } catch {
      setFeedback({
        variant: "error",
        message: SITE_COPY.errors.unexpectedErrorDescription,
      });
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleAppendErratum = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (errataBusy || !canAppendErrata) return;

    setFeedback(null);
    setErrataBusy(true);
    try {
      const result = await appendCuratorErratumAction({
        eventSlug: event.slug,
        expectedVersion: event.version,
        reason: errataReason.trim(),
        changesSummary: errataSummary.trim(),
      });
      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }

      setErrataReason("");
      setErrataSummary("");
      setFeedback({
        variant: "success",
        message: `${copy.errataAppendAction} · #${result.data.errataCount}`,
      });
      router.refresh();
    } catch {
      setFeedback({
        variant: "error",
        message: SITE_COPY.errors.unexpectedErrorDescription,
      });
    } finally {
      setErrataBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1040px] py-[var(--spacing-1)]">
      <RouteHeadingFocus targetId="desk-curator-detail-heading" />

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/desk/curator"
              className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[0.82rem] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
            >
              ← {SITE_COPY.desk.curator.title}
            </Link>
            <Link
              href="/desk"
              className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[0.82rem] font-medium text-[var(--ink-muted)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
            >
              {copy.backToDesk}
            </Link>
          </div>
          <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
            {copy.eyebrow}
          </p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
            <h1
              id="desk-curator-detail-heading"
              tabIndex={-1}
              className="m-0 font-[family-name:var(--font-display-serif)] text-[1.75rem] font-normal tracking-[0.03em] text-[var(--ink-primary)] focus:outline-none"
            >
              {event.title}
            </h1>
            <span className="font-[family-name:var(--font-mono)] text-[0.85rem] text-[var(--ink-muted)]">
              {event.slug}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
          <span className="border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-primary)]">
            {formatEventStatusLabel(event.status)}
          </span>
          <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
            v{event.version}
          </span>
          <Link
            href={publicEventHref}
            className="inline-flex min-h-[44px] items-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-3 py-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
          >
            <span>{SITE_COPY.pages.home.enterDirectoryLink} ↗</span>
          </Link>
        </div>
      </div>

      {blindConflictLocked || event.isEngagedConflict ? (
        <StatusNotice variant="error" className="mb-6">
          {SITE_COPY.desk.curator.conflictOfInterestBanner}
        </StatusNotice>
      ) : null}

      <section className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8">
        <div
          role="tablist"
          aria-label={event.title}
          className="mb-6 flex flex-wrap gap-1 border-b border-[var(--border-hair)]"
        >
          <IndexTab
            active={activeTab === "config"}
            onClick={() => {
              setActiveTab("config");
              setFeedback(null);
            }}
          >
            {copy.editEventHeading}
          </IndexTab>
          <IndexTab
            active={activeTab === "advancement"}
            count={submissions.length}
            onClick={() => {
              setActiveTab("advancement");
              setFeedback(null);
            }}
          >
            {copy.tabAdvancement}
          </IndexTab>
          <IndexTab
            active={activeTab === "workbook"}
            onClick={() => {
              setActiveTab("workbook");
              setFeedback(null);
            }}
          >
            {copy.tabWorkbook}
          </IndexTab>
        </div>

        {feedback ? (
          <StatusNotice variant={feedback.variant} className="mb-6">
            {feedback.message}
          </StatusNotice>
        ) : null}

        {activeTab === "config" ? (
          <div role="tabpanel" aria-label={copy.editEventHeading} className="space-y-8">
            <div className="space-y-4">
              <SectionRule eyebrow={copy.lifecycleHeading} spacingTop="none" />

              <div className="flex flex-wrap items-center gap-3 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-4">
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  {formatEventStatusLabel(event.status)}
                </span>
                <span className="text-[var(--ink-muted)]">·</span>
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  {formatSiteCopy(P4_UI_COPY.events.volumeMetaTemplate, {
                    works: event.submissionCount,
                    reviews: event.reviewCount,
                  })}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {event.tracks.map((track) => (
                    <span
                      key={track.id}
                      className="inline-flex items-center gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-2 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]"
                    >
                      <span>{track.name}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-4">
                {event.status === "prep" ? (
                  <ArictiaButton
                    type="button"
                    tone="zone"
                    disabled={blindConflictLocked || lifecycleBusy}
                    onClick={() => void handleAdvanceStatus("writing")}
                  >
                    <span>{copy.advanceToWriting}</span>
                  </ArictiaButton>
                ) : null}

                {event.status === "writing" ? (
                  <>
                    <ArictiaButton
                      type="button"
                      tone="zone"
                      disabled={blindConflictLocked || lifecycleBusy}
                      onClick={() => void handleAdvanceStatus("review")}
                    >
                      <span>{copy.advanceToReview}</span>
                    </ArictiaButton>
                    <PaperButton
                      variant="secondary"
                      busy={lifecycleBusy}
                      disabled={blindConflictLocked || lifecycleBusy || event.submissionCount > 0}
                      onClick={() => void handleAdvanceStatus("prep")}
                    >
                      {copy.rollbackToPrep}
                    </PaperButton>
                  </>
                ) : null}

                {event.status === "review" ? (
                  <div className="flex w-full flex-col gap-4 border border-[var(--border-hair)] p-4">
                    <div className="flex flex-wrap items-end gap-4">
                      <HairlineInput
                        label={copy.newWritingDeadlineLabel}
                        value={reopenWritingDeadline}
                        disabled={blindConflictLocked || lifecycleBusy}
                        error={deadlineErrors.reopenWriting}
                        placeholder="2027-01-10T15:59:59.000Z"
                        onChange={(e) => setReopenWritingDeadline(e.target.value)}
                        containerClassName="min-w-[260px] flex-1"
                        className="font-[family-name:var(--font-mono)] text-[0.86rem]"
                      />
                      <PaperButton
                        variant="secondary"
                        busy={lifecycleBusy}
                        disabled={blindConflictLocked}
                        onClick={() => void handleAdvanceStatus("writing", reopenWritingDeadline)}
                      >
                        {copy.reopenWritingAction}
                      </PaperButton>
                    </div>

                    <div className="border-t border-[var(--border-hair)] pt-3">
                      <DangerConfirmAction
                        label={SITE_COPY.desk.curator.confirmRevealDanger}
                        confirmTitle={copy.advanceToTalkReveal}
                        confirmDescription={copy.advanceToTalkConfirmDesc}
                        confirmActionLabel={copy.advanceToTalkReveal}
                        disabled={blindConflictLocked || lifecycleBusy}
                        onConfirm={() => handleAdvanceStatus("talk")}
                      />
                    </div>
                  </div>
                ) : null}

                {event.status === "talk" ? (
                  <PaperButton
                    variant="primary"
                    busy={lifecycleBusy}
                    disabled={blindConflictLocked}
                    onClick={() => void handleAdvanceStatus("archived")}
                  >
                    <Icon name="archive" size={14} />
                    <span>{copy.advanceToArchived}</span>
                  </PaperButton>
                ) : null}
              </div>

              {event.errata.length > 0 ? (
                <div className="space-y-2 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-4">
                  <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                    {SITE_COPY.pages.events.errataSectionTitle}
                  </p>
                  <ul className="m-0 list-none space-y-2 p-0">
                    {event.errata.map((entry, idx) => (
                      <li
                        key={idx}
                        className="border-l-2 border-[var(--border-control)] pl-3 font-[family-name:var(--font-body-serif)] text-[0.9rem] text-[var(--ink-secondary)]"
                      >
                        <strong className="font-medium text-[var(--ink-primary)]">
                          {entry.reason}
                        </strong>
                        {" — "}
                        <span>{entry.changesSummary}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {canAppendErrata ? (
                <form
                  onSubmit={(e) => void handleAppendErratum(e)}
                  className="space-y-4 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-5"
                >
                  <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                    {copy.errataHeading}
                  </p>
                  <HairlineInput
                    label={P4_UI_COPY.events.errataReasonLabel}
                    required
                    minLength={2}
                    maxLength={500}
                    value={errataReason}
                    disabled={errataBusy}
                    placeholder={copy.errataReasonPlaceholder}
                    onChange={(e) => setErrataReason(e.target.value)}
                  />
                  <HairlineTextarea
                    label={P4_UI_COPY.events.errataChangesLabel}
                    required
                    minLength={2}
                    maxLength={1000}
                    rows={3}
                    value={errataSummary}
                    disabled={errataBusy}
                    placeholder={copy.errataSummaryPlaceholder}
                    onChange={(e) => setErrataSummary(e.target.value)}
                  />
                  <PaperButton type="submit" variant="primary" busy={errataBusy}>
                    <Icon name="history" size={14} />
                    <span>{copy.errataAppendAction}</span>
                  </PaperButton>
                </form>
              ) : null}
            </div>

            <div className="space-y-5 border-t border-[var(--border-hair)] pt-6">
              <SectionRule eyebrow={copy.editEventHeading} spacingTop="none" />

              <StatusNotice variant="info">{copy.d73Notice}</StatusNotice>

              <form onSubmit={(e) => void handleSaveConfig(e)} className="space-y-5">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  <HairlineInput
                    label={copy.slugLabel}
                    value={form.slug}
                    disabled
                    className="font-[family-name:var(--font-mono)]"
                  />

                  <HairlineInput
                    label={copy.titleLabel}
                    required
                    maxLength={160}
                    value={form.title}
                    disabled={blindConflictLocked || configBusy}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  />

                  <HairlineSelect
                    label={copy.categoryLabel}
                    value={form.category}
                    disabled={blindConflictLocked || configBusy || isStarted}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        category: e.target.value as EventCategory,
                      }))
                    }
                  >
                    <option value="powlshaw_main">{copy.categoryMain}</option>
                    <option value="special_event">{copy.categorySpecial}</option>
                  </HairlineSelect>

                  <HairlineInput
                    label={copy.editionNumberLabel}
                    type="number"
                    min={1}
                    max={999}
                    value={form.editionNumber}
                    disabled={blindConflictLocked || configBusy || isStarted}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, editionNumber: e.target.value }))
                    }
                    className="font-[family-name:var(--font-mono)]"
                  />

                  <HairlineInput
                    label={copy.roundCodeLabel}
                    maxLength={32}
                    value={form.roundCode}
                    disabled={blindConflictLocked || configBusy}
                    onChange={(e) => setForm((prev) => ({ ...prev, roundCode: e.target.value }))}
                  />

                  <HairlineInput
                    label={copy.coverNumeralLabel}
                    maxLength={8}
                    value={form.coverNumeral}
                    disabled={blindConflictLocked || configBusy}
                    onChange={(e) => setForm((prev) => ({ ...prev, coverNumeral: e.target.value }))}
                  />

                  <HairlineSelect
                    label={copy.parentSlugLabel}
                    value={form.parentEventSlug}
                    disabled={blindConflictLocked || configBusy}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, parentEventSlug: e.target.value }))
                    }
                  >
                    <option value="">{copy.cloneNoneOption}</option>
                    {allEventSlugs
                      .filter((item) => item.slug !== event.slug)
                      .map((item) => (
                        <option key={item.slug} value={item.slug}>
                          {item.title} ({item.slug})
                        </option>
                      ))}
                  </HairlineSelect>

                  <HairlineSelect
                    label={copy.emblemLabel}
                    value={form.emblemAssetKey}
                    disabled={blindConflictLocked || configBusy}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        emblemAssetKey: e.target.value as EventEmblemAssetKey | "",
                      }))
                    }
                  >
                    <option value="">—</option>
                    {TOWER_TONE_KEYS.map((tone) => (
                      <option key={tone} value={tone}>
                        {copy.emblemNames[tone]}
                      </option>
                    ))}
                  </HairlineSelect>

                  <HairlineSelect
                    label={copy.visibilityModeLabel}
                    value={form.visibilityMode}
                    disabled={blindConflictLocked || configBusy || isStarted}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        visibilityMode: e.target.value as EventVisibilityMode,
                      }))
                    }
                  >
                    <option value="public_signed">{copy.visibilityPublicSigned}</option>
                    <option value="stage_anonymous">{copy.visibilityStageAnonymous}</option>
                  </HairlineSelect>

                  <HairlineSelect
                    label={copy.blindReleaseModeLabel}
                    value={form.blindReleaseMode}
                    disabled={blindConflictLocked || configBusy || isStarted}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        blindReleaseMode: e.target.value as EventBlindReleaseMode,
                      }))
                    }
                  >
                    <option value="immediate">{copy.blindImmediate}</option>
                    <option value="at_deadline">{copy.blindAtDeadline}</option>
                  </HairlineSelect>

                  <HairlineInput
                    label={copy.writingDeadlineLabel}
                    value={form.writingDeadlineAt}
                    disabled={blindConflictLocked || configBusy}
                    error={deadlineErrors.writing}
                    placeholder="2026-12-31T15:59:59.000Z"
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, writingDeadlineAt: e.target.value }))
                    }
                    className="font-[family-name:var(--font-mono)] text-[0.86rem]"
                  />

                  <HairlineInput
                    label={copy.reviewDeadlineLabel}
                    value={form.reviewDeadlineAt}
                    disabled={blindConflictLocked || configBusy}
                    error={deadlineErrors.review}
                    placeholder="2027-01-14T15:59:59.000Z"
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, reviewDeadlineAt: e.target.value }))
                    }
                    className="font-[family-name:var(--font-mono)] text-[0.86rem]"
                  />
                </div>

                <TalkThreadSelector
                  value={form.talkSummaryThreadId}
                  salonThreads={salonThreads}
                  disabled={blindConflictLocked || configBusy}
                  onChange={(talkSummaryThreadId) =>
                    setForm((prev) => ({ ...prev, talkSummaryThreadId }))
                  }
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 border border-[var(--border-hair)] px-3.5 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                    <input
                      type="checkbox"
                      checked={form.allowOfflineKeywordsDisplay}
                      disabled={blindConflictLocked || configBusy}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          allowOfflineKeywordsDisplay: e.target.checked,
                        }))
                      }
                    />
                    <span>{copy.allowOfflineKeywordsLabel}</span>
                  </label>

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 border border-[var(--border-hair)] px-3.5 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                    <input
                      type="checkbox"
                      checked={form.enablePassTicket}
                      disabled={blindConflictLocked || configBusy}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          enablePassTicket: e.target.checked,
                        }))
                      }
                    />
                    <span>{copy.enablePassTicketLabel}</span>
                  </label>

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 border border-[var(--border-hair)] px-3.5 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                    <input
                      type="checkbox"
                      checked={form.requireSubmissionAudit}
                      disabled={blindConflictLocked || configBusy}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          requireSubmissionAudit: e.target.checked,
                        }))
                      }
                    />
                    <span>{copy.requireSubmissionAuditLabel}</span>
                  </label>
                </div>

                <HairlineTextarea
                  label={copy.manifestoLabel}
                  rows={6}
                  maxLength={20000}
                  value={form.manifestoMarkdown}
                  disabled={blindConflictLocked || configBusy}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, manifestoMarkdown: e.target.value }))
                  }
                />

                <div>
                  <ArictiaButton
                    type="submit"
                    tone="zone"
                    disabled={blindConflictLocked || configBusy}
                  >
                    <span>
                      {configBusy ? SITE_COPY.chrome.status.loadingDelayed : copy.saveEventAction}
                    </span>
                  </ArictiaButton>
                </div>
              </form>
            </div>
          </div>
        ) : null}

        {activeTab === "advancement" ? (
          <div role="tabpanel" aria-label={copy.tabAdvancement}>
            <CuratorAdvancementPanel
              eventSlug={event.slug}
              submissions={submissions}
              blindConflictLocked={blindConflictLocked}
            />
          </div>
        ) : null}

        {activeTab === "workbook" ? (
          <div role="tabpanel" aria-label={copy.tabWorkbook}>
            <CuratorXlsxImportModal
              eventSlug={event.slug}
              blindConflictLocked={blindConflictLocked}
              onImported={() => router.refresh()}
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}

export function CuratorConsoleClient({
  mode,
  dashboard,
  detail,
  salonThreads = [],
}: Readonly<CuratorConsoleClientProps>) {
  const isDetail = mode === "detail" || (mode !== "dashboard" && detail !== undefined);
  if (isDetail && detail) {
    return <CuratorDetailView detail={detail} salonThreads={salonThreads} />;
  }
  if (dashboard) {
    return <CuratorDashboardView dashboard={dashboard} />;
  }
  return <EmptyState message={P4_UI_COPY.events.emptyMainEvents} />;
}
