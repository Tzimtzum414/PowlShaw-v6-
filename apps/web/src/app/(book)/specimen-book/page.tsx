import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Bookmark, FileText, Inbox, SlidersHorizontal } from "lucide-react";
import { SITE_COPY, SPECIMEN_COPY } from "@/config/site-copy";
import { BookThreeColumnWorkbench } from "@/components/book/BookThreeColumnWorkbench";
import { BookTitleBlock } from "@/components/book/BookTitleBlock";
import { Fleuron } from "@/components/primitives/Fleuron";
import { Icon } from "@/components/primitives/Icon";

export const metadata: Metadata = {
  title: SPECIMEN_COPY.bookWorkbench.pageTitle,
  robots: { index: false, follow: false },
};

/**
 * Inner-Book 3-Column Workbench & Functional Square-Miter Icon Specimen (`02 §3.2, §R0, §R5`):
 * Verifies:
 * 1. `1280×800` + `[A+ 21px]`: `13.5rem (216px) + 720px + 15.5rem (248px)` 3-column expansion with `scrollWidth <= clientWidth`
 * 2. `[A- 14px]`: marginalia `font-size: max(12.5px, 0.8em) >= 12.5px`
 * 3. `< 640px` mobile: `48px` merged single-bar header + scroll-retracted bottom-edge `[标准纸本]` persistent escape badge
 * 4. `<Icon />` (`lucide-react` overridden to `square / miter`) restricted strictly to inner-book functional UI
 */
export default function SpecimenBookWorkbenchPage() {
  const { bookWorkbench, sections } = SPECIMEN_COPY;

  const tocNode = (
    <nav aria-label={bookWorkbench.tocHeading} className="flex flex-col gap-2">
      <p className="m-0 mb-1 border-b border-[var(--border-hair)] pb-2 font-[family-name:var(--font-ui)] text-[0.76rem] tracking-[0.12em] text-[var(--ink-muted)]">
        {bookWorkbench.tocHeading}
      </p>
      {bookWorkbench.chapters.map((ch, idx) => (
        <a
          key={ch.index}
          href={`#chapter-${ch.index}`}
          className={`flex flex-col gap-0.5 border-l-2 py-1.5 pl-2.5 text-[0.84rem] no-underline ${
            idx === 0
              ? "border-[var(--ink-primary)] font-medium text-[var(--ink-primary)]"
              : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          }`}
        >
          <span>{ch.title}</span>
          <span className="font-[family-name:var(--font-mono)] text-[0.7rem] text-[var(--ink-muted)] tabular-nums">
            {ch.words}
          </span>
        </a>
      ))}

      <div className="mt-3 border-t border-[var(--border-hair)] pt-3">
        <Link
          href="/specimen"
          className="font-[family-name:var(--font-ui)] text-[0.78rem] text-[var(--ink-secondary)] no-underline hover:underline"
        >
          {SPECIMEN_COPY.backToEditorialSpecimen}
        </Link>
      </div>
    </nav>
  );

  const asideNode = (
    <div className="flex flex-col gap-4">
      <p className="m-0 border-b border-[var(--border-hair)] pb-2 font-[family-name:var(--font-ui)] text-[0.76rem] tracking-[0.12em] text-[var(--ink-muted)]">
        {bookWorkbench.asideHeading}
      </p>
      <p data-testid="marginalia-note" className="m-0">
        {bookWorkbench.asideNote1}
      </p>
      <p className="m-0 border-t border-[var(--border-hair)] pt-3">{bookWorkbench.asideNote2}</p>
      <p className="m-0 border-t border-[var(--border-hair)] pt-3">{bookWorkbench.asideNote3}</p>

      {/* Inner-Book Exclusive Square-Miter Functional Toolbar (`AST-23`, `02 §R5`) */}
      <div className="mt-2 border-t border-[var(--border-hair)] pt-3 font-[family-name:var(--font-ui)] text-[0.75rem] text-[var(--ink-muted)]">
        <span className="mb-2 block">AST-23 · square / miter</span>
        <div className="flex items-center gap-3 text-[var(--ink-primary)]">
          <Icon icon={BookOpen} label={SITE_COPY.chrome.nav.reading} />
          <Icon icon={FileText} label={SITE_COPY.chrome.nav.desk} />
          <Icon icon={Bookmark} label={SITE_COPY.pages.work.markWish} />
          <Icon icon={Inbox} label={SITE_COPY.chrome.nav.inbox} />
          <Icon icon={SlidersHorizontal} label={SITE_COPY.chrome.readerBar.mobileToolsTrigger} />
        </div>
      </div>
    </div>
  );

  return (
    <BookThreeColumnWorkbench leftToc={tocNode} rightAside={asideNode}>
      <BookTitleBlock
        eyebrow={bookWorkbench.workEyebrow}
        trackVariant="scifi"
        title={bookWorkbench.workTitle}
        subtitleHook={bookWorkbench.workLead}
        authorLine={bookWorkbench.workAuthor}
        wordCount={16610}
        publishedDateLabel="2026-12-02"
        catalogSlip={bookWorkbench.workCatalogSlip}
      />

      <div className="ps-prose" data-paragraph-mode="cjk_indent">
        {bookWorkbench.chapters.map((ch) => (
          <section key={ch.index} id={`chapter-${ch.index}`}>
            <h2 className="mt-[var(--spacing-1)] mb-[var(--spacing-h)] font-[family-name:var(--font-display-serif)] text-[1.25em] font-normal tracking-[0.03em] text-[var(--ink-primary)]">
              {ch.title}
            </h2>
            <p>{sections.s3CallSlipExcerpt}</p>
            <p>{sections.s4SamplePara1}</p>
            <p>{sections.s4SamplePara2}</p>
            <blockquote>{sections.s4Blockquote}</blockquote>
            <Fleuron variant="cjk-rings" />
          </section>
        ))}
      </div>
    </BookThreeColumnWorkbench>
  );
}
