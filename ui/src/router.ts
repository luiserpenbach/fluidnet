// Orthogonal connection router: a line leaves its port straight out, runs in horizontal and vertical
// segments around the symbols on the canvas, and enters the far port straight in.
// The search runs on a sparse grid made of the obstacle borders and the two port stubs, with a penalty
// per bend, so lines take few bends and keep a clearance from every symbol.
import { Position } from '@xyflow/react';

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Pt {
  x: number;
  y: number;
}

const DIRS: Pt[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];
const dirOf: Record<Position, number> = { [Position.Right]: 0, [Position.Bottom]: 1, [Position.Left]: 2, [Position.Top]: 3 };

export const CLEARANCE = 12; // distance kept from symbols
const STUB = 18; // straight run out of a port
const BEND = 24; // cost of one bend, in px of length
const LOCAL = 160; // obstacles further than this from the port pair are ignored on the first try

const inside = (p: Pt, r: Rect) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;
// does the axis-aligned segment a-b pass through the interior of r?
function crosses(a: Pt, b: Pt, r: Rect): boolean {
  if (a.y === b.y) {
    if (a.y <= r.y0 || a.y >= r.y1) return false;
    return Math.max(a.x, b.x) > r.x0 && Math.min(a.x, b.x) < r.x1;
  }
  if (a.x <= r.x0 || a.x >= r.x1) return false;
  return Math.max(a.y, b.y) > r.y0 && Math.min(a.y, b.y) < r.y1;
}

/** Tiny binary heap keyed on f. */
class Heap {
  private a: [number, number][] = [];
  push(f: number, v: number) {
    const a = this.a;
    a.push([f, v]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): number | undefined {
    const a = this.a;
    if (!a.length) return undefined;
    const top = a[0][1];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

function search(s: Pt, sd: number, t: Pt, td: number, obs: Rect[]): Pt[] | null {
  const xsSet = new Set([s.x, t.x, (s.x + t.x) / 2]);
  const ysSet = new Set([s.y, t.y, (s.y + t.y) / 2]);
  for (const r of obs) {
    xsSet.add(r.x0);
    xsSet.add(r.x1);
    ysSet.add(r.y0);
    ysSet.add(r.y1);
  }
  const xs = [...xsSet].sort((a, b) => a - b);
  const ys = [...ysSet].sort((a, b) => a - b);
  const NX = xs.length;
  const NY = ys.length;
  const free = new Uint8Array(NX * NY);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const p = { x: xs[i], y: ys[j] };
      free[j * NX + i] = obs.some((r) => inside(p, r)) ? 0 : 1;
    }
  const si = xs.indexOf(s.x);
  const sj = ys.indexOf(s.y);
  const ti = xs.indexOf(t.x);
  const tj = ys.indexOf(t.y);
  free[sj * NX + si] = 1;
  free[tj * NX + ti] = 1;
  // state = (cell, heading); arriving at t must head into the target port (opposite of its outward direction)
  const want = (td + 2) % 4;
  const N = NX * NY * 4;
  const g = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const h = (i: number, j: number) => Math.abs(xs[i] - t.x) + Math.abs(ys[j] - t.y);
  const heap = new Heap();
  const s0 = (sj * NX + si) * 4 + sd;
  g[s0] = 0;
  heap.push(h(si, sj), s0);
  const blockedCache = new Map<number, boolean>();
  let goal = -1;
  for (let guard = 0; guard < 200000; guard++) {
    const st = heap.pop();
    if (st === undefined) break;
    const d = st & 3;
    const cell = st >> 2;
    const i = cell % NX;
    const j = (cell - i) / NX;
    if (i === ti && j === tj && d === want) {
      goal = st;
      break;
    }
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue; // no U-turns on the spot
      const ni = i + DIRS[nd].x;
      const nj = j + DIRS[nd].y;
      if (ni < 0 || nj < 0 || ni >= NX || nj >= NY) continue;
      const ncell = nj * NX + ni;
      if (!free[ncell]) continue;
      const key = Math.min(cell, ncell) * NX * NY + Math.max(cell, ncell);
      let blocked = blockedCache.get(key);
      if (blocked === undefined) {
        const a = { x: xs[i], y: ys[j] };
        const b = { x: xs[ni], y: ys[nj] };
        blocked = obs.some((r) => crosses(a, b, r));
        blockedCache.set(key, blocked);
      }
      if (blocked) continue;
      let cost = Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j]) + (nd !== d ? BEND : 0);
      const ns = ncell * 4 + nd;
      const ng = g[st] + cost;
      if (ng < g[ns]) {
        g[ns] = ng;
        prev[ns] = st;
        heap.push(ng + h(ni, nj), ns);
      }
    }
    // a turn into the wanted heading at the target itself
    if (i === ti && j === tj && d !== want) {
      const ns = cell * 4 + want;
      const ng = g[st] + BEND;
      if (ng < g[ns]) {
        g[ns] = ng;
        prev[ns] = st;
        heap.push(ng, ns);
      }
    }
  }
  if (goal < 0) return null;
  const pts: Pt[] = [];
  for (let st = goal; st >= 0; st = prev[st]) {
    const cell = st >> 2;
    const i = cell % NX;
    const p = { x: xs[i], y: ys[(cell - i) / NX] };
    const last = pts[pts.length - 1];
    if (!last || last.x !== p.x || last.y !== p.y) pts.push(p);
  }
  return pts.reverse();
}

function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const n = out.length;
    if (n && out[n - 1].x === p.x && out[n - 1].y === p.y) continue;
    if (n >= 2) {
      const a = out[n - 2];
      const b = out[n - 1];
      if ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) out[n - 1] = p;
      else out.push(p);
    } else out.push(p);
  }
  return out;
}

const stub = (p: Pt, d: number, len: number) => ({ x: p.x + DIRS[d].x * len, y: p.y + DIRS[d].y * len });

/** Fallback without obstacles: out of the source, one or two bends, into the target. */
function simple(s: Pt, sd: number, t: Pt, td: number): Pt[] {
  const a = stub(s, sd, STUB);
  const b = stub(t, td, STUB);
  const mid = sd % 2 === 0 ? [{ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }] : [{ x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }];
  return simplify([s, a, ...mid, b, t]);
}

/**
 * Route from port s (facing sp) to port t (facing tp) around the obstacle rectangles (symbol boxes, not inflated).
 * Returns the corner points, s and t included.
 */
export function route(s: Pt, sp: Position, t: Pt, tp: Position, boxes: Rect[]): Pt[] {
  const sd = dirOf[sp];
  const td = dirOf[tp];
  const inflate = (r: Rect): Rect => ({ x0: r.x0 - CLEARANCE, y0: r.y0 - CLEARANCE, x1: r.x1 + CLEARANCE, y1: r.y1 + CLEARANCE });
  const all = boxes.map(inflate);
  // the stubs end just outside the clearance zone of their own symbol
  const len = (p: Pt, d: number) => {
    let L = STUB;
    for (const r of all) {
      if (!(p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1)) continue;
      const need = d === 0 ? r.x1 - p.x : d === 2 ? p.x - r.x0 : d === 1 ? r.y1 - p.y : p.y - r.y0;
      L = Math.max(L, need + 1);
    }
    return Math.min(L, 60);
  };
  const a = stub(s, sd, len(s, sd));
  const b = stub(t, td, len(t, td));
  // obstacles containing a stub end (symbols packed tightly) would make the search impossible: leave them out
  const usable = all.filter((r) => !inside(a, r) && !inside(b, r));
  const box = { x0: Math.min(a.x, b.x) - LOCAL, y0: Math.min(a.y, b.y) - LOCAL, x1: Math.max(a.x, b.x) + LOCAL, y1: Math.max(a.y, b.y) + LOCAL };
  const near = usable.filter((r) => r.x1 > box.x0 && r.x0 < box.x1 && r.y1 > box.y0 && r.y0 < box.y1);
  let mid = search(a, sd, b, td, near);
  if (mid && near.length < usable.length) {
    const hit = mid.some((p, k) => k > 0 && usable.some((r) => crosses(mid![k - 1], p, r)));
    if (hit) mid = search(a, sd, b, td, usable) ?? mid;
  }
  if (!mid) return simple(s, sd, t, td);
  return simplify([s, ...mid, t]);
}

/** SVG path through the corner points, with rounded corners. */
export function pathOf(pts: Pt[], radius = 5): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let k = 1; k < pts.length - 1; k++) {
    const p = pts[k - 1];
    const c = pts[k];
    const n = pts[k + 1];
    const r = Math.min(radius, Math.hypot(c.x - p.x, c.y - p.y) / 2, Math.hypot(n.x - c.x, n.y - c.y) / 2);
    const ux = Math.sign(c.x - p.x);
    const uy = Math.sign(c.y - p.y);
    const vx = Math.sign(n.x - c.x);
    const vy = Math.sign(n.y - c.y);
    d += ` L ${c.x - ux * r} ${c.y - uy * r} Q ${c.x} ${c.y} ${c.x + vx * r} ${c.y + vy * r}`;
  }
  const e = pts[pts.length - 1];
  return d + ` L ${e.x} ${e.y}`;
}
