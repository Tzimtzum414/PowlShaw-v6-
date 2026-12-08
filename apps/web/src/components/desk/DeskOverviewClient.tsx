"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { WorkVisibility } from "@powlshaw/contracts";
import {
  ArictiaButton,
  DangerConfirmAction,
  EmptyState,
  Hairline,
  HairlineInput,
  Icon,
  PaperButton,
  SectionRule,
  Stamp,
  StatusNotice,
} from "@/components/primitives";
import { AskboxManageDrawer } from "@/components/askbox/AskboxManageDrawer";
import type { DeskOverviewData, DeskWorkSummary } from "@/app/(editorial)/desk/_data";
import { formatSiteCopy, P2_UI_COPY, P4_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface DeskOverviewClientProps {
  readonly initialData: DeskOverviewData;
}

type VisibilityFilter = "all" | WorkVisibility;

function roleLabel(role: DeskOverviewData["actor"]["role"]): string {
  switch (role) {
    case "admin":
      return P2_UI_COPY.desk.roleAdmin;
    case "curator":
      return P2_UI_COPY.desk.roleCurator;
    case "member":
      return P2_UI_COPY.desk.roleMember;
  }
}

function visibilityLabel(visibility: WorkVisibility): string {
  switch (visibility) {
    case "draft":
      return P2_UI_COPY.desk.visibilityDraft;
    case "pending_review":
      return P2_UI_COPY.desk.visibilityPendingReview;
    case "submitted_sealed":
      return P2_UI_COPY.desk.visibilitySealed;
    case "published":
      return P2_UI_COPY.desk.visibilityPublished;
    case "members_only":
      return P2_UI_COPY.desk.visibilityMembersOnly;
  }
}

function claimStatusLabel(status: "pending" | "approved" | "rejected"): string {
  switch (status) {
    case "approved":
      return P2_UI_COPY.desk.claimStatusApproved;
    case "rejected":
      return P2_UI_COPY.desk.claimStatusRejected;
    case "pending":
      return P2_UI_COPY.desk.claimStatusPending;
  }
}

function formatRetryAfter(seconds: number | null | undefined): string {
  if (typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0) {
    return formatSiteCopy(P2_UI_COPY.auth.errorRetryAfterTemplate, {
      seconds: Math.ceil(seconds),
    });
  }
  return SITE_COPY.errors.rateLimited;
}

function mapWithdrawError(
  code: string | undefined,
  retryAfterSeconds: number | null | undefined,
): string {
  switch (code) {
    case "unauthorized":
      return SITE_COPY.errors.unauthorized;
    case "rate_limited":
      return formatRetryAfter(retryAfterSeconds);
    case "withdraw_blocked":
      return P2_UI_COPY.desk.withdrawConfirmDesc;
    default:
      return SITE_COPY.errors.unexpectedErrorDescription;
  }
}

function mapChangePasswordError(code: string | undefined, retryAfterHeader: string | null): string {
  switch (code) {
    case "unauthorized":
      return SITE_COPY.errors.unauthorized;
    case "invalid_credentials":
      return P2_UI_COPY.auth.errorInvalidCredentials;
    case "invalid_input":
    case "invalid_json":
    case "password_unchanged":
      return P2_UI_COPY.auth.errorInvalidInput;
    case "rate_limited": {
      const parsed = retryAfterHeader ? Number(retryAfterHeader) : NaN;
      return formatRetryAfter(Number.isFinite(parsed) ? parsed : null);
    }
    default:
      return SITE_COPY.errors.unexpectedErrorDescription;
  }
}

export function DeskOverviewClient({ initialData }: Readonly<DeskOverviewClientProps>) {
  const router = useRouter();
  const { actor, authors, claims } = initialData;

  const [works, setWorks] = useState<readonly DeskWorkSummary[]>(initialData.works);
  const [filter, setFilter] = useState<VisibilityFilter>("all");
  const [withdrawNotice, setWithdrawNotice] = useState<string | null>(null);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [askboxDrawerOpen, setAskboxDrawerOpen] = useState(false);

  const filteredWorks =
    filter === "all" ? works : works.filter((work) => work.visibility === filter);

  const filterOptions: readonly { readonly key: VisibilityFilter; readonly label: string }[] = [
    { key: "all", label: SITE_COPY.pages.salon.filterAll },
    { key: "draft", label: P2_UI_COPY.desk.visibilityDraft },
    { key: "pending_review", label: P2_UI_COPY.desk.visibilityPendingReview },
    { key: "submitted_sealed", label: P2_UI_COPY.desk.visibilitySealed },
    { key: "published", label: P2_UI_COPY.desk.visibilityPublished },
    { key: "members_only", label: P2_UI_COPY.desk.visibilityMembersOnly },
  ];

  async function handleWithdraw(workId: string): Promise<void> {
    setWithdrawNotice(null);
    setWithdrawError(null);

    try {
      const res = await fetch(`/api/desk/works/${encodeURIComponent(workId)}/withdraw`, {
        method: "POST",
      });
      const payload = (await res.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly version?: number;
        readonly retryAfterSeconds?: number;
      };

      if (!res.ok || !payload.ok) {
        setWithdrawError(mapWithdrawError(payload.error, payload.retryAfterSeconds));
        return;
      }

      setWorks((prev) =>
        prev.map((item) =>
          item.id === workId
            ? {
                ...item,
                visibility: "draft",
                canSelfWithdraw: false,
                version: typeof payload.version === "number" ? payload.version : item.version + 1,
              }
            : item,
        ),
      );
      setWithdrawNotice(P2_UI_COPY.desk.withdrawSuccessNotice);
      router.refresh();
    } catch {
      setWithdrawError(P2_UI_COPY.auth.errorNetwork);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (passwordBusy) return;

    setPasswordSuccess(null);
    setPasswordError(null);

    if (currentPassword.length === 0 || newPassword.length < 8) {
      setPasswordError(P2_UI_COPY.auth.errorInvalidInput);
      return;
    }

    setPasswordBusy(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };

      if (!res.ok || !payload.ok) {
        setPasswordError(mapChangePasswordError(payload.error, res.headers.get("retry-after")));
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setPasswordSuccess(P2_UI_COPY.desk.changePasswordSuccess);
    } catch {
      setPasswordError(P2_UI_COPY.auth.errorNetwork);
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[920px]">
      <article className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8">
        {/* 1. 顶部刊头 */}
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2.5">
              <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--accent-vermilion-ink)]">
                {SITE_COPY.desk.eyebrow}
              </span>
              <Stamp variant="ink">{roleLabel(actor.role)}</Stamp>
              <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                {formatSiteCopy(P2_UI_COPY.desk.welcomeTemplate, {
                  username: actor.username,
                })}
              </span>
            </div>

            <h1
              id="desk-overview-heading"
              tabIndex={-1}
              className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.6rem,2.6vw,2.1rem)] leading-[1.3] font-normal tracking-[0.03em] text-[var(--ink-primary)] outline-none"
            >
              {SITE_COPY.desk.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ArictiaButton href="/desk/editor" leadingGlyph="+">
              {SITE_COPY.desk.navNewWork}
            </ArictiaButton>
          </div>
        </header>

        <nav
          aria-label={SITE_COPY.desk.title}
          className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--border-hair)] pt-3"
        >
          <Link
            href="/desk/claims"
            className="inline-flex min-h-[44px] items-center gap-1.5 font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--ink-secondary)] underline-offset-[0.22em] transition-colors duration-[120ms] hover:text-[var(--ink-primary)] hover:underline"
          >
            {P2_UI_COPY.desk.claimsNavLink}
          </Link>
          {authors.length > 0 ? (
            <button
              type="button"
              onClick={() => setAskboxDrawerOpen(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 border-0 bg-transparent px-0 font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--ink-secondary)] underline-offset-[0.22em] transition-colors duration-[120ms] hover:text-[var(--ink-primary)] hover:underline"
            >
              <Icon name="inbox" size={14} />
              <span>{P4_UI_COPY.askbox.manageDrawerTrigger}</span>
            </button>
          ) : null}
          {actor.role === "curator" || actor.role === "admin" ? (
            <Link
              href="/desk/curator"
              className="inline-flex min-h-[44px] items-center gap-1.5 font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--accent-vermilion-ink)] underline-offset-[0.22em] transition-colors duration-[120ms] hover:underline"
            >
              <Icon name="sliders-horizontal" size={14} />
              <span>{SITE_COPY.desk.navCuratorConsole}</span>
            </Link>
          ) : null}
          {actor.role === "admin" ? (
            <Link
              href="/desk/admin"
              className="inline-flex min-h-[44px] items-center gap-1.5 font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--accent-vermilion-ink)] underline-offset-[0.22em] transition-colors duration-[120ms] hover:underline"
            >
              <Icon name="shield" size={14} />
              <span>{P2_UI_COPY.desk.adminNavLink}</span>
            </Link>
          ) : null}
        </nav>

        {/* 2. 作品与草稿列表 */}
        <section aria-labelledby="desk-works-heading">
          <SectionRule
            eyebrow={P2_UI_COPY.desk.worksHeading}
            trailing={
              works.length > 0 ? (
                <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                  {works.length}
                </span>
              ) : undefined
            }
          />
          <h2 id="desk-works-heading" className="sr-only">
            {P2_UI_COPY.desk.worksHeading}
          </h2>

          {withdrawNotice ? (
            <StatusNotice variant="success" className="mt-4">
              {withdrawNotice}
            </StatusNotice>
          ) : null}
          {withdrawError ? (
            <StatusNotice variant="error" className="mt-4">
              {withdrawError}
            </StatusNotice>
          ) : null}

          {works.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                message={P2_UI_COPY.desk.worksEmpty}
                action={
                  <ArictiaButton href="/desk/editor">
                    {P2_UI_COPY.desk.worksEmptyAction}
                  </ArictiaButton>
                }
              />
            </div>
          ) : (
            <>
              <div
                role="tablist"
                aria-label={P2_UI_COPY.desk.worksHeading}
                className="mt-4 flex flex-wrap items-center gap-2 border-b border-[var(--border-hair)] pb-3"
              >
                {filterOptions.map((option) => {
                  const active = filter === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(option.key)}
                      className={`inline-flex min-h-[44px] cursor-pointer items-center border px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.04em] transition-colors duration-[120ms] ease-[var(--ease-editorial)] ${
                        active
                          ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-sheet)]"
                          : "border-[var(--border-hair)] bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-control)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {filteredWorks.length === 0 ? (
                <div className="mt-5">
                  <EmptyState
                    message={SITE_COPY.empty.searchFiltered}
                    showWatermark={false}
                    action={
                      <PaperButton variant="secondary" onClick={() => setFilter("all")}>
                        {SITE_COPY.pages.salon.filterAll}
                      </PaperButton>
                    }
                  />
                </div>
              ) : (
                <ul className="m-0 mt-2 list-none p-0">
                  {filteredWorks.map((work, index) => {
                    const isReadable =
                      work.visibility === "published" || work.visibility === "members_only";
                    const showSeparator =
                      filteredWorks.length > 8 && index < filteredWorks.length - 1;
                    const authorDisplay =
                      work.authorNames.length > 0 ? work.authorNames.join(" · ") : actor.username;

                    return (
                      <li key={work.id}>
                        <div className="flex flex-col justify-between gap-3 py-3.5 transition-colors duration-[120ms] hover:bg-[var(--bg-whisper)] sm:flex-row sm:items-center sm:px-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-2.5">
                              <span className="font-[family-name:var(--font-display-serif)] text-[1.06rem] leading-[1.45] tracking-[0.02em] text-[var(--ink-primary)]">
                                {work.title || P2_UI_COPY.studio.newWorkTitle}
                              </span>
                              {work.motifTag ? (
                                <span className="font-[family-name:var(--font-marginalia)] text-[0.85rem] text-[var(--ink-muted)]">
                                  {work.motifTag}
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span
                                className={`inline-flex items-center border px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-none ${
                                  work.visibility === "published"
                                    ? "border-[var(--ink-primary)] text-[var(--ink-primary)]"
                                    : work.visibility === "submitted_sealed"
                                      ? "border-dashed border-[var(--accent-vermilion-ink)] text-[var(--accent-vermilion-ink)]"
                                      : "border-[var(--border-control)] text-[var(--ink-secondary)]"
                                }`}
                              >
                                {visibilityLabel(work.visibility)}
                              </span>

                              <span className="font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)]">
                                {authorDisplay}
                              </span>

                              <span className="inline-flex items-baseline gap-0.5 text-[var(--ink-muted)]">
                                <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums">
                                  {work.wordCount.toLocaleString("en-US")}
                                </span>
                                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium">
                                  字
                                </span>
                              </span>

                              <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                                v{work.version}
                              </span>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <Link
                              href={`/desk/editor/${encodeURIComponent(work.id)}`}
                              className="inline-flex min-h-[44px] items-center border border-[var(--ink-primary)] px-3.5 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--ink-primary)] hover:text-[var(--bg-sheet)]"
                            >
                              {P2_UI_COPY.desk.actionEdit}
                            </Link>

                            {isReadable ? (
                              <Link
                                href={`/works/${encodeURIComponent(work.slug)}`}
                                className="inline-flex min-h-[44px] items-center px-2 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                              >
                                [ {P2_UI_COPY.desk.actionRead} ]
                              </Link>
                            ) : null}

                            {work.canSelfWithdraw ? (
                              <DangerConfirmAction
                                label={P2_UI_COPY.desk.actionWithdraw}
                                confirmTitle={P2_UI_COPY.desk.withdrawConfirmTitle}
                                confirmDescription={P2_UI_COPY.desk.withdrawConfirmDesc}
                                onConfirm={() => handleWithdraw(work.id)}
                              />
                            ) : null}
                          </div>
                        </div>
                        {showSeparator ? <Hairline tier="l3" /> : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>

        {/* 3. 名下笔名与马甲卡片列表 */}
        <section aria-labelledby="desk-pen-names-heading">
          <SectionRule
            eyebrow={P2_UI_COPY.desk.penNamesHeading}
            trailing={
              authors.length > 0 ? (
                <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                  {authors.length}
                </span>
              ) : undefined
            }
          />
          <h2 id="desk-pen-names-heading" className="sr-only">
            {P2_UI_COPY.desk.penNamesHeading}
          </h2>

          {authors.length === 0 ? (
            <div className="mt-5">
              <EmptyState message={P2_UI_COPY.desk.penNamesEmpty} showWatermark={false} />
            </div>
          ) : (
            <ul className="m-0 mt-5 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2">
              {authors.map((author) => {
                const isIsolated = author.linkVisibility === "strictly_isolated";
                return (
                  <li
                    key={author.id}
                    className="flex flex-col justify-between gap-3 border border-[var(--border-hair)] bg-[var(--bg-page)] p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="font-[family-name:var(--font-display-serif)] text-[1.06rem] tracking-[0.02em] text-[var(--ink-primary)]">
                          {author.displayName}
                        </span>
                        <span
                          className={`inline-flex items-center border px-2 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-none ${
                            isIsolated
                              ? "border-dashed border-[var(--border-control)] text-[var(--ink-secondary)]"
                              : "border-[var(--border-control)] text-[var(--ink-primary)]"
                          }`}
                        >
                          {isIsolated
                            ? P2_UI_COPY.desk.linkStrictlyIsolated
                            : P2_UI_COPY.desk.linkPublicGrouped}
                        </span>
                      </div>
                      <p className="m-0 mt-1.5 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                        /authors/{author.slug}
                      </p>
                    </div>

                    <div className="flex items-center justify-end border-t border-[var(--border-hair)] pt-2">
                      <Link
                        href={`/authors/${encodeURIComponent(author.slug)}`}
                        className="inline-flex min-h-[44px] items-center gap-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                      >
                        <span>{P2_UI_COPY.desk.actionVisitProfile}</span>
                        <Icon name="arrow-up-right" size={14} />
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 4. 历史笔名认领摘要 */}
        <section aria-labelledby="desk-claims-summary-heading">
          <SectionRule
            eyebrow={P2_UI_COPY.desk.claimsHistoryHeading}
            trailing={
              <Link
                href="/desk/claims"
                className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
              >
                {P2_UI_COPY.desk.claimsNavLink}
              </Link>
            }
          />
          <h2 id="desk-claims-summary-heading" className="sr-only">
            {P2_UI_COPY.desk.claimsHistoryHeading}
          </h2>

          {claims.length === 0 ? (
            <p className="m-0 mt-4 font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--ink-muted)]">
              {P2_UI_COPY.desk.claimsHistoryEmpty}
            </p>
          ) : (
            <ul className="m-0 mt-3 list-none p-0">
              {claims.map((claim, idx) => (
                <li key={claim.claimId}>
                  <div className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-baseline gap-2.5">
                      <span className="font-[family-name:var(--font-display-serif)] text-[0.98rem] text-[var(--ink-primary)]">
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
                  {claims.length > 8 && idx < claims.length - 1 ? <Hairline tier="l3" /> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 5. 自助修改密码 */}
        <section aria-labelledby="desk-password-heading">
          <SectionRule eyebrow={P2_UI_COPY.desk.changePasswordHeading} />
          <h2 id="desk-password-heading" className="sr-only">
            {P2_UI_COPY.desk.changePasswordHeading}
          </h2>

          <form
            onSubmit={(e) => void handleChangePassword(e)}
            className="mt-5 max-w-[440px] space-y-5"
            noValidate
          >
            {passwordSuccess ? (
              <StatusNotice variant="success">{passwordSuccess}</StatusNotice>
            ) : null}
            {passwordError ? <StatusNotice variant="error">{passwordError}</StatusNotice> : null}

            <HairlineInput
              label={P2_UI_COPY.desk.currentPasswordLabel}
              type={showPasswords ? "text" : "password"}
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />

            <HairlineInput
              label={SITE_COPY.pages.auth.newPasswordLabel}
              hint={P2_UI_COPY.auth.passwordHint}
              type={showPasswords ? "text" : "password"}
              autoComplete="new-password"
              minLength={8}
              maxLength={256}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <PaperButton type="submit" variant="primary" busy={passwordBusy}>
                {P2_UI_COPY.desk.changePasswordSubmit}
              </PaperButton>

              <button
                type="button"
                onClick={() => setShowPasswords((prev) => !prev)}
                aria-label={
                  showPasswords
                    ? P2_UI_COPY.auth.hidePasswordAria
                    : P2_UI_COPY.auth.showPasswordAria
                }
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 px-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <Icon name={showPasswords ? "eye-off" : "eye"} size={15} />
                <span>
                  {showPasswords
                    ? P2_UI_COPY.auth.hidePasswordAria
                    : P2_UI_COPY.auth.showPasswordAria}
                </span>
              </button>
            </div>
          </form>
        </section>
      </article>

      {authors.length > 0 ? (
        <AskboxManageDrawer
          open={askboxDrawerOpen}
          onClose={() => setAskboxDrawerOpen(false)}
          authors={authors.map((a) => ({ slug: a.slug, displayName: a.displayName }))}
          onChanged={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
