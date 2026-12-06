import { ViewTransition } from "react";
import type { Metadata } from "next";
import { PROLOGUE_EPIGRAPH_INIT_SCRIPT, PROLOGUE_EPIGRAPH_LEAD } from "@powlshaw/contracts";
import { BrandMark } from "@/components/primitives/BrandMark";
import { DayNightPaperPopover } from "@/components/primitives/DayNightPaperPopover";
import { GateFrameButton } from "@/components/primitives/GateFrameButton";
import { DEFAULT_EPIGRAPH_POOL, SITE_COPY } from "@/config/site-copy";

export const metadata: Metadata = {
  title: {
    absolute: SITE_COPY.chrome.siteTitle,
  },
  description: SITE_COPY.prologue.brandSubtitle,
  robots: { index: true, follow: true },
};

export default function ProloguePage() {
  const copy = SITE_COPY.prologue;
  const fallbackEpigraph = DEFAULT_EPIGRAPH_POOL[0];
  const hasLead = fallbackEpigraph.startsWith(PROLOGUE_EPIGRAPH_LEAD);
  const initialLead = hasLead ? PROLOGUE_EPIGRAPH_LEAD : "";
  const initialBody = hasLead
    ? fallbackEpigraph.slice(PROLOGUE_EPIGRAPH_LEAD.length)
    : fallbackEpigraph;
  const serializedPool = JSON.stringify(DEFAULT_EPIGRAPH_POOL).replace(/</g, "\\u003c");

  return (
    <main
      data-shell="prologue"
      data-zone="prologue"
      className="flex min-h-dvh flex-col justify-between bg-[var(--bg-page)] px-6 py-6 sm:px-10"
    >
      <div className="flex justify-end">
        <DayNightPaperPopover />
      </div>

      <section className="mx-auto flex w-full max-w-[38rem] flex-col items-center text-center">
        <div className="mb-[var(--spacing-h)] scale-[0.86] sm:scale-100">
          <BrandMark
            size={56}
            enableViewTransition
            interactiveHover={false}
            ariaLabel={copy.sealAriaLabel}
          />
        </div>

        <ViewTransition name="ps-brand-wordmark" share="ps-bird-morph" default="none">
          <h1 className="m-0 w-fit font-[family-name:var(--font-display-serif)] text-[1.95rem] font-normal tracking-[0.03em] text-[var(--ink-primary)]">
            <span>{copy.brandTitle}</span>{" "}
            <span
              lang="en"
              className="tracking-[0.06em]"
              style={{ fontVariantCaps: "all-small-caps" }}
            >
              {copy.brandLatin}
            </span>
          </h1>
        </ViewTransition>

        <p
          id="ps-epigraph"
          data-epigraph-index="0"
          suppressHydrationWarning
          className="my-[var(--spacing-1)] flex min-h-[calc(2*var(--lh))] max-w-[28rem] items-center justify-center font-[family-name:var(--font-marginalia)] text-[0.95rem]"
        >
          <span>
            <span
              id="ps-epigraph-lead"
              className="text-[var(--ink-muted)]"
              suppressHydrationWarning
            >
              {initialLead}
            </span>
            <span
              id="ps-epigraph-body"
              className="text-[var(--ink-primary)]"
              suppressHydrationWarning
            >
              {initialBody}
            </span>
          </span>
        </p>
        <script
          id="ps-epigraph-pool"
          type="application/json"
          dangerouslySetInnerHTML={{ __html: serializedPool }}
        />
        <script dangerouslySetInnerHTML={{ __html: PROLOGUE_EPIGRAPH_INIT_SCRIPT }} />

        <nav
          aria-label={copy.brandSubtitle}
          className="mt-[var(--spacing-h)] flex flex-col items-center gap-[var(--spacing-h)] sm:flex-row sm:gap-6"
        >
          <GateFrameButton href="/home" variant="primary" birdReturnTransition>
            {copy.primaryActionLabel}
          </GateFrameButton>
          <GateFrameButton href="/wander" variant="secondary" birdReturnTransition>
            {copy.secondaryActionLabel}
          </GateFrameButton>
        </nav>
      </section>

      <footer
        lang="en"
        className="text-center font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] text-[var(--ink-muted)] tabular-nums"
      >
        {copy.colophonLabel}
      </footer>
    </main>
  );
}
