import type { TrackVariant } from "@powlshaw/contracts";
import { formatSiteCopy, SITE_COPY } from "@/config/site-copy";

export interface TrackGlyphProps {
  track: TrackVariant;
  isTeaRoom?: boolean;
  showLabel?: boolean;
  className?: string;
}

const TRACK_COLOR_VAR: Record<TrackVariant, string> = {
  fantasy: "var(--track-fantasy)",
  scifi: "var(--track-scifi)",
  out_of_comp: "var(--track-out-of-comp)",
  special: "var(--track-special)",
};

/**
 * Pixel-snapped orthogonal shape + color inline SVG glyph (`02 §R1.2`, `D33`, `D60`):
 * - `fantasy`: solid circle (`●`) in vermilion
 * - `scifi`: solid square (`■`) in pine-soot indigo
 * - `out_of_comp`: hollow circle (`○`) with `1.5px` non-scaling stroke in dry ink
 * - `special`: solid diamond (`◆`) with `×1.15` visual area compensation in antique bronze
 */
export function TrackGlyph({
  track,
  isTeaRoom = false,
  showLabel = false,
  className = "",
}: Readonly<TrackGlyphProps>) {
  const { glyphs } = SITE_COPY.chrome;
  const trackName =
    track === "fantasy"
      ? glyphs.trackFantasy
      : track === "scifi"
        ? glyphs.trackScifi
        : track === "special"
          ? glyphs.trackSpecial
          : isTeaRoom
            ? glyphs.trackTeaRoom
            : glyphs.trackOutOfComp;

  const ariaLabel = formatSiteCopy(glyphs.trackAriaTemplate, { name: trackName });
  const color = TRACK_COLOR_VAR[track];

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
        className={`ps-glyph-size shrink-0 overflow-visible ${track === "special" ? "scale-[1.15]" : ""}`.trim()}
        style={{ color }}
      >
        {track === "fantasy" ? (
          <circle cx="6" cy="6" r="5.5" fill="currentColor" />
        ) : track === "scifi" ? (
          <rect x="0.75" y="0.75" width="10.5" height="10.5" fill="currentColor" />
        ) : track === "out_of_comp" ? (
          <circle
            cx="6"
            cy="6"
            r="4.75"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <polygon points="6,0.3 11.7,6 6,11.7 0.3,6" fill="currentColor" />
        )}
      </svg>
      {showLabel ? (
        <span className="font-[family-name:var(--font-ui)] text-[0.8rem] tracking-[0.02em] text-[var(--ink-secondary)]">
          {trackName}
        </span>
      ) : null}
    </span>
  );
}
