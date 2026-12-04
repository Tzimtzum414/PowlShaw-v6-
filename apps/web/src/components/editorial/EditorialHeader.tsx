"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { formatSiteCopy, SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";
import { PaperDialog, PaperDrawer } from "@/components/primitives/overlays";
import { ThemeToggleButton } from "@/components/primitives/ThemeToggleButton";
import { useRoutePopoverCleanup } from "@/lib/ui/view-transition";

export interface EditorialHeaderProps {
  publishedCount?: number;
}

const EDITORIAL_CHANNELS = [
  { key: "powlshaw", href: "/powlshaw" },
  { key: "events", href: "/events" },
  { key: "reading", href: "/reading" },
  { key: "salon", href: "/salon" },
  { key: "lore", href: "/lore" },
  { key: "archive", href: "/archive" },
] as const;

/**
 * `(editorial)` zero-CLS responsive masthead (`02 §3.2, §R6`, `D45`, `D60`, `D63`):
 * - Constant `28px` issue eyebrow + `64px` main masthead = `92px` physical height
 * - Strictly ZERO icons in masthead or mobile drawer (Redline #6 / `D60`)
 * - `< 1024px` collapses channels into right-side `[ 目录 ]` paper drawer (`min-height: 44px` hit areas)
 * - Deduplicates `view-transition-name`: ONLY the visible header `BrandMark` mounts `enableViewTransition`
 */
export function EditorialHeader({ publishedCount = 0 }: Readonly<EditorialHeaderProps>) {
  useRoutePopoverCleanup();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const { eyebrow, nav, searchModal } = SITE_COPY.chrome;
  const eyebrowStatus = formatSiteCopy(eyebrow.offseasonTemplate, {
    count: publishedCount.toLocaleString("en-US"),
  });

  return (
    <>
      <header className="sticky top-0 z-[100] h-[92px] border-b border-[var(--border-hair)] bg-[var(--bg-editorial)]">
        {/* 28px Issue Eyebrow */}
        <div className="mx-auto flex h-[28px] max-w-[1200px] items-center justify-between border-b border-[var(--border-hair)] px-4 font-[family-name:var(--font-ui)] text-[0.75rem] text-[var(--ink-muted)] sm:px-6">
          <span className="truncate">{eyebrowStatus}</span>
          <div className="hidden items-center gap-3 lg:flex">
            <Link
              href="/wander"
              className="text-[var(--ink-muted)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
            >
              [ {eyebrow.wanderLink} ]
            </Link>
            <ThemeToggleButton variant="eyebrow" />
          </div>
        </div>

        {/* 64px Main Masthead */}
        <div className="mx-auto flex h-[64px] max-w-[1200px] items-center justify-between px-4 sm:px-6">
          <Link
            href="/home"
            aria-label={nav.brandHomeAriaLabel}
            className="inline-flex min-h-[44px] items-center text-[var(--ink-primary)] no-underline"
          >
            <BrandMark size={24} showWordmark enableViewTransition />
          </Link>

          {/* Desktop >= 1024px primary channels (no redundant "首页", zero icons) */}
          <nav
            aria-label={nav.mobileDrawerTitle}
            className="hidden items-center gap-6 font-[family-name:var(--font-display-serif)] text-[0.95rem] lg:flex"
          >
            {EDITORIAL_CHANNELS.map(({ key, href }) => {
              const isActive = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={`py-1 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] ${
                    isActive
                      ? "border-b-2 border-[var(--ink-primary)]"
                      : "border-b-2 border-transparent hover:text-[var(--accent-vermilion-ink)]"
                  }`}
                >
                  {nav[key]}
                </Link>
              );
            })}
          </nav>

          {/* High-frequency right actions (`>= 44px` hit areas) */}
          <div className="flex items-center gap-1 font-[family-name:var(--font-ui)] text-[0.8rem] text-[var(--ink-secondary)] sm:gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center bg-transparent px-1.5 text-[var(--ink-secondary)] underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
            >
              <span className="hidden lg:inline">[ {nav.search} ]</span>
              <span className="lg:hidden">[ {nav.searchCompact} ]</span>
            </button>

            <Link
              href="/inbox"
              className="hidden min-h-[44px] items-center px-1 text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline lg:inline-flex"
            >
              [ {nav.inbox} ]
            </Link>
            <Link
              href="/desk"
              className="hidden min-h-[44px] items-center px-1 text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline lg:inline-flex"
            >
              [ {nav.desk} ]
            </Link>

            <button
              type="button"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-[44px] cursor-pointer items-center bg-transparent px-1.5 text-[var(--ink-primary)] underline-offset-[0.2em] hover:underline lg:hidden"
            >
              [ {nav.mobileDrawerOpen} ]
            </button>
          </div>
        </div>
      </header>

      {/* < 1024px Pure Typographic Paper Sheet Drawer (Zero Icons, Zero Duplicate view-transition-name) */}
      <PaperDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={nav.mobileDrawerTitle}
        side="right"
      >
        <nav aria-label={nav.mobileDrawerTitle} className="flex flex-col">
          {EDITORIAL_CHANNELS.map(({ key, href }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setDrawerOpen(false)}
              className="flex min-h-[48px] items-center justify-between border-b border-[var(--border-hair)] font-[family-name:var(--font-display-serif)] text-[1.02rem] text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-subtle)] px-2"
            >
              <span>{nav[key]}</span>
            </Link>
          ))}

          <div className="mt-4 flex flex-col gap-1 border-b border-[var(--border-hair)] pb-4 font-[family-name:var(--font-ui)] text-[0.84rem]">
            <Link
              href="/wander"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline"
            >
              [ {eyebrow.wanderLink} ]
            </Link>
            <Link
              href="/inbox"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline"
            >
              [ {nav.inbox} ]
            </Link>
            <Link
              href="/desk"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline"
            >
              [ {nav.desk} ]
            </Link>
            <Link
              href="/"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-muted)] no-underline hover:text-[var(--ink-primary)] hover:underline"
            >
              [ {SITE_COPY.chrome.colophon.backToPrologue} ]
            </Link>
          </div>

          <div className="mt-3 px-1">
            <ThemeToggleButton variant="drawer" />
          </div>
        </nav>
      </PaperDrawer>

      {/* Quick Search Shell Dialog (full FTS5 `/api/search` wires in P3) */}
      <PaperDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title={searchModal.dialogTitle}
      >
        <div className="flex flex-col gap-3">
          <input
            type="search"
            autoFocus
            placeholder={searchModal.inputPlaceholder}
            aria-label={searchModal.dialogTitle}
            className="min-h-[42px] w-full border-0 border-b border-[var(--border-control)] bg-transparent px-0 py-1.5 font-[family-name:var(--font-body-serif)] text-[0.95rem] text-[var(--ink-primary)] focus:border-b-2 focus:border-[var(--ink-primary)] focus:outline-none"
          />
          <p className="m-0 font-[family-name:var(--font-ui)] text-[0.76rem] text-[var(--ink-muted)]">
            {searchModal.keyboardHint}
          </p>
        </div>
      </PaperDialog>
    </>
  );
}
