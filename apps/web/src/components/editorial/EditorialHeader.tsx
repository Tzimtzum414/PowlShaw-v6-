"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";
import { PaperDialog, PaperDrawer } from "@/components/primitives/overlays";
import {
  applyPaperToDom,
  applyThemeSettingToDom,
  ThemePaperPopover,
  V6_PAPERS,
} from "@/components/primitives/ThemePaperPopover";
import { useRoutePopoverCleanup } from "@/lib/ui/view-transition";

export interface EditorialHeaderProps {
  publishedCount?: number;
}

const V6_PRIMARY_CHANNELS = [
  { label: "正赛", href: "/powlshaw" },
  { label: "活动", href: "/events" },
  { label: "共读", href: "/reading" },
  { label: "实验室", href: "/lab" },
  { label: "评议", href: "/reviews" },
  { label: "讨论室", href: "/salon" },
] as const;

/**
 * V6.0 Single-Layer 58px Sticky Translucent Masthead (`02 §2.1`, `00 D70`, `09 §2.2`):
 * - Replaces V5 `28px + 64px = 92px` double header with airy `58px` frosted paper bar
 * - Translucent `color-mix(in oklab, var(--bg-page) 86%, transparent)` lets the inverted Tokyo Tower bleed cleanly beneath
 * - Desktop: Brand `EST. 2017` + 6 primary channels + independent `空房间` + right `检索 · 消息 · 日蚀双环昼夜/四素纸浮层 · 书桌`
 * - `< 1024px`: collapses into pure paper drawer with `>= 44×44px` hit areas
 */
const emptySubscribe = () => () => {};
const getIsAppleClient = () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
const getIsAppleServer = () => false;

export function EditorialHeader({ publishedCount }: Readonly<EditorialHeaderProps>) {
  useRoutePopoverCleanup();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const isApple = useSyncExternalStore(emptySubscribe, getIsAppleClient, getIsAppleServer);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const { nav, searchModal } = SITE_COPY.chrome;
  const searchShortcut = isApple ? "⌘K" : "Ctrl K";

  return (
    <>
      <header
        data-published-count={publishedCount}
        className="sticky top-0 z-[100] h-[58px] border-b border-[var(--border-hair)] backdrop-blur-[10px]"
        style={{ backgroundColor: "color-mix(in oklab, var(--bg-page) 86%, transparent)" }}
      >
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Left: Brand + EST. 2017 + Six Primary Channels + Independent Empty Room */}
          <div className="flex min-w-0 items-center gap-5 xl:gap-7">
            <Link
              href="/home"
              aria-label={nav.brandHomeAriaLabel}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 text-[var(--ink-primary)] no-underline"
            >
              <BrandMark size={24} showWordmark enableViewTransition />
              <span className="hidden font-[family-name:var(--font-mono)] text-[11px] tracking-[0.08em] text-[var(--ink-muted)] xl:inline">
                EST. 2017
              </span>
            </Link>

            <nav
              aria-label="主频道导航"
              className="hidden items-center gap-4 font-[family-name:var(--font-ui)] text-[13px] font-medium lg:flex xl:gap-5"
            >
              {V6_PRIMARY_CHANNELS.map(({ label, href }) => {
                const isActive = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={isActive ? "page" : undefined}
                    className={`py-1 whitespace-nowrap no-underline transition-colors duration-[140ms] ${
                      isActive
                        ? "border-b-2 border-[var(--accent-vermilion)] text-[var(--ink-primary)]"
                        : "border-b-2 border-transparent text-[var(--ink-secondary)] hover:text-[var(--accent-vermilion-ink)]"
                    }`}
                  >
                    {label}
                  </Link>
                );
              })}
              <span aria-hidden="true" className="h-3.5 w-px bg-[var(--border-hair)]" />
              <Link
                href="/wander"
                aria-current={pathname === "/wander" ? "page" : undefined}
                className={`py-1 whitespace-nowrap no-underline transition-colors duration-[140ms] ${
                  pathname === "/wander"
                    ? "border-b-2 border-[var(--zone-wander-ink)] text-[var(--ink-primary)]"
                    : "border-b-2 border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                空房间
              </Link>
            </nav>
          </div>

          {/* Right: Search · Inbox · Eclipse Day/Night & Four-Paper Popover · Desk · Mobile Drawer */}
          <div className="flex shrink-0 items-center gap-2 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] sm:gap-3">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-2.5 text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-control)] hover:text-[var(--ink-primary)] max-sm:min-h-[44px]"
            >
              <span>检索</span>
              <kbd className="hidden font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] lg:inline">
                {searchShortcut}
              </kbd>
            </button>

            <Link
              href="/inbox"
              className="hidden min-h-[34px] items-center px-1 text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline lg:inline-flex"
            >
              消息
            </Link>

            <ThemePaperPopover />

            <Link
              href="/desk"
              className="hidden min-h-[34px] items-center px-1 text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline lg:inline-flex"
            >
              {nav.desk}
            </Link>

            <button
              type="button"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-2.5 text-[var(--ink-primary)] lg:hidden"
            >
              目录
            </button>
          </div>
        </div>
      </header>

      {/* < 1024px Pure Paper Drawer (`>= 44×44px` hit areas, four-paper + day/night inline controls) */}
      <PaperDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={nav.mobileDrawerTitle}
        side="right"
      >
        <nav aria-label={nav.mobileDrawerTitle} className="flex flex-col">
          {[...V6_PRIMARY_CHANNELS, { label: "空房间", href: "/wander" }].map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              onClick={() => setDrawerOpen(false)}
              className="flex min-h-[48px] items-center justify-between border-b border-[var(--border-hair)] px-2 font-[family-name:var(--font-display-serif)] text-[1rem] text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-whisper)]"
            >
              <span>{label}</span>
            </Link>
          ))}

          <div className="mt-4 flex flex-col gap-1 border-b border-[var(--border-hair)] pb-4 font-[family-name:var(--font-ui)] text-[13px] font-medium">
            <Link
              href="/inbox"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
            >
              消息
            </Link>
            <Link
              href="/desk"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
            >
              {nav.desk}
            </Link>
            <Link
              href="/"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-muted)] no-underline hover:text-[var(--ink-primary)]"
            >
              [ {SITE_COPY.chrome.colophon.backToPrologue} ]
            </Link>
          </div>

          <div className="mt-4 flex flex-col gap-3 px-1">
            <div className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              昼夜模式
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: "light", label: "白昼" },
                  { key: "dark", label: "夜间" },
                  { key: "system", label: "跟随系统" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => applyThemeSettingToDom(item.key, true)}
                  className="min-h-[44px] cursor-pointer border border-[var(--border-control)] bg-[var(--bg-sheet)] font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)]"
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              四案素纸
            </div>
            <div className="grid grid-cols-2 gap-2">
              {V6_PAPERS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPaperToDom(p.key, true)}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2 border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-2.5 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-primary)]"
                >
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 border border-[var(--border-control)]"
                    style={{ backgroundColor: p.dayHex }}
                  />
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </div>
        </nav>
      </PaperDrawer>

      {/* Quick Search Shell Dialog */}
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
            className="min-h-[44px] w-full border-0 border-b border-[var(--border-control)] bg-transparent px-0 py-1.5 font-[family-name:var(--font-body-serif)] text-[0.95rem] text-[var(--ink-primary)] focus:border-b-2 focus:border-[var(--ink-primary)] focus:outline-none"
          />
          <p className="m-0 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            {searchModal.keyboardHint}
          </p>
        </div>
      </PaperDialog>
    </>
  );
}
