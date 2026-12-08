import type { Metadata } from "next";
import { connection } from "next/server";
import { RouteHeadingFocus } from "@/components/primitives/RouteHeadingFocus";
import { getLabHallViewCached } from "@/server/salon";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const view = await getLabHallViewCached();
  return {
    title: view.title,
    description: view.lead,
    robots: { index: false, follow: false },
  };
}

/**
 * `/lab` Static Editorial Catalog Hall (`08 §3.4`, `D73`):
 * - Strictly 7 non-clickable typographic entries from `getLabHallViewCached()` (zero DB queries).
 * - Zero `<a>` links, zero interactive hover cursors, zero `/lab/*` subroutes.
 * - Elevated pure-white sheet (`--bg-sheet`) with `2px` vermilion top bar (`core` zone).
 */
export default async function LabHallPage() {
  await connection();
  const view = await getLabHallViewCached();

  return (
    <div
      data-zone="core"
      className="mx-auto w-full max-w-[960px] border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-5 py-7 sm:px-9 sm:py-10"
    >
      <RouteHeadingFocus targetId="lab-hall-heading" />

      <header className="border-b border-[var(--border-hair)] pb-6">
        <p className="m-0 mb-2 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.18em] text-[var(--accent-vermilion-ink)] uppercase">
          {view.eyebrow}
        </p>
        <h1
          id="lab-hall-heading"
          tabIndex={-1}
          className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.7rem,3vw,2.25rem)] leading-[1.28] font-normal tracking-[0.04em] text-[var(--ink-primary)] outline-none"
        >
          {view.title}
        </h1>
        <p className="mt-3 mb-0 max-w-[44rem] font-[family-name:var(--font-body-serif)] text-[0.95rem] leading-[1.86] text-[var(--ink-secondary)]">
          {view.lead}
        </p>
      </header>

      <ol className="m-0 mt-7 grid list-none grid-cols-1 gap-x-8 gap-y-0 divide-y divide-[var(--border-hair)] p-0 lg:grid-cols-2 lg:divide-y-0">
        {view.items.map((item, idx) => {
          const isPlanning = item.status === "planning";
          const numeral = String(idx + 1).padStart(2, "0");
          return (
            <li
              key={item.id}
              data-lab-id={item.id}
              data-lab-status={item.status}
              className="flex flex-col justify-between gap-2.5 py-5 select-text lg:border-b lg:border-[var(--border-hair)]"
            >
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex items-baseline gap-3">
                  <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                    {numeral}
                  </span>
                  <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.12rem] font-normal tracking-[0.03em] text-[var(--ink-primary)]">
                    {item.title}
                  </h2>
                </div>
                <span
                  className={`shrink-0 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] ${
                    isPlanning ? "text-[var(--accent-vermilion-ink)]" : "text-[var(--ink-muted)]"
                  }`}
                >
                  {item.statusLabel}
                </span>
              </div>
              <p className="m-0 pl-[2.15rem] font-[family-name:var(--font-body-serif)] text-[0.9rem] leading-[1.82] text-[var(--ink-secondary)]">
                {item.lead}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
