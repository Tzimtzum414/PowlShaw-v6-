import type { ReactNode } from "react";
import { Colophon } from "@/components/editorial/Colophon";
import { EditorialHeader } from "@/components/editorial/EditorialHeader";

/**
 * V6 `(editorial)` shell (`00 §4.2`, `02 §2.1`, `D70`, `D74`):
 * `EditorialHeader` + pure `--bg-editorial` canvas + `Colophon` (`EST. 2017`, `关于破晓`, `[ 返扉页 ]`).
 * Zero `headers()` / `cookies()` calls in layout to preserve `cacheComponents` static shells.
 */
export default function EditorialLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div
      data-shell="editorial"
      className="flex min-h-dvh flex-col bg-[var(--bg-editorial)] text-[var(--ink-primary)]"
    >
      <EditorialHeader />
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-[var(--spacing-2)] sm:px-6">
        {children}
      </main>
      <Colophon />
    </div>
  );
}
