"use client";

import { useState, type ReactNode } from "react";
import { SITE_COPY, SPECIMEN_COPY } from "@/config/site-copy";
import { PaperDrawer } from "@/components/primitives/overlays";

export interface BookThreeColumnWorkbenchProps {
  leftToc: ReactNode;
  rightAside: ReactNode;
  children: ReactNode;
}

/**
 * Three-column inner-book reading & co-reading workbench (`02 §3.2, §R0`, `D35`, `D57`, `D64`):
 * - `xl (>= 1280px)`: Left TOC `13.5rem (216px)` + Center Sheet (`max-w-[720px]` at `1280–1439px` with `1.5rem` inline padding,
 *   `max-w-[808px]` at `>= 1440px` with `4rem` inline padding; `216 + 16 + 720 + 16 + 248 = 1216px <= 1280px`) + Right Corridor `15.5rem (248px)`
 * - `lg (1024–1279px)`: Left TOC collapses into left `PaperDrawer`; Center Sheet + Right Corridor stay open
 * - `< 1024px`: Both sidebars collapse into `PaperDrawer`s, protecting the central `--measure-book` prose column
 */
export function BookThreeColumnWorkbench({
  leftToc,
  rightAside,
  children,
}: Readonly<BookThreeColumnWorkbenchProps>) {
  const [tocOpen, setTocOpen] = useState(false);
  const [asideOpen, setAsideOpen] = useState(false);

  return (
    <div data-workbench="three-column" className="mx-auto w-full max-w-[1344px] px-0 sm:px-4">
      {/* < 1280px Collapsible Sidebar Triggers (`min-height: 44px`) */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-4 font-[family-name:var(--font-ui)] text-[0.8rem] sm:px-0 xl:hidden">
        <button
          type="button"
          onClick={() => setTocOpen(true)}
          className="inline-flex min-h-[44px] cursor-pointer items-center bg-[var(--bg-book-page)] border border-[var(--border-hair)] px-3 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
        >
          [ {SITE_COPY.chrome.readerBar.toc} ]
        </button>
        <button
          type="button"
          onClick={() => setAsideOpen(true)}
          className="inline-flex min-h-[44px] cursor-pointer items-center bg-[var(--bg-book-page)] border border-[var(--border-hair)] px-3 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] lg:hidden"
        >
          [ {SITE_COPY.chrome.readerBar.bubblesToggle} ]
        </button>
      </div>

      <div className="flex items-start justify-center gap-4">
        {/* Left TOC Rail: Fixed `13.5rem` (216px), strictly root-rem decoupled from `--book-font-size` */}
        <aside
          aria-label={SPECIMEN_COPY.bookWorkbench.tocHeading}
          style={{ fontSize: "1rem" }}
          className="sticky top-[calc(var(--shell-total-h)+16px)] hidden w-[var(--col-nav)] shrink-0 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4 xl:block"
        >
          {leftToc}
        </aside>

        {/* Center Floating Book Sheet: clamped to `720px` on `1280–1439px` (`1.5rem` padding) and `808px` on `>=1440px` (`4rem` padding) */}
        <article
          style={{ fontSize: "var(--book-font-size)" }}
          className="min-w-0 flex-1 max-w-[808px] bg-[var(--bg-book-page)] px-[var(--page-padding-inline)] pt-[var(--page-padding-top)] pb-[var(--page-padding-bottom)] lg:border lg:border-[var(--border-hair)] max-[1439px]:xl:max-w-[720px]"
        >
          <div className="mx-auto max-w-[var(--measure-book)]">{children}</div>
        </article>

        {/* Right Marginalia Corridor: Fixed `15.5rem` (248px) width, inner font scales via `--font-marginalia-size: max(12.5px, 0.8em)` */}
        <aside
          aria-label={SPECIMEN_COPY.bookWorkbench.asideHeading}
          style={{ fontSize: "var(--book-font-size)" }}
          className="sticky top-[calc(var(--shell-total-h)+16px)] hidden w-[var(--col-aside)] shrink-0 border border-[var(--border-hair)] bg-[var(--bg-book-page)] p-4 lg:block"
        >
          <div className="font-[family-name:var(--font-marginalia)] text-[length:var(--font-marginalia-size)] leading-[1.75] text-[var(--ink-secondary)]">
            {rightAside}
          </div>
        </aside>
      </div>

      <PaperDrawer
        open={tocOpen}
        onClose={() => setTocOpen(false)}
        title={SPECIMEN_COPY.bookWorkbench.tocHeading}
        side="left"
      >
        {leftToc}
      </PaperDrawer>

      <PaperDrawer
        open={asideOpen}
        onClose={() => setAsideOpen(false)}
        title={SPECIMEN_COPY.bookWorkbench.asideHeading}
        side="bottom"
      >
        <div className="font-[family-name:var(--font-marginalia)] text-[length:var(--font-marginalia-size)] leading-[1.75] text-[var(--ink-secondary)]">
          {rightAside}
        </div>
      </PaperDrawer>
    </div>
  );
}
