"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { APPEARANCE_COPY, SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";
import { DayNightToggle } from "@/components/primitives/DayNightToggle";
import { Icon } from "@/components/primitives/Icon";
import { PaperSchemePopover } from "@/components/primitives/PaperSchemePopover";
import { PaperDrawer } from "@/components/primitives/overlays";
import { SearchModal } from "@/components/editorial/SearchModal";
import {
  applyPaperToDom,
  selectEffectiveTheme,
  useAppearanceState,
  V6_PAPERS,
} from "@/lib/ui/appearance";
import { useClientPathname } from "@/lib/ui/client-pathname";
import { useRoutePopoverCleanup } from "@/lib/ui/view-transition";

export interface EditorialHeaderProps {
  /** Optional display name for logged-in user when hydrated inside a private shell. */
  accountDisplayName?: string;
  unreadInboxCount?: number;
}

interface ChannelSubItem {
  readonly label: string;
  readonly href: string;
}

interface PrimaryChannel {
  readonly key: string;
  readonly label: string;
  readonly href: string;
  readonly subItems?: readonly ChannelSubItem[];
}

const emptySubscribe = () => () => {};
const getIsAppleClient = () => /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
const getIsAppleServer = () => false;

function subscribeCookieState(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  const onFocus = () => onStoreChange();
  window.addEventListener("focus", onFocus);
  window.addEventListener("ps-auth-change", onFocus);
  return () => {
    window.removeEventListener("focus", onFocus);
    window.removeEventListener("ps-auth-change", onFocus);
  };
}

function getIsLoggedInClient(): boolean {
  if (typeof document === "undefined") return false;
  return /(?:^|;\s*)ps_logged_in=1(?:;|$)/.test(document.cookie);
}

function getIsLoggedInServer(): boolean {
  return false;
}

/**
 * V6.0 Single-Layer 58px Sticky Translucent Masthead (`00 §4.2`, `02 §2.1`, `D70`, `D74`):
 * - Desktop (`>= 1024px`): Brand + `EST. 2017` + 6 primary channels (`正赛 / 活动 / 共读 / 实验室 [no dropdown] / 评议 / 讨论室`)
 *   + fine vertical divider + independent `空房间` (`/wander`)
 * - Right fixed order: frameless icon group (`搜索` · `素纸` · `昼/夜`) | `消息` (logged-in only, zero red dot) · `个人ID▾` (`max-w-[8em]` ellipsis via `useSyncExternalStore` on `ps_logged_in=1`, zero anonymous fetch)
 * - `< 1024px`: Collapses into right-sliding pure-white `PaperDrawer` with `>= 44×44px` hit areas.
 */
export function EditorialHeader({
  accountDisplayName,
  unreadInboxCount,
}: Readonly<EditorialHeaderProps>) {
  useRoutePopoverCleanup();
  const pathname = useClientPathname();
  const router = useRouter();
  const accountPopoverId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const accountPopoverRef = useRef<HTMLDivElement | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [openSubmenuKey, setOpenSubmenuKey] = useState<string | null>(null);
  const [liveUnreadCount, setLiveUnreadCount] = useState<number | null>(null);
  const { paper, effectiveTheme } = useAppearanceState();

  const isEditorStudioRoute = pathname === "/desk/editor" || pathname.startsWith("/desk/editor/");

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.dispatchEvent(new Event("ps-auth-change"));
      accountPopoverRef.current?.hidePopover?.();
      setDrawerOpen(false);
      router.push("/home");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const isApple = useSyncExternalStore(emptySubscribe, getIsAppleClient, getIsAppleServer);
  const isLoggedIn = useSyncExternalStore(
    subscribeCookieState,
    getIsLoggedInClient,
    getIsLoggedInServer,
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setOpenSubmenuKey(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const el = accountPopoverRef.current;
    if (!el) return;
    const onToggle = () => {
      setAccountOpen(el.matches(":popover-open"));
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) {
      return;
    }

    let activeController: AbortController | null = null;
    let disposed = false;

    const syncInboxSummary = () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      void fetch("/api/private/inbox/summary", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok || disposed) return;
          const data = (await res.json().catch(() => null)) as {
            readonly unreadCount?: unknown;
          } | null;
          if (
            !disposed &&
            data &&
            typeof data.unreadCount === "number" &&
            Number.isFinite(data.unreadCount)
          ) {
            setLiveUnreadCount(Math.max(0, Math.trunc(data.unreadCount)));
          }
        })
        .catch(() => {
          // Ignore aborted or transient background sync errors.
        });
    };

    syncInboxSummary();

    const onFocus = () => syncInboxSummary();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncInboxSummary();
      }
    };
    const onInboxChange = () => syncInboxSummary();

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("ps-inbox-change", onInboxChange);

    return () => {
      disposed = true;
      activeController?.abort();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("ps-inbox-change", onInboxChange);
    };
  }, [isLoggedIn, pathname]);

  const { nav, topbar, colophon } = SITE_COPY.chrome;
  const { pages, prologue } = SITE_COPY;
  const searchShortcut = isApple ? nav.searchShortcutMac : nav.searchShortcutOther;
  const searchTriggerLabel = APPEARANCE_COPY.searchTriggerAriaTemplate.replace(
    "{shortcut}",
    searchShortcut,
  );

  const primaryChannels: readonly PrimaryChannel[] = [
    {
      key: "powlshaw",
      label: nav.powlshaw,
      href: "/powlshaw",
      subItems: [
        { label: pages.powlshaw.title, href: "/powlshaw" },
        { label: pages.powlshaw.enterReviewsLink, href: "/reviews" },
      ],
    },
    {
      key: "events",
      label: nav.events,
      href: "/events",
      subItems: [{ label: pages.events.title, href: "/events" }],
    },
    {
      key: "reading",
      label: nav.reading,
      href: "/reading",
      subItems: [{ label: pages.reading.title, href: "/reading" }],
    },
    // `实验室` has NO dropdown (`00 §4.2`, `D70`, `D73`)
    { key: "lab", label: nav.lab, href: "/lab" },
    {
      key: "reviews",
      label: nav.reviews,
      href: "/reviews",
      subItems: [
        { label: pages.reviews.groupMainEvents, href: "/reviews" },
        { label: pages.reviews.groupSpecialEvents, href: "/reviews" },
      ],
    },
    {
      key: "salon",
      label: nav.salon,
      href: "/salon",
      subItems: [
        { label: pages.salon.notesHeading, href: "/salon/notes" },
        { label: pages.salon.threadsHeading, href: "/salon/threads" },
      ],
    },
  ];

  const effectiveUnreadCount = isLoggedIn ? (liveUnreadCount ?? unreadInboxCount ?? 0) : 0;

  const inboxLabel =
    effectiveUnreadCount > 0
      ? nav.inboxUnreadTemplate.replace("{count}", String(effectiveUnreadCount))
      : nav.inbox;

  const displayAccount = accountDisplayName?.trim() || topbar.accountMenuProfile;

  if (isEditorStudioRoute) {
    return null;
  }

  return (
    <>
      <header className="sticky top-0 z-[100] h-[var(--header-main-h)] border-b border-[var(--border-hair)] bg-[var(--bg-header-frost)] backdrop-blur-[10px]">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Brand + EST. 2017 + 6 Primary Channels + Independent Empty Room */}
          <div className="flex min-w-0 items-center gap-4 xl:gap-6">
            <Link
              href="/home"
              aria-label={nav.brandHomeAriaLabel}
              className="ps-syzygy-trigger inline-flex min-h-[44px] shrink-0 items-center gap-2 text-[var(--ink-primary)] no-underline"
            >
              <BrandMark size={28} showWordmark hideLatinOnMobile enableViewTransition />
              <span className="hidden font-[family-name:var(--font-mono)] text-[11px] tracking-[0.08em] text-[var(--ink-muted)] xl:inline">
                {topbar.estLabel}
              </span>
            </Link>

            <nav
              aria-label={nav.mobileDrawerTitle}
              className="hidden items-center gap-3.5 font-[family-name:var(--font-ui)] text-[13px] font-medium lg:flex xl:gap-5"
            >
              {primaryChannels.map((ch) => {
                const isActive = pathname === ch.href || pathname.startsWith(`${ch.href}/`);
                const hasSub = Boolean(ch.subItems && ch.subItems.length > 0);
                const isSubOpen = openSubmenuKey === ch.key;

                return (
                  <div
                    key={ch.key}
                    className="relative flex items-center"
                    onMouseEnter={hasSub ? () => setOpenSubmenuKey(ch.key) : undefined}
                    onMouseLeave={hasSub ? () => setOpenSubmenuKey(null) : undefined}
                    onBlurCapture={
                      hasSub
                        ? (e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                              setOpenSubmenuKey(null);
                            }
                          }
                        : undefined
                    }
                  >
                    <Link
                      href={ch.href}
                      aria-current={isActive ? "page" : undefined}
                      onFocus={hasSub ? () => setOpenSubmenuKey(ch.key) : undefined}
                      className={`py-1 whitespace-nowrap no-underline transition-colors duration-[140ms] ${
                        isActive
                          ? "border-b-2 border-[var(--accent-vermilion)] text-[var(--ink-primary)]"
                          : "border-b-2 border-transparent text-[var(--ink-secondary)] hover:text-[var(--accent-vermilion-ink)]"
                      }`}
                    >
                      {ch.label}
                    </Link>

                    {hasSub && ch.subItems ? (
                      <div
                        inert={!isSubOpen}
                        className={`absolute top-full left-0 z-[110] pt-2 transition-opacity duration-[140ms] ${
                          isSubOpen
                            ? "visible pointer-events-auto opacity-100"
                            : "invisible pointer-events-none opacity-0"
                        }`}
                      >
                        <div className="min-w-[144px] border border-[var(--border-control)] bg-[var(--bg-sheet)] py-1.5 shadow-[var(--shadow-popover)]">
                          {ch.subItems.map((sub) => (
                            <Link
                              key={`${ch.key}-${sub.label}`}
                              href={sub.href}
                              onClick={() => setOpenSubmenuKey(null)}
                              className="flex min-h-[34px] items-center px-3 font-[family-name:var(--font-ui)] text-[12.5px] font-medium whitespace-nowrap text-[var(--ink-secondary)] no-underline hover:bg-[var(--bg-whisper)] hover:text-[var(--ink-primary)]"
                            >
                              {sub.label}
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              <span aria-hidden="true" className="h-3.5 w-px bg-[var(--border-hair)]" />

              <Link
                href="/wander"
                aria-current={pathname === "/wander" ? "page" : undefined}
                className={`py-1 whitespace-nowrap no-underline transition-colors duration-[140ms] ${
                  pathname === "/wander"
                    ? "border-b-2 border-[var(--zone-wander-ink)] text-[var(--ink-primary)]"
                    : "border-b-2 border-transparent text-[var(--zone-wander-ink)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {nav.wander}
              </Link>
            </nav>
          </div>

          {/* Right Fixed Order: Frameless Icon Group (Search · Paper · Day/Night) | Inbox (logged-in) · AccountID▾ / Login · Drawer */}
          <div className="flex shrink-0 items-center gap-1.5 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] sm:gap-2.5">
            <div className="flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label={searchTriggerLabel}
                title={searchTriggerLabel}
                className="ps-icon-action h-[34px] min-w-[34px] gap-1.5 px-1.5 max-sm:h-[44px] max-sm:min-w-[44px]"
              >
                <Icon name="search" size={18} />
                <kbd
                  lang="en"
                  className="hidden border border-[var(--border-hair)] bg-[var(--bg-whisper)] px-1 py-0.5 font-[family-name:var(--font-mono)] text-[10.5px] leading-none text-[var(--ink-muted)] xl:inline-block"
                >
                  {searchShortcut}
                </kbd>
              </button>
              <PaperSchemePopover />
              <DayNightToggle />
            </div>

            <span
              aria-hidden="true"
              className="hidden h-3.5 w-px bg-[var(--border-hair)] lg:inline-block"
            />

            {isLoggedIn ? (
              <Link
                href="/inbox"
                className="hidden min-h-[34px] items-center px-1 whitespace-nowrap text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline lg:inline-flex [@media(pointer:coarse)]:min-h-[44px]"
              >
                {inboxLabel}
              </Link>
            ) : null}

            {isLoggedIn ? (
              <div className="relative hidden lg:inline-flex">
                <button
                  type="button"
                  popoverTarget={`ps-account-${accountPopoverId}`}
                  aria-expanded={accountOpen}
                  aria-controls={`ps-account-${accountPopoverId}`}
                  className="inline-flex min-h-[34px] max-w-[10.5rem] cursor-pointer items-center gap-1 border border-transparent bg-transparent px-1.5 text-[var(--ink-primary)] hover:border-[var(--border-hair)] [@media(pointer:coarse)]:min-h-[44px]"
                >
                  <span className="max-w-[8em] truncate">{displayAccount}</span>
                  <Icon name="chevron-down" size={13} />
                </button>
                <div
                  ref={accountPopoverRef}
                  id={`ps-account-${accountPopoverId}`}
                  popover="auto"
                  className="ps-paper-popover fixed top-[64px] right-6 left-auto m-0 w-[188px]"
                >
                  <div className="flex flex-col gap-1 font-[family-name:var(--font-ui)] text-[12.5px] font-medium">
                    <Link
                      href="/authors/me"
                      className="flex min-h-[34px] items-center px-2 text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-whisper)]"
                    >
                      {topbar.accountMenuProfile}
                    </Link>
                    <Link
                      href="/desk/editor"
                      className="flex min-h-[34px] items-center px-2 text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-whisper)]"
                    >
                      {topbar.accountMenuUpload}
                    </Link>
                    <Link
                      href="/desk/drawer"
                      className="flex min-h-[34px] items-center gap-1.5 px-2 text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-whisper)]"
                    >
                      <Icon name="lock" size={12} />
                      <span>{topbar.accountMenuDrawer}</span>
                    </Link>
                    <Link
                      href="/desk"
                      className="flex min-h-[34px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:bg-[var(--bg-whisper)] hover:text-[var(--ink-primary)]"
                    >
                      {topbar.accountMenuManage}
                    </Link>
                    <div className="my-1 border-t border-[var(--border-hair)]" />
                    <button
                      type="button"
                      disabled={loggingOut}
                      onClick={() => void handleLogout()}
                      className="flex min-h-[34px] w-full cursor-pointer items-center border-0 bg-transparent px-2 text-left text-[var(--ink-muted)] hover:bg-[var(--bg-whisper)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed"
                    >
                      {nav.logout}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <Link
                href="/login"
                className="hidden min-h-[34px] items-center px-1.5 whitespace-nowrap text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline lg:inline-flex [@media(pointer:coarse)]:min-h-[44px]"
              >
                {nav.login}
              </Link>
            )}

            <button
              type="button"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 border border-[var(--border-control)] bg-[var(--bg-sheet)] px-2.5 text-[var(--ink-primary)] lg:hidden"
            >
              <span>{nav.mobileDrawerOpen}</span>
              <span aria-hidden="true">☰</span>
            </button>
          </div>
        </div>
      </header>

      {/* < 1024px Pure-White Paper Drawer (`>= 44×44px` hit areas, channels + Empty Room + Day/Night + 4 Papers) */}
      <PaperDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={nav.mobileDrawerTitle}
        side="right"
      >
        <nav aria-label={nav.mobileDrawerTitle} className="flex flex-col">
          {primaryChannels.map((ch) => (
            <div key={ch.key} className="border-b border-[var(--border-hair)]">
              <Link
                href={ch.href}
                onClick={() => setDrawerOpen(false)}
                className="flex min-h-[48px] items-center justify-between px-2 font-[family-name:var(--font-display-serif)] text-[1rem] text-[var(--ink-primary)] no-underline hover:bg-[var(--bg-whisper)]"
              >
                <span>{ch.label}</span>
              </Link>
              {ch.key === "salon" && ch.subItems ? (
                <div className="flex gap-2 pb-2 pl-3">
                  {ch.subItems.map((sub) => (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      onClick={() => setDrawerOpen(false)}
                      className="inline-flex min-h-[44px] items-center border border-[var(--border-hair)] px-3 font-[family-name:var(--font-mono)] text-[12px] text-[var(--zone-salon-ink)] no-underline hover:border-[var(--zone-salon-accent)]"
                    >
                      {sub.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ))}

          <Link
            href="/wander"
            onClick={() => setDrawerOpen(false)}
            className="flex min-h-[48px] items-center justify-between border-b border-[var(--border-hair)] px-2 font-[family-name:var(--font-display-serif)] text-[1rem] text-[var(--zone-wander-ink)] no-underline hover:bg-[var(--bg-whisper)]"
          >
            <span>{nav.wander}</span>
          </Link>

          <div className="mt-4 flex flex-col gap-1 border-b border-[var(--border-hair)] pb-4 font-[family-name:var(--font-ui)] text-[13px] font-medium">
            {isLoggedIn ? (
              <>
                <Link
                  href="/inbox"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
                >
                  {inboxLabel}
                </Link>
                <Link
                  href="/desk/editor"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
                >
                  {topbar.accountMenuUpload}
                </Link>
                <Link
                  href="/desk/drawer"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
                >
                  <Icon name="lock" size={12} />
                  <span>{topbar.accountMenuDrawer}</span>
                </Link>
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleLogout()}
                  className="inline-flex min-h-[44px] w-full cursor-pointer items-center border-0 bg-transparent px-2 text-left text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:cursor-not-allowed"
                >
                  {nav.logout}
                </button>
              </>
            ) : (
              <Link
                href="/login"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-primary)] no-underline hover:underline"
              >
                {nav.login}
              </Link>
            )}
            <Link
              href="/search"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
            >
              {nav.search}
            </Link>
            <Link
              href="/"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex min-h-[44px] items-center px-2 text-[var(--ink-muted)] no-underline hover:text-[var(--ink-primary)]"
            >
              [ {colophon.backToPrologue} ]
            </Link>
          </div>

          <div className="mt-4 flex flex-col gap-3 px-1">
            <div className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              {prologue.themeLightLabel} / {prologue.themeDarkLabel}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: "light", label: topbar.themeLightFull },
                  { key: "dark", label: topbar.themeDarkFull },
                ] as const
              ).map((item) => {
                const active = effectiveTheme === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => selectEffectiveTheme(item.key, true)}
                    className={`min-h-[44px] cursor-pointer border px-2 font-[family-name:var(--font-ui)] text-[12px] font-medium transition-colors duration-[140ms] ${
                      active
                        ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-page)]"
                        : "border-[var(--border-control)] bg-[var(--bg-sheet)] text-[var(--ink-primary)] hover:border-[var(--zone-accent)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              {topbar.paperSectionLabel}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {V6_PAPERS.map((p) => {
                const active = paper === p.key;
                const groundHex = effectiveTheme === "dark" ? p.nightHex : p.dayHex;
                const sheetHex = effectiveTheme === "dark" ? "#1E1D1B" : "#FFFFFF";
                const strokeHex = effectiveTheme === "dark" ? "#989084" : "#716D65";
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={active}
                    aria-label={p.label}
                    title={p.label}
                    onClick={() => applyPaperToDom(p.key, true)}
                    className={`flex h-[44px] w-full cursor-pointer items-center justify-center border p-1 transition-colors duration-[140ms] ${
                      active
                        ? "border-[var(--zone-accent)] bg-[var(--bg-whisper)]"
                        : "border-[var(--border-control)] bg-[var(--bg-sheet)] hover:border-[var(--ink-primary)]"
                    }`}
                  >
                    <svg aria-hidden="true" viewBox="0 0 32 32" className="h-full w-full">
                      <rect
                        x="0.5"
                        y="0.5"
                        width="31"
                        height="31"
                        fill={groundHex}
                        stroke={strokeHex}
                        strokeOpacity="0.35"
                        strokeWidth="1"
                      />
                      <rect
                        x="5.5"
                        y="5.5"
                        width="21"
                        height="21"
                        fill={sheetHex}
                        stroke={strokeHex}
                        strokeOpacity="0.28"
                        strokeWidth="0.75"
                      />
                      <line
                        x1="9"
                        y1="12"
                        x2="23"
                        y2="12"
                        stroke={strokeHex}
                        strokeOpacity="0.55"
                        strokeWidth="1.2"
                      />
                      <line
                        x1="9"
                        y1="16"
                        x2="20"
                        y2="16"
                        stroke={strokeHex}
                        strokeOpacity="0.4"
                        strokeWidth="1.2"
                      />
                      <line
                        x1="9"
                        y1="20"
                        x2="17"
                        y2="20"
                        stroke={strokeHex}
                        strokeOpacity="0.35"
                        strokeWidth="1.2"
                      />
                    </svg>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      </PaperDrawer>

      {/* Live Quick Search Modal (`⌘K` / `Ctrl K` → `GET /api/search`) */}
      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        shortcutLabel={searchShortcut}
      />
    </>
  );
}
