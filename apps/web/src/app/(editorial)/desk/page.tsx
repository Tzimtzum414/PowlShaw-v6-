import type { Metadata } from "next";
import { DeskOverviewClient } from "@/components/desk/DeskOverviewClient";
import { SITE_COPY } from "@/config/site-copy";
import { loadDeskOverviewData, requireDeskActor } from "./_data";

export const instant = false;

export const metadata: Metadata = {
  title: SITE_COPY.desk.title,
  robots: { index: false, follow: false },
};

export default async function DeskPage() {
  const actor = await requireDeskActor("/desk");
  const data = await loadDeskOverviewData(actor);
  return <DeskOverviewClient initialData={data} />;
}
