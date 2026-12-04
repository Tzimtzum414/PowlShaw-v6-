import type { ReactNode } from "react";
import Link from "next/link";

export interface IndexTabProps {
  active?: boolean;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  count?: number;
  children: ReactNode;
  className?: string;
}

/**
 * Right-angle frameless `IndexTab` (`02 §R8`, `D40`) replacing pills/capsules sitewide.
 * Built-in `min-height: 44px` transparent touch target (`D57`); selected state displays a `2px solid var(--ink-primary)` bottom rule.
 */
export function IndexTab({
  active = false,
  href,
  onClick,
  disabled = false,
  count,
  children,
  className = "",
}: Readonly<IndexTabProps>) {
  const baseClasses =
    "relative inline-flex min-h-[44px] items-center gap-1.5 px-2.5 font-[family-name:var(--font-ui)] text-[0.82rem] tracking-[0.02em] no-underline transition-colors duration-[120ms] ease-[var(--ease-editorial)]";

  const stateClasses = disabled
    ? "cursor-not-allowed border-b border-dashed border-[var(--border-control)] text-[var(--ink-muted)]"
    : active
      ? "border-b-2 border-[var(--ink-primary)] font-medium text-[var(--ink-primary)]"
      : "border-b-2 border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]";

  const inner = (
    <>
      <span>{children}</span>
      {count !== undefined ? (
        <span className="font-[family-name:var(--font-mono)] text-[0.72rem] tabular-nums text-[var(--ink-muted)]">
          {count}
        </span>
      ) : null}
    </>
  );

  if (href && !disabled) {
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`${baseClasses} ${stateClasses} ${className}`.trim()}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      disabled={disabled}
      onClick={onClick}
      className={`cursor-pointer bg-transparent ${baseClasses} ${stateClasses} ${className}`.trim()}
    >
      {inner}
    </button>
  );
}
