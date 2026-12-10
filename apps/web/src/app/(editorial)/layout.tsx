import type { ReactNode } from "react";
import { BackToTopButton } from "@/components/editorial/BackToTopButton";
import { Colophon } from "@/components/editorial/Colophon";
import { EditorialHeader } from "@/components/editorial/EditorialHeader";
import { EditorialZoneScope } from "@/components/editorial/EditorialZoneScope";
import { getResolvedSiteCopyCached } from "@/lib/ui/site-copy-server";

/**
 * V6 `(editorial)` shell (`02 §2.1, §3.1`, `D70`, `D74`):
 * - Single-layer `58px` sticky translucent masthead + four switchable papers + dynamic Layer 2 zone scoping
 * - `overflow-x-clip` preserves `position: sticky` while allowing hero architectural bleeds with zero horizontal scroll
 * - Zero `headers()` / `cookies()` / `usePathname()` calls in layout; reads cached `'use cache'` site copy safely
 */
export default async function EditorialLayout({ children }: Readonly<{ children: ReactNode }>) {
  const siteCopy = await getResolvedSiteCopyCached();

  return (
    <EditorialZoneScope>
      <EditorialHeader />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pt-[var(--spacing-1)] pb-[var(--spacing-2)] sm:px-6">
        {children}
      </main>
      <Colophon colophonCopy={siteCopy.chrome.colophon} />
      <BackToTopButton />
    </EditorialZoneScope>
  );
}
