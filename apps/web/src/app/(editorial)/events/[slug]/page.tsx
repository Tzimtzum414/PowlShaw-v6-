import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { loadEventVolumePageBundle } from "@/app/(editorial)/_lib/events-data";
import { EventVolumeClient } from "@/components/events/EventVolumeClient";
import { getResolvedSiteCopyCached } from "@/lib/ui/site-copy-server";
import { getDatabase } from "@/server/db";
import { loadEventRowBySlug } from "@/server/events/queries";

export const instant = false;

export async function generateMetadata({
  params,
}: Readonly<{ params: Promise<{ slug: string }> }>): Promise<Metadata> {
  const { slug } = await params;
  const [siteCopy, bundle] = await Promise.all([
    getResolvedSiteCopyCached(),
    loadEventVolumePageBundle({ category: "special_event", targetParam: slug }),
  ]);
  if (!bundle) {
    return { title: siteCopy.pages.events.title, robots: { index: false, follow: false } };
  }
  return {
    title: bundle.volume.event.title,
    description: siteCopy.pages.events.lead,
    robots: { index: false, follow: false },
  };
}

export default async function EventSlugPage({
  params,
}: Readonly<{ params: Promise<{ slug: string }> }>) {
  const { slug } = await params;
  const [siteCopy, bundle] = await Promise.all([
    getResolvedSiteCopyCached(),
    loadEventVolumePageBundle({ category: "special_event", targetParam: slug }),
  ]);

  if (!bundle) {
    const handle = await getDatabase();
    const fallbackRow = await loadEventRowBySlug(handle.client, slug);
    if (fallbackRow && fallbackRow.category === "powlshaw_main") {
      const target =
        fallbackRow.edition_number !== null ? String(fallbackRow.edition_number) : fallbackRow.slug;
      redirect(`/powlshaw/${encodeURIComponent(target)}`);
    }
    notFound();
  }

  return (
    <EventVolumeClient
      category="special_event"
      volume={bundle.volume}
      wheelItems={bundle.wheelItems}
      activeWheelId={bundle.activeWheelId}
      anthologySlugs={bundle.anthologySlugs}
      askboxItems={bundle.askboxItems}
      workOptions={bundle.workOptions}
      isBlindImmediate={bundle.isBlindImmediate}
      siteCopy={siteCopy}
    />
  );
}
