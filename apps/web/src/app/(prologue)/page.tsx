import { ViewTransition } from "react";
import type { Metadata } from "next";
import { PROLOGUE_EPIGRAPH_INIT_SCRIPT, PROLOGUE_EPIGRAPH_LEAD } from "@powlshaw/contracts";
import { BrandMark } from "@/components/primitives/BrandMark";
import { DayNightToggle } from "@/components/primitives/DayNightToggle";
import { GateFrameButton } from "@/components/primitives/GateFrameButton";
import { PaperSchemePopover } from "@/components/primitives/PaperSchemePopover";
import { PrologueAudioFeather } from "@/components/primitives/PrologueAudioFeather";
import {
  DEFAULT_EPIGRAPH_POOL,
  DEFAULT_PROLOGUE_AUDIO_ASSET_KEY,
  SITE_COPY,
} from "@/config/site-copy";
import { STATIC_PROLOGUE_AUDIO_PATH } from "@/lib/ui/prologue-audio-manifest.generated";

export const metadata: Metadata = {
  title: {
    absolute: SITE_COPY.chrome.siteTitle,
  },
  description: SITE_COPY.prologue.brandSubtitle,
  robots: { index: true, follow: true },
};

/*
 * Prologue vertical-spine composition (`09 §2.1`, `02 §5.1.1`, `refactoring-ui §2.1 / §3.6`):
 * - Hierarchy: (1) Brand seal + wordmark (`--ink-primary`), (2) balanced two-line dual-ink Kai
 *   epigraph (`--ink-muted` lead + `--ink-primary` body), (3) equal-width stacked dual gates
 *   (`进入质明集` primary above `空房间` secondary), (4) mono colophon (`--ink-muted`).
 * - Spacing rhythm: outer group gaps (`mt-7/8`, `mt-9/10`) strictly exceed inner pair gaps
 *   (`gap-3.5/4` inside identity, `gap-5` between stacked offset-hairline gates).
 */
export default function ProloguePage() {
  const copy = SITE_COPY.prologue;
  const fallbackEpigraph = DEFAULT_EPIGRAPH_POOL[0];
  const hasLead = fallbackEpigraph.startsWith(PROLOGUE_EPIGRAPH_LEAD);
  const initialLead = hasLead ? PROLOGUE_EPIGRAPH_LEAD : "";
  const initialBody = hasLead
    ? fallbackEpigraph.slice(PROLOGUE_EPIGRAPH_LEAD.length)
    : fallbackEpigraph;
  const serializedPool = JSON.stringify(DEFAULT_EPIGRAPH_POOL).replace(/</g, "\\u003c");
  const audioAssetKey = DEFAULT_PROLOGUE_AUDIO_ASSET_KEY ?? STATIC_PROLOGUE_AUDIO_PATH;

  return (
    <main
      data-shell="prologue"
      data-zone="prologue"
      className="grid min-h-dvh grid-rows-[auto_1fr_auto] bg-[var(--bg-page)] px-6 py-5 sm:px-10 sm:py-7"
    >
      <div className="flex min-h-11 items-center justify-end gap-1.5 sm:min-h-9">
        <PaperSchemePopover />
        <DayNightToggle />
      </div>

      <section
        aria-labelledby="ps-prologue-title"
        className="mx-auto flex w-full max-w-[30rem] flex-col items-center justify-center pt-6 pb-14 text-center sm:pt-8 sm:pb-20"
      >
        <header className="flex flex-col items-center gap-3.5 sm:gap-4">
          <div className="scale-[0.86] sm:scale-100">
            <BrandMark size={56} enableViewTransition ariaLabel={copy.sealAriaLabel} />
          </div>

          <ViewTransition name="ps-brand-wordmark" share="ps-bird-morph" default="none">
            <h1
              id="ps-prologue-title"
              className="m-0 w-fit font-[family-name:var(--font-display-serif)] text-[1.75rem] leading-[1.2] font-normal tracking-[0.04em] text-[var(--ink-primary)] sm:text-[2rem]"
            >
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
        </header>

        <p
          id="ps-epigraph"
          data-epigraph-index="0"
          suppressHydrationWarning
          className="ps-epigraph-balance m-0 mt-7 flex min-h-[calc(2*var(--lh))] max-w-[22.5rem] items-center justify-center font-[family-name:var(--font-marginalia)] text-[0.95rem] leading-[1.85] sm:mt-8"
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

        <nav aria-label={copy.brandSubtitle} className="mt-9 flex w-full justify-center sm:mt-10">
          <ul className="m-0 inline-grid min-w-[min(100%,14rem)] max-w-full list-none grid-cols-1 gap-5 p-0">
            <li>
              <GateFrameButton
                href="/home"
                variant="primary"
                birdReturnTransition
                className="w-full"
              >
                {copy.primaryActionLabel}
              </GateFrameButton>
            </li>
            <li>
              <GateFrameButton
                href="/wander"
                variant="secondary"
                birdReturnTransition
                className="w-full"
              >
                {copy.secondaryActionLabel}
              </GateFrameButton>
            </li>
          </ul>
        </nav>
      </section>

      <footer className="grid min-h-11 grid-cols-[minmax(44px,1fr)_auto_minmax(44px,1fr)] items-center gap-2 sm:min-h-9">
        <span aria-hidden="true" />
        <span
          lang="en"
          className="text-center font-[family-name:var(--font-mono)] text-[0.75rem] leading-none tracking-[0.08em] text-[var(--ink-muted)] tabular-nums"
        >
          {copy.colophonLabel}
        </span>
        <div className="flex justify-end">
          <PrologueAudioFeather
            audioAssetKey={audioAssetKey}
            ariaLabel={copy.audioToggleAriaLabel}
          />
        </div>
      </footer>
    </main>
  );
}
