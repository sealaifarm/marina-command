import type { Dock, MapArea, Slip } from "../data/types";
import { shapeMarina } from "./layout";

/*
 * The Marina Map drawn from the marina layout (see layout.ts).
 * Layout distances are feet; the map draws them at MAP_SCALE units per foot so text sizes stay as before.
 */

export const MAP_SCALE = 2;

/** colours for text boxes on the layout: soft fill, edge, text */
export const AREA_COLORS: Record<NonNullable<MapArea["color"]>, { fill: string; line: string; ink: string; name: string }> = {
  gray: { fill: "rgba(255,255,255,.72)", line: "#9AA5A0", ink: "#3D4843", name: "Gray" },
  blue: { fill: "#DCE8FD", line: "#6F9BEF", ink: "#244C9E", name: "Blue" },
  green: { fill: "#DDF3E6", line: "#5DBB86", ink: "#1E6B42", name: "Green" },
  amber: { fill: "#FCEFC9", line: "#E2B23C", ink: "#7A5A08", name: "Amber" },
  red: { fill: "#FBE0DE", line: "#E07A73", ink: "#9A2B24", name: "Red" },
};

/** a small arrow at the bow end of a side-tie berth, in the tile's own frame (W runs along the walkway) */
export function bowMark(L: number, W: number, bow: 1 | -1) {
  const tip = bow * (W / 2 - Math.min(4, W * 0.06));
  const base = tip - bow * Math.min(L * 0.45, W * 0.12);
  const half = Math.min(L * 0.28, 7);
  return `M0 ${tip}L${half} ${base}L${-half} ${base}Z`;
}

/** font size that fits `text` inside a w × h box, capped at `max` */
export function areaFont(text: string, w: number, h: number, max: number) {
  const lines = text.split("\n");
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return Math.max(1, Math.min(max, (w * 0.9) / (longest * 0.58), (h * 0.8) / (lines.length * 1.2)));
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface SlipGeom extends Rect {
  slip: Slip;
  side: "left" | "right";
  /** tile centre, angle of its long axis, and size along / across it */
  cx: number;
  cy: number;
  angle: number;
  L: number;
  W: number;
  /** side-tie berths: which way the bow points along the tile's W axis */
  bow?: 1 | -1;
}

export interface WalkSeg { x1: number; y1: number; x2: number; y2: number; width: number }

export interface DockGeom {
  dock: Dock;
  walkways: WalkSeg[];
  tag: { x: number; y: number };
  bbox: Rect;
}

const MARGIN = 40;

export interface AreaGeom extends Rect { area: MapArea }

export function layoutMarina(docks: Dock[], slips: Slip[], areas: MapArea[] = []) {
  const k = MAP_SCALE;
  const { shapes, bbox } = shapeMarina(docks, slips, areas);
  const ox = -bbox.x * k + MARGIN;
  const oy = -bbox.y * k + MARGIN;
  const P = (p: { x: number; y: number }) => ({ x: p.x * k + ox, y: p.y * k + oy });

  const slipGeoms: SlipGeom[] = [];
  const dockGeoms: DockGeom[] = [];
  for (const sh of shapes) {
    for (const p of sh.slips) {
      if (!p.slip) continue;
      const c = P(p.c);
      slipGeoms.push({
        slip: p.slip, side: p.side, cx: c.x, cy: c.y, angle: p.angle, L: p.L * k, W: p.W * k, bow: p.bow,
        x: p.box.x * k + ox, y: p.box.y * k + oy, w: p.box.w * k, h: p.box.h * k,
      });
    }
    const walkways = sh.walkways.map((f) => {
      const a = P(f.p0), b = P(f.p1);
      return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: f.width * k };
    });
    const b = sh.bbox;
    dockGeoms.push({ dock: sh.dock, walkways, tag: P(sh.badge), bbox: { x: b.x * k + ox - 16, y: b.y * k + oy - 16, w: b.w * k + 32, h: b.h * k + 32 } });
  }
  const areaGeoms: AreaGeom[] = areas.map((a) => ({ area: a, x: a.x * k + ox, y: a.y * k + oy, w: a.w * k, h: a.h * k }));
  return { slipGeoms, dockGeoms, areaGeoms, width: bbox.w * k + MARGIN * 2, height: bbox.h * k + MARGIN * 2 };
}
