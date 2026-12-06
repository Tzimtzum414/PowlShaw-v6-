import type { Metadata } from "next";
import { SITE_COPY } from "@/config/site-copy";
import { HomeEditorialExperience } from "@/components/editorial/HomeEditorialExperience";

export const metadata: Metadata = {
  title: SITE_COPY.chrome.nav.powlshaw,
  description: SITE_COPY.chrome.siteDescription,
  robots: { index: true, follow: true },
};

export default function HomePage() {
  return <HomeEditorialExperience />;
}
