/**
 * W3C Dual-Selector Text Anchor Rebinding & Non-Destructive Dotted Highlights (`07 §4 R1`, `D75`).
 *
 * - Normalizes prose paragraph text stripping `<rt>`, `<sup>`, `[data-bubble-ui]`, and `[aria-hidden]`.
 * - Delegates rebinding strictly to frozen `@powlshaw/contracts` `rebindTextAnchor`.
 * - Applies `1px dotted` underlines via CSS Custom Highlight API (`::highlight(ps-bubble-quote)`)
 *   with zero DOM mutation and zero line-height jitter.
 */

import {
  rebindTextAnchor,
  type MarginBubbleViewDto,
  type TextAnchorResult,
} from "@powlshaw/contracts";

export const BUBBLE_QUOTE_HIGHLIGHT = "ps-bubble-quote";
export const BUBBLE_QUOTE_ACTIVE_HIGHLIGHT = "ps-bubble-quote-active";

const PARAGRAPH_SELECTOR = "p, blockquote, li, h2, h3, pre";

export interface ReboundParagraphBubble {
  readonly bubble: MarginBubbleViewDto;
  readonly paragraphIndex: number;
  readonly start: number;
  readonly end: number;
  readonly status: "exact" | "context" | "fuzzy";
}

export interface ReboundChapterBubbles {
  readonly paragraphs: readonly HTMLElement[];
  readonly chapterNotes: readonly MarginBubbleViewDto[];
  readonly anchored: readonly ReboundParagraphBubble[];
  readonly byParagraph: ReadonlyMap<number, readonly ReboundParagraphBubble[]>;
  readonly orphaned: readonly MarginBubbleViewDto[];
}

export interface CapturedSelectionAnchor {
  readonly paragraphIndex: number;
  readonly charOffsetStart: number;
  readonly charOffsetEnd: number;
  readonly quoteExact: string;
  readonly quotePrefix: string;
  readonly quoteSuffix: string;
}

interface TextSegment {
  readonly node: Text;
  readonly start: number;
  readonly end: number;
}

function isIgnoredNode(node: Node, stopAt: HTMLElement): boolean {
  let current: Node | null = node.parentNode;
  while (current && current !== stopAt) {
    if (current instanceof HTMLElement) {
      const tag = current.tagName.toLowerCase();
      if (
        tag === "rt" ||
        tag === "rp" ||
        tag === "sup" ||
        current.getAttribute("data-bubble-ui") === "true" ||
        current.getAttribute("aria-hidden") === "true"
      ) {
        return true;
      }
    }
    current = current.parentNode;
  }
  return false;
}

export function collectProseParagraphs(proseEl: HTMLElement): HTMLElement[] {
  const raw = Array.from(proseEl.querySelectorAll<HTMLElement>(PARAGRAPH_SELECTOR));
  // Keep outermost text blocks so nested `p` inside `blockquote`/`li` do not double-count.
  return raw.filter((el) => {
    if (el.closest('[data-bubble-ui="true"]')) return false;
    let parent = el.parentElement;
    while (parent && parent !== proseEl) {
      if (parent.matches(PARAGRAPH_SELECTOR)) return false;
      parent = parent.parentElement;
    }
    return true;
  });
}

function collectNormalizedSegments(blockEl: HTMLElement): {
  readonly text: string;
  readonly segments: readonly TextSegment[];
} {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  const segments: TextSegment[] = [];
  let cursor = 0;
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    if (!isIgnoredNode(textNode, blockEl) && textNode.data.length > 0) {
      const len = textNode.data.length;
      segments.push({ node: textNode, start: cursor, end: cursor + len });
      cursor += len;
    }
    current = walker.nextNode();
  }
  const text = segments.map((s) => s.node.data).join("");
  return { text, segments };
}

/**
 * Maps an offset inside whitespace-collapsed text back to the raw concatenated segment text.
 */
function buildCollapsedMapping(rawText: string): {
  readonly collapsed: string;
  readonly rawStartByCollapsed: readonly number[];
} {
  let collapsed = "";
  const rawStartByCollapsed: number[] = [];
  let inWs = false;
  for (let i = 0; i < rawText.length; i += 1) {
    const ch = rawText[i] ?? "";
    if (/\s/u.test(ch)) {
      if (!inWs) {
        collapsed += " ";
        rawStartByCollapsed.push(i);
        inWs = true;
      }
    } else {
      collapsed += ch;
      rawStartByCollapsed.push(i);
      inWs = false;
    }
  }
  rawStartByCollapsed.push(rawText.length);
  return { collapsed, rawStartByCollapsed };
}

function locateDomRange(
  blockEl: HTMLElement,
  collapsedStart: number,
  collapsedEnd: number,
): Range | null {
  const { text, segments } = collectNormalizedSegments(blockEl);
  if (segments.length === 0) return null;
  const { rawStartByCollapsed } = buildCollapsedMapping(text);
  const rawStart =
    rawStartByCollapsed[Math.max(0, Math.min(collapsedStart, rawStartByCollapsed.length - 1))] ?? 0;
  const rawEnd =
    rawStartByCollapsed[Math.max(0, Math.min(collapsedEnd, rawStartByCollapsed.length - 1))] ??
    text.length;
  if (rawEnd <= rawStart) return null;

  let startNode: Text | null = null;
  let startLocal = 0;
  let endNode: Text | null = null;
  let endLocal = 0;

  for (const seg of segments) {
    if (!startNode && rawStart >= seg.start && rawStart < seg.end) {
      startNode = seg.node;
      startLocal = rawStart - seg.start;
    }
    if (rawEnd > seg.start && rawEnd <= seg.end) {
      endNode = seg.node;
      endLocal = rawEnd - seg.start;
      break;
    }
  }

  if (!startNode || !endNode) return null;
  const range = new Range();
  range.setStart(startNode, startLocal);
  range.setEnd(endNode, endLocal);
  return range;
}

export function rebindChapterBubbles(
  proseEl: HTMLElement,
  bubbles: readonly MarginBubbleViewDto[],
): ReboundChapterBubbles {
  const paragraphs = collectProseParagraphs(proseEl);
  const paragraphTexts = paragraphs.map((el) =>
    collectNormalizedSegments(el).text.replace(/\s+/gu, " "),
  );

  const chapterNotes: MarginBubbleViewDto[] = [];
  const anchored: ReboundParagraphBubble[] = [];
  const byParagraph = new Map<number, ReboundParagraphBubble[]>();
  const orphaned: MarginBubbleViewDto[] = [];

  for (const bubble of bubbles) {
    if (bubble.isChapterNote) {
      chapterNotes.push(bubble);
      continue;
    }
    const result: TextAnchorResult = rebindTextAnchor(paragraphTexts, bubble.anchor, "bubble");
    if (result.status === "chapter_note") {
      chapterNotes.push(bubble);
    } else if (
      result.status === "exact" ||
      result.status === "context" ||
      result.status === "fuzzy"
    ) {
      const bound: ReboundParagraphBubble = {
        bubble,
        paragraphIndex: result.paragraphIndex,
        start: result.start,
        end: result.end,
        status: result.status,
      };
      anchored.push(bound);
      const bucket = byParagraph.get(result.paragraphIndex);
      if (bucket) bucket.push(bound);
      else byParagraph.set(result.paragraphIndex, [bound]);
    } else {
      orphaned.push(bubble);
    }
  }

  return { paragraphs, chapterNotes, anchored, byParagraph, orphaned };
}

export function clearBubbleQuoteHighlights(): void {
  if (typeof window === "undefined") return;
  const registry = (CSS as unknown as { highlights?: Map<string, Highlight> }).highlights;
  if (!registry) return;
  registry.delete(BUBBLE_QUOTE_HIGHLIGHT);
  registry.delete(BUBBLE_QUOTE_ACTIVE_HIGHLIGHT);
}

export function applyBubbleQuoteHighlights(
  rebound: ReboundChapterBubbles,
  activeBubbleRef: string | null,
): void {
  clearBubbleQuoteHighlights();
  if (typeof window === "undefined" || rebound.anchored.length === 0) return;

  const registry = (CSS as unknown as { highlights?: Map<string, Highlight> }).highlights;
  const HighlightCtor = (globalThis as unknown as { Highlight?: typeof Highlight }).Highlight;
  if (!registry || !HighlightCtor) return;

  const baseRanges: Range[] = [];
  const activeRanges: Range[] = [];

  for (const item of rebound.anchored) {
    const paraEl = rebound.paragraphs[item.paragraphIndex];
    if (!paraEl) continue;
    const range = locateDomRange(paraEl, item.start, item.end);
    if (!range) continue;
    if (activeBubbleRef && item.bubble.bubbleRef === activeBubbleRef) {
      activeRanges.push(range);
    } else {
      baseRanges.push(range);
    }
  }

  if (baseRanges.length > 0) {
    registry.set(BUBBLE_QUOTE_HIGHLIGHT, new HighlightCtor(...baseRanges));
  }
  if (activeRanges.length > 0) {
    registry.set(BUBBLE_QUOTE_ACTIVE_HIGHLIGHT, new HighlightCtor(...activeRanges));
  }
}

/**
 * Extracts a W3C dual-selector anchor (`paragraphIndex`, `charOffsetStart/End`, `quoteExact`,
 * `quotePrefix <= 24`, `quoteSuffix <= 24`) from the live browser `Selection` inside `proseEl`.
 */
export function extractSelectionAnchor(proseEl: HTMLElement): CapturedSelectionAnchor | null {
  if (typeof window === "undefined") return null;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;

  const range = selection.getRangeAt(0);
  if (!proseEl.contains(range.commonAncestorContainer)) return null;

  const exact = selection.toString().replace(/\s+/gu, " ").trim();
  if (exact.length < 2 || exact.length > 1000) return null;

  const paragraphs = collectProseParagraphs(proseEl);
  let paragraphIndex = -1;
  let hostEl: HTMLElement | null = null;
  for (let i = 0; i < paragraphs.length; i += 1) {
    const p = paragraphs[i];
    if (p && p.contains(range.startContainer)) {
      paragraphIndex = i;
      hostEl = p;
      break;
    }
  }
  if (paragraphIndex < 0 || !hostEl) return null;

  const { text } = collectNormalizedSegments(hostEl);
  const normalizedHost = text.replace(/\s+/gu, " ");
  let start = normalizedHost.indexOf(exact);

  // If the phrase appears multiple times, compute precise offset from range start.
  if (start !== -1 && normalizedHost.indexOf(exact, start + 1) !== -1) {
    try {
      const prefixRange = new Range();
      prefixRange.setStart(hostEl, 0);
      prefixRange.setEnd(range.startContainer, range.startOffset);
      const beforeNormalized = prefixRange.toString().replace(/\s+/gu, " ");
      const candidate = normalizedHost.indexOf(exact, Math.max(0, beforeNormalized.length - 4));
      if (candidate !== -1) start = candidate;
    } catch {
      // Fallback to first occurrence
    }
  }

  if (start < 0) return null;
  const end = start + exact.length;
  const quotePrefix = normalizedHost.slice(Math.max(0, start - 24), start);
  const quoteSuffix = normalizedHost.slice(end, end + 24);

  return {
    paragraphIndex,
    charOffsetStart: start,
    charOffsetEnd: end,
    quoteExact: exact,
    quotePrefix,
    quoteSuffix,
  };
}
