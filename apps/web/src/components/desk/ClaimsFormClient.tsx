"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArictiaButton,
  EmptyState,
  HairlineInput,
  HairlineTextarea,
  Icon,
  Stamp,
  StatusNotice,
} from "@/components/primitives";
import { DeskAdminShell } from "@/components/desk/DeskAdminShell";
import { searchClaimableWorksAction } from "@/app/(editorial)/desk/claims/actions";
import type { ClaimableWork, OwnPenName, OwnPenNameClaim } from "@/server/auth/claims";
import { P2_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface ClaimsFormClientProps {
  readonly actor: {
    readonly role: "member" | "curator" | "admin";
    readonly username: string;
  };
  readonly initialClaims: readonly OwnPenNameClaim[];
  readonly initialOwnPenNames: readonly OwnPenName[];
  readonly initialWorkTitlesById: Readonly<Record<string, string>>;
}

function claimStatusLabel(status: OwnPenNameClaim["status"]): string {
  switch (status) {
    case "approved":
      return "已通过";
    case "rejected":
      return "未通过";
    case "pending":
      return "待审核";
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
      return typeof retryAfterSeconds === "number" &&
        Number.isFinite(retryAfterSeconds) &&
        retryAfterSeconds > 0
        ? `操作过于频繁，请 ${Math.ceil(retryAfterSeconds)} 秒后再试。`
        : SITE_COPY.errors.rateLimited;
    case "invalid_input":
    case "invalid_json":
      return P2_UI_COPY.auth.errorInvalidInput;
    default:
      return SITE_COPY.errors.unexpectedErrorDescription;
  }
}

function workMeta(work: ClaimableWork): string {
  const year = work.createdAt.slice(0, 4);
  return [work.eventTitle, year].filter((part): part is string => Boolean(part)).join(" · ");
}

export function ClaimsFormClient({
  actor,
  initialClaims,
  initialOwnPenNames,
  initialWorkTitlesById,
}: Readonly<ClaimsFormClientProps>) {
  const router = useRouter();

  const [claims, setClaims] = useState<readonly OwnPenNameClaim[]>(initialClaims);
  const [workTitles, setWorkTitles] = useState<Record<string, string>>({
    ...initialWorkTitlesById,
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<readonly ClaimableWork[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchSeqRef = useRef(0);

  const [selectedWorks, setSelectedWorks] = useState<readonly ClaimableWork[]>([]);
  const [penMode, setPenMode] = useState<"existing" | "new">(
    initialOwnPenNames.length > 0 ? "existing" : "new",
  );
  const [selectedPenSlug, setSelectedPenSlug] = useState(initialOwnPenNames[0]?.slug ?? "");
  const [newPenName, setNewPenName] = useState("");
  const [proofNote, setProofNote] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const selectedSlugSet = useMemo(
    () => new Set(selectedWorks.map((work) => work.workSlug)),
    [selectedWorks],
  );

  const preferredPenName =
    penMode === "new"
      ? newPenName.trim()
      : (initialOwnPenNames.find((pen) => pen.slug === selectedPenSlug)?.displayName ?? "");

  const performSearch = useCallback(async (query: string) => {
    const seq = searchSeqRef.current + 1;
    searchSeqRef.current = seq;
    setSearching(true);
    setSearchError(null);
    try {
      const result = await searchClaimableWorksAction(query);
      if (searchSeqRef.current !== seq) return;
      if (!result.ok) {
        setSearchError(
          result.error === "unauthorized"
            ? SITE_COPY.errors.unauthorized
            : SITE_COPY.errors.unexpectedErrorDescription,
        );
        setSearchResults([]);
        setHasSearched(true);
        return;
      }
      setSearchResults(result.works);
      setHasSearched(true);
    } catch {
      if (searchSeqRef.current === seq) {
        setSearchError(P2_UI_COPY.auth.errorNetwork);
      }
    } finally {
      if (searchSeqRef.current === seq) {
        setSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void performSearch(searchQuery);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [performSearch, searchQuery]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void performSearch(searchQuery);
  };

  const toggleWork = (work: ClaimableWork) => {
    setSubmitSuccess(null);
    setSubmitError(null);
    setSelectedWorks((prev) => {
      const exists = prev.some((item) => item.workSlug === work.workSlug);
      return exists ? prev.filter((item) => item.workSlug !== work.workSlug) : [...prev, work];
    });
  };

  const refreshOwnClaims = async () => {
    const res = await fetch("/api/desk/claims", { cache: "no-store" });
    if (!res.ok) return;
    const payload = (await res.json().catch(() => null)) as {
      readonly claims?: readonly OwnPenNameClaim[];
    } | null;
    if (payload && Array.isArray(payload.claims)) {
      setClaims(payload.claims);
    }
  };

  const handleSubmitClaim = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setSubmitSuccess(null);
    setSubmitError(null);

    if (selectedWorks.length === 0) {
      setSubmitError("请先在步骤 1 勾选至少一篇历史作品。");
      return;
    }
    if (!preferredPenName) {
      setSubmitError("请选择已有笔名，或填写一个新笔名。");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/desk/claims", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          targetWorkSlugs: selectedWorks.map((work) => work.workSlug),
          preferredPenName,
          proofNote: proofNote.trim(),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        readonly claimId?: string;
        readonly error?: string;
        readonly retryAfterSeconds?: number | null;
      };

      if (!res.ok || !payload.claimId) {
        setSubmitError(mapSubmitClaimError(payload.error, payload.retryAfterSeconds));
        return;
      }

      const titlePatch: Record<string, string> = {};
      for (const work of selectedWorks) {
        titlePatch[work.workId] = work.workTitle;
      }
      setWorkTitles((prev) => ({ ...prev, ...titlePatch }));
      setSubmitSuccess(`已提交 ${selectedWorks.length} 篇作品的认领申请，请等待编务审核。`);
      setSelectedWorks([]);
      setProofNote("");
      await refreshOwnClaims();
      router.refresh();
    } catch {
      setSubmitError(P2_UI_COPY.auth.errorNetwork);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DeskAdminShell
      activeSection="claims"
      role={actor.role}
      username={actor.username}
      title="历史作品认领"
    >
      <div className="space-y-5">
        <section
          aria-labelledby="claims-step-search"
          className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-5 shadow-[var(--shadow-sheet-subtle)]"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hair)] pb-2.5">
            <div>
              <h2
                id="claims-step-search"
                className="m-0 flex items-center gap-2 font-[family-name:var(--font-display-serif)] text-[1.12rem] font-normal text-[var(--ink-primary)]"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center border border-[var(--border-control)] font-[family-name:var(--font-mono)] text-[12px]">
                  1
                </span>
                搜索并勾选你的历史作品
              </h2>
              <p className="m-0 mt-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-[1.65] text-[var(--ink-secondary)]">
                按作品标题或活动名称搜索。先选作品，再决定这些作品归到哪个笔名下。
              </p>
            </div>
            <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
              已选 {selectedWorks.length} 篇作品
            </span>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <HairlineInput
              label="搜索历史作品"
              placeholder="输入作品标题或活动名称"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              containerClassName="flex-1"
            />
            <ArictiaButton type="submit" disabled={searching}>
              <Icon name="search" size={14} />
              <span>{searching ? "搜索中…" : "搜索作品"}</span>
            </ArictiaButton>
          </form>

          {selectedWorks.length > 0 ? (
            <div className="mt-4 border border-[var(--border-hair)] bg-[var(--bg-panel)] p-3">
              <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                待认领作品
              </p>
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {selectedWorks.map((work) => (
                  <li key={work.workSlug}>
                    <button
                      type="button"
                      onClick={() => toggleWork(work)}
                      className="inline-flex min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] cursor-pointer items-center gap-1.5 border border-[var(--border-control)] bg-[var(--bg-sheet)] px-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
                    >
                      <span>《{work.workTitle}》</span>
                      <Icon name="x" size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {searchError ? (
            <StatusNotice variant="error" className="mt-4">
              {searchError}
            </StatusNotice>
          ) : null}

          {hasSearched && !searchError ? (
            searchResults.length === 0 ? (
              <StatusNotice variant="info" className="mt-4">
                没有找到匹配的未认领作品，可以换一个标题关键词试试。
              </StatusNotice>
            ) : (
              <ul className="m-0 mt-4 grid list-none grid-cols-1 gap-2.5 p-0 sm:grid-cols-2">
                {searchResults.map((work) => {
                  const selected = selectedSlugSet.has(work.workSlug);
                  return (
                    <li key={work.workSlug}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleWork(work)}
                        className={`flex min-h-[64px] w-full cursor-pointer items-start gap-3 border p-3 text-left transition-colors duration-[120ms] ${
                          selected
                            ? "border-[var(--ink-primary)] bg-[var(--bg-panel)] shadow-[var(--shadow-sheet-subtle)]"
                            : "border-[var(--border-hair)] bg-[var(--bg-panel)] hover:border-[var(--border-control)]"
                        }`}
                      >
                        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--border-control)] font-[family-name:var(--font-ui)] text-[12px] text-[var(--ink-primary)]">
                          {selected ? "✓" : ""}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-[family-name:var(--font-display-serif)] text-[1rem] leading-[1.45] text-[var(--ink-primary)]">
                            《{work.workTitle}》
                          </span>
                          <span className="mt-1 block font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                            {workMeta(work) || "历史作品"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : null}
        </section>

        <section
          aria-labelledby="claims-step-pen-name"
          className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-5 shadow-[var(--shadow-sheet-subtle)]"
        >
          <div className="mb-4 border-b border-[var(--border-hair)] pb-2.5">
            <h2
              id="claims-step-pen-name"
              className="m-0 flex items-center gap-2 font-[family-name:var(--font-display-serif)] text-[1.12rem] font-normal text-[var(--ink-primary)]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center border border-[var(--border-control)] font-[family-name:var(--font-mono)] text-[12px]">
                2
              </span>
              选择归属笔名
            </h2>
            <p className="m-0 mt-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-[1.65] text-[var(--ink-secondary)]">
              笔名只是作品前的署名。认领后，所选作品与笔名都会归入你的唯一账号主页。
            </p>
          </div>

          <div className="space-y-4">
            {initialOwnPenNames.length > 0 ? (
              <div>
                <p className="m-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  使用已有笔名
                </p>
                <div className="flex flex-wrap gap-2">
                  {initialOwnPenNames.map((pen) => {
                    const active = penMode === "existing" && selectedPenSlug === pen.slug;
                    return (
                      <button
                        key={pen.slug}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setPenMode("existing");
                          setSelectedPenSlug(pen.slug);
                        }}
                        className={`inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border-b-2 px-3 font-[family-name:var(--font-ui)] text-[12.5px] font-medium ${
                          active
                            ? "border-[var(--accent-vermilion-ink)] text-[var(--accent-vermilion-ink)]"
                            : "border-transparent text-[var(--ink-primary)] hover:border-[var(--border-control)]"
                        }`}
                      >
                        {pen.displayName}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={penMode === "new"}
                    onClick={() => setPenMode("new")}
                    className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 border-b-2 px-3 font-[family-name:var(--font-ui)] text-[12.5px] font-medium ${
                      penMode === "new"
                        ? "border-[var(--accent-vermilion-ink)] text-[var(--accent-vermilion-ink)]"
                        : "border-transparent text-[var(--ink-primary)] hover:border-[var(--border-control)]"
                    }`}
                  >
                    <Icon name="plus" size={13} />
                    使用新笔名
                  </button>
                </div>
              </div>
            ) : (
              <p className="m-0 border border-[var(--border-hair)] bg-[var(--bg-panel)] px-3 py-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                你还没有笔名。可以直接填写一个喜欢的署名，它会随本次认领归入你的账号。
              </p>
            )}

            <div className={penMode === "new" ? "block" : "opacity-80"}>
              <HairlineInput
                label="新笔名"
                hint="可自由填写，最多 64 个字符。"
                maxLength={64}
                value={newPenName}
                placeholder="例如：夜航船"
                onFocus={() => setPenMode("new")}
                onChange={(event) => {
                  setPenMode("new");
                  setNewPenName(event.target.value);
                }}
              />
            </div>

            <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
              当前将使用：
              <span className="text-[var(--ink-primary)]">
                {preferredPenName || "尚未选择笔名"}
              </span>
            </p>
          </div>
        </section>

        <section
          aria-labelledby="claims-step-submit"
          className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-5 shadow-[var(--shadow-sheet-subtle)]"
        >
          <div className="mb-4 border-b border-[var(--border-hair)] pb-2.5">
            <h2
              id="claims-step-submit"
              className="m-0 flex items-center gap-2 font-[family-name:var(--font-display-serif)] text-[1.12rem] font-normal text-[var(--ink-primary)]"
            >
              <span className="inline-flex h-6 w-6 items-center justify-center border border-[var(--border-control)] font-[family-name:var(--font-mono)] text-[12px]">
                3
              </span>
              填写核验说明并提交
            </h2>
            <p className="m-0 mt-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-[1.65] text-[var(--ink-secondary)]">
              可以简单说明你与这些作品的关联；没有补充也可以直接提交。
            </p>
          </div>

          <form
            onSubmit={(event) => void handleSubmitClaim(event)}
            className="space-y-4"
            noValidate
          >
            {submitSuccess ? <StatusNotice variant="success">{submitSuccess}</StatusNotice> : null}
            {submitError ? <StatusNotice variant="error">{submitError}</StatusNotice> : null}

            <HairlineTextarea
              label="核验说明（选填）"
              placeholder={P2_UI_COPY.desk.claimsProofPlaceholder}
              maxLength={2000}
              rows={3}
              value={proofNote}
              onChange={(event) => setProofNote(event.target.value)}
            />

            <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-hair)] pt-3">
              <ArictiaButton type="submit" disabled={submitting}>
                {submitting ? SITE_COPY.chrome.status.loadingDelayed : "提交认领申请"}
              </ArictiaButton>
              <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                {selectedWorks.length > 0
                  ? `将提交 ${selectedWorks.length} 篇作品`
                  : "尚未选择作品"}
              </span>
            </div>
          </form>
        </section>

        <section
          aria-labelledby="claims-history-heading"
          className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-5 shadow-[var(--shadow-sheet-subtle)]"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hair)] pb-2.5">
            <h2
              id="claims-history-heading"
              className="m-0 font-[family-name:var(--font-display-serif)] text-[1.12rem] font-normal text-[var(--ink-primary)]"
            >
              我的认领记录
            </h2>
            <Link
              href="/desk/claims"
              className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline"
            >
              共 {claims.length} 条{" "}
              <Icon name="arrow-up-right" size={12} className="ml-0.5 inline" />
            </Link>
          </div>

          {claims.length === 0 ? (
            <EmptyState message={P2_UI_COPY.desk.claimsHistoryEmpty} showWatermark={false} />
          ) : (
            <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0">
              {claims.map((claim) => {
                const titles = claim.targetWorkIds
                  .map((id) => workTitles[id])
                  .filter((title): title is string => Boolean(title));
                return (
                  <li
                    key={claim.claimId}
                    className="border border-[var(--border-hair)] bg-[var(--bg-panel)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="m-0 font-[family-name:var(--font-display-serif)] text-[1.02rem] text-[var(--ink-primary)]">
                          归属笔名：{claim.authorDisplayName}
                        </p>
                        <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                          认领 {claim.targetWorkIds.length} 篇作品
                          {titles.length > 0
                            ? `：${titles.map((title) => `《${title}》`).join("、")}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Stamp variant={claim.status === "rejected" ? "vermilion-ink" : "ink"}>
                          {claimStatusLabel(claim.status)}
                        </Stamp>
                        <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                          {claim.createdAt.slice(0, 10)}
                        </span>
                      </div>
                    </div>
                    {claim.proofNote ? (
                      <p className="m-0 mt-2 border-t border-[var(--border-hair)] pt-2 font-[family-name:var(--font-body-serif)] text-[0.9rem] leading-[1.7] text-[var(--ink-secondary)]">
                        {claim.proofNote}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </DeskAdminShell>
  );
}
