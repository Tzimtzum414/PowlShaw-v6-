"use client";

import { Suspense, type ReactNode } from "react";
import { BinderyDock } from "@/components/bindery/BinderyDock";
import { resolveZoneForPathname } from "@/config/zone-tokens";
import { useClientPathname } from "@/lib/ui/client-pathname";
import { useTrackNavigationHistory } from "@/lib/ui/nav-history";

export interface EditorialZoneScopeProps {
  readonly children: ReactNode;
}

function NavigationHistoryTracker() {
  useTrackNavigationHistory();
  return null;
}

/**
 * Dynamic Layer 2 five-zone scoping wrapper (`02 §3.2`, `zone-tokens.ts`).
 * Resolves `data-zone` (`core | salon | wander | works`) on the client shell without forcing
 * `headers()`/`cookies()` reads into `(editorial)/layout.tsx`.
 * Also mounts the sitewide `<BinderyDock />` (renders `null` when basket is empty).
 */
export function EditorialZoneScope({ children }: Readonly<EditorialZoneScopeProps>) {
  const pathname = useClientPathname();
  const zone = resolveZoneForPathname(pathname);

  return (
    <div
      data-shell="editorial"
      data-zone={zone}
      className="flex min-h-dvh flex-col overflow-x-clip bg-[var(--bg-page)] text-[var(--ink-primary)]"
    >
      <Suspense fallback={null}>
        <NavigationHistoryTracker />
      </Suspense>
      {children}
      <BinderyDock />
    </div>
  );
}
