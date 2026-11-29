import type { Dock, Slip } from "../data/types";
import { mid, shapeMarina } from "./layout";

/*
 * The Marina Map drawn from the marina layout (see layout.ts).
 * Layout distances are feet; the map draws them at MAP_SCALE units per foot so text sizes stay as before.
 */

export const MAP_SCALE = 2;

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
}

export interface WalkRect { cx: number; cy: number; angle: number; length: number; width: number }

export interface DockGeom {
  dock: Dock;
  walkways: WalkRect[];
  tag: { x: number; y: number };
  bbox: Rect;
}

const MARGIN = 40;

export function layoutMarina(docks: Dock[], slips: Slip[]) {
  const k = MAP_SCALE;
  const { shapes, bbox } = shapeMarina(docks, slips);
  const ox = -bbox.x * k + MARGIN;
  const oy = Math.max(0, -bbox.y * k) + MARGIN;
  const P = (p: { x: number; y: number }) => ({ x: p.x * k + ox, y: p.y * k + oy });

  const slipGeoms: SlipGeom[] = [];
  const dockGeoms: DockGeom[] = [];
  for (const sh of shapes) {
    for (const p of sh.slips) {
      if (!p.slip) continue;
      const c = P(p.c);
      slipGeoms.push({
        slip: p.slip, side: p.side, cx: c.x, cy: c.y, angle: p.angle, L: p.L * k, W: p.W * k,
        x: p.box.x * k + ox, y: p.box.y * k + oy, w: p.box.w * k, h: p.box.h * k,
      });
    }
    const walkways = sh.walkways.map((f) => {
      const ext = f.walkway.parentId ? f.width / 2 : 0; // joins overlap their parent so corners look solid
      const c = P(mid(f));
      return { cx: c.x, cy: c.y, angle: f.angle, length: (f.length + ext * 2) * k, width: f.width * k };
    });
    const b = sh.bbox;
    dockGeoms.push({ dock: sh.dock, walkways, tag: P(sh.badge), bbox: { x: b.x * k + ox - 16, y: b.y * k + oy - 16, w: b.w * k + 32, h: b.h * k + 32 } });
  }
  return {
    slipGeoms,
    dockGeoms,
    width: bbox.w * k + MARGIN * 2,
    height: (bbox.y + bbox.h) * k + oy + MARGIN,
    /** y of the shore line on the map */
    shoreY: oy,
  };
}
