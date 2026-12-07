import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { CACHE_TAGS, type AuthorProfileViewDto } from "@powlshaw/contracts";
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
    // Malformed slugs fail closed below
  }
  const handle = await getDatabase();
  return loadAuthorProfile(handle.client, slug);
}

export async function generateMetadata({
  params,
}: Readonly<{ params: Promise<{ slug: string }> }>): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getCachedAuthorProfile(slug);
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
  const profile = await getCachedAuthorProfile(slug);
  if (!profile) {
    notFound();
  }
  return <AuthorProfileClient profile={profile} />;
}
