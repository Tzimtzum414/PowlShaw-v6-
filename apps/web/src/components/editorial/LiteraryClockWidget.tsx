"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { LiteraryClockQuoteDto } from "@powlshaw/contracts";
import { CALVINO_CLOCK_FALLBACK_LINES } from "@/config/site-copy";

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

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const syncClock = async () => {
      const { hhmm, display } = formatCurrentHhmm(new Date());
      if (active) {
        setClockDisplay(display);
        setCalvinoLine(pickCalvinoFallback(hhmm));
      }
      try {
        const res = await fetch(`/api/literary-clock?hhmm=${encodeURIComponent(hhmm)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { quotes?: readonly LiteraryClockQuoteDto[] };
        const matched =
          data.quotes?.find((entry) => entry.kind === "matched" && entry.workSlug !== null) ?? null;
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
      controller.abort();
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
      <div className="ps-home-clock-track py-5">
        <blockquote className="m-0 flex min-h-[4.2rem] flex-col justify-center gap-1.5">
          {isCorpusQuote ? (
            <>
              <p className="m-0 font-[family-name:var(--font-marginalia)] text-[1rem] leading-[1.82] text-[var(--ink-primary)]">
                「{quote.quoteBefore}
                {quote.matchedTimePhrase ? (
                  <strong className="font-semibold text-[var(--ink-primary)]">
                    {quote.matchedTimePhrase}
                  </strong>
                ) : null}
                {quote.quoteAfter}」
              </p>
              <footer className="flex items-baseline justify-end gap-3 text-right">
                <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                  {shownTime}
                </span>
                <Link
                  href={`/works/${encodeURIComponent(quote.workSlug!)}`}
                  className="font-[family-name:var(--font-marginalia)] text-[0.88rem] text-[var(--ink-secondary)] no-underline underline-offset-[0.22em] hover:text-[var(--accent-vermilion-ink)] hover:underline"
                >
                  ——《{quote.workTitle}》
                </Link>
              </footer>
            </>
          ) : (
            <>
              <p className="m-0 font-[family-name:var(--font-marginalia)] text-[1rem] leading-[1.82] text-[var(--ink-primary)]">
                {calvinoLine}
              </p>
              <footer className="flex items-baseline justify-end text-right">
                <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                  {shownTime}
                </span>
              </footer>
            </>
          )}
        </blockquote>
      </div>
    </section>
  );
}
