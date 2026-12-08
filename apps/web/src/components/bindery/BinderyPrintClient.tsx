"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AnthologyBundleDto } from "@powlshaw/contracts";
import { fetchAnthologyBundleAction } from "@/app/(editorial)/search/actions";
import { ArictiaButton, EmptyState, Icon, StatusNotice } from "@/components/primitives";
import { formatSiteCopy, P3_UI_COPY, SITE_COPY } from "@/config/site-copy";
import { useBinderyBasket } from "@/lib/ui/bindery-basket";

export interface BinderyPrintClientProps {
  readonly querySlugs: readonly string[];
}

export function BinderyPrintClient({ querySlugs }: Readonly<BinderyPrintClientProps>) {
  const basket = useBinderyBasket();
  const p3 = P3_UI_COPY.search;
  const searchCopy = SITE_COPY.pages.search;

  const targetSlugs = querySlugs.length > 0 ? querySlugs : basket.slugs;
  const slugsKey = targetSlugs.join(",");

  const [bundleState, setBundleState] = useState<{
    readonly key: string;
    readonly data: AnthologyBundleDto | null;
    readonly error: string | null;
  }>({ key: "", data: null, error: null });

  useEffect(() => {
    const list = slugsKey ? slugsKey.split(",").filter(Boolean) : [];
    if (list.length === 0) return;
    let active = true;
    void fetchAnthologyBundleAction(list)
      .then((res) => {
        if (active) setBundleState({ key: slugsKey, data: res, error: null });
      })
      .catch(() => {
        if (active) {
          setBundleState({
            key: slugsKey,
            data: null,
            error: SITE_COPY.errors.serviceUnavailableTitle,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [slugsKey]);

  const loading = slugsKey.length > 0 && bundleState.key !== slugsKey;
  const bundle = slugsKey.length > 0 && bundleState.key === slugsKey ? bundleState.data : null;
  const error = slugsKey.length > 0 && bundleState.key === slugsKey ? bundleState.error : null;

  return (
    <div className="min-h-dvh bg-[var(--bg-page)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      {/* Screen-only control strip (hidden in `@media print`) */}
      <div className="ps-bindery-controls mx-auto mb-6 flex max-w-[148mm] flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hair)] pb-4">
        <div className="flex items-center gap-3">
          <Link
            href="/search"
            className="font-[family-name:var(--font-body-serif)] text-[0.9rem] text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)]"
          >
            {p3.binderyBackToSearch}
          </Link>
          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
            {p3.binderyPrintTitle}
          </span>
        </div>

        <ArictiaButton
          tone="zone"
          disabled={!bundle || bundle.works.length === 0}
          onClick={() => window.print()}
        >
          <Icon name="printer" size={14} />
          <span>{p3.binderyPrintAction}</span>
        </ArictiaButton>
      </div>

      {error ? (
        <div className="mx-auto mb-4 max-w-[148mm]">
          <StatusNotice variant="error">{error}</StatusNotice>
        </div>
      ) : null}

      {bundle && bundle.skippedSlugs.length > 0 ? (
        <div className="ps-bindery-controls mx-auto mb-4 max-w-[148mm]">
          <StatusNotice variant="info">
            {formatSiteCopy(p3.binderySkippedTemplate, { count: bundle.skippedSlugs.length })}
          </StatusNotice>
        </div>
      ) : null}

      {bundle && bundle.estimatedA5Pages > 100 ? (
        <div className="ps-bindery-controls mx-auto mb-4 max-w-[148mm]">
          <StatusNotice variant="info">{searchCopy.overPageLimitWarning}</StatusNotice>
        </div>
      ) : null}

      {loading ? (
        <p className="mx-auto max-w-[148mm] py-10 text-center font-[family-name:var(--font-body-serif)] text-[0.95rem] text-[var(--ink-muted)]">
          {SITE_COPY.chrome.status.loadingDelayed}
        </p>
      ) : !bundle || bundle.works.length === 0 ? (
        <div className="mx-auto max-w-[148mm]">
          <EmptyState message={p3.binderyNoEligible} />
        </div>
      ) : (
        <article className="ps-bindery-sheet mx-auto max-w-[148mm] border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-8 py-12">
          {/* Cover & TOC */}
          <header className="mb-10 border-b-2 border-[var(--ink-primary)] pb-6">
            <p
              lang="en"
              className="m-0 font-[family-name:var(--font-mono)] text-[11px] tracking-[0.14em] text-[var(--ink-muted)]"
            >
              POWLSHAW · EST. 2017 · A5 BINDERY
            </p>
            <h1 className="mt-3 mb-2 font-[family-name:var(--font-display-serif)] text-[1.8rem] font-normal tracking-[0.06em]">
              破晓合订本
            </h1>
            <ol className="mt-6 flex list-decimal flex-col gap-1.5 pl-5 font-[family-name:var(--font-body-serif)] text-[0.9rem] text-[var(--ink-secondary)]">
              {bundle.works.map((w) => (
                <li key={w.slug}>
                  <span className="text-[var(--ink-primary)]">{w.title}</span>
                  <span className="mx-2 text-[var(--ink-muted)]">·</span>
                  <span>{w.bylineText}</span>
                </li>
              ))}
            </ol>
          </header>

          {/* Works */}
          {bundle.works.map((work) => (
            <section key={work.slug} className="ps-bindery-chapter mb-12">
              <header className="mb-6 border-b border-[var(--border-hair)] pb-3">
                <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[1.35rem] font-normal">
                  {work.title}
                </h2>
                <p className="mt-1.5 mb-0 font-[family-name:var(--font-marginalia)] text-[0.88rem] text-[var(--ink-secondary)]">
                  {work.bylineText}
                  {work.publishedYearMonth ? ` · ${work.publishedYearMonth}` : ""}
                </p>
              </header>

              <div
                className="ps-prose font-[family-name:var(--font-body-serif)] text-[0.96rem] leading-[1.85]"
                data-paragraph-mode="cjk_indent"
                dangerouslySetInnerHTML={{ __html: work.normalizedHorizontalHtml }}
              />

              {work.sidenotes.length > 0 ? (
                <aside className="mt-6 border-t border-[var(--border-hair)] pt-4 font-[family-name:var(--font-marginalia)] text-[0.85rem] text-[var(--ink-secondary)]">
                  <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5">
                    {work.sidenotes.map((sn) => (
                      <li key={sn.id} dangerouslySetInnerHTML={{ __html: sn.contentHtml }} />
                    ))}
                  </ol>
                </aside>
              ) : null}
            </section>
          ))}
        </article>
      )}
    </div>
  );
}
