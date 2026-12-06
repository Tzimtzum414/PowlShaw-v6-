export type FleuronVariant = "floral" | "asterism" | "cjk-rings";

export interface FleuronProps {
  variant?: FleuronVariant;
  className?: string;
}

/**
 * Classical chapter & section divider ornament (`02 §R4, §R5`, `AST-22`, `D60`).
 * Renders Western (`❧`, `⁂`) and East Asian triple-ring (`〇〇〇`) purely as `0.8em` inline SVGs
 * in `--ink-muted` to eliminate cross-font missing-glyph fallback, with `1 --lh` vertical breathing room.
 */
export function Fleuron({ variant = "cjk-rings", className = "" }: Readonly<FleuronProps>) {
  return (
    <div
      role="separator"
      className={`my-[var(--spacing-1)] flex items-center justify-center text-[var(--ink-muted)] select-none ${className}`.trim()}
    >
      {variant === "cjk-rings" ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 44 12"
          aria-hidden="true"
          className="h-[0.8em] w-auto overflow-visible"
        >
          <circle cx="6" cy="6" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.25" />
          <circle cx="22" cy="6" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.25" />
          <circle cx="38" cy="6" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.25" />
        </svg>
      ) : variant === "asterism" ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 20"
          aria-hidden="true"
          className="h-[0.9em] w-auto overflow-visible"
        >
          {/* Top star */}
          <path
            d="M12 1.2v5.6M9.5 2.6l5 2.8M14.5 2.6l-5 2.8"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="square"
          />
          {/* Bottom-left star */}
          <path
            d="M5.5 11.6v5.6M3 13l5 2.8M8 13l-5 2.8"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="square"
          />
          {/* Bottom-right star */}
          <path
            d="M18.5 11.6v5.6M16 13l5 2.8M21 13l-5 2.8"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="square"
          />
        </svg>
      ) : (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 28 18"
          aria-hidden="true"
          className="h-[0.9em] w-auto overflow-visible"
        >
          {/* Aldine leaf / floral heart fleuron (`❧`) */}
          <path
            d="M15.5 3.2c-3.4-2.2-8.2-.4-8.8 3.8-.5 3.3 2.3 6.2 6.8 6.8 3.2.4 6.1-.8 8.3-3.2M15.5 3.2c2.1 1.4 2.4 4.3.5 6-1.6 1.4-4.1 1.1-5.2-.6-.9-1.4-.4-3.2 1.1-3.9M9.2 12.2c-2.6 1.5-4.4 2.8-6.4 4.2M21.8 10.6c1.5-1.5 2.6-3.5 2.2-5.6-.4-2-2.2-3.2-4.1-2.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
        </svg>
      )}
    </div>
  );
}
