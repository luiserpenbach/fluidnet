// Connection routing on the canvas: the routed edge, the routed preview while drawing a line,
// and alignment snapping with guide lines while symbols are dragged.
import React, { memo, useMemo } from 'react';
import { BaseEdge, Position, ViewportPortal, useStore, type ConnectionLineComponentProps, type EdgeProps, type ReactFlowState } from '@xyflow/react';
import { pathOf, route, type Rect } from './router';
import { Comp } from './model';
import { boxSize, placePort, symSize } from './geom';

// ---- obstacles: symbol boxes as React Flow currently draws them (live while dragging)
// The selector returns a string, so edges re-render only when a box actually moves.
const boxesSig = (s: ReactFlowState) => {
  let out = '';
  for (const n of s.nodeLookup.values()) {
    const p = n.internals.positionAbsolute;
    out += `${Math.round(p.x)},${Math.round(p.y)},${n.measured.width ?? 0},${n.measured.height ?? 0};`;
  }
  return out;
};
function useBoxes(): Rect[] {
  const sig = useStore(boxesSig);
  return useMemo(
    () =>
      sig
        .split(';')
        .filter(Boolean)
        .map((s) => {
          const [x, y, w, h] = s.split(',').map(Number);
          return { x0: x, y0: y, x1: x + w, y1: y + h };
        })
        .filter((r) => r.x1 > r.x0),
    [sig]
  );
}

function RoutedEdgeImpl({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style }: EdgeProps) {
  const boxes = useBoxes();
  const path = useMemo(
    () => pathOf(route({ x: sourceX, y: sourceY }, sourcePosition, { x: targetX, y: targetY }, targetPosition, boxes)),
    [sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, boxes]
  );
  return <BaseEdge id={id} path={path} style={style} interactionWidth={14} />;
}
export const RoutedEdge = memo(RoutedEdgeImpl);

/** Preview while a line is drawn: routed to the port it will snap to, or towards the pointer. */
export function RoutedConnectionLine({ fromX, fromY, toX, toY, fromPosition, toPosition, toHandle }: ConnectionLineComponentProps) {
  const boxes = useBoxes();
  const snapped = !!toHandle;
  let to = toPosition;
  if (!snapped) {
    const dx = toX - fromX;
    const dy = toY - fromY;
    to = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? Position.Left : Position.Right) : dy >= 0 ? Position.Top : Position.Bottom;
  }
  const pts = route({ x: fromX, y: fromY }, fromPosition, { x: toX, y: toY }, to, snapped ? boxes : []);
  return (
    <g className={`conn-preview${snapped ? ' snapped' : ''}`}>
      <path d={pathOf(pts)} fill="none" />
      <circle cx={toX} cy={toY} r={snapped ? 5 : 3} />
    </g>
  );
}

// ---- alignment snapping ---------------------------------------------------------
// Each symbol offers vertical and horizontal snap lines: its box edges, its centre and its fluid ports.
export function anchors(c: Comp, x = c.ui.x, y = c.ui.y): { xs: number[]; ys: number[]; strong: number } {
  const rot = c.ui.rot ?? 0;
  const [W, H] = boxSize(c.type, rot);
  // centre and ports first (strong snap lines), box edges last (weak): the first `strong` entries of each list are strong
  const xs = [x + W / 2];
  const ys = [y + H / 2];
  const [w, h] = symSize(c.type);
  const ports: [number, number, Position][] =
    c.type === 'combustion_chamber'
      ? [
          [0, h / 2 - 9, Position.Left],
          [0, h / 2 + 9, Position.Left],
        ]
      : ['tank', 'junction', 'boundary', 'shaft'].includes(c.type)
        ? []
        : [
            [0, h / 2, Position.Left],
            [w, h / 2, Position.Right],
          ];
  for (const [u, v, side] of ports) {
    const p = placePort(c.type, !!c.ui.flip, rot, u, v, side);
    xs.push(x + p.x);
    ys.push(y + p.y);
  }
  const strong = xs.length;
  xs.push(x, x + W);
  ys.push(y, y + H);
  return { xs, ys, strong };
}

export interface Guide {
  at: number;
  from: number;
  to: number;
}
export interface Guides {
  v?: Guide; // vertical line at x = at
  h?: Guide; // horizontal line at y = at
}

/**
 * Snap a set of moving symbols (proposed top-left positions) to the snap lines of the others.
 * Returns the shift to apply to all of them and the guide lines to draw.
 */
export function alignSnap(moving: { c: Comp; x: number; y: number }[], statics: Comp[], tol: number): { dx: number; dy: number; guides: Guides } {
  let bx = { d: Infinity, at: 0 };
  let by = { d: Infinity, at: 0 };
  const st = statics.map((c) => ({ c, a: anchors(c) }));
  // score = distance, plus a handicap when either line is a box edge, so centres and ports win close calls
  let sx0 = Infinity;
  let sy0 = Infinity;
  const weak = tol * 0.6;
  for (const m of moving) {
    const a = anchors(m.c, m.x, m.y);
    for (const s of st) {
      a.xs.forEach((ax, i) =>
        s.a.xs.forEach((v, k) => {
          const d = v - ax;
          const score = Math.abs(d) + (i >= a.strong || k >= s.a.strong ? weak : 0);
          if (Math.abs(d) <= tol && score < sx0) [sx0, bx] = [score, { d, at: v }];
        })
      );
      a.ys.forEach((ay, i) =>
        s.a.ys.forEach((v, k) => {
          const d = v - ay;
          const score = Math.abs(d) + (i >= a.strong || k >= s.a.strong ? weak : 0);
          if (Math.abs(d) <= tol && score < sy0) [sy0, by] = [score, { d, at: v }];
        })
      );
    }
  }
  const dx = isFinite(bx.d) ? bx.d : 0;
  const dy = isFinite(by.d) ? by.d : 0;
  const guides: Guides = {};
  // a guide spans every symbol that touches its line, moving ones at their snapped place
  const span = (vertical: boolean, at: number): Guide => {
    let lo = Infinity;
    let hi = -Infinity;
    const add = (c: Comp, x: number, y: number) => {
      const a = anchors(c, x, y);
      if (!(vertical ? a.xs : a.ys).some((v) => Math.abs(v - at) < 0.5)) return;
      const [W, H] = boxSize(c.type, c.ui.rot ?? 0);
      lo = Math.min(lo, vertical ? y : x);
      hi = Math.max(hi, vertical ? y + H : x + W);
    };
    for (const s of statics) add(s, s.ui.x, s.ui.y);
    for (const m of moving) add(m.c, m.x + dx, m.y + dy);
    return { at, from: lo - 16, to: hi + 16 };
  };
  if (isFinite(bx.d)) guides.v = span(true, bx.at);
  if (isFinite(by.d)) guides.h = span(false, by.at);
  return { dx, dy, guides };
}

export function GuideLines({ guides }: { guides: Guides }) {
  if (!guides.v && !guides.h) return null;
  return (
    <ViewportPortal>
      <svg className="guides" width={1} height={1}>
        {guides.v && <line x1={guides.v.at} x2={guides.v.at} y1={guides.v.from} y2={guides.v.to} />}
        {guides.h && <line x1={guides.h.from} x2={guides.h.to} y1={guides.h.at} y2={guides.h.at} />}
      </svg>
    </ViewportPortal>
  );
}
