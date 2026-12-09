import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { loadSalonPortalPageData } from "@/app/(editorial)/salon/_data";
import { SalonLoadingFallback } from "@/components/salon/SalonLoadingFallback";
import { SalonPortalClient } from "@/components/salon/SalonPortalClient";
import { getResolvedSiteCopyCached } from "@/lib/ui/site-copy-server";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const copy = await getResolvedSiteCopyCached();
  return {
    title: copy.pages.salon.title,
    description: copy.pages.salon.lead,
    robots: { index: false, follow: false },
  };
}

async function SalonPortalStream() {
  const { view } = await loadSalonPortalPageData();
  return <SalonPortalClient view={view} />;
}

export default async function SalonPortalPage() {
  await connection();
  return (
    <Suspense fallback={<SalonLoadingFallback variant="portal" />}>
      <SalonPortalStream />
    </Suspense>
  );
}
