"use client";

import { useEffect, useState } from "react";
import { THEME_STORAGE_KEY } from "@powlshaw/contracts";
import { SITE_COPY } from "@/config/site-copy";

export interface ThemeToggleButtonProps {
  variant?: "eyebrow" | "prologue" | "drawer";
  className?: string;
}

function applyResolvedTheme(next: "light" | "dark", persist: boolean) {
  const doc = document.documentElement;
  doc.setAttribute("data-theme", next);
  doc.style.colorScheme = next;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", next);
  }
  if (!persist) return;
  try {
    const osPrefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const osScheme = osPrefersDark ? "dark" : "light";
    // Per `modern-web-guidance` `dark-mode-toggle`: unpin storage when toggling back to current OS default
    if (next === osScheme) {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    }
  } catch {
    // Ignore storage restriction errors; DOM theme is already applied.
  }
}

export function ThemeToggleButton({
  variant = "eyebrow",
  className = "",
}: Readonly<ThemeToggleButtonProps>) {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);

  useEffect(() => {
    const syncFromDom = () => {
      const attr = document.documentElement.getAttribute("data-theme");
      if (attr === "light" || attr === "dark") {
        setTheme(attr);
        return;
      }
      const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      setTheme(prefersDark ? "dark" : "light");
    };

    syncFromDom();

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const stored = event.newValue;
      if (stored === "light" || stored === "dark") {
        applyResolvedTheme(stored, false);
        setTheme(stored);
      } else {
        const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
        const resolved = prefersDark ? "dark" : "light";
        applyResolvedTheme(resolved, false);
        setTheme(resolved);
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const handleToggle = () => {
    const currentAttr = document.documentElement.getAttribute("data-theme");
    const current =
      currentAttr === "light" || currentAttr === "dark"
        ? currentAttr
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    const next = current === "dark" ? "light" : "dark";
    applyResolvedTheme(next, true);
    setTheme(next);
  };

  const { prologue, chrome } = SITE_COPY;
  const labelText =
    variant === "prologue"
      ? `${prologue.themeLightLabel} / ${prologue.themeDarkLabel}`
      : variant === "drawer"
        ? theme === "dark"
          ? chrome.eyebrow.themeDarkFull
          : chrome.eyebrow.themeLightFull
        : chrome.eyebrow.themeToggle;

  const sizeClass =
    variant === "eyebrow" ? "min-h-[28px] px-1 text-[0.75rem]" : "min-h-[44px] px-2 text-[0.8rem]";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={prologue.themeSwitchAriaLabel}
      aria-pressed={theme === "dark"}
      className={`inline-flex cursor-pointer items-center bg-transparent font-[family-name:var(--font-ui)] tracking-[0.02em] text-[var(--ink-muted)] underline-offset-[0.2em] transition-colors duration-[120ms] hover:text-[var(--ink-primary)] hover:underline ${sizeClass} ${className}`.trim()}
    >
      [ {labelText} ]
    </button>
  );
}
