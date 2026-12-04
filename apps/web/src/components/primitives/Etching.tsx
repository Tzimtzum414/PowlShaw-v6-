import type { CSSProperties } from "react";
import type { EmblemAssetKey } from "@powlshaw/contracts";
import { ETCHING_MANIFEST } from "@/lib/ui/etchings-manifest.generated";

export interface EtchingProps {
  name: EmblemAssetKey;
  size?: "masthead" | "hero" | "specimen";
  tone?: "secondary" | "vermilion" | "event" | "primary";
  label?: string;
  className?: string;
}

/**
 * Vectorized 18th–19th-century botanical / astronomical copperplate etching (`02 §R5`, `D36`, `D58`).
 * Rendered exclusively via CSS `mask-image` + `background-color: currentColor` (strictly zero `filter: invert`).
 * Locks `aspect-ratio` from the build manifest for zero CLS.
 */
export function Etching({
  name,
  size = "masthead",
  tone = "secondary",
  label,
  className = "",
}: Readonly<EtchingProps>) {
  const entry = ETCHING_MANIFEST[name];
  const maskUrl = `url("${entry.url}")`;

  const sizeClass =
    size === "hero"
      ? "h-[calc(2*var(--lh-mobile))] sm:h-[clamp(96px,12vw,160px)]"
      : size === "specimen"
        ? "h-[98px]"
        : "h-[calc(2*var(--lh-mobile))] sm:h-[calc(3*var(--lh))]";

  const toneClass =
    tone === "vermilion"
      ? "text-[var(--accent-vermilion)]"
      : tone === "event"
        ? "text-[var(--ev-accent)]"
        : tone === "primary"
          ? "text-[var(--ink-primary)]"
          : "text-[var(--ink-secondary)]";

  const style: CSSProperties = {
    aspectRatio: String(entry.aspectRatio),
    backgroundColor: "currentColor",
    maskImage: maskUrl,
    maskSize: "contain",
    maskRepeat: "no-repeat",
    maskPosition: "center",
    WebkitMaskImage: maskUrl,
    WebkitMaskSize: "contain",
    WebkitMaskRepeat: "no-repeat",
    WebkitMaskPosition: "center",
  };

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={style}
      className={`inline-block shrink-0 select-none ${sizeClass} ${toneClass} ${className}`.trim()}
    />
  );
}
