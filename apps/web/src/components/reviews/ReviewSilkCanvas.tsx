"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
} from "react";
import type { ReviewEntryViewDto, ReviewWorkGroupDto, SiteCopyCatalog } from "@powlshaw/contracts";
import { EmptyState } from "@/components/primitives";
import { formatSiteCopy, P4_UI_COPY, SITE_COPY } from "@/config/site-copy";
import { resolveDisplayTrailId, reviewParagraphs, voteLabel } from "./review-silk-helpers";

export interface ReviewSilkCanvasProps {
  readonly workGroups: readonly ReviewWorkGroupDto[];
  readonly teaRoomReviews?: readonly ReviewEntryViewDto[];
  readonly totalWorksInTrack: number;
  readonly hasMoreGroups: boolean;
  readonly loadingMore: boolean;
  readonly onLoadMore: () => void;
  readonly onJumpToReaderWork: (workSlug: string) => void;
  readonly siteCopy?: SiteCopyCatalog;
}

const copy = P4_UI_COPY.reviews.silk;
const control =
  "inline-flex min-h-[32px] min-w-[32px] cursor-pointer items-center justify-center border border-[var(--border-control)] bg-[var(--bg-sheet)] px-2.5 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-vermilion-ink)] disabled:cursor-not-allowed disabled:border-dashed disabled:text-[var(--ink-muted)] aria-pressed:border-[var(--accent-vermilion)] aria-pressed:text-[var(--accent-vermilion-ink)] aria-pressed:underline [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]";

type InkNode = { id: string; kind: "work" | "judge"; label: string; refs: string[] };
type Thread = {
  review: ReviewEntryViewDto;
  work: InkNode;
  judge: InkNode;
  slug: string;
  pairIndex: number;
  pair: string[];
};
type Point = { x: number; y: number };
type Preview = { kind: "node" | "thread"; id: string };

function hash(key: string) {
  let value = 2166136261;
  for (const char of key) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

function buildGraph(groups: readonly ReviewWorkGroupDto[]) {
  const nodes = new Map<string, InkNode>();
  const edges = new Map<string, Thread>();
  const pairs = new Map<string, Map<string, string[]>>();
  function node(id: string, kind: InkNode["kind"], label: string) {
    const previous = nodes.get(id);
    if (previous) return previous;
    const created: InkNode = { id, kind, label, refs: [] };
    nodes.set(id, created);
    return created;
  }
  for (const group of groups) {
    if (group.work.kind !== "work") continue;
    const { title, workSlug: slug } = group.work;
    for (const review of group.reviews) {
      const ref = review.reviewRef;
      if (edges.has(ref)) continue;
      const work = node(`work:${slug}`, "work", title);
      const judge = node(
        `reviewer:${resolveDisplayTrailId(review)}`,
        "judge",
        review.judgeDisplayName,
      );
      const byJudge = pairs.get(work.id) ?? new Map<string, string[]>();
      pairs.set(work.id, byJudge);
      const pair = byJudge.get(judge.id) ?? [];
      byJudge.set(judge.id, pair);
      edges.set(ref, { review, work, judge, slug, pairIndex: pair.length, pair });
      pair.push(ref);
      work.refs.push(ref);
      judge.refs.push(ref);
    }
  }
  const order = [...nodes.keys()].sort((a, b) => hash(a) - hash(b));
  return { nodes, edges, order };
}

const layoutQueries = ["(min-width: 640px)", "(min-width: 1024px)", "(min-width: 1280px)"];
function subscribeLayout(notify: () => void) {
  const queries = layoutQueries.map((query) => window.matchMedia(query));
  queries.forEach((query) => query.addEventListener("change", notify));
  return () => queries.forEach((query) => query.removeEventListener("change", notify));
}
function getColumns() {
  return window.matchMedia(layoutQueries[2]!).matches
    ? 6
    : window.matchMedia(layoutQueries[1]!).matches
      ? 5
      : window.matchMedia(layoutQueries[0]!).matches
        ? 4
        : 3;
}
function rowsFor(count: number, columns: number) {
  return Math.max(1, Math.ceil(count / columns));
}
function layoutHeight(count: number, columns: number) {
  return Math.max(columns === 3 ? 410 : 510, rowsFor(count, columns) * 76 + 16);
}
function pointFor(slot: number, columns: number, count: number): Point {
  const row = Math.floor(slot / columns),
    col = slot % columns,
    rows = rowsFor(count, columns);
  // Each label owns a cell. Slight offsets keep the field airy without breaking its gutters.
  return {
    x: (1000 * (col + 0.5 + (row % 2 === 0 ? -0.045 : 0.045))) / columns,
    y: (1000 * (row + 0.5 + (col % 2 === 0 ? -0.09 : 0.09))) / rows,
  };
}
function threadPath(edge: Thread, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    len = Math.hypot(dx, dy) || 1;
  const bend =
    (hash(edge.work.id + edge.judge.id) % 2 ? 1 : -1) * Math.min(88, Math.max(26, len * 0.16)) +
    (edge.pairIndex - (edge.pair.length - 1) / 2) * Math.min(19, 110 / edge.pair.length);
  return `M${a.x},${a.y} Q${(a.x + b.x) / 2 - (dy / len) * bend},${(a.y + b.y) / 2 + (dx / len) * bend} ${b.x},${b.y}`;
}
function edgeLabel(e: Thread) {
  const label = formatSiteCopy(copy.edge, { work: e.work.label, judge: e.review.judgeDisplayName });
  return e.pair.length > 1
    ? `${label}（${formatSiteCopy(copy.parallelPosition, { n: e.pairIndex + 1, total: e.pair.length })}）`
    : label;
}
function nodeLabel(n: InkNode) {
  return n.kind === "work"
    ? `《${n.label}》`
    : formatSiteCopy(copy.reviewer, { name: n.label, n: n.refs.length });
}
function Mark({ kind, active = false }: { kind: InkNode["kind"]; active?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      className="shrink-0"
    >
      {kind === "work" ? (
        <>
          <circle
            cx="12"
            cy="12"
            r="8.4"
            stroke="color-mix(in oklab, var(--ink-primary) 55%, transparent)"
            strokeWidth="1"
            fill="var(--surface-mark-reading)"
          />
          <g
            stroke="color-mix(in oklab, var(--ink-primary) 40%, transparent)"
            strokeWidth="0.8"
            fill="none"
          >
            <path d="M4.6 12A8.4 8.4 0 0 0 19.4 12" />
            <path d="M3.6 12H20.4" />
          </g>
          <circle cx="12" cy="12" r="2.4" fill="var(--accent-vermilion)" />
        </>
      ) : (
        <>
          <circle
            cx="12"
            cy="12"
            r="7.4"
            fill="var(--bg-page)"
            stroke="color-mix(in oklab, var(--accent-vermilion-ink) 45%, transparent)"
            strokeWidth="1"
          />
          <g
            stroke="color-mix(in oklab, var(--accent-vermilion-ink) 30%, transparent)"
            strokeWidth="0.8"
            fill="none"
          >
            <path d="M12 4.6A3.2 7.4 0 0 1 12 19.4" />
            <path d="M12 4.6A3.2 7.4 0 0 0 12 19.4" />
          </g>
          <circle
            cx="12"
            cy="12"
            r="2"
            fill="none"
            stroke="color-mix(in oklab, var(--accent-vermilion-ink) 45%, transparent)"
            strokeWidth="0.8"
          />
        </>
      )}
      {active && (
        <circle
          cx="12"
          cy="12"
          r="10.4"
          fill="none"
          stroke="color-mix(in oklab, var(--accent-vermilion) 35%, transparent)"
          strokeWidth="1"
        />
      )}
    </svg>
  );
}
function Prose({ review }: { review: ReviewEntryViewDto }) {
  const parts = useMemo(() => reviewParagraphs(review.bodyHtml), [review.bodyHtml]);
  return (
    <div className="space-y-2 [overflow-wrap:anywhere] font-[family-name:var(--font-body-serif)] text-[15px] leading-[1.85] text-[var(--ink-primary)]">
      {parts.map((p, i) => (
        <p key={i} className="m-0 whitespace-pre-line">
          {p}
        </p>
      ))}
    </div>
  );
}

export function ReviewSilkCanvas({
  workGroups,
  teaRoomReviews = [],
  totalWorksInTrack,
  hasMoreGroups,
  loadingMore,
  onLoadMore,
  onJumpToReaderWork,
  siteCopy = SITE_COPY,
}: Readonly<ReviewSilkCanvasProps>) {
  const graph = useMemo(() => buildGraph(workGroups), [workGroups]);
  const cols = useSyncExternalStore(subscribeLayout, getColumns, () => 3);
  const [manualOrder, setOrder] = useState<readonly string[]>([]);
  const ids = useMemo(() => {
    const known = new Set(manualOrder);
    return [
      ...manualOrder.filter((id) => graph.nodes.has(id)),
      ...graph.order.filter((id) => !known.has(id)),
    ];
  }, [manualOrder, graph]);
  const points = useMemo(
    () => new Map(ids.map((id, i) => [id, { ...pointFor(i, cols, ids.length), slot: i }])),
    [ids, cols],
  );
  const [selection, setSelection] = useState<readonly string[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [onlySelected, setOnlySelected] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [zoom, setZoom] = useState(100);
  const [readerOpen, setReaderOpen] = useState(false);
  const [dockLeft, setDockLeft] = useState(false);
  const reader = useRef<HTMLDialogElement>(null),
    openButton = useRef<HTMLButtonElement>(null),
    stageHeading = useRef<HTMLHeadingElement>(null),
    closeButton = useRef<HTMLButtonElement>(null);
  const focusAfterRemoval = useRef<string | null | undefined>(undefined);
  const viewport = useRef<HTMLDivElement>(null),
    drawing = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: string;
    pointer: number;
    x: number;
    y: number;
    start: Point;
    rect: DOMRect;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef<string | null>(null);
  const titleId = useId(),
    readerId = useId(),
    hintId = useId();
  const chosen = selection.flatMap((ref) => {
    const e = graph.edges.get(ref);
    return e ? [e] : [];
  });
  const selected = new Set(chosen.map((e) => e.review.reviewRef));
  const highlighted = new Set(selected);
  if (preview?.kind === "thread") highlighted.add(preview.id);
  if (preview?.kind === "node")
    for (const ref of graph.nodes.get(preview.id)?.refs ?? []) highlighted.add(ref);
  const activeNodes = new Set<string>();
  for (const ref of highlighted) {
    const e = graph.edges.get(ref);
    if (e) {
      activeNodes.add(e.work.id);
      activeNodes.add(e.judge.id);
    }
  }
  const visibleEdges = [...graph.edges.values()].filter(
    (e) => !onlySelected || selected.has(e.review.reviewRef),
  );
  const count = ids.length;
  const boxStyle = {
    "--silk-xs": `${layoutHeight(count, 3)}px`,
    "--silk-sm": `${layoutHeight(count, 4)}px`,
    "--silk-lg": `${layoutHeight(count, 5)}px`,
    "--silk-xl": `${layoutHeight(count, 6)}px`,
  } as CSSProperties;

  function toggle(refs: readonly string[]) {
    setSelection((previous) => {
      const next = new Set(previous.filter((ref) => graph.edges.has(ref)));
      const all = refs.every((ref) => next.has(ref));
      for (const ref of refs) {
        if (all) next.delete(ref);
        else next.add(ref);
      }
      return [...next];
    });
  }
  function swap(a: string, b: string) {
    if (a === b) return;
    setOrder((previous) => {
      const known = new Set(previous);
      const order = [
        ...previous.filter((id) => graph.nodes.has(id)),
        ...graph.order.filter((id) => !known.has(id)),
      ];
      const i = order.indexOf(a),
        j = order.indexOf(b);
      if (i < 0 || j < 0) return previous;
      order[i] = b;
      order[j] = a;
      return order;
    });
  }
  function takeOrPlace(node: InkNode) {
    if (!picked) {
      setPicked(node.id);
      setAnnouncement(formatSiteCopy(copy.moving, { name: node.label }));
    } else {
      swap(picked, node.id);
      setPicked(null);
      setAnnouncement(
        formatSiteCopy(copy.moved, { name: graph.nodes.get(picked)?.label ?? node.label }),
      );
    }
  }
  function beginDrag(e: PointerEvent<HTMLButtonElement>, id: string) {
    suppressClick.current = null;
    if (!arranging || e.button !== 0 || !e.isPrimary || !drawing.current) return;
    const start = points.get(id);
    if (!start) return;
    drag.current = {
      id,
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start,
      rect: drawing.current.getBoundingClientRect(),
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function moveDrag(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer || !arranging) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    setPicked(null);
    const x = d.start.x + (1000 * dx) / d.rect.width,
      y = d.start.y + (1000 * dy) / d.rect.height;
    let target = d.id,
      cost = Infinity;
    for (const [id, p] of points) {
      const dist = ((p.x - x) * d.rect.width) ** 2 + ((p.y - y) * d.rect.height) ** 2;
      if (dist < cost) {
        cost = dist;
        target = id;
      }
    }
    swap(d.id, target);
  }
  function endDrag(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer) return;
    if (d.moved) {
      suppressClick.current = d.id;
      setAnnouncement(formatSiteCopy(copy.moved, { name: graph.nodes.get(d.id)?.label ?? "" }));
    }
    drag.current = null;
  }
  function fit() {
    setZoom(100);
    viewport.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }
  function openReader() {
    if (!chosen.length || !reader.current || reader.current.open) return;
    setDockLeft(false);
    reader.current.show();
    setReaderOpen(true);
  }
  function afterClose() {
    setReaderOpen(false);
    const target = openButton.current;
    (target && !target.disabled ? target : stageHeading.current)?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const next = focusAfterRemoval.current;
    if (next === undefined || !reader.current?.open) return;
    focusAfterRemoval.current = undefined;
    const target =
      next === null
        ? null
        : reader.current.querySelector<HTMLButtonElement>(
            `[data-silk-remove="${CSS.escape(next)}"]`,
          );
    (target ?? closeButton.current)?.focus();
  }, [selection]);
  useEffect(() => {
    if (!readerOpen) return;
    let frame = 0;
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented && reader.current?.open) {
        e.preventDefault();
        reader.current.close();
      }
    }
    function guardFocus(e: FocusEvent) {
      const el = e.target;
      if (!(el instanceof Element) || reader.current?.contains(el) || !el.matches(":focus-visible"))
        return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const pane = reader.current;
        if (!pane?.open || document.activeElement !== el) return;
        const r = el.getBoundingClientRect(),
          p = pane.getBoundingClientRect();
        if (r.right <= p.left || r.left >= p.right || r.bottom <= p.top || r.top >= p.bottom)
          return;
        if (window.matchMedia("(min-width: 1024px)").matches) setDockLeft((current) => !current);
        else window.scrollBy({ top: r.bottom - p.top + 10, behavior: "instant" });
      });
    }
    document.addEventListener("focusin", guardFocus);
    document.addEventListener("keydown", escape);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", guardFocus);
      document.removeEventListener("keydown", escape);
    };
  }, [readerOpen]);
  const folded = workGroups.find(
    (g) => g.work.kind === "work" && g.work.reviewCount > 0 && g.reviews.length === 0,
  )?.work;
  const foldedAction =
    folded?.kind === "work" ? (
      <button type="button" className={control} onClick={() => onJumpToReaderWork(folded.workSlug)}>
        {copy.openBookReader}
      </button>
    ) : null;
  const moreButton = (hasMoreGroups || loadingMore) && (
    <button
      type="button"
      className={control}
      disabled={loadingMore}
      aria-busy={loadingMore}
      onClick={onLoadMore}
    >
      {loadingMore ? copy.loading : copy.more}
    </button>
  );

  return (
    <div className="min-w-0 space-y-5">
      {count > 0 ? (
        <section
          aria-label={copy.title}
          className="relative min-w-0 border border-[var(--border-hair)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)]"
        >
          <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b border-[var(--border-hair)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
              <h2
                tabIndex={-1}
                ref={stageHeading}
                className="m-0 font-[family-name:var(--font-display-serif)] text-[18px] font-normal text-[var(--ink-primary)]"
              >
                {copy.title}
              </h2>
              <span className="inline-flex items-center">
                <Mark kind="work" />
                {copy.work}{" "}
                {Array.from(graph.nodes.values()).filter((n) => n.kind === "work").length}/
                {totalWorksInTrack}
              </span>
              <span className="inline-flex items-center">
                <Mark kind="judge" />
                {copy.judge}
              </span>
            </div>
            <span
              role="status"
              className="font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]"
            >
              {formatSiteCopy(copy.selected, { n: chosen.length })}
            </span>
          </header>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                className={control}
                disabled={zoom >= 200}
                onClick={() => setZoom((z) => Math.min(200, z + 25))}
              >
                {copy.zoomIn}
              </button>
              <button
                type="button"
                className={control}
                disabled={zoom <= 75}
                onClick={() => setZoom((z) => Math.max(75, z - 25))}
              >
                {copy.zoomOut}
              </button>
              <output className="min-w-[4ch] text-center font-[family-name:var(--font-mono)] text-[12px] tabular-nums">
                {zoom}%
              </output>
              <button type="button" className={control} onClick={fit}>
                {copy.fit}
              </button>
              <button
                type="button"
                className={control}
                onClick={() => {
                  fit();
                  setOrder([]);
                  setPicked(null);
                  setAnnouncement("");
                }}
              >
                {copy.reset}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                className={control}
                aria-pressed={arranging}
                onClick={() => {
                  setArranging(!arranging);
                  setPicked(null);
                  setPreview(null);
                  setAnnouncement("");
                }}
              >
                {copy.arrange}
              </button>
              <button
                type="button"
                className={control}
                aria-pressed={onlySelected}
                onClick={() => setOnlySelected(!onlySelected)}
              >
                {copy.selectedOnly}
              </button>
              <button
                type="button"
                className={control}
                disabled={!chosen.length}
                onClick={() => {
                  setSelection([]);
                  setPreview(null);
                }}
              >
                {copy.clear}
              </button>
              <button
                ref={openButton}
                type="button"
                className={`${control} border-[var(--accent-vermilion)]`}
                aria-expanded={readerOpen}
                aria-controls={readerId}
                aria-haspopup="dialog"
                disabled={!chosen.length}
                onClick={openReader}
              >
                {formatSiteCopy(copy.open, { n: chosen.length })}
              </button>
              {moreButton}
            </div>
          </div>
          {arranging && (
            <p
              id={hintId}
              className="mx-4 mt-0 mb-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]"
            >
              {copy.arrangeHint}
            </p>
          )}
          <span role="status" className="sr-only">
            {announcement}
          </span>
          <div className="relative min-w-0">
            <div
              ref={viewport}
              style={boxStyle}
              data-silk-stage=""
              className="relative h-[var(--silk-xs)] w-full min-w-0 overflow-auto overscroll-contain border-t border-[var(--border-hair)] bg-[var(--bg-page)] sm:h-[var(--silk-sm)] lg:h-[var(--silk-lg)] xl:h-[var(--silk-xl)]"
            >
              <div
                ref={drawing}
                style={{ width: `${zoom}%`, height: `${zoom}%` }}
                className="relative mx-auto [container-type:inline-size]"
              >
                <svg
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  aria-label={copy.title}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <g aria-hidden="true" fill="none" stroke="var(--ink-primary)">
                    <ellipse
                      cx="500"
                      cy="500"
                      rx="435"
                      ry="416"
                      strokeOpacity="0.08"
                      vectorEffect="non-scaling-stroke"
                    />
                    <path
                      d="M65 500H935 M500 84V916"
                      strokeOpacity="0.12"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                  {visibleEdges.map((edge) => {
                    const ref = edge.review.reviewRef,
                      d = threadPath(edge, points.get(edge.work.id)!, points.get(edge.judge.id)!);
                    return (
                      <g key={ref}>
                        <path
                          d={d}
                          fill="none"
                          stroke={
                            selected.has(ref)
                              ? "color-mix(in oklab, var(--accent-vermilion) 34%, transparent)"
                              : highlighted.has(ref)
                                ? "color-mix(in oklab, var(--ink-muted) 40%, transparent)"
                                : "color-mix(in oklab, var(--ink-muted) 26%, transparent)"
                          }
                          strokeWidth={selected.has(ref) ? 1.1 : 0.7}
                          strokeDasharray={selected.has(ref) ? undefined : "1.5 6"}
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                        {selected.has(ref) && (
                          <path
                            d={d}
                            fill="none"
                            stroke="var(--accent-vermilion)"
                            strokeWidth={1.6}
                            strokeDasharray="10 190"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                            className="ps-silk-travel"
                          />
                        )}
                        {!arranging && (
                          <path
                            d={d}
                            data-silk-thread={ref}
                            fill="none"
                            stroke="transparent"
                            strokeWidth="12"
                            vectorEffect="non-scaling-stroke"
                            role="button"
                            tabIndex={0}
                            aria-label={edgeLabel(edge)}
                            aria-pressed={selected.has(ref)}
                            className="cursor-pointer [pointer-events:stroke] focus-visible:stroke-[var(--border-control)] [@media(pointer:coarse)]:stroke-[44px]"
                            onPointerEnter={(e) => {
                              if (e.pointerType !== "touch")
                                setPreview({ kind: "thread", id: ref });
                            }}
                            onPointerLeave={() => setPreview(null)}
                            onFocus={() => setPreview({ kind: "thread", id: ref })}
                            onBlur={() => setPreview(null)}
                            onClick={() => toggle([ref])}
                            onKeyDown={(e) => {
                              if (e.key === " " || e.key === "Enter") {
                                e.preventDefault();
                                if (!e.repeat) toggle([ref]);
                              }
                            }}
                          >
                            <title>{edgeLabel(edge)}</title>
                          </path>
                        )}
                      </g>
                    );
                  })}
                </svg>
                {/* Keep DOM handles in stable order: moving a captured/focused element can cancel its pointer capture. */}
                {graph.order.map((id) => {
                  const n = graph.nodes.get(id)!,
                    p = points.get(id)!,
                    i = p.slot,
                    active = activeNodes.has(id),
                    held = arranging && picked === id;
                  return (
                    <button
                      key={id}
                      data-silk-node={id}
                      type="button"
                      title={nodeLabel(n)}
                      aria-label={nodeLabel(n)}
                      aria-pressed={arranging ? held : n.refs.every((ref) => selected.has(ref))}
                      aria-describedby={arranging ? hintId : undefined}
                      style={{
                        left: `${p.x / 10}%`,
                        top: `${p.y / 10}%`,
                        width: `min(164px, ${83 / cols}cqw)`,
                      }}
                      className={`absolute flex h-[48px] min-w-[44px] -translate-x-1/2 -translate-y-[12px] flex-col items-center justify-start border-0 bg-transparent p-0 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--accent-vermilion-ink)] ${arranging ? "touch-none cursor-grab select-none active:cursor-grabbing" : "cursor-pointer"}`}
                      onPointerDown={(e) => beginDrag(e, id)}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      onLostPointerCapture={endDrag}
                      onPointerEnter={(e) => {
                        if (e.pointerType !== "touch" && !arranging)
                          setPreview({ kind: "node", id });
                      }}
                      onPointerLeave={() => setPreview(null)}
                      onFocus={() => {
                        if (!arranging) setPreview({ kind: "node", id });
                      }}
                      onBlur={() => setPreview(null)}
                      onClick={(e) => {
                        if (e.detail > 0 && suppressClick.current === id) {
                          suppressClick.current = null;
                          return;
                        }
                        if (arranging) takeOrPlace(n);
                        else toggle(n.refs);
                      }}
                      onKeyDown={(e) => {
                        if (!arranging) return;
                        const next =
                          e.key === "ArrowLeft" && i % cols > 0
                            ? i - 1
                            : e.key === "ArrowRight" && i % cols < cols - 1
                              ? i + 1
                              : e.key === "ArrowUp"
                                ? i - cols
                                : e.key === "ArrowDown"
                                  ? i + cols
                                  : null;
                        if (next === null) return;
                        e.preventDefault();
                        const other = ids[next];
                        if (other) {
                          swap(id, other);
                          setPicked(null);
                          setAnnouncement(formatSiteCopy(copy.moved, { name: n.label }));
                        }
                      }}
                    >
                      <Mark kind={n.kind} active={active || held} />
                      <span
                        data-silk-label=""
                        className={`max-w-full truncate bg-[var(--bg-page)] px-1 font-[family-name:var(--font-ui)] text-[12px] leading-[17px] font-medium ${active || held ? "text-[var(--accent-vermilion-ink)] underline underline-offset-2" : "text-[var(--ink-primary)]"}`}
                      >
                        {n.kind === "work" ? `《${n.label}》` : n.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <dialog
              id={readerId}
              ref={reader}
              aria-labelledby={titleId}
              onClose={afterClose}
              data-silk-reader=""
              className={`fixed inset-x-2 top-auto bottom-1 z-30 m-0 h-[50dvh] max-h-[50dvh] w-auto max-w-none flex-col border border-[var(--border-control)] border-t-2 border-t-[var(--accent-vermilion)] bg-[var(--bg-sheet)] p-0 text-[var(--ink-primary)] shadow-[var(--shadow-popover)] open:flex lg:absolute lg:top-3 lg:bottom-3 lg:h-auto lg:max-h-none lg:w-[min(43%,30rem)] ${dockLeft ? "lg:right-auto lg:left-3" : "lg:right-3 lg:left-auto"}`}
            >
              <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hair)] px-4 py-2">
                <h2
                  id={titleId}
                  className="m-0 font-[family-name:var(--font-display-serif)] text-[18px] font-normal"
                >
                  {copy.reader}
                </h2>
                <button
                  ref={closeButton}
                  type="button"
                  className={control}
                  onClick={() => reader.current?.close()}
                >
                  {copy.close}
                </button>
              </header>
              {readerOpen && (
                <div
                  tabIndex={0}
                  aria-label={copy.reader}
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(12px,env(safe-area-inset-bottom))] focus-visible:outline-[var(--accent-vermilion-ink)]"
                >
                  {chosen.length === 0 ? (
                    <p>{copy.empty}</p>
                  ) : (
                    chosen.map((edge, index) => (
                      <article
                        data-silk-review={edge.review.reviewRef}
                        key={edge.review.reviewRef}
                        className="space-y-2 border-b border-[var(--border-hair)] py-4 last:border-b-0"
                      >
                        <h3 className="m-0 [overflow-wrap:anywhere] font-[family-name:var(--font-display-serif)] text-[17px] font-normal">
                          <span className="mr-2 font-[family-name:var(--font-en)] text-[var(--ink-muted)]">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          《{edge.work.label}》
                        </h3>
                        <p className="m-0 flex flex-wrap gap-2 font-[family-name:var(--font-ui)] text-[12px] font-medium text-[var(--ink-secondary)]">
                          <span>{edge.review.judgeDisplayName}</span>
                          <span>{edge.review.publishedDateLabel}</span>
                          <span>{voteLabel(edge.review.passVote, siteCopy.pages.reviews)}</span>
                        </p>
                        <Prose review={edge.review} />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={control}
                            onClick={() => onJumpToReaderWork(edge.slug)}
                          >
                            {copy.jump}
                          </button>
                          <button
                            type="button"
                            className={control}
                            data-silk-remove={edge.review.reviewRef}
                            onClick={(event) => {
                              if (event.currentTarget === document.activeElement)
                                focusAfterRemoval.current =
                                  chosen[index + 1]?.review.reviewRef ??
                                  chosen[index - 1]?.review.reviewRef ??
                                  null;
                              toggle([edge.review.reviewRef]);
                            }}
                          >
                            {copy.remove}
                          </button>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              )}
            </dialog>
          </div>
          <details className="border-t border-[var(--border-hair)] px-4">
            <summary className="min-h-[44px] w-fit cursor-pointer py-3 font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--ink-secondary)]">
              {copy.links}
            </summary>
            <ul className="m-0 grid max-h-[18rem] list-none grid-cols-1 gap-1 overflow-auto p-1 pb-3 sm:grid-cols-2">
              {[...graph.edges].map(([ref, e]) => (
                <li key={ref}>
                  <button
                    type="button"
                    className={`${control} w-full justify-start text-left`}
                    aria-pressed={selected.has(ref)}
                    onClick={() => toggle([ref])}
                  >
                    {edgeLabel(e)}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        </section>
      ) : (
        <div className="space-y-3">
          <EmptyState
            message={
              foldedAction
                ? copy.folded
                : teaRoomReviews.length
                  ? copy.noThreads
                  : siteCopy.empty.reviewsEventEmpty
            }
            action={foldedAction}
          />
          {moreButton}
        </div>
      )}
      {count > 0 && foldedAction && (
        <div className="flex flex-wrap items-center gap-3 font-[family-name:var(--font-ui)] text-[13px] font-medium text-[var(--ink-secondary)]">
          {copy.folded}
          {foldedAction}
        </div>
      )}
      {teaRoomReviews.length > 0 && (
        <section className="space-y-3 border-t border-[var(--border-hair)] pt-4">
          <h2 className="m-0 font-[family-name:var(--font-display-serif)] text-[18px] font-normal">
            {copy.free}
          </h2>
          {teaRoomReviews.map((r) => (
            <article key={r.reviewRef} className="border-b border-[var(--border-hair)] pb-3">
              <h3 className="font-[family-name:var(--font-ui)] text-[13px] font-medium">
                {r.judgeDisplayName}
              </h3>
              {r.publishedDateLabel && (
                <p className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--ink-muted)] tabular-nums">
                  {r.publishedDateLabel}
                </p>
              )}
              <Prose review={r} />
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
