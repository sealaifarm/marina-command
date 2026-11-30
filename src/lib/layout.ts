import type { Dock, DockLayout, MapArea, Power, Slip, SlipNumbering, SlipRow, SlipSize, Walkway } from "../data/types";

/*
 * Marina layout geometry, shared by the Marina Map and the layout editor.
 * Everything is in feet on one flat plane for the whole marina; y grows down the map.
 * A walkway is a straight segment (end 1 → end 2) with a width. Slips sit in rows along its sides.
 */

export interface Pt { x: number; y: number }
export interface Rect { x: number; y: number; w: number; h: number }

const DEG = Math.PI / 180;
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const len = (a: Pt) => Math.hypot(a.x, a.y);

/** gap left between neighbouring slips, so the tiles read as separate berths */
export const SLIP_GAP = 2.6;
/** how far a slip tile starts from the edge of its walkway */
const SLIP_OFFSET = 1;
/** distance from a dock's first walkway to its letter badge */
export const BADGE_OFFSET = 15;
export const DEFAULT_SIZE: SlipSize = { length: 36, beam: 14, depth: 8 };

export interface WalkGeom {
  walkway: Walkway;
  p0: Pt;
  p1: Pt;
  /** unit vector from end 1 to end 2 */
  dir: Pt;
  /** unit vector to the walkway's left side, walking from end 1 to end 2 */
  left: Pt;
  /** angle of end 1 → end 2 in degrees (0 = right on the map, 90 = down) */
  angle: number;
  length: number;
  width: number;
}

export interface PlacedSlip {
  /** `${rowId}:${index}` */
  key: string;
  row: SlipRow;
  /** slot along the row; slots blocked by another walkway are left out, so numbers can skip slots but slots never shift */
  index: number;
  side: "left" | "right";
  c: Pt;
  /** angle of the tile's long axis, pointing away from the walkway */
  angle: number;
  /** along the long axis (max boat length) and across it */
  L: number;
  W: number;
  number: number;
  label: string;
  slip?: Slip;
  /** the slip's size, or the dock's defaults for a slot without a slip yet */
  size: SlipSize;
  /** side-tie berths: which way the bow points, along the tile's W axis (+1 or -1 in the tile's own frame) */
  bow?: 1 | -1;
  /** an existing slip that overlaps a walkway or another slip; it stays put (slips never vanish) and is drawn as a warning */
  clash?: boolean;
  box: Rect;
}

export interface DockShape {
  dock: Dock;
  layout: DockLayout;
  walkways: WalkGeom[];
  slips: PlacedSlip[];
  badge: Pt;
  center: Pt;
  bbox: Rect;
}

export const padNum = (n: number, digits: number) => String(n).padStart(Math.max(1, digits), "0");

export function defaultNumbering(dockId: string): SlipNumbering {
  return { scheme: "alternate", prefix: dockId, separator: "-", start: 1, digits: 2, startSide: "right" };
}
export const slipLabel = (nb: SlipNumbering, n: number) => `${nb.prefix}${nb.prefix ? nb.separator : ""}${padNum(n, nb.digits)}`;

/** space left between side-tie boats, ft */
export const TIE_GAP = 4;
/** space a slip takes along its walkway, by slot */
export type Extent = (i: number) => number;

/** space slot `i` takes along the walkway, for bow-in slips */
export const slotWidth = (row: SlipRow, i: number) => row.widths?.[i] ?? row.slipWidth;

/**
 * How much walkway each slot of a row takes. Bow-in slips: their width. Side-tie berths: the boat length they take, plus a gap.
 * `slipAt` gives the slip living in a slot, if any; empty slots use the dock's defaults.
 */
export function rowExtent(row: SlipRow, dock: Dock, slipAt?: (i: number) => Slip | undefined): Extent {
  if (row.sideTie) { const d = dockDefaults(dock).length; return (i) => (slipAt?.(i)?.length ?? d) + TIE_GAP; }
  return (i) => slotWidth(row, i);
}

/** where slot `i` starts, measured from the walkway's end 1 */
export function slotStart(row: SlipRow, i: number, ext: Extent = (j) => slotWidth(row, j)) {
  let a = row.startGap;
  for (let j = 0; j < i; j++) a += ext(j);
  return a;
}
/** walkway length `count` slots need, gaps included */
export const rowSpan = (row: SlipRow, count: number, ext?: Extent) => slotStart(row, count, ext) + row.endGap;

export function rowSlots(row: SlipRow, walkLength: number, ext?: Extent) {
  if (!row.fill) return Math.max(0, row.count);
  if (!ext && (!row.widths || !Object.keys(row.widths).length)) return Math.max(0, Math.floor((walkLength - row.startGap - row.endGap) / row.slipWidth + 1e-9));
  const e = ext ?? ((j: number) => slotWidth(row, j));
  let n = 0, a = row.startGap;
  while (n < 2000 && a + e(n) + row.endGap <= walkLength + 1e-9) { a += e(n); n++; }
  return n;
}

/** which way side-tie bows point: +1 toward end 2 of the walkway, -1 toward end 1 */
export const bowToward = (row: SlipRow) => ((row.side === "right") === (row.sideTie === "port") ? 1 : -1);

export function walkGeom(w: Walkway): WalkGeom {
  const p0 = { x: w.x1, y: w.y1 }, p1 = { x: w.x2, y: w.y2 };
  const d = sub(p1, p0);
  const l = Math.max(0.001, len(d));
  const dir = mul(d, 1 / l);
  return { walkway: w, p0, p1, dir, left: { x: dir.y, y: -dir.x }, angle: Math.atan2(dir.y, dir.x) / DEG, length: l, width: w.width };
}
export const mid = (f: WalkGeom): Pt => add(f.p0, mul(f.dir, f.length / 2));

function rotBox(c: Pt, angle: number, L: number, W: number): Rect {
  const ca = Math.abs(Math.cos(angle * DEG)), sa = Math.abs(Math.sin(angle * DEG));
  const hw = (L * ca + W * sa) / 2, hh = (L * sa + W * ca) / 2;
  return { x: c.x - hw, y: c.y - hh, w: hw * 2, h: hh * 2 };
}

/* ---------- distances, for snapping and for keeping slips off walkways ---------- */

export function closestOnSegment(p: Pt, a: Pt, b: Pt): { pt: Pt; t: number; d: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  const pt = add(a, mul(ab, t));
  return { pt, t, d: len(sub(p, pt)) };
}

function segsCross(a: Pt, b: Pt, c: Pt, d: Pt) {
  const o = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

function segSegDist(a: Pt, b: Pt, c: Pt, d: Pt) {
  if (segsCross(a, b, c, d)) return 0;
  return Math.min(closestOnSegment(a, c, d).d, closestOnSegment(b, c, d).d, closestOnSegment(c, a, b).d, closestOnSegment(d, a, b).d);
}

/** does a slip tile overlap a walkway (a segment with a width)? */
function tileHitsWalkway(c: Pt, angle: number, L: number, W: number, f: WalkGeom) {
  const u = { x: Math.cos(angle * DEG), y: Math.sin(angle * DEG) }, v = { x: -u.y, y: u.x };
  // shrink the tile a little so a walkway just touching its outer end doesn't count
  const hl = L / 2 - 0.5, hw = W / 2 - 0.3;
  const corners = [add(add(c, mul(u, hl)), mul(v, hw)), add(add(c, mul(u, hl)), mul(v, -hw)), add(add(c, mul(u, -hl)), mul(v, -hw)), add(add(c, mul(u, -hl)), mul(v, hw))];
  const r = f.width / 2;
  // walkway centre inside the tile
  const local = (p: Pt) => { const q = sub(p, c); return { x: dot(q, u), y: dot(q, v) }; };
  for (const p of [f.p0, f.p1, mid(f)]) { const l = local(p); if (Math.abs(l.x) <= hl + r && Math.abs(l.y) <= hw + r) { if (Math.abs(l.x) <= hl && Math.abs(l.y) <= hw) return true; } }
  for (let i = 0; i < 4; i++) if (segSegDist(corners[i], corners[(i + 1) % 4], f.p0, f.p1) < r) return true;
  return false;
}

/** do two slip tiles overlap? (separating axis test, tiles shrunk a little so neighbours may touch) */
type Tile = { c: Pt; angle: number; L: number; W: number; box: Rect };
function tilesOverlap(a: Tile, b: Tile) {
  if (a.box.x > b.box.x + b.box.w || b.box.x > a.box.x + a.box.w || a.box.y > b.box.y + b.box.h || b.box.y > a.box.y + a.box.h) return false;
  const axes = (t: Tile) => { const u = { x: Math.cos(t.angle * DEG), y: Math.sin(t.angle * DEG) }; return [u, { x: -u.y, y: u.x }]; };
  const corners = (t: Tile) => {
    const [u, v] = axes(t);
    const hl = t.L / 2 - 0.6, hw = t.W / 2 - 0.4;
    return [add(add(t.c, mul(u, hl)), mul(v, hw)), add(add(t.c, mul(u, hl)), mul(v, -hw)), add(add(t.c, mul(u, -hl)), mul(v, -hw)), add(add(t.c, mul(u, -hl)), mul(v, hw))];
  };
  const ca = corners(a), cb = corners(b);
  for (const ax of [...axes(a), ...axes(b)]) {
    const pa = ca.map((p) => dot(p, ax)), pb = cb.map((p) => dot(p, ax));
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}

/* ---------- shaping a dock ---------- */

export const dockDefaults = (dock: Dock): SlipSize => dock.defaults ?? DEFAULT_SIZE;

/** a slip's own size; a slot without a slip yet takes the dock's defaults */
export function slipSize(dock: Dock, slip: Slip | undefined): SlipSize {
  return slip ? { length: slip.length, beam: slip.width, depth: slip.depth } : dockDefaults(dock);
}

/**
 * Where every slip of a dock goes, numbered in walking order.
 * `others`: walkways of the whole marina; a slip slot that one of them crosses is left out, as is one that overlaps
 * a slip placed before it or one in `avoid` (slips of docks shaped earlier),
 * A slip that already exists is never left out: it keeps its place and is marked `clash` (not on the map, `keepFilled`).
 */
export function shapeDock(dock: Dock, layout: DockLayout, slips: Slip[], others: WalkGeom[] = [], keepFilled = false, avoid: PlacedSlip[] = []): DockShape {
  const walkways = layout.walkways.map(walkGeom);
  const F = new Map(walkways.map((f) => [f.walkway.id, f]));
  const byPlace = new Map<string, Slip>();
  for (const s of slips) if (s.rowId != null && s.index != null) byPlace.set(`${s.rowId}:${s.index}`, s);

  const placed: PlacedSlip[] = [];
  for (const row of layout.rows) {
    const f = F.get(row.walkwayId);
    if (!f) continue;
    const n = mul(f.left, row.side === "left" ? 1 : -1);
    const angle = Math.atan2(n.y, n.x) / DEG;
    const ext = rowExtent(row, dock, (i) => byPlace.get(`${row.id}:${i}`));
    const count = rowSlots(row, f.length, ext);
    const tie = !!row.sideTie;
    // the tile's own W axis runs along the walkway; bows of side-tie boats point along it
    const yAxis = { x: -Math.sin(angle * DEG), y: Math.cos(angle * DEG) };
    const bow = tie ? ((dot(mul(f.dir, bowToward(row)), yAxis) > 0 ? 1 : -1) as 1 | -1) : undefined;
    const span = Array.from({ length: count }, (_, i) => ext(i)).reduce((t, x) => t + x, 0);
    let start = row.align === "center" ? (f.length - span) / 2 : row.align === "end" ? f.length - row.endGap - span : row.startGap;
    for (let i = 0; i < count; i++) {
      const sw = ext(i);
      const mv = row.moves?.[i];
      const along = start + sw / 2 + (mv?.a ?? 0);
      start += sw;
      const slip = byPlace.get(`${row.id}:${i}`);
      const size = slipSize(dock, slip);
      // bow-in: as long as the boat, out from the walkway. side-tie: as wide as the beam, out from the walkway
      const L = tie ? Math.max(4, size.beam) : size.length;
      const W = tie ? Math.max(4, sw - TIE_GAP) : Math.max(4, sw - SLIP_GAP);
      const c = add(add(f.p0, mul(f.dir, along)), mul(n, f.width / 2 + SLIP_OFFSET + L / 2 + (mv?.o ?? 0)));
      if (row.hidden?.includes(i)) continue;
      const box = rotBox(c, angle, L, W);
      // a new slot is left out where it would sit on another walkway or slip; an existing slip always stays and is flagged
      const me = { c, angle, L, W, box };
      const onWalk = [...others, ...walkways].some((o) => o.walkway.id !== f.walkway.id && tileHitsWalkway(c, angle, L, W, o));
      const touching = placed.filter((q) => tilesOverlap(me, q));
      const hit = onWalk || touching.length > 0 || avoid.some((q) => q.key !== `${row.id}:${i}` && tilesOverlap(me, q));
      if (hit && !slip) continue;
      if (!keepFilled) for (const q of touching) q.clash = true; // both slips of an overlap show it
      placed.push({ key: `${row.id}:${i}`, row, index: i, side: row.side, c, angle, L, W, number: 0, label: "", slip, size, box, bow, clash: hit && !keepFilled ? true : undefined });
    }
  }

  // number in walking order: walkway by walkway, then side by side
  const nb = layout.numbering;
  let num = Math.max(0, Math.round(nb.start));
  for (const w of layout.walkways) {
    const first = nb.startSide === "left" ? "left" : "right";
    const left = placed.filter((p) => p.row.walkwayId === w.id && p.side === first);
    const right = placed.filter((p) => p.row.walkwayId === w.id && p.side !== first);
    const order = nb.scheme === "alternate"
      ? Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [left[i], right[i]]).flat().filter(Boolean)
      : nb.scheme === "downAndBack" ? [...left, ...[...right].reverse()] : [...left, ...right];
    for (const p of order) {
      p.number = num;
      p.label = p.slip?.name?.trim() || slipLabel(nb, num);
      num++;
    }
  }

  const first = walkways[0];
  const badge = layout.label ?? (first ? add(first.p0, mul(first.dir, -BADGE_OFFSET)) : { x: 0, y: 0 });
  let x0 = badge.x - 10, y0 = badge.y - 10, x1 = badge.x + 10, y1 = badge.y + 10;
  const grow = (r: Rect) => { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); };
  for (const f of walkways) grow(rotBox(mid(f), f.angle, f.length + f.width, f.width));
  for (const p of placed) grow(p.box);
  const bbox = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  return { dock, layout, walkways, slips: placed, badge, center: { x: bbox.x + bbox.w / 2, y: bbox.y + bbox.h / 2 }, bbox };
}

/* ------------------------------------------------------------------ */
/* Older layouts                                                       */
/* ------------------------------------------------------------------ */

const LEGACY_SLIP_WIDTH = 16;

/** The first version stored walkways as a tree (parent, turn, length) with the dock's position and heading. */
interface TreeWalkway { id: string; parentId?: string; at: number | "end"; turn: number; centered?: boolean; length: number; width: number; name?: string }
interface TreeLayout { x: number; y: number; heading: number; walkways: TreeWalkway[]; rows: SlipRow[]; numbering?: unknown; startAt?: number; shape?: string; locked?: boolean }

function treeToSegments(l: TreeLayout): Walkway[] {
  const out = new Map<string, { p0: Pt; dir: Pt; angle: number; length: number }>();
  const res: Walkway[] = [];
  for (const w of l.walkways) {
    let att: Pt, angle: number;
    if (!w.parentId) { att = { x: l.x, y: l.y }; angle = l.heading + 90; }
    else {
      const p = out.get(w.parentId);
      if (!p) continue;
      att = add(p.p0, mul(p.dir, w.at === "end" ? p.length : Math.min(Math.max(0, w.at), p.length)));
      angle = p.angle + w.turn;
    }
    const dir = { x: Math.cos(angle * DEG), y: Math.sin(angle * DEG) };
    const p0 = add(att, mul(dir, w.centered ? -w.length / 2 : 0));
    // child walkways start at the edge of their parent rather than its centre line
    out.set(w.id, { p0, dir, angle, length: w.length });
    const p1 = add(p0, mul(dir, w.length));
    res.push({ id: w.id, name: w.name, x1: r1(p0.x), y1: r1(p0.y), x2: r1(p1.x), y2: r1(p1.y), width: w.width });
  }
  return res;
}
const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Rows in the tree layouts were "left" by the map's view of a walkway pointing away from shore.
 * Segments use the walker's left, which is the other side, so the rows swap sides.
 */
function upgradeTree(dockId: string, l: TreeLayout): DockLayout {
  return {
    version: 2,
    walkways: treeToSegments(l),
    rows: l.rows.map((r) => ({ ...r, side: r.side === "left" ? "right" : "left" })),
    numbering: { ...defaultNumbering(dockId), scheme: l.numbering === "downAndBack" ? "downAndBack" : "alternate", start: l.startAt ?? 1 },
    shape: l.shape,
    locked: l.locked,
  };
}

/** A straight dock running down the map, with today's left and right slips on it. */
function legacyLayout(dockId: string, slips: Slip[], x: number): { layout: DockLayout; slips: Slip[] } {
  // "left" slips were drawn on the map's left; walking down the map, that is the walker's right
  const mapLeft = slips.filter((s) => s.side === "left").sort((a, b) => a.number - b.number);
  const mapRight = slips.filter((s) => s.side !== "left").sort((a, b) => a.number - b.number);
  const rows = Math.max(mapLeft.length, mapRight.length, 1);
  const startGap = 6;
  const walk: Walkway = { id: `${dockId}~w`, x1: x, y1: 0, x2: x, y2: startGap + rows * LEGACY_SLIP_WIDTH + 6, width: 8 };
  const mk = (side: "left" | "right", list: Slip[]): SlipRow => ({
    id: `${dockId}~${side === "right" ? "L" : "R"}`, walkwayId: walk.id, side, startGap, endGap: 6,
    slipWidth: LEGACY_SLIP_WIDTH, slipLength: Math.max(30, ...list.map((s) => s.length)), fill: false, count: list.length,
  });
  const lr = mk("right", mapLeft), rr = mk("left", mapRight);
  return {
    layout: { version: 2, walkways: [walk], rows: [lr, rr].filter((r) => r.count > 0), numbering: defaultNumbering(dockId), shape: "Straight" },
    slips: [...mapLeft.map((s, i) => ({ ...s, rowId: lr.id, index: i, side: "right" as const })), ...mapRight.map((s, i) => ({ ...s, rowId: rr.id, index: i, side: "left" as const }))],
  };
}

const maxLen = (list: Slip[]) => (list.length ? Math.max(...list.map((s) => s.length)) : 30);

/**
 * Gives every dock a current layout and every slip a place, without saving anything.
 * - Docks without a layout become straight docks side by side, to the right of the others.
 * - Layouts from the first version of the editor are converted.
 * - A slip without a place joins the end of a row on its dock, and rows grow to hold every slip they own.
 */
export function ensureLayouts(docks: Dock[], slips: Slip[]): { docks: Dock[]; slips: Slip[] } {
  const slipsByDock = new Map<string, Slip[]>();
  for (const s of slips) { const l = slipsByDock.get(s.dockId); if (l) l.push(s); else slipsByDock.set(s.dockId, [s]); }

  const upgraded = docks.map((d) => {
    if (!d.layout) return d;
    if ((d.layout as DockLayout).version === 2) return d;
    return { ...d, layout: upgradeTree(d.id, d.layout as unknown as TreeLayout) };
  });

  let right = 30;
  for (const d of upgraded) if (d.layout) {
    const sh = shapeDock(d, d.layout, slipsByDock.get(d.id) ?? []);
    right = Math.max(right, sh.bbox.x + sh.bbox.w + 30);
  }

  const outDocks: Dock[] = [];
  const outSlips: Slip[] = [];
  for (const d of upgraded) {
    const own = slipsByDock.get(d.id) ?? [];
    if (!d.layout) {
      const mapLeft = own.filter((s) => s.side === "left"), mapRight = own.filter((s) => s.side !== "left");
      const x = right + maxLen(mapLeft) + 5;
      const { layout, slips: placed } = legacyLayout(d.id, own, x);
      right = x + 5 + maxLen(mapRight) + 32;
      outDocks.push({ ...d, layout });
      outSlips.push(...placed);
      continue;
    }
    const layout: DockLayout = { ...d.layout, rows: d.layout.rows.map((r) => ({ ...r })), walkways: d.layout.walkways.map((w) => ({ ...w })) };
    const rowsById = new Map(layout.rows.map((r) => [r.id, r]));
    const used = new Map<string, Set<number>>();
    const take = (rid: string) => used.get(rid) ?? used.set(rid, new Set()).get(rid)!;
    const homeless: Slip[] = [];
    for (const s of own) {
      const r = s.rowId ? rowsById.get(s.rowId) : undefined;
      if (!r || s.index == null || used.get(r.id)?.has(s.index)) { homeless.push(s); continue; }
      take(r.id).add(s.index);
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
      const t = take(r.id);
      let i = 0; while (t.has(i)) i++;
      t.add(i);
      outSlips.push({ ...s, rowId: r.id, index: i });
    }
    for (const r of layout.rows) {
      const t = used.get(r.id);
      if (!t?.size) continue;
      const need = Math.max(...t) + 1;
      const w = layout.walkways.find((x) => x.id === r.walkwayId);
      if (!w) continue;
      const f = walkGeom(w);
      if (rowSlots(r, f.length) >= need) continue;
      r.fill = false; r.count = need;
      const want = rowSpan(r, need);
      if (want > f.length) { w.x2 = w.x1 + f.dir.x * want; w.y2 = w.y1 + f.dir.y * want; }
    }
    outDocks.push({ ...d, layout });
  }
  const dockIds = new Set(docks.map((d) => d.id));
  for (const s of slips) if (!dockIds.has(s.dockId)) outSlips.push(s);
  return { docks: outDocks, slips: outSlips };
}

/**
 * Every dock shaped for editing and publishing. Where docks crowd each other, slips that exist keep their place
 * and new slots that would overlap them (or a new slot of a dock shaped earlier) are left out.
 */
export function shapeDocks(docks: Dock[], slips: Slip[]): DockShape[] {
  const others = allWalkways(docks);
  const first = docks.map((d) => shapeDock(d, d.layout!, slips, others));
  const held = new Map(first.map((sh, i) => [i, sh.slips.filter((p) => p.slip)]));
  const placedNew: PlacedSlip[] = [];
  return docks.map((d, i) => {
    const avoid = [...first.flatMap((_, j) => (j === i ? [] : held.get(j)!)), ...placedNew];
    const sh = shapeDock(d, d.layout!, slips, others, false, avoid);
    placedNew.push(...sh.slips.filter((p) => !p.slip));
    return sh;
  });
}

/** every walkway of the marina, for keeping slips off walkways */
export function allWalkways(docks: Dock[]): WalkGeom[] {
  return docks.flatMap((d) => (d.layout && (d.layout as DockLayout).version === 2 ? d.layout.walkways.map(walkGeom) : []));
}

/** Every dock shaped as the map shows it, plus the box around the whole marina. */
export const areaBox = (a: MapArea): Rect => ({ x: a.x, y: a.y, w: a.w, h: a.h });

export function shapeMarina(docks: Dock[], slips: Slip[], areas: MapArea[] = []) {
  const ready = ensureLayouts(docks, slips);
  const byDock = new Map<string, Slip[]>();
  for (const s of ready.slips) { const l = byDock.get(s.dockId); if (l) l.push(s); else byDock.set(s.dockId, [s]); }
  const others = allWalkways(ready.docks);
  const shapes = ready.docks.map((d) => shapeDock(d, d.layout!, byDock.get(d.id) ?? [], others, true));
  return { shapes, bbox: unionBox([...shapes.map((s) => s.bbox), ...areas.map(areaBox)]) };
}

export function unionBox(boxes: Rect[]): Rect {
  if (!boxes.length) return { x: 0, y: 0, w: 300, h: 200 };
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
  return { id: lid("r"), walkwayId, side, startGap: 2, endGap: 2, slipWidth: 16, slipLength: 36, fill: true, count: 0, align: "center", ...o };
}

export type TemplateKey = "straight" | "l" | "t" | "u" | "main" | "side" | "blank";

/** Each shape is drawn running down the map from (0, 0). Side names here follow the walker. */
const tw = (id: string, o: Partial<TreeWalkway>): TreeWalkway => ({ id, at: 0, turn: 0, length: 100, width: 8, ...o });

export const TEMPLATES: { key: TemplateKey; name: string; desc: string; make: () => { walkways: TreeWalkway[]; rows: SlipRow[]; shape: string; defaults: SlipSize } }[] = [
  { key: "straight", name: "Straight", desc: "One walkway with slips on both sides", make() {
    const a = tw(lid("w"), { length: 150 });
    return { shape: "Straight", defaults: { length: 36, beam: 14, depth: 8 }, walkways: [a], rows: [newRow(a.id, "left", { startGap: 8 }), newRow(a.id, "right", { startGap: 8 })] };
  } },
  { key: "l", name: "L-shape", desc: "A walkway that turns at the end", make() {
    const a = tw(lid("w"), { length: 120 });
    const b = tw(lid("w"), { parentId: a.id, at: "end", turn: -90, length: 110 });
    return { shape: "L-shape", defaults: { length: 38, beam: 14, depth: 8 }, walkways: [a, b], rows: [newRow(a.id, "left", { startGap: 8 }), newRow(a.id, "right", { startGap: 8 }), newRow(b.id, "left"), newRow(b.id, "right")] };
  } },
  { key: "t", name: "T-shape", desc: "A stem with a wide head for big boats", make() {
    const a = tw(lid("w"), { length: 130 });
    const b = tw(lid("w"), { parentId: a.id, at: "end", turn: 90, centered: true, length: 150, width: 10 });
    return { shape: "T-shape", defaults: { length: 36, beam: 14, depth: 8 }, walkways: [a, b], rows: [newRow(a.id, "left", { startGap: 8 }), newRow(a.id, "right", { startGap: 8 }), newRow(b.id, "left", { slipWidth: 22, slipLength: 55 })] };
  } },
  { key: "u", name: "U-shape", desc: "Two arms joined by a main walkway", make() {
    const s = tw(lid("w"), { length: 24 });
    const h = tw(lid("w"), { parentId: s.id, at: "end", turn: -90, centered: true, length: 170 });
    const l1 = tw(lid("w"), { parentId: h.id, at: 0, turn: 90, length: 130 });
    const l2 = tw(lid("w"), { parentId: h.id, at: "end", turn: 90, length: 130 });
    return { shape: "U-shape", defaults: { length: 34, beam: 13, depth: 8 }, walkways: [s, h, l1, l2], rows: [
      newRow(l1.id, "left"), newRow(l1.id, "right"), newRow(h.id, "right", { slipWidth: 15 }), newRow(l2.id, "left"), newRow(l2.id, "right"),
    ] };
  } },
  { key: "main", name: "Main walkway", desc: "A long walkway with finger docks", make() {
    const s = tw(lid("w"), { length: 24 });
    const h = tw(lid("w"), { parentId: s.id, at: "end", turn: -90, centered: true, length: 250, width: 10 });
    const walkways = [s, h];
    const rows: SlipRow[] = [];
    for (const at of [20, 85, 150, 215]) {
      const f = tw(lid("w"), { parentId: h.id, at, turn: 90, length: 90, width: 6 });
      walkways.push(f);
      rows.push(newRow(f.id, "left", { slipWidth: 14 }), newRow(f.id, "right", { slipWidth: 14 }));
    }
    return { shape: "Main walkway", defaults: { length: 26, beam: 11, depth: 7 }, walkways, rows };
  } },
  { key: "side", name: "Side-tie dock", desc: "Boats lie alongside, like a fuel or main dock", make() {
    const a = tw(lid("w"), { length: 140, width: 10 });
    return { shape: "Side-tie", defaults: { length: 40, beam: 14, depth: 10 }, walkways: [a], rows: [newRow(a.id, "left", { startGap: 4, endGap: 4, sideTie: "starboard" }), newRow(a.id, "right", { startGap: 4, endGap: 4, sideTie: "port" })] };
  } },
  { key: "blank", name: "Just a walkway", desc: "Start empty and add slips yourself", make() {
    const a = tw(lid("w"), { length: 80 });
    return { shape: "Custom", defaults: { ...DEFAULT_SIZE }, walkways: [a], rows: [] };
  } },
];

/** A shape's layout with its first walkway starting at (x, y), and the slip sizes it suggests. */
export function templateLayout(key: TemplateKey, dockId: string, x: number, y: number): { layout: DockLayout; defaults: SlipSize } {
  const t = TEMPLATES.find((k) => k.key === key)!.make();
  const walkways = treeToSegments({ x, y, heading: 0, walkways: t.walkways, rows: t.rows });
  return { layout: { version: 2, walkways, rows: t.rows, numbering: defaultNumbering(dockId), shape: t.shape }, defaults: t.defaults };
}

/** Specs for a slip that a row just created. */
export function defaultSlip(dock: Dock, row: SlipRow, index: number, label: string, number: number): Slip {
  const lim = dockDefaults(dock);
  const power: Power[] = lim.length >= 45 ? ["50A", "100A"] : lim.length >= 32 ? ["30A", "50A"] : ["30A"];
  const transient = /guest|transient|visitor/i.test(`${dock.name} ${dock.description}`);
  return {
    id: label, dockId: dock.id, number, side: row.side, rowId: row.id, index,
    length: lim.length, width: lim.beam, depth: lim.depth,
    power, water: true, type: transient ? "transient" : "annual", notes: "",
  };
}
