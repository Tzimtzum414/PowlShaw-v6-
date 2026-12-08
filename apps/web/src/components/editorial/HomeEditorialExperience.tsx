import Link from "next/link";
import type { HomePageViewDto, LiteraryClockQuoteDto, SiteCopyCatalog } from "@powlshaw/contracts";
import { ArictiaButton } from "@/components/primitives/ArictiaButton";
import { EmptyState } from "@/components/primitives/EmptyState";
import { RouteHeadingFocus } from "@/components/primitives/RouteHeadingFocus";
import { Stamp } from "@/components/primitives/Stamp";
import { PRIMARY_TOWER_PLATE } from "@/components/editorial/HomeVisualCatalog";
import { HomeEditionNumeral } from "@/components/editorial/HomeEditionNumeral";
import { LiteraryClockWidget } from "@/components/editorial/LiteraryClockWidget";
import { formatSiteCopy, P3_UI_COPY, SITE_COPY } from "@/config/site-copy";

export interface UnifiedChronicleYearRow {
  readonly year: number;
  readonly mainEdition: {
    readonly editionNumber: number;
    readonly title: string;
    readonly href: string;
  } | null;
  readonly specialEvents: readonly {
    readonly slug: string;
    readonly title: string;
    readonly href: string;
  }[];
  readonly specialCount: number;
}

export interface HomeEditorialExperienceProps {
  readonly data: HomePageViewDto;
  readonly chronicleRows: readonly UnifiedChronicleYearRow[];
  readonly initialClockQuote: LiteraryClockQuoteDto | null;
  readonly siteCopy?: SiteCopyCatalog;
}

function formatBylineText(work: HomePageViewDto["recentWorks"][number]): string {
  if (work.bylines.kind === "anonymous") {
    return work.bylines.stageAliasCode;
  }
  return work.bylines.authors.map((a) => a.displayName).join("、");
}

/*
 * Refactoring UI Workflow B Constraint Brief (Final Locked V6 `/home` + User Alignment):
 * - Exclusive Cover: H-02 custom hero slot if configured, defaulting to locked 3D Inverted Tokyo Tower
 *   (`α` Coaxial Vermilion + `L2` Viewport-Right Bleed + Extended Left Base Leg).
 * - Editable cover eyebrow (`copy.pages.home.mainEventEyebrow`, default `破晓·PawlkMon Going`),
 *   Georgia 400 (`<= 9rem`) giant numeral with conditional `>= 1024px` `<ViewTransition>`,
 *   enhanced primary `ArictiaButton` (`阅读当期作品`) + two spine-underline actions (`评议区` / `提问箱`).
 * - Pure-whitespace Literary Clock (`LiteraryClockWidget`: zero 4-char label, Calvino 10-line fallback).
 * - Recent Works: 12 real DB published works, pure typography rows (zero track icons) + `motif_tag`, empty `暂无`.
 * - Scheme B Unified 10-Year Chronicle Table (`2026→2017`): `gilatod.art`-inspired whisper-gray header strip +
 *   `1px` horizontal hairlines uniting `年份 ｜ 破晓正赛 ｜ 历年活动`.
 * - Native `<details>` accordion Bulletins (`暂无` empty state).
 */
export function HomeEditorialExperience({
  data,
  chronicleRows,
  initialClockQuote,
  siteCopy = SITE_COPY,
}: Readonly<HomeEditorialExperienceProps>) {
  const homeCopy = siteCopy.pages.home;
  const emptyCopy = siteCopy.empty;
  const p3 = P3_UI_COPY.home;

  const { cover, recentWorks, bulletins } = data;
  const coverEyebrow = homeCopy.mainEventEyebrow;
  const coverNumeral = cover.numeral || p3.coverNumeralFallback;
  const coverTitle = cover.title || homeCopy.offseasonTitle;
  const directoryHref = cover.links[0]?.href ?? "/powlshaw";
  const reviewsHref = cover.eventSlug
    ? `/reviews/${encodeURIComponent(cover.eventSlug)}`
    : "/reviews";
  const askboxHref = cover.eventSlug
    ? `/reviews/${encodeURIComponent(cover.eventSlug)}#askbox`
    : "/reviews";

  return (
    <div className="ps-home-spire-scope relative -mt-[var(--spacing-1)] flex flex-col">
      <RouteHeadingFocus targetId="home-issue-title" />

      {/* ══════════════════════════════════════════════════════════════════════
          UPPER STAGE: Hero Cover (H-02 / Locked 3D Inverted Tokyo Tower) +
          Pure-Whitespace Literary Clock + Recent Works
          ══════════════════════════════════════════════════════════════════════ */}
      <div className="relative overflow-x-clip">
        {cover.heroImagePath ? (
          <figure
            aria-label={coverTitle}
            className="pointer-events-none absolute top-0 -right-[20px] z-[5] block w-[70.2vw] max-w-[339px] select-none sm:-right-[24px] sm:w-[60.2vw] sm:max-w-[552px] lg:right-[calc(50%-50vw)] lg:w-[62.707vw] lg:max-w-[940.6px]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={cover.heroImagePath}
              alt={coverTitle}
              fetchPriority="high"
              decoding="async"
              className="block h-auto w-full object-contain"
            />
          </figure>
        ) : (
          <figure
            aria-label="倒悬东京塔视觉主图"
            className="pointer-events-none absolute top-0 -right-[20px] z-[5] block w-[70.2vw] max-w-[339px] select-none sm:-right-[24px] sm:w-[60.2vw] sm:max-w-[552px] lg:right-[calc(50%-50vw)] lg:w-[62.707vw] lg:max-w-[940.6px]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={PRIMARY_TOWER_PLATE.daySrc}
              srcSet={`${PRIMARY_TOWER_PLATE.daySrc1x} 908w, ${PRIMARY_TOWER_PLATE.daySrc} 1816w, ${PRIMARY_TOWER_PLATE.daySrc3x} 2724w`}
              sizes="(max-width: 639px) 70.2vw, (max-width: 1023px) 60.2vw, min(62.707vw, 940.6px)"
              width={PRIMARY_TOWER_PLATE.width}
              height={PRIMARY_TOWER_PLATE.height}
              alt="破晓倒悬东京塔"
              fetchPriority="high"
              decoding="async"
              className="ps-mode-day block h-auto w-full"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={PRIMARY_TOWER_PLATE.nightSrc}
              srcSet={`${PRIMARY_TOWER_PLATE.nightSrc1x} 908w, ${PRIMARY_TOWER_PLATE.nightSrc} 1816w, ${PRIMARY_TOWER_PLATE.nightSrc3x} 2724w`}
              sizes="(max-width: 639px) 70.2vw, (max-width: 1023px) 60.2vw, min(62.707vw, 940.6px)"
              width={PRIMARY_TOWER_PLATE.width}
              height={PRIMARY_TOWER_PLATE.height}
              alt="破晓倒悬东京塔（夜间窑红版）"
              fetchPriority="low"
              decoding="async"
              className="ps-mode-night block h-auto w-full"
            />
          </figure>
        )}

        {/* 1. HERO · 本期排印封面 */}
        <section
          aria-labelledby="home-issue-title"
          className="relative z-[10] flex min-h-[clamp(260px,38vh,340px)] flex-col justify-between pt-[clamp(1.6rem,4vh,3rem)] pb-6 sm:min-h-[clamp(390px,52vh,520px)] sm:pb-7"
        >
          <div className="max-w-[68%] sm:max-w-[56%] lg:max-w-[52%]">
            {/* Editable Current Activity / Issue Eyebrow */}
            <p className="m-0 mb-3 flex flex-wrap items-center gap-2 font-[family-name:var(--font-body-serif)] text-[0.9rem] font-normal tracking-[0.12em] text-[var(--accent-vermilion-ink)]">
              <span>{coverEyebrow}</span>
            </p>

            {/* Giant Edition Numeral (`Georgia / Newsreader 400`, cap 9rem, conditional `>= 1024px` `<ViewTransition>`) */}
            <HomeEditionNumeral numeral={coverNumeral} />

            {/* Issue Main Title */}
            <div className="mt-4 max-w-[34rem]">
              <h1
                id="home-issue-title"
                tabIndex={-1}
                className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.65rem,2.8vw,2.25rem)] leading-[1.3] font-normal tracking-[0.03em] text-[var(--ink-primary)] outline-none"
              >
                {coverTitle}
              </h1>

              {/* Keywords (hidden cleanly when DB event has no keywords) */}
              {cover.keywords.length > 0 ? (
                <div className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 border-t border-[var(--border-hair)] pt-3">
                  <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
                    {homeCopy.keywordsLabel}
                  </span>
                  <span className="font-[family-name:var(--font-display-serif)] text-[0.94rem] tracking-[0.06em] text-[var(--ink-primary)]">
                    {cover.keywords.map((kw, idx) => (
                      <span key={kw}>
                        {idx > 0 ? (
                          <span aria-hidden="true" className="mx-1.5 text-[var(--ink-muted)]">
                            /
                          </span>
                        ) : null}
                        {kw}
                      </span>
                    ))}
                  </span>
                </div>
              ) : null}

              {/* Enhanced Primary Ritual CTA + Two Spine-Underline Secondary Actions */}
              <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-3">
                <ArictiaButton href={directoryHref} leadingGlyph="✥">
                  {homeCopy.enterDirectoryLink}
                </ArictiaButton>
                <Link href={reviewsHref} className="ps-spine-action">
                  <span>{homeCopy.enterReviewsLink}</span>
                  <span aria-hidden="true" className="ps-spine-action__arrow">
                    →
                  </span>
                </Link>
                <Link href={askboxHref} className="ps-spine-action">
                  <span>{homeCopy.enterAskboxLink}</span>
                  <span aria-hidden="true" className="ps-spine-action__arrow">
                    →
                  </span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 2. LITERARY CLOCK · 纯净留白无标签文学时钟 */}
        <LiteraryClockWidget initialQuote={initialClockQuote} />

        {/* 3. RECENT WORKS · 近期新作 */}
        <section aria-labelledby="home-recent-heading" className="relative z-[10] pt-2">
          <div aria-hidden="true" className="ps-pierced-rule-2px w-full" />
          <div className="ps-home-track pt-[var(--spacing-h)]">
            <div className="flex items-baseline justify-between gap-4">
              <h2
                id="home-recent-heading"
                className="m-0 font-[family-name:var(--font-display-serif)] text-[0.95rem] leading-none font-normal tracking-[0.12em] text-[var(--ink-primary)]"
              >
                {homeCopy.recentWorksEyebrow}
              </h2>
              <Link
                href="/search"
                className="font-[family-name:var(--font-body-serif)] text-[0.875rem] text-[var(--ink-secondary)] underline decoration-[var(--border-control)] underline-offset-[0.24em] transition-colors duration-[140ms] hover:text-[var(--accent-vermilion-ink)] hover:decoration-[var(--accent-vermilion-ink)]"
              >
                {homeCopy.viewAllWorksLink}
              </Link>
            </div>

            {recentWorks.length === 0 ? (
              <div className="mt-4">
                <EmptyState message={emptyCopy.homeRecentWorks} />
              </div>
            ) : (
              <div className="mt-4 border-y border-[var(--border-panel)] bg-[var(--bg-panel)]">
                {recentWorks.map((work, idx) => (
                  <div
                    key={work.slug}
                    className={
                      idx < recentWorks.length - 1 ? "border-b border-[var(--row-rule-l3)]" : ""
                    }
                  >
                    <Link
                      href={`/works/${encodeURIComponent(work.slug)}`}
                      className="ps-work-row group relative flex min-h-[48px] flex-col justify-center gap-1 px-4 py-2.5 text-[var(--ink-primary)] no-underline transition-colors duration-[120ms] hover:bg-[var(--bg-panel-hover)] sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                    >
                      <div className="flex min-w-0 items-baseline gap-3">
                        <span className="w-[1.8rem] shrink-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                          {work.indexLabel}
                        </span>
                        <span className="ps-work-row-title truncate font-[family-name:var(--font-display-serif)] text-[1rem] tracking-[0.02em] text-[var(--ink-primary)]">
                          {work.title}
                        </span>
                        {work.isFinalist ? (
                          <Stamp variant="finalist" className="shrink-0 whitespace-nowrap" />
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-baseline justify-between gap-3 pl-[2.55rem] sm:justify-end sm:pl-0">
                        {work.motifTag ? (
                          <span className="font-[family-name:var(--font-marginalia)] text-[0.84rem] text-[var(--ink-muted)]">
                            {work.motifTag}
                          </span>
                        ) : null}
                        <span className="font-[family-name:var(--font-body-serif)] text-[0.875rem] text-[var(--ink-secondary)]">
                          {formatBylineText(work)}
                        </span>
                        <span className="hidden items-baseline gap-0.5 text-[var(--ink-muted)] sm:inline-flex">
                          <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums">
                            {work.wordCount.toLocaleString("en-US")}
                          </span>
                          <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium">
                            字
                          </span>
                        </span>
                      </div>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 4. UNIFIED 10-YEAR CHRONICLE TABLE · 方案 B「十年合轴编年表」（2026→2017） */}
      <section aria-labelledby="home-chronicle-heading" className="relative z-[10] mt-14">
        <div className="w-full border-t-2 border-[var(--ink-primary)] pt-[var(--spacing-h)]">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="home-chronicle-heading"
              className="m-0 font-[family-name:var(--font-display-serif)] text-[0.95rem] leading-none font-normal tracking-[0.12em] text-[var(--ink-primary)]"
            >
              {homeCopy.chronicleEyebrow}
            </h2>
            <Link
              href="/events"
              className="font-[family-name:var(--font-body-serif)] text-[0.875rem] text-[var(--ink-secondary)] underline decoration-[var(--border-control)] underline-offset-[0.24em] transition-colors duration-[140ms] hover:text-[var(--accent-vermilion-ink)] hover:decoration-[var(--accent-vermilion-ink)]"
            >
              {p3.chronicleAllEventsLink}
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto border-y border-[var(--border-panel)] bg-[var(--bg-panel)]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--border-hair)] bg-[var(--bg-whisper)]">
                  <th
                    scope="col"
                    className="w-[5.25rem] px-4 py-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.1em] text-[var(--ink-muted)]"
                  >
                    {p3.chronicleColYear}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.1em] text-[var(--ink-muted)]"
                  >
                    {p3.chronicleColMain}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.1em] text-[var(--ink-muted)]"
                  >
                    {p3.chronicleColSpecial}
                  </th>
                </tr>
              </thead>
              <tbody>
                {chronicleRows.map((row, idx) => (
                  <tr
                    key={row.year}
                    className={`group relative transition-colors duration-[120ms] hover:bg-[var(--bg-panel-hover)] ${
                      idx < chronicleRows.length - 1 ? "border-b border-[var(--row-rule-l3)]" : ""
                    }`}
                  >
                    <th
                      scope="row"
                      className="border-l-2 border-transparent px-4 py-3 align-baseline font-[family-name:var(--font-edition-numeral)] text-[1rem] font-normal text-[var(--ink-primary)] tabular-nums transition-colors duration-[120ms] group-hover:border-l-[var(--accent-vermilion)]"
                    >
                      {row.year}
                    </th>
                    <td className="px-4 py-3 align-baseline font-[family-name:var(--font-body-serif)] text-[0.94rem] text-[var(--ink-primary)]">
                      {row.mainEdition ? (
                        <Link
                          href={row.mainEdition.href}
                          className="inline-flex flex-wrap items-baseline gap-2 text-[var(--ink-primary)] underline decoration-[var(--border-control)] underline-offset-[0.24em] transition-colors duration-[140ms] hover:text-[var(--accent-vermilion-ink)] hover:decoration-[var(--accent-vermilion-ink)]"
                        >
                          <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--accent-vermilion-ink)] tabular-nums">
                            {String(row.mainEdition.editionNumber).padStart(2, "0")}
                          </span>
                          <span>{row.mainEdition.title}</span>
                        </Link>
                      ) : (
                        <span className="text-[var(--ink-muted)]">{p3.chronicleEmptyCell}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-baseline font-[family-name:var(--font-body-serif)] text-[0.9rem] text-[var(--ink-secondary)]">
                      {row.specialEvents.length > 0 ? (
                        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                          {row.specialEvents.map((ev) => (
                            <Link
                              key={ev.slug}
                              href={ev.href}
                              className="text-[var(--ink-secondary)] underline decoration-[var(--border-control)] underline-offset-[0.24em] transition-colors duration-[140ms] hover:text-[var(--ink-primary)] hover:decoration-[var(--ink-primary)]"
                            >
                              {ev.title}
                            </Link>
                          ))}
                        </div>
                      ) : row.specialCount > 0 ? (
                        <Link
                          href="/events"
                          className="text-[var(--ink-secondary)] underline decoration-[var(--border-control)] underline-offset-[0.24em] hover:text-[var(--ink-primary)]"
                        >
                          {formatSiteCopy(p3.chronicleSpecialCountTemplate, {
                            count: row.specialCount,
                          })}
                        </Link>
                      ) : (
                        <span className="text-[var(--ink-muted)]">{p3.chronicleEmptyCell}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 5. BULLETINS · 公告（手风琴展开） */}
      <section aria-labelledby="home-bulletins-heading" className="relative z-[10] mt-14">
        <div className="w-full border-t-2 border-[var(--ink-primary)] pt-[var(--spacing-h)]">
          <h2
            id="home-bulletins-heading"
            className="m-0 font-[family-name:var(--font-display-serif)] text-[0.95rem] leading-none font-normal tracking-[0.12em] text-[var(--ink-primary)]"
          >
            {homeCopy.bulletinsEyebrow}
          </h2>

          {bulletins.length === 0 ? (
            <div className="mt-4">
              <EmptyState message={emptyCopy.homeBulletins} />
            </div>
          ) : (
            <div className="mt-4 border-y border-[var(--border-panel)] bg-[var(--bg-panel)] px-4 py-1">
              {bulletins.map((item, bIdx) => {
                const dateLabel = item.publishedAt.slice(0, 10);
                const itemKey = `${item.publishedAt}-${bIdx}`;
                if (!item.detailHtml) {
                  return (
                    <div
                      key={itemKey}
                      className="flex items-baseline gap-3 border-b border-[var(--row-rule-l3)] py-3 last:border-b-0"
                    >
                      <span className="shrink-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                        {dateLabel}
                      </span>
                      {item.isPinned ? (
                        <span className="shrink-0 border border-[var(--accent-vermilion)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] leading-none font-medium text-[var(--accent-vermilion-ink)]">
                          {homeCopy.bulletinPinnedBadge}
                        </span>
                      ) : null}
                      <div
                        className="font-[family-name:var(--font-body-serif)] text-[0.95rem] text-[var(--ink-primary)] [&_p]:m-0"
                        dangerouslySetInnerHTML={{ __html: item.bodyHtml }}
                      />
                    </div>
                  );
                }

                return (
                  <details key={itemKey} className="ps-bulletin-item">
                    <summary className="ps-bulletin-summary">
                      <span className="shrink-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                        {dateLabel}
                      </span>
                      {item.isPinned ? (
                        <span className="shrink-0 border border-[var(--accent-vermilion)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] leading-none font-medium text-[var(--accent-vermilion-ink)]">
                          {homeCopy.bulletinPinnedBadge}
                        </span>
                      ) : null}
                      <span
                        className="font-[family-name:var(--font-body-serif)] text-[0.95rem] text-[var(--ink-primary)] [&_p]:m-0 [&_p]:inline"
                        dangerouslySetInnerHTML={{ __html: item.bodyHtml }}
                      />
                    </summary>
                    <div
                      className="pr-4 pb-3.5 pl-6 font-[family-name:var(--font-body-serif)] text-[0.9rem] leading-[1.82] text-[var(--ink-secondary)] [&_p]:my-2"
                      dangerouslySetInnerHTML={{ __html: item.detailHtml }}
                    />
                  </details>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
