import type { Dock, Slip } from "../data/types";

/*
 * Clean schematic of the marina: each dock is a letter badge, a T-shaped head walkway
 * and a stem running down, with slips as identical rounded tiles on both sides.
 */

export interface Rect { x: number; y: number; w: number; h: number }

export interface SlipGeom extends Rect {
  slip: Slip;
  side: "left" | "right";
}

export interface DockGeom {
  dock: Dock;
  stem: Rect;
  tHead: Rect;
  tag: { x: number; y: number };
  bbox: Rect;
}

export const SLIP_W = 72;
export const SLIP_H = 30;
const ROW_GAP = 6;
const STEM = 13;
const STEM_GAP = 14;
const T_H = 11;
const T_OVERHANG = 9;
const TAG_Y = 32;
const T_Y = 68;
const FIRST_ROW = T_Y + T_H + 12;
const DOCK_GAP = 58;
const MARGIN = 40;

export function layoutMarina(docks: Dock[], slips: Slip[]) {
  const slipGeoms: SlipGeom[] = [];
  const dockGeoms: DockGeom[] = [];
  const dockW = SLIP_W * 2 + STEM_GAP * 2 + STEM + T_OVERHANG * 2;
  let cursor = MARGIN;
  let maxBottom = 0;

  for (const dock of docks) {
    const ds = slips.filter((s) => s.dockId === dock.id).sort((a, b) => a.number - b.number);
    if (!ds.length) continue;
    const left = ds.filter((s) => s.side === "left");
    const right = ds.filter((s) => s.side === "right");
    const rows = Math.max(left.length, right.length);
    const cx = cursor + dockW / 2;
    const stemX = cx - STEM / 2;

    for (let i = 0; i < rows; i++) {
      const y = FIRST_ROW + i * (SLIP_H + ROW_GAP);
      if (left[i]) slipGeoms.push({ slip: left[i], side: "left", x: stemX - STEM_GAP - SLIP_W, y, w: SLIP_W, h: SLIP_H });
      if (right[i]) slipGeoms.push({ slip: right[i], side: "right", x: stemX + STEM + STEM_GAP, y, w: SLIP_W, h: SLIP_H });
    }
    const lastBottom = FIRST_ROW + rows * (SLIP_H + ROW_GAP) - ROW_GAP;
    const stem: Rect = { x: stemX, y: T_Y, w: STEM, h: lastBottom + 2 - T_Y };
    const tHead: Rect = { x: cursor, y: T_Y, w: dockW, h: T_H };
    dockGeoms.push({
      dock,
      stem,
      tHead,
      tag: { x: cx, y: TAG_Y },
      bbox: { x: cursor - 16, y: 8, w: dockW + 32, h: lastBottom + 24 - 8 },
    });
    maxBottom = Math.max(maxBottom, lastBottom);
    cursor += dockW + DOCK_GAP;
  }

  return { slipGeoms, dockGeoms, width: cursor - DOCK_GAP + MARGIN, height: maxBottom + MARGIN };
}
