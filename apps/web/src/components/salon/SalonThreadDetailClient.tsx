"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SalonThreadDetailViewDto } from "@powlshaw/contracts";
import type { ViewerAuthorOption } from "@/app/(editorial)/reading/_data";
import {
  createSalonReplyAction,
  deleteSalonPostAction,
  deleteSalonReplyAction,
} from "@/app/(editorial)/salon/actions";
import { WorkHoverPreviewScope } from "@/components/editorial/WorkHoverPreview";
import { Icon, RouteHeadingFocus, StatusNotice } from "@/components/primitives";
import { mapSalonError, SalonComposer } from "@/components/salon/SalonComposer";
import { SalonHtmlProse } from "@/components/salon/SalonHtmlProse";
import { SalonThreadBibliography, SalonWorkMicroCard } from "@/components/salon/SalonWorkMicroCard";
import { formatSiteCopy, P6_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface SalonThreadDetailClientProps {
  readonly detail: SalonThreadDetailViewDto;
  readonly onlyOp: boolean;
  readonly isLoggedIn: boolean;
  readonly ownAuthors: readonly ViewerAuthorOption[];
}

function padFloor(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * `/salon/threads/[id]` Centered Pure-White Reading Sheet (`max-w-[680px]`, `08 §3.3`):
 * - `#01/#02` TROW anchors, `只看楼主` toggle, single-work vermilion micro-card,
 *   bottom bibliography + `>= 3` published works anthology bindery trigger,
 *   selection quote-reply (`回复 #01 @署名`), 30-min edit & delete, physical single-layer replies.
 */
export function SalonThreadDetailClient({
  detail,
  onlyOp,
  isLoggedIn,
  ownAuthors,
}: Readonly<SalonThreadDetailClientProps>) {
  const router = useRouter();
  const salonCopy = SITE_COPY.pages.salon;
  const p6 = P6_UI_COPY.salon;
  const replyInputRef = useRef<HTMLTextAreaElement | null>(null);
  const threadScopeRef = useRef<HTMLElement | null>(null);

  const { item, singleWorkCard, anthologyWorks } = detail;
  const [editing, setEditing] = useState(false);
  const [replyBody, setReplyBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [floatingQuote, setFloatingQuote] = useState<{
    readonly floorNumber: number | null;
    readonly displayName: string;
    readonly excerpt: string;
  } | null>(null);

  // Discourse-style floating `划词引用` bar when logged-in user selects text inside main post or any `#floor-NN` (`08 §3.3`)
  useEffect(() => {
    if (!isLoggedIn || item.post.isDeleted) return;
    let timer: number | null = null;
    const onSelectionChange = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const scope = threadScopeRef.current;
        const sel = window.getSelection();
        if (!scope || !sel || sel.isCollapsed || sel.rangeCount === 0) {
          setFloatingQuote(null);
          return;
        }
        const text = sel.toString().replace(/\s+/g, " ").trim();
        if (text.length < 2) {
          setFloatingQuote(null);
          return;
        }
        const anchorNode = sel.anchorNode;
        const el =
          anchorNode instanceof HTMLElement ? anchorNode : (anchorNode?.parentElement ?? null);
        if (!el || !scope.contains(el)) {
          setFloatingQuote(null);
          return;
        }
        const quoteRegion = el.closest<HTMLElement>("[data-salon-quote-source]");
        if (!quoteRegion) {
          setFloatingQuote(null);
          return;
        }
        const rawFloor = quoteRegion.getAttribute("data-floor-number");
        const floorNumber = rawFloor ? Number.parseInt(rawFloor, 10) : null;
        const displayName = quoteRegion.getAttribute("data-floor-name") || item.post.displayName;
        setFloatingQuote({
          floorNumber: floorNumber !== null && Number.isFinite(floorNumber) ? floorNumber : null,
          displayName,
          excerpt: text.slice(0, 180),
        });
      }, 180);
    };

    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isLoggedIn, item.post.displayName, item.post.isDeleted]);

  const insertQuoteReply = (
    floorNumber: number | null,
    displayName: string,
    selectedExcerpt?: string,
  ) => {
    const header =
      floorNumber !== null
        ? formatSiteCopy(salonCopy.replyFloorTemplate, {
            floor: padFloor(floorNumber),
            name: displayName,
          })
        : `@${displayName}`;
    const quoteLine = selectedExcerpt?.trim()
      ? `> ${header}：${selectedExcerpt.trim().slice(0, 180)}\n\n`
      : `> ${header}\n\n`;
    setReplyBody((prev) =>
      prev.trim().length > 0 ? `${prev.trimEnd()}\n\n${quoteLine}` : quoteLine,
    );
    setFloatingQuote(null);
    window.getSelection()?.removeAllRanges();
    replyInputRef.current?.focus();
    replyInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleQuoteSelection = (floorNumber: number, displayName: string) => {
    const sel = typeof window !== "undefined" ? (window.getSelection()?.toString() ?? "") : "";
    insertQuoteReply(floorNumber, displayName, sel);
  };

  const handleReplySubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || !replyBody.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const normalized = replyBody.trim().replace(/\/heimu\{([^}]+)\}/g, "%%$1%%");
      const res = await createSalonReplyAction({
        postId: item.postRef,
        channel: item.post.channel,
        contentMarkdown: normalized,
      });
      if (!res.ok) {
        setError(mapSalonError(res.code, res.retryAfterSeconds));
        return;
      }
      setReplyBody("");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePost = async () => {
    if (!window.confirm(p6.confirmDeletePost)) return;
    const res = await deleteSalonPostAction({
      postId: item.postRef,
      channel: item.post.channel,
    });
    if (!res.ok) {
      setError(mapSalonError(res.code, res.retryAfterSeconds));
      return;
    }
    if (res.mode === "hard") {
      router.push("/salon/threads");
    } else {
      router.refresh();
    }
  };

  const handleDeleteReply = async (replyId: string) => {
    if (!window.confirm(p6.confirmDeleteReply)) return;
    const res = await deleteSalonReplyAction({
      postId: item.postRef,
      replyId,
      channel: item.post.channel,
    });
    if (!res.ok) {
      setError(mapSalonError(res.code, res.retryAfterSeconds));
      return;
    }
    router.refresh();
  };

  const threadBaseHref = `/salon/threads/${encodeURIComponent(item.postRef)}`;

  return (
    <WorkHoverPreviewScope>
      <div data-zone="salon" className="mx-auto w-full max-w-[760px]">
        <RouteHeadingFocus targetId="salon-thread-title" />

        {/* Top Bar: `← 返回 THREADS` + `只看楼主` Toggle */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/salon/threads"
            className="inline-flex min-h-[36px] items-center font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--zone-accent-ink)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
          >
            {p6.backToThreads}
          </Link>

          <Link
            href={onlyOp ? threadBaseHref : `${threadBaseHref}?onlyOp=1`}
            aria-pressed={onlyOp}
            className={`inline-flex min-h-[34px] items-center border px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium no-underline transition-colors duration-[140ms] [@media(pointer:coarse)]:min-h-[44px] ${
              onlyOp
                ? "border-[var(--zone-accent)] bg-[var(--bg-whisper)] text-[var(--zone-accent-ink)]"
                : "border-[var(--border-control)] text-[var(--ink-secondary)] hover:border-[var(--zone-accent)] hover:text-[var(--zone-accent-ink)]"
            }`}
          >
            {salonCopy.onlyOpToggle}
          </Link>
        </div>

        {/* Main Reading Sheet (`max-w-[680px]` inner measure, pure white `--bg-sheet`, `2px solid` celadon top bar) */}
        <article
          ref={threadScopeRef}
          className="border border-[var(--border-hair)] border-t-2 border-t-[var(--zone-accent)] bg-[var(--bg-sheet)] px-5 py-7 sm:px-10 sm:py-9"
        >
          <div className="mx-auto max-w-[680px]">
            <header className="border-b border-[var(--border-hair)] pb-5">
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
                    {item.canDelete && !item.post.isDeleted ? (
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

              <h1
                id="salon-thread-title"
                tabIndex={-1}
                className="m-0 mt-3 font-[family-name:var(--font-display-serif)] text-[clamp(1.45rem,2.6vw,1.9rem)] leading-[1.34] font-normal tracking-[0.02em] text-[var(--ink-primary)] outline-none"
              >
                {item.post.isDeleted
                  ? salonCopy.deletedPostPlaceholder
                  : item.post.title || salonCopy.threadsHeading}
              </h1>
            </header>

            {/* Single-Work Vermilion Micro-Card (`08 §3.3`) */}
            {singleWorkCard && !item.post.isDeleted ? (
              <div className="mt-5">
                <SalonWorkMicroCard card={singleWorkCard} />
              </div>
            ) : null}

            {editing ? (
              <div className="mt-5">
                <SalonComposer
                  channel={item.post.channel}
                  isLoggedIn={isLoggedIn}
                  ownAuthors={ownAuthors}
                  editPostId={item.postRef}
                  initialTitle={item.post.title ?? ""}
                  initialVisibility={item.visibility}
                  onCancel={() => setEditing(false)}
                  onSuccess={() => setEditing(false)}
                />
              </div>
            ) : (
              <div
                className="mt-6"
                data-salon-quote-source="post"
                data-floor-name={item.post.displayName}
              >
                {item.post.isCollapsed ? (
                  <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                    {item.collapsedReason || p6.collapsedNoticeDefault}
                  </p>
                ) : null}

                {item.post.quote ? (
                  <blockquote className="mb-5 border-l-2 border-[var(--accent-vermilion)] pl-4 font-[family-name:var(--font-marginalia)] text-[0.94rem] leading-[1.82] text-[var(--ink-secondary)]">
                    <p className="m-0">「{item.post.quote.quoteText}」</p>
                    <footer className="mt-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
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

                {item.post.isDeleted ? (
                  <p className="m-0 font-[family-name:var(--font-marginalia)] text-[0.95rem] text-[var(--ink-muted)]">
                    {salonCopy.deletedPostPlaceholder}
                  </p>
                ) : item.post.bodyHtml ? (
                  <SalonHtmlProse
                    html={item.post.bodyHtml}
                    className="ps-prose font-[family-name:var(--font-body-serif)] text-[1rem] leading-[1.9] text-[var(--ink-primary)] [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--zone-accent)] [&_blockquote]:pl-3.5 [&_blockquote]:text-[var(--ink-secondary)]"
                  />
                ) : null}
              </div>
            )}

            {/* End-of-Thread Bibliography (`>= 1` work) & One-Click Anthology Bindery Trigger (`>= 3` published works) */}
            {!item.post.isDeleted ? (
              <SalonThreadBibliography
                referencedWorks={item.post.referencedWorks}
                anthologyWorks={anthologyWorks}
              />
            ) : null}

            {/* Physical Single-Layer Floor Replies (`#01 / #02`, pure white ground + horizontal hairlines) */}
            <section
              aria-label={formatSiteCopy(p6.repliesCountTemplate, {
                count: item.post.repliesCount,
              })}
              className="mt-9 border-t-2 border-[var(--border-hair)] pt-6"
            >
              <h2 className="m-0 mb-4 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
                {formatSiteCopy(p6.repliesCountTemplate, { count: item.post.repliesCount })}
              </h2>

              {item.replies.length > 0 ? (
                <ol className="m-0 list-none divide-y divide-[var(--border-hair)] p-0">
                  {item.replies.map((floor) => {
                    const floorTag = padFloor(floor.floorNumber);
                    return (
                      <li
                        key={floor.replyRef}
                        id={`floor-${floorTag}`}
                        data-salon-quote-source="floor"
                        data-floor-number={String(floor.floorNumber)}
                        data-floor-name={floor.reply.displayName}
                        className="py-4 first:pt-2"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <a
                              href={`#floor-${floorTag}`}
                              className="font-[family-name:var(--font-mono)] text-[var(--zone-accent-ink)] no-underline hover:underline tabular-nums"
                            >
                              #{floorTag}
                            </a>
                            <span className="text-[var(--ink-primary)]">
                              {floor.reply.displayName}
                            </span>
                            {floor.isOriginalPoster ? (
                              <span className="border border-[var(--zone-accent)] px-1.5 py-0.5 text-[12px] leading-none text-[var(--zone-accent-ink)]">
                                {p6.opBadge}
                              </span>
                            ) : null}
                            <span className="font-[family-name:var(--font-mono)] text-[var(--ink-muted)] tabular-nums">
                              {floor.postedOn}
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            {isLoggedIn ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuoteSelection(floor.floorNumber, floor.reply.displayName)
                                }
                                className="inline-flex min-h-[32px] cursor-pointer items-center border-0 bg-transparent p-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--zone-accent-ink)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
                              >
                                {formatSiteCopy(p6.quoteFloorTemplate, { floor: floorTag })}
                              </button>
                            ) : null}
                            {floor.canDelete ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteReply(floor.replyRef)}
                                className="inline-flex min-h-[32px] cursor-pointer items-center border-0 bg-transparent p-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)] hover:text-[var(--accent-vermilion-ink)] hover:underline [@media(pointer:coarse)]:min-h-[44px]"
                              >
                                {p6.deleteReplyAction}
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <SalonHtmlProse
                          html={floor.reply.contentHtml}
                          className="ps-prose mt-2 font-[family-name:var(--font-body-serif)] text-[0.95rem] leading-[1.84] text-[var(--ink-primary)] [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--zone-accent)] [&_blockquote]:pl-3 [&_blockquote]:text-[var(--ink-secondary)] [&_p]:my-1.5"
                        />
                      </li>
                    );
                  })}
                </ol>
              ) : null}

              {error ? (
                <div className="mt-4">
                  <StatusNotice variant="error">{error}</StatusNotice>
                </div>
              ) : null}

              {isLoggedIn && !item.post.isDeleted ? (
                <form
                  onSubmit={(e) => void handleReplySubmit(e)}
                  className="mt-6 border-t border-[var(--border-hair)] pt-5"
                >
                  <textarea
                    ref={replyInputRef}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    rows={3}
                    maxLength={4000}
                    required
                    placeholder={p6.replyPlaceholder}
                    className="w-full resize-y border border-[var(--border-control)] bg-[var(--bg-page)] px-3 py-2.5 font-[family-name:var(--font-body-serif)] text-[0.94rem] leading-[1.8] text-[var(--ink-primary)] focus:border-[var(--zone-accent)] focus:outline-none"
                  />
                  <div className="mt-3 flex items-center justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[36px] cursor-pointer items-center border border-[var(--zone-accent)] bg-transparent px-4 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--zone-accent-ink)] hover:bg-[var(--bg-whisper)] disabled:opacity-60 [@media(pointer:coarse)]:min-h-[44px]"
                    >
                      {submitting ? p6.submittingAction : p6.replySubmitAction}
                    </button>
                  </div>
                </form>
              ) : !isLoggedIn ? (
                <p className="mt-5 mb-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  {p6.guestComposeHint}{" "}
                  <Link
                    href={`/login?next=${encodeURIComponent(threadBaseHref)}`}
                    className="text-[var(--zone-accent-ink)] underline underline-offset-[0.2em]"
                  >
                    {p6.loginToJoinAction}
                  </Link>
                </p>
              ) : null}
            </section>
          </div>
        </article>
        {/* Floating Discourse-style `划词引用` Trigger Bar (`08 §3.3`) */}
        {floatingQuote ? (
          <div
            role="region"
            aria-label={salonCopy.quoteSelectionAction}
            onMouseDown={(e) => e.preventDefault()}
            className="ps-selection-float-bar flex flex-wrap items-center gap-2 px-3 py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium"
          >
            <span className="hidden max-w-[14rem] truncate font-[family-name:var(--font-marginalia)] text-[12.5px] text-[var(--ink-muted)] sm:inline">
              「{floatingQuote.excerpt}」
            </span>
            <button
              type="button"
              onClick={() =>
                insertQuoteReply(
                  floatingQuote.floorNumber,
                  floatingQuote.displayName,
                  floatingQuote.excerpt,
                )
              }
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 border border-[var(--zone-accent)] bg-[var(--bg-sheet)] px-3 text-[var(--zone-accent-ink)] hover:bg-[var(--bg-whisper)]"
            >
              <Icon name="quote" size={13} />
              <span>
                {salonCopy.quoteSelectionAction}
                {floatingQuote.floorNumber !== null
                  ? ` #${padFloor(floatingQuote.floorNumber)}`
                  : ""}
              </span>
            </button>
            <button
              type="button"
              aria-label={p6.cancelAction}
              onClick={() => {
                setFloatingQuote(null);
                window.getSelection()?.removeAllRanges();
              }}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border-0 bg-transparent px-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        ) : null}
      </div>
    </WorkHoverPreviewScope>
  );
}
