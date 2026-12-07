import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WorkReadingClient } from "@/components/book/WorkReadingClient";
import { resolveCachedPublicWorkMetadata, resolveWorkReadingPageView } from "../../_loader";

export const instant = false;

export async function generateMetadata({
  params,
}: Readonly<{ params: Promise<{ slug: string; chapterSlug: string }> }>): Promise<Metadata> {
  const { slug } = await params;
  const meta = await resolveCachedPublicWorkMetadata(slug);
  if (!meta) {
    return { robots: { index: false, follow: false } };
  }
  return {
    title: meta.title,
    description: meta.description,
    robots: { index: meta.allowRobotsIndex, follow: meta.allowRobotsIndex },
  };
}

export default async function WorkChapterPage({
  params,
}: Readonly<{ params: Promise<{ slug: string; chapterSlug: string }> }>) {
  const { slug, chapterSlug } = await params;
  const view = await resolveWorkReadingPageView(slug, chapterSlug);
  if (!view) {
    notFound();
  }
  return <WorkReadingClient view={view} />;
}
