import type { FactionKey } from "@powlshaw/contracts";
import { formatSiteCopy, SITE_COPY } from "@/config/site-copy";

export interface FactionGlyphProps {
  faction: FactionKey;
  factionName: string;
  showLabel?: boolean;
  className?: string;
}

/**
 * Dual-faction orthogonal banner SVG (`02 §R1.3`, `D33`, `D39`, `D59`, `D60`):
 * - `faction_a`: solid upright triangle (`▲`)
 * - `faction_b`: solid inverted triangle (`▼`)
 * Applies `×1.15` visual area compensation and strictly pairs shape with faction color token.
 */
export function FactionGlyph({
  faction,
  factionName,
  showLabel = true,
  className = "",
}: Readonly<FactionGlyphProps>) {
  const ariaLabel = formatSiteCopy(SITE_COPY.chrome.glyphs.factionAriaTemplate, {
    name: factionName,
  });
  const glyphColor = faction === "faction_a" ? "var(--faction-a)" : "var(--faction-b)";
  const inkColor = faction === "faction_a" ? "var(--faction-a-ink)" : "var(--faction-b-ink)";

  return (
    <span
      className={`inline-flex items-center gap-1.5 align-middle ${className}`.trim()}
      title={ariaLabel}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 12 12"
        role="img"
        aria-label={showLabel ? undefined : ariaLabel}
        aria-hidden={showLabel ? true : undefined}
        className="ps-glyph-size shrink-0 scale-[1.15] overflow-visible"
        style={{ color: glyphColor }}
      >
        {faction === "faction_a" ? (
          <polygon points="6,0.8 11.5,10.8 0.5,10.8" fill="currentColor" />
        ) : (
          <polygon points="0.5,1.2 11.5,1.2 6,11.2" fill="currentColor" />
        )}
      </svg>
      {showLabel ? (
        <span
          className="font-[family-name:var(--font-ui)] text-[0.8rem] font-medium tracking-[0.02em]"
          style={{ color: inkColor }}
        >
          {factionName}
        </span>
      ) : null}
    </span>
  );
}
