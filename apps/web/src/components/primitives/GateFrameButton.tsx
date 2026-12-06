import type { ReactNode } from "react";
import Link from "next/link";

export interface GateFrameButtonProps {
  href?: string;
  onClick?: () => void;
  variant?: "primary" | "secondary";
  /**
   * Tags `<Link>` with `transitionTypes={['bird-return']}` for Ritual ④ (`02`, `D66`).
   */
  birdReturnTransition?: boolean;
  children: ReactNode;
  className?: string;
}

/**
 * Prologue dual-hairline offset interlocking frame button (`02 §5.1.1`, `D66`, Scheme B).
 * `0px` right-angle, `min-width: 196px; min-height: 46px`, two `1px` frames offset by `6px × 5px`
 * that converge into a single frame on hover/focus-visible while rotating the leading `❖` glyph `45°`
 * into the vermilion accent (respecting `prefers-reduced-motion`).
 */
export function GateFrameButton({
  href,
  onClick,
  variant = "primary",
  birdReturnTransition = false,
  children,
  className = "",
}: Readonly<GateFrameButtonProps>) {
  const toneAttr = variant === "primary" ? "primary" : "secondary";

  const content = (
    <>
      <span aria-hidden="true" className="ps-gate-diamond">
        ❖
      </span>
      <span className="ps-gate-label">{children}</span>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        {...(birdReturnTransition ? { transitionTypes: ["bird-return"] } : {})}
        data-tone={toneAttr}
        className={`ps-gate-btn ${className}`.trim()}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      data-tone={toneAttr}
      className={`ps-gate-btn cursor-pointer bg-transparent ${className}`.trim()}
    >
      {content}
    </button>
  );
}
