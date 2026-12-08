"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArictiaButton,
  DangerConfirmAction,
  EmptyState,
  HairlineInput,
  HairlineTextarea,
  Icon,
  IndexTab,
  PaperButton,
  SectionRule,
  StatusNotice,
} from "@/components/primitives";
import { RouteHeadingFocus } from "@/components/primitives/RouteHeadingFocus";
import {
  DEFAULT_CHARTER_MD,
  formatSiteCopy,
  P2_UI_COPY,
  P3_UI_COPY,
  SITE_COPY,
} from "@/config/site-copy";
import { deleteBulletinAction, saveBulletinAction } from "@/server/actions/site-config";
import { saveAboutCharterAction } from "@/app/(editorial)/desk/admin/bulletins/actions";

type BulletinsTabKey = "bulletins" | "about";

interface FeedbackState {
  readonly variant: "success" | "error" | "info";
  readonly message: string;
}

export interface AdminBulletinItem {
  readonly id: string;
  readonly bodyMd: string;
  readonly bodyHtml: string;
  readonly detailMarkdown: string | null;
  readonly detailHtml: string | null;
  readonly isPinned: boolean;
  readonly publishedAt: string;
  readonly createdAt: string;
}

export interface AdminBulletinsClientProps {
  readonly actor: {
    readonly username: string;
    readonly role: "admin" | "curator";
  };
  readonly initialBulletins: readonly AdminBulletinItem[];
  readonly initialCharterMd: string;
}

const ABOUT_MAX_CHARS = 50_000;
const BULLETIN_BODY_MAX_CHARS = 500;
const BULLETIN_DETAIL_MAX_CHARS = 20_000;

function formatIsoTimestamp(iso: string): string {
  if (!iso) return "";
  return iso.slice(0, 16).replace("T", " ");
}

function isoToDatetimeLocalValue(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AdminBulletinsClient({
  actor,
  initialBulletins,
  initialCharterMd,
}: Readonly<AdminBulletinsClientProps>) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<BulletinsTabKey>("bulletins");
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Tab 1: Bulletins CRUD
  const [bulletins, setBulletins] = useState<readonly AdminBulletinItem[]>(initialBulletins);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [detailMarkdown, setDetailMarkdown] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [publishedAtInput, setPublishedAtInput] = useState("");
  const [savingBulletin, setSavingBulletin] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Tab 2: /about Charter Markdown
  const [charterMd, setCharterMd] = useState(initialCharterMd);
  const [savingAbout, setSavingAbout] = useState(false);

  const handleSwitchTab = (tab: BulletinsTabKey) => {
    setActiveTab(tab);
    setFeedback(null);
  };

  const resetBulletinForm = () => {
    setEditingId(null);
    setBodyMarkdown("");
    setDetailMarkdown("");
    setIsPinned(false);
    setPublishedAtInput("");
  };

  const handleStartEdit = (item: AdminBulletinItem) => {
    setEditingId(item.id);
    setBodyMarkdown(item.bodyMd);
    setDetailMarkdown(item.detailMarkdown ?? "");
    setIsPinned(item.isPinned);
    setPublishedAtInput(isoToDatetimeLocalValue(item.publishedAt));
    setFeedback(null);
  };

  const handleSaveBulletin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingBulletin) return;

    const trimmedBody = bodyMarkdown.trim();
    const trimmedDetail = detailMarkdown.trim();
    if (
      trimmedBody.length === 0 ||
      trimmedBody.length > BULLETIN_BODY_MAX_CHARS ||
      trimmedDetail.length > BULLETIN_DETAIL_MAX_CHARS
    ) {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorInvalidInput });
      return;
    }

    let publishedAtIso: string | null | undefined;
    const trimmedPublished = publishedAtInput.trim();
    if (trimmedPublished.length > 0) {
      const parsedMs = Date.parse(trimmedPublished);
      if (!Number.isFinite(parsedMs)) {
        setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorInvalidInput });
        return;
      }
      publishedAtIso = new Date(parsedMs).toISOString();
    } else {
      publishedAtIso = null;
    }

    setFeedback(null);
    setSavingBulletin(true);
    try {
      const result = await saveBulletinAction({
        ...(editingId ? { id: editingId } : {}),
        bodyMarkdown: trimmedBody,
        detailMarkdown: trimmedDetail.length > 0 ? trimmedDetail : null,
        isPinned,
        publishedAt: publishedAtIso,
      });
      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }

      const saved = result.data;
      const savedItem: AdminBulletinItem = {
        id: saved.id,
        bodyMd: trimmedBody,
        bodyHtml: saved.bodyHtml,
        detailMarkdown: trimmedDetail.length > 0 ? trimmedDetail : null,
        detailHtml: saved.detailHtml,
        isPinned: saved.isPinned,
        publishedAt: saved.publishedAt,
        createdAt: saved.publishedAt,
      };

      setBulletins((prev) => {
        const filtered = prev.filter((item) => item.id !== savedItem.id);
        return [savedItem, ...filtered].sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return b.publishedAt.localeCompare(a.publishedAt);
        });
      });

      resetBulletinForm();
      setFeedback({ variant: "success", message: P3_UI_COPY.adminP3.bulletinSavedNotice });
      router.refresh();
    } catch {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorNetwork });
    } finally {
      setSavingBulletin(false);
    }
  };

  const handleDeleteBulletin = async (id: string) => {
    setFeedback(null);
    setDeletingId(id);
    try {
      const result = await deleteBulletinAction(id);
      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }
      setBulletins((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) {
        resetBulletinForm();
      }
      setFeedback({ variant: "success", message: P3_UI_COPY.adminP3.bulletinDeletedNotice });
      router.refresh();
    } catch {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorNetwork });
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveAboutCharter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingAbout) return;

    if (charterMd.length > ABOUT_MAX_CHARS) {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorInvalidInput });
      return;
    }

    setFeedback(null);
    setSavingAbout(true);
    try {
      const result = await saveAboutCharterAction(charterMd);
      if (!result.ok) {
        setFeedback({ variant: "error", message: result.error.message });
        return;
      }
      setCharterMd(result.data.markdown);
      setFeedback({ variant: "success", message: P3_UI_COPY.adminP3.aboutSavedNotice });
      router.refresh();
    } catch {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorNetwork });
    } finally {
      setSavingAbout(false);
    }
  };

  const roleLabel =
    actor.role === "admin" ? P2_UI_COPY.desk.roleAdmin : P2_UI_COPY.desk.roleCurator;

  return (
    <div className="mx-auto max-w-[1040px] py-[var(--spacing-1)]">
      <RouteHeadingFocus targetId="desk-admin-bulletins-heading" />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/desk/admin"
            className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[0.82rem] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            {P3_UI_COPY.adminP3.backToAdmin}
          </Link>
          <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
            {P2_UI_COPY.admin.eyebrow}
          </p>
          <h1
            id="desk-admin-bulletins-heading"
            tabIndex={-1}
            className="m-0 mt-1.5 font-[family-name:var(--font-display-serif)] text-[1.75rem] font-normal tracking-[0.03em] text-[var(--ink-primary)] focus:outline-none"
          >
            {P3_UI_COPY.adminP3.bulletinsPageTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
          <Link
            href="/desk/admin/copy"
            className="inline-flex min-h-[44px] items-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-3 py-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
          >
            {P3_UI_COPY.adminP3.navCopyConsole}
          </Link>
          <span>
            {formatSiteCopy(P2_UI_COPY.desk.welcomeTemplate, {
              username: actor.username,
            })}
          </span>
          <span className="border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-primary)]">
            {roleLabel}
          </span>
        </div>
      </div>

      <section className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8">
        <div
          role="tablist"
          aria-label={P3_UI_COPY.adminP3.bulletinsPageTitle}
          className="mb-6 flex flex-wrap gap-1 border-b border-[var(--border-hair)]"
        >
          <IndexTab
            active={activeTab === "bulletins"}
            count={bulletins.length}
            onClick={() => handleSwitchTab("bulletins")}
          >
            {P3_UI_COPY.adminP3.bulletinsTabList}
          </IndexTab>
          <IndexTab active={activeTab === "about"} onClick={() => handleSwitchTab("about")}>
            {P3_UI_COPY.adminP3.bulletinsTabAbout}
          </IndexTab>
        </div>

        {feedback ? (
          <StatusNotice variant={feedback.variant} className="mb-6">
            {feedback.message}
          </StatusNotice>
        ) : null}

        {activeTab === "bulletins" ? (
          <div role="tabpanel" aria-label={P3_UI_COPY.adminP3.bulletinsTabList}>
            <SectionRule
              eyebrow={
                editingId
                  ? P3_UI_COPY.adminP3.bulletinEditAction
                  : P3_UI_COPY.adminP3.bulletinNewAction
              }
              spacingTop="none"
            />

            <form
              onSubmit={(e) => void handleSaveBulletin(e)}
              noValidate
              className="mt-5 space-y-5 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-5"
            >
              <div>
                <HairlineTextarea
                  label={P3_UI_COPY.adminP3.bulletinBodyLabel}
                  rows={2}
                  maxLength={BULLETIN_BODY_MAX_CHARS}
                  required
                  value={bodyMarkdown}
                  onChange={(e) => setBodyMarkdown(e.target.value)}
                />
                <p className="m-0 mt-1 text-right font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                  {bodyMarkdown.trim().length} / {BULLETIN_BODY_MAX_CHARS}
                </p>
              </div>

              <div>
                <HairlineTextarea
                  label={P3_UI_COPY.adminP3.bulletinDetailLabel}
                  rows={5}
                  maxLength={BULLETIN_DETAIL_MAX_CHARS}
                  value={detailMarkdown}
                  onChange={(e) => setDetailMarkdown(e.target.value)}
                />
                <p className="m-0 mt-1 text-right font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                  {detailMarkdown.trim().length} / {BULLETIN_DETAIL_MAX_CHARS}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_minmax(14rem,18rem)] sm:items-end">
                <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="h-4 w-4 accent-[var(--ink-primary)]"
                  />
                  <span>{P3_UI_COPY.adminP3.bulletinPinnedLabel}</span>
                </label>

                <HairlineInput
                  label={P3_UI_COPY.adminP3.bulletinPublishedAtLabel}
                  type="datetime-local"
                  value={publishedAtInput}
                  onChange={(e) => setPublishedAtInput(e.target.value)}
                  className="font-[family-name:var(--font-mono)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <ArictiaButton type="submit" tone="zone" disabled={savingBulletin}>
                  {savingBulletin
                    ? SITE_COPY.chrome.status.loadingDelayed
                    : P3_UI_COPY.adminP3.bulletinSaveAction}
                </ArictiaButton>
                {editingId ? (
                  <PaperButton variant="secondary" onClick={resetBulletinForm}>
                    {P3_UI_COPY.adminP3.bulletinCancelEdit}
                  </PaperButton>
                ) : null}
              </div>
            </form>

            <SectionRule eyebrow={P3_UI_COPY.adminP3.bulletinsTabList} />

            <div className="mt-5">
              {bulletins.length === 0 ? (
                <EmptyState message={SITE_COPY.empty.homeBulletins} />
              ) : (
                <ul className="m-0 divide-y divide-[var(--border-hair)] p-0 list-none">
                  {bulletins.map((item) => {
                    const hasDetail = Boolean(
                      item.detailMarkdown && item.detailMarkdown.trim().length > 0,
                    );
                    const isEditing = editingId === item.id;

                    return (
                      <li
                        key={item.id}
                        className={`py-4 ${
                          isEditing ? "border-l-2 border-l-[var(--ink-primary)] pl-3" : ""
                        }`.trim()}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                                {formatIsoTimestamp(item.publishedAt)}
                              </span>
                              {item.isPinned ? (
                                <span className="border border-[var(--accent-vermilion)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-none text-[var(--accent-vermilion-ink)]">
                                  {SITE_COPY.pages.salon.pinnedBadge}
                                </span>
                              ) : null}
                              {hasDetail ? (
                                <span className="inline-flex items-center gap-1 border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                                  <Icon name="chevron-down" size={12} />
                                  {SITE_COPY.pages.salon.collapsedExpandAction}
                                </span>
                              ) : null}
                            </div>

                            <p className="m-0 font-[family-name:var(--font-body-serif)] text-[0.98rem] leading-[1.7] text-[var(--ink-primary)]">
                              {item.bodyMd}
                            </p>

                            {hasDetail ? (
                              <details className="bg-[var(--bg-whisper)] px-3 py-2">
                                <summary className="cursor-pointer font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                                  {SITE_COPY.pages.salon.collapsedExpandAction}
                                </summary>
                                <p className="m-0 mt-2 whitespace-pre-wrap break-words font-[family-name:var(--font-body-serif)] text-[0.9rem] leading-[1.75] text-[var(--ink-secondary)]">
                                  {item.detailMarkdown}
                                </p>
                              </details>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <PaperButton variant="secondary" onClick={() => handleStartEdit(item)}>
                              <Icon name="pen-line" size={14} className="mr-1.5" />
                              {P3_UI_COPY.adminP3.bulletinEditAction}
                            </PaperButton>
                            <DangerConfirmAction
                              label={P3_UI_COPY.adminP3.bulletinDeleteAction}
                              confirmTitle={P3_UI_COPY.adminP3.bulletinDeleteAction}
                              confirmDescription={
                                <>
                                  <p className="m-0">{P3_UI_COPY.adminP3.bulletinDeleteConfirm}</p>
                                  <p className="m-0 mt-2 font-[family-name:var(--font-body-serif)] text-[0.92rem] text-[var(--ink-secondary)]">
                                    {item.bodyMd}
                                  </p>
                                </>
                              }
                              disabled={deletingId === item.id}
                              onConfirm={() => handleDeleteBulletin(item.id)}
                            />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        ) : null}

        {activeTab === "about" ? (
          <div role="tabpanel" aria-label={P3_UI_COPY.adminP3.bulletinsTabAbout}>
            <SectionRule
              eyebrow={P3_UI_COPY.about.pageTitle}
              spacingTop="none"
              trailing={
                <Link
                  href="/about"
                  className="inline-flex min-h-[44px] items-center gap-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
                >
                  <span>{P3_UI_COPY.about.pageTitle}</span>
                  <Icon name="arrow-up-right" size={13} />
                </Link>
              }
            />

            <form
              onSubmit={(e) => void handleSaveAboutCharter(e)}
              noValidate
              className="mt-5 space-y-4"
            >
              <div>
                <HairlineTextarea
                  label={P3_UI_COPY.adminP3.aboutMarkdownLabel}
                  placeholder={P3_UI_COPY.adminP3.aboutMarkdownPlaceholder}
                  rows={14}
                  maxLength={ABOUT_MAX_CHARS}
                  value={charterMd}
                  onChange={(e) => setCharterMd(e.target.value)}
                  className="font-[family-name:var(--font-mono)] text-[0.88rem]"
                />
                <p className="m-0 mt-1 text-right font-[family-name:var(--font-mono)] text-[12px] tabular-nums text-[var(--ink-muted)]">
                  {charterMd.length} / {ABOUT_MAX_CHARS}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hair)] pt-5">
                <div className="flex flex-wrap items-center gap-3">
                  <PaperButton variant="secondary" onClick={() => setCharterMd(DEFAULT_CHARTER_MD)}>
                    {P3_UI_COPY.adminP3.aboutLoadCharterTemplate}
                  </PaperButton>
                  <PaperButton variant="secondary" onClick={() => setCharterMd("")}>
                    {P3_UI_COPY.adminP3.aboutClearAction}
                  </PaperButton>
                </div>

                <ArictiaButton type="submit" tone="zone" disabled={savingAbout}>
                  {savingAbout
                    ? SITE_COPY.chrome.status.loadingDelayed
                    : P3_UI_COPY.adminP3.aboutSaveAction}
                </ArictiaButton>
              </div>
            </form>
          </div>
        ) : null}
      </section>
    </div>
  );
}
