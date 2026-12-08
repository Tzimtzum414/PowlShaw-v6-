"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArictiaButton,
  EmptyState,
  Hairline,
  HairlineInput,
  HairlineTextarea,
  Icon,
  PaperButton,
  SectionRule,
  Stamp,
  StatusNotice,
} from "@/components/primitives";
import { searchClaimableAuthorsAction } from "@/app/(editorial)/desk/claims/actions";
import type { ClaimableAuthor, OwnPenNameClaim } from "@/server/auth/claims";
import { formatSiteCopy, P2_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface ClaimsFormClientProps {
  readonly initialClaims: readonly OwnPenNameClaim[];
}

function claimStatusLabel(status: OwnPenNameClaim["status"]): string {
  switch (status) {
    case "approved":
      return P2_UI_COPY.desk.claimStatusApproved;
    case "rejected":
      return P2_UI_COPY.desk.claimStatusRejected;
    case "pending":
      return P2_UI_COPY.desk.claimStatusPending;
  }
}

function mapSubmitClaimError(
  code: string | undefined,
  retryAfterSeconds: number | null | undefined,
): string {
  switch (code) {
    case "claim_exists":
      return P2_UI_COPY.desk.claimErrorDuplicate;
    case "author_already_claimed":
      return P2_UI_COPY.desk.claimErrorAlreadyClaimed;
    case "author_not_claimable":
    case "not_found":
      return P2_UI_COPY.desk.claimErrorNotClaimable;
    case "invalid_target":
      return P2_UI_COPY.desk.claimErrorInvalidTarget;
    case "unauthorized":
      return SITE_COPY.errors.unauthorized;
    case "rate_limited":
      if (
        typeof retryAfterSeconds === "number" &&
        Number.isFinite(retryAfterSeconds) &&
        retryAfterSeconds > 0
      ) {
        return formatSiteCopy(P2_UI_COPY.auth.errorRetryAfterTemplate, {
          seconds: Math.ceil(retryAfterSeconds),
        });
      }
      return SITE_COPY.errors.rateLimited;
    case "invalid_input":
    case "invalid_json":
      return P2_UI_COPY.auth.errorInvalidInput;
    default:
      return SITE_COPY.errors.unexpectedErrorDescription;
  }
}

export function ClaimsFormClient({ initialClaims }: Readonly<ClaimsFormClientProps>) {
  const router = useRouter();

  const [claims, setClaims] = useState<readonly OwnPenNameClaim[]>(initialClaims);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<readonly ClaimableAuthor[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [authorSlug, setAuthorSlug] = useState("");
  const [targetWorkSlugsText, setTargetWorkSlugsText] = useState("");
  const [strictlyIsolated, setStrictlyIsolated] = useState(false);
  const [proofNote, setProofNote] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSearch(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (searching) return;

    setSearchError(null);
    setSearching(true);
    try {
      const result = await searchClaimableAuthorsAction(searchQuery);
      if (!result.ok) {
        setSearchError(
          result.error === "unauthorized"
            ? SITE_COPY.errors.unauthorized
            : SITE_COPY.errors.unexpectedErrorDescription,
        );
        return;
      }
      setSearchResults(result.authors);
      setHasSearched(true);
    } catch {
      setSearchError(P2_UI_COPY.auth.errorNetwork);
    } finally {
      setSearching(false);
    }
  }

  async function refreshOwnClaims(): Promise<void> {
    const res = await fetch("/api/desk/claims", { cache: "no-store" });
    if (!res.ok) return;
    const payload = (await res.json().catch(() => null)) as {
      readonly claims?: readonly OwnPenNameClaim[];
    } | null;
    if (payload && Array.isArray(payload.claims)) {
      setClaims(payload.claims);
    }
  }

  async function handleSubmitClaim(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (submitting) return;

    setSubmitSuccess(null);
    setSubmitError(null);

    const normalizedSlug = authorSlug.trim();
    const normalizedProof = proofNote.trim();
    if (normalizedSlug.length === 0 || normalizedProof.length === 0) {
      setSubmitError(P2_UI_COPY.auth.errorInvalidInput);
      return;
    }

    const targetWorkSlugs = targetWorkSlugsText
      .split(/[,，\s]+/u)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    setSubmitting(true);
    try {
      const res = await fetch("/api/desk/claims", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          authorSlug: normalizedSlug,
          targetWorkSlugs,
          requestedLinkVisibility: strictlyIsolated ? "strictly_isolated" : "public_grouped",
          proofNote: normalizedProof,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        readonly claimId?: string;
        readonly authorSlug?: string;
        readonly error?: string;
        readonly retryAfterSeconds?: number | null;
      };

      if (!res.ok || !payload.claimId) {
        setSubmitError(mapSubmitClaimError(payload.error, payload.retryAfterSeconds));
        return;
      }

      setSubmitSuccess(P2_UI_COPY.desk.claimSuccessNotice);
      setProofNote("");
      setTargetWorkSlugsText("");
      await refreshOwnClaims();
      router.refresh();
    } catch {
      setSubmitError(P2_UI_COPY.auth.errorNetwork);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[840px]">
      <article className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8">
        {/* 1. 刊头 */}
        <header>
          <Link
            href="/desk"
            className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--ink-secondary)] underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            {P2_UI_COPY.studio.backToDesk}
          </Link>

          <p className="m-0 mt-2 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--accent-vermilion-ink)]">
            {SITE_COPY.desk.eyebrow}
          </p>
          <h1
            id="desk-claims-heading"
            tabIndex={-1}
            className="m-0 mt-1.5 font-[family-name:var(--font-display-serif)] text-[clamp(1.55rem,2.5vw,2rem)] leading-[1.3] font-normal tracking-[0.03em] text-[var(--ink-primary)] outline-none"
          >
            {SITE_COPY.desk.claims.title}
          </h1>
          <p className="m-0 mt-2.5 max-w-[42rem] font-[family-name:var(--font-body-serif)] text-[0.98rem] leading-[1.82] text-[var(--ink-secondary)]">
            {SITE_COPY.desk.claims.lead}
          </p>
        </header>

        {/* 2. 检索未认领历史笔名 */}
        <section aria-labelledby="claims-search-heading">
          <SectionRule eyebrow={P2_UI_COPY.desk.claimsSearchButton} />
          <h2 id="claims-search-heading" className="sr-only">
            {P2_UI_COPY.desk.claimsSearchButton}
          </h2>

          <form
            onSubmit={(e) => void handleSearch(e)}
            className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <HairlineInput
              label={SITE_COPY.desk.navHistoricalClaims}
              hint={P2_UI_COPY.desk.claimsSearchPrompt}
              placeholder={SITE_COPY.desk.claims.searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              containerClassName="flex-1"
            />
            <PaperButton type="submit" variant="primary" busy={searching}>
              <span className="inline-flex items-center gap-1.5">
                <Icon name="search" size={14} />
                <span>{P2_UI_COPY.desk.claimsSearchButton}</span>
              </span>
            </PaperButton>
          </form>

          {searchError ? (
            <StatusNotice variant="error" className="mt-4">
              {searchError}
            </StatusNotice>
          ) : null}

          {hasSearched && !searchError ? (
            searchResults.length === 0 ? (
              <StatusNotice variant="info" className="mt-4">
                {P2_UI_COPY.desk.claimsSearchEmpty}
              </StatusNotice>
            ) : (
              <div className="mt-4">
                <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  {P2_UI_COPY.desk.claimsSelectAuthorLabel}
                </p>
                <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                  {searchResults.map((candidate) => {
                    const selected = authorSlug.trim() === candidate.slug;
                    return (
                      <li key={candidate.slug}>
                        <button
                          type="button"
                          onClick={() => setAuthorSlug(candidate.slug)}
                          aria-pressed={selected}
                          className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 border px-3.5 py-2 transition-colors duration-[120ms] ease-[var(--ease-editorial)] ${
                            selected
                              ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-sheet)]"
                              : "border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
                          }`}
                        >
                          <span className="font-[family-name:var(--font-display-serif)] text-[0.96rem]">
                            {candidate.displayName}
                          </span>
                          <span
                            className={`font-[family-name:var(--font-mono)] text-[12px] ${
                              selected ? "text-[var(--bg-sheet)]" : "text-[var(--ink-muted)]"
                            }`}
                          >
                            {candidate.slug}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )
          ) : null}
        </section>

        {/* 3. 提交认领申请 */}
        <section aria-labelledby="claims-form-heading">
          <SectionRule eyebrow={SITE_COPY.desk.claims.submitClaimAction} />
          <h2 id="claims-form-heading" className="sr-only">
            {SITE_COPY.desk.claims.submitClaimAction}
          </h2>

          <form onSubmit={(e) => void handleSubmitClaim(e)} className="mt-5 space-y-5" noValidate>
            {submitSuccess ? <StatusNotice variant="success">{submitSuccess}</StatusNotice> : null}
            {submitError ? <StatusNotice variant="error">{submitError}</StatusNotice> : null}

            <HairlineInput
              label={P2_UI_COPY.desk.claimsSelectAuthorLabel}
              hint={P2_UI_COPY.auth.authorSlugHint}
              required
              maxLength={64}
              value={authorSlug}
              onChange={(e) => setAuthorSlug(e.target.value)}
              className="font-[family-name:var(--font-mono)] text-[0.92rem]"
            />

            <HairlineInput
              label={P2_UI_COPY.desk.claimsTargetWorksLabel}
              hint={P2_UI_COPY.desk.claimsTargetWorksHint}
              value={targetWorkSlugsText}
              onChange={(e) => setTargetWorkSlugsText(e.target.value)}
              className="font-[family-name:var(--font-mono)] text-[0.9rem]"
            />

            <label className="flex min-h-[44px] cursor-pointer items-start gap-3 py-1">
              <input
                type="checkbox"
                checked={strictlyIsolated}
                onChange={(e) => setStrictlyIsolated(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent-vermilion)]"
              />
              <span className="font-[family-name:var(--font-ui)] text-[13px] leading-[1.6] font-medium text-[var(--ink-primary)]">
                {SITE_COPY.desk.claims.isolateOnApproveLabel}
              </span>
            </label>

            <HairlineTextarea
              label={SITE_COPY.desk.claims.proofNoteLabel}
              placeholder={P2_UI_COPY.desk.claimsProofPlaceholder}
              required
              maxLength={2000}
              rows={4}
              value={proofNote}
              onChange={(e) => setProofNote(e.target.value)}
            />

            <div className="pt-1">
              <ArictiaButton type="submit" disabled={submitting}>
                {submitting
                  ? SITE_COPY.chrome.status.loadingDelayed
                  : SITE_COPY.desk.claims.submitClaimAction}
              </ArictiaButton>
            </div>
          </form>
        </section>

        {/* 4. 我的认领申请记录 */}
        <section aria-labelledby="claims-history-heading">
          <SectionRule
            eyebrow={P2_UI_COPY.desk.claimsHistoryHeading}
            trailing={
              claims.length > 0 ? (
                <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                  {claims.length}
                </span>
              ) : undefined
            }
          />
          <h2 id="claims-history-heading" className="sr-only">
            {P2_UI_COPY.desk.claimsHistoryHeading}
          </h2>

          {claims.length === 0 ? (
            <div className="mt-5">
              <EmptyState message={P2_UI_COPY.desk.claimsHistoryEmpty} showWatermark={false} />
            </div>
          ) : (
            <ul className="m-0 mt-3 list-none p-0">
              {claims.map((claim, index) => (
                <li key={claim.claimId}>
                  <div className="py-3.5">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span className="font-[family-name:var(--font-display-serif)] text-[1.02rem] text-[var(--ink-primary)]">
                          {claim.authorDisplayName}
                        </span>
                        <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                          {claim.authorSlug}
                        </span>
                        <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                          {claim.requestedLinkVisibility === "strictly_isolated"
                            ? P2_UI_COPY.desk.linkStrictlyIsolated
                            : P2_UI_COPY.desk.linkPublicGrouped}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <Stamp variant={claim.status === "rejected" ? "vermilion-ink" : "ink"}>
                          {claimStatusLabel(claim.status)}
                        </Stamp>
                        <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                          {claim.createdAt.slice(0, 10)}
                        </span>
                      </div>
                    </div>

                    {claim.proofNote ? (
                      <p className="m-0 mt-2 font-[family-name:var(--font-body-serif)] text-[0.92rem] leading-[1.7] text-[var(--ink-secondary)]">
                        {claim.proofNote}
                      </p>
                    ) : null}
                  </div>
                  {index < claims.length - 1 ? <Hairline tier="l3" /> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </article>
    </div>
  );
}
