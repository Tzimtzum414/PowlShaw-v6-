"use client";

import { useId, useMemo, useState, type CSSProperties } from "react";
import type { ReviewEntryViewDto, ReviewWorkGroupDto, SiteCopyCatalog } from "@powlshaw/contracts";
import { SITE_COPY } from "@/config/site-copy";
import { resolveDisplayTrailId, reviewParagraphs, voteLabel } from "./review-silk-helpers";

export interface DisplayReviewerTrail {
  readonly trailId: string;
  readonly judgeDisplayName: string;
  readonly reviewCount: number;
}

export interface ReviewSilkCanvasProps {
  readonly workGroups: readonly ReviewWorkGroupDto[];
  readonly teaRoomReviews?: readonly ReviewEntryViewDto[];
  readonly totalWorksInTrack: number;
  readonly hasMoreGroups: boolean;
  readonly loadingMore: boolean;
  readonly onLoadMore: () => void;
  readonly onJumpToReaderWork: (workSlug: string) => void;
  readonly siteCopy?: SiteCopyCatalog;
  readonly onJumpToReaderReview?: (workSlug: string, reviewRef: string) => void;
}

const MAX_WORKS = 16;
const MAX_REVIEWERS = 18;
const WIDTH = 1000;
const HEIGHT = 620;
const MIN_X = 92;
const MAX_X = 908;
const MIN_Y = 68;
const MAX_Y = 536;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const ACTION =
  "ps-action-btn ps-action-btn--compact min-h-[28px] px-2 font-[family-name:var(--font-ui)] text-[12px] font-medium [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]";
const FOCUS_RING =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-vermilion-ink)]";

interface Point {
  readonly x: number;
  readonly y: number;
}

interface WorkNode {
  readonly kind: "work";
  readonly id: string;
  readonly workSlug: string;
  readonly label: string;
}

interface ReviewerNode {
  readonly kind: "reviewer";
  readonly id: string;
  readonly label: string;
  readonly trail: DisplayReviewerTrail;
}

type SilkNode = WorkNode | ReviewerNode;

interface SilkThread {
  readonly review: ReviewEntryViewDto;
  readonly work: WorkNode;
  readonly reviewerId: string;
  readonly pairIndex: number;
  readonly pairCount: number;
}

interface SilkGraph {
  readonly nodes: readonly SilkNode[];
  readonly threads: readonly SilkThread[];
  readonly byNode: ReadonlyMap<string, readonly SilkThread[]>;
  readonly byRef: ReadonlyMap<string, SilkThread>;
}

interface StageNode {
  readonly node: SilkNode;
  readonly point: Point;
  readonly column: number;
}

interface StageSlot extends Point {
  readonly column: number;
}

type Preview =
  { readonly kind: "node"; readonly id: string } | { readonly kind: "thread"; readonly id: string };

function buildGraph(groups: readonly ReviewWorkGroupDto[]): SilkGraph {
  const works = new Map<string, WorkNode>();
  const trails = new Map<string, DisplayReviewerTrail>();
  const pairsByWork = new Map<string, Map<string, ReviewEntryViewDto[]>>();
  const pending: {
    readonly work: WorkNode;
    readonly trailId: string;
    readonly review: ReviewEntryViewDto;
    readonly pair: ReviewEntryViewDto[];
    readonly pairIndex: number;
  }[] = [];
  const seenRefs = new Set<string>();

  for (const group of groups) {
    if (group.work.kind !== "work") continue;

    const { workSlug, title } = group.work;
    let work = works.get(workSlug);

    if (!work) {
      if (works.size >= MAX_WORKS) continue;
      work = { kind: "work", id: `work:${workSlug}`, workSlug, label: title };
      works.set(workSlug, work);
    }

    let pairs = pairsByWork.get(workSlug);
    if (!pairs) {
      pairs = new Map();
      pairsByWork.set(workSlug, pairs);
    }

    for (const review of group.reviews) {
      if (seenRefs.has(review.reviewRef)) continue;

      const trailId = resolveDisplayTrailId(review);
      if (!trailId) continue;

      const trail = trails.get(trailId);
      if (!trail && trails.size >= MAX_REVIEWERS) continue;

      trails.set(trailId, {
        trailId,
        judgeDisplayName: trail?.judgeDisplayName ?? review.judgeDisplayName,
        reviewCount: (trail?.reviewCount ?? 0) + 1,
      });

      let pair = pairs.get(trailId);
      if (!pair) {
        pair = [];
        pairs.set(trailId, pair);
      }

      pending.push({ work, trailId, review, pair, pairIndex: pair.length });
      pair.push(review);
      seenRefs.add(review.reviewRef);
    }
  }

  const reviewers: ReviewerNode[] = Array.from(trails.values(), (trail) => ({
    kind: "reviewer",
    id: `reviewer:${trail.trailId}`,
    label: trail.judgeDisplayName,
    trail,
  }));
  const threads: SilkThread[] = pending.map(({ work, trailId, review, pair, pairIndex }) => ({
    work,
    reviewerId: `reviewer:${trailId}`,
    review,
    pairIndex,
    pairCount: pair.length,
  }));
  const byRef = new Map<string, SilkThread>();
  const byNode = new Map<string, SilkThread[]>();

  for (const thread of threads) {
    byRef.set(thread.review.reviewRef, thread);
    for (const nodeId of [thread.work.id, thread.reviewerId]) {
      const connected = byNode.get(nodeId);
      if (connected) connected.push(thread);
      else byNode.set(nodeId, [thread]);
    }
  }

  return { nodes: [...works.values(), ...reviewers], threads, byNode, byRef };
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result = Math.imul(result ^ value.charCodeAt(index), 16777619);
  }
  return result >>> 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function preferredPoint(node: SilkNode, index: number, count: number, columns: number): Point {
  const radius = Math.sqrt((index + 0.5) / Math.max(1, count));
  const angle = index * GOLDEN_ANGLE + (node.kind === "work" ? 0.35 : 2.4);
  const bias = columns === 1 ? 0 : node.kind === "work" ? -38 : 38;

  return {
    x: WIDTH / 2 + bias + Math.cos(angle) * radius * 410,
    y: (MIN_Y + MAX_Y) / 2 + Math.sin(angle) * radius * 237,
  };
}

function distanceSquared(first: Point, second: Point): number {
  return (first.x - second.x) ** 2 + (first.y - second.y) ** 2;
}

function placeNodes(nodes: readonly SilkNode[], columns: number): StageNode[] {
  const rows = Math.max(2, Math.ceil(nodes.length / columns));
  const slots: StageSlot[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const fraction = columns === 1 ? 0.5 : column / (columns - 1);
      const stagger = columns === 1 ? 0 : (row % 2 === 0 ? -1 : 1) * (1 - 2 * fraction) * 16;

      slots.push({
        x: clamp(MIN_X + (MAX_X - MIN_X) * fraction + stagger, MIN_X, MAX_X),
        y: MIN_Y + ((MAX_Y - MIN_Y) * row) / (rows - 1),
        column,
      });
    }
  }

  const workCount = nodes.filter((node) => node.kind === "work").length;
  const reviewerCount = nodes.length - workCount;
  let workIndex = 0;
  let reviewerIndex = 0;
  const entries = nodes.map((node) => ({
    node,
    preferred:
      node.kind === "work"
        ? preferredPoint(node, workIndex++, workCount, columns)
        : preferredPoint(node, reviewerIndex++, reviewerCount, columns),
  }));
  entries.sort((first, second) => hash(first.node.id) - hash(second.node.id));

  const assigned = entries.flatMap(({ node, preferred }) => {
    let bestIndex = 0;
    let bestCost = Infinity;

    for (const [index, slot] of slots.entries()) {
      const cost = distanceSquared(preferred, slot);
      if (cost < bestCost) {
        bestCost = cost;
        bestIndex = index;
      }
    }

    const [slot] = slots.splice(bestIndex, 1);
    return slot ? [{ node, preferred, slot }] : [];
  });

  for (let pass = 0; pass < 2; pass += 1) {
    for (const [index, first] of assigned.entries()) {
      for (let otherIndex = index + 1; otherIndex < assigned.length; otherIndex += 1) {
        const second = assigned[otherIndex];
        if (!second) continue;

        const current =
          distanceSquared(first.preferred, first.slot) +
          distanceSquared(second.preferred, second.slot);
        const swapped =
          distanceSquared(first.preferred, second.slot) +
          distanceSquared(second.preferred, first.slot);

        if (swapped < current) {
          const firstSlot = first.slot;
          first.slot = second.slot;
          second.slot = firstSlot;
        }
      }
    }
  }

  const placements = new Map(
    assigned.map(({ node, slot }) => {
      const seed = hash(node.id);
      return [
        node.id,
        {
          node,
          column: slot.column,
          point: {
            x: clamp(slot.x + (seed % 17) - 8, MIN_X, MAX_X),
            y: clamp(slot.y + (Math.floor(seed / 17) % 13) - 6, MIN_Y, MAX_Y),
          },
        },
      ] as const;
    }),
  );

  return nodes.flatMap((node) => {
    const placement = placements.get(node.id);
    return placement ? [placement] : [];
  });
}

function threadPath(thread: SilkThread, start: Point, end: Point): string {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const direction = hash(`${thread.work.id}:${thread.reviewerId}`) % 2 ? 1 : -1;
  const bow = direction * Math.min(72, Math.max(24, length * 0.17));
  const separation = Math.min(15, 112 / Math.max(1, thread.pairCount - 1));
  const parallel = (thread.pairIndex - (thread.pairCount - 1) / 2) * separation;
  const controlX = (start.x + end.x) / 2 - (dy / length) * (bow + parallel);
  const controlY = (start.y + end.y) / 2 + (dx / length) * (bow + parallel);

  return `M ${start.x} ${start.y} Q ${controlX} ${controlY} ${end.x} ${end.y}`;
}

function buildStage(graph: SilkGraph, columns: number) {
  const nodes = placeNodes(graph.nodes, columns);
  const points = new Map(nodes.map(({ node, point }) => [node.id, point]));
  const threads = graph.threads.flatMap((thread) => {
    const start = points.get(thread.work.id);
    const end = points.get(thread.reviewerId);
    return start && end ? [{ thread, path: threadPath(thread, start, end) }] : [];
  });

  return { nodes, threads };
}

function Astrolabe() {
  return (
    <g fill="none" stroke="var(--border-hair)" strokeWidth="1" opacity="0.55">
      <ellipse cx="500" cy="302" rx="410" ry="232" vectorEffect="non-scaling-stroke" />
      <ellipse cx="500" cy="302" rx="328" ry="184" vectorEffect="non-scaling-stroke" />
      <ellipse
        cx="500"
        cy="302"
        rx="242"
        ry="133"
        strokeDasharray="2 7"
        vectorEffect="non-scaling-stroke"
      />
      <path d="M 66 302 H 934 M 500 50 V 554" vectorEffect="non-scaling-stroke" />
      <path
        d="M 98 297 v 10 m 50 -7 v 4 m 50 -7 v 10 m 50 -7 v 4 m 50 -7 v 10 m 50 -7 v 4 m 50 -7 v 10 m 50 -7 v 4 m 104 -4 v 4 m 50 -7 v 10 m 50 -7 v 4 m 50 -7 v 10 m 50 -7 v 4 m 50 -7 v 10 m 50 -7 v 4 m 50 -7 v 10"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M 495 82 h 10 m -7 44 h 4 m -7 44 h 10 m -7 44 h 4 m -7 44 h 10 m -10 88 h 10 m -7 44 h 4 m -7 44 h 10 m -7 44 h 4 m -7 44 h 10"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M 70 105 V 72 H 105 M 895 72 H 930 V 105 M 70 499 V 532 H 105 M 895 532 H 930 V 499"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M 77 88 V 79 H 86 M 914 79 H 923 V 88 M 77 516 V 525 H 86 M 914 525 H 923 V 516"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

function NodeGlyph({
  kind,
  highlighted = false,
  delay = 0,
}: {
  readonly kind: SilkNode["kind"];
  readonly highlighted?: boolean;
  readonly delay?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="26"
      height="26"
      viewBox="0 0 26 26"
      className={
        kind === "work"
          ? "shrink-0 overflow-visible text-[var(--accent-vermilion)]"
          : `shrink-0 overflow-visible ${highlighted ? "text-[var(--accent-vermilion)]" : "text-[var(--accent-indigo-ink)]"}`
      }
    >
      {kind === "work" ? (
        <>
          <circle
            cx="13"
            cy="13"
            r="8"
            fill="color-mix(in oklab, var(--accent-vermilion) 12%, transparent)"
            stroke="currentColor"
            strokeWidth="0.85"
            opacity="0.65"
            className="origin-center motion-safe:animate-[ps-halo-breathe_3.6s_ease-in-out_infinite]"
            style={{ animationDelay: `${delay}s` }}
          />
          {highlighted && (
            <circle
              cx="13"
              cy="13"
              r="8"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              className="origin-center motion-safe:animate-[ps-ripple-out_2.6s_ease-out_infinite] motion-reduce:hidden"
            />
          )}
          <circle cx="13" cy="13" r="3.6" fill="currentColor" />
        </>
      ) : (
        <g stroke="currentColor" strokeWidth="1.35">
          <circle cx="13" cy="13" r="4.6" fill="var(--bg-page)" />
          <path d="M 13 3.5 V 6.1 M 13 19.9 V 22.5 M 3.5 13 H 6.1 M 19.9 13 H 22.5" fill="none" />
        </g>
      )}
    </svg>
  );
}

function ReviewMeta({ review }: { readonly review: ReviewEntryViewDto }) {
  const label = voteLabel(review.passVote);

  return (
    <>
      {review.publishedDateLabel && (
        <span className="font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink-muted)] tabular-nums">
          {review.publishedDateLabel}
        </span>
      )}
      {label && (
        <span className="rounded-[4px] bg-[var(--surface-mark-reading)] px-1.5 py-0.5 text-[var(--accent-vermilion-ink)]">
          {label}
        </span>
      )}
    </>
  );
}

function ReviewParagraphs({ bodyHtml }: { readonly bodyHtml: string }) {
  const paragraphs = useMemo(() => reviewParagraphs(bodyHtml), [bodyHtml]);

  return (
    <div className="space-y-1.5 [overflow-wrap:anywhere] font-[family-name:var(--font-body-serif)] text-[0.92rem] leading-[1.82] text-[var(--ink-primary)]">
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="m-0 whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}

function SilkStage({
  stage,
  columns,
  selectedRefs,
  highlightedRefs,
  highlightedNodes,
  preview,
  onlySelectedThreads,
  onPreview,
  onEndPreview,
  onToggleThread,
  onToggleNode,
}: {
  readonly stage: ReturnType<typeof buildStage>;
  readonly columns: number;
  readonly selectedRefs: ReadonlySet<string>;
  readonly highlightedRefs: ReadonlySet<string>;
  readonly highlightedNodes: ReadonlySet<string>;
  readonly preview: Preview | null;
  readonly onlySelectedThreads: boolean;
  readonly onPreview: (preview: Preview) => void;
  readonly onEndPreview: (preview: Preview) => void;
  readonly onToggleThread: (thread: SilkThread) => void;
  readonly onToggleNode: (node: SilkNode) => void;
}) {
  const hasHighlight = highlightedRefs.size > 0;
  const hasContext = hasHighlight || preview !== null;
  const visibleThreads = stage.threads.filter(
    ({ thread }) =>
      !onlySelectedThreads || !hasHighlight || highlightedRefs.has(thread.review.reviewRef),
  );

  return (
    <div className="relative isolate h-full overflow-hidden">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-label="作品与评委评议丝线"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        <Astrolabe />
        <g aria-hidden="true" fill="none" pointerEvents="none">
          {visibleThreads.map(({ thread, path }) => {
            const ref = thread.review.reviewRef;
            const highlighted = highlightedRefs.has(ref);

            return (
              <path
                key={ref}
                d={path}
                vectorEffect="non-scaling-stroke"
                stroke={highlighted ? "var(--accent-vermilion)" : "var(--accent-indigo-ink)"}
                strokeWidth={highlighted ? "1.85" : "0.95"}
                opacity={highlighted ? 0.95 : hasHighlight ? 0.1 : 0.26}
              />
            );
          })}
          {visibleThreads.map(({ thread, path }) => {
            const ref = thread.review.reviewRef;
            if (!highlightedRefs.has(ref)) return null;

            return (
              <g key={ref} className="motion-reduce:hidden">
                <path
                  d={path}
                  vectorEffect="non-scaling-stroke"
                  stroke="color-mix(in oklab, var(--bg-sheet) 72%, var(--accent-vermilion))"
                  strokeWidth="1.25"
                  strokeDasharray="4 12"
                  strokeLinecap="round"
                  className="motion-safe:animate-[ps-silk-flow_1.8s_linear_infinite]"
                />
                <circle
                  r="3"
                  fill="var(--bg-sheet)"
                  stroke="var(--accent-vermilion)"
                  strokeWidth="1.4"
                >
                  <animateMotion dur="2.8s" repeatCount="indefinite" path={path} />
                </circle>
              </g>
            );
          })}
        </g>
        {visibleThreads.map(({ thread, path }) => {
          const ref = thread.review.reviewRef;
          const interaction: Preview = { kind: "thread", id: ref };
          const selected = selectedRefs.has(ref);

          return (
            <path
              key={ref}
              d={path}
              role="button"
              tabIndex={0}
              aria-label={`《${thread.work.label}》 · ${thread.review.judgeDisplayName}的评议`}
              aria-pressed={selected}
              fill="none"
              stroke="transparent"
              strokeWidth="14"
              vectorEffect="non-scaling-stroke"
              className="pointer-events-auto cursor-pointer outline-none focus-visible:stroke-[color-mix(in_oklab,var(--accent-vermilion)_20%,transparent)]"
              style={{ pointerEvents: "stroke" }}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch") onPreview(interaction);
              }}
              onPointerLeave={() => onEndPreview(interaction)}
              onFocus={() => onPreview(interaction)}
              onBlur={() => onEndPreview(interaction)}
              onClick={() => onToggleThread(thread)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                if (!event.repeat) onToggleThread(thread);
              }}
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0">
        {stage.nodes.map(({ node, point, column }) => {
          const interaction: Preview = { kind: "node", id: node.id };
          const highlighted = highlightedNodes.has(node.id);
          const edge =
            columns === 1
              ? "justify-center"
              : column === 0
                ? "justify-start"
                : column === columns - 1
                  ? "justify-end"
                  : "justify-center";
          const edgeShift =
            columns === 1 || (column > 0 && column < columns - 1)
              ? "left-1/2 -translate-x-1/2"
              : column === 0
                ? "left-[calc(50%_-_8px)]"
                : "right-[calc(50%_-_8px)]";
          const style: CSSProperties = {
            left: `${(point.x / WIDTH) * 100}%`,
            top: `${(point.y / HEIGHT) * 100}%`,
          };

          return (
            <button
              key={node.id}
              type="button"
              style={style}
              title={node.label}
              aria-label={
                node.kind === "work"
                  ? `《${node.label}》`
                  : `${node.label} · ${node.trail.reviewCount} 则评议`
              }
              data-silk-node={node.id}
              className={`pointer-events-auto absolute flex h-[44px] min-w-[44px] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[4px] border-0 bg-transparent p-0 motion-safe:transition-opacity [@media(pointer:coarse)]:min-h-[44px] ${FOCUS_RING} ${highlighted ? "z-20 opacity-100" : `z-10 ${hasContext ? "opacity-45" : "opacity-100"}`}`}
              onPointerEnter={(event) => {
                if (event.pointerType !== "touch") onPreview(interaction);
              }}
              onPointerLeave={() => onEndPreview(interaction)}
              onFocus={() => onPreview(interaction)}
              onBlur={() => onEndPreview(interaction)}
              onClick={() => onToggleNode(node)}
            >
              <NodeGlyph
                kind={node.kind}
                highlighted={highlighted}
                delay={-((hash(node.id) % 360) / 100)}
              />
              <span
                className={`absolute top-[calc(50%_+_12px)] flex w-max items-center ${edge} ${edgeShift}`}
              >
                <span
                  className={`max-w-[min(144px,18cqw)] truncate rounded-[4px] bg-[color-mix(in_oklab,var(--bg-page)_88%,transparent)] px-1.5 py-0.5 text-[12px] leading-[1.35] backdrop-blur-[1px] ${node.kind === "work" ? "font-[family-name:var(--font-display-serif)]" : "font-[family-name:var(--font-ui)] font-medium"} ${highlighted ? "text-[var(--accent-vermilion-ink)] underline decoration-[var(--accent-vermilion-ink)] underline-offset-[3px]" : "text-[var(--ink-primary)]"}`}
                >
                  {node.kind === "work" ? `《${node.label}》` : node.label}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ReviewSilkCanvas({
  workGroups,
  teaRoomReviews,
  totalWorksInTrack,
  hasMoreGroups,
  loadingMore,
  onLoadMore,
  onJumpToReaderWork,
  siteCopy = SITE_COPY,
  onJumpToReaderReview,
}: ReviewSilkCanvasProps) {
  const readerTitleId = useId();
  const teaRoomTitleId = useId();
  const graph = useMemo(() => buildGraph(workGroups), [workGroups]);
  const stageColumns = graph.nodes.length > 24 ? 6 : graph.nodes.length > 14 ? 5 : 4;
  const stage = useMemo(() => buildStage(graph, stageColumns), [graph, stageColumns]);
  const [selection, setSelection] = useState<readonly string[] | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [onlySelectedThreads, setOnlySelectedThreads] = useState(false);
  const firstRef = graph.threads[0]?.review.reviewRef;
  const requestedRefs = selection ?? (firstRef === undefined ? [] : [firstRef]);
  const selectedThreads = requestedRefs.flatMap((ref) => {
    const thread = graph.byRef.get(ref);
    return thread ? [thread] : [];
  });
  const selectedRefs = new Set(selectedThreads.map(({ review }) => review.reviewRef));
  const highlightedRefs = new Set(selectedRefs);
  const highlightedNodes = new Set<string>();
  const activePreview =
    preview?.kind === "node" && !graph.nodes.some(({ id }) => id === preview.id)
      ? null
      : preview?.kind === "thread" && !graph.byRef.has(preview.id)
        ? null
        : preview;

  if (activePreview?.kind === "node") {
    highlightedNodes.add(activePreview.id);
    for (const thread of graph.byNode.get(activePreview.id) ?? []) {
      highlightedRefs.add(thread.review.reviewRef);
    }
  } else if (activePreview?.kind === "thread") {
    highlightedRefs.add(activePreview.id);
  }

  for (const ref of highlightedRefs) {
    const thread = graph.byRef.get(ref);
    if (!thread) continue;
    highlightedNodes.add(thread.work.id);
    highlightedNodes.add(thread.reviewerId);
  }

  function updateSelection(refs: readonly string[]) {
    if (refs.length === 0) return;

    setSelection((previous) => {
      const current = new Set(
        (previous ?? (firstRef === undefined ? [] : [firstRef])).filter((ref) =>
          graph.byRef.has(ref),
        ),
      );

      if (refs.every((ref) => current.has(ref))) {
        for (const ref of refs) current.delete(ref);
      } else {
        for (const ref of refs) current.add(ref);
      }

      return Array.from(current);
    });
  }

  function clearSelection() {
    setSelection([]);
    setPreview(null);
  }

  function endPreview(interaction: Preview) {
    setPreview((current) =>
      current?.kind === interaction.kind && current.id === interaction.id ? null : current,
    );
  }

  const displayedWorkCount = graph.nodes.filter(({ kind }) => kind === "work").length;

  return (
    <div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <section
          aria-label="评议丝线图"
          className="flex min-w-0 flex-col border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] lg:col-span-7 xl:col-span-8"
        >
          <div className="flex min-h-[49px] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--border-hair)] px-3 py-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
            <div className="flex min-h-[28px] flex-wrap items-center gap-x-3">
              <span className="inline-flex items-center gap-0.5">
                <NodeGlyph kind="work" />
                作品 {displayedWorkCount}/{totalWorksInTrack}
              </span>
              <span className="inline-flex items-center gap-0.5">
                <NodeGlyph kind="reviewer" />
                评委
              </span>
              <span role="status" aria-live="polite" aria-atomic="true">
                已选 {selectedThreads.length} 则评议
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={onlySelectedThreads}
                data-tone="core"
                className={`${FOCUS_RING} cursor-pointer ${
                  onlySelectedThreads
                    ? "min-h-[28px] border border-[var(--accent-vermilion)] bg-[var(--surface-mark-reading)] px-2 text-[12px] font-medium text-[var(--accent-vermilion-ink)] transition-colors hover:bg-[var(--bg-whisper)] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
                    : ACTION
                }`}
                onClick={() => setOnlySelectedThreads((current) => !current)}
              >
                仅看已选丝线
              </button>
              <button
                type="button"
                className={`${ACTION} ${FOCUS_RING}`}
                data-tone="core"
                disabled={selectedRefs.size === 0 && activePreview === null}
                onClick={clearSelection}
              >
                清除选择
              </button>
              {(hasMoreGroups || loadingMore) && (
                <button
                  type="button"
                  className={`${ACTION} ${FOCUS_RING}`}
                  data-tone="core"
                  disabled={loadingMore}
                  aria-busy={loadingMore}
                  onClick={onLoadMore}
                >
                  {loadingMore ? "加载中…" : "加载更多"}
                </button>
              )}
            </div>
          </div>
          <div className="relative h-[560px] flex-1 bg-[var(--bg-page)] [container-type:inline-size] sm:h-[620px]">
            <SilkStage
              stage={stage}
              columns={stageColumns}
              selectedRefs={selectedRefs}
              highlightedRefs={highlightedRefs}
              highlightedNodes={highlightedNodes}
              preview={activePreview}
              onlySelectedThreads={onlySelectedThreads}
              onPreview={setPreview}
              onEndPreview={endPreview}
              onToggleThread={(thread) => updateSelection([thread.review.reviewRef])}
              onToggleNode={(node) =>
                updateSelection(
                  (graph.byNode.get(node.id) ?? []).map(({ review }) => review.reviewRef),
                )
              }
            />
          </div>
        </section>

        <section
          aria-labelledby={readerTitleId}
          className="flex h-[611px] min-w-0 flex-col border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] sm:h-[671px] lg:col-span-5 xl:col-span-4"
        >
          <header className="flex min-h-[49px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hair)] px-4 py-1">
            <h2
              id={readerTitleId}
              className="m-0 font-[family-name:var(--font-display-serif)] text-[0.95rem] font-normal tracking-[0.04em] text-[var(--ink-primary)]"
            >
              展读评议 · {selectedThreads.length} 则
            </h2>
            <button
              type="button"
              className={`${ACTION} ${FOCUS_RING}`}
              data-tone="core"
              disabled={selectedRefs.size === 0}
              onClick={clearSelection}
            >
              清空
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3.5">
            {selectedThreads.length === 0 && (
              <p className="grid min-h-full place-items-center px-2 py-4 text-center font-[family-name:var(--font-body-serif)] text-[0.9rem] leading-[1.82] text-[var(--ink-muted)]">
                {graph.threads.length > 0
                  ? "轻点左侧作品墨晕、评委线轴或丝线，在此依次展读对应评议。"
                  : "暂无可展读的评议。"}
              </p>
            )}

            {selectedThreads.map(({ work, review }) => (
              <article
                key={review.reviewRef}
                className="space-y-2.5 rounded-[12px] border border-[var(--border-hair)] bg-[var(--bg-page)] px-4 py-3.5 transition-colors hover:border-[var(--border-control)]"
              >
                <header className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1.5">
                  <div className="min-w-0 flex-1 basis-32">
                    <h3 className="m-0 flex items-baseline gap-1.5 font-[family-name:var(--font-display-serif)] text-[0.86rem] font-medium text-[var(--ink-primary)]">
                      <span
                        aria-hidden="true"
                        className="size-[5px] shrink-0 self-center rounded-full bg-[var(--accent-vermilion)]"
                      />
                      <span className="[overflow-wrap:anywhere]">《{work.label}》</span>
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 [overflow-wrap:anywhere] font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                      <span className="text-[var(--accent-vermilion-ink)]">
                        {review.judgeDisplayName}
                      </span>
                      <ReviewMeta review={review} />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      className={`${ACTION} ${FOCUS_RING}`}
                      data-tone="core"
                      onClick={() => {
                        if (onJumpToReaderReview) {
                          onJumpToReaderReview(work.workSlug, review.reviewRef);
                        } else {
                          onJumpToReaderWork(work.workSlug);
                        }
                      }}
                    >
                      工作台 ↗
                    </button>
                    <button
                      type="button"
                      aria-label="移出展读"
                      title="移出展读"
                      data-tone="core"
                      className={`${ACTION} ${FOCUS_RING} min-w-[28px]`}
                      onClick={() => updateSelection([review.reviewRef])}
                    >
                      ×
                    </button>
                  </div>
                </header>
                <ReviewParagraphs bodyHtml={review.bodyHtml} />
              </article>
            ))}
          </div>
        </section>
      </div>

      {teaRoomReviews && teaRoomReviews.length > 0 && (
        <section
          aria-labelledby={teaRoomTitleId}
          className="mt-5 border-t border-[var(--border-hair)] pt-5"
        >
          <h2
            id={teaRoomTitleId}
            className="m-0 font-[family-name:var(--font-display-serif)] text-[0.98rem] font-normal tracking-[0.04em] text-[var(--ink-primary)]"
          >
            评委闲谈 · 自由评议
          </h2>
          <ul
            className="m-0 mt-3.5 list-none space-y-4 p-0"
            lang={siteCopy === SITE_COPY ? "zh-CN" : undefined}
          >
            {teaRoomReviews.map((review) => (
              <li key={review.reviewRef}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 [overflow-wrap:anywhere] font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-muted)]">
                  <span className="text-[var(--ink-primary)]">{review.judgeDisplayName}</span>
                  <ReviewMeta review={review} />
                </div>
                <article className="mt-1.5 inline-block w-fit max-w-[92%] space-y-1.5 rounded-[16px] rounded-tl-[4px] border border-[var(--border-hair)] bg-[var(--bg-sheet)] px-4 py-2.5">
                  <ReviewParagraphs bodyHtml={review.bodyHtml} />
                </article>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
