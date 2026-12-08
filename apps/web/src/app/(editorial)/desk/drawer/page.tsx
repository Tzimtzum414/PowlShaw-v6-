import type { Metadata } from "next";
import { loadDeskOverviewData, requireDeskActor } from "@/app/(editorial)/desk/_data";
import { PrivateDrawerClient } from "@/components/desk/PrivateDrawerClient";
import { SITE_COPY } from "@/config/site-copy";
import { getDatabase } from "@/server/db";
import { loadPrivateDrawer } from "@/server/reading/drawer";

export const instant = false;

export const metadata: Metadata = {
  title: SITE_COPY.desk.drawer.title,
  robots: { index: false, follow: false },
};

export default async function DeskDrawerPage() {
  const actor = await requireDeskActor("/desk/drawer");
  const handle = await getDatabase();
  const [overview, drawer] = await Promise.all([
    loadDeskOverviewData(actor),
    loadPrivateDrawer(handle.client, actor.id),
  ]);

  const workDrafts = overview.works
    .filter(
      (work): work is typeof work & { visibility: "draft" | "pending_review" } =>
        work.visibility === "draft" || work.visibility === "pending_review",
    )
    .map((work) => ({
      id: work.id,
      title: work.title,
      motifTag: work.motifTag,
      wordCount: work.wordCount,
      visibility: work.visibility,
      updatedAt: work.updatedAt,
    }));

  const authors = overview.authors.map((author) => ({
    slug: author.slug,
    displayName: author.displayName,
  }));

  return <PrivateDrawerClient workDrafts={workDrafts} drawer={drawer} authors={authors} />;
}
