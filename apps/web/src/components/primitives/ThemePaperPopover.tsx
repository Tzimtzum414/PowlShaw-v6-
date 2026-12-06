"use client";

import { useEffect, useId, useRef, useState } from "react";
import { THEME_STORAGE_KEY } from "@powlshaw/contracts";

export type PaperKey = "washi" | "porcelain" | "dawn" | "gallery";
export type ThemeSetting = "system" | "light" | "dark";

export const PAPER_STORAGE_KEY = "ps-paper";
export const APPEARANCE_EVENT = "ps-appearance-change";

export const V6_PAPERS: ReadonlyArray<{
  key: PaperKey;
  label: string;
  dayHex: string;
  nightHex: string;
  note: string;
}> = [
  { key: "washi", label: "宣白月晕", dayHex: "#F9F8F5", nightHex: "#141311", note: "默认无酸宣纸" },
  {
    key: "porcelain",
    label: "冷素瓷白",
    dayHex: "#F6F6F4",
    nightHex: "#131312",
    note: "极净中性白瓷",
  },
  { key: "dawn", label: "破晓玉白", dayHex: "#F4F6F6", nightHex: "#121415", note: "微凉拂晓天光" },
  {
    key: "gallery",
    label: "极白画廊",
    dayHex: "#FAFAFA",
    nightHex: "#111111",
    note: "当代纯粹画廊",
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
      // Ignore storage failures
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
        // Ignore storage failures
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
        // Ignore storage failures
      }
    }
  }
  window.dispatchEvent(
    new CustomEvent(APPEARANCE_EVENT, {
      detail: { themeSetting: setting, effectiveTheme: resolveEffectiveTheme(setting) },
    }),
  );
}

/**
 * V6 Locked Eclipse Dual-Ring Day/Night + Four-Paper Switcher (`02 §3.1, §5.2`, Round 3 locked `sw-theme-eclipse`).
 * Uses native `[popover]` with anchor/fixed fallback so keyboard Esc and outside-click light-dismiss work cleanly.
 */
export function ThemePaperPopover({ compact = false }: Readonly<{ compact?: boolean }>) {
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [paper, setPaper] = useState<PaperKey>("washi");
  const [themeSetting, setThemeSetting] = useState<ThemeSetting>("system");
  const [effectiveTheme, setEffectiveTheme] = useState<"light" | "dark">("light");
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
        // Ignore
      }
      const nextPaper: PaperKey = isPaperKey(domPaper)
        ? domPaper
        : isPaperKey(storedPaper)
          ? storedPaper
          : "washi";
      document.documentElement.setAttribute("data-paper", nextPaper);
      setPaper(nextPaper);

      const domTheme = document.documentElement.getAttribute("data-theme");
      const nextSetting: ThemeSetting =
        domTheme === "light" || domTheme === "dark"
          ? domTheme
          : storedTheme === "light" || storedTheme === "dark"
            ? storedTheme
            : "system";
      setThemeSetting(nextSetting);
      setEffectiveTheme(resolveEffectiveTheme(nextSetting));
    };

    syncState();

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMq = () => syncState();
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY || e.key === PAPER_STORAGE_KEY) {
        if (e.key === THEME_STORAGE_KEY) {
          const val = e.newValue === "light" || e.newValue === "dark" ? e.newValue : "system";
          applyThemeSettingToDom(val, false);
        } else if (e.key === PAPER_STORAGE_KEY && isPaperKey(e.newValue)) {
          applyPaperToDom(e.newValue, false);
        }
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
    const onToggle = () => {
      const nowOpen = el.matches(":popover-open");
      setOpen(nowOpen);
      if (!nowOpen) {
        triggerRef.current?.focus();
      }
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, []);

  const handleOpenToggle = () => {
    const btn = triggerRef.current;
    const pop = popoverRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      setPanelPos({
        top: Math.round(rect.bottom + 8),
        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
      });
    }
    if (pop && typeof pop.togglePopover === "function") {
      pop.togglePopover();
    } else {
      setOpen((prev) => !prev);
    }
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleOpenToggle}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label="切换昼夜模式与四案素纸底色"
        title="昼夜与四案素纸"
        className={`inline-flex cursor-pointer items-center justify-center border border-[var(--border-control)] bg-[var(--bg-sheet)] text-[var(--ink-primary)] transition-[color,border-color,transform] duration-200 ease-[var(--ease-editorial)] hover:scale-[1.06] hover:border-[var(--accent-vermilion)] hover:text-[var(--accent-vermilion)] ${
          compact ? "h-[44px] w-[44px]" : "h-[34px] w-[34px] max-sm:h-[44px] max-sm:w-[44px]"
        }`}
      >
        {effectiveTheme === "dark" ? (
          <svg
            aria-hidden="true"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            className="h-[18px] w-[18px]"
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
        ) : (
          <svg
            aria-hidden="true"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            className="h-[18px] w-[18px]"
          >
            <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.35" />
            <circle cx="12" cy="12" r="3.4" fill="currentColor" />
          </svg>
        )}
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        style={{
          position: "fixed",
          top: `${panelPos.top}px`,
          right: `${panelPos.right}px`,
          left: "auto",
          bottom: "auto",
        }}
        className="ps-paper-popover w-[272px] max-w-[calc(100vw-24px)]"
      >
        <div className="mb-3 flex items-center justify-between border-b border-[var(--border-hair)] pb-2">
          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.06em] text-[var(--ink-secondary)]">
            昼夜模式与四案素纸
          </span>
          <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)]">
            V6.0
          </span>
        </div>

        <div className="mb-3">
          <div className="mb-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            昼夜显影
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { key: "light", label: "白昼" },
                { key: "dark", label: "夜间" },
                { key: "system", label: "跟随系统" },
              ] as const
            ).map((opt) => {
              const active = themeSetting === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyThemeSettingToDom(opt.key, true)}
                  className={`min-h-[30px] cursor-pointer border px-2 font-[family-name:var(--font-ui)] text-[12px] font-medium transition-colors max-sm:min-h-[44px] ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-page)]"
                      : "border-[var(--border-control)] bg-transparent text-[var(--ink-primary)] hover:border-[var(--accent-vermilion)]"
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
            全站素纸基底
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
                  className={`flex min-h-[36px] cursor-pointer items-center gap-2 border px-2 py-1.5 text-left transition-colors max-sm:min-h-[44px] ${
                    active
                      ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)]"
                      : "border-[var(--border-hair)] bg-transparent hover:border-[var(--border-control)]"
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
