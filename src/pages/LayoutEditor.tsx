import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle, Anchor, ArrowDown, ArrowLeft, ArrowUp, ArrowLeftRight, Check, ChevronRight, Copy, Keyboard, Lock, Maximize, Minus, MousePointer2, PenLine, Plus,
  Redo2, RotateCw, Shapes, Trash2, Type, Undo2, Unlock, X,
} from "lucide-react";
import { useStore } from "../data/store";
import { Empty, PageHead } from "../components/ui";
import type { Dock, MapArea, Slip, SlipNumbering, SlipRow, SlipSize, Walkway } from "../data/types";
import { byId } from "../data/selectors";
import { canOpen } from "../lib/access";
import { DEPTH_CLEARANCE } from "../lib/recommend";
import {
  add, allWalkways, closestOnSegment, DEFAULT_SIZE, defaultNumbering, dockDefaults, defaultSlip, ensureLayouts, lid, mid, mul, newRow, rowExtent, rowSlots, rowSpan, slotWidth, bowToward, areaBox, shapeDock, shapeDocks,
  slipLabel, sub, TEMPLATES, templateLayout, unionBox, walkGeom,
  type DockShape, type PlacedSlip, type Pt, type Rect, type TemplateKey, type WalkGeom,
} from "../lib/layout";
import { planPublish, type Draft, type DraftDock, type PublishPlan } from "../lib/layoutPublish";
import { AREA_COLORS, areaFont, bowMark } from "../lib/mapLayout";

/*
 * Marina layout editor: a full-screen canvas of water where managers shape their docks.
 * A dock is a set of walkways (straight pieces that can be drawn, moved, stretched and turned freely) with slips along their sides.
 * Walkways that touch are connected: move one and the pieces branching off it come along.
 * Edits stay in a draft (kept in this browser) until Publish, so the live map never changes mid-edit.
 * Distances are feet; the canvas viewBox is in feet too.
 */

type Sel = { dock: string | null; walk: string | null; slips: string[]; area?: string | null };
const NONE: Sel = { dock: null, walk: null, slips: [] };
type View = { x: number; y: number; w: number; h: number };
type Mode = "edit" | "preview";
type Tool = "select" | "draw" | "area";
type Click = { dock?: string; walk?: string; slip?: string; area?: string; shift: boolean };
type Snap = { pt: Pt; kind: "end" | "line"; d: number; f: WalkGeom };
/** one end of a walkway resting on another walkway, `t` of the way along it */
type Link = { child: string; end: 1 | 2; parent: string; t: number; free: boolean };
type DragState =
  | { kind: "pan"; sx: number; sy: number; view: View; moved: boolean; click?: Click }
  | { kind: "dock"; key: string; w0: Pt; orig: Walkway[]; label0?: Pt; moved: boolean; before: Draft; click: Click }
  | { kind: "label"; key: string; w0: Pt; label0: Pt; moved: boolean; before: Draft; click: Click }
  | { kind: "walk"; key: string; walk: string; w0: Pt; orig: Walkway[]; links: Link[]; moved: boolean; before: Draft; click: Click }
  | { kind: "end"; key: string; walk: string; end: 1 | 2; orig: Walkway[]; links: Link[]; moved: boolean; before: Draft }
  | { kind: "turn"; key: string; center: Pt; a0: number; orig: Walkway[]; label0?: Pt; moved: boolean; before: Draft }
  | { kind: "draw"; start: Pt; startSnap: Snap | null; cur: Pt; snap: Snap | null; moved: boolean; sx: number; sy: number }
  | { kind: "pinch"; dist: number; view: View }
  | { kind: "area"; id: string; w0: Pt; orig: MapArea; moved: boolean; before: Draft; click: Click }
  | { kind: "areaSize"; id: string; corner: string; orig: MapArea; moved: boolean; before: Draft }
  | { kind: "areaDraw"; start: Pt; cur: Pt; moved: boolean; sx: number; sy: number };

type Clip =
  | { kind: "dock"; dock: DraftDock; slips: Slip[] }
  | { kind: "walk"; dockKey: string; walkway: Walkway; rows: SlipRow[]; slips: Slip[] }
  | { kind: "size"; size: SlipSize }
  | { kind: "area"; area: MapArea };

/** a new slip with the same size and name as another, in a new place; nothing about its use or status comes along */
const copySlip = (sl: Slip, dockId: string, rowId: string): Slip => ({
  ...sl, id: `new:${lid("s")}`, dockId, rowId, name: undefined, notes: "", maintenance: undefined, statusOverride: undefined, statusNote: undefined,
});

const DRAFT_KEY = "marina-command:layout-draft-v3";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DEG = Math.PI / 180;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const r1 = (n: number) => Math.round(n * 10) / 10;
const angleOf = (v: Pt) => Math.atan2(v.y, v.x) / DEG;
const unit = (deg: number): Pt => ({ x: Math.cos(deg * DEG), y: Math.sin(deg * DEG) });
/** compass-style direction for people: 0° up the map, 90° to the right */
const bearing = (deg: number) => Math.round(((deg + 90) % 360 + 360) % 360);
const fromBearing = (b: number) => b - 90;
const rot = (p: Pt, c: Pt, deg: number): Pt => {
  const a = deg * DEG, dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * Math.cos(a) - dy * Math.sin(a), y: c.y + dx * Math.sin(a) + dy * Math.cos(a) };
};
const setEnds = (w: Walkway, a: Pt, b: Pt): Walkway => ({ ...w, x1: r1(a.x), y1: r1(a.y), x2: r1(b.x), y2: r1(b.y) });
const ends = (w: Walkway): [Pt, Pt] => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }];

/** where a ray from `o` along `u` crosses segment a–b */
function rayHit(o: Pt, u: Pt, a: Pt, b: Pt): Pt | null {
  const e = sub(b, a), w = sub(a, o);
  const den = u.x * e.y - u.y * e.x;
  if (Math.abs(den) < 1e-9) return null;
  const s = (w.x * e.y - w.y * e.x) / den, t = (w.x * u.y - w.y * u.x) / den;
  if (s <= 0 || t < 0 || t > 1) return null;
  return add(o, mul(u, s));
}

/** which walkway ends rest on which walkways */
function findLinks(ws: Walkway[]): Link[] {
  const gs = ws.map(walkGeom);
  const links: Link[] = [];
  for (const c of gs) {
    for (const end of [1, 2] as const) {
      const p = end === 1 ? c.p0 : c.p1;
      for (const q of gs) {
        if (q === c) continue;
        const r = closestOnSegment(p, q.p0, q.p1);
        if (r.d < 0.75) { links.push({ child: c.walkway.id, end, parent: q.walkway.id, t: r.t, free: false }); break; }
      }
    }
  }
  for (const l of links) l.free = !links.some((m) => m.child === l.child && m.end !== l.end);
  return links;
}

/**
 * After some walkways moved, bring along what rests on them.
 * A piece branching off with its far end free moves as a whole; a piece joining two others stretches.
 */
function follow(orig: Walkway[], next: Map<string, Walkway>, links: Link[], moved: string[]) {
  const byId0 = new Map(orig.map((w) => [w.id, w]));
  const done = new Set(moved);
  const queue = [...moved];
  const at = (w: Walkway, t: number) => { const [a, b] = ends(w); return add(a, mul(sub(b, a), t)); };
  while (queue.length) {
    const pid = queue.shift()!;
    const p0 = byId0.get(pid), p1 = next.get(pid);
    if (!p0 || !p1) continue;
    for (const l of links) {
      if (l.parent !== pid || moved.includes(l.child)) continue;
      const c0 = byId0.get(l.child);
      if (!c0 || c0.locked) continue;
      const a0 = at(p0, l.t), a1 = at(p1, l.t);
      const d = sub(a1, a0);
      if (Math.hypot(d.x, d.y) < 1e-6) continue;
      if (l.free && !done.has(l.child)) {
        const [e1, e2] = ends(c0);
        next.set(l.child, setEnds(c0, add(e1, d), add(e2, d)));
      } else {
        const cur = next.get(l.child) ?? c0;
        const [e1, e2] = ends(cur);
        next.set(l.child, l.end === 1 ? setEnds(cur, a1, e2) : setEnds(cur, e1, a1));
      }
      if (!done.has(l.child)) { done.add(l.child); queue.push(l.child); }
    }
  }
}

/**
 * The part of the live data the layout owns: docks, and each slip's place, name and size.
 * A draft remembers it, so a draft started before someone else changed the layout is never published over theirs.
 */
function signature(docks: Dock[], slips: Slip[], areas: MapArea[] | undefined) {
  return JSON.stringify([docks, slips.map((s) => [s.id, s.dockId, s.rowId, s.index, s.name, s.length, s.width, s.depth]).sort(), areas ?? []]);
}

function mostCommon(vals: number[], fallback: number) {
  if (!vals.length) return fallback;
  const c = new Map<number, number>();
  for (const v of vals) c.set(v, (c.get(v) ?? 0) + 1);
  const [top, n] = [...c.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  if (n > 1) return top;
  const sorted = [...vals].sort((a, b) => a - b); // every size different: take the middle one
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** The live docks as a draft. A dock without slip-size defaults starts with its most common slip size. */
function freshDraft(docks: Dock[], slips: Slip[], areas: MapArea[] | undefined): Draft {
  const ready = ensureLayouts(docks, slips);
  const outDocks: DraftDock[] = ready.docks.map((d) => {
    if (d.defaults) return { ...d, key: d.id, origId: d.id };
    const own = ready.slips.filter((s) => s.dockId === d.id);
    const defaults: SlipSize = {
      length: mostCommon(own.map((s) => s.length), DEFAULT_SIZE.length),
      beam: mostCommon(own.map((s) => s.width), DEFAULT_SIZE.beam),
      depth: mostCommon(own.map((s) => s.depth), DEFAULT_SIZE.depth),
    };
    return { ...d, defaults, key: d.id, origId: d.id };
  });
  return { docks: outDocks, slips: ready.slips, areas: clone(areas ?? []) };
}

const differs = (sl: Slip, d: SlipSize) => sl.length !== d.length || sl.width !== d.beam || sl.depth !== d.depth;

export default function LayoutEditor() {
  const { state } = useStore();
  const me = byId(state.staff, state.currentUserId);
  if (!canOpen(me, "/settings/layout")) return <Navigate to="/marina/map" replace />;
  return <Editor />;
}

function Editor() {
  const { state, publishLayout, toast } = useStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const sig = useMemo(() => signature(state.docks, state.slips, state.settings.areas), [state.docks, state.slips, state.settings.areas]);
  const [base, setBase] = useState<Draft>(() => freshDraft(state.docks, state.slips, state.settings.areas));
  /** the live layout the draft was started from */
  const [baseSig, setBaseSig] = useState(sig);
  const [draft, setDraftRaw] = useState<Draft>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (saved?.draft && saved.marina === state.settings.name) {
        if (saved.sig === sig) return saved.draft as Draft;
        localStorage.removeItem(DRAFT_KEY);
        setTimeout(() => toast("The layout changed since your last unpublished edits, so they were set aside. You're starting from the current layout."), 0);
      }
    } catch { /* start fresh */ }
    return base;
  });
  const [restored] = useState(() => JSON.stringify(draft) !== JSON.stringify(base));
  const past = useRef<Draft[]>([]);
  const future = useRef<Draft[]>([]);
  const [, force] = useState(0);
  const [sel, setSel] = useState<Sel>(() => {
    const sid = params.get("slip");
    const sl = sid ? draft.slips.find((x) => x.id === sid) : undefined;
    const home = sl ? draft.docks.find((x) => x.layout?.rows.some((r) => r.id === sl.rowId)) : undefined;
    if (sl && home) return { dock: home.key, walk: null, slips: [`${sl.rowId}:${sl.index}`] };
    const d = params.get("dock");
    const dk = d ? draft.docks.find((x) => x.key === d || x.id === d) : undefined;
    return dk ? { ...NONE, dock: dk.key } : NONE;
  });
  const [mode, setMode] = useState<Mode>("edit");
  const [tool, setTool] = useState<Tool>("select");
  const [sheet, setSheet] = useState(params.get("add") === "1");
  const [plus, setPlus] = useState<{ key: string; walk: string; end: 1 | 2; x: number; y: number } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [review, setReview] = useState<PublishPlan | null>(null);
  const [readout, setReadout] = useState<{ x: number; y: number; text: string } | null>(null);
  const [snapMark, setSnapMark] = useState<Pt | null>(null);
  const [drawing, setDrawing] = useState<{ a: Pt; b: Pt } | null>(null);
  const [boxing, setBoxing] = useState<Rect | null>(null);
  const [newArea, setNewArea] = useState<string | null>(null);
  const [keys, setKeys] = useState(false);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(base), [draft, base]);

  // keep the draft in this browser so leaving halfway loses nothing
  useEffect(() => {
    try {
      if (dirty) localStorage.setItem(DRAFT_KEY, JSON.stringify({ sig: baseSig, marina: state.settings.name, draft }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* storage full or blocked: the draft still works for this visit */ }
  }, [draft, dirty, baseSig, state.settings.name]);

  useEffect(() => { if (restored) toast("Picked up your unpublished layout changes"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const draftRef = useRef(draft);
  draftRef.current = draft;
  const setDraft = useCallback((next: Draft, before?: Draft) => {
    past.current.push(before ?? draftRef.current);
    if (past.current.length > 150) past.current.shift();
    future.current = [];
    setDraftRaw(next);
  }, []);

  /** change the draft: `fn` edits a copy */
  const group = useRef<{ id: string; base: Draft } | null>(null);
  const commit = useCallback((fn: (d: Draft) => void) => {
    // typing in a number field: every keystroke redoes the edit from where the field started, as one undo step
    const g = liveEdit.group;
    if (g && group.current?.id === g) {
      const next = clone(group.current.base);
      fn(next);
      setDraftRaw(next);
      return;
    }
    const base = draftRef.current;
    group.current = g ? { id: g, base } : null;
    const next = clone(base);
    fn(next);
    setDraft(next);
    setConfirmDel(false);
  }, [setDraft]);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(draftRef.current);
    setDraftRaw(prev);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(draftRef.current);
    setDraftRaw(next);
  }, []);

  /* ---------- geometry ---------- */
  const shapes = useMemo(() => shapeDocks(draft.docks, draft.slips), [draft]);
  const shapeOf = (key: string | null) => shapes.find((s) => (s.dock as DraftDock).key === key);
  const marinaBox = useMemo(() => unionBox([...shapes.map((s) => s.bbox), ...(draft.areas ?? []).map(areaBox)]), [shapes, draft.areas]);
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;

  // selection that no longer exists (after undo, delete) falls back to its dock
  useEffect(() => {
    if (sel.area && !(draft.areas ?? []).some((a) => a.id === sel.area)) { setSel(NONE); return; }
    if (!sel.dock) return;
    const sh = shapeOf(sel.dock);
    if (!sh) return setSel(NONE);
    if (sel.walk && !sh.layout.walkways.some((w) => w.id === sel.walk)) setSel({ ...NONE, dock: sel.dock });
    else if (sel.slips.length) {
      const keep = sel.slips.filter((k) => sh.slips.some((p) => p.key === k));
      if (keep.length !== sel.slips.length) setSel({ ...NONE, dock: sel.dock, slips: keep });
    }
  }, [shapes]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- view ---------- */
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ x: -20, y: -60, w: 600, h: 400 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [size, setSize] = useState({ w: 1000, h: 700 });

  const fitAspect = useCallback((v: View): View => {
    const el = canvasRef.current;
    const ar = el ? el.clientWidth / Math.max(1, el.clientHeight) : 1.5;
    let { x, y, w, h } = v;
    if (w / h > ar) { const nh = w / ar; y -= (nh - h) / 2; h = nh; } else { const nw = h * ar; x -= (nw - w) / 2; w = nw; }
    return { x, y, w, h };
  }, []);
  const fitBox = useCallback((b: Rect, m = 40) => setView(fitAspect({ x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 })), [fitAspect]);
  const fitAll = useCallback(() => fitBox(unionBox([...shapesRef.current.map((s) => s.bbox), ...(draftRef.current.areas ?? []).map(areaBox)])), [fitBox]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let first = true;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
      if (first) {
        first = false;
        const focus = sel.dock ? shapesRef.current.find((s) => (s.dock as DraftDock).key === sel.dock) : null;
        if (focus) fitBox(focus.bbox, 80); else fitAll();
      } else setView((v) => fitAspect(v));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ppf = size.w / view.w; // screen px per foot
  const s = 1 / ppf; // feet per screen px

  const toWorld = (cx: number, cy: number): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: v.x + ((cx - r.left) / r.width) * v.w, y: v.y + ((cy - r.top) / r.height) * v.h };
  };
  const zoomAt = useCallback((k: number, cx?: number, cy?: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    setView((v) => {
      const fx = r && cx != null ? (cx - r.left) / r.width : 0.5, fy = r && cy != null ? (cy - r.top) / r.height : 0.5;
      const nw = Math.min(6000, Math.max(40, v.w * k));
      const kk = nw / v.w;
      const px = v.x + fx * v.w, py = v.y + fy * v.h;
      return { x: px - fx * v.w * kk, y: py - fy * v.h * kk, w: v.w * kk, h: v.h * kk };
    });
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX, e.clientY); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  /* ---------- editing helpers ---------- */
  const dockIn = (d: Draft, key: string) => d.docks.find((x) => x.key === key)!;
  const nextLetter = (docks: DraftDock[]) => [...LETTERS].find((c) => !docks.some((d) => d.id === c)) ?? `D${docks.length + 1}`;

  /** replace a dock's walkways (by id) without touching anything else */
  const withWalkways = (cur: Draft, key: string, next: Map<string, Walkway>, label?: Pt): Draft => ({
    ...cur,
    docks: cur.docks.map((d) => (d.key === key ? { ...d, layout: { ...d.layout!, walkways: d.layout!.walkways.map((w) => next.get(w.id) ?? w), ...(label ? { label: { x: r1(label.x), y: r1(label.y) } } : {}) } } : d)),
  });

  /** change one walkway's ends, bringing along what branches off it */
  const reshape = (d: Draft, key: string, wid: string, a: Pt, b: Pt) => {
    const l = dockIn(d, key).layout!;
    const orig = l.walkways;
    const next = new Map<string, Walkway>();
    next.set(wid, setEnds(orig.find((w) => w.id === wid)!, a, b));
    follow(orig, next, findLinks(orig), [wid]);
    l.walkways = orig.map((w) => next.get(w.id) ?? w);
  };

  const placeNewDock = (layoutAt: (x: number, y: number) => { layout: Dock["layout"] }, letter: string) => {
    const probe = layoutAt(0, 0).layout!;
    const sh = shapeDock({ id: letter, name: "", description: "", layout: probe }, probe, []);
    const x = draft.docks.length ? marinaBox.x + marinaBox.w + 40 - sh.bbox.x : 40 - sh.bbox.x;
    const y = draft.docks.length ? marinaBox.y - sh.bbox.y : 0;
    return { x: Math.round(x), y: Math.round(y) };
  };

  const addDock = (tpl: TemplateKey) => {
    const letter = nextLetter(draft.docks);
    const at = placeNewDock((x, y) => templateLayout(tpl, letter, x, y), letter);
    const { layout, defaults } = templateLayout(tpl, letter, at.x, at.y);
    const key = lid("d");
    const dock: DraftDock = { id: letter, key, name: `Dock ${letter}`, description: "", layout, defaults };
    commit((d) => { d.docks.push(dock); });
    setSel({ ...NONE, dock: key });
    setSheet(false);
    const sh = shapeDock(dock, layout, []);
    const all = unionBox([marinaBox, sh.bbox]);
    if (sh.bbox.x + sh.bbox.w > view.x + view.w - 20 || sh.bbox.x < view.x || sh.bbox.y < view.y || sh.bbox.y + sh.bbox.h > view.y + view.h) fitBox(all);
    toast(`Added Dock ${letter}. Drag it into place.`);
  };

  /** a new walkway off the end of another */
  const addBranch = (key: string, wid: string, end: 1 | 2, kind: BranchKind) => {
    const nid = lid("w");
    commit((d) => {
      const l = dockIn(d, key).layout!;
      const w = l.walkways.find((x) => x.id === wid)!;
      const f = walkGeom(w);
      const P = end === 2 ? f.p1 : f.p0;
      const u = end === 2 ? f.dir : mul(f.dir, -1); // pointing out of this end
      const lv = { x: u.y, y: -u.x }; // walker's left, heading out
      let a: Pt, b: Pt;
      const rows: SlipRow[] = [];
      if (kind === "straight") { a = P; b = add(P, mul(u, 60)); rows.push(newRow(nid, "left"), newRow(nid, "right")); }
      else if (kind === "tee") { a = add(P, mul(lv, -50)); b = add(P, mul(lv, 50)); rows.push(newRow(nid, "right", { slipWidth: 20 })); }
      else { a = P; b = add(P, mul(lv, kind === "left" ? 80 : -80)); rows.push(newRow(nid, "left"), newRow(nid, "right")); }
      l.walkways.push(setEnds({ id: nid, x1: 0, y1: 0, x2: 0, y2: 0, width: kind === "tee" ? w.width + 2 : w.width }, a, b));
      l.rows.push(...rows);
      l.shape = "Custom";
    });
    setPlus(null);
    setSel({ dock: key, walk: nid, slips: [] });
  };

  const removeWalkway = (key: string, id: string) => {
    commit((d) => {
      const l = dockIn(d, key).layout!;
      l.walkways = l.walkways.filter((w) => w.id !== id);
      l.rows = l.rows.filter((r) => r.walkwayId !== id);
      l.shape = "Custom";
    });
    setSel({ ...NONE, dock: key });
  };

  /** a copy of a dock (with its slips' sizes and names cleared) moved by (dx, dy) */
  const insertDock = (src: DraftDock, srcSlips: Slip[], dx: number, dy: number) => {
    const letter = nextLetter(draftRef.current.docks);
    const nk = lid("d");
    commit((d) => {
      const c = clone(src) as DraftDock;
      c.key = nk; c.id = letter; c.origId = undefined; c.name = `Dock ${letter}`; c.description = "";
      const l = c.layout!;
      l.locked = undefined;
      if (l.numbering.prefix === src.id) l.numbering.prefix = letter;
      if (l.label) l.label = { x: l.label.x + dx, y: l.label.y + dy };
      const wmap = new Map(l.walkways.map((w) => [w.id, lid("w")]));
      const rmap = new Map(l.rows.map((r) => [r.id, lid("r")]));
      l.walkways = l.walkways.map((w) => ({ ...w, id: wmap.get(w.id)!, locked: undefined, x1: r1(w.x1 + dx), x2: r1(w.x2 + dx), y1: r1(w.y1 + dy), y2: r1(w.y2 + dy) }));
      l.rows = l.rows.map((r) => ({ ...r, id: rmap.get(r.id)!, walkwayId: wmap.get(r.walkwayId)! }));
      for (const sl of srcSlips) if (sl.rowId && rmap.has(sl.rowId)) d.slips.push(copySlip(sl, letter, rmap.get(sl.rowId)!));
      d.docks.push(c);
    });
    setSel({ ...NONE, dock: nk });
    toast(`Added Dock ${letter}`);
    return nk;
  };
  const slipsOfDock = (d: Draft, dock: DraftDock) => { const rows = new Set(dock.layout!.rows.map((r) => r.id)); return d.slips.filter((x) => x.rowId && rows.has(x.rowId)); };
  const duplicateDock = (key: string) => {
    const src = dockIn(draftRef.current, key);
    insertDock(src, slipsOfDock(draftRef.current, src), rightOfMarina(src), 0);
  };

  /** a copy of a walkway, its slip rows and their slips' sizes, added to a dock and moved by `off` */
  const insertWalk = (key: string, w: Walkway, rows: SlipRow[], srcSlips: Slip[], off: Pt) => {
    const target = dockIn(draftRef.current, key);
    if (target.layout!.locked) { toast(`${target.name} is locked. Unlock it to add walkways.`); return; }
    const nid = lid("w");
    commit((d) => {
      const l = dockIn(d, key).layout!;
      const rmap = new Map(rows.map((r) => [r.id, lid("r")]));
      l.walkways.push({ ...w, id: nid, locked: undefined, x1: r1(w.x1 + off.x), y1: r1(w.y1 + off.y), x2: r1(w.x2 + off.x), y2: r1(w.y2 + off.y) });
      l.rows.push(...rows.map((r) => ({ ...r, id: rmap.get(r.id)!, walkwayId: nid })));
      for (const sl of srcSlips) if (sl.rowId && rmap.has(sl.rowId)) d.slips.push(copySlip(sl, target.id, rmap.get(sl.rowId)!));
      l.shape = "Custom";
    });
    setSel({ dock: key, walk: nid, slips: [] });
  };
  /**
   * Where a copy of a walkway can go without landing on anything: beside the original on either side,
   * further out each try, or else to the right of the whole marina.
   */
  const freeSpot = (key: string, w: Walkway): Pt => {
    const f = walkGeom(w);
    const dk = draftRef.current.docks.find((x) => x.key === key);
    const reach = dockDefaults(dk ?? { id: "", name: "", description: "" }).length + 4;
    const step = 2 * reach + w.width + 6;
    const footprint = (off: Pt): Rect => {
      const a = add(f.p0, off), b = add(f.p1, off);
      const pad = reach + w.width / 2;
      return { x: Math.min(a.x, b.x) - pad * Math.abs(f.left.x) - 1, y: Math.min(a.y, b.y) - pad * Math.abs(f.left.y) - 1, w: Math.abs(a.x - b.x) + 2 * pad * Math.abs(f.left.x) + 2, h: Math.abs(a.y - b.y) + 2 * pad * Math.abs(f.left.y) + 2 };
    };
    const hit = (r: Rect) => shapesRef.current.some((sh) => [...sh.slips.map((p) => p.box), ...sh.walkways.map((g) => ({ x: Math.min(g.p0.x, g.p1.x) - g.width / 2, y: Math.min(g.p0.y, g.p1.y) - g.width / 2, w: Math.abs(g.p0.x - g.p1.x) + g.width, h: Math.abs(g.p0.y - g.p1.y) + g.width }))]
      .some((q) => q.x < r.x + r.w && r.x < q.x + q.w && q.y < r.y + r.h && r.y < q.y + q.h));
    for (let n = 1; n <= 4; n++) for (const sign of [-1, 1]) {
      const off = mul(f.left, sign * step * n);
      if (!hit(footprint(off))) return { x: r1(off.x), y: r1(off.y) };
    }
    const fp = footprint({ x: 0, y: 0 });
    return { x: Math.round(marinaBox.x + marinaBox.w + 40 - fp.x), y: 0 };
  };
  /** how far to move a dock so its copy sits to the right of the whole marina */
  const rightOfMarina = (dock: DraftDock) => {
    const sh = shapeDock(dock, dock.layout!, draftRef.current.slips);
    return Math.round(marinaBox.x + marinaBox.w + 40 - sh.bbox.x);
  };

  /* ---------- copy, paste, duplicate ---------- */
  const clip = useRef<Clip | null>(null);
  const selArea = sel.area ? (draft.areas ?? []).find((a) => a.id === sel.area) : undefined;
  const copy = () => {
    const cur = draftRef.current;
    if (selArea) { clip.current = { kind: "area", area: clone(selArea) }; toast(`Copied the label "${selArea.text}"`); return; }
    if (!sel.dock) return;
    const sh = shapeOf(sel.dock);
    const dk = dockIn(cur, sel.dock);
    if (!sh || !dk) return;
    if (sel.slips.length) {
      const p = sh.slips.find((x) => x.key === sel.slips[0]);
      if (p) { clip.current = { kind: "size", size: { ...p.size } }; toast(`Copied the size of ${p.label}. Select slips and paste to give them the same size.`); }
    } else if (sel.walk) {
      const w = dk.layout!.walkways.find((x) => x.id === sel.walk)!;
      const rows = dk.layout!.rows.filter((r) => r.walkwayId === w.id);
      const rowIds = new Set(rows.map((r) => r.id));
      clip.current = { kind: "walk", dockKey: dk.key, walkway: clone(w), rows: clone(rows), slips: clone(cur.slips.filter((x) => x.rowId && rowIds.has(x.rowId))) };
      toast(`Copied ${walkLabel(dk.layout!.walkways, w.id)}`);
    } else {
      clip.current = { kind: "dock", dock: clone(dk), slips: clone(slipsOfDock(cur, dk)) };
      toast(`Copied ${dk.name}`);
    }
  };
  const paste = () => {
    const c = clip.current;
    if (!c) { toast("Nothing copied yet. Select a dock, walkway or slip and press Ctrl+C."); return; }
    if (c.kind === "size") {
      if (!sel.dock || !sel.slips.length) { toast("Select the slips to give this size, then paste."); return; }
      const dk = dockIn(draftRef.current, sel.dock);
      const places = shapeOf(sel.dock)!.slips.filter((p) => sel.slips.includes(p.key));
      commit((d) => { for (const p of places) { const sl = ensureSlip(d, dk.key, p.row.id, p.index); sl.length = c.size.length; sl.width = c.size.beam; sl.depth = c.size.depth; } });
      toast(`Pasted the size onto ${places.length} slip${places.length === 1 ? "" : "s"}`);
      return;
    }
    if (c.kind === "area") { insertAreaCopy(c.area); return; }
    if (c.kind === "dock") { insertDock(c.dock, c.slips, rightOfMarina(c.dock), 0); return; }
    const key = sel.dock ?? (draftRef.current.docks.some((x) => x.key === c.dockKey) ? c.dockKey : null);
    if (!key) { toast("Select a dock to paste the walkway into."); return; }
    insertWalk(key, c.walkway, c.rows, c.slips, freeSpot(key, c.walkway));
  };
  const duplicate = () => {
    const cur = draftRef.current;
    if (selArea) { insertAreaCopy(selArea); return; }
    if (!sel.dock) return;
    const dk = dockIn(cur, sel.dock);
    if (sel.walk) {
      const w = dk.layout!.walkways.find((x) => x.id === sel.walk);
      if (!w) return;
      const rows = dk.layout!.rows.filter((r) => r.walkwayId === w.id);
      const rowIds = new Set(rows.map((r) => r.id));
      insertWalk(dk.key, w, rows, cur.slips.filter((x) => x.rowId && rowIds.has(x.rowId)), freeSpot(dk.key, w));
    } else if (!sel.slips.length) duplicateDock(dk.key);
  };
  const cutSelection = () => {
    if (selArea) { removeArea(selArea.id); return; }
    if (!sel.dock) return;
    const dk = dockIn(draftRef.current, sel.dock);
    if (dk.layout!.locked) return;
    if (sel.slips.length) return; // cutting a slip size makes no sense; copy only
    if (sel.walk) { if (dk.layout!.walkways.length > 1) removeWalkway(dk.key, sel.walk); }
    else setConfirmDel(true);
  };

  const deleteDock = (key: string) => {
    const name = dockIn(draft, key).name;
    commit((d) => { d.docks = d.docks.filter((x) => x.key !== key); });
    setSel(NONE);
    toast(`${name} deleted`, { label: "Undo", run: undo });
  };

  /** the slip record for a place, created in the draft on first edit */
  const ensureSlip = useCallback((d: Draft, key: string, rowId: string, index: number): Slip => {
    const existing = d.slips.find((x) => x.rowId === rowId && x.index === index);
    if (existing) return existing;
    const dock = d.docks.find((x) => x.key === key)!;
    const row = dock.layout!.rows.find((r) => r.id === rowId)!;
    const sl = { ...defaultSlip(dock, row, index, "", 0), id: `new:${lid("s")}` };
    d.slips.push(sl);
    return sl;
  }, []);

  const hideSlips = (key: string, keys: string[]) => {
    commit((d) => {
      const l = dockIn(d, key).layout!;
      for (const k of keys) {
        const [rid, i] = k.split(":");
        const r = l.rows.find((x) => x.id === rid);
        if (r) r.hidden = [...new Set([...(r.hidden ?? []), Number(i)])].sort((a, b) => a - b);
      }
    });
    setSel({ ...NONE, dock: key });
    toast(keys.length === 1 ? "Slip removed. Bring it back from its walkway." : `${keys.length} slips removed`, { label: "Undo", run: undo });
  };

  /* ---------- text boxes ---------- */
  const setArea = (id: string, fn: (a: MapArea) => void) => commit((d) => { const a = (d.areas ?? []).find((x) => x.id === id); if (a) fn(a); });
  const addArea = (a: Omit<MapArea, "id">) => {
    const id = lid("a");
    commit((d) => { d.areas = [...(d.areas ?? []), { ...a, id, x: r1(a.x), y: r1(a.y), w: r1(a.w), h: r1(a.h) }]; });
    setSel({ ...NONE, area: id });
    setNewArea(id);
    return id;
  };
  const removeArea = (id: string) => {
    commit((d) => { d.areas = (d.areas ?? []).filter((x) => x.id !== id); });
    setSel(NONE);
    toast("Label removed", { label: "Undo", run: undo });
  };
  /** a copy of a text box beside the original, or below it when that spot is taken */
  const insertAreaCopy = (a: MapArea) => {
    const taken = (r: Rect) => (draftRef.current.areas ?? []).some((q) => q.x < r.x + r.w && r.x < q.x + q.w && q.y < r.y + r.h && r.y < q.y + q.h);
    let at = { x: a.x + a.w + 8, y: a.y };
    if (taken({ ...a, ...at })) at = { x: a.x, y: a.y + a.h + 8 };
    for (let n = 0; n < 20 && taken({ ...a, ...at }); n++) at = { x: at.x, y: at.y + a.h + 8 };
    addArea({ ...a, ...at });
    setNewArea(null);
  };

  /* ---------- snapping ---------- */
  const allGeoms = () => draftRef.current.docks.flatMap((d) => d.layout!.walkways.map(walkGeom));
  const snapTo = (p: Pt, exclude: Set<string>, tol: number): Snap | null => {
    const gs = allGeoms().filter((f) => !exclude.has(f.walkway.id));
    let best: Snap | null = null;
    for (const f of gs) for (const q of [f.p0, f.p1]) { const d = dist(p, q); if (d < tol * 1.2 && (!best || d < best.d)) best = { pt: q, kind: "end", d, f }; }
    if (best) return best;
    for (const f of gs) { const r = closestOnSegment(p, f.p0, f.p1); if (r.d < tol && (!best || r.d < best.d)) best = { pt: r.pt, kind: "line", d: r.d, f }; }
    return best;
  };
  /** where a dragged end lands: on another walkway if close, else on a 15° angle and a whole foot */
  const placeEnd = (fixed: Pt, raw: Pt, exclude: Set<string>, free: boolean): { pt: Pt; snap: Snap | null } => {
    if (free) return { pt: raw, snap: null };
    const tol = 10 * s;
    const sn = snapTo(raw, exclude, tol);
    if (sn?.kind === "end") return { pt: sn.pt, snap: sn };
    const u = unit(Math.round(angleOf(sub(raw, fixed)) / 15) * 15);
    if (sn) {
      const hit = rayHit(fixed, u, sn.f.p0, sn.f.p1);
      return { pt: hit && dist(hit, raw) < tol * 1.6 ? hit : sn.pt, snap: sn };
    }
    return { pt: add(fixed, mul(u, Math.max(1, Math.round(dist(raw, fixed))))), snap: null };
  };
  /** nudge a move so one of `points` lands on a nearby walkway */
  const snapShift = (points: Pt[], delta: Pt, exclude: Set<string>, free: boolean): { delta: Pt; snap: Snap | null } => {
    if (free) return { delta, snap: null };
    let best: { sn: Snap; corr: Pt } | null = null;
    for (const p of points) {
      const q = add(p, delta);
      const sn = snapTo(q, exclude, 10 * s);
      if (sn && (!best || sn.d < best.sn.d)) best = { sn, corr: sub(sn.pt, q) };
    }
    return best ? { delta: add(delta, best.corr), snap: best.sn } : { delta, snap: null };
  };

  /* ---------- pointer handling ---------- */
  const drag = useRef<DragState | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const edit = mode === "edit";

  const onPointerDown = (e: React.PointerEvent) => {
    if (plus) setPlus(null);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y), view: viewRef.current };
      setDrawing(null);
      return;
    }
    const t = e.target as Element;
    const get = (attr: string) => (t.closest(`[${attr}]`) as Element | null)?.getAttribute(attr) ?? undefined;
    const dockKey = get("data-dock"), slip = get("data-slip"), walk = get("data-walk");
    const end = get("data-end"), turn = get("data-turn"), plusAt = get("data-plus"), badge = get("data-badge");
    const areaId = get("data-area"), corner = get("data-corner");
    const click: Click = { dock: dockKey, walk, slip, area: areaId, shift: e.shiftKey };
    const cur = draftRef.current;
    const pan = () => { drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, view: viewRef.current, moved: false, click }; };
    const w = toWorld(e.clientX, e.clientY);

    if (!edit) pan();
    else if (plusAt && sel.dock) {
      e.preventDefault();
      const [wid, which] = plusAt.split(":");
      setPlus({ key: sel.dock, walk: wid, end: which === "1" ? 1 : 2, x: e.clientX, y: e.clientY });
      return;
    } else if (tool === "area") {
      drag.current = { kind: "areaDraw", start: w, cur: w, moved: false, sx: e.clientX, sy: e.clientY };
    } else if (corner && sel.area) {
      const a = (cur.areas ?? []).find((x) => x.id === sel.area);
      if (a) drag.current = { kind: "areaSize", id: a.id, corner, orig: a, moved: false, before: cur };
    } else if (areaId && !dockKey) {
      const a = (cur.areas ?? []).find((x) => x.id === areaId);
      if (a) drag.current = { kind: "area", id: a.id, w0: w, orig: a, moved: false, before: cur, click };
    } else if (tool === "draw") {
      const sn = e.altKey ? null : snapTo(w, new Set(), 10 * s);
      const p = sn?.pt ?? w;
      drag.current = { kind: "draw", start: p, startSnap: sn, cur: p, snap: null, moved: false, sx: e.clientX, sy: e.clientY };
    } else if (end && sel.dock) {
      const [wid, which] = end.split(":");
      const orig = dockIn(cur, sel.dock).layout!.walkways;
      drag.current = { kind: "end", key: sel.dock, walk: wid, end: which === "1" ? 1 : 2, orig, links: findLinks(orig), moved: false, before: cur };
    } else if (turn && sel.dock) {
      const sh = shapeOf(sel.dock)!;
      drag.current = { kind: "turn", key: sel.dock, center: sh.center, a0: angleOf(sub(w, sh.center)), orig: sh.layout.walkways, label0: sh.layout.label, moved: false, before: cur };
    } else if (badge && dockKey && !dockIn(cur, dockKey).layout!.locked) {
      drag.current = { kind: "label", key: dockKey, w0: w, label0: shapeOf(dockKey)!.badge, moved: false, before: cur, click };
    } else if (dockKey) {
      const l = dockIn(cur, dockKey).layout!;
      const ww = walk ? l.walkways.find((x) => x.id === walk) : undefined;
      if (l.locked) pan();
      else if (sel.dock === dockKey && sel.walk && walk === sel.walk && ww && !ww.locked) {
        drag.current = { kind: "walk", key: dockKey, walk, w0: w, orig: l.walkways, links: findLinks(l.walkways), moved: false, before: cur, click };
      } else drag.current = { kind: "dock", key: dockKey, w0: w, orig: l.walkways, label0: l.label, moved: false, before: cur, click };
    } else pan();
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const live = (dr: { moved: boolean; before: Draft }, next: Draft) => {
    if (!dr.moved) { dr.moved = true; setDraft(next, dr.before); } else setDraftRaw(next);
  };
  const tip = (e: React.PointerEvent, text: string) => {
    const r = canvasRef.current!.getBoundingClientRect();
    setReadout({ x: e.clientX - r.left + 16, y: e.clientY - r.top + 18, text });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dr = drag.current;
    if (!dr) return;
    if (dr.kind === "pinch") {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      setView(dr.view);
      zoomAt(dr.dist / Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    if (dr.kind === "pan") {
      const dx = e.clientX - dr.sx, dy = e.clientY - dr.sy;
      if (!dr.moved && Math.hypot(dx, dy) < 4) return;
      dr.moved = true;
      const r = svgRef.current!.getBoundingClientRect();
      setView({ ...dr.view, x: dr.view.x - (dx / r.width) * dr.view.w, y: dr.view.y - (dy / r.height) * dr.view.h });
      return;
    }
    const w = toWorld(e.clientX, e.clientY);
    const cur = draftRef.current;
    const free = e.altKey;

    if (dr.kind === "areaDraw") {
      if (!dr.moved && Math.hypot(e.clientX - dr.sx, e.clientY - dr.sy) < 5) return;
      dr.moved = true;
      dr.cur = { x: Math.round(w.x), y: Math.round(w.y) };
      const st = { x: Math.round(dr.start.x), y: Math.round(dr.start.y) };
      setBoxing({ x: Math.min(st.x, dr.cur.x), y: Math.min(st.y, dr.cur.y), w: Math.abs(dr.cur.x - st.x), h: Math.abs(dr.cur.y - st.y) });
      tip(e, `${Math.abs(dr.cur.x - st.x)} × ${Math.abs(dr.cur.y - st.y)} ft`);
      return;
    }
    if (dr.kind === "area") {
      if (!dr.moved && dist(w, dr.w0) * ppf < 4) return;
      if (!dr.moved && sel.area !== dr.id) setSel({ ...NONE, area: dr.id });
      const d = sub(w, dr.w0);
      const nx = Math.round(dr.orig.x + d.x), ny = Math.round(dr.orig.y + d.y);
      const next = clone(cur);
      const a = next.areas!.find((x) => x.id === dr.id)!;
      a.x = nx; a.y = ny;
      live(dr, next);
      return;
    }
    if (dr.kind === "areaSize") {
      const o = dr.orig;
      let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      const px = Math.round(w.x), py = Math.round(w.y);
      if (dr.corner.includes("w")) x0 = Math.min(px, x1 - 8); else x1 = Math.max(px, x0 + 8);
      if (dr.corner.includes("n")) y0 = Math.min(py, y1 - 6); else y1 = Math.max(py, y0 + 6);
      const next = clone(cur);
      Object.assign(next.areas!.find((x) => x.id === dr.id)!, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      tip(e, `${x1 - x0} × ${y1 - y0} ft`);
      live(dr, next);
      return;
    }
    if (dr.kind === "draw") {
      if (!dr.moved && Math.hypot(e.clientX - dr.sx, e.clientY - dr.sy) < 5) return;
      dr.moved = true;
      const { pt, snap } = placeEnd(dr.start, w, new Set(), free);
      dr.cur = pt; dr.snap = snap;
      setDrawing({ a: dr.start, b: pt });
      setSnapMark(snap?.pt ?? dr.startSnap?.pt ?? null);
      tip(e, `${Math.round(dist(dr.start, pt))} ft · ${bearing(angleOf(sub(pt, dr.start)))}°`);
      return;
    }
    if (dr.kind === "dock" || dr.kind === "walk") {
      if (!dr.moved && dist(w, dr.w0) * ppf < 4) return;
      if (!dr.moved && dr.kind === "dock" && sel.dock !== dr.key) setSel({ ...NONE, dock: dr.key });
      const raw = sub(w, dr.w0);
      const moving = dr.kind === "dock" ? dr.orig : dr.orig.filter((x) => x.id === dr.walk);
      const exclude = new Set(dr.kind === "dock" ? dr.orig.map((x) => x.id) : [dr.walk, ...dr.links.filter((l) => l.parent === dr.walk).map((l) => l.child)]);
      const { delta, snap } = snapShift(moving.flatMap(ends), raw, exclude, free);
      const next = new Map<string, Walkway>();
      for (const x of moving) { const [a, b] = ends(x); next.set(x.id, setEnds(x, add(a, delta), add(b, delta))); }
      if (dr.kind === "walk") follow(dr.orig, next, dr.links, [dr.walk]);
      setSnapMark(snap?.pt ?? null);
      live(dr, withWalkways(cur, dr.key, next, dr.kind === "dock" && dr.label0 ? add(dr.label0, delta) : undefined));
      return;
    }
    if (dr.kind === "label") {
      if (!dr.moved && dist(w, dr.w0) * ppf < 4) return;
      if (!dr.moved && sel.dock !== dr.key) setSel({ ...NONE, dock: dr.key });
      live(dr, withWalkways(cur, dr.key, new Map(), add(dr.label0, sub(w, dr.w0))));
      return;
    }
    if (dr.kind === "end") {
      const w0 = dr.orig.find((x) => x.id === dr.walk)!;
      const [a, b] = ends(w0);
      const fixed = dr.end === 1 ? b : a;
      const exclude = new Set([dr.walk, ...dr.links.filter((l) => l.parent === dr.walk).map((l) => l.child)]);
      let { pt, snap } = placeEnd(fixed, w, exclude, free);
      if (dist(pt, fixed) < 6) pt = add(fixed, mul(unit(angleOf(sub(pt, fixed)) || 0), 6));
      const next = new Map<string, Walkway>();
      next.set(dr.walk, dr.end === 1 ? setEnds(w0, pt, b) : setEnds(w0, a, pt));
      follow(dr.orig, next, dr.links, [dr.walk]);
      setSnapMark(snap?.pt ?? null);
      const out = dr.end === 1 ? sub(fixed, pt) : sub(pt, fixed);
      tip(e, `${Math.round(dist(pt, fixed))} ft · ${bearing(angleOf(out))}°${snap ? " · joined" : ""}`);
      live(dr, withWalkways(cur, dr.key, next));
      return;
    }
    if (dr.kind === "turn") {
      let da = angleOf(sub(w, dr.center)) - dr.a0;
      da = ((da + 540) % 360) - 180;
      if (!free) da = Math.round(da / 15) * 15;
      const next = new Map<string, Walkway>();
      for (const x of dr.orig) { const [a, b] = ends(x); next.set(x.id, setEnds(x, rot(a, dr.center, da), rot(b, dr.center, da))); }
      tip(e, `Turned ${Math.round(da)}°`);
      if (da === 0 && !dr.moved) return;
      live(dr, withWalkways(cur, dr.key, next, dr.label0 ? rot(dr.label0, dr.center, da) : undefined));
    }
  };

  const finishDraw = (a: Pt, b: Pt, startSnap: Snap | null, endSnap: Snap | null) => {
    const cur = draftRef.current;
    const owner = (sn: Snap | null) => sn ? cur.docks.find((d) => d.layout!.walkways.some((x) => x.id === sn.f.walkway.id)) : undefined;
    const target = owner(startSnap) ?? owner(endSnap) ?? (sel.dock ? cur.docks.find((d) => d.key === sel.dock) : undefined);
    if (target?.layout?.locked) { toast(`${target.name} is locked. Unlock it to add walkways.`); return; }
    const nid = lid("w");
    const walkway = setEnds({ id: nid, x1: 0, y1: 0, x2: 0, y2: 0, width: target?.layout?.walkways[0]?.width ?? 8 }, a, b);
    const rows = [newRow(nid, "left"), newRow(nid, "right")];
    if (target) {
      commit((d) => { const l = dockIn(d, target.key).layout!; l.walkways.push(walkway); l.rows.push(...rows); l.shape = "Custom"; });
      setSel({ dock: target.key, walk: nid, slips: [] });
    } else {
      const letter = nextLetter(cur.docks);
      const key = lid("d");
      commit((d) => {
        d.docks.push({ id: letter, key, name: `Dock ${letter}`, description: "", defaults: { ...DEFAULT_SIZE }, layout: { version: 2, walkways: [walkway], rows, numbering: defaultNumbering(letter), shape: "Custom" } });
      });
      setSel({ dock: key, walk: nid, slips: [] });
      toast(`Started Dock ${letter}`);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const dr = drag.current;
    drag.current = null;
    setReadout(null);
    setSnapMark(null);
    setDrawing(null);
    setBoxing(null);
    if (!dr || dr.kind === "pinch") return;
    if (dr.kind === "areaDraw") {
      const st = { x: Math.round(dr.start.x), y: Math.round(dr.start.y) };
      const r = dr.moved ? { x: Math.min(st.x, dr.cur.x), y: Math.min(st.y, dr.cur.y), w: Math.abs(dr.cur.x - st.x), h: Math.abs(dr.cur.y - st.y) } : null;
      // a click (or a tiny box) makes a box of a handy size around that spot
      const box = r && r.w >= 8 && r.h >= 6 ? r : { x: st.x - 35, y: st.y - 12, w: 70, h: 24 };
      addArea({ ...box, text: "Label", color: "gray" });
      setTool("select");
      return;
    }
    if (dr.kind === "areaSize") { if (dr.moved) force((n) => n + 1); return; }
    if (dr.kind === "draw") {
      if (dr.moved && dist(dr.start, dr.cur) >= 8) { finishDraw(dr.start, dr.cur, dr.startSnap, dr.snap); setTool("select"); }
      else if (!dr.moved) toast("Press and drag on the water to draw a walkway");
      return;
    }
    if (dr.moved) { force((n) => n + 1); return; }
    if (dr.kind === "end" || dr.kind === "turn") return;
    const c = dr.click;
    if (!edit) return;
    if (c?.area && !c.dock) setSel({ ...NONE, area: c.area });
    else if (!c?.dock) setSel(NONE);
    else if (sel.dock !== c.dock) setSel({ ...NONE, dock: c.dock });
    else if (c.slip) {
      const has = sel.slips.includes(c.slip);
      setSel({ dock: c.dock, walk: null, slips: c.shift ? (has ? sel.slips.filter((k) => k !== c.slip) : [...sel.slips, c.slip]) : [c.slip] });
    } else if (c.walk) setSel({ dock: c.dock, walk: c.walk, slips: [] });
    else setSel({ ...NONE, dock: c.dock });
    setConfirmDel(false);
  };

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k === "y") { e.preventDefault(); redo(); return; }
      if (mode === "edit" && !review && !sheet && mod) {
        if (k === "c") { e.preventDefault(); copy(); return; }
        if (k === "x") { e.preventDefault(); copy(); cutSelection(); return; }
        if (k === "v") { e.preventDefault(); paste(); return; }
        if (k === "d") { e.preventDefault(); duplicate(); return; }
        if (k === "a" && sel.dock) {
          e.preventDefault();
          const sh = shapeOf(sel.dock);
          if (sh) setSel({ dock: sel.dock, walk: null, slips: sh.slips.filter((p) => !sel.walk || p.row.walkwayId === sel.walk).map((p) => p.key) });
          return;
        }
      }
      if (!mod && (e.key === "?" || (k === "/" && e.shiftKey))) { setKeys((v) => !v); return; }
      if (e.key === "Escape") {
        if (keys) return setKeys(false);
        if (review) return setReview(null);
        if (sheet) return setSheet(false);
        if (plus) return setPlus(null);
        if (tool !== "select") return setTool("select");
        if (sel.slips.length || sel.walk) setSel({ ...NONE, dock: sel.dock }); else setSel(NONE);
        return;
      }
      if (mode !== "edit" || review || sheet || mod) return;
      if (k === "d") { setSheet(true); return; }
      if (k === "w") { setTool("draw"); return; }
      if (k === "t") { setTool("area"); return; }
      if (k === "v") { setTool("select"); return; }
      if (sel.area) {
        if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeArea(sel.area); return; }
        const st = e.shiftKey ? 10 : 1;
        const mv: Record<string, [number, number]> = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] };
        if (mv[e.key]) { e.preventDefault(); setArea(sel.area, (a) => { a.x += mv[e.key][0]; a.y += mv[e.key][1]; }); }
        return;
      }
      if (!sel.dock) return;
      const d = draftRef.current.docks.find((x) => x.key === sel.dock);
      if (!d) return;
      const l = d.layout!;
      const ww = sel.walk ? l.walkways.find((x) => x.id === sel.walk) : undefined;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (l.locked) return;
        if (sel.slips.length) hideSlips(d.key, sel.slips);
        else if (ww && !ww.locked && l.walkways.length > 1) removeWalkway(d.key, ww.id);
        else if (!ww) setConfirmDel(true);
        return;
      }
      if (l.locked || sel.slips.length || ww?.locked) return;
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const turn = k === "r" ? (e.shiftKey ? -15 : 15) : 0;
      if (!mv[e.key] && !turn) return;
      e.preventDefault();
      commit((x) => {
        const xl = dockIn(x, d.key).layout!;
        if (ww) {
          const [a, b] = ends(xl.walkways.find((y) => y.id === ww.id)!);
          if (mv[e.key]) { const dd = { x: mv[e.key][0], y: mv[e.key][1] }; reshape(x, d.key, ww.id, add(a, dd), add(b, dd)); }
          else { const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; reshape(x, d.key, ww.id, rot(a, c, turn), rot(b, c, turn)); }
        } else {
          const c = shapeOf(d.key)!.center;
          if (xl.label) xl.label = mv[e.key] ? { x: xl.label.x + mv[e.key][0], y: xl.label.y + mv[e.key][1] } : rot(xl.label, c, turn);
          xl.walkways = xl.walkways.map((y) => {
            const [a, b] = ends(y);
            if (mv[e.key]) { const dd = { x: mv[e.key][0], y: mv[e.key][1] }; return setEnds(y, add(a, dd), add(b, dd)); }
            return setEnds(y, rot(a, c, turn), rot(b, c, turn));
          });
        }
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ---------- publish ---------- */
  const stale = dirty && baseSig !== sig;
  const startPublish = () => { setMode("edit"); setTool("select"); setReview(planPublish(state, draft)); setSel(NONE); };
  const confirmPublish = () => {
    if (!review || stale) return;
    // check again against the data as it is right now: a boat or booking may have moved since the review opened
    const plan = planPublish(state, draft);
    const key = (p: PublishPlan) => JSON.stringify([p.blockers.map((b) => b.slip.id), p.duplicates, [...p.slipRenames], p.added.map((x) => x.id), p.removed.map((x) => x.id)]);
    if (key(plan) !== key(review)) { setReview(plan); toast("Something changed while you were reviewing. Check the updated list."); return; }
    if (plan.blockers.length || plan.duplicates.length) return;
    publishLayout(plan);
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing saved */ }
    toast("Layout published. The map now shows your new docks.");
    nav("/marina/map");
  };
  const discard = () => {
    const f = freshDraft(state.docks, state.slips, state.settings.areas);
    setBase(f); setBaseSig(sig); setDraft(f);
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing saved */ }
    setSel(NONE);
    setReview(null);
    toast("Changes discarded", { label: "Undo", run: undo });
  };
  // someone else published while this was open: start from theirs if nothing was changed here
  useEffect(() => {
    if (!dirty) { const f = freshDraft(state.docks, state.slips, state.settings.areas); setBase(f); setDraftRaw(f); setBaseSig(sig); past.current = []; future.current = []; }
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- render ---------- */
  const selShape = shapeOf(sel.dock);
  const selLocked = !!selShape?.layout.locked;
  const selWalk = sel.walk ? selShape?.layout.walkways.find((w) => w.id === sel.walk) : undefined;
  const hint = !edit ? "This is how staff will see it on the Marina Map"
    : tool === "draw" ? <><b>Drag on the water</b> to draw a walkway. Start or end on another walkway to join it. <b>Alt</b> turns off snapping</>
    : tool === "area" ? <><b>Drag a box</b> where the label goes, or click to drop one. Type its text on the right</>
    : selArea ? <><b>Drag</b> to move · drag a <b>corner</b> to resize · type the text on the right</>
    : !sel.dock ? <><b>Click a dock</b> to change it · <b>W</b> draws a walkway · <b>D</b> adds a dock · <b>T</b> adds a label</>
    : selLocked ? <>This dock is locked. Unlock it on the right to change it</>
    : sel.slips.length ? <><b>Shift-click</b> to pick more slips · <b>Delete</b> removes them</>
    : selWalk ? (selWalk.locked ? <>This walkway is locked</> : <><b>Drag</b> it to move · drag an <b>end</b> to stretch or turn · ends join other walkways</>)
    : <><b>Drag</b> to move · round handle <b>turns</b> the dock · click a walkway or slip to edit it</>;

  return (
    <div className="le">
      <header className="le-top">
        <button className="le-back" onClick={() => (window.history.state?.idx > 0 ? nav(-1) : nav("/settings/layout"))} aria-label="Back"><ArrowLeft /><span className="hide-sm">Back</span></button>
        <div className="le-title">
          <h1>Marina layout</h1>
          <span className={`le-chip ${stale ? "warn" : dirty ? "" : "live"}`} title={stale ? "Someone changed the layout after you started. Publishing will ask you to start again from theirs." : undefined}><span className="dot" />{stale ? "Layout changed elsewhere" : dirty ? "Draft, not published" : "Matches the map"}</span>
        </div>
        <span className="spacer" />
        <button className="icon-btn" onClick={undo} disabled={!past.current.length} title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 /></button>
        <button className="icon-btn hide-sm" onClick={redo} disabled={!future.current.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Redo2 /></button>
        <div className="seg le-mode">
          <button className={edit ? "on" : ""} onClick={() => setMode("edit")}>Edit</button>
          <button className={!edit ? "on" : ""} onClick={() => { setMode("preview"); setTool("select"); setSel(NONE); }}>Preview</button>
        </div>
        <button className="btn primary" disabled={!dirty} onClick={startPublish}>Publish</button>
      </header>

      <div className="le-body">
        <div className={`le-canvas ${tool !== "select" && edit ? "drawing" : ""}`} ref={canvasRef}>
          <svg
            ref={svgRef}
            viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            role="application"
            aria-label="Marina layout"
          >
            <rect x={view.x - 8000} y={view.y - 8000} width={view.w + 16000} height={view.h + 16000} fill="var(--le-water)" />
            {(draft.areas ?? []).map((a) => <AreaDrawing key={a.id} a={a} s={s} edit={edit} selected={edit && sel.area === a.id} dim={edit && (!!sel.dock || (!!sel.area && sel.area !== a.id))} />)}
            {shapes.map((sh) => {
              const key = (sh.dock as DraftDock).key;
              return (
                <DockDrawing
                  key={key}
                  sh={sh}
                  s={s}
                  ppf={ppf}
                  edit={edit}
                  live={state}
                  selected={edit && sel.dock === key}
                  dim={edit && !!sel.dock && sel.dock !== key}
                  sel={sel}
                />
              );
            })}
            {edit && selShape && !selLocked && !sel.slips.length && tool === "select" && <Handles sh={selShape} s={s} walk={sel.walk} />}
            {edit && selArea && tool === "select" && <AreaHandles a={selArea} s={s} />}
            {boxing && <rect x={boxing.x} y={boxing.y} width={boxing.w} height={boxing.h} rx={3} fill="rgba(255,255,255,.5)" stroke="var(--le-accent)" strokeWidth={1.6 * s} strokeDasharray={`${5 * s} ${4 * s}`} pointerEvents="none" />}
            {drawing && (
              <g pointerEvents="none">
                <line x1={drawing.a.x} y1={drawing.a.y} x2={drawing.b.x} y2={drawing.b.y} stroke="var(--le-dock)" strokeOpacity={0.55} strokeWidth={8} strokeLinecap="round" />
                <line x1={drawing.a.x} y1={drawing.a.y} x2={drawing.b.x} y2={drawing.b.y} stroke="var(--le-accent)" strokeWidth={1.6 * s} strokeDasharray={`${5 * s} ${4 * s}`} />
              </g>
            )}
            {snapMark && <circle cx={snapMark.x} cy={snapMark.y} r={6 * s} fill="none" stroke="#E0457B" strokeWidth={2 * s} pointerEvents="none" />}
          </svg>

          {edit && (
            <div className="le-rail">
              <button className={tool === "select" ? "on" : ""} onClick={() => setTool("select")} title="Select and move (V)" aria-label="Select"><MousePointer2 /></button>
              <button className={tool === "draw" ? "on" : ""} onClick={() => setTool(tool === "draw" ? "select" : "draw")} title="Draw a walkway (W)" aria-label="Draw a walkway"><PenLine /></button>
              <button className={tool === "area" ? "on" : ""} onClick={() => setTool(tool === "area" ? "select" : "area")} title="Add a label or area (T)" aria-label="Add a label"><Type /></button>
              <div className="sep" />
              <button onClick={() => setSheet(true)} title="Add a dock from a shape (D)" aria-label="Add a dock from a shape"><Shapes /></button>
              <div className="sep" />
              <button className={keys ? "on" : ""} onClick={() => setKeys(!keys)} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Keyboard /></button>
            </div>
          )}
          <div className="zoom-ctl le-zoom">
            <button onClick={() => zoomAt(0.7)} aria-label="Zoom in"><Plus /></button>
            <button onClick={() => zoomAt(1 / 0.7)} aria-label="Zoom out"><Minus /></button>
            <button onClick={fitAll} aria-label="Show whole marina"><Maximize /></button>
          </div>
          <ScaleBar ppf={ppf} />
          <div className="le-hint">{hint}</div>
          {keys && edit && <ShortcutsCard onClose={() => setKeys(false)} />}
          {readout && <div className="le-readout" style={{ left: readout.x, top: readout.y }}>{readout.text}</div>}
          {plus && <PlusMenu at={plus} onPick={(k) => addBranch(plus.key, plus.walk, plus.end, k)} onClose={() => setPlus(null)} />}
        </div>

        <aside className="le-insp" aria-label="Details">
          <div className="le-insp-in">
            {review ? (
              <Review plan={review} stale={stale} onBack={() => setReview(null)} onPublish={confirmPublish} onDiscard={discard} />
            ) : edit && selArea ? (
              <AreaPanel a={selArea} isNew={newArea === selArea.id} commit={commit} onRemove={() => removeArea(selArea.id)} onDuplicate={() => insertAreaCopy(selArea)} onDone={() => setSel(NONE)} />
            ) : !edit ? (
              <PreviewPanel shapes={shapes} live={state.slips} onEdit={() => setMode("edit")} />
            ) : !selShape ? (
              <MarinaPanel
                shapes={shapes}
                areas={draft.areas ?? []}
                onPickArea={(id) => setSel({ ...NONE, area: id })}
                onAddArea={() => setTool("area")}
                dirty={dirty}
                onPick={(k) => { setSel({ ...NONE, dock: k }); const sh = shapeOf(k); if (sh) fitBox(sh.bbox, 80); }}
                onAdd={() => setSheet(true)}
                onDraw={() => setTool("draw")}
                onDiscard={discard}
              />
            ) : sel.slips.length ? (
              <SlipPanel sh={selShape} keys={sel.slips} draft={draft} commit={commit} ensureSlip={ensureSlip} go={setSel} onRemove={hideSlips} />
            ) : selWalk ? (
              <WalkPanel sh={selShape} walkId={selWalk.id} commit={commit} ensureSlip={ensureSlip} go={setSel} reshape={reshape} onBranch={addBranch} onRemove={removeWalkway} />
            ) : (
              <DockPanel
                sh={selShape}
                docks={draft.docks}
                commit={commit}
                go={setSel}
                confirmDel={confirmDel}
                setConfirmDel={setConfirmDel}
                onDuplicate={duplicateDock}
                onDelete={deleteDock}
                onDraw={() => setTool("draw")}
                live={state}
              />
            )}
          </div>
        </aside>
      </div>

      {sheet && <TemplateSheet letter={nextLetter(draft.docks)} onPick={addDock} onClose={() => setSheet(false)} />}
    </div>
  );
}

/* ================================================================== */
/* Canvas pieces                                                       */
/* ================================================================== */

const STATUS_FILL: Record<string, string> = { occupied: "#4A7FEF", vacant: "#6FD09A", reserved: "#F5D46E", maintenance: "#D9534F" };

function readable(a: number) {
  let x = ((a % 360) + 360) % 360;
  if (x > 90 && x <= 270) x -= 180;
  return x;
}

function DockDrawing({ sh, s, ppf, edit, selected, dim, sel, live }: { sh: DockShape; s: number; ppf: number; edit: boolean; selected: boolean; dim: boolean; sel: Sel; live: ReturnType<typeof useStore>["state"] }) {
  const key = (sh.dock as DraftDock).key;
  const liveIds = useMemo(() => new Map(live.slips.map((x) => [x.id, x])), [live.slips]);
  const locked = !!sh.layout.locked;
  return (
    <g data-dock={key} opacity={dim ? 0.55 : 1} className={edit ? `le-dock ${locked ? "locked" : ""}` : ""}>
      {selected && !sel.walk && sh.walkways.map((f) => (
        <line key={`h${f.walkway.id}`} x1={f.p0.x} y1={f.p0.y} x2={f.p1.x} y2={f.p1.y} stroke="var(--le-accent)" strokeOpacity={0.35} strokeWidth={f.width + 8 * s} strokeLinecap="round" pointerEvents="none" />
      ))}
      {sh.walkways.map((f) => {
        const on = selected && sel.walk === f.walkway.id;
        return (
          <g key={f.walkway.id} data-walk={f.walkway.id} className="le-walk">
            {on && <line x1={f.p0.x} y1={f.p0.y} x2={f.p1.x} y2={f.p1.y} stroke="var(--le-accent)" strokeWidth={f.width + 6 * s} strokeLinecap="round" />}
            <line x1={f.p0.x} y1={f.p0.y} x2={f.p1.x} y2={f.p1.y} stroke="var(--le-dock)" strokeWidth={f.width} strokeLinecap="round" />
          </g>
        );
      })}
      {sh.walkways.map((f) => {
        const name = f.walkway.name?.trim();
        if (!name || f.length * ppf < name.length * 7 + 30) return null;
        const c = mid(f);
        return <text key={`n${f.walkway.id}`} className="le-lbl le-walk-name" fontSize={Math.min(f.width * 0.62, 11 * s)} fill="#fff" transform={`translate(${c.x} ${c.y}) rotate(${readable(f.angle)})`}>{name}</text>;
      })}
      {selected && sh.walkways.filter((f) => f.walkway.locked).map((f) => {
        const c = mid(f), r = Math.max(4 * s, 5);
        return <g key={`l${f.walkway.id}`} pointerEvents="none"><circle cx={c.x} cy={c.y} r={r} fill="var(--ink)" /><g transform={`translate(${c.x - r * 0.6} ${c.y - r * 0.6}) scale(${(r * 1.2) / 24})`}><Lock color="#fff" strokeWidth={2.6} /></g></g>;
      })}
      {sh.slips.map((p) => {
        const on = selected && sel.slips.includes(p.key);
        const liveSlip = p.slip ? liveIds.get(p.slip.id) : undefined;
        const status = liveSlip ? liveStatus(live, liveSlip) : "vacant";
        const fill = edit ? "var(--le-tile)" : STATUS_FILL[status];
        const ink = edit ? "var(--ink)" : status === "vacant" || status === "reserved" ? "#1F2A24" : "#fff";
        const across = p.L < p.W * 1.4;
        const fs = Math.min(p.W * 0.42, (across ? p.W : p.L) / Math.max(3, p.label.length) * 1.5, 6.5);
        const isNew = !p.slip || p.slip.id.startsWith("new:");
        const custom = !!p.slip && differs(p.slip, dockDefaults(sh.dock));
        return (
          <g key={p.key} data-slip={p.key} className="le-slip">
            <rect x={-p.L / 2} y={-p.W / 2} width={p.L} height={p.W} rx={2.4} fill={on ? "var(--le-tile-on)" : fill}
              stroke={edit ? (on ? "var(--ink)" : isNew ? "var(--le-accent)" : "var(--le-tile-line)") : "none"}
              strokeWidth={edit ? (on ? 2.4 * s : 1 * s) : 0} strokeDasharray={edit && isNew && !on ? `${3 * s} ${2 * s}` : undefined}
              transform={`translate(${p.c.x} ${p.c.y}) rotate(${p.angle})`} />
            {p.bow && <path d={bowMark(p.L, p.W, p.bow)} fill={ink} opacity={0.35} transform={`translate(${p.c.x} ${p.c.y}) rotate(${p.angle})`} pointerEvents="none" />}
            {edit && custom && <circle cx={p.c.x + Math.cos(p.angle * DEG) * (p.L / 2 - 3)} cy={p.c.y + Math.sin(p.angle * DEG) * (p.L / 2 - 3)} r={1.4} fill="var(--le-accent)" pointerEvents="none" />}
            <text className="le-lbl" fontSize={fs} fill={ink} transform={`translate(${p.c.x} ${p.c.y}) rotate(${readable(across ? p.angle + 90 : p.angle)})`}>{p.label}</text>
          </g>
        );
      })}
      <g className="le-badge" data-badge={key}>
        <rect x={sh.badge.x - 8} y={sh.badge.y - 7} width={16} height={14} rx={4} fill="var(--ink)" />
        <text className="le-lbl" x={sh.badge.x} y={sh.badge.y + 0.3} fontSize={sh.dock.id.length > 1 ? 6.5 : 8} fill="#fff">{sh.dock.id}</text>
        {locked && edit && (
          <g pointerEvents="none">
            <circle cx={sh.badge.x + 8} cy={sh.badge.y - 7} r={4.6} fill="#fff" stroke="var(--ink)" strokeWidth={0.8} />
            <g transform={`translate(${sh.badge.x + 5.2} ${sh.badge.y - 9.8}) scale(${5.6 / 24})`}><Lock color="var(--ink)" strokeWidth={3} /></g>
          </g>
        )}
      </g>
    </g>
  );
}

function AreaText({ a, max }: { a: MapArea; max: number }) {
  const c = AREA_COLORS[a.color ?? "gray"];
  const lines = (a.text || " ").split("\n");
  const fs = areaFont(a.text || " ", a.w, a.h, max);
  return (
    <text x={a.x + a.w / 2} y={a.y + a.h / 2 - ((lines.length - 1) * fs * 1.2) / 2} fontSize={fs} fill={c.ink} textAnchor="middle" dominantBaseline="central" fontWeight={600} pointerEvents="none">
      {lines.map((l, i) => <tspan key={i} x={a.x + a.w / 2} dy={i ? fs * 1.2 : 0}>{l}</tspan>)}
    </text>
  );
}

function AreaDrawing({ a, s, edit, selected, dim }: { a: MapArea; s: number; edit: boolean; selected: boolean; dim: boolean }) {
  const c = AREA_COLORS[a.color ?? "gray"];
  return (
    <g data-area={a.id} className={edit ? "le-area" : ""} opacity={dim ? 0.6 : 1}>
      <rect x={a.x} y={a.y} width={a.w} height={a.h} rx={4} fill={c.fill} stroke={selected ? "var(--ink)" : c.line} strokeWidth={(selected ? 2 : 1.2) * s} strokeDasharray={selected ? undefined : `${5 * s} ${3.5 * s}`} />
      <AreaText a={a} max={13} />
    </g>
  );
}

function AreaHandles({ a, s }: { a: MapArea; s: number }) {
  const r = 5 * s;
  const pts: [string, number, number][] = [["nw", a.x, a.y], ["ne", a.x + a.w, a.y], ["sw", a.x, a.y + a.h], ["se", a.x + a.w, a.y + a.h]];
  return (
    <g>
      {pts.map(([k, x, y]) => <rect key={k} data-corner={k} className={`le-h-corner ${k}`} x={x - r} y={y - r} width={r * 2} height={r * 2} rx={1.5 * s} fill="#fff" stroke="var(--ink)" strokeWidth={1.6 * s} />)}
    </g>
  );
}

function liveStatus(state: ReturnType<typeof useStore>["state"], sl: Slip): string {
  if (sl.maintenance) return "maintenance";
  if (sl.statusOverride) return sl.statusOverride;
  if (state.boats.some((b) => b.slipId === sl.id) || state.reservations.some((r) => r.slipId === sl.id && r.status === "Checked in")) return "occupied";
  return "vacant";
}

/** is anything else attached at this point? */
function endIsFree(sh: DockShape, f: WalkGeom, p: Pt) {
  return !sh.walkways.some((o) => o !== f && closestOnSegment(p, o.p0, o.p1).d < 1);
}

function Handles({ sh, s, walk }: { sh: DockShape; s: number; walk: string | null }) {
  const sel = walk ? sh.walkways.find((f) => f.walkway.id === walk) : undefined;
  if (sel) {
    if (sel.walkway.locked) return null;
    const r = 8 * s;
    return (
      <g>
        {([1, 2] as const).map((end) => {
          const p = end === 1 ? sel.p0 : sel.p1;
          const out = end === 1 ? mul(sel.dir, -1) : sel.dir;
          const free = endIsFree(sh, sel, p);
          const pp = add(p, mul(out, sel.width / 2 + 22 * s));
          return (
            <g key={end}>
              <g data-end={`${sel.walkway.id}:${end}`} className="le-h-end">
                <circle cx={p.x} cy={p.y} r={r} fill="#fff" stroke="var(--ink)" strokeWidth={2 * s} />
                <text className="le-lbl" x={p.x} y={p.y + 0.2 * s} fontSize={9 * s} fill="var(--ink)">{end}</text>
              </g>
              {free && (end === 2 || !endIsFree(sh, sel, sel.p1)) && (
                <g data-plus={`${sel.walkway.id}:${end}`} className="le-plus">
                  <circle cx={pp.x} cy={pp.y} r={9 * s} fill="var(--ink)" />
                  <path d={`M${pp.x - 3.5 * s} ${pp.y}h${7 * s}M${pp.x} ${pp.y - 3.5 * s}v${7 * s}`} stroke="#fff" strokeWidth={1.8 * s} strokeLinecap="round" />
                </g>
              )}
            </g>
          );
        })}
      </g>
    );
  }
  const top = { x: sh.center.x, y: sh.bbox.y - 26 * s };
  return (
    <g>
      <line x1={sh.center.x} y1={sh.bbox.y} x2={top.x} y2={top.y} stroke="var(--le-accent)" strokeWidth={1.5 * s} pointerEvents="none" />
      <g data-turn="1" className="le-h-turn">
        <circle cx={top.x} cy={top.y} r={10 * s} fill="#fff" stroke="var(--le-accent)" strokeWidth={2 * s} />
        <g transform={`translate(${top.x - 6 * s} ${top.y - 6 * s}) scale(${0.5 * s})`} pointerEvents="none"><RotateCw color="var(--le-accent-ink)" strokeWidth={2.6} /></g>
      </g>
      {sh.walkways.filter((f) => !f.walkway.locked).map((f) => ([1, 2] as const).map((end) => {
        const p = end === 1 ? f.p0 : f.p1;
        return <circle key={`${f.walkway.id}${end}`} data-end={`${f.walkway.id}:${end}`} className="le-h-end" cx={p.x} cy={p.y} r={5 * s} fill="#fff" stroke="var(--ink)" strokeWidth={1.6 * s} />;
      }))}
    </g>
  );
}

function ScaleBar({ ppf }: { ppf: number }) {
  const ft = [5, 10, 25, 50, 100, 200, 500, 1000].find((o) => o * ppf >= 70) ?? 1000;
  return <div className="le-scale"><div className="bar" style={{ width: ft * ppf }} /><span>{ft} ft</span></div>;
}

type BranchKind = "left" | "straight" | "right" | "tee";
const BRANCHES: { k: BranchKind; label: string; d: string }[] = [
  { k: "left", label: "Turn left", d: "M15 22V10H5" },
  { k: "straight", label: "Straight", d: "M15 22V4" },
  { k: "right", label: "Turn right", d: "M15 22V10h10" },
  { k: "tee", label: "T-head", d: "M15 22V10M5 10h20" },
];
function BranchButtons({ onPick }: { onPick: (k: BranchKind) => void }) {
  return (
    <div className="le-branch">
      {BRANCHES.map((b) => (
        <button key={b.k} onClick={() => onPick(b.k)}>
          <svg viewBox="0 0 30 26" aria-hidden><path d={b.d} fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" /></svg>
          {b.label}
        </button>
      ))}
    </div>
  );
}

function PlusMenu({ at, onPick, onClose }: { at: { x: number; y: number }; onPick: (k: BranchKind) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: at.x - 130, top: at.y + 16 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.min(window.innerWidth - r.width - 12, Math.max(12, at.x - r.width / 2)), top: Math.min(window.innerHeight - r.height - 12, at.y + 16) });
    const out = (e: PointerEvent) => { if (!el.contains(e.target as Node)) onClose(); };
    setTimeout(() => window.addEventListener("pointerdown", out), 0);
    return () => window.removeEventListener("pointerdown", out);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="le-pop" ref={ref} style={{ left: pos.left, top: pos.top }}>
      <b>Continue from this end</b>
      <BranchButtons onPick={onPick} />
    </div>
  );
}

/* ================================================================== */
/* Side panels                                                         */
/* ================================================================== */

type Commit = (fn: (d: Draft) => void) => void;

/** set while a number field reports a keystroke, so the edit joins that field's undo step */
const liveEdit: { group: string | null } = { group: null };
let liveSeq = 0;
let defToast = 0;
type Go = (s: Sel) => void;

function Crumbs({ sh, walk, slip, go }: { sh: DockShape; walk?: { id: string; name: string }; slip?: string; go: Go }) {
  const key = (sh.dock as DraftDock).key;
  return (
    <div className="le-crumbs">
      <button onClick={() => go(NONE)}>Marina</button><ChevronRight />
      {walk || slip ? <button onClick={() => go({ ...NONE, dock: key })}>{sh.dock.name}</button> : <span>{sh.dock.name}</span>}
      {walk && <><ChevronRight />{slip ? <button onClick={() => go({ dock: key, walk: walk.id, slips: [] })}>{walk.name}</button> : <span>{walk.name}</span>}</>}
      {slip && <><ChevronRight /><span>{slip}</span></>}
    </div>
  );
}

function Num({ id, label, value, onChange, unit = "ft", min = 0, max = 2000, step = 1, disabled, placeholder, after }: {
  id: string; label: ReactNode; value: number | null; onChange: (v: number) => void; unit?: string; min?: number; max?: number; step?: number; disabled?: boolean; placeholder?: string; after?: ReactNode;
}) {
  const shown = value == null ? "" : String(Math.round(value * 10) / 10);
  const [v, setV] = useState(shown);
  const editing = useRef<string | null>(null);
  useEffect(() => { if (!editing.current) setV(shown); }, [shown]);
  const send = (n: number) => {
    liveEdit.group = editing.current;
    try { onChange(n); } finally { liveEdit.group = null; }
  };
  // changes show on the map as you type; values out of range wait until you leave the field
  const type = (s: string) => {
    setV(s);
    if (!editing.current) editing.current = `${id}#${++liveSeq}`;
    const n = Number(s);
    if (s.trim() === "" || !isFinite(n) || n < min || n > max) return;
    if (n !== value) send(n);
  };
  const done = () => {
    const n = Number(v);
    if (v.trim() !== "" && isFinite(n)) {
      const c = Math.min(max, Math.max(min, n));
      if (c !== value) send(c);
    }
    editing.current = null;
    setV(shown);
  };
  return (
    <div className="le-row">
      <label htmlFor={id}>{label}</label>
      {after}
      <div className={`le-unit ${disabled ? "off" : ""}`}>
        <input id={id} type="number" inputMode="decimal" value={v} min={min} max={max} step={step} disabled={disabled} placeholder={placeholder}
          onChange={(e) => type(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        <span>{unit}</span>
      </div>
    </div>
  );
}

function Text({ id, label, value, placeholder, onChange, disabled, maxLength = 40 }: { id: string; label: string; value: string; placeholder?: string; onChange: (v: string) => void; disabled?: boolean; maxLength?: number }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <div className="le-row">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="le-text" value={v} placeholder={placeholder} disabled={disabled} maxLength={maxLength}
        onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onChange(v.trim()); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </div>
  );
}

function Section({ title, children, aside }: { title?: string; children: ReactNode; aside?: ReactNode }) {
  return <div className="le-sec">{title && <div className="le-sec-h"><h3>{title}</h3>{aside}</div>}{children}</div>;
}

function LockToggle({ locked, onChange, what }: { locked: boolean; onChange: (b: boolean) => void; what: string }) {
  return (
    <button className={`le-lock ${locked ? "on" : ""}`} onClick={() => onChange(!locked)} title={locked ? `Unlock this ${what}` : `Lock this ${what} so it can't be moved by accident`}>
      {locked ? <Lock /> : <Unlock />}{locked ? "Locked" : "Lock"}
    </button>
  );
}

const walkLabel = (ws: Walkway[], id: string) => {
  const i = ws.findIndex((w) => w.id === id);
  const w = ws[i];
  return w?.name?.trim() || (i === 0 ? "Main walkway" : `Walkway ${i + 1}`);
};

function sizeRange(sh: DockShape) {
  const lens = sh.slips.map((p) => p.L);
  if (!lens.length) return "no slips yet";
  const a = Math.min(...lens), b = Math.max(...lens);
  return a === b ? `${a} ft slips` : `${a}–${b} ft slips`;
}

function AreaPanel({ a, isNew, commit, onRemove, onDuplicate, onDone }: { a: MapArea; isNew: boolean; commit: Commit; onRemove: () => void; onDuplicate: () => void; onDone: () => void }) {
  const set = (fn: (x: MapArea) => void) => commit((d) => { const x = (d.areas ?? []).find((y) => y.id === a.id); if (x) fn(x); });
  const [text, setText] = useState(a.text);
  const typing = useRef<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!typing.current) setText(a.text); }, [a.text]);
  useEffect(() => { typing.current = null; if (isNew && ref.current) { ref.current.focus(); ref.current.select(); } }, [a.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const type = (v: string) => {
    setText(v);
    if (!typing.current) typing.current = `area-text#${++liveSeq}`;
    liveEdit.group = typing.current;
    try { set((x) => { x.text = v; }); } finally { liveEdit.group = null; }
  };
  return (
    <>
      <div className="le-crumbs"><button onClick={onDone}>Marina</button><ChevronRight /><span>Label</span></div>
      <div className="le-head">
        <span className="le-badge-walk"><Type size={14} /></span>
        <div className="grow"><h2>{a.text.split("\n")[0] || "Label"}</h2><div className="sub">{a.w} × {a.h} ft · shown on the Marina Map</div></div>
      </div>
      <Section>
        <div className="le-row col">
          <label htmlFor="le-a-text">Text</label>
          <textarea id="le-a-text" ref={ref} className="le-text" rows={2} maxLength={80} value={text} placeholder="Fuel dock, Pump-out, Office…"
            onChange={(e) => type(e.target.value)} onBlur={() => { typing.current = null; if (!text.trim()) set((x) => { x.text = "Label"; }); }} />
        </div>
        <div className="le-row">
          <label>Colour</label>
          <div className="le-swatches">
            {(Object.keys(AREA_COLORS) as NonNullable<MapArea["color"]>[]).map((k) => (
              <button key={k} className={(a.color ?? "gray") === k ? "on" : ""} style={{ background: AREA_COLORS[k].fill, borderColor: AREA_COLORS[k].line }} title={AREA_COLORS[k].name} aria-label={AREA_COLORS[k].name} onClick={() => set((x) => { x.color = k; })} />
            ))}
          </div>
        </div>
        <Num id="le-a-w" label="Width" value={a.w} min={8} max={2000} onChange={(v) => set((x) => { x.w = v; })} />
        <Num id="le-a-h" label="Height" value={a.h} min={6} max={2000} onChange={(v) => set((x) => { x.h = v; })} />
        <div className="le-fine">Drag the box to move it and its corners to resize it. Press Enter in the text for a second line.</div>
      </Section>
      <div className="row">
        <button className="btn sm" onClick={onDuplicate}><Copy />Duplicate</button>
        <button className="btn sm danger" onClick={onRemove}><Trash2 />Remove label</button>
      </div>
    </>
  );
}

function MarinaPanel({ shapes, areas, onPickArea, onAddArea, dirty, onPick, onAdd, onDraw, onDiscard }: {
  shapes: DockShape[]; areas: MapArea[]; onPickArea: (id: string) => void; onAddArea: () => void; dirty: boolean; onPick: (k: string) => void; onAdd: () => void; onDraw: () => void; onDiscard: () => void;
}) {
  const [sure, setSure] = useState(false);
  const total = shapes.reduce((t, sh) => t + sh.slips.length, 0);
  const feet = Math.round(shapes.reduce((t, sh) => t + sh.walkways.reduce((u, w) => u + w.length, 0), 0));
  return (
    <>
      <div className="le-head"><div><h2>Your marina</h2><div className="sub">Shape the docks the way they sit on the water</div></div></div>
      <div className="le-stats">
        <div><b>{shapes.length}</b><span>Docks</span></div>
        <div><b>{total}</b><span>Slips</span></div>
        <div><b>{feet.toLocaleString()}</b><span>ft of dock</span></div>
      </div>
      <Section title="Docks">
        {shapes.length > 0 && (
          <div className="le-list">
            {shapes.map((sh) => (
              <button key={(sh.dock as DraftDock).key} onClick={() => onPick((sh.dock as DraftDock).key)}>
                <span className="mini">{sh.dock.id}</span>
                <span className="t"><b>{sh.dock.name}</b><span>{sh.layout.walkways.length} walkway{sh.layout.walkways.length === 1 ? "" : "s"} · {sh.slips.length} slips</span></span>
                {sh.layout.locked && <Lock className="chev" />}
                <ChevronRight className="chev" />
              </button>
            ))}
          </div>
        )}
        <div className="row">
          <button className="btn" onClick={onAdd}><Shapes />Start from a shape</button>
          <button className="btn" onClick={onDraw}><PenLine />Draw a walkway</button>
        </div>
      </Section>
      <Section title="Labels and areas">
        {areas.length > 0 && (
          <div className="le-list">
            {areas.map((a) => (
              <button key={a.id} onClick={() => onPickArea(a.id)}>
                <span className="mini" style={{ background: AREA_COLORS[a.color ?? "gray"].fill, color: AREA_COLORS[a.color ?? "gray"].ink, border: `1px dashed ${AREA_COLORS[a.color ?? "gray"].line}` }}><Type size={13} /></span>
                <span className="t"><b>{a.text.split("\n")[0] || "Label"}</b><span>{a.w} × {a.h} ft</span></span>
                <ChevronRight className="chev" />
              </button>
            ))}
          </div>
        )}
        <div className="row"><button className="btn" onClick={onAddArea}><Type />Add a label</button></div>
        {!areas.length && <div className="le-fine">Mark things like the fuel dock, pump-out or office with a box and some text.</div>}
      </Section>
      <Section title="How it works">
        <ol className="le-tips">
          <li><b>Draw walkways</b> on the water, or start from a shape. A walkway drawn from another one joins its dock.</li>
          <li>Click a dock to move or turn it. Click again on a walkway to stretch it, turn it or move it on its own. Ends snap onto other walkways where they meet.</li>
          <li>Each side of a walkway holds bow-in slips or side-tie berths, where boats lie alongside. Click a walkway to choose.</li>
          <li>Press <b>T</b> or the text button to mark the fuel dock, pump-out or office with a label.</li>
          <li>Press <b>Publish</b> when it looks right. Until then, everyone keeps seeing the current map.</li>
        </ol>
      </Section>
      {dirty && (
        sure ? (
          <div className="le-confirm">
            <b>Discard all unpublished changes?</b>
            <span>The layout goes back to what's on the map now.</span>
            <div className="row"><button className="btn sm danger-solid" onClick={onDiscard}>Discard changes</button><button className="btn sm" onClick={() => setSure(false)}>Keep editing</button></div>
          </div>
        ) : <button className="btn ghost le-discard" onClick={() => setSure(true)}>Discard changes</button>
      )}
    </>
  );
}

const SCHEMES: { k: SlipNumbering["scheme"]; label: string; tip: string }[] = [
  { k: "alternate", label: "Zigzag", tip: "1 on one side, 2 across from it, 3 next to 1…" },
  { k: "downAndBack", label: "Down and back", tip: "Out along one side, back along the other" },
  { k: "sequential", label: "Side by side", tip: "All of one side, then all of the other" },
];

function DockPanel({ sh, docks, commit, go, confirmDel, setConfirmDel, onDuplicate, onDelete, onDraw, live }: {
  sh: DockShape; docks: DraftDock[]; commit: Commit; go: Go; confirmDel: boolean; setConfirmDel: (b: boolean) => void;
  onDuplicate: (k: string) => void; onDelete: (k: string) => void; onDraw: () => void; live: ReturnType<typeof useStore>["state"];
}) {
  const { toast } = useStore();
  const d = sh.dock as DraftDock;
  const l = sh.layout;
  const nb = l.numbering;
  const def = dockDefaults(d);
  const locked = !!l.locked;
  const [name, setName] = useState(d.name);
  const [letter, setLetter] = useState(d.id);
  useEffect(() => { setName(d.name); setLetter(d.id); }, [d.key, d.name, d.id]);
  const taken = docks.some((x) => x.key !== d.key && x.id === letter.trim().toUpperCase());
  const set = (fn: (x: DraftDock) => void) => commit((dr) => fn(dr.docks.find((x) => x.key === d.key)!));
  const setNb = (o: Partial<SlipNumbering>) => set((x) => { x.layout!.numbering = { ...x.layout!.numbering, ...o }; });
  /** a new default: slips that had the old default follow it, slips with a size of their own keep theirs */
  const setDef = (k: keyof SlipSize, v: number) => {
    const field = k === "beam" ? "width" : k;
    let moved = 0, kept = 0;
    commit((dr) => {
      const x = dr.docks.find((y) => y.key === d.key)!;
      const old = dockDefaults(x)[k];
      x.defaults = { ...dockDefaults(x), [k]: v };
      for (const p of sh.slips) {
        const rec = dr.slips.find((y) => y.rowId === p.row.id && y.index === p.index);
        if (!rec) continue;
        if (rec[field] === old) { rec[field] = v; moved++; } else kept++;
      }
    });
    clearTimeout(defToast);
    if (kept) defToast = window.setTimeout(() => toast(`${moved} slip${moved === 1 ? "" : "s"} updated. ${kept} with a size of ${kept === 1 ? "its" : "their"} own kept ${kept === 1 ? "it" : "them"}.`), 800);
  };
  const applyAll = () => commit((dr) => {
    for (const p of sh.slips) {
      const rec = dr.slips.find((y) => y.rowId === p.row.id && y.index === p.index);
      if (rec) { rec.length = def.length; rec.width = def.beam; rec.depth = def.depth; }
    }
  });
  const busy = sh.slips.filter((p) => p.slip && liveUse(live, p.slip.id)).length;
  const custom = sh.slips.filter((p) => p.slip && differs(p.slip, def)).length;
  const sample = [0, 1, 2].map((i) => slipLabel(nb, nb.start + i)).join(", ");
  const move = (i: number, j: number) => set((x) => { const w = x.layout!.walkways; [w[i], w[j]] = [w[j], w[i]]; });
  return (
    <>
      <Crumbs sh={sh} go={go} />
      <div className="le-head">
        <input className="le-letter" aria-label="Dock letter" maxLength={3} value={letter}
          onChange={(e) => setLetter(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          onBlur={() => {
            const v = letter.trim();
            if (!v || taken) return setLetter(d.id);
            if (v !== d.id) set((x) => { if (x.name === `Dock ${x.id}`) x.name = `Dock ${v}`; if (x.layout!.numbering.prefix === x.id) x.layout!.numbering.prefix = v; x.id = v; });
          }} />
        <div className="grow">
          <input className="le-name" aria-label="Dock name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { const v = name.trim(); if (!v) return setName(d.name); if (v !== d.name) set((x) => { x.name = v; }); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
          <div className="sub">{sh.slips.length} slips · {sizeRange(sh)}</div>
        </div>
        <LockToggle locked={locked} what="dock" onChange={(b) => set((x) => { x.layout!.locked = b || undefined; })} />
      </div>
      {l.label && !locked && <button className="le-link" style={{ alignSelf: "flex-start" }} onClick={() => set((x) => { x.layout!.label = undefined; })}>Put the dock letter back at the start of the dock</button>}
      {taken && <div className="le-note warn">There's already a dock {letter}. Pick another letter.</div>}
      {locked && <div className="le-note">Locked: the dock can't be moved, turned or reshaped until you unlock it. You can still change names, numbering and slip sizes.</div>}

      <Section title="Slip size defaults" aside={custom ? <span className="le-tag" title="Slips with a size of their own">{custom} slip{custom === 1 ? "" : "s"} differ</span> : undefined}>
        <Num id="le-def-len" label="Max boat length" value={def.length} min={8} max={300} onChange={(v) => setDef("length", v)} />
        <Num id="le-def-beam" label="Max boat beam" value={def.beam} min={3} max={90} onChange={(v) => setDef("beam", v)} />
        <Num id="le-def-depth" label="Water depth" value={def.depth} min={1} max={80} step={0.5} onChange={(v) => setDef("depth", v)} />
        <div className="le-fine">
          New slips on this dock start with these sizes, and slips still on the old default follow a change. A slip given its own size keeps it.
          {custom > 0 && <> <button className="le-link" onClick={applyAll}>Give all {sh.slips.length} slips these sizes</button></>}
        </div>
      </Section>

      <Section title="Slip numbers">
        <div className="seg le-seg3">
          {SCHEMES.map((x) => <button key={x.k} className={nb.scheme === x.k ? "on" : ""} title={x.tip} onClick={() => setNb({ scheme: x.k })}>{x.label}</button>)}
        </div>
        <div className="le-row">
          <label>First slip on the</label>
          <div className="le-chips sm">
            {(["left", "right"] as const).map((sd) => <button key={sd} className={(nb.startSide ?? "right") === sd ? "on" : ""} onClick={() => setNb({ startSide: sd })}>{sd === "left" ? "Left" : "Right"}</button>)}
          </div>
        </div>
        <Text id="le-nb-prefix" label="Prefix" value={nb.prefix} placeholder="none" maxLength={8} onChange={(v) => setNb({ prefix: v })} />
        <div className="le-row">
          <label>Between prefix and number</label>
          <div className="le-chips sm">
            {([["-", "A-1"], ["", "A1"], [" ", "A 1"], [".", "A.1"]] as const).map(([sep, lbl]) => <button key={lbl} className={nb.separator === sep ? "on" : ""} onClick={() => setNb({ separator: sep })}>{lbl}</button>)}
          </div>
        </div>
        <Num id="le-nb-start" label="First number" unit="" value={nb.start} min={0} max={9999} onChange={(v) => setNb({ start: Math.round(v) })} />
        <div className="le-row">
          <label>Digits</label>
          <div className="le-chips sm">
            {[1, 2, 3].map((n) => <button key={n} className={nb.digits === n ? "on" : ""} onClick={() => setNb({ digits: n })}>{padNumber(7, n)}</button>)}
          </div>
        </div>
        <div className="le-fine">Numbers run walkway by walkway in the order below, each from its end 1 (left and right as you walk from end 1). Starts {sample}…</div>
      </Section>

      <Section title="Walkways" aside={!locked ? <button className="le-link" onClick={onDraw}>Draw another</button> : undefined}>
        <div className="le-list">
          {l.walkways.map((w, i) => {
            const n = sh.slips.filter((p) => p.row.walkwayId === w.id).length;
            return (
              <div key={w.id} className="le-li">
                <button className="le-li-main" onClick={() => go({ dock: d.key, walk: w.id, slips: [] })}>
                  <span className="mini wk">{i + 1}</span>
                  <span className="t"><b>{walkLabel(l.walkways, w.id)}</b><span>{Math.round(walkGeom(w).length)} ft · {n} slip{n === 1 ? "" : "s"}</span></span>
                  {w.locked && <Lock className="chev" />}
                </button>
                <div className="ord">
                  <button aria-label="Number earlier" disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp /></button>
                  <button aria-label="Number later" disabled={i === l.walkways.length - 1} onClick={() => move(i, i + 1)}><ArrowDown /></button>
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      {confirmDel ? (
        <div className="le-confirm">
          <b>Delete {d.name} and its {sh.slips.length} slips?</b>
          <span>{busy ? `${busy} of its slips have a boat or a booking. You'll need to move them before you can publish.` : "You can undo this until you publish."}</span>
          <div className="row"><button className="btn sm danger-solid" onClick={() => onDelete(d.key)}>Delete dock</button><button className="btn sm" onClick={() => setConfirmDel(false)}>Keep it</button></div>
        </div>
      ) : (
        <div className="row">
          <button className="btn sm" onClick={() => onDuplicate(d.key)}><Copy />Duplicate</button>
          <button className="btn sm danger" disabled={locked} onClick={() => setConfirmDel(true)}><Trash2 />Delete dock</button>
        </div>
      )}
    </>
  );
}

const padNumber = (n: number, digits: number) => String(n).padStart(digits, "0");

function liveUse(state: ReturnType<typeof useStore>["state"], id: string) {
  return state.boats.some((b) => b.slipId === id) || state.reservations.some((r) => r.slipId === id && ["Pending", "Confirmed", "Checked in"].includes(r.status));
}

const sameNum = (vals: number[]) => (vals.length && vals.every((v) => v === vals[0]) ? vals[0] : null);

function WalkPanel({ sh, walkId, commit, ensureSlip, go, reshape, onBranch, onRemove }: {
  sh: DockShape; walkId: string; commit: Commit; go: Go; ensureSlip: (d: Draft, key: string, rowId: string, index: number) => Slip;
  reshape: (d: Draft, key: string, wid: string, a: Pt, b: Pt) => void;
  onBranch: (k: string, w: string, end: 1 | 2, kind: BranchKind) => void; onRemove: (k: string, w: string) => void;
}) {
  const d = sh.dock as DraftDock;
  const l = sh.layout;
  const w = l.walkways.find((x) => x.id === walkId);
  const f = sh.walkways.find((x) => x.walkway.id === walkId);
  if (!w || !f) return null;
  const name = walkLabel(l.walkways, w.id);
  const fixed = !!w.locked || !!l.locked;
  const setL = (fn: (x: NonNullable<Dock["layout"]>, dr: Draft) => void) => commit((dr) => fn(dr.docks.find((x) => x.key === d.key)!.layout!, dr));
  const setW = (fn: (x: Walkway) => void) => setL((x) => fn(x.walkways.find((y) => y.id === w.id)!));
  const geom = (fn: (a: Pt, b: Pt) => [Pt, Pt]) => commit((dr) => { const [a, b] = fn(f.p0, f.p1); reshape(dr, d.key, w.id, a, b); });
  const freeEnds = ([1, 2] as const).filter((e) => endIsFree(sh, f, e === 1 ? f.p0 : f.p1));
  /** a walkway grows to fit rows with a fixed number of slips, so none hang off its end */
  const grow = (dr: Draft) => {
    if (fixed) return;
    const dk = dr.docks.find((z) => z.key === d.key)!;
    const ww = dk.layout!.walkways.find((z) => z.id === w.id)!;
    const need = Math.max(0, ...dk.layout!.rows.filter((z) => z.walkwayId === w.id && !z.fill)
      .map((y) => rowSpan(y, y.count, rowExtent(y, dk, (i) => dr.slips.find((z) => z.rowId === y.id && z.index === i)))));
    const g = walkGeom(ww);
    if (need > g.length + 0.05) reshape(dr, d.key, w.id, g.p0, add(g.p0, mul(g.dir, need)));
  };
  const side = (sd: "left" | "right") => {
    const r = l.rows.find((x) => x.walkwayId === w.id && x.side === sd);
    const title = sd === "left" ? "Left side" : "Right side";
    const addRow = (tie?: "port" | "starboard") => setL((x) => {
      const other = x.rows.find((y) => y.walkwayId === w.id);
      x.rows.push(newRow(w.id, sd, { ...(other ? { slipWidth: other.slipWidth, startGap: other.startGap, endGap: other.endGap } : {}), ...(tie ? { sideTie: tie } : {}) }));
    });
    if (!r) {
      return (
        <div className="le-side">
          <div className="le-side-h"><b>{title}</b><span className="muted small">Empty</span></div>
          <div className="row">
            <button className="btn sm" disabled={l.locked} onClick={() => addRow()}><Plus />Add slips</button>
            <button className="btn sm" disabled={l.locked} onClick={() => addRow(sd === "right" ? "port" : "starboard")}><Plus />Add side-tie berths</button>
          </div>
        </div>
      );
    }
    const tie = !!r.sideTie;
    const noun = tie ? "berth" : "slip";
    const placed = sh.slips.filter((p) => p.row.id === r.id);
    const ext = rowExtent(r, d, (i) => placed.find((p) => p.index === i)?.slip);
    const slots = rowSlots(r, f.length, ext);
    const hidden = r.hidden?.length ?? 0;
    const setR = (fn: (y: SlipRow, x: NonNullable<Dock["layout"]>, dr: Draft) => void) => setL((x, dr) => fn(x.rows.find((y) => y.id === r.id)!, x, dr));
    const setSlips = (fn: (sl: Slip) => void) => commit((dr) => { for (const p of placed) fn(ensureSlip(dr, d.key, p.row.id, p.index)); grow(dr); });
    /** switching between bow-in and side-tie keeps every slip: the count stays and the walkway grows if it must */
    const setTie = (t: SlipRow["sideTie"]) => setR((y, _x, dr) => {
      if (y.sideTie === t) return;
      if (placed.length) { y.fill = false; y.count = slots; }
      y.sideTie = t;
      grow(dr);
    });
    const bowEnd = bowToward(r) === 1 ? 2 : 1;
    return (
      <div className="le-side">
        <div className="le-side-h"><b>{title}</b>{!l.locked && <button className="le-link" onClick={() => setL((x) => { x.rows = x.rows.filter((y) => y.id !== r.id); })}>Remove {noun}s</button>}</div>
        <div className="seg le-seg" role="group" aria-label={`${title}: how boats tie up`}>
          <button className={!tie ? "on" : ""} disabled={l.locked} onClick={() => setTie(undefined)}>Bow-in slips</button>
          <button className={tie ? "on" : ""} disabled={l.locked} onClick={() => setTie(r.sideTie ?? (sd === "right" ? "port" : "starboard"))}>Side-tie</button>
        </div>
        {tie && (
          <>
            <div className="seg le-seg" role="group" aria-label="Side of the boat against the walkway">
              <button className={r.sideTie === "port" ? "on" : ""} disabled={l.locked} onClick={() => setR((y) => { y.sideTie = "port"; })}>Port side to</button>
              <button className={r.sideTie === "starboard" ? "on" : ""} disabled={l.locked} onClick={() => setR((y) => { y.sideTie = "starboard"; })}>Starboard side to</button>
            </div>
            <div className="le-fine">Boats lie alongside the walkway, {r.sideTie} side against it, bows toward end {bowEnd}. The arrow on each berth shows the bow.</div>
          </>
        )}
        <div className="le-row">
          <label>{tie ? "Berths" : "Slips"}</label>
          <div className="le-stepper">
            <button aria-label={`One fewer ${noun}`} disabled={l.locked} onClick={() => setR((y) => { y.fill = false; y.count = Math.max(0, slots - 1); })}>−</button>
            <output>{placed.length}</output>
            <button aria-label={`One more ${noun}`} disabled={l.locked} onClick={() => commit((dr) => {
              const dk = dr.docks.find((z) => z.key === d.key)!;
              const y = dk.layout!.rows.find((z) => z.id === r.id)!;
              y.fill = false; y.count = slots + 1;
              const need = rowSpan(y, y.count, rowExtent(y, dk, (i) => dr.slips.find((z) => z.rowId === y.id && z.index === i)));
              if (need > f.length && !fixed) reshape(dr, d.key, w.id, f.p0, add(f.p0, mul(f.dir, need)));
            })}>+</button>
          </div>
        </div>
        {!tie && (
          <Num id={`le-sw-${sd}`} label="Width of each slip" value={sameNum(placed.map((p) => slotWidth(r, p.index))) ?? (placed.length ? null : r.slipWidth)} placeholder="Mixed" min={6} max={80} disabled={l.locked}
            onChange={(v) => setR((y, _x, dr) => { y.slipWidth = v; y.widths = undefined; grow(dr); })} />
        )}
        <Num id={`le-sl-${sd}`} label={tie ? "Length of each berth" : "Length of each slip"} value={placed.length ? sameNum(placed.map((p) => p.size.length)) : dockDefaults(d).length} placeholder="Mixed" min={8} max={300} disabled={l.locked || !placed.length}
          onChange={(v) => setSlips((sl) => { sl.length = v; })} />
        {tie && (
          <Num id={`le-sb-${sd}`} label="Max boat beam" value={placed.length ? sameNum(placed.map((p) => p.size.beam)) : dockDefaults(d).beam} placeholder="Mixed" min={3} max={90} disabled={l.locked || !placed.length}
            onChange={(v) => setSlips((sl) => { sl.width = v; })} />
        )}
        <Num id={`le-sg-${sd}`} label={`Space before first ${noun}`} value={r.startGap} min={0} max={1000} disabled={l.locked} onChange={(v) => setR((y, _x, dr) => { y.startGap = v; grow(dr); })} />
        <div className="le-fine">
          {r.fill ? `Fills the walkway: ${noun}s are added as it gets longer.` : <>Fixed at {r.count}. <button className="le-link" onClick={() => setR((y) => { y.fill = true; })}>Fill the walkway instead</button></>}
          {slots - hidden > placed.length && <> {slots - hidden - placed.length} skipped where something is in the way.</>}
          {hidden > 0 && <> {hidden} removed. <button className="le-link" onClick={() => setR((y) => { y.hidden = undefined; })}>Bring back</button></>}
        </div>
        {placed.length > 0 && <button className="le-link" onClick={() => go({ dock: d.key, walk: null, slips: placed.map((p) => p.key) })}>Select these {placed.length} {noun}s</button>}
      </div>
    );
  };
  return (
    <>
      <Crumbs sh={sh} walk={{ id: w.id, name }} go={go} />
      <div className="le-head">
        <span className="le-badge-walk">{l.walkways.indexOf(w) + 1}</span>
        <div className="grow"><h2>{name}</h2><div className="sub">{Math.round(f.length)} ft long, {w.width} ft wide</div></div>
        {!l.locked && <LockToggle locked={!!w.locked} what="walkway" onChange={(b) => setW((x) => { x.locked = b || undefined; })} />}
      </div>
      <Section>
        <Text id="le-wname" label="Name" value={w.name ?? ""} placeholder={l.walkways.indexOf(w) === 0 ? "Main walkway" : `Walkway ${l.walkways.indexOf(w) + 1}`} onChange={(v) => setW((x) => { x.name = v || undefined; })} />
        <Num id="le-wl" label="Length" value={Math.round(f.length * 10) / 10} min={6} max={3000} disabled={fixed} onChange={(v) => geom((a) => [a, add(a, mul(f.dir, v))])} />
        {(() => {
          const rows = l.rows.filter((y) => y.walkwayId === w.id);
          if (fixed || !rows.length || rows.some((y) => y.fill)) return null;
          const need = Math.max(...rows.map((y) => rowSpan(y, y.count, rowExtent(y, d, (i) => sh.slips.find((p) => p.row.id === y.id && p.index === i)?.slip))));
          if (f.length - need < 4) return null;
          return <button className="le-link" onClick={() => geom((a) => [a, add(a, mul(f.dir, need))])}>Shorten to fit its slips ({Math.round(need)} ft)</button>;
        })()}
        <Num id="le-ww" label="Width" value={w.width} min={2} max={40} disabled={fixed} onChange={(v) => setW((x) => { x.width = v; })} />
        <Num id="le-wa" label="Direction" unit="°" value={bearing(f.angle)} min={-360} max={720} step={15} disabled={fixed} onChange={(v) => geom((a) => [a, add(a, mul(unit(fromBearing(v)), f.length))])} />
        <div className="le-fine">Direction is measured from end 1 to end 2: 0° points up the map, 90° to the right. Slips number from end 1.</div>
        {!fixed && <button className="le-link" onClick={() => setL((x) => {
          const y = x.walkways.find((z) => z.id === w.id)!;
          [y.x1, y.y1, y.x2, y.y2] = [y.x2, y.y2, y.x1, y.y1];
          for (const r of x.rows) if (r.walkwayId === w.id) r.side = r.side === "left" ? "right" : "left";
        })}><ArrowLeftRight size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Number from the other end</button>}
      </Section>
      <Section title="Slips">{side("left")}{side("right")}</Section>
      {!fixed && freeEnds.length > 0 && (
        <Section title={`Continue from end ${freeEnds[freeEnds.length - 1]}`}>
          <BranchButtons onPick={(k) => onBranch(d.key, w.id, freeEnds[freeEnds.length - 1], k)} />
        </Section>
      )}
      {!fixed && l.walkways.length > 1 && <button className="btn danger" onClick={() => onRemove(d.key, w.id)}><Trash2 />Remove this walkway</button>}
    </>
  );
}

type SizeKey = keyof SlipSize;
const SIZE_FIELDS: { k: SizeKey; field: "length" | "width" | "depth"; label: string; min: number; max: number; step: number }[] = [
  { k: "length", field: "length", label: "Slip length (max boat)", min: 8, max: 300, step: 1 },
  { k: "beam", field: "width", label: "Max boat beam", min: 3, max: 90, step: 1 },
  { k: "depth", field: "depth", label: "Water depth", min: 1, max: 80, step: 0.5 },
];

function SlipPanel({ sh, keys, draft, commit, ensureSlip, go, onRemove }: {
  sh: DockShape; keys: string[]; draft: Draft; commit: Commit; ensureSlip: (d: Draft, key: string, rowId: string, index: number) => Slip; go: Go; onRemove: (key: string, keys: string[]) => void;
}) {
  const d = sh.dock as DraftDock;
  const places = keys.map((k) => sh.slips.find((x) => x.key === k)).filter((p): p is PlacedSlip => !!p);
  if (!places.length) return null;
  const one = places.length === 1 ? places[0] : null;
  const def = dockDefaults(d);
  const recs = places.map((p) => draft.slips.find((x) => x.rowId === p.row.id && x.index === p.index));
  const same = (vals: number[]) => (vals.every((v) => v === vals[0]) ? vals[0] : null);
  const setAll = (fn: (s: Slip) => void) => commit((dr) => { for (const p of places) fn(ensureSlip(dr, d.key, p.row.id, p.index)); });
  const walk = walkLabel(sh.layout.walkways, places[0].row.walkwayId);
  const oneRec = one ? recs[0] : undefined;
  const isNew = !oneRec || oneRec.id.startsWith("new:");
  const renamed = oneRec && !isNew && oneRec.id !== one!.label;
  return (
    <>
      <Crumbs sh={sh} walk={one ? { id: one.row.walkwayId, name: walk } : undefined} slip={one ? one.label : `${places.length} slips`} go={go} />
      <div className="le-head">
        <span className="le-badge-slip">{one ? one.label : places.length}</span>
        <div className="grow">
          <h2>{one ? `Slip ${one.label}` : `${places.length} slips`}</h2>
          <div className="sub">{one ? `${walk} · ${one.side} side${one.row.sideTie ? ` · side-tie, ${one.row.sideTie} side to` : ""}${isNew ? " · new" : ""}` : places.map((p) => p.label).slice(0, 8).join(", ") + (places.length > 8 ? "…" : "")}</div>
        </div>
      </div>
      {renamed && <div className="le-note">Today this is slip {oneRec!.id}. Its boat, bookings and history move to {one!.label} when you publish.</div>}
      {one && (
        <Section>
          <Text id="le-s-name" label="Name" value={oneRec?.name ?? ""} placeholder={slipLabel(sh.layout.numbering, one.number)} maxLength={16}
            onChange={(v) => setAll((sl) => { sl.name = v || undefined; })} />
          <div className="le-fine">Leave empty to use the dock's numbering. A name of its own (like "Fuel" or "T-1") stays put when the numbers around it change.</div>
        </Section>
      )}
      <Section title="Size">
        {!places.some((p) => p.row.sideTie) && (() => {
          const v = sameNum(places.map((p) => slotWidth(p.row, p.index)));
          const own = places.some((p) => p.row.widths?.[p.index] != null);
          const setW = (n: number | null) => commit((dr) => {
            const lay = dr.docks.find((x) => x.key === d.key)!.layout!;
            for (const p of places) {
              const r = lay.rows.find((x) => x.id === p.row.id)!;
              const ws = { ...(r.widths ?? {}) };
              if (n == null || n === r.slipWidth) delete ws[p.index]; else ws[p.index] = n;
              r.widths = Object.keys(ws).length ? ws : undefined;
            }
          });
          return (
            <Num id="le-s-width" label="Slip width" value={v} placeholder="Mixed" min={6} max={80} disabled={sh.layout.locked}
              onChange={(n) => setW(n)}
              after={own
                ? <button className="le-tag link" title="Use the walkway's slip width" onClick={() => setW(null)}>Own · use walkway's</button>
                : <span className="le-tag soft">Walkway's</span>} />
          );
        })()}
        {SIZE_FIELDS.map((fld) => {
          const v = same(places.map((p) => p.size[fld.k]));
          const own = places.some((p) => p.size[fld.k] !== def[fld.k]);
          return (
            <Num key={fld.k} id={`le-s-${fld.k}`} label={fld.label} value={v} placeholder="Mixed" min={fld.min} max={fld.max} step={fld.step}
              onChange={(n) => setAll((sl) => { sl[fld.field] = n; })}
              after={own
                ? <button className="le-tag link" title={`Use the dock default, ${def[fld.k]} ft`} onClick={() => setAll((sl) => { sl[fld.field] = def[fld.k]; })}>Own · use default</button>
                : <span className="le-tag soft">Default</span>} />
          );
        })}
        <div className="le-fine">Dock {d.id}'s defaults: {def.length} ft long, {def.beam} ft beam, {def.depth} ft of water. Slip width is the space along the walkway; the length is also the longest boat it takes. Boats are checked against the depth with {DEPTH_CLEARANCE} ft to spare under the keel.</div>
      </Section>
      {!sh.layout.locked && <button className="btn sm danger" onClick={() => onRemove(d.key, keys)}><Trash2 />Remove {one ? "this slip" : `these ${places.length} slips`}</button>}
      <div className="le-fine">Shift-click slips to change several at once. Power, water, use and status are set in Settings › Docks &amp; Slips.</div>
    </>
  );
}

function PreviewPanel({ shapes, live, onEdit }: { shapes: DockShape[]; live: Slip[]; onEdit: () => void }) {
  const total = shapes.reduce((t, sh) => t + sh.slips.length, 0);
  return (
    <>
      <div className="le-head"><div><h2>Preview</h2><div className="sub">{shapes.length} docks · {total} slips (now {live.length})</div></div></div>
      <div className="le-note">Slips are colored by their status today. New slips show as available. Publish to make this the Marina Map.</div>
      <button className="btn" onClick={onEdit}>Back to editing</button>
    </>
  );
}

function Review({ plan, stale, onBack, onPublish, onDiscard }: { plan: PublishPlan; stale: boolean; onBack: () => void; onPublish: () => void; onDiscard: () => void }) {
  const renames = [...plan.slipRenames.entries()];
  const blocked = stale || plan.blockers.length > 0 || plan.duplicates.length > 0;
  const nothing = !plan.added.length && !plan.removed.length && !renames.length;
  return (
    <>
      <div className="le-head"><div><h2>Publish layout</h2><div className="sub">Check what changes before it goes live</div></div></div>
      {stale && (
        <div className="le-alert">
          <AlertTriangle />
          <div>
            <b>The layout changed while you were editing</b>
            <span>Someone published layout changes or changed slip sizes after you started. To keep their work, start again from the current layout.</span>
            <div className="row" style={{ marginTop: 6 }}><button className="btn sm danger-solid" onClick={onDiscard}>Start from the current layout</button></div>
          </div>
        </div>
      )}
      {plan.blockers.length > 0 && (
        <div className="le-alert">
          <AlertTriangle />
          <div>
            <b>{plan.blockers.length === 1 ? "One slip is" : `${plan.blockers.length} slips are`} still in use</b>
            <span>Move these boats or bookings to other slips first, or keep these slips in the layout.</span>
            <ul>{plan.blockers.map((b) => <li key={b.slip.id}><b>{b.slip.id}</b>: {b.reason}</li>)}</ul>
          </div>
        </div>
      )}
      {plan.duplicates.length > 0 && (
        <div className="le-alert">
          <AlertTriangle />
          <div>
            <b>Two slips can't share a name</b>
            <span>Change the dock's numbering prefix or rename one of these slips: {plan.duplicates.slice(0, 10).join(", ")}{plan.duplicates.length > 10 ? "…" : ""}</span>
          </div>
        </div>
      )}
      <div className="le-summary">
        {plan.added.length > 0 && <div><Plus /><span><b>{plan.added.length} new slip{plan.added.length === 1 ? "" : "s"}</b>{plan.added.length <= 8 ? `: ${plan.added.map((x) => x.id).join(", ")}` : ""}</span></div>}
        {plan.removed.length > 0 && <div><Minus /><span><b>{plan.removed.length} slip{plan.removed.length === 1 ? "" : "s"} removed</b>{plan.removed.length <= 8 ? `: ${plan.removed.map((x) => x.id).join(", ")}` : ""}</span></div>}
        {renames.length > 0 && (
          <div><RotateCw /><span><b>{renames.length} slip{renames.length === 1 ? "" : "s"} renamed.</b> Boats, bookings, tasks and history move with them.
            <span className="le-renames">{renames.slice(0, 12).map(([a, b]) => <span key={a}>{a} → {b}</span>)}{renames.length > 12 && <span>and {renames.length - 12} more</span>}</span>
          </span></div>
        )}
        {nothing && <div><Check /><span>Docks moved or reshaped. Every slip keeps its name.</span></div>}
      </div>
      <div className="row">
        <button className="btn primary" disabled={blocked} onClick={onPublish}>Publish layout</button>
        <button className="btn" onClick={onBack}>Keep editing</button>
      </div>
      <div className="le-fine">After publishing, the Marina Map, Dock Walks, Availability and slip recommendations all use the new layout and slip sizes.</div>
    </>
  );
}

function MiniDock({ sh }: { sh: DockShape }) {
  return (
    <g>
      {sh.walkways.map((f) => <line key={f.walkway.id} x1={f.p0.x} y1={f.p0.y} x2={f.p1.x} y2={f.p1.y} stroke="var(--le-dock)" strokeWidth={f.width} strokeLinecap="round" />)}
      {sh.slips.map((p) => (
        <g key={p.key} transform={`translate(${p.c.x} ${p.c.y}) rotate(${p.angle})`}>
          <rect x={-p.L / 2} y={-p.W / 2} width={p.L} height={p.W} rx={2.4} fill="#fff" stroke="var(--le-tile-line)" strokeWidth={0.8} />
          {p.bow && <path d={bowMark(p.L, p.W, p.bow)} fill="var(--ink)" opacity={0.3} />}
        </g>
      ))}
    </g>
  );
}

function TemplateSheet({ letter, onPick, onClose }: { letter: string; onPick: (k: TemplateKey) => void; onClose: () => void }) {
  const cards = useMemo(() => TEMPLATES.map((t) => {
    const { layout, defaults } = templateLayout(t.key, letter, 0, 0);
    const sh = shapeDock({ id: letter, name: "", description: "", layout, defaults }, layout, []);
    const b = sh.bbox;
    const m = 12;
    let vb = { x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 };
    const ar = 1.6;
    if (vb.w / vb.h > ar) { const nh = vb.w / ar; vb = { ...vb, y: vb.y - (nh - vb.h) / 2, h: nh }; } else { const nw = vb.h * ar; vb = { ...vb, x: vb.x - (nw - vb.w) / 2, w: nw }; }
    return { t, sh, vb };
  }), [letter]);
  return (
    <div className="le-sheet-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="le-sheet" role="dialog" aria-label={`Add dock ${letter}`}>
        <div className="le-sheet-h">
          <div className="grow"><h2>Add dock {letter}</h2><p>Pick the closest shape. Every walkway can be moved, stretched, turned and added to afterwards.</p></div>
          <button className="icon-btn plain" onClick={onClose} aria-label="Close"><X /></button>
        </div>
        <div className="le-tpls">
          {cards.map(({ t, sh, vb }) => (
            <button key={t.key} className="le-tpl" onClick={() => onPick(t.key)}>
              <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden><MiniDock sh={sh} /></svg>
              <b>{t.name}</b>
              <span>{t.desc}{sh.slips.length ? ` · ${sh.slips.length} slips` : ""}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LayoutPreviewCard() {
  const { state } = useStore();
  const shapes = useMemo(() => {
    const ready = ensureLayouts(state.docks, state.slips);
    const ws = allWalkways(ready.docks);
    return ready.docks.map((d) => shapeDock(d, d.layout!, ready.slips.filter((x) => x.dockId === d.id), ws, true));
  }, [state.docks, state.slips]);
  const b = unionBox([...shapes.map((x) => x.bbox), ...(state.settings.areas ?? []).map(areaBox)]);
  const m = 16;
  const vb = { x: b.x - m, y: b.y - m, w: b.w + m * 2, h: b.h + m * 2 };
  return (
    <Link to="/settings/layout/edit" className="card le-card" aria-label="Edit the marina layout">
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
        <rect x={vb.x - 4000} y={vb.y - 4000} width={vb.w + 8000} height={vb.h + 8000} fill="var(--le-water)" />
        {(state.settings.areas ?? []).map((a) => (
          <g key={a.id}><rect x={a.x} y={a.y} width={a.w} height={a.h} rx={4} fill={AREA_COLORS[a.color ?? "gray"].fill} stroke={AREA_COLORS[a.color ?? "gray"].line} strokeDasharray="5 3.5" /><AreaText a={a} max={13} /></g>
        ))}
        {shapes.map((sh) => (
          <g key={sh.dock.id}>
            <MiniDock sh={sh} />
            <rect x={sh.badge.x - 8} y={sh.badge.y - 7} width={16} height={14} rx={4} fill="var(--ink)" />
            <text className="le-lbl" x={sh.badge.x} y={sh.badge.y + 0.3} fontSize={8} fill="#fff">{sh.dock.id}</text>
          </g>
        ))}
      </svg>
      <div className="le-card-foot">
        <div><b>Marina layout</b><span>{shapes.length} docks · {shapes.reduce((t, x) => t + x.slips.length, 0)} slips. Draw walkways, place and number slips, and set their sizes.</span></div>
        <span className="btn primary"><PenLine />Edit layout</span>
      </div>
    </Link>
  );
}

/** Settings › Marina Layout: the shape of the marina, one place to open the editor from */
export function SettingsLayout() {
  const { state } = useStore();
  const nav = useNavigate();
  const ready = useMemo(() => ensureLayouts(state.docks, state.slips), [state.docks, state.slips]);
  if (!state.docks.length) {
    return (
      <>
        <PageHead title="Marina Layout" sub="The shape of your marina: docks, walkways, where each slip sits, slip numbers and sizes. The Marina Map is drawn from it." />
        <div className="card"><Empty icon={<Anchor />} text="Draw your docks to see them on the Marina Map." action={<button className="btn primary" onClick={() => nav("/settings/layout/edit?add=1")}><Plus />Draw your docks</button>} /></div>
      </>
    );
  }
  return (
    <>
      <PageHead title="Marina Layout" sub="The shape of your marina: docks, walkways, where each slip sits, slip numbers and sizes. The Marina Map is drawn from it." />
      <LayoutPreviewCard />
      <h3 className="settings-sub">Docks</h3>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 560 }}>
            <thead><tr><th>Dock</th><th>Slips</th><th className="hide-sm">Numbers</th><th>Default slip size</th><th /></tr></thead>
            <tbody>
              {ready.docks.map((d) => {
                const own = state.slips.filter((x) => x.dockId === d.id).sort((a, b) => a.number - b.number);
                const def = d.defaults;
                return (
                  <tr key={d.id} onClick={() => nav(`/settings/layout/edit?dock=${encodeURIComponent(d.id)}`)}>
                    <td className="cell-main">{d.name}{d.layout?.locked && <Lock size={12} style={{ marginLeft: 6, verticalAlign: -1, color: "var(--ink-faint)" }} />}</td>
                    <td>{own.length}</td>
                    <td className="hide-sm">{own.length ? `${own[0].id} – ${own[own.length - 1].id}` : "—"}</td>
                    <td>{def ? `${def.length} × ${def.beam} ft, ${def.depth} ft deep` : <span className="muted">Set in the editor</span>}</td>
                    <td><ChevronRight size={15} color="var(--ink-faint)" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>Shore power, water, annual or guest use and slip status are set per slip in <Link to="/settings/docks">Docks &amp; Slips</Link>.</p>
    </>
  );
}

const MOD = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
const SHORTCUTS: [string, string][] = [
  [`${MOD} Z`, "Undo"], [`${MOD} Shift Z`, "Redo"],
  [`${MOD} C`, "Copy the dock, walkway, label or slip size"], [`${MOD} V`, "Paste"], [`${MOD} X`, "Cut"], [`${MOD} D`, "Duplicate"],
  [`${MOD} A`, "Select every slip on the dock or walkway"],
  ["W", "Draw a walkway"], ["D", "Add a dock from a shape"], ["T", "Add a label or area"], ["V", "Select and move"],
  ["Arrows", "Nudge 1 ft (Shift: 10 ft)"], ["R", "Turn 15° (Shift: the other way)"],
  ["Delete", "Remove what's selected"], ["Shift click", "Pick several slips"], ["Alt drag", "Move without snapping"], ["Esc", "Step back"],
];
function ShortcutsCard({ onClose }: { onClose: () => void }) {
  return (
    <div className="le-keys" role="dialog" aria-label="Keyboard shortcuts">
      <div className="le-keys-h"><b>Keyboard shortcuts</b><button className="icon-btn plain" onClick={onClose} aria-label="Close"><X /></button></div>
      <dl>{SHORTCUTS.map(([k, v]) => <div key={k}><dt>{k.split(" ").map((x) => <kbd key={x}>{x}</kbd>)}</dt><dd>{v}</dd></div>)}</dl>
    </div>
  );
}
