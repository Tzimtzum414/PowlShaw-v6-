"use client";

import { useSyncExternalStore } from "react";

export interface PrologueEpigraphProps {
  pool: readonly string[];
}

let cachedRandomUnit: number | null = null;

function subscribeNoop() {
  return () => {};
}

function getClientRandomUnit(): number {
  if (cachedRandomUnit === null) {
    cachedRandomUnit = Math.random();
  }
  return cachedRandomUnit;
}

function getServerRandomUnit(): number | null {
  return null;
}

/**
 * Client-side random epigraph selector (`00-master §D66`, Redline #11):
 * Decoupled from `'use cache'` static shell; reserves deterministic `min-height: calc(2 * var(--lh))` (`CLS = 0`)
 * and includes a `<noscript>` fallback to the pool's opening line.
 */
export function PrologueEpigraph({ pool }: Readonly<PrologueEpigraphProps>) {
  const fallback = pool[0] ?? "";
  const randomUnit = useSyncExternalStore(subscribeNoop, getClientRandomUnit, getServerRandomUnit);

  const selected =
    randomUnit !== null && pool.length > 0
      ? (pool[Math.floor(randomUnit * pool.length)] ?? fallback)
      : null;

  return (
    <div className="my-[var(--spacing-1)] flex min-h-[calc(2*var(--lh))] max-w-[28rem] items-center justify-center font-[family-name:var(--font-marginalia)] text-[0.95rem] leading-[1.85] text-[var(--ink-secondary)]">
      {selected !== null ? (
        <p className="m-0 transition-opacity duration-[180ms] ease-[var(--ease-editorial)]">
          「{selected}」
        </p>
      ) : (
        <noscript>
          <p className="m-0">「{fallback}」</p>
        </noscript>
      )}
    </div>
  );
}
