"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import { APPEARANCE_COPY, SITE_COPY } from "@/config/site-copy";
import { applyPaperToDom, useAppearanceState, V6_PAPERS } from "@/lib/ui/appearance";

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

export interface PaperSchemePopoverProps {
  compact?: boolean;
  variant?: "default" | "eyebrow";
  className?: string;
}

/**
 * V6 Standalone Four-Paper Scheme Popover (`02 §3.1, §5.2`):
 * - Decoupled from Day/Night switching: dedicated solely to selecting the four paper grounds
 *   (`washi / porcelain / dawn / gallery`), with swatches synced live to the active day/night scheme.
 * - Frameless, background-free 1.35px square/miter stacked-sheets trigger matching `DayNightToggle`.
 * - Uses native `popoverTarget` + `popover="auto"` + `@supports` CSS Anchor Positioning with fixed fallback;
 *   selecting a paper keeps the popover open for immediate side-by-side comparison.
 */
export function PaperSchemePopover({
  compact = false,
  variant = "default",
  className = "",
}: Readonly<PaperSchemePopoverProps>) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const popoverId = `ps-paper-scheme-${safeId}`;
  const anchorName = `--ps-paper-anchor-${safeId}`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const { paper, effectiveTheme } = useAppearanceState();
  const supportsAnchor = useSyncExternalStore(
    noopSubscribe,
    getSupportsAnchorClient,
    getSupportsAnchorServer,
  );
  const [panelPos, setPanelPos] = useState<{ top: number; right: number }>({ top: 64, right: 24 });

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

  const { prologue } = SITE_COPY;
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

  const sizeClass = compact
    ? "h-[44px] w-[44px]"
    : variant === "eyebrow"
      ? "h-[28px] w-[28px] [@media(pointer:coarse)]:h-[44px] [@media(pointer:coarse)]:w-[44px]"
      : "h-[34px] w-[34px] [@media(pointer:coarse)]:h-[44px] [@media(pointer:coarse)]:w-[44px]";

  const iconSizeClass = variant === "eyebrow" ? "h-[15px] w-[15px]" : "h-[19px] w-[19px]";

  return (
    <div className={`relative inline-flex items-center ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={popoverId}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={APPEARANCE_COPY.paperPopoverAria}
        title={APPEARANCE_COPY.paperPopoverAria}
        style={triggerStyle}
        data-open={open ? "true" : undefined}
        className={`ps-icon-action ${sizeClass}`}
      >
        <svg
          aria-hidden="true"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="square"
          strokeLinejoin="miter"
          className={iconSizeClass}
        >
          {/* Foreground folded paper sheet */}
          <path d="M4.5 6.5H13L16.5 10V20.5H4.5Z" />
          <path d="M13 6.5V10H16.5" />
          {/* Background offset stacked sheet edge */}
          <path d="M8 6.5V3.5H19.5V17H16.5" />
        </svg>
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        data-anchored={supportsAnchor ? "true" : "false"}
        style={popoverStyle}
        aria-label={prologue.paperSelectorTitle}
        className="ps-paper-popover w-[276px] max-w-[calc(100vw-24px)]"
      >
        <p className="m-0 mb-2.5 border-b border-[var(--border-hair)] pb-1.5 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--ink-muted)]">
          {prologue.paperSelectorTitle}
        </p>
        <div className="grid grid-cols-2 gap-2">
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
                className={`group flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 border px-2 py-1.5 text-left transition-colors duration-[140ms] ${
                  active
                    ? "border-[var(--zone-accent)] bg-[var(--bg-whisper)] text-[var(--ink-primary)]"
                    : "border-[var(--border-control)] bg-transparent text-[var(--ink-secondary)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <svg aria-hidden="true" viewBox="0 0 28 28" className="h-[26px] w-[26px] shrink-0">
                  <rect
                    x="0.5"
                    y="0.5"
                    width="27"
                    height="27"
                    fill={groundHex}
                    stroke={strokeHex}
                    strokeOpacity="0.45"
                    strokeWidth="1"
                  />
                  <rect
                    x="5"
                    y="5"
                    width="18"
                    height="18"
                    fill={sheetHex}
                    stroke={strokeHex}
                    strokeOpacity="0.32"
                    strokeWidth="0.75"
                  />
                  <line
                    x1="8"
                    y1="11.5"
                    x2="20"
                    y2="11.5"
                    stroke={strokeHex}
                    strokeOpacity="0.6"
                    strokeWidth="1.15"
                  />
                  <line
                    x1="8"
                    y1="15.5"
                    x2="17"
                    y2="15.5"
                    stroke={strokeHex}
                    strokeOpacity="0.42"
                    strokeWidth="1.15"
                  />
                </svg>
                <span className="min-w-0 flex-1 truncate font-[family-name:var(--font-ui)] text-[12px] font-medium">
                  {p.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
