import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadEventVolumePageBundle } from "@/app/(editorial)/_lib/events-data";
import { EventVolumeClient } from "@/components/events/EventVolumeClient";
import { EmptyState, RouteHeadingFocus } from "@/components/primitives";
import { P4_UI_COPY } from "@/config/site-copy";
import { getResolvedSiteCopyCached } from "@/lib/ui/site-copy-server";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const copy = await getResolvedSiteCopyCached();
  return {
    title: copy.pages.powlshaw.title,
    description: copy.pages.powlshaw.lead,
    robots: { index: true, follow: true },
  };
}

export default async function PowlshawIndexPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ edition?: string; slug?: string }> }>) {
  const query = await searchParams;
  const requestedEdition =
    typeof query.edition === "string" && query.edition.trim().length > 0
      ? query.edition.trim()
      : typeof query.slug === "string" && query.slug.trim().length > 0
        ? query.slug.trim()
        : null;
  if (requestedEdition) {
    redirect(`/powlshaw/${encodeURIComponent(requestedEdition)}`);
  }

  const [siteCopy, bundle] = await Promise.all([
    getResolvedSiteCopyCached(),
    loadEventVolumePageBundle({ category: "powlshaw_main" }),
  ]);

  if (!bundle) {
    return (
      <div className="mx-auto max-w-[900px] border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] px-6 py-10">
        <RouteHeadingFocus targetId="powlshaw-empty-heading" />
        <h1
          id="powlshaw-empty-heading"
          tabIndex={-1}
          className="m-0 mb-6 font-[family-name:var(--font-display-serif)] text-[1.8rem] font-normal text-[var(--ink-primary)] outline-none"
        >
          {siteCopy.pages.powlshaw.title}
        </h1>
        <EmptyState message={P4_UI_COPY.events.emptyMainEvents} />
      </div>
    );
  }

  const numeral =
    bundle.volume.event.editionNumber !== null
      ? String(bundle.volume.event.editionNumber)
      : undefined;

  return (
    <EventVolumeClient
      category="powlshaw_main"
      volume={bundle.volume}
      wheelItems={bundle.wheelItems}
      activeWheelId={bundle.activeWheelId}
      anthologySlugs={bundle.anthologySlugs}
      askboxItems={bundle.askboxItems}
      workOptions={bundle.workOptions}
      isBlindImmediate={bundle.isBlindImmediate}
      focusViewTransitionName={numeral ? `ps-edition-${numeral}` : undefined}
      siteCopy={siteCopy}
    />
  );
}
