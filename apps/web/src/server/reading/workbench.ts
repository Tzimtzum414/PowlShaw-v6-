/**
 * P5.2/P5.3 — composite read model for `/reading/[slug]/[chapter]` (`07 §3.3`).
 *
 * This is a per-viewer payload: it embeds bubble bodies and the enrollment
 * frontier, so its route answers with `no-store` and never enters a public cache.
 */
import {
  type MarginBubbleViewDto,
  type ReadingBookRow,
  type ReadingChapterRow,
  type ReadingWorkbenchDto,
} from "@powlshaw/contracts";

import type { LibsqlClient } from "../db/index.ts";
import { listMarginBubbles } from "./bubble-queries.ts";
import {
  accessFor,
  chapterFromRow,
  findEnrollment,
  findReadingBookBySlug,
  isChapterUnlocked,
  type ReadingAccess,
} from "./permissions.ts";
import { listReadingChapterShells, loadReadingToc } from "./queries.ts";

type Reader = Pick<LibsqlClient, "execute">;

export type WorkbenchDenial =
  "not_found" | "login_required" | "not_enrolled" | "spoiler_locked" | "invalid_input";

export type WorkbenchResult =
  | { readonly ok: true; readonly workbench: ReadingWorkbenchDto }
  | { readonly ok: false; readonly reason: WorkbenchDenial };

function coReaderOptions(
  bubbles: readonly MarginBubbleViewDto[],
): readonly { readonly displayName: string; readonly count: number }[] {
  const counts = new Map<string, number>();
  for (const bubble of bubbles) {
    counts.set(bubble.displayName, (counts.get(bubble.displayName) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([displayName, count]) => ({ displayName, count }))
    .sort(
      (left, right) =>
        right.count - left.count || left.displayName.localeCompare(right.displayName),
    );
}

async function readChapter(
  client: Reader,
  bookId: string,
  chapterIndex: number,
): Promise<ReadingChapterRow | null> {
  const result = await client.execute({
    sql: "SELECT * FROM reading_chapters WHERE book_id = ? AND chapter_index = ? LIMIT 1",
    args: [bookId, chapterIndex],
  });
  const row = result.rows[0];
  return row ? chapterFromRow(row) : null;
}

export async function loadReadingWorkbench(
  client: LibsqlClient,
  actorId: string,
  bookSlug: string,
  chapterIndex: number | null,
): Promise<WorkbenchResult> {
  const book: ReadingBookRow | null = await findReadingBookBySlug(client, bookSlug);
  if (!book || book.status === "taken_down") return { ok: false, reason: "not_found" };

  const enrollment = await findEnrollment(client, book.id, actorId);
  if (!enrollment && book.access_mode !== "concluded_members_readonly") {
    return { ok: false, reason: "not_enrolled" };
  }
  const access: ReadingAccess = accessFor(book, enrollment);

  const shells = await listReadingChapterShells(client, book.id);
  const firstIndex = shells[0]?.chapterIndex ?? 1;
  const lastIndex = shells[shells.length - 1]?.chapterIndex ?? firstIndex;
  const requested =
    chapterIndex === null || chapterIndex === undefined
      ? (enrollment?.last_chapter_index ?? firstIndex)
      : chapterIndex;
  const resolved = Math.min(Math.max(requested, firstIndex), lastIndex);

  if (!isChapterUnlocked(access, resolved)) {
    return {
      ok: false,
      reason: access.enrollment === null ? "not_enrolled" : "spoiler_locked",
    };
  }

  const chapter = await readChapter(client, book.id, resolved);
  if (!chapter) return { ok: false, reason: "not_found" };

  const [tocChapters, bubbleResult] = await Promise.all([
    loadReadingToc(client, book, enrollment),
    listMarginBubbles(client, actorId, { bookSlug: book.slug, chapterIndex: resolved }),
  ]);
  if (!bubbleResult.ok) {
    return {
      ok: false,
      reason: bubbleResult.code === "taken_down" ? "not_found" : bubbleResult.code,
    };
  }
  const bubbles = bubbleResult.bubbles;

  const position = shells.findIndex((shell) => shell.chapterIndex === resolved);
  const prevChapterIndex = position > 0 ? (shells[position - 1]?.chapterIndex ?? null) : null;
  const nextChapterIndex =
    position >= 0 && position < shells.length - 1
      ? (shells[position + 1]?.chapterIndex ?? null)
      : null;

  const completed = enrollment
    ? (JSON.parse(enrollment.completed_chapters_json || "[]") as unknown)
    : [];

  return {
    ok: true,
    workbench: {
      book: {
        slug: book.slug,
        title: book.title,
        bookAuthor: book.book_author,
        accessMode: book.access_mode,
        totalChapters: book.total_chapters,
      },
      viewerEnrollment: {
        isEnrolled: enrollment !== null,
        canWriteBubbles: access.canWriteBubbles,
        lastChapterIndex: enrollment?.last_chapter_index ?? 0,
        lastScrollParagraph: enrollment?.last_scroll_paragraph ?? 0,
        completedChapterIndices: Array.isArray(completed)
          ? completed.filter((entry): entry is number => typeof entry === "number")
          : [],
        spoilerLockEnabled: enrollment?.spoiler_lock_enabled === 1,
      },
      tocChapters,
      currentChapter: {
        chapterIndex: chapter.chapter_index,
        title: chapter.title,
        sanitizedHtml: chapter.sanitized_html,
        wordCount: chapter.word_count,
        prevChapterIndex,
        nextChapterIndex,
        isFinalChapter: chapter.chapter_index >= lastIndex,
      },
      bubbles,
      coReaderOptions: coReaderOptions(bubbles),
    },
  };
}
