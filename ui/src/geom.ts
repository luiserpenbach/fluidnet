// Symbol placement on the canvas: mirror and quarter-turn rotation of a symbol, its ports and groups of symbols.
// A component's visual transform is R(rot) · F(flip): the symbol is mirrored left-right first, then rotated clockwise.
import { Position } from '@xyflow/react';
import { Comp, normRot } from './model';
import { SYMBOL_SIZE } from './symbols';

export const symSize = (type: string): [number, number] => SYMBOL_SIZE[type] ?? [48, 32];

/** Size of the node box after rotation. */
export function boxSize(type: string, rot = 0): [number, number] {
  const [w, h] = symSize(type);
  return normRot(rot) % 180 ? [h, w] : [w, h];
}

export function center(c: Comp): { x: number; y: number } {
  const [W, H] = boxSize(c.type, c.ui.rot);
  return { x: c.ui.x + W / 2, y: c.ui.y + H / 2 };
}

const CW: Record<Position, Position> = {
  [Position.Left]: Position.Top,
  [Position.Top]: Position.Right,
  [Position.Right]: Position.Bottom,
  [Position.Bottom]: Position.Left,
};

/** Map a point (u, v) on side `side` of the unrotated w×h symbol to the rotated node box. */
export function placePort(type: string, flip: boolean, rot: number, u: number, v: number, side: Position) {
  let [w, h] = symSize(type);
  if (flip) {
    u = w - u;
    if (side === Position.Left) side = Position.Right;
    else if (side === Position.Right) side = Position.Left;
  }
  for (let k = normRot(rot) / 90; k > 0; k--) {
    [u, v] = [h - v, u];
    [w, h] = [h, w];
    side = CW[side];
  }
  return { x: u, y: v, side };
}

/** Rotate components by ±90° about the centre of their group (each one in place when alone). */
export function rotateComps(comps: Comp[], ids: Set<string>, dir: 1 | -1): Comp[] {
  const sel = comps.filter((c) => ids.has(c.id));
  if (!sel.length) return comps;
  const g = groupCenter(sel);
  return comps.map((c) => {
    if (!ids.has(c.id)) return c;
    const p = center(c);
    const dx = p.x - g.x;
    const dy = p.y - g.y;
    // screen coordinates (y down): clockwise turn maps (dx, dy) to (-dy, dx)
    const n = dir === 1 ? { x: g.x - dy, y: g.y + dx } : { x: g.x + dy, y: g.y - dx };
    const rot = normRot((c.ui.rot ?? 0) + 90 * dir);
    const [W, H] = boxSize(c.type, rot);
    return { ...c, ui: { ...c.ui, rot, x: n.x - W / 2, y: n.y - H / 2 } };
  });
}

/** Mirror components about the vertical (axis 'h': left-right) or horizontal (axis 'v': up-down) line through the group centre. */
export function mirrorComps(comps: Comp[], ids: Set<string>, axis: 'h' | 'v'): Comp[] {
  const sel = comps.filter((c) => ids.has(c.id));
  if (!sel.length) return comps;
  const g = groupCenter(sel);
  return comps.map((c) => {
    if (!ids.has(c.id)) return c;
    const p = center(c);
    // M_h·R(r)·F = R(-r)·F·M ; M_v = R(180)·M_h
    const r = normRot(c.ui.rot ?? 0);
    const rot = axis === 'h' ? normRot(-r) : normRot(180 - r);
    const n = axis === 'h' ? { x: 2 * g.x - p.x, y: p.y } : { x: p.x, y: 2 * g.y - p.y };
    const [W, H] = boxSize(c.type, rot);
    return { ...c, ui: { ...c.ui, rot, flip: !c.ui.flip, x: n.x - W / 2, y: n.y - H / 2 } };
  });
}

export function groupCenter(sel: Comp[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of sel) {
    const [W, H] = boxSize(c.type, c.ui.rot);
    x0 = Math.min(x0, c.ui.x);
    y0 = Math.min(y0, c.ui.y);
    x1 = Math.max(x1, c.ui.x + W);
    y1 = Math.max(y1, c.ui.y + H);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}
