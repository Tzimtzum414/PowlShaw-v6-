/**
 * Co-Reading Progress Sync & Offline Queue (`07 §4 R3`, `modern-web-guidance` `full-session-analytics`).
 *
 * - Uses `fetchLater()` when available, falling back to `navigator.sendBeacon()` (with `text/plain`
 *   payload supported by `POST /api/reading/[slug]/progress`) or `fetch(..., { keepalive: true })`.
 * - Buffers failed/offline updates in `localStorage` and replays them automatically once online;
 *   server-side monotonic `MAX(last_chapter_index)` and set-union `completed_chapters_json` guarantee
 *   safe out-of-order delivery.
 */

const PENDING_QUEUE_KEY = "ps:reading:pending-progress";

export interface ReadingProgressPayload {
  readonly bookSlug: string;
  readonly lastChapterIndex: number;
  readonly lastScrollParagraph: number;
  readonly completedChapterIndices: readonly number[];
  readonly replaceCompleted?: boolean | undefined;
  readonly spoilerLockEnabled?: boolean | undefined;
  readonly clientRecordedAt: string;
}

type FetchLaterFn = (
  input: string,
  init?: RequestInit & { activateAfter?: number },
) => { readonly activated: boolean };

function readPendingQueue(): Record<string, ReadingProgressPayload> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, ReadingProgressPayload>;
  } catch {
    return {};
  }
}

function writePendingQueue(queue: Record<string, ReadingProgressPayload>): void {
  if (typeof window === "undefined") return;
  try {
    const keys = Object.keys(queue);
    if (keys.length === 0) {
      window.localStorage.removeItem(PENDING_QUEUE_KEY);
    } else {
      window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(queue));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function enqueuePendingProgress(payload: ReadingProgressPayload): void {
  const queue = readPendingQueue();
  const prev = queue[payload.bookSlug];
  if (prev && payload.replaceCompleted !== true) {
    const mergedCompleted = Array.from(
      new Set([...prev.completedChapterIndices, ...payload.completedChapterIndices]),
    ).sort((a, b) => a - b);
    queue[payload.bookSlug] = {
      ...payload,
      lastChapterIndex: Math.max(prev.lastChapterIndex, payload.lastChapterIndex),
      lastScrollParagraph:
        payload.lastChapterIndex >= prev.lastChapterIndex
          ? payload.lastScrollParagraph
          : prev.lastScrollParagraph,
      completedChapterIndices: mergedCompleted,
    };
  } else {
    queue[payload.bookSlug] = payload;
  }
  writePendingQueue(queue);
}

export async function postReadingProgress(payload: ReadingProgressPayload): Promise<{
  readonly ok: boolean;
  readonly data?: {
    readonly lastChapterIndex: number;
    readonly lastScrollParagraph: number;
    readonly completedChapterIndices: readonly number[];
    readonly spoilerLockEnabled: boolean;
  };
}> {
  const url = `/api/reading/${encodeURIComponent(payload.bookSlug)}/progress`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      if (res.status >= 500) enqueuePendingProgress(payload);
      return { ok: false };
    }
    const data = (await res.json()) as {
      lastChapterIndex: number;
      lastScrollParagraph: number;
      completedChapterIndices: number[];
      spoilerLockEnabled: boolean;
    };
    const queue = readPendingQueue();
    if (queue[payload.bookSlug]) {
      delete queue[payload.bookSlug];
      writePendingQueue(queue);
    }
    return { ok: true, data };
  } catch {
    enqueuePendingProgress(payload);
    return { ok: false };
  }
}

export async function flushPendingReadingProgress(): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const queue = readPendingQueue();
  const entries = Object.values(queue);
  for (const payload of entries) {
    await postReadingProgress(payload);
  }
}

/**
 * Unload/background beacon flush (`07 §4 R3`):
 * Dispatches synchronously on `visibilitychange` (`hidden`) or `pagehide` via `navigator.sendBeacon`
 * (or `fetchLater` when supported), falling back to `localStorage` queue when offline.
 */
export function sendReadingProgressBeacon(payload: ReadingProgressPayload): boolean {
  if (typeof window === "undefined") return false;
  const url = `/api/reading/${encodeURIComponent(payload.bookSlug)}/progress`;
  const serialized = JSON.stringify(payload);

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    enqueuePendingProgress(payload);
    return false;
  }

  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([serialized], { type: "text/plain;charset=UTF-8" });
      const queued = navigator.sendBeacon(url, blob);
      if (queued) return true;
    }
  } catch {
    // Fall through to fetchLater / keepalive
  }

  try {
    const maybeFetchLater = (globalThis as unknown as { fetchLater?: FetchLaterFn }).fetchLater;
    if (typeof maybeFetchLater === "function") {
      maybeFetchLater(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: serialized,
      });
      return true;
    }
  } catch {
    // Fall through to keepalive fetch
  }

  try {
    void fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: serialized,
      keepalive: true,
    });
    return true;
  } catch {
    enqueuePendingProgress(payload);
    return false;
  }
}
