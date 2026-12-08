"use client";

import { useState } from "react";
import Link from "next/link";
import { CHAPTER_NOTE_PARAGRAPH_INDEX } from "@powlshaw/contracts";
import { SITE_COPY, SPECIMEN_COPY } from "@/config/site-copy";
import { BookTitleBlock } from "@/components/book/BookTitleBlock";
import { Fleuron, FLEURON_VARIANTS } from "@/components/primitives/Fleuron";
import { Icon } from "@/components/primitives/Icon";
import { MarginBubbleDrop } from "@/components/primitives/MarginBubbleDrop";
import { PaperDrawer } from "@/components/primitives/overlays";

const SAMPLE_BUBBLES = [
  {
    id: "ch-note",
    paragraphIndex: CHAPTER_NOTE_PARAGRAPH_INDEX,
    author: "林汐",
    body: "整章以浑仪刻度暗喻十年通信的时间差，收束于夜间邮政列车的轻震，节制而余韵悠长。",
  },
  {
    id: "p-1",
    paragraphIndex: 1,
    author: "陈微尘",
    body: "「四十宇一行」的铅印节律配合双破折号不断裂，读起来极像真正摊开在桌灯下的折页。",
  },
  {
    id: "p-2",
    paragraphIndex: 2,
    author: "沈南乔",
    body: "取消常驻三栏后，单栏黄金书页在 1280px 连点 [A+ 21px] 依然零溢出，眉批退入覆盖抽屉更安静。",
  },
] as const;

/**
 * V6 `(book)` Pure Single-Column Golden Folio + Overlay TOC / Notes Drawers + 20px MarginBubbleDrop (`02 §2.1`, `07 §3`, `D74`, `D75`).
 */
export function SpecimenBookReader() {
  const [tocOpen, setTocOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [activeBubbleId, setActiveBubbleId] = useState<string | null>(null);

  const { bookWorkbench, sections } = SPECIMEN_COPY;
  const { readerBar } = SITE_COPY.chrome;
  const { reading } = SITE_COPY.pages;

  const openBubble = (id: string) => {
    setActiveBubbleId(id);
    setNotesOpen(true);
  };

  return (
    <div className="flex flex-col">
      {/* Compact Overlay Drawer Triggers & 1.35px Square/Miter `<Icon />` Proof */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hair)] pb-3 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTocOpen(true)}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 border border-[var(--border-control)] bg-transparent px-3 text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)] max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-[44px]"
          >
            <Icon name="panel-left" size={14} />
            <span>{reading.tocDrawerTrigger}</span>
          </button>
          <button
            type="button"
            onClick={() => setNotesOpen(true)}
            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 border border-[var(--border-control)] bg-transparent px-3 text-[var(--ink-primary)] hover:bg-[var(--bg-whisper)] max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-[44px]"
          >
            <Icon name="message-square" size={14} />
            <span>{reading.notesDrawerTrigger}</span>
            <span className="font-[family-name:var(--font-en)] text-[12px] text-[var(--accent-vermilion-ink)] tabular-nums">
              {SAMPLE_BUBBLES.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-[var(--ink-muted)]">
          <Icon name="book-open" size={14} label={SITE_COPY.chrome.nav.reading} />
          <Icon name="bookmark" size={14} label={SITE_COPY.pages.work.markWish} />
          <Icon name="lock" size={12} label={SITE_COPY.desk.navPrivateDrawer} />
          <Link
            href="/specimen"
            className="inline-flex min-h-[36px] items-center text-[var(--ink-secondary)] no-underline hover:text-[var(--ink-primary)] hover:underline max-sm:min-h-[44px] [@media(pointer:coarse)]:min-h-[44px]"
          >
            {SPECIMEN_COPY.backToEditorialSpecimen}
          </Link>
        </div>
      </div>

      <BookTitleBlock
        eyebrow={bookWorkbench.workEyebrow}
        motifTag="浑仪 · 潮汐"
        title={bookWorkbench.workTitle}
        subtitleHook={bookWorkbench.workLead}
        authorLine={bookWorkbench.workAuthor}
        wordCount={16610}
        publishedDateLabel="2026-12-02"
      />

      <div className="ps-prose" data-paragraph-mode="cjk_indent">
        {bookWorkbench.chapters.map((ch, idx) => (
          <section key={ch.index} id={`chapter-${ch.index}`}>
            <h2 className="mt-[var(--spacing-1)] mb-[var(--spacing-h)] font-[family-name:var(--font-display-serif)] text-[1.25em] font-normal tracking-[0.03em] text-[var(--ink-primary)]">
              {ch.title}
            </h2>
            <p>
              {sections.s3CallSlipExcerpt}
              {idx === 0 ? (
                <MarginBubbleDrop
                  count={2}
                  active={activeBubbleId === "p-1"}
                  ariaLabel={`${reading.notesDrawerTrigger} · 2`}
                  onClick={() => openBubble("p-1")}
                  className="ml-1"
                />
              ) : null}
            </p>
            <p>
              {sections.s4SamplePara1}
              {idx === 0 ? (
                <MarginBubbleDrop
                  count={1}
                  active={activeBubbleId === "p-2"}
                  ariaLabel={`${reading.notesDrawerTrigger} · 1`}
                  onClick={() => openBubble("p-2")}
                  className="ml-1"
                />
              ) : null}
            </p>
            <p>{sections.s4SamplePara2}</p>
            <blockquote>{sections.s4Blockquote}</blockquote>
            <Fleuron variant={FLEURON_VARIANTS[idx % FLEURON_VARIANTS.length] ?? "cjk-rings"} />
          </section>
        ))}
      </div>

      {/* Left Overlay TOC Drawer */}
      <PaperDrawer
        open={tocOpen}
        onClose={() => setTocOpen(false)}
        title={reading.tocDrawerTrigger}
        side="left"
      >
        <nav aria-label={reading.tocDrawerTrigger} className="flex flex-col gap-1">
          {bookWorkbench.chapters.map((ch, idx) => (
            <a
              key={ch.index}
              href={`#chapter-${ch.index}`}
              onClick={() => setTocOpen(false)}
              className={`flex min-h-[44px] items-center justify-between border-l-2 px-3 no-underline ${
                idx === 0
                  ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)] font-medium text-[var(--ink-primary)]"
                  : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-whisper)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <span className="font-[family-name:var(--font-body-serif)] text-[0.9rem]">
                {ch.title}
              </span>
              <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                {ch.words}
              </span>
            </a>
          ))}
        </nav>
      </PaperDrawer>

      {/* Right Overlay Reading Notes Drawer (Pinned Chapter Note `paragraph_index = -1` + Paragraph Bubbles) */}
      <PaperDrawer
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        title={reading.notesDrawerTrigger}
        side="right"
      >
        <div className="flex flex-col gap-4">
          <div className="border-b border-[var(--border-hair)] pb-3">
            <p className="m-0 mb-1 font-[family-name:var(--font-ui)] text-[12px] font-medium tracking-[0.08em] text-[var(--accent-vermilion-ink)]">
              {reading.chapterNotesHeading} · SENTINEL {CHAPTER_NOTE_PARAGRAPH_INDEX}
            </p>
            <p className="m-0 font-[family-name:var(--font-marginalia)] text-[0.9rem] leading-[1.75] text-[var(--ink-primary)]">
              {SAMPLE_BUBBLES[0].body}
            </p>
            <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
              —— {SAMPLE_BUBBLES[0].author}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {SAMPLE_BUBBLES.slice(1).map((note) => (
              <div
                key={note.id}
                className={`border-l-2 py-1 pl-3 ${
                  activeBubbleId === note.id
                    ? "border-[var(--accent-vermilion)] bg-[var(--bg-whisper)]"
                    : "border-[var(--border-control)]"
                }`}
              >
                <p className="m-0 font-[family-name:var(--font-marginalia)] text-[0.88rem] leading-[1.75] text-[var(--ink-secondary)]">
                  {note.body}
                </p>
                <p className="m-0 mt-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  {note.author} · {readerBar.bubblesToggle}
                </p>
              </div>
            ))}
          </div>
        </div>
      </PaperDrawer>
    </div>
  );
}
