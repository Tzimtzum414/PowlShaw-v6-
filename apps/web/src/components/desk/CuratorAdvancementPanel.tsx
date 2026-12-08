"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CuratorSubmissionRow } from "@/app/(editorial)/desk/curator/_data";
import { confirmSubmissionAdvancementAction } from "@/app/(editorial)/desk/curator/actions";
import {
  EmptyState,
  HairlineInput,
  HairlineSelect,
  Icon,
  PaperButton,
  SectionRule,
  StatusNotice,
} from "@/components/primitives";
import { P4_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface CuratorAdvancementPanelProps {
  readonly eventSlug: string;
  readonly submissions: readonly CuratorSubmissionRow[];
  readonly blindConflictLocked: boolean;
}

type AdvancementStatus = CuratorSubmissionRow["advancementStatus"];

interface AdvancementDraft {
  readonly status: AdvancementStatus;
  readonly label: string;
}

interface FeedbackState {
  readonly variant: "success" | "error" | "info";
  readonly message: string;
}

export function CuratorAdvancementPanel({
  eventSlug,
  submissions,
  blindConflictLocked,
}: Readonly<CuratorAdvancementPanelProps>) {
  const router = useRouter();
  const [draftOverrides, setDraftOverrides] = useState<Record<string, Partial<AdvancementDraft>>>(
    {},
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const copy = P4_UI_COPY.curator;

  const getDraft = (row: CuratorSubmissionRow): AdvancementDraft => {
    const override = draftOverrides[row.submissionId];
    return {
      status: override?.status ?? row.advancementStatus,
      label: override?.label ?? row.manualResultLabel,
    };
  };

  const updateDraft = (submissionId: string, patch: Partial<AdvancementDraft>) => {
    setDraftOverrides((prev) => ({
      ...prev,
      [submissionId]: {
        ...prev[submissionId],
        ...patch,
      },
    }));
    if (savedId === submissionId) {
      setSavedId(null);
    }
  };

  const handleSaveRow = async (row: CuratorSubmissionRow) => {
    if (blindConflictLocked || busyId !== null) return;
    const draft = getDraft(row);

    setBusyId(row.submissionId);
    setSavedId(null);
    setFeedback(null);

    try {
      const result = await confirmSubmissionAdvancementAction({
        eventSlug,
        submissionId: row.submissionId,
        advancementStatus: draft.status,
        manualResultLabel: draft.label,
      });

      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }

      setDraftOverrides((prev) => {
        const next = { ...prev };
        delete next[row.submissionId];
        return next;
      });
      setSavedId(row.submissionId);
      setFeedback({
        variant: "success",
        message: `${copy.advancementSavedNotice}（${row.workTitle}）`,
      });
      router.refresh();
    } catch {
      setFeedback({
        variant: "error",
        message: SITE_COPY.errors.unexpectedErrorDescription,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <SectionRule eyebrow={SITE_COPY.desk.curator.confirmAdvancementTitle} spacingTop="none" />

      <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-[1.6] text-[var(--ink-secondary)]">
        {copy.advancementHeading}
      </p>

      {blindConflictLocked ? (
        <StatusNotice variant="error">
          {SITE_COPY.desk.curator.conflictOfInterestBanner}
        </StatusNotice>
      ) : null}

      {feedback ? <StatusNotice variant={feedback.variant}>{feedback.message}</StatusNotice> : null}

      {submissions.length === 0 ? (
        <EmptyState message={SITE_COPY.empty.eventTrackSubmissions} />
      ) : (
        <div className="overflow-x-auto border border-[var(--border-hair)] bg-[var(--bg-sheet)]">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-hair)] bg-[var(--bg-whisper)] font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                <th className="px-3.5 py-3 font-medium">{copy.advancementColWork}</th>
                <th className="px-3.5 py-3 font-medium">{copy.advancementColTrack}</th>
                <th className="px-3.5 py-3 font-medium">{copy.advancementColVotes}</th>
                <th className="px-3.5 py-3 font-medium">{copy.advancementColReviews}</th>
                <th className="px-3.5 py-3 font-medium">{copy.advancementColStatus}</th>
                <th className="px-3.5 py-3 font-medium">{copy.advancementColLabel}</th>
                <th className="px-3.5 py-3 font-medium text-right">{copy.advancementColAction}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hair)]">
              {submissions.map((row) => {
                const draft = getDraft(row);
                const isSaving = busyId === row.submissionId;
                const isJustSaved = savedId === row.submissionId;
                const isDirty =
                  draft.status !== row.advancementStatus || draft.label !== row.manualResultLabel;

                return (
                  <tr key={row.submissionId} className="align-top">
                    <td className="px-3.5 py-3.5">
                      <div className="space-y-1">
                        <Link
                          href={`/works/${row.workSlug}`}
                          className="font-[family-name:var(--font-body-serif)] text-[0.95rem] font-normal text-[var(--ink-primary)] no-underline underline-offset-[0.2em] hover:underline"
                        >
                          {row.workTitle}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                          <span>{row.authorDisplay}</span>
                          <span className="font-[family-name:var(--font-mono)] text-[11px]">
                            {row.workSlug}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 whitespace-nowrap">
                      <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium whitespace-nowrap text-[var(--ink-secondary)]">
                        {row.trackName}
                      </span>
                    </td>

                    <td className="px-3.5 py-3.5 font-[family-name:var(--font-mono)] text-[0.82rem] whitespace-nowrap tabular-nums text-[var(--ink-primary)]">
                      <span>{SITE_COPY.chrome.status.successPrefix} </span>
                      <span>{row.passVotes}</span>
                      <span className="mx-1 text-[var(--ink-muted)]">/</span>
                      <span>{SITE_COPY.chrome.status.dangerPrefix} </span>
                      <span>{row.failVotes}</span>
                      <span className="mx-1 text-[var(--ink-muted)]">/</span>
                      <span>— </span>
                      <span>{row.abstainVotes}</span>
                    </td>

                    <td className="px-3.5 py-3.5 font-[family-name:var(--font-mono)] text-[0.82rem] whitespace-nowrap tabular-nums text-[var(--ink-secondary)]">
                      {row.reviewCount} / {row.longReviewCount}
                    </td>

                    <td className="px-3.5 py-2.5 min-w-[190px]">
                      <HairlineSelect
                        label={copy.advancementColStatus}
                        aria-label={`${row.workTitle} ${copy.advancementColStatus}`}
                        disabled={blindConflictLocked || isSaving}
                        value={draft.status}
                        onChange={(e) =>
                          updateDraft(row.submissionId, {
                            status: e.target.value as AdvancementStatus,
                          })
                        }
                        className="text-[12px] font-medium"
                        containerClassName="[&>label]:sr-only"
                      >
                        <option value="none">{copy.advancementStatusNone}</option>
                        <option value="passed">{copy.advancementStatusPassed}</option>
                        <option value="finalist">{copy.advancementStatusFinalist}</option>
                        <option value="loss_once">{copy.advancementStatusLossOnce}</option>
                        <option value="eliminated">{copy.advancementStatusEliminated}</option>
                      </HairlineSelect>
                    </td>

                    <td className="px-3.5 py-2.5 min-w-[170px]">
                      <HairlineInput
                        label={copy.advancementColLabel}
                        aria-label={`${row.workTitle} ${copy.advancementColLabel}`}
                        maxLength={80}
                        disabled={blindConflictLocked || isSaving}
                        value={draft.label}
                        placeholder="—"
                        onChange={(e) =>
                          updateDraft(row.submissionId, {
                            label: e.target.value,
                          })
                        }
                        className="text-[0.86rem]"
                        containerClassName="[&>label]:sr-only"
                      />
                    </td>

                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <PaperButton
                        variant={isDirty ? "primary" : "secondary"}
                        busy={isSaving}
                        disabled={blindConflictLocked || (busyId !== null && !isSaving)}
                        onClick={() => void handleSaveRow(row)}
                        className="whitespace-nowrap"
                      >
                        {isJustSaved ? <Icon name="check" size={14} /> : null}
                        <span className="whitespace-nowrap">{copy.advancementColAction}</span>
                      </PaperButton>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
