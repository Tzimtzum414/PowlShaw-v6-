"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SalonNotesViewDto, SalonPostListItemDto } from "@powlshaw/contracts";
import type { ViewerAuthorOption } from "@/app/(editorial)/reading/_data";
import {
  createSalonReplyAction,
  deleteSalonPostAction,
  deleteSalonReplyAction,
} from "@/app/(editorial)/salon/actions";
import { WorkHoverPreviewScope } from "@/components/editorial/WorkHoverPreview";
import { EmptyState, RouteHeadingFocus, StatusNotice } from "@/components/primitives";
import { mapSalonError, SalonComposer } from "@/components/salon/SalonComposer";
import { SalonHtmlProse } from "@/components/salon/SalonHtmlProse";
import { formatSiteCopy, P6_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface SalonNotesClientProps {
  readonly view: SalonNotesViewDto;
  readonly isLoggedIn: boolean;
  readonly ownAuthors: readonly ViewerAuthorOption[];
}

function NoteStreamCard({
  item,
  isLoggedIn,
  ownAuthors,
}: Readonly<{
  item: SalonPostListItemDto;
  isLoggedIn: boolean;
  ownAuthors: readonly ViewerAuthorOption[];
}>) {
  const router = useRouter();
  const salonCopy = SITE_COPY.pages.salon;
  const p6 = P6_UI_COPY.salon;

  const [editing, setEditing] = useState(false);
  const [repliesOpen, setRepliesOpen] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleReply = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !replyBody.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const normalized = replyBody.trim().replace(/\/heimu\{([^}]+)\}/g, "%%$1%%");
      const res = await createSalonReplyAction({
        postId: item.postRef,
        channel: "notes",
        contentMarkdown: normalized,
      });
      if (!res.ok) {
        setError(mapSalonError(res.code, res.retryAfterSeconds));
        return;
      }
      setReplyBody("");
      setRepliesOpen(true);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePost = async () => {
    if (!window.confirm(p6.confirmDeletePost)) return;
    const res = await deleteSalonPostAction({ postId: item.postRef, channel: "notes" });
    if (!res.ok) {
      setError(mapSalonError(res.code, res.retryAfterSeconds));
      return;
    }
    router.refresh();
  };

  const handleDeleteReply = async (replyId: string) => {
    if (!window.confirm(p6.confirmDeleteReply)) return;
    const res = await deleteSalonReplyAction({
      postId: item.postRef,
      replyId,
      channel: "notes",
    });
    if (!res.ok) {
      setError(mapSalonError(res.code, res.retryAfterSeconds));
      return;
    }
    router.refresh();
  };

  return (
    <li
      id={`note-${item.postRef}`}
      className="relative scroll-mt-[calc(var(--shell-total-h)+1.5rem)] pb-6 last:pb-0"
    >
      <span
        aria-hidden="true"
        className="absolute top-0.5 -left-[1.45rem] bg-[var(--bg-sheet)] px-0.5 text-[11px] leading-none text-[var(--zone-accent-ink)]"
      >
        ◇
      </span>

      <div className="flex flex-wrap items-baseline justify-between gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="text-[var(--ink-primary)]">{item.post.displayName}</span>
          <span className="font-[family-name:var(--font-mono)] tabular-nums">
            {item.post.postedOn}
          </span>
          {item.post.wasEdited ? <span>· {salonCopy.editedSuffix}</span> : null}
          {item.visibility === "members_only" ? (
            <span className="text-[var(--zone-accent-ink)]">{p6.membersOnlyBadge}</span>
          ) : null}
        </div>
        {item.canEdit || item.canDelete ? (
          <div className="flex items-center gap-3">
            {item.canEdit && !item.post.isDeleted ? (
              <button
                type="button"
                onClick={() => setEditing((prev) => !prev)}
                className="cursor-pointer border-0 bg-transparent p-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--zone-accent-ink)] hover:underline"
              >
                {editing ? p6.cancelAction : p6.editAction}
              </button>
            ) : null}
            {item.canDelete ? (
              <button
                type="button"
                onClick={() => void handleDeletePost()}
                className="cursor-pointer border-0 bg-transparent p-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--accent-vermilion-ink)] hover:underline"
              >
                {salonCopy.deletePostDanger}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {editing ? (
        <div className="mt-3">
          <SalonComposer
            channel="notes"
            isLoggedIn={isLoggedIn}
            ownAuthors={ownAuthors}
            editPostId={item.postRef}
            initialVisibility={item.visibility}
            onCancel={() => setEditing(false)}
            onSuccess={() => setEditing(false)}
          />
        </div>
      ) : (
        <>
          {item.post.isCollapsed ? (
            <p className="mt-2 mb-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              {item.collapsedReason || p6.collapsedNoticeDefault}
            </p>
          ) : null}

          {item.post.quote ? (
            <blockquote className="my-2.5 border-l-2 border-[var(--accent-vermilion)] pl-3 font-[family-name:var(--font-marginalia)] text-[0.9rem] text-[var(--ink-secondary)]">
              <p className="m-0">「{item.post.quote.quoteText}」</p>
              <footer className="mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                <Link
                  href={`/works/${encodeURIComponent(item.post.quote.slug)}`}
                  className="text-[var(--accent-vermilion-ink)] no-underline hover:underline"
                >
                  《{item.post.quote.title}》
                </Link>{" "}
                · {item.post.quote.authorDisplayName}
              </footer>
            </blockquote>
          ) : null}

          {item.post.bodyHtml ? (
            <SalonHtmlProse
              html={item.post.bodyHtml}
              className="ps-prose mt-2 font-[family-name:var(--font-marginalia)] text-[0.96rem] leading-[1.86] text-[var(--ink-primary)] [&_p]:my-1.5"
            />
          ) : null}

          {item.post.referencedWorks.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {item.post.referencedWorks.map((work) => (
                <Link
                  key={work.slug}
                  href={`/works/${encodeURIComponent(work.slug)}`}
                  className="inline-flex min-h-[28px] items-baseline gap-1.5 border border-[var(--border-hair)] border-l-2 border-l-[var(--accent-vermilion)] bg-[var(--bg-whisper)] px-2.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:border-[var(--accent-vermilion)] hover:text-[var(--accent-vermilion-ink)]"
                >
                  <span className="text-[var(--accent-vermilion-ink)]">
                    {salonCopy.workMentionPrefix}
                  </span>
                  <span>《{work.title}》</span>
                  {work.bylineText ? (
                    <span className="font-[family-name:var(--font-marginalia)] font-normal text-[var(--ink-muted)]">
                      {work.bylineText}
                    </span>
                  ) : null}
                </Link>
              ))}
            </div>
          ) : null}
        </>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-4 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
        <button
          type="button"
          onClick={() => setRepliesOpen((prev) => !prev)}
          className="inline-flex min-h-[32px] cursor-pointer items-center border-0 bg-transparent p-0 text-[var(--ink-secondary)] hover:text-[var(--zone-accent-ink)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
        >
          {repliesOpen
            ? p6.collapseRepliesLabel
            : item.post.repliesCount > 0
              ? formatSiteCopy(p6.expandRepliesTemplate, { count: item.post.repliesCount })
              : p6.replyButtonLabel}
        </button>
      </div>

      {repliesOpen ? (
        <div className="mt-3 border-l border-[var(--border-hair)] pl-4">
          {item.replies.length > 0 ? (
            <ol className="m-0 list-none space-y-2.5 p-0">
              {item.replies.map((r) => (
                <li key={r.replyRef} className="text-[0.9rem]">
                  <div className="flex items-baseline justify-between gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                    <span>
                      <span className="text-[var(--ink-primary)]">{r.reply.displayName}</span>
                      <span className="ml-2 font-[family-name:var(--font-mono)] tabular-nums">
                        {r.postedOn}
                      </span>
                    </span>
                    {r.canDelete ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteReply(r.replyRef)}
                        className="cursor-pointer border-0 bg-transparent p-0 text-[12px] text-[var(--ink-muted)] hover:text-[var(--accent-vermilion-ink)] hover:underline"
                      >
                        {p6.deleteReplyAction}
                      </button>
                    ) : null}
                  </div>
                  <SalonHtmlProse
                    html={r.reply.contentHtml}
                    className="ps-prose mt-1 font-[family-name:var(--font-body-serif)] text-[0.9rem] leading-[1.75] text-[var(--ink-secondary)] [&_p]:my-1"
                  />
                </li>
              ))}
            </ol>
          ) : null}

          {error ? (
            <div className="mt-2">
              <StatusNotice variant="error">{error}</StatusNotice>
            </div>
          ) : null}

          {isLoggedIn ? (
            <form onSubmit={(e) => void handleReply(e)} className="mt-3 flex gap-2">
              <input
                type="text"
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                maxLength={4000}
                placeholder={p6.replyPlaceholder}
                className="min-w-0 flex-1 border border-[var(--border-control)] bg-[var(--bg-page)] px-3 py-1.5 font-[family-name:var(--font-body-serif)] text-[0.9rem] text-[var(--ink-primary)] focus:border-[var(--zone-accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center border border-[var(--zone-accent)] bg-transparent px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--zone-accent-ink)] hover:bg-[var(--bg-whisper)] disabled:opacity-60 [@media(pointer:coarse)]:min-h-[44px]"
              >
                {p6.replySubmitAction}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * `/salon/notes` 9+3 Micro-Stream with Monthly Timeline Rail (`08 §3.2`).
 */
export function SalonNotesClient({
  view,
  isLoggedIn,
  ownAuthors,
}: Readonly<SalonNotesClientProps>) {
  const salonCopy = SITE_COPY.pages.salon;
  const emptyCopy = SITE_COPY.empty;
  const p6 = P6_UI_COPY.salon;

  return (
    <WorkHoverPreviewScope>
      <div data-zone="salon" className="flex flex-col gap-6">
        <RouteHeadingFocus targetId="salon-notes-heading" />

        <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--border-hair)] pb-4">
          <Link
            href="/salon"
            className="inline-flex min-h-[36px] items-center font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--zone-accent-ink)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
          >
            {salonCopy.backToPortal}
          </Link>
          <h1
            id="salon-notes-heading"
            tabIndex={-1}
            className="m-0 flex items-center gap-2 font-[family-name:var(--font-mono)] text-[1rem] font-medium tracking-[0.18em] text-[var(--zone-accent-ink)] outline-none"
          >
            <span aria-hidden="true">◇</span>
            <span>{salonCopy.notesHeading}</span>
          </h1>
          <Link
            href="/salon/threads"
            className="inline-flex min-h-[36px] items-center font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--zone-accent-ink)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
          >
            {salonCopy.enterThreadsAction}
          </Link>
        </header>

        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
          <div className="flex flex-col gap-6 lg:col-span-9">
            <SalonComposer channel="notes" isLoggedIn={isLoggedIn} ownAuthors={ownAuthors} />

            <section
              aria-label={salonCopy.notesHeading}
              className="border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-5 py-6 sm:px-8"
            >
              {view.items.length === 0 ? (
                <EmptyState message={emptyCopy.salonNotes} />
              ) : (
                <ol className="relative m-0 list-none border-l border-[color-mix(in_oklab,var(--zone-accent)_30%,transparent)] pl-5">
                  {view.items.map((item) => (
                    <NoteStreamCard
                      key={item.postRef}
                      item={item}
                      isLoggedIn={isLoggedIn}
                      ownAuthors={ownAuthors}
                    />
                  ))}
                </ol>
              )}

              {view.nextCursor ? (
                <div className="mt-6 border-t border-[var(--border-hair)] pt-4">
                  <Link
                    href={`/salon/notes?${new URLSearchParams({
                      ...(view.activeMonth ? { month: view.activeMonth } : {}),
                      cursor: view.nextCursor,
                    }).toString()}`}
                    className="inline-flex min-h-[36px] items-center border border-[var(--border-control)] px-4 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] no-underline hover:border-[var(--zone-accent)] hover:text-[var(--zone-accent-ink)] [@media(pointer:coarse)]:min-h-[44px]"
                  >
                    {p6.loadMoreAction}
                  </Link>
                </div>
              ) : null}
            </section>
          </div>

          {/* Right 3 Cols Minimal Monthly Timeline Rail */}
          <aside
            aria-label={p6.monthlyRailHeading}
            className="lg:sticky lg:top-[calc(var(--shell-total-h)+2rem)] lg:col-span-3"
          >
            <p className="m-0 mb-3 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
              {p6.monthlyRailHeading}
            </p>
            {view.monthlyCounts.length === 0 ? (
              <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] text-[var(--ink-muted)]">
                {p6.notesCountEmpty}
              </p>
            ) : (
              <ol className="m-0 list-none space-y-1 border-l border-[var(--border-hair)] pl-3">
                {view.monthlyCounts.map((entry) => {
                  const active = entry.yearMonth === view.activeMonth;
                  return (
                    <li key={entry.yearMonth}>
                      <Link
                        href={`/salon/notes?month=${encodeURIComponent(entry.yearMonth)}`}
                        aria-current={active ? "page" : undefined}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 font-[family-name:var(--font-mono)] text-[12px] no-underline tabular-nums [@media(pointer:coarse)]:min-h-[44px] ${
                          active
                            ? "font-medium text-[var(--zone-accent-ink)]"
                            : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        <span aria-hidden="true">{active ? "◇" : "·"}</span>
                        <span>{entry.yearMonth.replace("-", " · ")}</span>
                        <span>({entry.count})</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </aside>
        </div>
      </div>
    </WorkHoverPreviewScope>
  );
}
