import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle, ArrowLeft, Check, ChevronRight, Copy, Grid2x2, Maximize, Minus, MousePointer2, PenLine, Plus, Redo2, RotateCw, Trash2, Undo2, X,
} from "lucide-react";
import { useStore } from "../data/store";
import type { Dock, DockLayout, Power, Slip, SlipRow, Walkway } from "../data/types";
import { byId } from "../data/selectors";
import { canOpen } from "../lib/access";
import {
  defaultSlip, ensureLayouts, lid, mid, newRow, newWalkway, rowCount, shapeDock, slipLabel, TEMPLATES, templateLayout, unionBox,
  type DockShape, type PlacedSlip, type Pt, type Rect, type TemplateKey, type WalkGeom,
} from "../lib/layout";
import { planPublish, type Draft, type DraftDock, type PublishPlan } from "../lib/layoutPublish";

/*
 * Marina layout editor: a full-screen, map-like canvas where managers shape their docks.
 * Edits stay in a draft (kept in this browser) until Publish, so the live map never changes mid-edit.
 * Distances are feet; the canvas viewBox is in feet too.
 */

type Sel = { dock: string | null; walk: string | null; slip: string | null };
const NONE: Sel = { dock: null, walk: null, slip: null };
type View = { x: number; y: number; w: number; h: number };
type Mode = "edit" | "preview";
type DragState =
  | { kind: "pan"; sx: number; sy: number; view: View; moved: boolean; onDock?: string; slip?: string; walk?: string; wasSel?: boolean }
  | { kind: "move"; key: string; w0: Pt; x0: number; y0: number; moved: boolean; slip?: string; walk?: string; wasSel: boolean; before: Draft }
  | { kind: "turn"; key: string; moved: boolean; before: Draft }
  | { kind: "end"; key: string; walk: string; moved: boolean; before: Draft }
  | { kind: "pinch"; dist: number; view: View };

const DRAFT_KEY = "marina-command:layout-draft";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** what the saved draft was started from, so a draft made before someone else published is not reused */
function signature(docks: Dock[], slips: Slip[]) {
  return JSON.stringify([docks, slips.map((s) => [s.id, s.rowId, s.index, s.length, s.width, s.depth, s.power, s.water]).sort()]);
}

function freshDraft(docks: Dock[], slips: Slip[]): Draft {
  const ready = ensureLayouts(docks, slips);
  return { docks: ready.docks.map((d) => ({ ...d, key: d.id, origId: d.id })), slips: ready.slips };
}

export default function LayoutEditor() {
  const { state } = useStore();
  const me = byId(state.staff, state.currentUserId);
  if (!canOpen(me, "/settings/docks")) return <Navigate to="/marina/map" replace />;
  return <Editor />;
}

function Editor() {
  const { state, publishLayout, toast } = useStore();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const sig = useMemo(() => signature(state.docks, state.slips), [state.docks, state.slips]);
  const [base, setBase] = useState<Draft>(() => freshDraft(state.docks, state.slips));
  const [draft, setDraftRaw] = useState<Draft>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (saved?.sig === sig && saved.draft) return saved.draft as Draft;
    } catch { /* start fresh */ }
    return base;
  });
  const [restored] = useState(() => JSON.stringify(draft) !== JSON.stringify(base));
  const past = useRef<Draft[]>([]);
  const future = useRef<Draft[]>([]);
  const [, force] = useState(0);
  const [sel, setSel] = useState<Sel>(() => {
    const d = params.get("dock");
    return d && draft.docks.some((x) => x.key === d) ? { ...NONE, dock: d } : NONE;
  });
  const [mode, setMode] = useState<Mode>("edit");
  const [snap, setSnap] = useState(true);
  const [sheet, setSheet] = useState(params.get("add") === "1");
  const [plus, setPlus] = useState<{ key: string; walk: string; x: number; y: number } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [review, setReview] = useState<PublishPlan | null>(null);
  const [guide, setGuide] = useState<number | null>(null);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(base), [draft, base]);

  // keep the draft in this browser so leaving halfway loses nothing
  useEffect(() => {
    try {
      if (dirty) localStorage.setItem(DRAFT_KEY, JSON.stringify({ sig, draft }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* storage full or blocked: the draft still works for this visit */ }
  }, [draft, dirty, sig]);

  useEffect(() => { if (restored) toast("Picked up your unpublished layout changes"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setDraft = useCallback((next: Draft, before?: Draft) => {
    past.current.push(before ?? draftRef.current);
    if (past.current.length > 150) past.current.shift();
    future.current = [];
    setDraftRaw(next);
  }, []);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  /** change the draft: `fn` edits a copy */
  const commit = useCallback((fn: (d: Draft) => void) => {
    const next = clone(draftRef.current);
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
  const shapes = useMemo(() => draft.docks.map((d) => shapeDock(d, d.layout!, draft.slips)), [draft]);
  const shapeOf = (key: string | null) => shapes.find((s) => (s.dock as DraftDock).key === key);
  const marinaBox = useMemo(() => unionBox(shapes.map((s) => s.bbox)), [shapes]);

  // selection that no longer exists (after undo, delete) falls back to its parent
  useEffect(() => {
    if (!sel.dock) return;
    const sh = shapeOf(sel.dock);
    if (!sh) return setSel(NONE);
    if (sel.walk && !sh.layout.walkways.some((w) => w.id === sel.walk)) setSel({ ...NONE, dock: sel.dock });
    else if (sel.slip && !sh.slips.some((p) => p.key === sel.slip)) setSel({ ...NONE, dock: sel.dock });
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
  const fitBox = useCallback((b: Rect, m = 40) => setView(fitAspect({ x: b.x - m, y: Math.min(b.y, -30) - m, w: b.w + m * 2, h: b.h + m * 2 + Math.max(0, b.y + 30) })), [fitAspect]);
  const fitAll = useCallback(() => fitBox(unionBox(shapesRef.current.map((s) => s.bbox))), [fitBox]);
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;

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
      const nw = Math.min(5000, Math.max(60, v.w * k));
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

  const addDock = (tpl: TemplateKey) => {
    const letter = nextLetter(draft.docks);
    const probe = shapeDock({ id: letter, name: "", description: "", layout: templateLayout(tpl, 0) }, templateLayout(tpl, 0), []);
    const x = draft.docks.length ? Math.round((marinaBox.x + marinaBox.w + 40 - probe.bbox.x) / 5) * 5 : Math.round((40 - probe.bbox.x) / 5) * 5;
    const key = lid("d");
    const layout = templateLayout(tpl, x);
    const dock: DraftDock = { id: letter, key, name: `Dock ${letter}`, description: "", layout };
    commit((d) => { d.docks.push(dock); });
    setSel({ ...NONE, dock: key });
    setSheet(false);
    const sh = shapeDock(dock, layout, []);
    const all = unionBox([marinaBox, sh.bbox]);
    if (sh.bbox.x + sh.bbox.w > view.x + view.w - 20 || sh.bbox.x < view.x) fitBox(all);
    toast(`Added Dock ${letter}. Drag it into place.`);
  };

  const addBranch = (key: string, parentId: string, kind: "left" | "straight" | "right" | "tee") => {
    let newId = "";
    commit((d) => {
      const l = dockIn(d, key).layout!;
      const parent = l.walkways.find((w) => w.id === parentId)!;
      if (l.walkways.some((w) => w.parentId === parentId && w.at === "end")) return;
      // the parent's slips stop short of the corner
      for (const r of l.rows) if (r.walkwayId === parentId) r.endGap = Math.max(r.endGap, parent.width / 2 + 3);
      const longest = Math.max(0, ...l.rows.filter((r) => r.walkwayId === parentId).map((r) => r.slipLength));
      let w: Walkway;
      if (kind === "straight") {
        w = newWalkway({ parentId, at: "end", turn: 0, length: 60, width: parent.width });
        l.rows.push(newRow(w.id, "left", { startGap: 3 }), newRow(w.id, "right", { startGap: 3 }));
      } else if (kind === "tee") {
        w = newWalkway({ parentId, at: "end", turn: 90, centered: true, length: 100, width: parent.width + 2 });
        l.rows.push(newRow(w.id, "right", { startGap: 3, endGap: 3, slipWidth: 20, slipLength: 48 }));
      } else {
        w = newWalkway({ parentId, at: "end", turn: kind === "left" ? 90 : -90, length: 80, width: parent.width });
        // the side facing back along the parent starts after the parent's slips
        const back = kind === "left" ? "left" : "right";
        l.rows.push(newRow(w.id, back, { startGap: longest + parent.width / 2 + 4 }), newRow(w.id, back === "left" ? "right" : "left", { startGap: parent.width / 2 + 3 }));
      }
      l.walkways.push(w);
      l.shape = "Custom";
      newId = w.id;
    });
    setPlus(null);
    if (newId) setSel({ dock: key, walk: newId, slip: null });
  };

  const removeWalkway = (key: string, id: string) => {
    commit((d) => {
      const l = dockIn(d, key).layout!;
      const kill = new Set([id]);
      let grew = true;
      while (grew) { grew = false; for (const w of l.walkways) if (w.parentId && kill.has(w.parentId) && !kill.has(w.id)) { kill.add(w.id); grew = true; } }
      l.walkways = l.walkways.filter((w) => !kill.has(w.id));
      l.rows = l.rows.filter((r) => !kill.has(r.walkwayId));
      l.shape = "Custom";
    });
    setSel({ ...NONE, dock: key });
  };

  const duplicateDock = (key: string) => {
    const src = dockIn(draft, key);
    const letter = nextLetter(draft.docks);
    const nk = lid("d");
    commit((d) => {
      const c = clone(src) as DraftDock;
      c.key = nk; c.id = letter; c.origId = undefined; c.name = `Dock ${letter}`;
      const l = c.layout!;
      const sh = shapeOf(key)!;
      l.x = Math.round((sh.bbox.x + sh.bbox.w + 30 + (l.x - sh.bbox.x)) / 5) * 5;
      const wmap = new Map(l.walkways.map((w) => [w.id, lid("w")]));
      const rmap = new Map(l.rows.map((r) => [r.id, lid("r")]));
      l.walkways = l.walkways.map((w) => ({ ...w, id: wmap.get(w.id)!, parentId: w.parentId ? wmap.get(w.parentId) : undefined }));
      l.rows = l.rows.map((r) => ({ ...r, id: rmap.get(r.id)!, walkwayId: wmap.get(r.walkwayId)! }));
      // copy slip sizes too
      for (const p of sh.slips) if (p.slip) d.slips.push({ ...clone(p.slip), id: `new:${lid("s")}`, rowId: rmap.get(p.row.id)!, index: p.index, maintenance: undefined, statusOverride: undefined, statusNote: undefined, notes: "" });
      d.docks.push(c);
    });
    setSel({ ...NONE, dock: nk });
    toast(`Added Dock ${letter}`);
  };

  const deleteDock = (key: string) => {
    const name = dockIn(draft, key).name;
    commit((d) => { d.docks = d.docks.filter((x) => x.key !== key); });
    setSel(NONE);
    toast(`${name} deleted`, { label: "Undo", run: undo });
  };

  /** the slip record for a place, created in the draft on first edit */
  const ensureSlip = (d: Draft, key: string, p: PlacedSlip): Slip => {
    const existing = d.slips.find((x) => x.rowId === p.row.id && x.index === p.index);
    if (existing) return existing;
    const dock = dockIn(d, key);
    const s = { ...defaultSlip(dock.id, p.row, p.index, p.label, p.number, /guest|transient|visitor/i.test(dock.name)), id: `new:${lid("s")}` };
    d.slips.push(s);
    return s;
  };

  /* ---------- pointer handling ---------- */
  const drag = useRef<DragState | null>(null);
  const pointers = useRef(new Map<number, Pt>());

  const onPointerDown = (e: React.PointerEvent) => {
    if (plus) setPlus(null);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y), view: viewRef.current };
      return;
    }
    const t = e.target as Element;
    const get = (attr: string) => (t.closest(`[${attr}]`) as HTMLElement | null)?.getAttribute(attr) ?? undefined;
    const dockKey = get("data-dock"), slip = get("data-slip"), walk = get("data-walk");
    const end = get("data-end"), turn = get("data-turn"), plusAt = get("data-plus");
    if (mode === "edit" && plusAt && sel.dock) {
      e.preventDefault();
      setPlus({ key: sel.dock, walk: plusAt, x: e.clientX, y: e.clientY });
      return;
    }
    if (mode === "edit" && end && sel.dock) drag.current = { kind: "end", key: sel.dock, walk: end, moved: false, before: draftRef.current };
    else if (mode === "edit" && turn && sel.dock) drag.current = { kind: "turn", key: sel.dock, moved: false, before: draftRef.current };
    else if (mode === "edit" && dockKey) {
      const l = dockIn(draftRef.current, dockKey).layout!;
      const wasSel = sel.dock === dockKey;
      drag.current = { kind: "move", key: dockKey, w0: toWorld(e.clientX, e.clientY), x0: l.x, y0: l.y, moved: false, slip, walk, wasSel, before: draftRef.current };
      if (!wasSel) { setSel({ ...NONE, dock: dockKey }); setConfirmDel(false); }
    } else {
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, view: viewRef.current, moved: false, onDock: dockKey, slip };
    }
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dr = drag.current;
    if (!dr) return;
    if (dr.kind === "pinch") {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      setView(dr.view);
      zoomAt(dr.dist / dist, (a.x + b.x) / 2, (a.y + b.y) / 2);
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
    if (dr.kind === "move") {
      if (!dr.moved && Math.hypot(w.x - dr.w0.x, w.y - dr.w0.y) * ppf < 4) return;
      let nx = dr.x0 + (w.x - dr.w0.x), ny = dr.y0 + (w.y - dr.w0.y);
      if (snap) { nx = Math.round(nx / 5) * 5; ny = Math.round(ny / 5) * 5; }
      ny = Math.max(0, ny);
      // line up with other docks' shore points
      let g: number | null = null;
      for (const o of cur.docks) if (o.key !== dr.key && Math.abs(o.layout!.y - ny) < 4 && ny > 0) { ny = o.layout!.y; g = ny; }
      setGuide(g);
      const next = clone(cur);
      const l = dockIn(next, dr.key).layout!;
      l.x = nx; l.y = ny;
      if (!dr.moved) { dr.moved = true; setDraft(next, dr.before); } else setDraftRaw(next);
      return;
    }
    if (dr.kind === "turn") {
      const l = dockIn(cur, dr.key).layout!;
      let h = (Math.atan2(w.y - l.y, w.x - l.x) * 180) / Math.PI;
      if (snap && !e.altKey) h = Math.round(h / 15) * 15;
      h = ((h + 180) % 360 + 360) % 360 - 180;
      const next = clone(cur);
      dockIn(next, dr.key).layout!.heading = h;
      if (!dr.moved) { dr.moved = true; setDraft(next, dr.before); } else setDraftRaw(next);
      return;
    }
    if (dr.kind === "end") {
      const sh = shapeOf(dr.key);
      const f = sh?.walkways.find((x) => x.walkway.id === dr.walk);
      if (!f) return;
      let len: number;
      if (f.walkway.centered) { const c = mid(f); len = Math.abs((w.x - c.x) * f.dir.x + (w.y - c.y) * f.dir.y) * 2; }
      else len = (w.x - f.p0.x) * f.dir.x + (w.y - f.p0.y) * f.dir.y;
      len = Math.max(12, Math.min(1500, snap ? Math.round(len) : len));
      const next = clone(cur);
      next.docks.find((x) => x.key === dr.key)!.layout!.walkways.find((x) => x.id === dr.walk)!.length = len;
      if (!dr.moved) { dr.moved = true; setDraft(next, dr.before); } else setDraftRaw(next);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const dr = drag.current;
    drag.current = null;
    setGuide(null);
    if (!dr || dr.kind === "pinch" || dr.moved) return;
    if (dr.kind === "move") {
      if (dr.slip && dr.wasSel) setSel({ dock: dr.key, walk: null, slip: dr.slip });
      else if (dr.walk && dr.wasSel) setSel({ dock: dr.key, walk: dr.walk, slip: null });
      else if (dr.wasSel && (sel.walk || sel.slip)) setSel({ ...NONE, dock: dr.key });
    } else if (dr.kind === "pan") {
      if (mode === "preview" && dr.slip) toast("On the Marina Map, this opens the slip's usual panel");
      else setSel(NONE);
    }
    setConfirmDel(false);
    force((n) => n + 1);
  };

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (e.key === "Escape") {
        if (review) return setReview(null);
        if (sheet) return setSheet(false);
        if (plus) return setPlus(null);
        if (sel.slip || sel.walk) setSel({ ...NONE, dock: sel.dock }); else setSel(NONE);
        return;
      }
      if (mode !== "edit" || review || sheet) return;
      if (e.key.toLowerCase() === "d" && !mod) { setSheet(true); return; }
      if (!sel.dock) return;
      const d = draftRef.current.docks.find((x) => x.key === sel.dock);
      if (!d) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (sel.walk) { const w = d.layout!.walkways.find((x) => x.id === sel.walk); if (w?.parentId) removeWalkway(d.key, w.id); }
        else if (!sel.slip) setConfirmDel(true);
        return;
      }
      if (sel.walk || sel.slip) return;
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mv[e.key]) { e.preventDefault(); commit((x) => { const l = dockIn(x, d.key).layout!; l.x += mv[e.key][0]; l.y = Math.max(0, l.y + mv[e.key][1]); }); }
      if (e.key.toLowerCase() === "r" && !mod) commit((x) => { const l = dockIn(x, d.key).layout!; l.heading = ((l.heading + (e.shiftKey ? -15 : 15) + 180) % 360 + 360) % 360 - 180; });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ---------- publish ---------- */
  const startPublish = () => { setMode("edit"); setReview(planPublish(state, draft)); setSel(NONE); };
  const confirmPublish = () => {
    if (!review || review.blockers.length) return;
    publishLayout(review);
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing saved */ }
    toast("Layout published. The map now shows your new docks.");
    nav("/marina/map");
  };
  const discard = () => {
    setDraft(base);
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing saved */ }
    setSel(NONE);
    toast("Changes discarded", { label: "Undo", run: undo });
  };
  // someone else published while this was open: start from theirs if nothing was changed here
  useEffect(() => {
    if (!dirty) { const f = freshDraft(state.docks, state.slips); setBase(f); setDraftRaw(f); }
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- render ---------- */
  const edit = mode === "edit";
  const selShape = shapeOf(sel.dock);
  const hint = !edit ? "This is how staff will see it on the Marina Map"
    : !sel.dock ? <><b>Click a dock</b> to change it, or <b>+</b> on the left to add one</>
    : sel.slip ? <>Set this slip's size on the right. <b>Esc</b> goes back to the dock</>
    : sel.walk ? <>Drag the <b>round end</b> to make it longer. Add slips on the right</>
    : <><b>Drag</b> to move · round handle to <b>turn</b> · <b>+</b> to add a walkway</>;

  return (
    <div className="le">
      <header className="le-top">
        <button className="le-back" onClick={() => nav(-1)} aria-label="Back"><ArrowLeft /><span className="hide-sm">Back</span></button>
        <div className="le-title">
          <h1>Marina layout</h1>
          <span className={`le-chip ${dirty ? "" : "live"}`}><span className="dot" />{dirty ? "Draft, not published" : "Matches the map"}</span>
        </div>
        <span className="spacer" />
        <button className="icon-btn" onClick={undo} disabled={!past.current.length} title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 /></button>
        <button className="icon-btn hide-sm" onClick={redo} disabled={!future.current.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Redo2 /></button>
        <div className="seg le-mode">
          <button className={edit ? "on" : ""} onClick={() => setMode("edit")}>Edit</button>
          <button className={!edit ? "on" : ""} onClick={() => { setMode("preview"); setSel(NONE); }}>Preview</button>
        </div>
        <button className="btn primary" disabled={!dirty} onClick={startPublish}>Publish</button>
      </header>

      <div className="le-body">
        <div className="le-canvas" ref={canvasRef}>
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
            <Backdrop view={view} s={s} grid={edit && snap} />
            {shapes.map((sh) => (
              <DockDrawing
                key={(sh.dock as DraftDock).key}
                sh={sh}
                s={s}
                edit={edit}
                live={state}
                selected={edit && sel.dock === (sh.dock as DraftDock).key}
                dim={edit && !!sel.dock && sel.dock !== (sh.dock as DraftDock).key}
                sel={sel}
              />
            ))}
            {edit && selShape && !sel.slip && <Handles sh={selShape} s={s} />}
            {guide != null && <line x1={view.x} x2={view.x + view.w} y1={guide} y2={guide} stroke="#E0457B" strokeWidth={1.2 * s} strokeDasharray={`${4 * s} ${3 * s}`} />}
          </svg>

          {edit && (
            <div className="le-rail">
              <button className="on" title="Select and move" aria-label="Select"><MousePointer2 /></button>
              <button onClick={() => setSheet(true)} title="Add a dock (D)" aria-label="Add a dock"><Plus /></button>
              <div className="sep" />
              <button className={snap ? "on" : ""} onClick={() => { setSnap(!snap); toast(snap ? "Snapping off" : "Snapping on: 5 ft grid and 15° turns"); }} title="Snap to grid" aria-label="Snap to grid"><Grid2x2 /></button>
            </div>
          )}
          <div className="zoom-ctl le-zoom">
            <button onClick={() => zoomAt(0.7)} aria-label="Zoom in"><Plus /></button>
            <button onClick={() => zoomAt(1 / 0.7)} aria-label="Zoom out"><Minus /></button>
            <button onClick={fitAll} aria-label="Show whole marina"><Maximize /></button>
          </div>
          <ScaleBar ppf={ppf} />
          <div className="le-hint">{hint}</div>
          {plus && <PlusMenu at={plus} onPick={(k) => addBranch(plus.key, plus.walk, k)} onClose={() => setPlus(null)} />}
        </div>

        <aside className="le-insp" aria-label="Details">
          <div className="le-insp-in">
            {review ? (
              <Review plan={review} onBack={() => setReview(null)} onPublish={confirmPublish} />
            ) : !edit ? (
              <PreviewPanel draft={draft} live={state.slips} onEdit={() => setMode("edit")} />
            ) : !selShape ? (
              <MarinaPanel
                shapes={shapes}
                dirty={dirty}
                onPick={(k) => { setSel({ ...NONE, dock: k }); const sh = shapeOf(k); if (sh) fitBox(sh.bbox, 80); }}
                onAdd={() => setSheet(true)}
                onDiscard={discard}
              />
            ) : sel.slip ? (
              <SlipPanel sh={selShape} placeKey={sel.slip} draft={draft} commit={commit} ensureSlip={ensureSlip} go={setSel} />
            ) : sel.walk ? (
              <WalkPanel sh={selShape} walkId={sel.walk} commit={commit} go={setSel} onBranch={addBranch} onRemove={removeWalkway} />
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

function Backdrop({ view, s, grid }: { view: View; s: number; grid: boolean }) {
  const big = 8000;
  return (
    <g>
      <rect x={view.x - big} y={view.y - big} width={view.w + big * 2} height={view.h + big * 2} fill="var(--le-water)" />
      {grid && (
        <>
          <defs>
            <pattern id="le-grid" width={10} height={10} patternUnits="userSpaceOnUse">
              <circle cx={0} cy={0} r={Math.max(0.3, 1.1 * s)} fill="var(--le-grid)" />
            </pattern>
          </defs>
          <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#le-grid)" />
        </>
      )}
      <rect x={view.x - big} y={-big} width={view.w + big * 2} height={big} fill="var(--le-land)" />
      <line x1={view.x - big} x2={view.x + view.w + big} y1={0} y2={0} stroke="var(--le-shore)" strokeWidth={Math.max(0.8, 2 * s)} />
      <text x={view.x + view.w - 18 * s} y={-14 * s} fontSize={11 * s} className="le-shore-t">SHORE</text>
    </g>
  );
}

const STATUS_FILL: Record<string, string> = { occupied: "#4A7FEF", vacant: "#6FD09A", reserved: "#F5D46E", maintenance: "#D9534F" };

function readable(a: number) {
  let x = ((a % 360) + 360) % 360;
  if (x > 90 && x <= 270) x -= 180;
  return x;
}

function DockDrawing({ sh, s, edit, selected, dim, sel, live }: { sh: DockShape; s: number; edit: boolean; selected: boolean; dim: boolean; sel: Sel; live: ReturnType<typeof useStore>["state"] }) {
  const key = (sh.dock as DraftDock).key;
  const liveIds = useMemo(() => new Map(live.slips.map((x) => [x.id, x])), [live.slips]);
  return (
    <g data-dock={key} opacity={dim ? 0.5 : 1} className={edit ? "le-dock" : ""}>
      {selected && !sel.walk && !sel.slip && sh.walkways.map((f) => {
        const c = mid(f), ext = (f.walkway.parentId ? f.width / 2 : 0) + f.width / 2 + 3;
        return <rect key={`h${f.walkway.id}`} x={-(f.length / 2 + ext)} y={-(f.width / 2 + 3)} width={f.length + ext * 2} height={f.width + 6} rx={(f.width + 6) / 2} fill="none" stroke="var(--le-accent)" strokeWidth={2 * s} strokeDasharray={`${5 * s} ${4 * s}`} transform={`translate(${c.x} ${c.y}) rotate(${f.angle})`} />;
      })}
      {sh.walkways.map((f) => {
        const c = mid(f), ext = f.walkway.parentId ? f.width / 2 : 0;
        const on = selected && sel.walk === f.walkway.id;
        return (
          <rect key={f.walkway.id} data-walk={f.walkway.id} className="le-walk"
            x={-(f.length / 2 + ext)} y={-f.width / 2} width={f.length + ext * 2} height={f.width} rx={Math.min(3, f.width / 2)}
            fill="var(--le-dock)" stroke={on ? "var(--le-accent)" : "none"} strokeWidth={3 * s}
            transform={`translate(${c.x} ${c.y}) rotate(${f.angle})`} />
        );
      })}
      {sh.origin.y > 0.5 && <line x1={sh.origin.x} y1={0} x2={sh.origin.x} y2={sh.origin.y} stroke="var(--le-dock)" strokeWidth={3} strokeDasharray="3 2" />}
      {sh.slips.map((p) => {
        const on = selected && sel.slip === p.key;
        const liveSlip = p.slip ? liveIds.get(p.slip.id) : undefined;
        const status = liveSlip ? liveStatus(live, liveSlip) : "vacant";
        const fill = edit ? "var(--le-tile)" : STATUS_FILL[status];
        const ink = edit ? "var(--ink)" : status === "vacant" || status === "reserved" ? "#1F2A24" : "#fff";
        const fs = Math.min(p.W * 0.42, p.L * 0.17, 6.5);
        const across = p.L < p.W * 1.4;
        const isNew = !p.slip || p.slip.id.startsWith("new:");
        return (
          <g key={p.key} data-slip={p.key} className="le-slip">
            <rect x={-p.L / 2} y={-p.W / 2} width={p.L} height={p.W} rx={2.4} fill={fill}
              stroke={edit ? (on ? "var(--ink)" : isNew ? "var(--le-accent)" : "var(--le-tile-line)") : "none"}
              strokeWidth={edit ? (on ? 2.4 * s : 1 * s) : 0} strokeDasharray={edit && isNew && !on ? `${3 * s} ${2 * s}` : undefined}
              transform={`translate(${p.c.x} ${p.c.y}) rotate(${p.angle})`} />
            <text className="le-lbl" fontSize={fs} fill={ink} transform={`translate(${p.c.x} ${p.c.y}) rotate(${readable(across ? p.angle + 90 : p.angle)})`}>{p.label}</text>
          </g>
        );
      })}
      <g data-badge={key} className="le-badge">
        <rect x={sh.badge.x - 8} y={sh.badge.y - 7} width={16} height={14} rx={4} fill="var(--ink)" />
        <text className="le-lbl" x={sh.badge.x} y={sh.badge.y + 0.3} fontSize={8} fill="#fff">{sh.dock.id}</text>
      </g>
    </g>
  );
}

function liveStatus(state: ReturnType<typeof useStore>["state"], s: Slip): string {
  if (s.maintenance) return "maintenance";
  if (s.statusOverride) return s.statusOverride;
  if (state.boats.some((b) => b.slipId === s.id) || state.reservations.some((r) => r.slipId === s.id && r.status === "Checked in")) return "occupied";
  return "vacant";
}

function Handles({ sh, s }: { sh: DockShape; s: number }) {
  const r = 7 * s;
  const root = sh.walkways[0];
  if (!root) return null;
  const right = { x: -root.left.x, y: -root.left.y };
  const tp = { x: sh.origin.x + right.x * 24, y: sh.origin.y + right.y * 24 };
  const ends = new Set(sh.layout.walkways.filter((w) => w.parentId && w.at === "end").map((w) => w.parentId));
  return (
    <g>
      <line x1={sh.origin.x} y1={sh.origin.y} x2={tp.x} y2={tp.y} stroke="var(--le-accent)" strokeWidth={1.5 * s} />
      <g data-turn="1" className="le-h-turn">
        <circle cx={tp.x} cy={tp.y} r={r * 1.3} fill="#fff" stroke="var(--le-accent)" strokeWidth={2 * s} />
        <g transform={`translate(${tp.x - 6 * s} ${tp.y - 6 * s}) scale(${0.5 * s})`} pointerEvents="none"><RotateCw color="var(--le-accent-ink)" strokeWidth={2.6} /></g>
      </g>
      {sh.walkways.map((f) => (
        <g key={f.walkway.id}>
          <circle data-end={f.walkway.id} className="le-h-end" cx={f.p1.x} cy={f.p1.y} r={r} fill="#fff" stroke="var(--ink)" strokeWidth={2 * s} />
          {f.walkway.centered && <circle data-end={f.walkway.id} className="le-h-end" cx={f.p0.x} cy={f.p0.y} r={r} fill="#fff" stroke="var(--ink)" strokeWidth={2 * s} />}
          {!ends.has(f.walkway.id) && <PlusButton f={f} s={s} />}
        </g>
      ))}
    </g>
  );
}

function PlusButton({ f, s }: { f: WalkGeom; s: number }) {
  const r = 8 * s;
  const p = { x: f.p1.x + f.dir.x * (24 * s + 4), y: f.p1.y + f.dir.y * (24 * s + 4) };
  return (
    <g data-plus={f.walkway.id} className="le-plus">
      <circle cx={p.x} cy={p.y} r={r} fill="var(--ink)" />
      <path d={`M${p.x - 3.5 * s} ${p.y}h${7 * s}M${p.x} ${p.y - 3.5 * s}v${7 * s}`} stroke="#fff" strokeWidth={1.8 * s} strokeLinecap="round" />
    </g>
  );
}

function ScaleBar({ ppf }: { ppf: number }) {
  const ft = [10, 25, 50, 100, 200, 500, 1000].find((o) => o * ppf >= 70) ?? 1000;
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
      <b>Add a walkway here</b>
      <BranchButtons onPick={onPick} />
    </div>
  );
}

/* ================================================================== */
/* Side panels                                                         */
/* ================================================================== */

type Commit = (fn: (d: Draft) => void) => void;
type Go = (s: Sel) => void;

function Crumbs({ sh, walk, slip, go }: { sh: DockShape; walk?: { id: string; name: string }; slip?: string; go: Go }) {
  const key = (sh.dock as DraftDock).key;
  return (
    <div className="le-crumbs">
      <button onClick={() => go(NONE)}>Marina</button><ChevronRight />
      {walk || slip ? <button onClick={() => go({ ...NONE, dock: key })}>{sh.dock.name}</button> : <span>{sh.dock.name}</span>}
      {walk && <><ChevronRight />{slip ? <button onClick={() => go({ dock: key, walk: walk.id, slip: null })}>{walk.name}</button> : <span>{walk.name}</span>}</>}
      {slip && <><ChevronRight /><span>{slip}</span></>}
    </div>
  );
}

function Num({ id, label, value, onChange, unit = "ft", min = 1, max = 2000, step = 1 }: { id: string; label: string; value: number; onChange: (v: number) => void; unit?: string; min?: number; max?: number; step?: number }) {
  const [v, setV] = useState(String(value));
  useEffect(() => setV(String(Math.round(value * 10) / 10)), [value]);
  const done = () => {
    const n = Number(v);
    if (v.trim() === "" || !isFinite(n)) return setV(String(value));
    const c = Math.min(max, Math.max(min, n));
    if (c !== value) onChange(c); else setV(String(value));
  };
  return (
    <div className="le-row">
      <label htmlFor={id}>{label}</label>
      <div className="le-unit">
        <input id={id} type="number" inputMode="decimal" value={v} min={min} max={max} step={step} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        <span>{unit}</span>
      </div>
    </div>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return <div className="le-sec">{title && <h3>{title}</h3>}{children}</div>;
}

const walkName = (l: DockLayout, id: string) => { const i = l.walkways.findIndex((w) => w.id === id); return i === 0 ? "Main walkway" : `Walkway ${i + 1}`; };

function sizeRange(sh: DockShape) {
  const lens = sh.slips.map((p) => p.L);
  if (!lens.length) return "no slips yet";
  const a = Math.min(...lens), b = Math.max(...lens);
  return a === b ? `${a} ft` : `${a}–${b} ft`;
}

function MarinaPanel({ shapes, dirty, onPick, onAdd, onDiscard }: { shapes: DockShape[]; dirty: boolean; onPick: (k: string) => void; onAdd: () => void; onDiscard: () => void }) {
  const [sure, setSure] = useState(false);
  const total = shapes.reduce((t, s) => t + s.slips.length, 0);
  const feet = Math.round(shapes.reduce((t, s) => t + s.walkways.reduce((u, w) => u + w.length, 0), 0));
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
                <span className="t"><b>{sh.dock.name}</b><span>{sh.layout.shape ?? "Custom"} · {sh.slips.length} slips</span></span>
                <ChevronRight className="chev" />
              </button>
            ))}
          </div>
        )}
        <button className="btn" onClick={onAdd}><Plus />Add a dock</button>
      </Section>
      <Section title="How it works">
        <ol className="le-tips">
          <li>Add a dock by picking the shape closest to yours.</li>
          <li>Drag docks into place and turn them with the round handle. Pull the end of a walkway to make it longer; slips fill in as it grows.</li>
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

function DockPanel({ sh, docks, commit, go, confirmDel, setConfirmDel, onDuplicate, onDelete, live }: {
  sh: DockShape; docks: DraftDock[]; commit: Commit; go: Go; confirmDel: boolean; setConfirmDel: (b: boolean) => void;
  onDuplicate: (k: string) => void; onDelete: (k: string) => void; live: ReturnType<typeof useStore>["state"];
}) {
  const d = sh.dock as DraftDock;
  const l = sh.layout;
  const [name, setName] = useState(d.name);
  const [letter, setLetter] = useState(d.id);
  useEffect(() => { setName(d.name); setLetter(d.id); }, [d.key, d.name, d.id]);
  const taken = docks.some((x) => x.key !== d.key && x.id === letter.trim().toUpperCase());
  const set = (fn: (x: DraftDock) => void) => commit((dr) => fn(dr.docks.find((x) => x.key === d.key)!));
  const busy = sh.slips.filter((p) => p.slip && liveUse(live, p.slip.id)).length;
  return (
    <>
      <Crumbs sh={sh} go={go} />
      <div className="le-head">
        <input className="le-letter" aria-label="Dock letter" maxLength={2} value={letter}
          onChange={(e) => setLetter(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          onBlur={() => { const v = letter.trim(); if (!v || taken) return setLetter(d.id); if (v !== d.id) set((x) => { if (x.name === `Dock ${x.id}`) x.name = `Dock ${v}`; x.id = v; }); }} />
        <div className="grow">
          <input className="le-name" aria-label="Dock name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { const v = name.trim(); if (!v) return setName(d.name); if (v !== d.name) set((x) => { x.name = v; }); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
          <div className="sub">{l.shape ?? "Custom"} · {sh.slips.length} slips · {sizeRange(sh)}</div>
        </div>
      </div>
      {taken && <div className="le-note warn">There's already a dock {letter}. Pick another letter.</div>}
      <Section title="Walkways">
        <div className="le-list">
          {l.walkways.map((w, i) => {
            const n = l.rows.filter((r) => r.walkwayId === w.id).reduce((t, r) => t + rowCount(r, w.length), 0);
            return (
              <button key={w.id} onClick={() => go({ dock: d.key, walk: w.id, slip: null })}>
                <span className="mini wk">{i + 1}</span>
                <span className="t"><b>{walkName(l, w.id)}</b><span>{Math.round(w.length)} ft · {n} slip{n === 1 ? "" : "s"}</span></span>
                <ChevronRight className="chev" />
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Slip numbers">
        <div className="seg">
          {([["alternate", "Odd left, even right"], ["downAndBack", "Down and back"]] as const).map(([k, label]) => (
            <button key={k} className={l.numbering === k ? "on" : ""} onClick={() => set((x) => { x.layout!.numbering = k; })}>{label}</button>
          ))}
        </div>
        <Num id="le-start" label={`Start at (${slipLabel(d.id, l.startAt)})`} unit="" value={l.startAt} min={1} max={999} onChange={(v) => set((x) => { x.layout!.startAt = Math.round(v); })} />
      </Section>
      <Section title="Position">
        <Num id="le-heading" label="Facing" unit="°" value={Math.round(l.heading)} min={-180} max={180} step={15} onChange={(v) => set((x) => { x.layout!.heading = v; })} />
        <div className="le-fine">0° points straight out from the shore. The round handle snaps to 15°; hold Alt to turn freely. Arrow keys nudge the dock.</div>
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
          <button className="btn sm danger" onClick={() => setConfirmDel(true)}><Trash2 />Delete dock</button>
        </div>
      )}
    </>
  );
}

function liveUse(state: ReturnType<typeof useStore>["state"], id: string) {
  return state.boats.some((b) => b.slipId === id) || state.reservations.some((r) => r.slipId === id && ["Pending", "Confirmed", "Checked in"].includes(r.status));
}

function WalkPanel({ sh, walkId, commit, go, onBranch, onRemove }: { sh: DockShape; walkId: string; commit: Commit; go: Go; onBranch: (k: string, w: string, kind: BranchKind) => void; onRemove: (k: string, w: string) => void }) {
  const d = sh.dock as DraftDock;
  const l = sh.layout;
  const w = l.walkways.find((x) => x.id === walkId);
  if (!w) return null;
  const name = walkName(l, w.id);
  const hasEnd = l.walkways.some((x) => x.parentId === w.id && x.at === "end");
  const setL = (fn: (x: DockLayout, d: Draft) => void) => commit((dr) => fn(dr.docks.find((x) => x.key === d.key)!.layout!, dr));
  const side = (s: "left" | "right") => {
    const r = l.rows.find((x) => x.walkwayId === w.id && x.side === s);
    const title = s === "left" ? "Left side" : "Right side";
    if (!r) {
      return (
        <div className="le-side">
          <div className="le-side-h"><b>{title}</b></div>
          <button className="btn sm" onClick={() => setL((x) => {
            const other = x.rows.find((y) => y.walkwayId === w.id);
            x.rows.push(newRow(w.id, s, other ? { slipWidth: other.slipWidth, slipLength: other.slipLength, startGap: other.startGap, endGap: other.endGap } : { startGap: w.parentId ? w.width / 2 + 6 : 6 }));
          })}><Plus />Add slips on this side</button>
        </div>
      );
    }
    const cnt = rowCount(r, w.length);
    const setR = (fn: (y: SlipRow, x: DockLayout, dr: Draft) => void) => setL((x, dr) => fn(x.rows.find((y) => y.id === r.id)!, x, dr));
    return (
      <div className="le-side">
        <div className="le-side-h"><b>{title}</b><button className="le-link" onClick={() => setL((x) => { x.rows = x.rows.filter((y) => y.id !== r.id); })}>Remove slips</button></div>
        <div className="le-row">
          <label>Slips</label>
          <div className="le-stepper">
            <button aria-label="One fewer slip" onClick={() => setR((y, x) => { y.fill = false; y.count = Math.max(0, cnt - 1); void x; })}>−</button>
            <output>{cnt}</output>
            <button aria-label="One more slip" onClick={() => setR((y, x) => {
              y.fill = false; y.count = cnt + 1;
              const need = y.startGap + y.count * y.slipWidth + y.endGap;
              const ww = x.walkways.find((z) => z.id === w.id)!;
              if (need > ww.length) ww.length = need;
            })}>+</button>
          </div>
        </div>
        <Num id={`le-sw-${s}`} label="Slip width" value={r.slipWidth} min={8} max={60} onChange={(v) => setR((y, _x, dr) => { y.slipWidth = v; for (const sl of dr.slips) if (sl.rowId === y.id) sl.width = Math.max(6, Math.round(v - 2)); })} />
        <Num id={`le-sl-${s}`} label="Slip length" value={r.slipLength} min={10} max={250} onChange={(v) => setR((y, _x, dr) => { y.slipLength = v; for (const sl of dr.slips) if (sl.rowId === y.id) sl.length = v; })} />
        <Num id={`le-sg-${s}`} label="Space before first slip" value={r.startGap} min={0} max={500} onChange={(v) => setR((y) => { y.startGap = v; })} />
        <div className="le-fine">{r.fill ? "Fills the walkway: slips are added as it gets longer." : <>Fixed at {r.count}. <button className="le-link" onClick={() => setR((y) => { y.fill = true; })}>Fill the walkway instead</button></>}</div>
      </div>
    );
  };
  return (
    <>
      <Crumbs sh={sh} walk={{ id: w.id, name }} go={go} />
      <div className="le-head"><span className="le-badge-walk">{l.walkways.indexOf(w) + 1}</span><div><h2>{name}</h2><div className="sub">{Math.round(w.length)} ft long, {w.width} ft wide</div></div></div>
      <Section>
        <Num id="le-wl" label="Length" value={w.length} min={10} max={2000} onChange={(v) => setL((x) => { x.walkways.find((y) => y.id === w.id)!.length = v; })} />
        <Num id="le-ww" label="Width" value={w.width} min={3} max={30} onChange={(v) => setL((x) => { x.walkways.find((y) => y.id === w.id)!.width = v; })} />
      </Section>
      <Section title="Slips">{side("left")}{side("right")}</Section>
      {!hasEnd && <Section title="Add a walkway at the end"><BranchButtons onPick={(k) => onBranch(d.key, w.id, k)} /></Section>}
      {w.parentId && <button className="btn danger" onClick={() => onRemove(d.key, w.id)}><Trash2 />Remove this walkway</button>}
    </>
  );
}

function SlipPanel({ sh, placeKey, draft, commit, ensureSlip, go }: { sh: DockShape; placeKey: string; draft: Draft; commit: Commit; ensureSlip: (d: Draft, key: string, p: PlacedSlip) => Slip; go: Go }) {
  const d = sh.dock as DraftDock;
  const p = sh.slips.find((x) => x.key === placeKey);
  if (!p) return null;
  const slip = draft.slips.find((x) => x.rowId === p.row.id && x.index === p.index);
  const spec = slip ?? defaultSlip(d.id, p.row, p.index, p.label, p.number, false);
  const set = (fn: (s: Slip) => void) => commit((dr) => {
    const shp = shapeDock(dr.docks.find((x) => x.key === d.key)!, dr.docks.find((x) => x.key === d.key)!.layout!, dr.slips);
    const pp = shp.slips.find((x) => x.key === placeKey)!;
    fn(ensureSlip(dr, d.key, pp));
  });
  const walk = walkName(sh.layout, p.row.walkwayId);
  const renamed = slip && !slip.id.startsWith("new:") && slip.id !== p.label;
  return (
    <>
      <Crumbs sh={sh} walk={{ id: p.row.walkwayId, name: walk }} slip={p.label} go={go} />
      <div className="le-head">
        <span className="le-badge-slip">{p.label}</span>
        <div><h2>Slip {p.label}</h2><div className="sub">{walk} · {p.side} side{!slip || slip.id.startsWith("new:") ? " · new" : ""}</div></div>
      </div>
      {renamed && <div className="le-note">Today this is slip {slip!.id}. Its boat, bookings and history move to {p.label} when you publish.</div>}
      <Section title="Size">
        <Num id="le-s-len" label="Max boat length" value={spec.length} min={8} max={250} onChange={(v) => set((s) => { s.length = v; })} />
        <Num id="le-s-beam" label="Max beam" value={spec.width} min={4} max={80} onChange={(v) => set((s) => { s.width = v; })} />
        <Num id="le-s-depth" label="Depth at low water" value={spec.depth} min={1} max={60} onChange={(v) => set((s) => { s.depth = v; })} />
      </Section>
      <Section title="Shore power">
        <div className="le-chips">
          {(["30A", "50A", "100A"] as Power[]).map((pw) => (
            <button key={pw} className={spec.power.includes(pw) ? "on" : ""} onClick={() => set((s) => { s.power = s.power.includes(pw) ? s.power.filter((x) => x !== pw) : [...s.power, pw].sort() as Power[]; })}>{pw}</button>
          ))}
        </div>
      </Section>
      <Section title="Water">
        <div className="le-chips">
          <button className={spec.water ? "on" : ""} onClick={() => set((s) => { s.water = true; })}>Water</button>
          <button className={!spec.water ? "on" : ""} onClick={() => set((s) => { s.water = false; })}>No water</button>
        </div>
      </Section>
      <div className="le-fine">The slip is drawn as long as its max boat length. Use, status and notes stay in Docks &amp; Slips and on the map.</div>
    </>
  );
}

function PreviewPanel({ draft, live, onEdit }: { draft: Draft; live: Slip[]; onEdit: () => void }) {
  const total = draft.docks.reduce((t, d) => t + shapeDock(d, d.layout!, draft.slips).slips.length, 0);
  return (
    <>
      <div className="le-head"><div><h2>Preview</h2><div className="sub">{draft.docks.length} docks · {total} slips (now {live.length})</div></div></div>
      <div className="le-note">Slips are colored by their status today. New slips show as available. Publish to make this the Marina Map.</div>
      <button className="btn" onClick={onEdit}>Back to editing</button>
    </>
  );
}

function Review({ plan, onBack, onPublish }: { plan: PublishPlan; onBack: () => void; onPublish: () => void }) {
  const renames = [...plan.slipRenames.entries()];
  const blocked = plan.blockers.length > 0;
  const nothing = !plan.added.length && !plan.removed.length && !renames.length;
  return (
    <>
      <div className="le-head"><div><h2>Publish layout</h2><div className="sub">Check what changes before it goes live</div></div></div>
      {blocked && (
        <div className="le-alert">
          <AlertTriangle />
          <div>
            <b>{plan.blockers.length === 1 ? "One slip is" : `${plan.blockers.length} slips are`} still in use</b>
            <span>Move these boats or bookings to other slips first, or keep these slips in the layout.</span>
            <ul>{plan.blockers.map((b) => <li key={b.slip.id}><b>{b.slip.id}</b>: {b.reason}</li>)}</ul>
          </div>
        </div>
      )}
      <div className="le-summary">
        {plan.added.length > 0 && <div><Plus /><span><b>{plan.added.length} new slip{plan.added.length === 1 ? "" : "s"}</b>{plan.added.length <= 8 ? `: ${plan.added.map((s) => s.id).join(", ")}` : ""}</span></div>}
        {plan.removed.length > 0 && <div><Minus /><span><b>{plan.removed.length} slip{plan.removed.length === 1 ? "" : "s"} removed</b>{plan.removed.length <= 8 ? `: ${plan.removed.map((s) => s.id).join(", ")}` : ""}</span></div>}
        {renames.length > 0 && (
          <div><RotateCw /><span><b>{renames.length} slip{renames.length === 1 ? "" : "s"} renumbered.</b> Boats, bookings, tasks and history move with them.
            <span className="le-renames">{renames.slice(0, 12).map(([a, b]) => <span key={a}>{a} → {b}</span>)}{renames.length > 12 && <span>and {renames.length - 12} more</span>}</span>
          </span></div>
        )}
        {nothing && <div><Check /><span>Docks moved or reshaped. Every slip keeps its number.</span></div>}
      </div>
      <div className="row">
        <button className="btn primary" disabled={blocked} onClick={onPublish}>Publish layout</button>
        <button className="btn" onClick={onBack}>Keep editing</button>
      </div>
      <div className="le-fine">After publishing, the Marina Map, Dock Walks, Availability and slip recommendations all use the new layout.</div>
    </>
  );
}

function TemplateSheet({ letter, onPick, onClose }: { letter: string; onPick: (k: TemplateKey) => void; onClose: () => void }) {
  const cards = useMemo(() => TEMPLATES.map((t) => {
    const layout = templateLayout(t.key, 0);
    const sh = shapeDock({ id: letter, name: "", description: "", layout }, layout, []);
    const b = sh.bbox;
    const m = 12;
    let vb = { x: b.x - m, y: -10, w: b.w + m * 2, h: b.y + b.h + m + 10 };
    const ar = 1.6;
    if (vb.w / vb.h > ar) { const nh = vb.w / ar; vb = { ...vb, h: nh }; } else { const nw = vb.h * ar; vb = { ...vb, x: vb.x - (nw - vb.w) / 2, w: nw }; }
    return { t, sh, vb };
  }), [letter]);
  return (
    <div className="le-sheet-bg" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="le-sheet" role="dialog" aria-label={`Add dock ${letter}`}>
        <div className="le-sheet-h">
          <div className="grow"><h2>Add dock {letter}</h2><p>Pick the closest shape. You can bend, stretch and add to it afterwards.</p></div>
          <button className="icon-btn plain" onClick={onClose} aria-label="Close"><X /></button>
        </div>
        <div className="le-tpls">
          {cards.map(({ t, sh, vb }) => (
            <button key={t.key} className="le-tpl" onClick={() => onPick(t.key)}>
              <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
                <rect x={vb.x} y={vb.y} width={vb.w} height={10} fill="var(--le-land)" />
                {sh.walkways.map((f) => { const c = mid(f), ext = f.walkway.parentId ? f.width / 2 : 0; return <rect key={f.walkway.id} x={-(f.length / 2 + ext)} y={-f.width / 2} width={f.length + ext * 2} height={f.width} rx={2} fill="var(--le-dock)" transform={`translate(${c.x} ${c.y}) rotate(${f.angle})`} />; })}
                {sh.slips.map((p) => <rect key={p.key} x={-p.L / 2} y={-p.W / 2} width={p.L} height={p.W} rx={2} fill="#fff" stroke="var(--le-tile-line)" strokeWidth={0.8} transform={`translate(${p.c.x} ${p.c.y}) rotate(${p.angle})`} />)}
              </svg>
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
    return ready.docks.map((d) => shapeDock(d, d.layout!, ready.slips.filter((s) => s.dockId === d.id)));
  }, [state.docks, state.slips]);
  const b = unionBox(shapes.map((s) => s.bbox));
  const m = 16;
  const vb = { x: b.x - m, y: Math.min(b.y, -20) - m, w: b.w + m * 2, h: b.h + m * 2 + Math.max(0, b.y + 20) };
  return (
    <Link to="/settings/docks/layout" className="card le-card" aria-label="Edit the marina layout">
      <svg viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="var(--le-water)" />
        <rect x={vb.x} y={vb.y} width={vb.w} height={-vb.y} fill="var(--le-land)" />
        {shapes.map((sh) => (
          <g key={sh.dock.id}>
            {sh.walkways.map((f) => { const c = mid(f), ext = f.walkway.parentId ? f.width / 2 : 0; return <rect key={f.walkway.id} x={-(f.length / 2 + ext)} y={-f.width / 2} width={f.length + ext * 2} height={f.width} rx={2} fill="var(--le-dock)" transform={`translate(${c.x} ${c.y}) rotate(${f.angle})`} />; })}
            {sh.slips.map((p) => <rect key={p.key} x={-p.L / 2} y={-p.W / 2} width={p.L} height={p.W} rx={2.4} fill="#fff" stroke="var(--le-tile-line)" strokeWidth={0.8} transform={`translate(${p.c.x} ${p.c.y}) rotate(${p.angle})`} />)}
            <rect x={sh.badge.x - 8} y={sh.badge.y - 7} width={16} height={14} rx={4} fill="var(--ink)" />
            <text className="le-lbl" x={sh.badge.x} y={sh.badge.y + 0.3} fontSize={8} fill="#fff">{sh.dock.id}</text>
          </g>
        ))}
      </svg>
      <div className="le-card-foot">
        <div><b>Marina layout</b><span>{shapes.length} docks · {shapes.reduce((t, s) => t + s.slips.length, 0)} slips. Change dock shapes, add docks and place slips.</span></div>
        <span className="btn primary"><PenLine />Edit layout</span>
      </div>
    </Link>
  );
}
