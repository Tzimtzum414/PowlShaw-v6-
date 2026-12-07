import Link from "next/link";
import { ArictiaButton } from "@/components/primitives/ArictiaButton";
import { EditionNumeral } from "@/components/primitives/EditionNumeral";
import { Stamp } from "@/components/primitives/Stamp";
import {
  HOME_BULLETINS,
  HOME_CHRONICLE_EDITIONS,
  HOME_RECENT_WORKS,
  PRIMARY_TOWER_PLATE,
} from "@/components/editorial/HomeVisualCatalog";

/*
 * Refactoring UI Workflow B Constraint Brief (Final Locked V6 `/home`):
 * - Exclusive Cover: Primary Inverted Tokyo Tower (`α` Coaxial Vermilion 3D 1:1 Master + `L2` Viewport-Right Bleed + Extended Left Base Leg)
 * - Unified `ps-home-track` Left Editorial Spine (`近期新作` / `历年破晓` / `公告` aligned to exact `clamp(54px, 5vw, 76px)` clearance left of spire)
 * - Clean Spire-Pierced Rules (`ps-pierced-hairline-1px` & `ps-pierced-rule-2px` with ±24px breathing gap; `检索全部馆藏 →` left-aligned to track edge)
 * - One Primary Ritual Action (`ArictiaButton` `展读本届文集`) + Secondary (`评议展卷 →`).
 */

export function HomeEditorialExperience() {
  return (
    <div className="ps-home-spire-scope relative -mt-[var(--spacing-1)] flex flex-col">
      {/* ══════════════════════════════════════════════════════════════════════
          UPPER STAGE: Hero Cover + Literary Clock + Recent Works
          Extended-leg 3D Tokyo Tower anchors flush beneath the 58px frosted
          topbar on the viewport right (`L2`), piercing cleanly through
          `ps-pierced-hairline-1px` & `ps-pierced-rule-2px`.
          ══════════════════════════════════════════════════════════════════════ */}
      <div className="relative">
        <figure
          aria-label="倒悬东京塔视觉主图"
          /* Width scaled by 908/724 = 1.25414 so original 724px tower & spire stay at exact L2 coords while extended left leg reaches smoothly under topbar! */
          className="pointer-events-none absolute -top-[16px] -right-[20px] z-[5] block w-[70.2vw] max-w-[339px] select-none sm:-right-[24px] sm:w-[60.2vw] sm:max-w-[552px] lg:right-[calc(50%-50vw)] lg:w-[62.707vw] lg:max-w-[940.6px]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={PRIMARY_TOWER_PLATE.daySrc}
            srcSet={`${PRIMARY_TOWER_PLATE.daySrc1x} 908w, ${PRIMARY_TOWER_PLATE.daySrc} 1816w, ${PRIMARY_TOWER_PLATE.daySrc3x} 2724w`}
            sizes="(max-width: 639px) 70.2vw, (max-width: 1023px) 60.2vw, min(62.707vw, 940.6px)"
            width={PRIMARY_TOWER_PLATE.width}
            height={PRIMARY_TOWER_PLATE.height}
            alt="破晓第十届倒悬东京塔"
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
            alt="破晓第十届倒悬东京塔（夜间窑红版）"
            fetchPriority="low"
            decoding="async"
            className="ps-mode-night block h-auto w-full"
          />
        </figure>

        {/* 1. HERO · 本期排印封面 */}
        <section
          aria-labelledby="home-issue-title"
          className="relative z-[10] flex min-h-[clamp(440px,56vh,545px)] flex-col justify-between pt-[clamp(1.8rem,4.5vh,3.2rem)] pb-7"
        >
          <div className="max-w-[68%] sm:max-w-[56%] lg:max-w-[52%]">
            {/* Issue Eyebrow */}
            <p className="m-0 mb-3 flex flex-wrap items-center gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.14em] text-[var(--accent-vermilion-ink)]">
              <span>破晓正赛 · 当期卷</span>
              <span aria-hidden="true" className="text-[var(--ink-muted)]">
                ·
              </span>
              <span className="font-[family-name:var(--font-mono)] tracking-[0.08em] text-[var(--ink-muted)]">
                ISSUE NO. 10 / 2026
              </span>
            </p>

            {/* Giant Edition Numeral (`Newsreader 300`, coaxial Vermilion #B2342C / Night #CC6258) */}
            <div className="mb-4 w-fit">
              <EditionNumeral
                variant="hero"
                tone="vermilion"
                className="text-[clamp(5.4rem,13.5vw,11.2rem)] leading-[0.86] tracking-[-0.03em]"
              >
                10
              </EditionNumeral>
            </div>

            {/* Issue Main Title & Literary Lead */}
            <div className="mt-5 max-w-[34rem]">
              <h1
                id="home-issue-title"
                tabIndex={-1}
                className="m-0 font-[family-name:var(--font-display-serif)] text-[clamp(1.65rem,2.8vw,2.3rem)] leading-[1.3] font-normal tracking-[0.03em] text-[var(--ink-primary)] outline-none"
              >
                第十届破晓正赛 · 终轮文集
              </h1>
              <p className="mt-3 mb-0 max-w-[34ch] font-[family-name:var(--font-marginalia)] text-[0.98rem] leading-[1.82] text-[var(--ink-secondary)]">
                十载光阴收进素纸折页。本届起不再预设科幻与奇幻之界，仅凭题词与虚构重力彼此辨认。
              </p>

              {/* Keywords */}
              <div className="mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 border-t border-[var(--border-hair)] pt-3">
                <span className="font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.12em] text-[var(--ink-muted)]">
                  关键词
                </span>
                <span className="font-[family-name:var(--font-display-serif)] text-[0.94rem] tracking-[0.06em] text-[var(--ink-primary)]">
                  潮汐 <span className="text-[var(--ink-muted)]">/</span> 遗忘{" "}
                  <span className="text-[var(--ink-muted)]">/</span> 钟表匠
                </span>
              </div>

              {/* Single Primary Ritual CTA (`ArictiaButton`) + Secondary Review Link (zero Empty Room CTA) */}
              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
                <ArictiaButton href="/powlshaw" leadingGlyph="✥">
                  展读本届文集
                </ArictiaButton>
                <Link
                  href="/reviews"
                  className="inline-flex min-h-[44px] items-center font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.25em] hover:text-[var(--accent-vermilion-ink)] hover:underline"
                >
                  评议展卷 →
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 2. LITERARY CLOCK · 纯净留白文学时钟 */}
        <section aria-label="当刻文学引句" className="relative z-[10]">
          <div aria-hidden="true" className="ps-pierced-hairline-1px w-full" />
          <div className="ps-home-clock-track py-5">
            <blockquote className="m-0 flex flex-col gap-1.5">
              <p className="m-0 font-[family-name:var(--font-marginalia)] text-[0.98rem] leading-[1.8] text-[var(--ink-primary)]">
                「指针越过<strong className="font-semibold">夜色最深的一刻</strong>
                时，铁塔的影子才真正倒悬进纸页里。」
              </p>
              <footer className="flex items-baseline justify-end gap-3 text-right">
                <span className="font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                  21:40
                </span>
                <Link
                  href="/powlshaw"
                  className="font-[family-name:var(--font-marginalia)] text-[0.86rem] text-[var(--ink-secondary)] no-underline underline-offset-[0.2em] hover:text-[var(--accent-vermilion-ink)] hover:underline"
                >
                  ——《倒悬的观测站与第七次涨潮》
                </Link>
              </footer>
            </blockquote>
          </div>
        </section>

        {/* 3. RECENT WORKS · 近期新作 (Locked `刺线不遮字` column width + `检索全部馆藏 →` aligned to track right edge!) */}
        <section aria-labelledby="home-recent-heading" className="relative z-[10] pt-2">
          <div aria-hidden="true" className="ps-pierced-rule-2px w-full" />
          <div className="ps-home-track pt-[var(--spacing-h)]">
            <div className="flex items-baseline justify-between gap-4">
              <h2
                id="home-recent-heading"
                className="m-0 font-[family-name:var(--font-ui)] text-[0.8rem] font-normal leading-none tracking-[0.14em] text-[var(--ink-muted)]"
              >
                近期新作
              </h2>
              <Link
                href="/search"
                className="font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] no-underline underline-offset-[0.22em] hover:text-[var(--accent-vermilion-ink)] hover:underline"
              >
                检索全部馆藏 →
              </Link>
            </div>

            <div className="mt-4 border-y border-[var(--border-panel)] bg-[var(--bg-panel)]">
              {HOME_RECENT_WORKS.map((work, idx) => (
                <div
                  key={work.slug}
                  className={
                    idx < HOME_RECENT_WORKS.length - 1 ? "border-b border-[var(--row-rule-l3)]" : ""
                  }
                >
                  <Link
                    href="/powlshaw"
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
                      <span className="font-[family-name:var(--font-marginalia)] text-[0.84rem] text-[var(--ink-muted)]">
                        {work.motifTag}
                      </span>
                      <span className="font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)]">
                        {work.author}
                      </span>
                      <span className="hidden items-baseline gap-0.5 text-[var(--ink-muted)] sm:inline-flex">
                        <span className="font-[family-name:var(--font-mono)] text-[12px] tabular-nums">
                          {work.words.toLocaleString("en-US")}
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
          </div>
        </section>
      </div>

      {/* 4. CHRONICLE · 历年破晓 (Unified `ps-home-track` width matching `近期新作` exactly!) */}
      <section aria-labelledby="home-chronicle-heading" className="relative z-[10] mt-14">
        <div className="ps-home-track border-t-2 border-[var(--ink-primary)] pt-[var(--spacing-h)]">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="home-chronicle-heading"
              className="m-0 font-[family-name:var(--font-ui)] text-[0.8rem] font-normal leading-none tracking-[0.14em] text-[var(--ink-muted)]"
            >
              历年破晓
            </h2>
            <Link
              href="/events"
              className="font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-secondary)] no-underline hover:text-[var(--accent-vermilion-ink)] hover:underline"
            >
              历年活动集 →
            </Link>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2 border-y border-[var(--border-panel)] bg-[var(--bg-panel)] px-4 py-3.5">
            {HOME_CHRONICLE_EDITIONS.map((ed) => (
              <Link
                key={ed.code}
                href={ed.href}
                className={`inline-flex min-h-[36px] items-baseline gap-1.5 border px-2.5 py-1 no-underline transition-colors max-sm:min-h-[44px] ${
                  ed.active
                    ? "border-[var(--accent-vermilion)] bg-[var(--bg-panel-hover)] text-[var(--accent-vermilion-ink)]"
                    : "border-transparent text-[var(--ink-secondary)] hover:border-[var(--border-control)] hover:bg-[var(--bg-panel-hover)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span className="font-[family-name:var(--font-mono)] text-[12px] font-medium tabular-nums">
                  {ed.code}
                </span>
                <span className="font-[family-name:var(--font-ui)] text-[12.5px] font-medium">
                  {ed.label}
                </span>
              </Link>
            ))}
            <span aria-hidden="true" className="mx-1 text-[var(--border-control)]">
              ‖
            </span>
            <Link
              href="/events"
              className="inline-flex min-h-[36px] items-center px-2 font-[family-name:var(--font-ui)] text-[12.5px] font-medium text-[var(--ink-muted)] no-underline hover:text-[var(--ink-primary)] hover:underline max-sm:min-h-[44px]"
            >
              2018–2026 冬活 / 夏活与历年企划
            </Link>
          </div>
        </div>
      </section>

      {/* 5. BULLETINS · 公告 (Unified `ps-home-track` width matching `近期新作` & `历年破晓`!) */}
      <section aria-labelledby="home-bulletins-heading" className="relative z-[10] mt-14">
        <div className="ps-home-track border-t-2 border-[var(--ink-primary)] pt-[var(--spacing-h)]">
          <h2
            id="home-bulletins-heading"
            className="m-0 font-[family-name:var(--font-ui)] text-[0.8rem] font-normal leading-none tracking-[0.14em] text-[var(--ink-muted)]"
          >
            公告
          </h2>

          <div className="mt-4 border-y border-[var(--border-panel)] bg-[var(--bg-panel)] px-4 py-1">
            {HOME_BULLETINS.map((item) => (
              <details key={item.id} className="ps-bulletin-item">
                <summary className="ps-bulletin-summary">
                  <span className="shrink-0 font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                    {item.date}
                  </span>
                  {item.pinned ? (
                    <span className="shrink-0 border border-[var(--accent-vermilion)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[12px] font-medium leading-none text-[var(--accent-vermilion-ink)]">
                      置顶
                    </span>
                  ) : null}
                  <span className="font-[family-name:var(--font-body-serif)] text-[0.96rem] text-[var(--ink-primary)]">
                    {item.headline}
                  </span>
                </summary>
                <div className="pr-4 pb-3.5 pl-6 font-[family-name:var(--font-body-serif)] text-[0.9rem] leading-[1.82] text-[var(--ink-secondary)]">
                  {item.detail}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
