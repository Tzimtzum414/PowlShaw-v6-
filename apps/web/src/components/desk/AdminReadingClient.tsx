"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReadingScheduleWeekDto } from "@powlshaw/contracts";
import {
  ArictiaButton,
  EmptyState,
  HairlineInput,
  HairlineSelect,
  HairlineTextarea,
  Icon,
  PaperButton,
  PaperDialog,
  RouteHeadingFocus,
  SectionRule,
  StatusNotice,
} from "@/components/primitives";
import { formatSiteCopy, P2_UI_COPY, P3_UI_COPY, P5_UI_COPY, SITE_COPY } from "@/config/site-copy";
import { formatRetryAfterMessage, parseRetryAfterSeconds } from "@/lib/ui/rate-limit-notice";

export interface AdminReadingBookItem {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly bookAuthor: string;
  readonly introMarkdown: string;
  readonly scheduleWeeks: readonly ReadingScheduleWeekDto[];
  readonly status: "recruiting" | "active" | "concluded" | "taken_down";
  readonly accessMode: "enrolled_only" | "concluded_members_readonly";
  readonly copyrightBasis: "public_domain" | "licensed" | "club_internal_study";
  readonly copyrightNote: string;
  readonly takenDownAt: string | null;
  readonly totalChapters: number;
  readonly enrolledMemberCount: number;
  readonly totalSharedBubblesCount: number;
  readonly createdDateLabel: string;
}

export interface AdminReadingClientProps {
  readonly actor: {
    readonly username: string;
    readonly role: "admin";
  };
  readonly initialBooks: readonly AdminReadingBookItem[];
}

interface FeedbackState {
  readonly variant: "success" | "error" | "info";
  readonly message: string;
}

interface ScheduleRowDraft {
  readonly rowKey: string;
  readonly weekNumber: string;
  readonly label: string;
  readonly targetChapterIndex: string;
}

type EditableStatus = "recruiting" | "active" | "concluded";
type AccessMode = AdminReadingBookItem["accessMode"];
type CopyrightBasis = AdminReadingBookItem["copyrightBasis"];

function normalizeAccessMode(value: unknown): AccessMode {
  return value === "concluded_members_readonly" ? "concluded_members_readonly" : "enrolled_only";
}

function normalizeCopyrightBasis(value: unknown): CopyrightBasis {
  if (value === "licensed" || value === "club_internal_study") {
    return value;
  }
  return "public_domain";
}

function normalizeBooksPayload(raw: unknown): AdminReadingBookItem[] {
  if (!Array.isArray(raw)) return [];
  const items: AdminReadingBookItem[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const rawStatus = record["status"];
    const status: AdminReadingBookItem["status"] =
      rawStatus === "active" || rawStatus === "concluded" || rawStatus === "taken_down"
        ? rawStatus
        : "recruiting";
    const weeksRaw = Array.isArray(record["scheduleWeeks"]) ? record["scheduleWeeks"] : [];
    const scheduleWeeks: ReadingScheduleWeekDto[] = [];
    for (const w of weeksRaw) {
      if (typeof w !== "object" || w === null) continue;
      const wr = w as Record<string, unknown>;
      const weekNumber = Number(wr["weekNumber"]);
      const targetChapterIndex = Number(wr["targetChapterIndex"]);
      const label = typeof wr["label"] === "string" ? wr["label"] : "";
      if (Number.isInteger(weekNumber) && Number.isInteger(targetChapterIndex)) {
        scheduleWeeks.push({
          weekNumber,
          label,
          targetChapterIndex,
          ...(typeof wr["dueAt"] === "string" ? { dueAt: wr["dueAt"] } : {}),
        });
      }
    }
    items.push({
      id: String(record["id"] ?? ""),
      slug: String(record["slug"] ?? ""),
      title: String(record["title"] ?? ""),
      bookAuthor: String(record["bookAuthor"] ?? ""),
      introMarkdown: String(record["introMarkdown"] ?? ""),
      scheduleWeeks,
      status,
      accessMode: normalizeAccessMode(record["accessMode"]),
      copyrightBasis: normalizeCopyrightBasis(record["copyrightBasis"]),
      copyrightNote: String(record["copyrightNote"] ?? ""),
      takenDownAt: typeof record["takenDownAt"] === "string" ? record["takenDownAt"] : null,
      totalChapters: Number(record["totalChapters"] ?? 0),
      enrolledMemberCount: Number(record["enrolledMemberCount"] ?? 0),
      totalSharedBubblesCount: Number(record["totalSharedBubblesCount"] ?? 0),
      createdDateLabel: String(record["createdDateLabel"] ?? ""),
    });
  }
  return items;
}

function buildDefaultScheduleRows(): ScheduleRowDraft[] {
  return [1, 2, 3, 4].map((num) => ({
    rowKey: `week-default-${num}`,
    weekNumber: String(num),
    label: "",
    targetChapterIndex: String(num),
  }));
}

function toScheduleDrafts(
  weeks: readonly ReadingScheduleWeekDto[],
  nextSeq: () => number,
): ScheduleRowDraft[] {
  if (weeks.length === 0) return [];
  return weeks.map((week) => ({
    rowKey: `week-${nextSeq()}`,
    weekNumber: String(week.weekNumber),
    label: week.label,
    targetChapterIndex: String(week.targetChapterIndex),
  }));
}

function resolveExpectedMime(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".epub")) return "application/epub+zip";
  if (lower.endsWith(".md")) return "text/markdown";
  return "text/plain";
}

function resolveApiErrorMessage(
  status: number,
  errorCode?: string,
  detail?: string,
  retryAfterSeconds?: number | null,
): string {
  if (errorCode === "unauthorized" || status === 401) {
    return SITE_COPY.errors.unauthorized;
  }
  if (errorCode === "forbidden" || errorCode === "book_taken_down" || status === 403) {
    return errorCode === "book_taken_down"
      ? P5_UI_COPY.adminReading.takenDownReadonlyNotice
      : SITE_COPY.errors.forbiddenTitle;
  }
  if (errorCode === "not_found" || errorCode === "target_not_found" || status === 404) {
    return SITE_COPY.errors.notFoundTitle;
  }
  if (errorCode === "slug_taken" || status === 409) {
    return SITE_COPY.errors.versionConflict;
  }
  if (errorCode === "rate_limited" || status === 429) {
    return formatRetryAfterMessage(retryAfterSeconds);
  }
  if (
    errorCode === "invalid_input" ||
    errorCode === "invalid_json" ||
    errorCode === "invalid_request" ||
    status === 400
  ) {
    return detail
      ? `${P2_UI_COPY.auth.errorInvalidInput}（${detail}）`
      : P2_UI_COPY.auth.errorInvalidInput;
  }
  if (status >= 500) {
    return `${SITE_COPY.errors.serviceUnavailableTitle}：${SITE_COPY.errors.serviceUnavailableDescription}`;
  }
  return detail || SITE_COPY.errors.unexpectedErrorDescription;
}

function formatStatusLabel(status: AdminReadingBookItem["status"]): string {
  switch (status) {
    case "recruiting":
      return SITE_COPY.pages.reading.statusRecruiting;
    case "active":
      return SITE_COPY.pages.reading.statusActive;
    case "concluded":
      return SITE_COPY.pages.reading.statusConcluded;
    case "taken_down":
      return P5_UI_COPY.adminReading.takedownStatusBadge;
  }
}

function formatCopyrightBasisLabel(basis: CopyrightBasis): string {
  switch (basis) {
    case "public_domain":
      return P5_UI_COPY.adminReading.copyrightPublicDomain;
    case "licensed":
      return P5_UI_COPY.adminReading.copyrightLicensed;
    case "club_internal_study":
      return P5_UI_COPY.adminReading.copyrightClubInternal;
  }
}

export function AdminReadingClient({ actor, initialBooks }: Readonly<AdminReadingClientProps>) {
  const router = useRouter();
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const seqRef = useRef(1);
  const mountedRef = useRef(true);
  const pollTimerRef = useRef<number | null>(null);

  const nextRowKey = () => {
    const val = seqRef.current;
    seqRef.current += 1;
    return val;
  };

  const [books, setBooks] = useState<readonly AdminReadingBookItem[]>(initialBooks);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(() => {
    const firstActive = initialBooks.find((item) => item.status !== "taken_down");
    return firstActive ? firstActive.id : null;
  });
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Create / Edit form state
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [slugInput, setSlugInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [bookAuthorInput, setBookAuthorInput] = useState("");
  const [introInput, setIntroInput] = useState("");
  const [statusInput, setStatusInput] = useState<EditableStatus>("recruiting");
  const [accessModeInput, setAccessModeInput] = useState<AccessMode>("enrolled_only");
  const [copyrightBasisInput, setCopyrightBasisInput] = useState<CopyrightBasis>("public_domain");
  const [copyrightNoteInput, setCopyrightNoteInput] = useState("");
  const [scheduleRows, setScheduleRows] = useState<ScheduleRowDraft[]>(buildDefaultScheduleRows);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingBook, setSavingBook] = useState(false);

  // Upload & split panel state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<string | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<FeedbackState | null>(null);

  // Emergency takedown two-step dialog state
  const [takedownTarget, setTakedownTarget] = useState<AdminReadingBookItem | null>(null);
  const [takedownConfirmSlug, setTakedownConfirmSlug] = useState("");
  const [takedownSubmitting, setTakedownSubmitting] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  const selectedBook = books.find((item) => item.id === selectedBookId) ?? null;
  const uploadableSelectedBook =
    selectedBook && selectedBook.status !== "taken_down" ? selectedBook : null;

  const refreshBooksFromApi = async (): Promise<AdminReadingBookItem[] | null> => {
    const response = await fetch("/api/admin/reading", { cache: "no-store" });
    if (!response.ok) return null;
    const raw = (await response.json()) as unknown;
    const normalized = normalizeBooksPayload(raw);
    if (mountedRef.current) {
      setBooks(normalized);
    }
    return normalized;
  };

  const handleSelectBook = (book: AdminReadingBookItem) => {
    if (book.status === "taken_down") return;
    setEditingSlug(book.slug);
    setSlugInput(book.slug);
    setTitleInput(book.title);
    setBookAuthorInput(book.bookAuthor);
    setIntroInput(book.introMarkdown);
    setStatusInput(book.status);
    setAccessModeInput(book.accessMode);
    setCopyrightBasisInput(book.copyrightBasis);
    setCopyrightNoteInput(book.copyrightNote);
    setScheduleRows(toScheduleDrafts(book.scheduleWeeks, nextRowKey));
    setSelectedBookId(book.id);
    setFormError(null);
    setFeedback(null);
    setUploadFeedback(null);
  };

  const handleStartNewBook = () => {
    setEditingSlug(null);
    setSlugInput("");
    setTitleInput("");
    setBookAuthorInput("");
    setIntroInput("");
    setStatusInput("recruiting");
    setAccessModeInput("enrolled_only");
    setCopyrightBasisInput("public_domain");
    setCopyrightNoteInput("");
    setScheduleRows(buildDefaultScheduleRows());
    setFormError(null);
    setFeedback(null);
  };

  const handleAddScheduleRow = () => {
    setScheduleRows((prev) => {
      const nextNum =
        prev.reduce((max, row) => {
          const parsed = Number(row.weekNumber);
          return Number.isInteger(parsed) && parsed > max ? parsed : max;
        }, 0) + 1;
      return [
        ...prev,
        {
          rowKey: `week-${nextRowKey()}`,
          weekNumber: String(nextNum),
          label: "",
          targetChapterIndex: String(nextNum),
        },
      ];
    });
  };

  const handleRemoveScheduleRow = (rowKey: string) => {
    setScheduleRows((prev) => prev.filter((row) => row.rowKey !== rowKey));
  };

  const handleUpdateScheduleRow = (
    rowKey: string,
    patch: Partial<Pick<ScheduleRowDraft, "weekNumber" | "label" | "targetChapterIndex">>,
  ) => {
    setScheduleRows((prev) =>
      prev.map((row) => (row.rowKey === rowKey ? { ...row, ...patch } : row)),
    );
  };

  const handleSaveBook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingBook) return;

    const slug = (editingSlug ?? slugInput).trim();
    const title = titleInput.trim();
    const bookAuthor = bookAuthorInput.trim();
    const introMarkdown = introInput.trim();
    const copyrightNote = copyrightNoteInput.trim();

    if (
      !/^[a-z0-9-]+$/.test(slug) ||
      slug.length < 2 ||
      slug.length > 80 ||
      title.length < 1 ||
      title.length > 200 ||
      bookAuthor.length < 1 ||
      bookAuthor.length > 120 ||
      introMarkdown.length > 10000 ||
      copyrightNote.length > 500
    ) {
      setFormError(P2_UI_COPY.auth.errorInvalidInput);
      return;
    }

    const parsedScheduleWeeks: ReadingScheduleWeekDto[] = [];
    for (const row of scheduleRows) {
      const weekNumber = Number(row.weekNumber.trim());
      const targetChapterIndex = Number(row.targetChapterIndex.trim());
      const label = row.label.trim();
      const hasAnyInput = label.length > 0 || row.weekNumber.trim().length > 0;
      if (!hasAnyInput) continue;
      if (
        !Number.isInteger(weekNumber) ||
        weekNumber < 1 ||
        !Number.isInteger(targetChapterIndex) ||
        targetChapterIndex < 1
      ) {
        setFormError(P2_UI_COPY.auth.errorInvalidInput);
        return;
      }
      parsedScheduleWeeks.push({
        weekNumber,
        label,
        targetChapterIndex,
      });
    }

    setFormError(null);
    setFeedback(null);
    setSavingBook(true);

    try {
      const response = await fetch("/api/admin/reading", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug,
          title,
          bookAuthor,
          introMarkdown,
          scheduleWeeks: parsedScheduleWeeks,
          status: statusInput,
          accessMode: accessModeInput,
          copyrightBasis: copyrightBasisInput,
          copyrightNote,
        }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        setFeedback({
          variant: "error",
          message: resolveApiErrorMessage(response.status, errBody.error),
        });
        return;
      }

      const data = (await response.json()) as { ok: true; bookSlug: string };
      const refreshed = await refreshBooksFromApi();
      const savedBook = refreshed?.find((item) => item.slug === data.bookSlug);
      if (savedBook) {
        setEditingSlug(savedBook.slug);
        setSlugInput(savedBook.slug);
        setSelectedBookId(savedBook.id);
        setScheduleRows(toScheduleDrafts(savedBook.scheduleWeeks, nextRowKey));
      } else {
        setEditingSlug(data.bookSlug);
      }
      setFeedback({
        variant: "success",
        message: P5_UI_COPY.adminReading.bookSavedNotice,
      });
      router.refresh();
    } catch {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorNetwork });
    } finally {
      if (mountedRef.current) {
        setSavingBook(false);
      }
    }
  };

  const handleFileSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setUploadFeedback(null);
  };

  const waitDelay = (ms: number) =>
    new Promise<void>((resolve) => {
      pollTimerRef.current = window.setTimeout(() => {
        pollTimerRef.current = null;
        resolve();
      }, ms);
    });

  const handleUploadBook = async () => {
    if (!uploadableSelectedBook || !selectedFile || uploading) return;

    const targetBook = uploadableSelectedBook;
    const file = selectedFile;
    const expectedMime = resolveExpectedMime(file.name);

    setUploading(true);
    setUploadFeedback(null);
    setUploadStage(P5_UI_COPY.adminReading.uploadStagePresign);

    try {
      const presignRes = await fetch("/api/desk/uploads/presign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          purpose: "reading_book",
          targetEntityId: targetBook.id,
          mimeType: expectedMime,
          byteLength: file.size,
        }),
      });

      if (!presignRes.ok) {
        const errPayload = (await presignRes.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
          retryAfterSeconds?: number;
        };
        setUploadFeedback({
          variant: "error",
          message: `${P5_UI_COPY.adminReading.uploadFailedPrefix}${resolveApiErrorMessage(
            presignRes.status,
            errPayload.error,
            errPayload.message,
            parseRetryAfterSeconds(presignRes, errPayload),
          )}`,
        });
        return;
      }

      const { jobId, uploadUrl } = (await presignRes.json()) as {
        jobId: string;
        uploadUrl: string;
      };

      if (!mountedRef.current) return;
      setUploadStage(P5_UI_COPY.adminReading.uploadStagePutting);

      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "content-type": expectedMime },
        body: file,
      });

      if (!putRes.ok) {
        setUploadFeedback({
          variant: "error",
          message: `${P5_UI_COPY.adminReading.uploadFailedPrefix}HTTP ${putRes.status}`,
        });
        return;
      }

      if (!mountedRef.current) return;
      setUploadStage(P5_UI_COPY.adminReading.uploadStageProcessing);

      const commitRes = await fetch("/api/desk/uploads/commit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId }),
      });

      if (!commitRes.ok) {
        const errPayload = (await commitRes.json().catch(() => ({}))) as { error?: string };
        setUploadFeedback({
          variant: "error",
          message: `${P5_UI_COPY.adminReading.uploadFailedPrefix}${resolveApiErrorMessage(
            commitRes.status,
            errPayload.error,
          )}`,
        });
        return;
      }

      for (let attempt = 0; attempt < 60; attempt += 1) {
        await waitDelay(1200);
        if (!mountedRef.current) return;

        const pollRes = await fetch(`/api/desk/uploads/${encodeURIComponent(jobId)}`, {
          cache: "no-store",
        });
        if (!pollRes.ok) {
          const errPayload = (await pollRes.json().catch(() => ({}))) as { error?: string };
          setUploadFeedback({
            variant: "error",
            message: `${P5_UI_COPY.adminReading.uploadFailedPrefix}${resolveApiErrorMessage(
              pollRes.status,
              errPayload.error,
            )}`,
          });
          return;
        }

        const job = (await pollRes.json()) as {
          status?: string;
          result?: { chapters?: number } | null;
          error?: string | null;
        };

        if (job.status === "committed") {
          const refreshed = await refreshBooksFromApi();
          const updatedBook = refreshed?.find((item) => item.id === targetBook.id);
          const chapters =
            typeof job.result?.chapters === "number"
              ? job.result.chapters
              : (updatedBook?.totalChapters ?? targetBook.totalChapters);

          if (mountedRef.current) {
            setSelectedFile(null);
            if (fileInputRef.current) {
              fileInputRef.current.value = "";
            }
            setUploadFeedback({
              variant: "success",
              message: formatSiteCopy(P5_UI_COPY.adminReading.uploadSuccessTemplate, { chapters }),
            });
          }
          router.refresh();
          return;
        }

        if (job.status === "failed") {
          setUploadFeedback({
            variant: "error",
            message: `${P5_UI_COPY.adminReading.uploadFailedPrefix}${job.error || SITE_COPY.errors.unexpectedErrorDescription}`,
          });
          return;
        }
      }

      if (mountedRef.current) {
        setUploadFeedback({
          variant: "info",
          message: SITE_COPY.chrome.status.loadingDelayed,
        });
      }
    } catch {
      if (mountedRef.current) {
        setUploadFeedback({
          variant: "error",
          message: `${P5_UI_COPY.adminReading.uploadFailedPrefix}${P2_UI_COPY.auth.errorNetwork}`,
        });
      }
    } finally {
      if (mountedRef.current) {
        setUploading(false);
        setUploadStage(null);
      }
    }
  };

  const handleOpenTakedownDialog = (book: AdminReadingBookItem) => {
    setTakedownTarget(book);
    setTakedownConfirmSlug("");
  };

  const handleConfirmTakedown = async () => {
    if (!takedownTarget || takedownSubmitting) return;
    if (takedownConfirmSlug.trim() !== takedownTarget.slug) return;

    setTakedownSubmitting(true);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/admin/reading/${encodeURIComponent(takedownTarget.slug)}/take-down`,
        { method: "POST" },
      );

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        setFeedback({
          variant: "error",
          message: resolveApiErrorMessage(response.status, errBody.error),
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const targetId = takedownTarget.id;
      const targetSlug = takedownTarget.slug;

      setBooks((prev) =>
        prev.map((item) =>
          item.id === targetId
            ? { ...item, status: "taken_down", takenDownAt: item.takenDownAt ?? nowIso }
            : item,
        ),
      );
      if (selectedBookId === targetId) {
        setSelectedBookId(null);
      }
      if (editingSlug === targetSlug) {
        handleStartNewBook();
      }
      setTakedownTarget(null);
      setTakedownConfirmSlug("");
      setFeedback({
        variant: "success",
        message: P5_UI_COPY.adminReading.takedownSuccessNotice,
      });
      router.refresh();
    } catch {
      setFeedback({ variant: "error", message: P2_UI_COPY.auth.errorNetwork });
    } finally {
      if (mountedRef.current) {
        setTakedownSubmitting(false);
      }
    }
  };

  const slugMatchesConfirm =
    takedownTarget !== null && takedownConfirmSlug.trim() === takedownTarget.slug;

  return (
    <div className="mx-auto max-w-[1040px] py-[var(--spacing-1)]">
      <RouteHeadingFocus targetId="desk-admin-reading-heading" />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/desk/admin"
            className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[0.82rem] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            {P5_UI_COPY.adminReading.backToAdminLink}
          </Link>
          <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
            {P2_UI_COPY.admin.eyebrow}
          </p>
          <h1
            id="desk-admin-reading-heading"
            tabIndex={-1}
            className="m-0 mt-1.5 font-[family-name:var(--font-display-serif)] text-[1.75rem] font-normal tracking-[0.03em] text-[var(--ink-primary)] focus:outline-none"
          >
            {SITE_COPY.desk.admin.readingAdminHeading}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
          <Link
            href="/desk/admin/copy"
            className="inline-flex min-h-[44px] items-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-3 py-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
          >
            {P3_UI_COPY.adminP3.navCopyConsole}
          </Link>
          <Link
            href="/desk/admin/bulletins"
            className="inline-flex min-h-[44px] items-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-3 py-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
          >
            {P3_UI_COPY.adminP3.navBulletinsConsole}
          </Link>
          <span>
            {formatSiteCopy(P2_UI_COPY.desk.welcomeTemplate, {
              username: actor.username,
            })}
          </span>
          <span className="border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2 py-0.5 text-[12px] font-medium text-[var(--ink-primary)]">
            {P2_UI_COPY.desk.roleAdmin}
          </span>
        </div>
      </div>

      <section className="border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-6 sm:p-8">
        <StatusNotice variant="info" className="mb-6">
          {SITE_COPY.desk.admin.readingCopyrightNotice}
        </StatusNotice>

        {feedback ? (
          <StatusNotice variant={feedback.variant} className="mb-6">
            {feedback.message}
          </StatusNotice>
        ) : null}

        {/* Section 1: Books Registry */}
        <SectionRule
          eyebrow={P5_UI_COPY.adminReading.booksListHeading}
          spacingTop="none"
          trailing={
            <PaperButton variant="secondary" onClick={handleStartNewBook}>
              {P5_UI_COPY.adminReading.newBookAction}
            </PaperButton>
          }
        />

        <div className="mt-5">
          {books.length === 0 ? (
            <EmptyState message={SITE_COPY.empty.readingBooks} />
          ) : (
            <ul className="m-0 divide-y divide-[var(--border-hair)] p-0 list-none">
              {books.map((book) => {
                const isTakenDown = book.status === "taken_down";
                const isSelected = selectedBookId === book.id;
                const statusLabel = formatStatusLabel(book.status);
                const copyrightLabel = formatCopyrightBasisLabel(book.copyrightBasis);

                return (
                  <li
                    key={book.id}
                    className={`py-4 ${
                      isSelected && !isTakenDown
                        ? "border-l-2 border-l-[var(--ink-primary)] bg-[var(--bg-whisper)] px-3"
                        : ""
                    }`.trim()}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-[family-name:var(--font-display-serif)] text-[1.05rem] text-[var(--ink-primary)]">
                            {book.title}
                          </span>
                          <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                            {book.slug}
                          </span>
                          <span
                            className={`border px-2 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium ${
                              isTakenDown
                                ? "border-[var(--accent-vermilion-ink)] text-[var(--accent-vermilion-ink)]"
                                : "border-[var(--border-hair)] bg-[var(--bg-whisper)] text-[var(--ink-primary)]"
                            }`}
                          >
                            {statusLabel}
                          </span>
                          {isTakenDown && book.takenDownAt ? (
                            <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                              {book.takenDownAt.slice(0, 16).replace("T", " ")}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                          <span>{book.bookAuthor}</span>
                          <span>{copyrightLabel}</span>
                          <span>
                            {formatSiteCopy(P5_UI_COPY.reading.chaptersCountTemplate, {
                              count: book.totalChapters,
                            })}
                          </span>
                          <span>
                            {formatSiteCopy(SITE_COPY.pages.reading.publicEnrolledCountTemplate, {
                              count: book.enrolledMemberCount,
                            })}
                          </span>
                          <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)]">
                            {book.createdDateLabel}
                          </span>
                        </div>

                        {isTakenDown ? (
                          <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                            {P5_UI_COPY.adminReading.takenDownReadonlyNotice}
                          </p>
                        ) : null}
                      </div>

                      {!isTakenDown ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <PaperButton variant="primary" onClick={() => handleSelectBook(book)}>
                            {`${P3_UI_COPY.adminP3.bulletinEditAction} / ${P5_UI_COPY.adminReading.uploadStartAction}`}
                          </PaperButton>
                          <button
                            type="button"
                            onClick={() => handleOpenTakedownDialog(book)}
                            className="inline-flex min-h-[44px] cursor-pointer items-center bg-transparent px-2 font-[family-name:var(--font-ui)] text-[0.82rem] font-medium tracking-[0.02em] text-[var(--ink-primary)] underline-offset-[0.2em] hover:underline"
                          >
                            [ {SITE_COPY.chrome.status.dangerPrefix}{" "}
                            {SITE_COPY.desk.admin.readingEmergencyTakedownDanger} ]
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Section 2: Create / Edit Book Form */}
        <SectionRule
          eyebrow={P5_UI_COPY.adminReading.createBookHeading}
          trailing={
            editingSlug ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-2 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                  {formatSiteCopy(P5_UI_COPY.adminReading.editingBadgeTemplate, {
                    slug: editingSlug,
                  })}
                </span>
                <PaperButton variant="secondary" onClick={handleStartNewBook}>
                  {P5_UI_COPY.adminReading.newBookAction}
                </PaperButton>
              </div>
            ) : null
          }
        />

        <form
          onSubmit={(event) => void handleSaveBook(event)}
          noValidate
          className="mt-5 space-y-5 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-5"
        >
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <HairlineInput
              label={P5_UI_COPY.adminReading.slugLabel}
              required
              disabled={Boolean(editingSlug)}
              maxLength={80}
              value={slugInput}
              onChange={(e) => {
                setSlugInput(e.target.value);
                if (formError) setFormError(null);
              }}
              className="font-[family-name:var(--font-mono)]"
            />
            <HairlineInput
              label={P5_UI_COPY.adminReading.titleLabel}
              required
              maxLength={200}
              value={titleInput}
              onChange={(e) => {
                setTitleInput(e.target.value);
                if (formError) setFormError(null);
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <HairlineInput
              label={P5_UI_COPY.adminReading.bookAuthorLabel}
              required
              maxLength={120}
              value={bookAuthorInput}
              onChange={(e) => {
                setBookAuthorInput(e.target.value);
                if (formError) setFormError(null);
              }}
            />
            <HairlineSelect
              label={P5_UI_COPY.adminReading.statusLabel}
              value={statusInput}
              onChange={(e) => setStatusInput(e.target.value as EditableStatus)}
            >
              <option value="recruiting">{SITE_COPY.pages.reading.statusRecruiting}</option>
              <option value="active">{SITE_COPY.pages.reading.statusActive}</option>
              <option value="concluded">{SITE_COPY.pages.reading.statusConcluded}</option>
            </HairlineSelect>
            <HairlineSelect
              label={P5_UI_COPY.adminReading.accessModeLabel}
              value={accessModeInput}
              onChange={(e) => setAccessModeInput(e.target.value as AccessMode)}
            >
              <option value="enrolled_only">{P5_UI_COPY.adminReading.accessEnrolledOnly}</option>
              <option value="concluded_members_readonly">
                {P5_UI_COPY.adminReading.accessConcludedReadonly}
              </option>
            </HairlineSelect>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <HairlineSelect
              label={P5_UI_COPY.adminReading.copyrightBasisLabel}
              value={copyrightBasisInput}
              onChange={(e) => setCopyrightBasisInput(e.target.value as CopyrightBasis)}
            >
              <option value="public_domain">{P5_UI_COPY.adminReading.copyrightPublicDomain}</option>
              <option value="licensed">{P5_UI_COPY.adminReading.copyrightLicensed}</option>
              <option value="club_internal_study">
                {P5_UI_COPY.adminReading.copyrightClubInternal}
              </option>
            </HairlineSelect>
            <HairlineTextarea
              label={P5_UI_COPY.adminReading.copyrightNoteLabel}
              rows={2}
              maxLength={500}
              value={copyrightNoteInput}
              onChange={(e) => {
                setCopyrightNoteInput(e.target.value);
                if (formError) setFormError(null);
              }}
            />
          </div>

          <HairlineTextarea
            label={P5_UI_COPY.adminReading.introLabel}
            rows={4}
            maxLength={10000}
            value={introInput}
            onChange={(e) => {
              setIntroInput(e.target.value);
              if (formError) setFormError(null);
            }}
          />

          {/* Dynamic weekly schedule rows */}
          <div className="border-t border-[var(--border-hair)] pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.04em] text-[var(--ink-primary)]">
                {P5_UI_COPY.adminReading.scheduleHeading}
              </span>
              <PaperButton variant="secondary" onClick={handleAddScheduleRow}>
                {P5_UI_COPY.adminReading.scheduleAddWeekAction}
              </PaperButton>
            </div>

            {scheduleRows.length > 0 ? (
              <ul className="m-0 space-y-3 p-0 list-none">
                {scheduleRows.map((row) => (
                  <li
                    key={row.rowKey}
                    className="grid grid-cols-1 gap-3 border border-[var(--border-hair)] bg-[var(--bg-sheet)] p-3 sm:grid-cols-[5.5rem_1fr_8rem_auto] sm:items-end"
                  >
                    <HairlineInput
                      label="#"
                      type="number"
                      min={1}
                      value={row.weekNumber}
                      onChange={(e) =>
                        handleUpdateScheduleRow(row.rowKey, { weekNumber: e.target.value })
                      }
                      className="font-[family-name:var(--font-mono)]"
                    />
                    <HairlineInput
                      label={P5_UI_COPY.adminReading.titleLabel}
                      placeholder={P5_UI_COPY.adminReading.scheduleWeekLabelPlaceholder}
                      value={row.label}
                      onChange={(e) =>
                        handleUpdateScheduleRow(row.rowKey, { label: e.target.value })
                      }
                    />
                    <HairlineInput
                      label={P5_UI_COPY.adminReading.scheduleTargetChapterLabel}
                      type="number"
                      min={1}
                      value={row.targetChapterIndex}
                      onChange={(e) =>
                        handleUpdateScheduleRow(row.rowKey, {
                          targetChapterIndex: e.target.value,
                        })
                      }
                      className="font-[family-name:var(--font-mono)]"
                    />
                    <button
                      type="button"
                      aria-label={P3_UI_COPY.adminP3.bulletinDeleteAction}
                      onClick={() => handleRemoveScheduleRow(row.rowKey)}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] transition-colors duration-[120ms] ease-[var(--ease-editorial)] hover:border-[var(--ink-primary)] hover:bg-[var(--bg-whisper)]"
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {formError ? <StatusNotice variant="error">{formError}</StatusNotice> : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <ArictiaButton type="submit" tone="zone" disabled={savingBook}>
              {savingBook
                ? P5_UI_COPY.adminReading.savingBook
                : P5_UI_COPY.adminReading.saveBookAction}
            </ArictiaButton>
          </div>
        </form>

        {/* Section 3: Streaming Upload & Split Panel */}
        {uploadableSelectedBook ? (
          <>
            <SectionRule
              eyebrow={P5_UI_COPY.adminReading.uploadHeading}
              trailing={
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                  {uploadableSelectedBook.title} ·{" "}
                  <span className="font-[family-name:var(--font-mono)] text-[var(--ink-muted)]">
                    {uploadableSelectedBook.id}
                  </span>
                </span>
              }
            />

            <div className="mt-5 space-y-4 border border-[var(--border-hair)] bg-[var(--bg-whisper)] p-5">
              <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-[1.65] text-[var(--ink-secondary)]">
                {P5_UI_COPY.adminReading.uploadHint}
              </p>

              <div className="flex flex-wrap items-center gap-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                <span>{uploadableSelectedBook.title}</span>
                <span className="font-[family-name:var(--font-mono)] text-[var(--ink-muted)]">
                  {uploadableSelectedBook.slug}
                </span>
                <span>
                  {formatSiteCopy(P5_UI_COPY.reading.chaptersCountTemplate, {
                    count: uploadableSelectedBook.totalChapters,
                  })}
                </span>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={fileInputId}
                  className="block font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]"
                >
                  {P5_UI_COPY.adminReading.uploadSelectFileLabel}
                </label>
                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  type="file"
                  accept=".epub,.txt,.md,application/epub+zip,text/plain,text/markdown"
                  disabled={uploading}
                  onChange={handleFileSelected}
                  className="min-h-[44px] w-full cursor-pointer border-b border-[var(--border-control)] py-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)] file:mr-3 file:min-h-[36px] file:cursor-pointer file:border file:border-[var(--ink-primary)] file:bg-transparent file:px-3 file:py-1 file:font-[family-name:var(--font-ui)] file:text-[12px] file:font-medium file:text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:border-dashed disabled:text-[var(--ink-muted)]"
                />
              </div>

              {uploadStage ? <StatusNotice variant="info">{uploadStage}</StatusNotice> : null}

              {uploadFeedback ? (
                <StatusNotice variant={uploadFeedback.variant}>
                  {uploadFeedback.message}
                </StatusNotice>
              ) : null}

              <div className="pt-1">
                <ArictiaButton
                  type="button"
                  tone="zone"
                  disabled={!selectedFile || uploading}
                  onClick={() => void handleUploadBook()}
                >
                  <Icon name="upload" size={14} />
                  <span>
                    {uploading && uploadStage
                      ? uploadStage
                      : P5_UI_COPY.adminReading.uploadStartAction}
                  </span>
                </ArictiaButton>
              </div>
            </div>
          </>
        ) : null}
      </section>

      {/* Two-step native confirmation <PaperDialog> for Emergency Takedown */}
      <PaperDialog
        open={takedownTarget !== null}
        onClose={() => {
          if (!takedownSubmitting) {
            setTakedownTarget(null);
            setTakedownConfirmSlug("");
          }
        }}
        title={P5_UI_COPY.adminReading.takedownDialogTitle}
        {...(takedownTarget ? { eyebrow: takedownTarget.slug } : {})}
        closedBy={takedownSubmitting ? "none" : "closerequest"}
        footer={
          <>
            <button
              type="button"
              autoFocus
              disabled={takedownSubmitting}
              onClick={() => {
                setTakedownTarget(null);
                setTakedownConfirmSlug("");
              }}
              className="inline-flex min-h-[44px] cursor-pointer items-center border border-[var(--ink-primary)] bg-transparent px-4 font-[family-name:var(--font-ui)] text-[0.82rem] font-medium text-[var(--ink-primary)] hover:bg-[var(--ink-primary)] hover:text-[var(--bg-editorial)]"
            >
              {P5_UI_COPY.reading.matrixForwardCancelAction}
            </button>
            <PaperButton
              variant="secondary"
              busy={takedownSubmitting}
              disabled={!slugMatchesConfirm || takedownSubmitting}
              onClick={() => void handleConfirmTakedown()}
              className="text-[var(--ink-primary)]"
            >
              {P5_UI_COPY.adminReading.takedownConfirmButton}
            </PaperButton>
          </>
        }
      >
        {takedownTarget ? (
          <div className="space-y-4">
            <p className="m-0 leading-[1.8]">
              {formatSiteCopy(P5_UI_COPY.adminReading.takedownConfirmHintTemplate, {
                slug: takedownTarget.slug,
              })}
            </p>
            <HairlineInput
              label={P5_UI_COPY.adminReading.slugLabel}
              placeholder={P5_UI_COPY.adminReading.takedownConfirmInputPlaceholder}
              value={takedownConfirmSlug}
              disabled={takedownSubmitting}
              onChange={(e) => setTakedownConfirmSlug(e.target.value)}
              className="font-[family-name:var(--font-mono)]"
            />
          </div>
        ) : null}
      </PaperDialog>
    </div>
  );
}
