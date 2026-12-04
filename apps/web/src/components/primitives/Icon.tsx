import type { LucideIcon, LucideProps } from "lucide-react";

export interface IconProps extends Omit<LucideProps, "strokeLinecap" | "strokeLinejoin"> {
  icon: LucideIcon;
  size?: number;
  label?: string;
}

/**
 * Square-cap miter-join functional icon wrapper (`02 §R4, §R5`, `AST-23`, `D60`).
 * Overrides `lucide-react`'s default rounded strokes to `square / miter` (`1x: 1.5`, `>=2dppx: 1.25` via `.ps-engraved-icon`).
 * STRICT REDLINE: Restricted exclusively to inner-book functional UI (immersive reader bar, `/desk` studio toolbar, `/inbox`).
 * NEVER render `<Icon />` inside `(editorial)` masthead or work index lists.
 */
export function Icon({
  icon: LucideComponent,
  size = 15,
  label,
  className = "",
  ...rest
}: Readonly<IconProps>) {
  return (
    <LucideComponent
      size={size}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      className={`ps-engraved-icon inline-block shrink-0 align-middle ${className}`.trim()}
      {...rest}
    />
  );
}
