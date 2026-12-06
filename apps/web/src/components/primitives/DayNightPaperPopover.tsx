"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import {
  DEFAULT_PAPER_THEME,
  PAPER_STORAGE_KEY,
  THEME_STORAGE_KEY,
  type PaperTheme,
} from "@powlshaw/contracts";
import { SITE_COPY } from "@/config/site-copy";

export type PaperKey = PaperTheme;
export type ThemeSetting = "system" | "light" | "dark";

export const APPEARANCE_EVENT = "ps-appearance-change";

export interface V6PaperOption {
  readonly key: PaperKey;
  readonly label: string;
  readonly dayHex: string;
  readonly nightHex: string;
}

export const V6_PAPERS: readonly V6PaperOption[] = [
  { key: "washi", label: SITE_COPY.prologue.paperWashi, dayHex: "#F9F8F5", nightHex: "#141311" },
  {
    key: "porcelain",
    label: SITE_COPY.prologue.paperPorcelain,
    dayHex: "#F6F6F4",
    nightHex: "#131312",
  },
  { key: "dawn", label: SITE_COPY.prologue.paperDawn, dayHex: "#F4F6F6", nightHex: "#121415" },
  {
    key: "gallery",
    label: SITE_COPY.prologue.paperGallery,
    dayHex: "#FAFAFA",
    nightHex: "#111111",
  },
];

export function isPaperKey(v: string | null): v is PaperKey {
  return v === "washi" || v === "porcelain" || v === "dawn" || v === "gallery";
}

export function resolveEffectiveTheme(setting: ThemeSetting): "light" | "dark" {
  if (setting === "light" || setting === "dark") return setting;
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyPaperToDom(paper: PaperKey, persist = true) {
  const doc = document.documentElement;
  doc.setAttribute("data-paper", paper);
  if (persist) {
    try {
      window.localStorage.setItem(PAPER_STORAGE_KEY, paper);
    } catch {
      // Ignore storage restrictions
    }
  }
  window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: { paper } }));
}

export function applyThemeSettingToDom(setting: ThemeSetting, persist = true) {
  const doc = document.documentElement;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (setting === "system") {
    doc.removeAttribute("data-theme");
    doc.style.colorScheme = "light dark";
    if (meta) meta.setAttribute("content", "light dark");
    if (persist) {
      try {
        window.localStorage.removeItem(THEME_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
    }
  } else {
    doc.setAttribute("data-theme", setting);
    doc.style.colorScheme = setting;
    if (meta) meta.setAttribute("content", setting);
    if (persist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, setting);
      } catch {
        // Ignore storage restrictions
      }
    }
  }
  window.dispatchEvent(
    new CustomEvent(APPEARANCE_EVENT, {
      detail: { themeSetting: setting, effectiveTheme: resolveEffectiveTheme(setting) },
    }),
  );
}

const noopSubscribe = () => () => {};
function getSupportsAnchorClient(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("position-area: block-end") &&
    CSS.supports("anchor-name: --a")
  );
}
function getSupportsAnchorServer(): boolean {
  return false;
}

export interface DayNightPaperPopoverProps {
  compact?: boolean;
  variant?: "default" | "eyebrow";
  className?: string;
}

/**
 * V6 Day/Night & Four-Paper Popover (`02 §3.1, §5.2`, Round 2/3 locked `sw-theme-eclipse`).
 * - Uses native `popoverTarget` + `popover="auto"` so second clicks toggle cleanly with zero light-dismiss race
 *   (`modern-web-guidance` `viewport-aware-dropdowns`).
 * - Trigger renders dual-branch `.ps-mode-day` / `.ps-mode-night` SVGs for zero pre-hydration flash.
 * - Instant theme/paper transitions avoid half-light/half-dark frame mismatches.
 */
export function DayNightPaperPopover({
  compact = false,
  variant = "default",
  className = "",
}: Readonly<DayNightPaperPopoverProps>) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const popoverId = `ps-appearance-${safeId}`;
  const anchorName = `--ps-appearance-anchor-${safeId}`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [paper, setPaper] = useState<PaperKey>(DEFAULT_PAPER_THEME);
  const [themeSetting, setThemeSetting] = useState<ThemeSetting>("system");
  const [effectiveTheme, setEffectiveTheme] = useState<"light" | "dark">("light");
  const supportsAnchor = useSyncExternalStore(
    noopSubscribe,
    getSupportsAnchorClient,
    getSupportsAnchorServer,
  );
  const [panelPos, setPanelPos] = useState<{ top: number; right: number }>({ top: 64, right: 24 });

  useEffect(() => {
    const syncState = () => {
      const domPaper = document.documentElement.getAttribute("data-paper");
      let storedPaper: string | null = null;
      let storedTheme: string | null = null;
      try {
        storedPaper = window.localStorage.getItem(PAPER_STORAGE_KEY);
        storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
      const nextPaper: PaperKey = isPaperKey(domPaper)
        ? domPaper
        : isPaperKey(storedPaper)
          ? storedPaper
          : DEFAULT_PAPER_THEME;
      document.documentElement.setAttribute("data-paper", nextPaper);
      setPaper(nextPaper);

      const domTheme = document.documentElement.getAttribute("data-theme");
      const nextSetting: ThemeSetting =
        storedTheme === "light" || storedTheme === "dark"
          ? storedTheme
          : domTheme === "light" || domTheme === "dark"
            ? domTheme
            : "system";
      setThemeSetting(nextSetting);
      setEffectiveTheme(resolveEffectiveTheme(nextSetting));
    };

    syncState();

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMq = () => syncState();
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) {
        const val = e.newValue === "light" || e.newValue === "dark" ? e.newValue : "system";
        applyThemeSettingToDom(val, false);
        syncState();
      } else if (e.key === PAPER_STORAGE_KEY && isPaperKey(e.newValue)) {
        applyPaperToDom(e.newValue, false);
        syncState();
      }
    };
    const onAppearance = () => syncState();

    mq.addEventListener("change", onMq);
    window.addEventListener("storage", onStorage);
    window.addEventListener(APPEARANCE_EVENT, onAppearance);
    return () => {
      mq.removeEventListener("change", onMq);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
    };
  }, []);

  useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const onBeforeToggle = () => {
      const btn = triggerRef.current;
      if (btn && !supportsAnchor) {
        const rect = btn.getBoundingClientRect();
        setPanelPos({
          top: Math.round(rect.bottom + 8),
          right: Math.max(12, Math.round(window.innerWidth - rect.right)),
        });
      }
    };
    const onToggle = () => {
      const nowOpen = el.matches(":popover-open");
      setOpen(nowOpen);
      const isRouteClosing = el.getAttribute("data-route-closing") === "true";
      if (isRouteClosing) {
        el.removeAttribute("data-route-closing");
        return;
      }
      if (
        !nowOpen &&
        (el.contains(document.activeElement) || document.activeElement === document.body)
      ) {
        triggerRef.current?.focus();
      }
    };
    el.addEventListener("beforetoggle", onBeforeToggle);
    el.addEventListener("toggle", onToggle);
    return () => {
      el.removeEventListener("beforetoggle", onBeforeToggle);
      el.removeEventListener("toggle", onToggle);
    };
  }, [supportsAnchor]);

  const { prologue, chrome } = SITE_COPY;
  const triggerStyle = supportsAnchor ? ({ anchorName } as CSSProperties) : undefined;
  const popoverStyle: CSSProperties = supportsAnchor
    ? ({ positionAnchor: anchorName } as CSSProperties)
    : {
        position: "fixed",
        top: `${panelPos.top}px`,
        right: `${panelPos.right}px`,
        left: "auto",
        bottom: "auto",
        margin: 0,
      };

  const triggerSizeClass = compact
    ? "h-[44px] w-[44px]"
    : variant === "eyebrow"
      ? "h-[26px] w-[26px] max-sm:h-[44px] max-sm:w-[44px]"
      : "h-[34px] w-[34px] max-sm:h-[44px] max-sm:w-[44px]";

  const iconSizeClass = variant === "eyebrow" ? "h-[15px] w-[15px]" : "h-[18px] w-[18px]";

  return (
    <div className={`relative inline-flex items-center ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={popoverId}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={chrome.topbar.themeToggleAria}
        title={chrome.topbar.themeToggleAria}
        style={triggerStyle}
        className={`inline-flex cursor-pointer items-center justify-center border border-[var(--border-control)] bg-[var(--bg-sheet)] text-[var(--ink-primary)] transition-[color,border-color,transform] duration-[380ms] ease-[var(--ease-editorial)] hover:scale-[1.08] hover:border-[var(--zone-accent)] hover:text-[var(--zone-accent)] [@media(pointer:coarse)]:h-[44px] [@media(pointer:coarse)]:w-[44px] ${triggerSizeClass}`}
      >
        <svg
          aria-hidden="true"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          className={`ps-mode-day ${iconSizeClass}`}
        >
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.35" />
          <circle cx="12" cy="12" r="3.4" fill="currentColor" />
        </svg>
        <svg
          aria-hidden="true"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          className={`ps-mode-night ${iconSizeClass}`}
        >
          <circle
            cx="12"
            cy="12"
            r="7.5"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeDasharray="2 2"
          />
          <path
            d="M13.6 5.2 A6.8 6.8 0 1 0 18.2 15.8 A5.4 5.4 0 1 1 13.6 5.2 Z"
            fill="currentColor"
          />
        </svg>
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        data-anchored={supportsAnchor ? "true" : "false"}
        style={popoverStyle}
        className="ps-paper-popover w-[276px] max-w-[calc(100vw-24px)]"
      >
        <div className="mb-3 flex items-center justify-between border-b border-[var(--border-hair)] pb-2">
          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.06em] text-[var(--ink-secondary)]">
            {prologue.paperSelectorTitle}
          </span>
          <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)]">
            {chrome.topbar.estLabel}
          </span>
        </div>

        <div className="mb-3">
          <div className="mb-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            {prologue.themeLightLabel} / {prologue.themeDarkLabel}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { key: "light", label: chrome.topbar.themeLightFull },
                { key: "dark", label: chrome.topbar.themeDarkFull },
                { key: "system", label: `${prologue.themeLightLabel}/${prologue.themeDarkLabel}` },
              ] as const
            ).map((opt) => {
              const active = themeSetting === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyThemeSettingToDom(opt.key, true)}
                  className={`min-h-[30px] cursor-pointer border px-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium whitespace-nowrap max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-[44px] ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-page)]"
                      : "border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] hover:border-[var(--zone-accent)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            {chrome.topbar.paperSectionLabel}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {V6_PAPERS.map((p) => {
              const active = paper === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyPaperToDom(p.key, true)}
                  className={`flex min-h-[36px] cursor-pointer items-center gap-2 border px-2 py-1.5 text-left max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-[44px] ${
                    active
                      ? "border-[var(--zone-accent)] bg-[var(--bg-whisper)]"
                      : "border-[var(--border-control)] bg-transparent hover:border-[var(--ink-primary)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-4 shrink-0 border border-[var(--border-control)]"
                    style={{ backgroundColor: effectiveTheme === "dark" ? p.nightHex : p.dayHex }}
                  />
                  <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-primary)]">
                    {p.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
