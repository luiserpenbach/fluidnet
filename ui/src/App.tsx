import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  applyNodeChanges,
  useReactFlow,
  useStore,
  ConnectionMode,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange,
  type Connection,
} from '@xyflow/react';
import { Engine } from './engine';
import { Comp, Model, parseModel, toYaml, toEngineJson, splitPort, fluidMap, usedFluids, uniqueId, fmt, FLUID_COLORS, emptyModel, normRot } from './model';
import { CompNode, CompNodeData } from './CompNode';
import { Inspector } from './Inspector';
import { Results, ResultSet, defaultSelection } from './Results';
import { Symbol, SYMBOL_SIZE } from './symbols';
import { boxSize, center, groupCenter, mirrorComps, rotateComps } from './geom';
import { RoutedEdge, RoutedConnectionLine, GuideLines, alignSnap, type Guides } from './Routing';
import { ArrangeBar, ContextMenu, IconButton, KEYS, MenuItem, PagesDialog, Settings, Sidebar, loadJson, loadSettings, saveJson, saveSettings, type Action } from './Shell';

import exLox from '../../examples/lox_feed_startup.yaml?raw';
import exGn2 from '../../examples/gn2_blowdown.yaml?raw';
import exHammer from '../../examples/water_hammer.yaml?raw';
import exVenturi from '../../examples/cavitating_venturi.yaml?raw';
import exReg from '../../examples/regulated_pressurization.yaml?raw';
import exLh2 from '../../examples/lh2_heated_channel.yaml?raw';
import exExpStart from '../../examples/expander_start.yaml?raw';
import exExpThrottle from '../../examples/expander_cycle.yaml?raw';
import exRl10 from '../../examples/rl10a33a.yaml?raw';
import exRl10Start from '../../examples/rl10a33a_start.yaml?raw';
import exE21 from '../../examples/e2_1_feed.yaml?raw';

const EXAMPLES: [string, string][] = [
  ['RL10A-3-3A (test point 1)', exRl10],
  ['RL10A-3-3A start', exRl10Start],
  ['E2-1 N2O/ethanol feed and chamber', exE21],
  ['Closed expander throttling', exExpThrottle],
  ['Closed expander start', exExpStart],
  ['LOX feed startup', exLox],
  ['LH2 heated channel', exLh2],
  ['Regulated tank pressurization', exReg],
  ['GN2 bottle blowdown', exGn2],
  ['Water hammer', exHammer],
  ['Cavitating venturi', exVenturi],
];

const NODE_LIKE = new Set(['tank', 'junction', 'boundary']);
const STORE_KEY = 'fluidnet.model.v1';
const nodeTypes = { comp: CompNode };
const edgeTypes = { routed: RoutedEdge };

const NEW_DEFAULTS: Record<string, Record<string, any>> = {
  tank: { volume: '10 L', P0: '10 bar', T0: '290 K' },
  boundary: { P: '1 bar', T: '290 K' },
  junction: {},
  pipe: { length: '1 m', diameter: '10 mm' },
  orifice: { diameter: '4 mm' },
  venturi: { diameter: '3 mm' },
  valve: { diameter: '8 mm' },
  check_valve: { diameter: '8 mm' },
  regulator: { diameter: '4 mm', set_pressure: '10 bar' },
  loss: { diameter: '10 mm', K: 0.3 },
  mass_flow: { mdot: '0.1 kg/s' },
  shaft: { inertia: '0.01 kg m2' },
  pump: { design_speed: '30000 rpm', design_mdot: '1 kg/s', design_dp: '50 bar' },
  turbine: { diameter: '10 mm', mean_diameter: '100 mm' },
  combustion_chamber: { throat_diameter: '30 mm' },
};

function loadStored(): Model | null {
  try {
    const s = localStorage.getItem(STORE_KEY);
    return s ? parseModel(s) : null;
  } catch {
    return null;
  }
}

function overlayFor(c: Comp, rs: ResultSet | null, k: number): string[] {
  if (!rs) return [];
  const has = (n: string) => rs.has(n);
  const at = (n: string) => rs.at(n, k);
  const P = (n: string) => `${fmt(at(n) / 1e5, 4)} bar`;
  if (NODE_LIKE.has(c.type)) {
    const out: string[] = [];
    if (has(`${c.id}.P`)) out.push(P(`${c.id}.P`));
    if (has(`${c.id}.T`)) {
      let s = `${fmt(at(`${c.id}.T`), 4)} K`;
      const x = has(`${c.id}.x`) ? at(`${c.id}.x`) : NaN;
      if (isFinite(x) && x > 0.0005 && x < 0.9995) s += ` · x ${fmt(x, 2)}`;
      out.push(s);
    }
    return out;
  }
  if (c.type === 'shaft') return has(`${c.id}.speed`) ? [`${fmt((at(`${c.id}.speed`) * 30) / Math.PI, 4)} rpm`] : [];
  if (c.type === 'combustion_chamber') {
    if (!has(`${c.id}.Pc`)) return [];
    return [
      `Pc ${fmt(at(`${c.id}.Pc`) / 1e5, 4)} bar · O/F ${fmt(at(`${c.id}.OF`), 3)}`,
      `F ${fmt(at(`${c.id}.thrust`) / 1e3, 4)} kN · Isp ${fmt(at(`${c.id}.Isp`), 4)} s`,
    ];
  }
  const m = c.type === 'pipe' && has(`${c.id}.mdot_in`) ? `${c.id}.mdot_in` : `${c.id}.mdot`;
  const out: string[] = [];
  if (has(m)) out.push(`${fmt(at(m), 4)} kg/s`);
  if (c.type === 'pump' && has(`${c.id}.dp`)) {
    out.push(`+${fmt(at(`${c.id}.dp`) / 1e5, 4)} bar · η ${fmt(at(`${c.id}.eff`) * 100, 3)} %`);
  } else if (c.type === 'turbine' && has(`${c.id}.power`)) {
    out.push(`${fmt(at(`${c.id}.power`) / 1e3, 4)} kW · PR ${fmt(at(`${c.id}.pr`), 3)}`);
  } else if (has(`${c.id}.dp`)) {
    out.push(`Δp ${fmt(at(`${c.id}.dp`) / 1e5, 3)} bar`);
  }
  if (has(`${c.id}.Q`)) out.push(`Q ${fmt(at(`${c.id}.Q`) / 1e3, 4)} kW${has(`${c.id}.Tw_max`) ? ` · Tw ${fmt(at(`${c.id}.Tw_max`), 4)} K` : ''}`);
  if (has(`${c.id}.choked`) && at(`${c.id}.choked`) > 0.5) out.push('choked');
  return out;
}

const LAYOUT_KEY = 'fluidnet.layout.v1';
interface Layout {
  leftCollapsed: boolean;
  rightOpen: boolean;
  rightW: number;
  resH: number;
}
const DEFAULT_LAYOUT: Layout = { leftCollapsed: false, rightOpen: true, rightW: 320, resH: 320 };
const CLIP_TAG = 'fluidnet/components';
const HISTORY_MAX = 200;

const isEditable = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

interface Fragment {
  components: Comp[];
  connections: [string, string][];
}

function Editor() {
  const engine = useRef(new Engine()).current;
  const rf = useReactFlow();
  const [catalog, setCatalog] = useState<any>(null);
  const [engineErr, setEngineErr] = useState<string | null>(null);
  const [model, setModelRaw] = useState<Model>(() => loadStored() ?? parseModel(exExpThrottle));
  const [sel, setSel] = useState<string[]>([]);
  const [selEdges, setSelEdges] = useState<string[]>([]);
  const [check, setCheck] = useState<any>(null);
  const [rs, setRs] = useState<ResultSet | null>(null);
  const [selCh, setSelCh] = useState<string[]>([]);
  const [probe, setProbe] = useState<number | null>(null);
  const [running, setRunning] = useState<null | 'steady' | 'transient'>(null);
  const [progress, setProgress] = useState(0);
  const [runErr, setRunErr] = useState<string | null>(null);
  const [yamlOpen, setYamlOpen] = useState(false);
  const [page, setPage] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [settings, setSettingsRaw] = useState<Settings>(loadSettings);
  const [layout, setLayoutRaw] = useState<Layout>(() => loadJson(LAYOUT_KEY, DEFAULT_LAYOUT));
  const [nodes, setNodes] = useState<Node[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const autoRan = useRef(false);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const clip = useRef<{ text: string; n: number } | null>(null);

  const setSettings = (s: Settings) => {
    setSettingsRaw(s);
    saveSettings(s);
  };
  const setLayout = useCallback((p: Partial<Layout>) => setLayoutRaw((l) => ({ ...l, ...p })), []);
  useEffect(() => saveJson(LAYOUT_KEY, layout), [layout]);

  // ---- undo history: snapshots of the model; changes within 400 ms are merged (typing, multi-node drags)
  const modelRef = useRef(model);
  modelRef.current = model;
  const hist = useRef({ past: [] as Model[], future: [] as Model[], t: 0 });
  const setModel = useCallback((upd: Model | ((m: Model) => Model)) => {
    const prev = modelRef.current;
    const next = typeof upd === 'function' ? upd(prev) : upd;
    if (next === prev) return;
    const h = hist.current;
    const now = Date.now();
    if (now - h.t > 400) {
      h.past.push(prev);
      if (h.past.length > HISTORY_MAX) h.past.shift();
    }
    h.t = now;
    h.future = [];
    modelRef.current = next;
    setModelRaw(next);
  }, []);
  const undo = useCallback(() => {
    const h = hist.current;
    const p = h.past.pop();
    if (!p) return;
    h.future.push(modelRef.current);
    h.t = 0;
    modelRef.current = p;
    setModelRaw(p);
  }, []);
  const redo = useCallback(() => {
    const h = hist.current;
    const n = h.future.pop();
    if (!n) return;
    h.past.push(modelRef.current);
    h.t = 0;
    modelRef.current = n;
    setModelRaw(n);
  }, []);
  const mutate = setModel;

  // drop selections that no longer exist (undo, delete, rename)
  useEffect(() => {
    const ids = new Set(model.components.map((c) => c.id));
    setSel((s) => (s.every((id) => ids.has(id)) ? s : s.filter((id) => ids.has(id))));
  }, [model.components]);

  // ---- engine boot
  useEffect(() => {
    engine.onProgress = (t) => setProgress(t);
    engine
      .init()
      .then(() => setCatalog(engine.catalog))
      .catch((e) => setEngineErr(String(e.message ?? e)));
  }, [engine]);

  // ---- autosave
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, toYaml(model));
    } catch {
      /* storage unavailable */
    }
  }, [model]);

  // ---- model check (debounced, ignores layout-only changes)
  const engineJson = useMemo(() => toEngineJson(model), [model]);
  const checkKey = useMemo(() => toEngineJson({ ...model, components: model.components.map((c) => ({ ...c, ui: { x: 0, y: 0 } })) }), [model]);
  useEffect(() => {
    if (!catalog) return;
    const t = setTimeout(async () => {
      try {
        await engine.ensureFluids(usedFluids(model));
        if (!model.components.length) return setCheck(null);
        setCheck(await engine.check(engineJson));
      } catch (e: any) {
        setCheck({ error: String(e.message ?? e) });
      }
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkKey, catalog]);

  // ---- run
  const run = useCallback(
    async (mode: 'steady' | 'transient') => {
      if (running || !catalog) return;
      setRunning(mode);
      setRunErr(null);
      setProgress(0);
      try {
        await engine.ensureFluids(usedFluids(model));
        const r = await engine.run(toEngineJson(model), mode);
        const set = new ResultSet(r);
        setRs(set);
        setProbe(null);
        setSelCh((prev) => {
          const keep = prev.filter((n) => set.has(n));
          return keep.length ? keep : defaultSelection(set);
        });
        if (set.meta.error) setRunErr(`Stopped early: ${set.meta.error}`);
      } catch (e: any) {
        if (String(e.message) !== 'stopped') setRunErr(String(e.message ?? e));
      } finally {
        setRunning(null);
      }
    },
    [running, catalog, engine, model]
  );

  useEffect(() => {
    if (catalog && !autoRan.current && model.components.length) {
      autoRan.current = true;
      if (settings.autoRun) run('transient');
    }
  }, [catalog, model.components.length, run, settings.autoRun]);

  // ---- graph derivation
  const fluids = useMemo(() => fluidMap(model), [model]);
  const byId = useMemo(() => new Map(model.components.map((c) => [c.id, c])), [model]);
  const selSet = useMemo(() => new Set(sel), [sel]);
  const errId = useMemo(() => {
    const m = /^model error: ([A-Za-z0-9_\-]+)[:.]/.exec(check?.error ?? '');
    return m ? m[1] : null;
  }, [check]);
  const k = probe ?? (rs ? rs.nt - 1 : 0);

  useEffect(() => {
    setNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n]));
      return model.components.map((c) => {
        const p = prevMap.get(c.id);
        const data: CompNodeData = {
          id: c.id,
          type: c.type,
          flip: !!c.ui.flip,
          rot: normRot(c.ui.rot ?? 0),
          nodeLike: NODE_LIKE.has(c.type),
          overlay: settings.showOverlays ? overlayFor(c, rs, k) : [],
          color: FLUID_COLORS[fluids.get(c.id) ?? ''] ?? 'var(--ink)',
          error: errId === c.id,
        };
        return {
          ...(p ?? {}),
          id: c.id,
          type: 'comp',
          position: p?.dragging ? p.position : { x: c.ui.x, y: c.ui.y },
          data,
          selected: selSet.has(c.id),
        } as Node;
      });
    });
  }, [model.components, rs, k, fluids, selSet, errId, settings.showOverlays]);

  const edges: Edge[] = useMemo(() => {
    const handleFor = (comp: string, port: string | null, other: string) => {
      const c = byId.get(comp);
      const o = byId.get(other);
      if (!c) return null;
      if (!NODE_LIKE.has(c.type)) return port;
      const a = center(c);
      const b = o ? center(o) : a;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (c.type === 'boundary') return normRot(c.ui.rot ?? 0) % 180 ? (dy >= 0 ? 'p-b' : 'p-t') : dx >= 0 ? 'p-r' : 'p-l';
      if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'p-r' : 'p-l';
      return dy >= 0 ? 'p-b' : 'p-t';
    };
    const fluidEdges: Edge[] = model.connections.map(([a, b]) => {
      const [ca, pa] = splitPort(a);
      const [cb, pb] = splitPort(b);
      const fluid = fluids.get(ca) ?? fluids.get(cb) ?? '';
      const id = `e:${a}~${b}`;
      return {
        id,
        source: ca,
        target: cb,
        sourceHandle: handleFor(ca, pa ?? 'p', cb),
        targetHandle: handleFor(cb, pb ?? 'p', ca),
        type: settings.autoRoute ? 'routed' : 'smoothstep',
        reconnectable: true,
        selected: selEdges.includes(id),
        style: { stroke: FLUID_COLORS[fluid] ?? 'var(--ink-soft)', strokeWidth: 2 },
      } as Edge;
    });
    const links: Edge[] = [];
    for (const c of model.components) {
      if ((c.type === 'pump' || c.type === 'turbine') && c.params.shaft && byId.has(String(c.params.shaft))) {
        links.push({
          id: `m:${c.id}`,
          source: c.id,
          target: String(c.params.shaft),
          sourceHandle: 'mech',
          targetHandle: 'mech',
          type: 'straight',
          selectable: false,
          deletable: false,
          reconnectable: false,
          className: 'mech-link',
          style: { stroke: 'var(--ink-soft)', strokeWidth: 1.2, strokeDasharray: '5 4' },
        } as Edge);
      }
      if (c.type === 'pipe' && c.params.hot_chamber && byId.has(String(c.params.hot_chamber))) {
        links.push({
          id: `h:${c.id}`,
          source: String(c.params.hot_chamber),
          target: c.id,
          sourceHandle: 'heat',
          targetHandle: 'heat',
          type: 'smoothstep',
          selectable: false,
          deletable: false,
          reconnectable: false,
          className: 'heat-link',
          style: { stroke: 'var(--heat)', strokeWidth: 1.2, strokeDasharray: '2 4' },
        } as Edge);
      }
    }
    return [...fluidEdges, ...links];
  }, [model.connections, model.components, byId, fluids, selEdges, settings.autoRoute]);

  // ---- mutations
  const snap = (v: number) => (settings.snapToGrid ? Math.round(v / settings.gridSize) * settings.gridSize : Math.round(v));
  const viewCenter = () => {
    const r = canvasRef.current?.getBoundingClientRect();
    return rf.screenToFlowPosition(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 });
  };
  const addComp = (type: string, pos?: { x: number; y: number }) => {
    const m = modelRef.current;
    const id = uniqueId(m, type === 'check_valve' ? 'check' : type === 'mass_flow' ? 'flow' : type);
    const params: Record<string, any> = { ...(NEW_DEFAULTS[type] ?? {}) };
    if (type === 'tank' || type === 'boundary') params.fluid = usedFluids(m)[0] ?? 'N2';
    const [W, H] = boxSize(type);
    const p = pos ?? viewCenter();
    mutate({ ...m, components: [...m.components, { id, type, params, ui: { x: snap(p.x - W / 2), y: snap(p.y - H / 2) } }] });
    setSel([id]);
    setSelEdges([]);
  };

  // alignment snapping reads the latest settings, zoom and Alt key through refs
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const altDown = useRef(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => (altDown.current = e.altKey);
    const blur = () => (altDown.current = false);
    window.addEventListener('keydown', k);
    window.addEventListener('keyup', k);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', k);
      window.removeEventListener('keyup', k);
      window.removeEventListener('blur', blur);
    };
  }, []);
  const [guides, setGuides] = useState<Guides>({});

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      const moves = changes.filter((ch): ch is Extract<NodeChange, { type: 'position' }> => ch.type === 'position' && !!ch.position);
      if (moves.length) {
        const comps = modelRef.current.components;
        const byKey = new Map(comps.map((c) => [c.id, c]));
        const movingIds = new Set(moves.map((m) => m.id));
        const ending = moves.some((m) => !m.dragging);
        if (settingsRef.current.alignSnap && !altDown.current) {
          const moving = moves.filter((m) => byKey.has(m.id)).map((m) => ({ c: byKey.get(m.id)!, x: m.position!.x, y: m.position!.y }));
          const tol = 7 / rf.getViewport().zoom;
          const { dx, dy, guides: g } = alignSnap(moving, comps.filter((c) => !movingIds.has(c.id)), tol);
          if (dx || dy) for (const m of moves) m.position = { x: m.position!.x + dx, y: m.position!.y + dy };
          setGuides(ending ? {} : g);
        } else setGuides({});
        if (ending) {
          const moved = new Map(moves.map((m) => [m.id, m.position!]));
          mutate((m) => ({ ...m, components: m.components.map((c) => (moved.has(c.id) ? { ...c, ui: { ...c.ui, ...moved.get(c.id)! } } : c)) }));
        }
      } else if (changes.some((ch) => ch.type === 'position' && ch.dragging === false)) setGuides({});
      setNodes((ns) => applyNodeChanges(changes, ns));
      const on: string[] = [];
      const off: string[] = [];
      for (const ch of changes) if (ch.type === 'select') (ch.selected ? on : off).push(ch.id);
      if (on.length || off.length) setSel((s) => [...s.filter((id) => !off.includes(id) && !on.includes(id)), ...on]);
    },
    [mutate, rf]
  );

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    const on: string[] = [];
    const off: string[] = [];
    for (const ch of changes) if (ch.type === 'select') (ch.selected ? on : off).push(ch.id);
    if (on.length || off.length) setSelEdges((s) => [...s.filter((id) => !off.includes(id) && !on.includes(id)), ...on.filter((id) => id.startsWith('e:'))]);
  }, []);

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return;
      const comps = modelRef.current.components;
      if ([c.source, c.target].some((id) => comps.find((x) => x.id === id)?.type === 'shaft')) return;
      const ref = (id: string, h: string | null | undefined) => {
        const comp = comps.find((x) => x.id === id);
        if (!comp || comp.type === 'shaft') return id;
        return NODE_LIKE.has(comp.type) ? id : `${id}.${h}`;
      };
      const a = ref(c.source, c.sourceHandle);
      const b = ref(c.target, c.targetHandle);
      mutate((m) => {
        if (m.connections.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return m;
        return { ...m, connections: [...m.connections, [a, b]] };
      });
    },
    [mutate]
  );

  // ---- re-attach: drag either end of a selected connection to another port; dropped elsewhere it springs back
  const [linking, setLinking] = useState(false);
  const zoom = useStore((s) => s.transform[2]);
  const onReconnect = useCallback(
    (old: Edge, c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return;
      const comps = modelRef.current.components;
      if ([c.source, c.target].some((id) => comps.find((x) => x.id === id)?.type === 'shaft')) return;
      const ref = (id: string, h: string | null | undefined) => (NODE_LIKE.has(comps.find((x) => x.id === id)?.type ?? '') ? id : `${id}.${h}`);
      const a = ref(c.source, c.sourceHandle);
      const b = ref(c.target, c.targetHandle);
      mutate((m) => {
        const rest = m.connections.filter(([x, y]) => `e:${x}~${y}` !== old.id);
        if (rest.length === m.connections.length) return m;
        if (rest.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) return m;
        return { ...m, connections: [...rest, [a, b]] };
      });
      setSelEdges([`e:${a}~${b}`]);
    },
    [mutate]
  );

  const byIdRef = useRef(byId);
  byIdRef.current = byId;
  const owner = (r: string) => (byIdRef.current.has(r) ? r : splitPort(r)[0]);

  const removeComps = (ids: string[]) => {
    if (!ids.length) return;
    const drop = new Set(ids);
    mutate((m) => ({
      ...m,
      components: m.components.filter((c) => !drop.has(c.id)),
      connections: m.connections.filter(([a, b]) => !drop.has(owner(a)) && !drop.has(owner(b))),
    }));
    setSel((s) => s.filter((id) => !drop.has(id)));
  };

  const deleteSelection = () => {
    const comps = new Set(sel);
    const conns = new Set(selEdges);
    if (!comps.size && !conns.size) return;
    mutate((m) => ({
      ...m,
      components: m.components.filter((c) => !comps.has(c.id)),
      connections: m.connections.filter(([a, b]) => !conns.has(`e:${a}~${b}`) && !comps.has(owner(a)) && !comps.has(owner(b))),
    }));
    setSel([]);
    setSelEdges([]);
  };

  const renameComp = (id: string, nid: string) => {
    if (model.components.some((c) => c.id === nid)) return;
    const rn = (r: string) => {
      if (r === id) return nid;
      const [c, p] = splitPort(r);
      return c === id ? `${nid}.${p}` : r;
    };
    const refKeys = refParamKeys();
    mutate((m) => ({
      ...m,
      components: m.components.map((c) => {
        const params = { ...c.params };
        for (const key of refKeys.get(c.type) ?? []) if (params[key] === id) params[key] = nid;
        return c.id === id ? { ...c, id: nid, params } : { ...c, params };
      }),
      connections: m.connections.map(([a, b]) => [rn(a), rn(b)] as [string, string]),
    }));
    setSel([nid]);
  };

  const setParam = (id: string, key: string, v: any) =>
    mutate((m) => ({
      ...m,
      components: m.components.map((c) => {
        if (c.id !== id) return c;
        const params = { ...c.params };
        if (v === null || v === undefined || v === '') delete params[key];
        else params[key] = v;
        return { ...c, params };
      }),
    }));

  // ---- arrange, clipboard, duplicate
  const refParamKeys = () => {
    const out = new Map<string, string[]>();
    for (const c of catalog?.components ?? []) out.set(c.type, c.params.filter((p: any) => p.kind === 'ref').map((p: any) => p.key));
    return out;
  };
  const rotateSel = (dir: 1 | -1) => sel.length && mutate((m) => ({ ...m, components: rotateComps(m.components, selSet, dir) }));
  const mirrorSel = (axis: 'h' | 'v') => sel.length && mutate((m) => ({ ...m, components: mirrorComps(m.components, selSet, axis) }));
  const nudgeSel = (dx: number, dy: number) =>
    sel.length && mutate((m) => ({ ...m, components: m.components.map((c) => (selSet.has(c.id) ? { ...c, ui: { ...c.ui, x: c.ui.x + dx, y: c.ui.y + dy } } : c)) }));

  const fragment = (): Fragment | null => {
    if (!sel.length) return null;
    const m = modelRef.current;
    const components = m.components.filter((c) => selSet.has(c.id));
    const connections = m.connections.filter(([a, b]) => selSet.has(owner(a)) && selSet.has(owner(b)));
    return { components, connections };
  };

  const pasteFragment = (f: Fragment, at: { x: number; y: number } | null, offset: number) => {
    if (!f.components.length) return;
    const m = modelRef.current;
    const ids = new Map<string, string>();
    const comps: Comp[] = [];
    for (const c of f.components) {
      const nid = uniqueId({ ...m, components: [...m.components, ...comps] }, c.id.replace(/\d+$/, '') || c.id);
      ids.set(c.id, nid);
      comps.push({ ...c, id: nid, params: { ...c.params }, ui: { ...c.ui } });
    }
    const g = groupCenter(f.components);
    const dx = at ? snap(at.x - g.x) : offset;
    const dy = at ? snap(at.y - g.y) : offset;
    const refKeys = refParamKeys();
    for (const c of comps) {
      c.ui.x += dx;
      c.ui.y += dy;
      for (const key of refKeys.get(c.type) ?? []) if (ids.has(c.params[key])) c.params[key] = ids.get(c.params[key]);
    }
    const mapRef = (r: string) => {
      if (ids.has(r)) return ids.get(r)!;
      const [c, p] = splitPort(r);
      return `${ids.get(c)}.${p}`;
    };
    const conns = f.connections.map(([a, b]) => [mapRef(a), mapRef(b)] as [string, string]);
    mutate({ ...m, components: [...m.components, ...comps], connections: [...m.connections, ...conns] });
    setSel(comps.map((c) => c.id));
    setSelEdges([]);
  };

  const copySel = (): string | null => {
    const f = fragment();
    if (!f) return null;
    const text = JSON.stringify({ [CLIP_TAG]: 1, ...f });
    clip.current = { text, n: 0 };
    return text;
  };
  const pasteText = (text: string | undefined | null): boolean => {
    if (!text) return false;
    let f: any;
    try {
      f = JSON.parse(text);
    } catch {
      return false;
    }
    if (!f || !f[CLIP_TAG] || !Array.isArray(f.components)) return false;
    if (clip.current?.text !== text) clip.current = { text, n: 0 };
    const n = ++clip.current.n;
    const at = pointer.current ? rf.screenToFlowPosition(pointer.current) : null;
    pasteFragment(f, at, 40 * n);
    return true;
  };
  const copyToSystem = (text: string | null) => {
    if (text) navigator.clipboard?.writeText(text).catch(() => undefined);
  };
  const duplicateSel = () => {
    const f = fragment();
    if (f) pasteFragment(f, null, 40);
  };
  const selectAll = () => {
    setSel(model.components.map((c) => c.id));
    setSelEdges([]);
  };
  const clearSel = () => {
    setSel([]);
    setSelEdges([]);
  };
  const fit = () => rf.fitView({ padding: 0.2, duration: 200 });
  const toggleLeft = () => setLayout({ leftCollapsed: !layout.leftCollapsed });
  const toggleRight = () => setLayout({ rightOpen: !layout.rightOpen });

  // ---- keyboard: one handler for the whole editor; ignored while typing in a field or when a dialog is open
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyRef.current = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    const typing = isEditable(e.target);
    if (e.key === 'Enter' && mod) {
      e.preventDefault();
      return run('transient');
    }
    if (page || yamlOpen) return;
    if (e.key === 'Enter' && e.shiftKey && (e.target as HTMLElement)?.tagName !== 'TEXTAREA') {
      e.preventDefault();
      return run('steady');
    }
    if (typing) return;
    const code = e.code;
    const act = (f: () => unknown) => {
      e.preventDefault();
      f();
    };
    if (mod && code === 'KeyB') return act(e.altKey ? toggleRight : toggleLeft);
    if (mod && code === 'KeyZ') return act(e.shiftKey ? redo : undo);
    if (mod && code === 'KeyY') return act(redo);
    if (mod && code === 'KeyA') return act(selectAll);
    if (mod && code === 'KeyD') return act(duplicateSel);
    if (mod || e.altKey) return;
    if (e.key === 'Escape') return act(clearSel);
    if (e.key === 'Delete' || e.key === 'Backspace') return act(deleteSelection);
    if (code === 'KeyR') return act(() => rotateSel(e.shiftKey ? -1 : 1));
    if (code === 'KeyH' && e.shiftKey) return act(() => mirrorSel('h'));
    if (code === 'KeyV' && e.shiftKey) return act(() => mirrorSel('v'));
    if (code === 'Digit1' && e.shiftKey) return act(fit);
    if (e.key === '?') return act(() => setPage('shortcuts'));
    if (e.key === '+' || e.key === '=') return act(() => rf.zoomIn({ duration: 150 }));
    if (e.key === '-') return act(() => rf.zoomOut({ duration: 150 }));
    const step = settings.gridSize * (e.shiftKey ? 5 : 1);
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key] && sel.length) return act(() => nudgeSel(...arrows[e.key]));
  };
  const clipRef = useRef({ copy: copySel, paste: pasteText, del: deleteSelection });
  clipRef.current = { copy: copySel, paste: pasteText, del: deleteSelection };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    // copy, cut and paste use the clipboard events, so they also work where scripts may not read the clipboard
    const skip = (e: Event) => isEditable(e.target) || !!window.getSelection()?.toString() || !!document.querySelector('.modal-back');
    const onCopy = (e: ClipboardEvent) => {
      if (skip(e)) return;
      const t = clipRef.current.copy();
      if (t && e.clipboardData) {
        e.clipboardData.setData('text/plain', t);
        e.preventDefault();
      }
    };
    const onCut = (e: ClipboardEvent) => {
      onCopy(e);
      if (e.defaultPrevented) clipRef.current.del();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isEditable(e.target) || document.querySelector('.modal-back')) return;
      if (clipRef.current.paste(e.clipboardData?.getData('text/plain'))) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
    };
  }, []);

  // ---- context menus
  const arrangeItems = (): MenuItem[] => [
    { label: 'Cut', icon: 'cut', keys: KEYS.cut, onClick: () => (copyToSystem(copySel()), deleteSelection()) },
    { label: 'Copy', icon: 'copy', keys: KEYS.copy, onClick: () => copyToSystem(copySel()) },
    { label: 'Paste', icon: 'paste', keys: KEYS.paste, disabled: !clip.current, onClick: () => clip.current && pasteText(clip.current.text) },
    { label: 'Duplicate', icon: 'copy', keys: KEYS.duplicate, onClick: duplicateSel },
    'sep',
    { label: 'Rotate clockwise', icon: 'rotate', keys: KEYS.rotate, onClick: () => rotateSel(1) },
    { label: 'Rotate counter-clockwise', icon: 'rotateCcw', keys: KEYS.rotateCcw, onClick: () => rotateSel(-1) },
    { label: 'Mirror horizontally', icon: 'mirrorH', keys: KEYS.mirrorH, onClick: () => mirrorSel('h') },
    { label: 'Mirror vertically', icon: 'mirrorV', keys: KEYS.mirrorV, onClick: () => mirrorSel('v') },
    'sep',
    { label: 'Delete', icon: 'trash', keys: KEYS.delete, danger: true, onClick: deleteSelection },
  ];
  const paneItems = (): MenuItem[] => [
    { label: 'Paste', icon: 'paste', keys: KEYS.paste, disabled: !clip.current, onClick: () => clip.current && pasteText(clip.current.text) },
    { label: 'Select all', keys: KEYS.selectAll, onClick: selectAll, disabled: !model.components.length },
    'sep',
    { label: 'Undo', icon: 'rotateCcw', keys: KEYS.undo, disabled: !hist.current.past.length, onClick: undo },
    { label: 'Redo', icon: 'rotate', keys: KEYS.redo, disabled: !hist.current.future.length, onClick: redo },
    'sep',
    { label: 'Zoom to fit', keys: KEYS.fit, onClick: fit },
    { label: 'Keyboard shortcuts', icon: 'keyboard', keys: KEYS.help, onClick: () => setPage('shortcuts') },
  ];
  // the pointer is not over the canvas while a menu item is clicked, so remember where the menu was opened
  const openMenu = (e: React.MouseEvent | MouseEvent, items: MenuItem[]) => {
    e.preventDefault();
    pointer.current = { x: e.clientX, y: e.clientY };
    setMenu({ x: e.clientX, y: e.clientY, items });
  };

  const loadModel = (m: Model, autoRun = false) => {
    setModel(m);
    clearSel();
    setRs(null);
    setRunErr(null);
    setSelCh([]);
    setTimeout(() => rf.fitView({ padding: 0.25, duration: 200 }), 50);
    if (autoRun && settings.autoRun) setTimeout(() => setPendingRun(true), 80);
  };
  const [pendingRun, setPendingRun] = useState(false);
  useEffect(() => {
    if (pendingRun) {
      setPendingRun(false);
      run(model.simulation.t_end > 0 ? 'transient' : 'steady');
    }
  }, [pendingRun, run, model]);

  const selected = sel.length === 1 ? byId.get(sel[0]) ?? null : null;
  const selComps = useMemo(() => model.components.filter((c) => selSet.has(c.id)), [model.components, selSet]);

  // ---- panel resizing (results height, inspector width)
  const drag = useRef<{ kind: 'res' | 'right'; at: number; size: number } | null>(null);
  useEffect(() => {
    const mv = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (d.kind === 'res') setLayout({ resH: Math.round(Math.min(window.innerHeight - 160, Math.max(140, d.size + (d.at - e.clientY)))) });
      else setLayout({ rightW: Math.round(Math.min(Math.max(260, window.innerWidth * 0.5), Math.max(260, d.size + (d.at - e.clientX)))) });
    };
    const up = () => {
      drag.current = null;
      document.body.classList.remove('resizing');
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
    };
  }, [setLayout]);
  const startDrag = (kind: 'res' | 'right', at: number, size: number) => {
    drag.current = { kind, at, size };
    document.body.classList.add('resizing');
  };

  const st = rs?.meta.stats;
  const stLine = rs
    ? rs.meta.mode === 'steady'
      ? `Steady state solved in ${fmt(rs.meta.elapsed_ms, 3)} ms · ${rs.meta.n_states} states · ${rs.meta.steady?.method ?? ''}`
      : `${fmt(rs.time[rs.nt - 1], 4)} s simulated in ${fmt(rs.meta.elapsed_ms, 3)} ms · ${rs.meta.n_states} states · ${st?.steps ?? 0} steps${st?.sparse ? ' · sparse' : ''}`
    : '';

  const leftW = layout.leftCollapsed ? 64 : 232;
  const rightW = layout.rightOpen ? layout.rightW : 0;
  const panelTitle = sel.length > 1 ? `${sel.length} components selected` : selected ? 'Component' : 'System';

  return (
    <div
      className={`app${layout.leftCollapsed ? ' left-collapsed' : ''}`}
      style={{ ['--res-h' as any]: `${layout.resH}px`, gridTemplateColumns: `${leftW}px minmax(0, 1fr) ${rightW}px` }}
    >
      <header className="app-top">
        <input id="model-name" className="name-input" value={model.name} onChange={(e) => setModel({ ...model, name: e.target.value })} aria-label="System name" />
        <select
          id="examples"
          className="field examples"
          value=""
          onChange={(e) => {
            const ex = EXAMPLES.find((x) => x[0] === e.target.value);
            if (ex) loadModel(parseModel(ex[1]), true);
          }}
        >
          <option value="">Examples</option>
          {EXAMPLES.map(([n]) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <button className="btn-ghost" onClick={() => loadModel(emptyModel())}>
          New
        </button>
        <button className="btn-ghost" onClick={() => fileRef.current?.click()}>
          Open
        </button>
        <input
          ref={fileRef}
          id="open-file"
          type="file"
          accept=".yaml,.yml,.json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try {
              loadModel(parseModel(await f.text()));
            } catch (err: any) {
              setRunErr(`Could not open ${f.name}: ${err.message}`);
            }
            e.target.value = '';
          }}
        />
        <button className="btn-ghost" onClick={() => setYamlOpen(true)}>
          YAML
        </button>
        <div className="spacer" />
        <div className={`status ${check?.error ? 'bad' : check ? 'good' : ''}`} title={check?.error ?? ''}>
          {engineErr ? 'Engine failed to load' : !catalog ? 'Loading engine…' : check?.error ? 'Model has an error' : check ? `${check.states} states` : 'Empty'}
        </div>
        {running ? (
          <>
            <div className="progress">
              <div style={{ width: `${running === 'transient' ? Math.min(100, (100 * progress) / model.simulation.t_end) : 30}%` }} />
            </div>
            <button className="btn-secondary" onClick={() => engine.stop().then(() => setCatalog(engine.catalog))}>
              Stop
            </button>
          </>
        ) : (
          <>
            <button className="btn-secondary" disabled={!catalog || !!check?.error} onClick={() => run('steady')} title={KEYS.steady}>
              Steady state
            </button>
            <span className="btn-spectrum">
              <button disabled={!catalog || !!check?.error} onClick={() => run('transient')} title={KEYS.transient}>
                Run transient
              </button>
            </span>
          </>
        )}
        <IconButton icon="panelRight" label={layout.rightOpen ? 'Hide inspector' : 'Show inspector'} shortcut={KEYS.right} active={layout.rightOpen} onClick={toggleRight} />
      </header>

      <aside className="app-left">
        <Sidebar catalog={catalog} collapsed={layout.leftCollapsed} onToggle={toggleLeft} onAdd={(t) => addComp(t)} onOpenPage={setPage} />
      </aside>

      <main
        ref={canvasRef}
        className={`canvas${linking ? ' linking' : ''}`}
        onMouseMove={(e) => (pointer.current = { x: e.clientX, y: e.clientY })}
        onMouseLeave={() => (pointer.current = null)}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
        }}
        onDrop={(e) => {
          const t = e.dataTransfer.getData('application/fluidnet');
          if (!t) return;
          e.preventDefault();
          addComp(t, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
        }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectStart={() => setLinking(true)}
          onConnectEnd={() => setLinking(false)}
          onReconnect={onReconnect}
          onReconnectStart={() => setLinking(true)}
          onReconnectEnd={() => setLinking(false)}
          edgeTypes={edgeTypes}
          connectionLineComponent={RoutedConnectionLine}
          connectionRadius={Math.max(24, 28 / zoom)}
          reconnectRadius={12}
          colorMode="dark"
          onPaneClick={clearSel}
          onNodeContextMenu={(e, n) => {
            if (!selSet.has(n.id)) {
              setSel([n.id]);
              setSelEdges([]);
            }
            openMenu(e, arrangeItems());
          }}
          onSelectionContextMenu={(e) => openMenu(e, arrangeItems())}
          onEdgeContextMenu={(e, ed) => {
            if (!ed.id.startsWith('e:')) return;
            setSel([]);
            setSelEdges([ed.id]);
            openMenu(e, [{ label: 'Delete connection', icon: 'trash', keys: KEYS.delete, danger: true, onClick: () => mutate((m) => ({ ...m, connections: m.connections.filter(([a, b]) => `e:${a}~${b}` !== ed.id) })) }]);
          }}
          onPaneContextMenu={(e) => openMenu(e as any, paneItems())}
          connectionMode={ConnectionMode.Loose}
          fitView
          fitViewOptions={{ padding: 0.25 }}
          minZoom={0.2}
          maxZoom={3}
          snapToGrid={settings.snapToGrid}
          snapGrid={[settings.gridSize, settings.gridSize]}
          deleteKeyCode={null}
          selectionKeyCode="Shift"
          multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={settings.gridSize * 2} size={1} color="var(--dot)" />
          <Controls showInteractive={false} />
          <GuideLines guides={guides} />
          {settings.showMinimap && <MiniMap pannable zoomable bgColor="var(--surface)" maskColor="rgba(0,0,0,0.45)" nodeColor="#555" />}
        </ReactFlow>
        <div className="canvas-head">
          <h1>System Canvas</h1>
          <span>
            {model.components.length} components · {model.connections.length} connections
            {sel.length > 1 ? ` · ${sel.length} selected` : ''}
          </span>
        </div>
        {engineErr && <div className="banner bad">The simulation engine could not start: {engineErr}</div>}
        {settings.showLegend && (
          <div className="canvas-legend">
            {[...new Set(fluids.values())].map((f) => (
              <span key={f}>
                <i style={{ background: FLUID_COLORS[f] ?? 'var(--ink)' }} />
                {f}
              </span>
            ))}
          </div>
        )}
      </main>

      {layout.rightOpen && (
        <aside className="app-right">
          <div className="v-resizer" onPointerDown={(e) => startDrag('right', e.clientX, layout.rightW)} onDoubleClick={() => setLayout({ rightW: DEFAULT_LAYOUT.rightW })} title="Drag to resize, double-click to reset" />
          <div className="panel-head">
            <span>{panelTitle}</span>
            <IconButton icon="close" label="Hide inspector" shortcut={KEYS.right} onClick={toggleRight} />
          </div>
          <div className="panel-body">
            {sel.length > 1 ? (
              <MultiPanel
                comps={selComps}
                onAction={(a) =>
                  ({ rotate: () => rotateSel(1), rotateCcw: () => rotateSel(-1), mirrorH: () => mirrorSel('h'), mirrorV: () => mirrorSel('v'), duplicate: duplicateSel, delete: deleteSelection })[a]()
                }
                onPick={(id) => setSel([id])}
              />
            ) : (
              <Inspector
                model={model}
                key={selected?.id ?? '-'}
                selected={selected}
                catalog={catalog}
                check={check}
                onParam={setParam}
                onRename={renameComp}
                onAction={(id, a) => {
                  if (a === 'delete') return removeComps([id]);
                  const only = new Set([id]);
                  if (a === 'duplicate') return duplicateSel();
                  mutate((m) => ({
                    ...m,
                    components: a === 'rotate' || a === 'rotateCcw' ? rotateComps(m.components, only, a === 'rotate' ? 1 : -1) : mirrorComps(m.components, only, a === 'mirrorH' ? 'h' : 'v'),
                  }));
                }}
                onModel={(p) => setModel({ ...model, ...p })}
                onSim={(p) => setModel({ ...model, simulation: { ...model.simulation, ...p } })}
              />
            )}
          </div>
        </aside>
      )}

      <section className="app-dock">
        <div className="resizer" onPointerDown={(e) => startDrag('res', e.clientY, layout.resH)} />
        {runErr && (
          <div className="banner bad inline">
            {runErr}
            <button className="mini" onClick={() => setRunErr(null)}>
              dismiss
            </button>
          </div>
        )}
        {rs ? (
          <Results rs={rs} selected={selCh} setSelected={setSelCh} probe={probe} setProbe={setProbe} height={layout.resH} />
        ) : (
          <div className="empty">{running ? 'Solving…' : 'Run a transient or solve the steady state to see results here.'}</div>
        )}
        <div className="foot mono">
          <span>{stLine}</span>
          {rs?.meta.warnings?.length ? <span className="warn-count">{rs.meta.warnings.length} warning(s)</span> : null}
        </div>
      </section>

      {yamlOpen && <YamlDialog model={model} onClose={() => setYamlOpen(false)} onApply={(m) => loadModel(m)} />}
      {page && (
        <PagesDialog
          page={page}
          setPage={setPage}
          onClose={() => setPage(null)}
          settings={settings}
          setSettings={setSettings}
          onResetLayout={() => setLayoutRaw(DEFAULT_LAYOUT)}
          onClearModel={() => {
            loadModel(emptyModel());
            setPage(null);
          }}
        />
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}

function MultiPanel({ comps, onAction, onPick }: { comps: Comp[]; onAction: (a: Action) => void; onPick: (id: string) => void }) {
  return (
    <div className="inspector">
      <ArrangeBar onAction={onAction} />
      <div className="section-label">Selection</div>
      <div className="sel-list">
        {comps.map((c) => (
          <button key={c.id} className="sel-item" onClick={() => onPick(c.id)}>
            <span className="pal-sym">
              <Symbol type={c.type} size={Math.min(0.45, 30 / (SYMBOL_SIZE[c.type]?.[0] ?? 48))} />
            </span>
            <span className="mono">{c.id}</span>
            <span className="muted">{c.type.replace('_', ' ')}</span>
          </button>
        ))}
      </div>
      <ul className="tips">
        <li>Rotating or mirroring a group turns it about its centre and keeps the connections.</li>
        <li>Copy and paste keeps the connections between the copied parts.</li>
      </ul>
    </div>
  );
}

function YamlDialog({ model, onClose, onApply }: { model: Model; onClose: () => void; onApply: (m: Model) => void }) {
  const [text, setText] = useState(() => toYaml(model));
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const canSave = typeof (window as any).showSaveFilePicker === 'function' && window.self === window.top;
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <b>Model file</b>
          <span className="muted">YAML is the source of truth; the CLI runs this file directly.</span>
        </div>
        <textarea id="yaml-text" className="yaml" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        {err && <div className="msg msg-err">{err}</div>}
        <div className="modal-actions">
          <button
            className="btn-ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {
                const ta = document.getElementById('yaml-text') as HTMLTextAreaElement;
                ta.select();
              }
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
          {canSave && (
            <button
              className="btn-ghost"
              onClick={async () => {
                try {
                  const h = await (window as any).showSaveFilePicker({ suggestedName: `${model.name.replace(/\W+/g, '_').toLowerCase()}.yaml` });
                  const w = await h.createWritable();
                  await w.write(text);
                  await w.close();
                } catch {
                  /* cancelled */
                }
              }}
            >
              Save as…
            </button>
          )}
          <div className="spacer" />
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              try {
                onApply(parseModel(text));
                onClose();
              } catch (e: any) {
                setErr(String(e.message ?? e));
              }
            }}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  );
}
