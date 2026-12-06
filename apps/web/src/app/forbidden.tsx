import Link from "next/link";
import { SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";
import { TowerPlate } from "@/components/primitives/TowerPlate";

/**
 * Fallback 403 boundary (`09 §4 R5`); primary page-level true HTTP 403 goes via `proxy.ts`
 * first-byte rewrite to `/_forbidden` (`P0-01`, `D26`). Mounts complete `mist` Tokyo Tower overhang & `24px` ink seal.
 */
export default function Forbidden() {
  const { errors } = SITE_COPY;

  return (
    <main className="mx-auto flex min-h-dvh max-w-[48rem] flex-col justify-center bg-[var(--bg-editorial)] px-6 py-[var(--spacing-3)] text-[var(--ink-primary)]">
      <div className="relative border-t-2 border-[var(--ink-primary)] pt-[var(--spacing-2)]">
        <TowerPlate tone="mist" size="masthead" placement="overhang" />

        {/* Tiered right clearance: eyebrow + heading clear the upper splayed legs while lower copy opens full width */}
        <div className="relative z-[1] pr-[7.25rem] sm:pr-[8.75rem] lg:pr-[10rem]">
          <div className="mb-[var(--spacing-1)] inline-flex items-center gap-[var(--spacing-h)]">
            <BrandMark size={24} interactiveHover={false} />
            <span className="font-[family-name:var(--font-ui)] text-[0.8rem] font-medium tracking-[0.14em] text-[var(--ink-muted)]">
              {errors.forbiddenEyebrow}
            </span>
          </div>

          <h1 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.95rem] font-normal tracking-[0.03em]">
            {errors.forbiddenTitle}
          </h1>
        </div>

        <p className="relative z-[1] mt-[var(--spacing-h)] mb-[var(--spacing-2)] text-[var(--ink-secondary)] sm:pr-[5.5rem] lg:pr-[6.5rem]">
          {errors.forbiddenDescription}
        </p>

        <div className="relative z-[1] flex flex-wrap items-center gap-4 font-[family-name:var(--font-ui)] text-[0.85rem] font-medium">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center border border-[var(--ink-primary)] px-5 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--ink-primary)] hover:text-[var(--bg-editorial)]"
          >
            {errors.forbiddenLoginAction}
          </Link>
          <Link
            href="/home"
            className="inline-flex min-h-[44px] items-center text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--ink-primary)] hover:underline"
          >
            [ {errors.forbiddenHomeAction} ]
          </Link>
        </div>
      </div>
    </main>
  );
}
