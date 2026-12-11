"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import type { LiteraryClockQuoteDto } from "@powlshaw/contracts";
import { CALVINO_CLOCK_FALLBACK_LINES } from "@/config/site-copy";

/**
 * Per-minute memo shared across mounts. Caching the in-flight promise (not just
 * the response) is what keeps React StrictMode's near-simultaneous double mount
 * down to a single request.
 */
let clockMemo: { hhmm: string; promise: Promise<readonly LiteraryClockQuoteDto[]> } | null = null;

function loadClockQuotes(hhmm: string): Promise<readonly LiteraryClockQuoteDto[]> {
  if (clockMemo?.hhmm === hhmm) return clockMemo.promise;
  const promise = (async () => {
    const res = await fetch(`/api/literary-clock?hhmm=${encodeURIComponent(hhmm)}`);
    if (!res.ok) return [] as readonly LiteraryClockQuoteDto[];
    const payload = (await res.json()) as { quotes?: readonly LiteraryClockQuoteDto[] };
    return payload.quotes ?? ([] as readonly LiteraryClockQuoteDto[]);
  })().catch(() => [] as readonly LiteraryClockQuoteDto[]);
  clockMemo = { hhmm, promise };
  return promise;
}

export interface LiteraryClockWidgetProps {
  readonly initialQuote: LiteraryClockQuoteDto | null;
}

function formatCurrentHhmm(date: Date): { readonly hhmm: string; readonly display: string } {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return { hhmm: `${hours}${minutes}`, display: `${hours}:${minutes}` };
}

function pickCalvinoFallback(hhmm: string): string {
  const h = Number.parseInt(hhmm.slice(0, 2), 10) || 0;
  const m = Number.parseInt(hhmm.slice(2, 4), 10) || 0;
  const index = (h * 60 + m) % CALVINO_CLOCK_FALLBACK_LINES.length;
  return CALVINO_CLOCK_FALLBACK_LINES[index] ?? CALVINO_CLOCK_FALLBACK_LINES[2];
}

/**
 * Pure-Whitespace Literary Clock (`09 §2.2`, `09 §3 R1`, Q5c Scheme 2):
 * - Zero 4-character `"文学时钟"` label; 100% pure whitespace on wide margins (`ps-home-clock-track`).
 * - Queries `GET /api/literary-clock?hhmm=HHMM` on client mount and every minute boundary.
 * - Real corpus quotes highlight `matchedTimePhrase` cleanly and link to `/works/[slug]`;
 *   fallback renders Calvino's 10 *If on a winter's night a traveler* lines with timestamp ONLY.
 */
export function LiteraryClockWidget({ initialQuote }: Readonly<LiteraryClockWidgetProps>) {
  const [quote, setQuote] = useState<LiteraryClockQuoteDto | null>(initialQuote);
  const [clockDisplay, setClockDisplay] = useState<string>(initialQuote?.timeLabel ?? "");
  const [calvinoLine, setCalvinoLine] = useState<string>(CALVINO_CLOCK_FALLBACK_LINES[2]);
  const quoteRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const paragraph = quoteRef.current;
    if (!paragraph) return;

    const updateAlignment = () => {
      const height = paragraph.getBoundingClientRect().height;
      const lineHeight = Number.parseFloat(window.getComputedStyle(paragraph).lineHeight);
      const isSingleLine = lineHeight > 0 && height > 0 && height <= lineHeight * 1.45;
      paragraph.toggleAttribute("data-single-line", isSingleLine);
    };

    updateAlignment();
    if (typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(updateAlignment);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [quote, calvinoLine]);

  useEffect(() => {
    let active = true;

    const syncClock = async () => {
      const { hhmm, display } = formatCurrentHhmm(new Date());
      if (active) {
        setClockDisplay(display);
        setCalvinoLine(pickCalvinoFallback(hhmm));
      }
      try {
        const quotes = await loadClockQuotes(hhmm);
        const matched =
          quotes.find((entry) => entry.kind === "matched" && entry.workSlug !== null) ?? null;
        if (active) {
          setQuote(matched);
        }
      } catch {
        // Keep current quote or deterministic Calvino fallback on offline/abort
      }
    };

    void syncClock();
    const timer = window.setInterval(() => {
      void syncClock();
    }, 60_000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const isCorpusQuote =
    quote !== null &&
    quote.kind === "matched" &&
    quote.workSlug !== null &&
    (quote.quoteBefore.length > 0 ||
      quote.matchedTimePhrase.length > 0 ||
      quote.quoteAfter.length > 0);
  const shownTime = clockDisplay || quote?.timeLabel || "00:00";

  return (
    <section aria-label="当刻引句" className="relative z-[10]">
      <div aria-hidden="true" className="ps-pierced-hairline-1px w-full" />
      <div className="ps-home-track ps-home-clock-band py-5">
        <blockquote className="m-0 grid min-h-[4.2rem] grid-cols-[auto_minmax(0,1fr)] items-center gap-4 px-4 sm:grid-cols-[8.5rem_minmax(0,1fr)_8.5rem] sm:gap-x-4">
          <span className="justify-self-start border-r border-[var(--border-hair)] pr-4 font-[family-name:var(--font-edition-numeral)] text-[1.45rem] leading-none text-[var(--accent-vermilion-ink)] tabular-nums sm:col-start-1 sm:pr-5 sm:text-[1.65rem]">
            {shownTime}
          </span>
          {/* Column span must not depend on `data-single-line`: changing the span
              re-wraps the quote, flips the attribute, and oscillates forever. */}
          <div className="flex min-w-0 flex-col justify-center gap-1.5 sm:col-start-2">
            <p
              ref={quoteRef}
              className="m-0 text-left font-[family-name:var(--font-marginalia)] text-[1.125rem] leading-[1.82] text-[var(--ink-primary)] data-[single-line]:text-center sm:text-[1.18rem]"
            >
              {isCorpusQuote ? (
                <>
                  {quote.quoteBefore}
                  {quote.matchedTimePhrase ? (
                    <strong className="font-semibold text-[var(--ink-primary)]">
                      {quote.matchedTimePhrase}
                    </strong>
                  ) : null}
                  {quote.quoteAfter}
                </>
              ) : (
                calvinoLine
              )}
            </p>
            {isCorpusQuote ? (
              <footer className="flex items-baseline justify-end text-right">
                <Link
                  href={`/works/${encodeURIComponent(quote.workSlug!)}`}
                  className="font-[family-name:var(--font-marginalia)] text-[0.88rem] text-[var(--ink-secondary)] no-underline underline-offset-[0.22em] hover:text-[var(--accent-vermilion-ink)] hover:underline"
                >
                  ——《{quote.workTitle}》
                </Link>
              </footer>
            ) : null}
          </div>
        </blockquote>
      </div>
    </section>
  );
}
