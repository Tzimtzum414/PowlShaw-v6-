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
      ? "h-[28px] w-[28px] max-sm:h-[44px] max-sm:w-[44px]"
      : "h-[34px] w-[34px] max-sm:h-[44px] max-sm:w-[44px]";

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
        className="ps-paper-popover w-[264px] max-w-[calc(100vw-24px)]"
      >
        <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border-hair)] pb-2">
          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.06em] text-[var(--ink-secondary)]">
            {prologue.paperSelectorTitle}
          </span>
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
                className={`flex min-h-[36px] cursor-pointer items-center gap-2 border px-2 py-1.5 text-left transition-colors duration-[140ms] max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-[44px] ${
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
  );
}
