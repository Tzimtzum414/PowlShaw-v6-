import Link from "next/link";
import { SITE_COPY } from "@/config/site-copy";
import { BrandMark } from "@/components/primitives/BrandMark";
import { Etching } from "@/components/primitives/Etching";

/**
 * Fallback 403 boundary (`09 §4 R5`); primary page-level true HTTP 403 goes via `proxy.ts`
 * first-byte rewrite to `/_forbidden` (`P0-01`, `D26`). Mounts `AST-14` `comet` etching & `24px` ink seal (`02 §R5.3`).
 */
export default function Forbidden() {
  const { errors } = SITE_COPY;

  return (
    <main className="mx-auto flex min-h-dvh max-w-[48rem] flex-col justify-center bg-[var(--bg-editorial)] px-6 py-[var(--spacing-3)] text-[var(--ink-primary)]">
      <div className="border-t-2 border-[var(--ink-primary)] pt-[var(--spacing-2)]">
        <div className="flex flex-col-reverse items-start justify-between gap-6 sm:flex-row sm:items-start">
          <div className="flex-1">
            <div className="mb-[var(--spacing-1)] inline-flex items-center gap-[var(--spacing-h)]">
              <BrandMark size={24} interactiveHover={false} />
              <span className="font-[family-name:var(--font-ui)] text-[0.8rem] tracking-[0.14em] text-[var(--ink-muted)]">
                {errors.forbiddenEyebrow}
              </span>
            </div>

            <h1 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.95rem] font-normal tracking-[0.03em]">
              {errors.forbiddenTitle}
            </h1>
            <p className="mt-[var(--spacing-h)] mb-[var(--spacing-2)] text-[var(--ink-secondary)]">
              {errors.forbiddenDescription}
            </p>
          </div>

          <Etching name="comet" size="masthead" tone="secondary" />
        </div>

        <div className="flex flex-wrap items-center gap-4 font-[family-name:var(--font-ui)] text-[0.85rem]">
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
