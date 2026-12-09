import React, { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { Symbol } from './symbols';
import { boxSize, placePort, symSize } from './geom';

export interface CompNodeData {
  id: string;
  type: string;
  flip: boolean;
  rot: number;
  nodeLike: boolean;
  overlay: string[];
  color: string;
  error: boolean;
  [k: string]: unknown;
}

const HS = 7;

function CompNodeImpl({ data, selected }: { data: any; selected?: boolean }) {
  const { id, type, flip, rot, nodeLike, overlay, color, error } = data as CompNodeData;
  const [w, h] = symSize(type);
  const [W, H] = boxSize(type, rot);
  const handles: React.ReactNode[] = [];

  // A port is defined on the unrotated symbol and placed on the rotated node box.
  const port = (hid: string, u: number, v: number, side: Position, opts: { className?: string; title?: string; anchor?: boolean } = {}) => {
    const p = placePort(type, flip, rot, u, v, side);
    const style: React.CSSProperties = { width: HS, height: HS, left: p.x, top: p.y, right: 'auto', bottom: 'auto', transform: 'translate(-50%, -50%)' };
    handles.push(
      <Handle
        key={hid}
        id={hid}
        type="source"
        position={p.side}
        isConnectable={!opts.anchor}
        className={opts.anchor ? 'anchor' : opts.className ?? 'port'}
        style={style}
        title={opts.title}
      />
    );
  };

  if (type === 'shaft') {
    port('mech', w / 2, 0, Position.Top, { anchor: true });
  } else if (type === 'combustion_chamber') {
    port('fuel', 0, h / 2 - 9, Position.Left, { title: 'fuel' });
    port('ox', 0, h / 2 + 9, Position.Left, { title: 'oxidizer' });
    port('heat', 30, 0, Position.Top, { anchor: true });
  } else if (nodeLike) {
    // volume ports stay on the geometric sides of the box, so edges can pick the side facing their neighbour
    const sides: [string, number, number, Position][] =
      type === 'boundary'
        ? rot % 180
          ? [['p-t', W / 2, 0, Position.Top], ['p-b', W / 2, H, Position.Bottom]]
          : [['p-l', 0, H / 2, Position.Left], ['p-r', W, H / 2, Position.Right]]
        : [['p-l', 0, H / 2, Position.Left], ['p-r', W, H / 2, Position.Right], ['p-t', W / 2, 0, Position.Top], ['p-b', W / 2, H, Position.Bottom]];
    for (const [hid, x, y, pos] of sides) {
      handles.push(
        <Handle key={hid} id={hid} type="source" position={pos} className="port" style={{ width: HS, height: HS, left: x, top: y, right: 'auto', bottom: 'auto', transform: 'translate(-50%, -50%)' }} />
      );
    }
  } else {
    port('in', 0, h / 2, Position.Left, { className: 'port port-in', title: 'in' });
    port('out', w, h / 2, Position.Right, { className: 'port port-out', title: 'out' });
    if (type === 'pump' || type === 'turbine') port('mech', w / 2, h, Position.Bottom, { anchor: true });
    if (type === 'pipe') port('heat', w / 2, 0, Position.Top, { anchor: true });
  }

  const transform = [rot ? `rotate(${rot}deg)` : '', flip ? 'scaleX(-1)' : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`cnode${selected ? ' sel' : ''}${error ? ' err' : ''}`} style={{ color, width: W, height: H }}>
      <div className="cnode-sym" style={{ width: w, height: h, left: (W - w) / 2, top: (H - h) / 2, transform }}>
        <Symbol type={type} />
      </div>
      {handles}
      <div className="cnode-label">{id}</div>
      {overlay.length > 0 && (
        <div className="cnode-overlay">
          {overlay.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export const CompNode = memo(CompNodeImpl);
