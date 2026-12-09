// Application chrome around the schematic: icons, settings, the component sidebar with its user menu,
// the information pages (settings, documentation, shortcuts, licence, about) and the canvas context menu.
import React, { useEffect, useRef, useState } from 'react';
import { Symbol, SYMBOL_SIZE } from './symbols';

declare const __FLUIDNET_VERSION__: string;
export const VERSION = typeof __FLUIDNET_VERSION__ === 'string' ? __FLUIDNET_VERSION__ : 'dev';

// ---- icons (24 px grid, stroked) -------------------------------------------
const ICONS: Record<string, React.ReactNode> = {
  collapse: <path d="M9 4v16M15 9l-3 3 3 3M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />,
  expand: <path d="M9 4v16M13 9l3 3-3 3M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />,
  panelRight: <path d="M15 4v16M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
    </>
  ),
  book: <path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zM4 20a2 2 0 0 0 2 2h13v-4M8 7h7M8 11h5" />,
  keyboard: <path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM7 9h.01M11 9h.01M15 9h.01M7 13h.01M17 13h.01M17 9h.01M9 15.5h6" />,
  licence: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  rotate: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  rotateCcw: <path d="M4 11a8 8 0 1 1 2.3 5.7M4 4v7h7" />,
  mirrorH: <path d="M12 3v18M8 7L3 17h5zM16 7l5 10h-5z" />,
  mirrorV: <path d="M3 12h18M7 8L17 3v5zM7 16l10 5v-5z" />,
  cut: (
    <>
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="18" r="3" />
      <path d="M8.1 16L19 4M15.9 16L5 4" />
    </>
  ),
  paste: <path d="M9 4h6v3H9zM9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3" />,
  copy: <path d="M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  chevronUp: <path d="M6 15l6-6 6 6" />,
};

export function Icon({ name, size = 16 }: { name: keyof typeof ICONS | string; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export function IconButton({ icon, label, onClick, active, className = '', shortcut }: { icon: string; label: string; onClick: () => void; active?: boolean; className?: string; shortcut?: string }) {
  return (
    <button className={`icon-btn${active ? ' on' : ''} ${className}`} onClick={onClick} title={shortcut ? `${label} (${shortcut})` : label} aria-label={label}>
      <Icon name={icon} />
    </button>
  );
}

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
      <path fill="currentColor" d="M2 4H62V11L27 25L2 13ZM2 60H62V53L27 39L2 51Z" />
      <path fill="var(--brand)" d="M8 29H49L58 32L49 35H8Z" />
    </svg>
  );
}

// ---- settings ---------------------------------------------------------------
export interface Settings {
  snapToGrid: boolean;
  gridSize: number;
  showOverlays: boolean;
  showLegend: boolean;
  showMinimap: boolean;
  autoRun: boolean;
  autoRoute: boolean;
  alignSnap: boolean;
}
export const DEFAULT_SETTINGS: Settings = { snapToGrid: true, gridSize: 10, showOverlays: true, showLegend: true, showMinimap: false, autoRun: true, autoRoute: true, alignSnap: true };
const SETTINGS_KEY = 'fluidnet.settings.v1';

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key);
    return s ? { ...fallback, ...JSON.parse(s) } : fallback;
  } catch {
    return fallback;
  }
}
export function saveJson(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}
export const loadSettings = () => loadJson(SETTINGS_KEY, DEFAULT_SETTINGS);
export const saveSettings = (s: Settings) => saveJson(SETTINGS_KEY, s);

// ---- keyboard shortcuts -----------------------------------------------------
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = IS_MAC ? '⌘' : 'Ctrl';
const ALT = IS_MAC ? '⌥' : 'Alt';
export const KEYS = {
  undo: `${MOD}+Z`,
  redo: IS_MAC ? '⌘+Shift+Z' : 'Ctrl+Y',
  cut: `${MOD}+X`,
  copy: `${MOD}+C`,
  paste: `${MOD}+V`,
  duplicate: `${MOD}+D`,
  selectAll: `${MOD}+A`,
  delete: 'Del',
  rotate: 'R',
  rotateCcw: 'Shift+R',
  mirrorH: 'Shift+H',
  mirrorV: 'Shift+V',
  fit: 'Shift+1',
  left: `${MOD}+B`,
  right: `${MOD}+${ALT}+B`,
  transient: `${MOD}+Enter`,
  steady: 'Shift+Enter',
  help: '?',
};

export const SHORTCUTS: [string, [string, string][]][] = [
  [
    'Edit',
    [
      ['Undo', KEYS.undo],
      ['Redo', IS_MAC ? '⌘+Shift+Z' : 'Ctrl+Y or Ctrl+Shift+Z'],
      ['Cut, copy, paste', `${MOD}+X, ${MOD}+C, ${MOD}+V`],
      ['Duplicate', KEYS.duplicate],
      ['Delete selection', 'Del or Backspace'],
      ['Select all', KEYS.selectAll],
      ['Clear selection', 'Esc'],
    ],
  ],
  [
    'Arrange',
    [
      ['Rotate 90° clockwise', KEYS.rotate],
      ['Rotate 90° counter-clockwise', KEYS.rotateCcw],
      ['Mirror horizontally', KEYS.mirrorH],
      ['Mirror vertically', KEYS.mirrorV],
      ['Nudge by one grid step', 'Arrow keys'],
      ['Nudge by five grid steps', 'Shift+Arrow keys'],
    ],
  ],
  [
    'Select and navigate',
    [
      ['Add to selection', `Shift+click or ${MOD}+click`],
      ['Box select', 'Shift+drag on the canvas'],
      ['Pan', 'Drag the canvas'],
      ['Zoom', 'Scroll or pinch, or + and −'],
      ['Zoom to fit', KEYS.fit],
      ['Context menu', 'Right-click'],
      ['Drag without alignment snapping', 'Alt+drag'],
      ['Re-attach a line to another port', 'Drag either end of the line'],
    ],
  ],
  [
    'Panels and runs',
    [
      ['Show or hide the component sidebar', KEYS.left],
      ['Show or hide the inspector', KEYS.right],
      ['Run transient', KEYS.transient],
      ['Solve steady state', KEYS.steady],
      ['Keyboard shortcuts', KEYS.help],
    ],
  ],
];

// ---- left sidebar -------------------------------------------------------------
export function Sidebar({
  catalog,
  collapsed,
  onToggle,
  onAdd,
  onOpenPage,
}: {
  catalog: any;
  collapsed: boolean;
  onToggle: () => void;
  onAdd: (type: string) => void;
  onOpenPage: (id: string) => void;
}) {
  const cats = new Map<string, any[]>();
  for (const c of catalog?.components ?? []) {
    if (!cats.has(c.category)) cats.set(c.category, []);
    cats.get(c.category)!.push(c);
  }
  return (
    <>
      <div className="side-head">
        <div className="brand" title={`fluidnet ${VERSION}`}>
          <BrandMark />
          {!collapsed && <span className="brand-word">fluidnet</span>}
        </div>
        <IconButton icon={collapsed ? 'expand' : 'collapse'} label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} shortcut={KEYS.left} onClick={onToggle} />
      </div>
      <div className="palette">
        {[...cats.entries()].map(([cat, items]) => (
          <div key={cat} className="pal-group">
            {collapsed ? <div className="pal-rule" /> : <div className="section-label">{cat}</div>}
            {items.map((c) => (
              <button
                key={c.type}
                className="pal-item"
                draggable
                title={collapsed ? `${c.label}: ${c.help}` : c.help}
                aria-label={c.label}
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/fluidnet', c.type);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onClick={() => onAdd(c.type)}
              >
                <span className="pal-sym">
                  <Symbol type={c.type} size={Math.min(0.6, 42 / (SYMBOL_SIZE[c.type]?.[0] ?? 48))} />
                </span>
                {!collapsed && c.label}
              </button>
            ))}
          </div>
        ))}
        {!collapsed && catalog && <div className="pal-foot">Drag onto the canvas, or click to add.</div>}
      </div>
      <UserMenu collapsed={collapsed} onOpenPage={onOpenPage} />
    </>
  );
}

function UserMenu({ collapsed, onOpenPage }: { collapsed: boolean; onOpenPage: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="user" ref={ref}>
      {open && (
        <div className="menu user-menu" role="menu">
          {PAGES.map((p) => (
            <button
              key={p.id}
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setOpen(false);
                onOpenPage(p.id);
              }}
            >
              <Icon name={p.icon} />
              <span>{p.label}</span>
              {p.id === 'shortcuts' && <kbd>?</kbd>}
            </button>
          ))}
        </div>
      )}
      <button className={`user-btn${open ? ' on' : ''}`} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title="Settings and help">
        <span className="avatar">
          <Icon name="user" size={15} />
        </span>
        {!collapsed && (
          <>
            <span className="user-text">
              <b>Local workspace</b>
              <span>Settings and help</span>
            </span>
            <Icon name="chevronUp" size={14} />
          </>
        )}
      </button>
    </div>
  );
}

// ---- information pages ---------------------------------------------------------
// Add a page here and it appears in the user menu and in the dialog's navigation.
export const PAGES: { id: string; label: string; icon: string }[] = [
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'docs', label: 'Documentation', icon: 'book' },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: 'keyboard' },
  { id: 'licence', label: 'Licence', icon: 'licence' },
  { id: 'about', label: 'About fluidnet', icon: 'info' },
];

const DOCS_URL = 'https://github.com/luiserpenbach/fluidnet/tree/main/docs';

export function PagesDialog({
  page,
  setPage,
  onClose,
  settings,
  setSettings,
  onResetLayout,
  onClearModel,
}: {
  page: string;
  setPage: (p: string) => void;
  onClose: () => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
  onResetLayout: () => void;
  onClearModel: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const cur = PAGES.find((p) => p.id === page) ?? PAGES[0];
  const toggle = (key: keyof Settings, label: string, help: string) => (
    <label className="set-row">
      <span>
        <b>{label}</b>
        <span>{help}</span>
      </span>
      <input id={`set-${key}`} type="checkbox" className="switch" checked={!!settings[key]} onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })} />
    </label>
  );
  return (
    <div className="modal-back" onPointerDown={onClose}>
      <div className="modal pages" role="dialog" aria-label={cur.label} onPointerDown={(e) => e.stopPropagation()}>
        <nav className="pages-nav">
          {PAGES.map((p) => (
            <button key={p.id} className={`menu-item${p.id === cur.id ? ' on' : ''}`} onClick={() => setPage(p.id)}>
              <Icon name={p.icon} />
              <span>{p.label}</span>
            </button>
          ))}
        </nav>
        <div className="pages-body">
          <div className="pages-head">
            <h2>{cur.label}</h2>
            <IconButton icon="close" label="Close" shortcut="Esc" onClick={onClose} />
          </div>
          <div className="pages-content">
            {cur.id === 'settings' && (
              <>
                <h3>Canvas</h3>
                {toggle('snapToGrid', 'Snap to grid', 'Symbols land on the grid when moved.')}
                <label className="set-row">
                  <span>
                    <b>Grid step</b>
                    <span>Spacing for snapping and arrow-key nudges.</span>
                  </span>
                  <select id="set-grid" className="field" style={{ width: 96 }} value={settings.gridSize} onChange={(e) => setSettings({ ...settings, gridSize: Number(e.target.value) })}>
                    {[5, 10, 20].map((g) => (
                      <option key={g} value={g}>
                        {g} px
                      </option>
                    ))}
                  </select>
                </label>
                {toggle('alignSnap', 'Alignment guides', 'While dragging, symbols snap to the edges, centres and ports of nearby symbols. Hold Alt to drag freely.')}
                {toggle('autoRoute', 'Route connections around symbols', 'Lines leave and enter ports straight and run around other symbols. Off: plain right-angle lines.')}
                {toggle('showOverlays', 'Values on the schematic', 'Pressures, flows and temperatures next to each symbol after a run.')}
                {toggle('showLegend', 'Fluid legend', 'Line colours by fluid, in the corner of the canvas.')}
                {toggle('showMinimap', 'Minimap', 'Overview of the whole schematic in the lower right corner.')}
                <h3>Runs</h3>
                {toggle('autoRun', 'Run examples on open', 'Start a run when an example is loaded.')}
                <h3>Workspace</h3>
                <div className="set-row">
                  <span>
                    <b>Panel layout</b>
                    <span>Restore the sidebar, inspector and results sizes.</span>
                  </span>
                  <button className="btn-secondary" onClick={onResetLayout}>
                    Reset layout
                  </button>
                </div>
                <div className="set-row">
                  <span>
                    <b>Saved model</b>
                    <span>The model is kept in this browser. Clearing it starts an empty model; undo brings it back.</span>
                  </span>
                  <button className="btn-secondary danger" onClick={onClearModel}>
                    Clear model
                  </button>
                </div>
              </>
            )}
            {cur.id === 'docs' && (
              <>
                <p>
                  fluidnet models fluid systems and liquid rocket engine cycles as lumped-parameter networks: volumes hold mass and energy, flow elements between them carry mass flow. This
                  editor draws the network, runs the solver in your browser and plots the results.
                </p>
                <h3>Build a model</h3>
                <ol>
                  <li>Drag components from the sidebar onto the canvas, or click one to drop it in the middle of the view.</li>
                  <li>Connect ports by dragging from one port to another. Two-port parts run from <code>in</code> to <code>out</code>; tanks and junctions accept lines on any side.</li>
                  <li>Select a part to edit its parameters in the inspector. Values accept units: <code>300 bar</code>, <code>20 degC</code>, <code>6 mm</code>, <code>50 L</code>.</li>
                  <li>Put pumps and turbines on a shaft with their <code>shaft</code> parameter, and heat a pipe from a chamber with <code>hot_chamber</code>.</li>
                  <li>Rotate and mirror symbols with <kbd>R</kbd>, <kbd>Shift+H</kbd> and <kbd>Shift+V</kbd> to keep the drawing tidy; the solver ignores the layout.</li>
                </ol>
                <h3>Run and read results</h3>
                <ol>
                  <li><b>Steady state</b> solves the operating point; <b>Run transient</b> integrates over the end time set in the inspector when nothing is selected.</li>
                  <li>Pick channels on the left of the results to plot them. Click a chart to fix a time; the schematic and the values table follow it.</li>
                  <li>The model check in the inspector names the part behind a compile error, and that part turns red on the canvas.</li>
                </ol>
                <h3>Files</h3>
                <p>
                  <b>YAML</b> shows the model file, the same format the command-line tool and the Python package run. Paste a model there and press Apply to load it. The model is also saved in this
                  browser after every change.
                </p>
                <p>
                  The full handbook, with the component reference, model file standard and verification reports, is in the repository:{' '}
                  <a href={DOCS_URL} target="_blank" rel="noreferrer">
                    fluidnet/docs
                  </a>
                  .
                </p>
              </>
            )}
            {cur.id === 'shortcuts' && (
              <div className="keys">
                {SHORTCUTS.map(([group, rows]) => (
                  <div key={group}>
                    <h3>{group}</h3>
                    <table>
                      <tbody>
                        {rows.map(([what, key]) => (
                          <tr key={what}>
                            <td>{what}</td>
                            <td>
                              <kbd>{key}</kbd>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
            {cur.id === 'licence' && (
              <>
                <p>
                  <b>fluidnet {VERSION}</b>
                  <br />
                  Proprietary. Copyright Luis Erpenbach. All rights reserved.
                </p>
                <h3>Third-party components</h3>
                <table className="lic">
                  <tbody>
                    {[
                      ['React', 'MIT', 'User interface'],
                      ['React Flow (@xyflow/react)', 'MIT', 'Schematic canvas'],
                      ['uPlot', 'MIT', 'Charts'],
                      ['js-yaml', 'MIT', 'Model files'],
                      ['serde, serde_json, serde_yaml', 'MIT or Apache-2.0', 'Engine model parsing'],
                      ['faer', 'MIT', 'Engine linear algebra'],
                      ['CoolProp', 'MIT', 'Source of the fluid property tables'],
                      ['Cantera', 'BSD-3-Clause', 'Source of the combustion tables'],
                      ['Geist, Geist Mono, Archivo', 'SIL Open Font License 1.1', 'Typefaces'],
                    ].map(([n, l, u]) => (
                      <tr key={n}>
                        <td>{n}</td>
                        <td>{l}</td>
                        <td className="muted">{u}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {cur.id === 'about' && (
              <>
                <div className="about-brand">
                  <BrandMark />
                  <span className="brand-word">fluidnet</span>
                  <span className="muted mono">{VERSION}</span>
                </div>
                <p>
                  Fast, modular simulation of fluid systems and liquid rocket engine cycles: steady state and transients of feed lines, pressurant systems, turbopumps, regeneratively cooled walls
                  and thrust chambers. Real-fluid properties from CoolProp tables, equilibrium combustion from Cantera, validated against RL10A-3-3A test data.
                </p>
                <p className="muted">The solver is a Rust core compiled to WebAssembly and runs entirely in this browser tab; nothing is sent to a server.</p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- context menu ---------------------------------------------------------------
export type MenuItem = { label: string; icon?: string; keys?: string; onClick: () => void; disabled?: boolean; danger?: boolean } | 'sep';

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ x: Math.min(x, window.innerWidth - r.width - 8), y: Math.min(y, window.innerHeight - r.height - 8) });
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
      window.removeEventListener('blur', onClose);
    };
  }, [x, y, onClose]);
  return (
    <div ref={ref} className="menu ctx-menu" role="menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} className="menu-sep" />
        ) : (
          <button
            key={i}
            role="menuitem"
            className={`menu-item${it.danger ? ' danger' : ''}`}
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick();
            }}
          >
            {it.icon ? <Icon name={it.icon} /> : <span className="icon" />}
            <span>{it.label}</span>
            {it.keys && <kbd>{it.keys}</kbd>}
          </button>
        )
      )}
    </div>
  );
}

// ---- arrange toolbar (inspector) ----------------------------------------------------
export type Action = 'rotate' | 'rotateCcw' | 'mirrorH' | 'mirrorV' | 'duplicate' | 'delete';

export function ArrangeBar({ onAction }: { onAction: (a: Action) => void }) {
  return (
    <div className="arrange">
      <IconButton icon="rotate" label="Rotate clockwise" shortcut={KEYS.rotate} onClick={() => onAction('rotate')} />
      <IconButton icon="rotateCcw" label="Rotate counter-clockwise" shortcut={KEYS.rotateCcw} onClick={() => onAction('rotateCcw')} />
      <IconButton icon="mirrorH" label="Mirror horizontally" shortcut={KEYS.mirrorH} onClick={() => onAction('mirrorH')} />
      <IconButton icon="mirrorV" label="Mirror vertically" shortcut={KEYS.mirrorV} onClick={() => onAction('mirrorV')} />
      <span className="arrange-sep" />
      <IconButton icon="copy" label="Duplicate" shortcut={KEYS.duplicate} onClick={() => onAction('duplicate')} />
      <IconButton icon="trash" label="Delete" shortcut={KEYS.delete} className="danger" onClick={() => onAction('delete')} />
    </div>
  );
}
