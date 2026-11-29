import type { Dock, DockLayout, Power, Slip, SlipRow, Walkway } from "../data/types";

/*
 * Marina layout geometry, shared by the Marina Map and the layout editor.
 * Everything here is in feet, with the shore along y = 0 and the water below it.
 */

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

const DEG = Math.PI / 180;
const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });

/** gap left between neighbouring slips, so the tiles read as separate berths */
export const SLIP_GAP = 2.6;
/** distance from the dock's shore point to its letter badge */
export const BADGE_OFFSET = 15;

export interface WalkGeom {
  walkway: Walkway;
  /** start and end of the centre line */
  p0: Pt;
  p1: Pt;
  dir: Pt;
  /** unit vector pointing to the walkway's left side on the map */
  left: Pt;
  /** absolute angle of the walkway in degrees (0 = east, 90 = south, away from shore) */
  angle: number;
  length: number;
  width: number;
}

export interface PlacedSlip {
  /** `${rowId}:${index}` */
  key: string;
  row: SlipRow;
  index: number;
  side: "left" | "right";
  /** centre of the tile */
  c: Pt;
  /** angle of the tile's long axis, pointing away from the walkway */
  angle: number;
  /** along the long axis (max boat length) and across it */
  L: number;
  W: number;
  number: number;
  label: string;
  /** the slip record in this place, if there is one yet */
  slip?: Slip;
  /** axis-aligned box around the tile */
  box: Rect;
}

export interface DockShape {
  dock: Dock;
  layout: DockLayout;
  walkways: WalkGeom[];
  slips: PlacedSlip[];
  /** slips of this dock that have no place in the layout (their row is gone or got shorter) */
  orphans: Slip[];
  origin: Pt;
  badge: Pt;
  bbox: Rect;
}

export const pad2 = (n: number) => String(n).padStart(2, "0");
export const slipLabel = (dockId: string, n: number) => `${dockId}-${pad2(n)}`;

export function rowCount(row: SlipRow, walkLength: number) {
  if (!row.fill) return Math.max(0, row.count);
  return Math.max(0, Math.floor((walkLength - row.startGap - row.endGap) / row.slipWidth));
}

export function walkwayFrames(l: DockLayout): Map<string, WalkGeom> {
  const out = new Map<string, WalkGeom>();
  for (const w of l.walkways) {
    let att: Pt;
    let angle: number;
    if (!w.parentId) {
      att = { x: l.x, y: l.y };
      angle = l.heading + 90;
    } else {
      const p = out.get(w.parentId);
      if (!p) continue;
      att = add(p.p0, mul(p.dir, w.at === "end" ? p.length : Math.min(Math.max(0, w.at), p.length)));
      angle = p.angle + w.turn;
    }
    const dir = { x: Math.cos(angle * DEG), y: Math.sin(angle * DEG) };
    const p0 = add(att, mul(dir, w.centered ? -w.length / 2 : 0));
    out.set(w.id, { walkway: w, p0, p1: add(p0, mul(dir, w.length)), dir, left: { x: -dir.y, y: dir.x }, angle, length: w.length, width: w.width });
  }
  return out;
}

function rotBox(c: Pt, angle: number, L: number, W: number): Rect {
  const ca = Math.abs(Math.cos(angle * DEG)), sa = Math.abs(Math.sin(angle * DEG));
  const hw = (L * ca + W * sa) / 2, hh = (L * sa + W * ca) / 2;
  return { x: c.x - hw, y: c.y - hh, w: hw * 2, h: hh * 2 };
}

/** Where every slip of a dock goes, numbered in walking order. */
export function shapeDock(dock: Dock, layout: DockLayout, slips: Slip[]): DockShape {
  const F = walkwayFrames(layout);
  const byPlace = new Map<string, Slip>();
  for (const s of slips) if (s.rowId != null && s.index != null) byPlace.set(`${s.rowId}:${s.index}`, s);

  const placed: PlacedSlip[] = [];
  for (const row of layout.rows) {
    const f = F.get(row.walkwayId);
    if (!f) continue;
    const n = mul(f.left, row.side === "left" ? 1 : -1);
    const angle = Math.atan2(n.y, n.x) / DEG;
    const count = rowCount(row, f.length);
    for (let i = 0; i < count; i++) {
      const slip = byPlace.get(`${row.id}:${i}`);
      const L = slip?.length ?? row.slipLength;
      const W = Math.max(4, row.slipWidth - SLIP_GAP);
      const along = row.startGap + i * row.slipWidth + row.slipWidth / 2;
      const c = add(add(f.p0, mul(f.dir, along)), mul(n, f.width / 2 + 1 + L / 2));
      placed.push({ key: `${row.id}:${i}`, row, index: i, side: row.side, c, angle, L, W, number: 0, label: "", slip, box: rotBox(c, angle, L, W) });
    }
  }

  // number in walking order: walkway by walkway, then side by side
  let num = Math.max(1, Math.round(layout.startAt || 1));
  for (const w of layout.walkways) {
    const left = placed.filter((p) => p.row.walkwayId === w.id && p.side === "left");
    const right = placed.filter((p) => p.row.walkwayId === w.id && p.side === "right");
    const order = layout.numbering === "alternate"
      ? Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [left[i], right[i]]).flat().filter(Boolean)
      : [...left, ...right.reverse()];
    for (const p of order) { p.number = num; p.label = slipLabel(dock.id, num); num++; }
  }

  const keys = new Set(placed.map((p) => p.key));
  const orphans = slips.filter((s) => s.rowId == null || s.index == null || !keys.has(`${s.rowId}:${s.index}`));

  const walkways = layout.walkways.map((w) => F.get(w.id)).filter((x): x is WalkGeom => !!x);
  const root = walkways[0];
  const origin = { x: layout.x, y: layout.y };
  const badge = root ? add(root.p0, mul(root.dir, -BADGE_OFFSET)) : origin;

  let x0 = badge.x - 10, y0 = badge.y - 10, x1 = badge.x + 10, y1 = badge.y + 10;
  const grow = (r: Rect) => { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); };
  for (const f of walkways) { grow(rotBox(mid(f), f.angle, f.length + f.width, f.width)); }
  for (const p of placed) grow(p.box);
  return { dock, layout, walkways, slips: placed, orphans, origin, badge, bbox: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}

export const mid = (f: WalkGeom): Pt => add(f.p0, mul(f.dir, f.length / 2));

/* ------------------------------------------------------------------ */
/* Docks saved before the editor existed                               */
/* ------------------------------------------------------------------ */

const LEGACY_SLIP_WIDTH = 16;

/** A straight dock, out from the shore, with today's left and right slips on it. */
function legacyLayout(dockId: string, slips: Slip[], x: number): { layout: DockLayout; slips: Slip[] } {
  const left = slips.filter((s) => s.side === "left").sort((a, b) => a.number - b.number);
  const right = slips.filter((s) => s.side !== "left").sort((a, b) => a.number - b.number);
  const rows = Math.max(left.length, right.length, 1);
  const startGap = 6;
  const walk: Walkway = { id: `${dockId}~w`, at: 0, turn: 0, length: startGap + rows * LEGACY_SLIP_WIDTH + 6, width: 8 };
  const mk = (side: "left" | "right", list: Slip[]): SlipRow => ({
    id: `${dockId}~${side === "left" ? "L" : "R"}`, walkwayId: walk.id, side, startGap, endGap: 6,
    slipWidth: LEGACY_SLIP_WIDTH, slipLength: Math.max(30, ...list.map((s) => s.length)), fill: false, count: list.length,
  });
  const lr = mk("left", left), rr = mk("right", right);
  const placedSlips = [
    ...left.map((s, i) => ({ ...s, rowId: lr.id, index: i })),
    ...right.map((s, i) => ({ ...s, rowId: rr.id, index: i })),
  ];
  return {
    layout: { x, y: 0, heading: 0, walkways: [walk], rows: [lr, rr].filter((r) => r.count > 0 || r.side === "left"), numbering: "alternate", startAt: 1, shape: "Straight" },
    slips: placedSlips,
  };
}

function maxLen(list: Slip[]) { return list.length ? Math.max(...list.map((s) => s.length)) : 30; }

/**
 * Gives every dock a layout and every slip a place, without saving anything.
 * - Docks without a layout become straight docks, placed side by side to the right of the others.
 * - A slip without a place (for example one added in Settings) joins the end of a row on its dock.
 * - Rows are made long enough to hold every slip they own, so no slip ever disappears from the map.
 */
export function ensureLayouts(docks: Dock[], slips: Slip[]): { docks: Dock[]; slips: Slip[] } {
  const slipsByDock = new Map<string, Slip[]>();
  for (const s of slips) { const l = slipsByDock.get(s.dockId); if (l) l.push(s); else slipsByDock.set(s.dockId, [s]); }

  let right = 30;
  for (const d of docks) if (d.layout) {
    const sh = shapeDock(d, d.layout, []);
    right = Math.max(right, sh.bbox.x + sh.bbox.w + 30);
  }

  const outDocks: Dock[] = [];
  const outSlips: Slip[] = [];
  for (const d of docks) {
    const own = slipsByDock.get(d.id) ?? [];
    if (!d.layout) {
      const lefts = own.filter((s) => s.side === "left"), rights = own.filter((s) => s.side !== "left");
      const x = right + maxLen(lefts) + 5;
      const { layout, slips: placed } = legacyLayout(d.id, own, x);
      right = x + 5 + maxLen(rights) + 32;
      outDocks.push({ ...d, layout });
      outSlips.push(...placed);
      continue;
    }
    // keep every slip of a laid-out dock on the map
    const layout: DockLayout = { ...d.layout, rows: d.layout.rows.map((r) => ({ ...r })), walkways: d.layout.walkways.map((w) => ({ ...w })) };
    const rowsById = new Map(layout.rows.map((r) => [r.id, r]));
    const used = new Map<string, Set<number>>();
    const homeless: Slip[] = [];
    for (const s of own) {
      const r = s.rowId ? rowsById.get(s.rowId) : undefined;
      if (!r || s.index == null || used.get(r.id)?.has(s.index)) { homeless.push(s); continue; }
      (used.get(r.id) ?? used.set(r.id, new Set()).get(r.id)!).add(s.index);
      outSlips.push(s);
    }
    for (const s of homeless.sort((a, b) => a.number - b.number)) {
      let r = [...layout.rows].reverse().find((x) => x.side === s.side) ?? layout.rows[layout.rows.length - 1];
      if (!r) {
        const w = layout.walkways[0];
        if (!w) continue;
        r = { id: `${d.id}~${s.side === "left" ? "L" : "R"}`, walkwayId: w.id, side: s.side, startGap: 6, endGap: 6, slipWidth: LEGACY_SLIP_WIDTH, slipLength: s.length, fill: false, count: 0 };
        layout.rows.push(r); rowsById.set(r.id, r);
      }
      const taken = used.get(r.id) ?? used.set(r.id, new Set()).get(r.id)!;
      let i = 0; while (taken.has(i)) i++;
      taken.add(i);
      outSlips.push({ ...s, rowId: r.id, index: i });
    }
    const F = walkwayFrames(layout);
    for (const r of layout.rows) {
      const taken = used.get(r.id);
      if (!taken?.size) continue;
      const need = Math.max(...taken) + 1;
      const w = layout.walkways.find((x) => x.id === r.walkwayId);
      const f = F.get(r.walkwayId);
      if (!w || !f || rowCount(r, f.length) >= need) continue;
      r.fill = false; r.count = need;
      w.length = Math.max(w.length, r.startGap + need * r.slipWidth + r.endGap);
    }
    outDocks.push({ ...d, layout });
  }
  // slips on docks that no longer exist stay in the data but are not drawn
  const dockIds = new Set(docks.map((d) => d.id));
  for (const s of slips) if (!dockIds.has(s.dockId)) outSlips.push(s);
  return { docks: outDocks, slips: outSlips };
}

/** Every dock shaped, plus the box around the whole marina. */
export function shapeMarina(docks: Dock[], slips: Slip[]) {
  const ready = ensureLayouts(docks, slips);
  const byDock = new Map<string, Slip[]>();
  for (const s of ready.slips) { const l = byDock.get(s.dockId); if (l) l.push(s); else byDock.set(s.dockId, [s]); }
  const shapes = ready.docks.map((d) => shapeDock(d, d.layout!, byDock.get(d.id) ?? []));
  return { shapes, bbox: unionBox(shapes.map((s) => s.bbox)) };
}

export function unionBox(boxes: Rect[]): Rect {
  if (!boxes.length) return { x: 0, y: -20, w: 300, h: 200 };
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/* ------------------------------------------------------------------ */
/* Shapes to start from                                                */
/* ------------------------------------------------------------------ */

let seq = 0;
export const lid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newRow(walkwayId: string, side: "left" | "right", o: Partial<SlipRow> = {}): SlipRow {
  return { id: lid("r"), walkwayId, side, startGap: 4, endGap: 4, slipWidth: 16, slipLength: 36, fill: true, count: 0, ...o };
}
export function newWalkway(o: Partial<Walkway> = {}): Walkway {
  return { id: lid("w"), at: 0, turn: 0, length: 100, width: 8, ...o };
}

export type TemplateKey = "straight" | "l" | "t" | "u" | "main" | "blank";

export const TEMPLATES: { key: TemplateKey; name: string; desc: string; make: () => Pick<DockLayout, "walkways" | "rows" | "shape"> }[] = [
  { key: "straight", name: "Straight", desc: "One walkway with slips on both sides", make() {
    const a = newWalkway({ length: 150 });
    return { shape: "Straight", walkways: [a], rows: [newRow(a.id, "left", { startGap: 10 }), newRow(a.id, "right", { startGap: 10 })] };
  } },
  { key: "l", name: "L-shape", desc: "A walkway that turns at the end", make() {
    const a = newWalkway({ length: 120 });
    const b = newWalkway({ parentId: a.id, at: "end", turn: -90, length: 110 });
    return { shape: "L-shape", walkways: [a, b], rows: [
      newRow(a.id, "left", { startGap: 10, endGap: 8 }), newRow(a.id, "right", { startGap: 10, endGap: 8 }),
      newRow(b.id, "left", { startGap: 8, slipLength: 40 }), newRow(b.id, "right", { startGap: 46, slipLength: 40 }),
    ] };
  } },
  { key: "t", name: "T-shape", desc: "A stem with a wide head for big boats", make() {
    const a = newWalkway({ length: 130 });
    const b = newWalkway({ parentId: a.id, at: "end", turn: 90, centered: true, length: 150, width: 10 });
    return { shape: "T-shape", walkways: [a, b], rows: [
      newRow(a.id, "left", { startGap: 10, endGap: 8 }), newRow(a.id, "right", { startGap: 10, endGap: 8 }),
      newRow(b.id, "right", { startGap: 3, endGap: 3, slipWidth: 22, slipLength: 55 }),
    ] };
  } },
  { key: "u", name: "U-shape", desc: "Two arms joined by a main walkway", make() {
    const s = newWalkway({ length: 24 });
    const h = newWalkway({ parentId: s.id, at: "end", turn: -90, centered: true, length: 170 });
    const l1 = newWalkway({ parentId: h.id, at: 0, turn: 90, length: 130 });
    const l2 = newWalkway({ parentId: h.id, at: "end", turn: 90, length: 130 });
    return { shape: "U-shape", walkways: [s, h, l1, l2], rows: [
      newRow(l1.id, "left", { startGap: 8 }), newRow(l1.id, "right", { startGap: 8, slipLength: 32 }),
      newRow(h.id, "left", { startGap: 40, endGap: 40, slipWidth: 15, slipLength: 34 }),
      newRow(l2.id, "left", { startGap: 8, slipLength: 32 }), newRow(l2.id, "right", { startGap: 8 }),
    ] };
  } },
  { key: "main", name: "Main walkway", desc: "A long walkway with finger docks", make() {
    const s = newWalkway({ length: 24 });
    const h = newWalkway({ parentId: s.id, at: "end", turn: -90, centered: true, length: 250, width: 10 });
    const walkways = [s, h];
    const rows: SlipRow[] = [];
    for (const at of [20, 85, 150, 215]) {
      const f = newWalkway({ parentId: h.id, at, turn: 90, length: 90, width: 6 });
      walkways.push(f);
      rows.push(newRow(f.id, "left", { startGap: 7, slipWidth: 14, slipLength: 26 }), newRow(f.id, "right", { startGap: 7, slipWidth: 14, slipLength: 26 }));
    }
    return { shape: "Main walkway", walkways, rows };
  } },
  { key: "blank", name: "Just a walkway", desc: "Start empty and add slips yourself", make() {
    const a = newWalkway({ length: 80 });
    return { shape: "Custom", walkways: [a], rows: [] };
  } },
];

export function templateLayout(key: TemplateKey, x: number): DockLayout {
  const t = TEMPLATES.find((x) => x.key === key)!.make();
  return { x, y: 0, heading: 0, numbering: "alternate", startAt: 1, ...t };
}

/** Specs for a slip that a row just created. */
export function defaultSlip(dockId: string, row: SlipRow, index: number, label: string, number: number, transient: boolean): Slip {
  const power: Power[] = row.slipLength >= 45 ? ["50A", "100A"] : row.slipLength >= 32 ? ["30A", "50A"] : ["30A"];
  return {
    id: label, dockId, number, side: row.side, rowId: row.id, index,
    length: row.slipLength, width: Math.max(6, Math.round(row.slipWidth - 2)), depth: Math.max(6, Math.round(row.slipLength / 4.5)),
    power, water: true, type: transient ? "transient" : "annual", notes: "",
  };
}
