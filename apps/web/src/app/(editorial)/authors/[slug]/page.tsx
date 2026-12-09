import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { CACHE_TAGS, isCacheTag, type AuthorProfileViewDto } from "@powlshaw/contracts";
import { getDatabase } from "@/server/db";
import { loadAuthorProfile } from "@/server/auth/author-profile";
import { AuthorProfileClient } from "@/components/editorial/AuthorProfileClient";

export const instant = false;

/**
 * Pure stateless `'use cache'` loader for `/authors/[slug]` (`03 §3.2`, `03 §6`).
 * Never reads cookies or headers during SSR; owner private-drawer check is strictly client on-demand.
 */
async function getCachedAuthorProfile(slug: string): Promise<AuthorProfileViewDto | null> {
  "use cache";
  cacheLife("hours");
  try {
    cacheTag(CACHE_TAGS.author(slug));
  } catch {
    return null;
  }
  const handle = await getDatabase();
  const profile = await loadAuthorProfile(handle.client, slug);
  if (profile) {
    // Sol Tickets #10/#11/#12: bind cached author profile to displayed `work:<slug>` tags
    // (capped well within Next.js 16's 128-tag-per-call limit) so D22 takedown / visibility
    // narrowing invalidates referencing author pages without unbounded pending-tag fanout.
    const referencedWorkSlugs = new Set<string>();
    for (const work of profile.works) {
      if (work.slug) referencedWorkSlugs.add(work.slug);
    }
    for (const review of profile.reviews) {
      if (review.workSlug) referencedWorkSlugs.add(review.workSlug);
    }
    for (const mark of profile.readingMarks) {
      if (mark.targetType === "work" && mark.slug) referencedWorkSlugs.add(mark.slug);
    }
    const workTags: string[] = [];
    for (const workSlug of referencedWorkSlugs) {
      if (workTags.length >= 120) break;
      try {
        workTags.push(CACHE_TAGS.work(workSlug));
      } catch {
        // Ignore non-standard historical slugs
      }
    }
    if (workTags.length > 0) {
      cacheTag(...workTags);
    }
  }
  return profile;
}

export async function generateMetadata({
  params,
}: Readonly<{ params: Promise<{ slug: string }> }>): Promise<Metadata> {
  const { slug } = await params;
  const profile = isCacheTag(`author:${slug}`) ? await getCachedAuthorProfile(slug) : null;
  if (!profile) {
    return { robots: { index: false, follow: false } };
  }
  return {
    title: profile.author.displayName,
    description: profile.author.bioMarkdown.slice(0, 140) || profile.author.displayName,
    robots: {
      index: profile.author.allowRobotsIndex,
      follow: profile.author.allowRobotsIndex,
    },
  };
}

export default async function AuthorProfilePage({
  params,
}: Readonly<{ params: Promise<{ slug: string }> }>) {
  const { slug } = await params;
  const profile = isCacheTag(`author:${slug}`) ? await getCachedAuthorProfile(slug) : null;
  if (!profile) {
    notFound();
  }
  return <AuthorProfileClient profile={profile} />;
}
