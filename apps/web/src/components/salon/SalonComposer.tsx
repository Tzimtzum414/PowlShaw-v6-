"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SalonChannel } from "@powlshaw/contracts";
import { createSalonPostAction, updateSalonPostAction } from "@/app/(editorial)/salon/actions";
import type { ViewerAuthorOption } from "@/app/(editorial)/reading/_data";
import { StatusNotice } from "@/components/primitives";
import { formatSiteCopy, P6_UI_COPY, SITE_COPY } from "@/config/site-copy";

export function mapSalonError(code: string, retryAfterSeconds?: number | null): string {
  const p6 = P6_UI_COPY.salon;
  if (code === "unauthorized") return p6.errorUnauthorized;
  if (code === "edit_window_expired") return p6.errorEditExpired;
  if (code === "rate_limited") {
    return formatSiteCopy(p6.errorRateLimitedTemplate, {
      seconds: retryAfterSeconds ?? 30,
    });
  }
  if (
    code === "forbidden" ||
    code === "author_not_owned" ||
    code === "reading_book_public_quote_blocked"
  ) {
    return p6.errorForbidden;
  }
  if (code === "invalid_input") return p6.errorInvalidInput;
  return p6.errorGeneric;
}

export interface SalonComposerProps {
  readonly channel: SalonChannel;
  readonly isLoggedIn: boolean;
  readonly ownAuthors: readonly ViewerAuthorOption[];
  readonly editPostId?: string;
  readonly initialTitle?: string;
  readonly initialBody?: string;
  readonly initialVisibility?: "public" | "members_only";
  readonly onSuccess?: (postRef: string) => void;
  readonly onCancel?: () => void;
}

/**
 * Pure-white, celadon-ruled Salon composer (`08 §3.2–§3.3`).
 * - `notes`: untitled lightweight composer with `1px dashed` celadon top rule.
 * - `threads`: titled long-form composer with `2px solid` celadon top bar.
 */
export function SalonComposer({
  channel,
  isLoggedIn,
  ownAuthors,
  editPostId,
  initialTitle = "",
  initialBody = "",
  initialVisibility = "public",
  onSuccess,
  onCancel,
}: Readonly<SalonComposerProps>) {
  const router = useRouter();
  const salonCopy = SITE_COPY.pages.salon;
  const p6 = P6_UI_COPY.salon;

  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [visibility, setVisibility] = useState<"public" | "members_only">(initialVisibility);
  const [authorSlug, setAuthorSlug] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isLoggedIn) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-5 py-4 ${
          channel === "notes"
            ? "border-t border-t-[var(--zone-accent)] [border-top-style:dashed]"
            : "border-t-2 border-t-[var(--zone-accent)]"
        }`}
      >
        <p className="m-0 font-[family-name:var(--font-body-serif)] text-[0.9rem] text-[var(--ink-secondary)]">
          {p6.guestComposeHint}
        </p>
        <Link
          href={channel === "notes" ? "/login?next=/salon/notes" : "/login?next=/salon/threads"}
          className="inline-flex min-h-[36px] items-center border border-[var(--zone-accent)] px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--zone-accent-ink)] no-underline hover:bg-[var(--bg-whisper)] [@media(pointer:coarse)]:min-h-[44px]"
        >
          {p6.loginToJoinAction}
        </Link>
      </div>
    );
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const trimmedBody = body.trim();
    const trimmedTitle = title.trim();
    if (!trimmedBody || (channel === "threads" && !trimmedTitle)) {
      setError(p6.errorInvalidInput);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (editPostId) {
        const res = await updateSalonPostAction({
          postId: editPostId,
          channel,
          title: channel === "threads" ? trimmedTitle : null,
          bodyMarkdown: trimmedBody,
          visibility,
          authorSlug: authorSlug || null,
        });
        if (!res.ok) {
          setError(mapSalonError(res.code, res.retryAfterSeconds));
          return;
        }
        router.refresh();
        onSuccess?.(res.postId);
      } else {
        const res = await createSalonPostAction({
          channel,
          title: channel === "threads" ? trimmedTitle : null,
          bodyMarkdown: trimmedBody,
          visibility,
          authorSlug: authorSlug || null,
        });
        if (!res.ok) {
          setError(mapSalonError(res.code, res.retryAfterSeconds));
          return;
        }
        setTitle("");
        setBody("");
        router.refresh();
        onSuccess?.(res.postRef);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className={`border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-5 py-4 sm:px-6 sm:py-5 ${
        channel === "notes"
          ? "border-t border-t-[var(--zone-accent)] [border-top-style:dashed]"
          : "border-t-2 border-t-[var(--zone-accent)]"
      }`}
    >
      {channel === "threads" ? (
        <div className="mb-3.5">
          <label className="mb-1.5 block font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
            {p6.threadTitleLabel}
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            required
            placeholder={p6.threadTitlePlaceholder}
            className="w-full border border-[var(--border-control)] bg-[var(--bg-page)] px-3 py-2 font-[family-name:var(--font-display-serif)] text-[1.02rem] text-[var(--ink-primary)] focus:border-[var(--zone-accent)] focus:outline-none"
          />
        </div>
      ) : null}

      <div>
        {channel === "threads" ? (
          <label className="mb-1.5 block font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
            {p6.threadBodyLabel}
          </label>
        ) : null}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={channel === "notes" ? 3 : 6}
          maxLength={channel === "notes" ? 4000 : 20000}
          required
          placeholder={
            channel === "notes" ? salonCopy.newNotePlaceholder : p6.threadBodyPlaceholder
          }
          className={`w-full resize-y border border-[var(--border-control)] bg-[var(--bg-page)] px-3 py-2.5 text-[0.95rem] leading-[1.82] text-[var(--ink-primary)] focus:border-[var(--zone-accent)] focus:outline-none ${
            channel === "notes"
              ? "font-[family-name:var(--font-marginalia)]"
              : "font-[family-name:var(--font-body-serif)]"
          }`}
        />
      </div>

      {error ? (
        <div className="mt-3">
          <StatusNotice variant="error">{error}</StatusNotice>
        </div>
      ) : null}

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
          <select
            aria-label={p6.visibilityPublic}
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as "public" | "members_only")}
            className="h-[34px] border border-[var(--border-control)] bg-[var(--bg-sheet)] px-2.5 text-[12px] text-[var(--ink-primary)] [@media(pointer:coarse)]:h-[44px]"
          >
            <option value="public">{p6.visibilityPublic}</option>
            <option value="members_only">{p6.visibilityMembersOnly}</option>
          </select>

          {ownAuthors.length > 0 ? (
            <select
              aria-label={p6.authorIdentityLabel}
              value={authorSlug}
              onChange={(e) => setAuthorSlug(e.target.value)}
              className="h-[34px] border border-[var(--border-control)] bg-[var(--bg-sheet)] px-2.5 text-[12px] text-[var(--ink-primary)] [@media(pointer:coarse)]:h-[44px]"
            >
              <option value="">{p6.authorIdentityAccount}</option>
              {ownAuthors.map((author) => (
                <option key={author.slug} value={author.slug}>
                  {author.displayName}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="flex items-center gap-2.5">
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex min-h-[36px] cursor-pointer items-center border border-[var(--border-control)] bg-transparent px-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)] [@media(pointer:coarse)]:min-h-[44px]"
            >
              {p6.cancelAction}
            </button>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[36px] cursor-pointer items-center border border-[var(--zone-accent)] bg-transparent px-4 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--zone-accent-ink)] transition-colors duration-[140ms] hover:bg-[var(--bg-whisper)] disabled:cursor-not-allowed disabled:opacity-60 [@media(pointer:coarse)]:min-h-[44px]"
          >
            {submitting
              ? p6.submittingAction
              : editPostId
                ? p6.saveEditAction
                : channel === "notes"
                  ? salonCopy.publishNoteAction
                  : p6.submitThreadAction}
          </button>
        </div>
      </div>
    </form>
  );
}
