"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { SILK_LAYER_RESIZE_DEBOUNCE_MS } from "@powlshaw/contracts";

export interface SilkTrail {
  readonly id: string;
  readonly label: string;
  /** Ordered `[data-silk-anchor]` IDs connected by this catenary silk thread. */
  readonly anchorIds: readonly string[];
}

export interface SilkLayerProps {
  /** Positioned parent container (`position: relative`) hosting `.ps-silk-anchor` nodes. */
  containerRef: RefObject<HTMLElement | null>;
  trails: readonly SilkTrail[];
  activeTrailIds?: ReadonlySet<string>;
  /** CSS selector for anchor dots inside `containerRef`. Defaults to `[data-silk-anchor]`. */
  anchorSelector?: string;
  className?: string;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

interface ComputedSegment {
  readonly key: string;
  readonly trailId: string;
  readonly from: Point;
  readonly to: Point;
  readonly d: string;
}

/**
 * Computes an anchor's center relative to `container` solely via `offsetLeft` / `offsetTop`
 * offsetParent traversal — ZERO viewport-dependent `getBoundingClientRect()` and ZERO scroll listeners (`06 §3.1`, `D75`).
 */
function measureRelativeCenter(el: HTMLElement, container: HTMLElement): Point | null {
  let x = el.offsetWidth / 2;
  let y = el.offsetHeight / 2;
  let node: HTMLElement | null = el;
  let depth = 0;

  while (node && node !== container && depth < 32) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
    depth += 1;
  }

  if (node !== container) {
    return null;
  }
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

function buildCatenaryPath(from: Point, to: Point): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const sag = Math.min(54, Math.max(14, dist * 0.14));
  const c1x = from.x + dx * 0.33;
  const c1y = from.y + dy * 0.33 + sag;
  const c2x = from.x + dx * 0.67;
  const c2y = from.y + dy * 0.67 + sag;
  return `M ${from.x} ${from.y} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${to.x} ${to.y}`;
}

/**
 * Layer 2 Pure Document-Flow `<svg>` Catenary Red Silk Overlay (`06 §3.1`, `D75`).
 * - Strictly ZERO `<canvas>` (eliminates Safari WebKit >16.77MP 2x canvas blanking on tall review canvases).
 * - Strictly ZERO `scroll` listeners or synchronous `getBoundingClientRect()` layout thrashing.
 * - Batches relative `offsetTop/offsetLeft` coordinate reads on mount, trail updates, and `ResizeObserver`
 *   debounced by `SILK_LAYER_RESIZE_DEBOUNCE_MS` (`120ms`).
 * - Idle background silk uses `var(--accent-hair)` (legal static decorative hairline `#9E3E37` in dark mode).
 * - Active highlighted trails & hollow diamond anchors strictly use `var(--accent-vermilion)` (`#B2342C` day / `#CC6258` night).
 */
export function SilkLayer({
  containerRef,
  trails,
  activeTrailIds,
  anchorSelector = "[data-silk-anchor]",
  className = "",
}: Readonly<SilkLayerProps>) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });
  const [segments, setSegments] = useState<readonly ComputedSegment[]>([]);
  const [anchors, setAnchors] = useState<ReadonlyMap<string, Point>>(() => new Map());
  const measureCountRef = useRef(0);
  const [measureCount, setMeasureCount] = useState(0);

  const trailsKey = useMemo(
    () => trails.map((t) => `${t.id}:${t.anchorIds.join(",")}`).join("|"),
    [trails],
  );
  const trailsRef = useRef(trails);
  useEffect(() => {
    trailsRef.current = trails;
  }, [trails]);

  const measureAll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.offsetWidth;
    const height = container.offsetHeight;
    const anchorEls = container.querySelectorAll<HTMLElement>(anchorSelector);
    const nextAnchors = new Map<string, Point>();

    for (const el of anchorEls) {
      const id = el.getAttribute("data-silk-anchor");
      if (!id) continue;
      const center = measureRelativeCenter(el, container);
      if (center) {
        nextAnchors.set(id, center);
      }
    }

    const nextSegments: ComputedSegment[] = [];
    for (const trail of trailsRef.current) {
      for (let i = 0; i < trail.anchorIds.length - 1; i += 1) {
        const fromId = trail.anchorIds[i];
        const toId = trail.anchorIds[i + 1];
        if (!fromId || !toId) continue;
        const from = nextAnchors.get(fromId);
        const to = nextAnchors.get(toId);
        if (!from || !to) continue;
        nextSegments.push({
          key: `${trail.id}:${fromId}->${toId}`,
          trailId: trail.id,
          from,
          to,
          d: buildCatenaryPath(from, to),
        });
      }
    }

    measureCountRef.current += 1;
    setSize({ width, height });
    setAnchors(nextAnchors);
    setSegments(nextSegments);
    setMeasureCount(measureCountRef.current);
  }, [anchorSelector, containerRef]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let debounceTimer: number | null = null;
    const scheduleMeasure = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        measureAll();
      }, SILK_LAYER_RESIZE_DEBOUNCE_MS);
    };

    const rafId = window.requestAnimationFrame(() => {
      measureAll();
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;
    resizeObserver?.observe(container);

    const mutationObserver =
      typeof MutationObserver !== "undefined" ? new MutationObserver(scheduleMeasure) : null;
    mutationObserver?.observe(container, { childList: true, subtree: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [containerRef, measureAll, trailsKey]);

  const hasActiveFilter = Boolean(activeTrailIds && activeTrailIds.size > 0);
  const idleSegments = hasActiveFilter
    ? segments.filter((seg) => !activeTrailIds?.has(seg.trailId))
    : segments;
  const activeSegments = hasActiveFilter
    ? segments.filter((seg) => activeTrailIds?.has(seg.trailId))
    : [];

  const activeAnchorIds = new Set<string>();
  if (hasActiveFilter) {
    for (const trail of trails) {
      if (activeTrailIds?.has(trail.id)) {
        for (const anchorId of trail.anchorIds) {
          activeAnchorIds.add(anchorId);
        }
      }
    }
  }

  return (
    <svg
      aria-hidden="true"
      data-component="silk-layer"
      data-renderer="pure-svg"
      data-scroll-listeners="0"
      data-measure-count={measureCount}
      width={size.width || undefined}
      height={size.height || undefined}
      viewBox={size.width > 0 && size.height > 0 ? `0 0 ${size.width} ${size.height}` : undefined}
      className={`pointer-events-none absolute inset-0 h-full w-full overflow-visible ${className}`.trim()}
    >
      <defs>
        {activeSegments.map((seg, idx) => (
          <linearGradient
            key={seg.key}
            id={`ps-silk-grad-${uid}-${idx}`}
            gradientUnits="userSpaceOnUse"
            x1={seg.from.x}
            y1={seg.from.y}
            x2={seg.to.x}
            y2={seg.to.y}
          >
            <stop offset="0%" stopColor="var(--accent-vermilion)" stopOpacity="0.24" />
            <stop offset="50%" stopColor="var(--accent-vermilion)" stopOpacity="0.66" />
            <stop offset="100%" stopColor="var(--accent-vermilion)" stopOpacity="0.28" />
          </linearGradient>
        ))}
      </defs>

      {/* Static decorative idle background silk (permitted to consume `--accent-hair` `#9E3E37` in dark mode) */}
      <g
        data-layer="idle"
        fill="none"
        stroke="var(--accent-hair)"
        strokeWidth={1}
        strokeOpacity={hasActiveFilter ? 0.12 : 0.24}
        className="transition-opacity duration-[180ms]"
      >
        {idleSegments.map((seg) => (
          <path key={seg.key} d={seg.d} />
        ))}
      </g>

      {/* Active highlighted catenary silk & hollow diamond anchors (strictly `--accent-vermilion`, `#CC6258` at night) */}
      <g data-layer="active" fill="none">
        {activeSegments.map((seg, idx) => (
          <path
            key={seg.key}
            d={seg.d}
            stroke={`url(#ps-silk-grad-${uid}-${idx})`}
            strokeWidth={1.45}
          />
        ))}
        {[...activeAnchorIds].map((anchorId) => {
          const pt = anchors.get(anchorId);
          if (!pt) return null;
          const r = 4.2;
          const points = `${pt.x},${pt.y - r} ${pt.x + r},${pt.y} ${pt.x},${pt.y + r} ${pt.x - r},${pt.y}`;
          return (
            <polygon
              key={anchorId}
              points={points}
              fill="var(--bg-sheet)"
              stroke="var(--accent-vermilion)"
              strokeWidth={1.35}
            />
          );
        })}
      </g>
    </svg>
  );
}
