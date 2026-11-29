import type { Dock, Slip, State } from "../data/types";
import { defaultSlip, shapeDocks } from "./layout";

/*
 * Turning an edited layout into the marina's real docks and slips.
 * Slip ids are the slip numbers people see ("A-07"). When the layout renumbers a slip, every record
 * that points at it (boats, reservations, tasks, reports, dock walks, float plans, activity) is moved
 * to the new number in the same change, so nothing loses its slip.
 */

/** A dock in the editor. `key` never changes while editing; `origId` is the dock's id when the editor opened, missing for new docks. */
export type DraftDock = Dock & { key: string; origId?: string };

export interface Draft {
  docks: DraftDock[];
  /** working copies of the slips, keyed to their place by rowId/index; dockId is ignored */
  slips: Slip[];
}

export interface PublishPlan {
  docks: Dock[];
  slips: Slip[];
  slipRenames: Map<string, string>;
  dockRenames: Map<string, string>;
  added: Slip[];
  removed: Slip[];
  /** slips that would be removed but are still in use */
  blockers: { slip: Slip; reason: string }[];
  /** slip names used more than once */
  duplicates: string[];
}

const ACTIVE = ["Pending", "Confirmed", "Checked in"];

export function slipInUse(state: State, slipId: string): string | null {
  const boat = state.boats.find((b) => b.slipId === slipId);
  if (boat) return `${boat.name} lives here`;
  const res = state.reservations.find((r) => r.slipId === slipId && ACTIVE.includes(r.status));
  if (res) {
    const b = state.boats.find((x) => x.id === res.boatId);
    return res.status === "Checked in" ? `${b?.name ?? "A guest"} is staying here` : `${b?.name ?? "A guest"} is booked here (${res.code})`;
  }
  return null;
}

export function planPublish(state: State, draft: Draft): PublishPlan {
  const orig = new Map(state.slips.map((s) => [s.id, s]));
  const nextSlips: Slip[] = [];
  const slipRenames = new Map<string, string>();
  const dockRenames = new Map<string, string>();
  const added: Slip[] = [];
  const docks: Dock[] = [];
  const kept = new Set<string>();

  const shapes = shapeDocks(draft.docks, draft.slips);
  draft.docks.forEach((d, di) => {
    const { origId, key: _key, ...dock } = d;
    if (origId && origId !== dock.id) dockRenames.set(origId, dock.id);
    docks.push(dock);
    const sh = shapes[di];
    for (const p of sh.slips) {
      const place = { id: p.label, dockId: dock.id, number: p.number, side: p.side, rowId: p.row.id, index: p.index };
      const specs = { length: p.limits.length, width: p.limits.beam, maxDraft: p.limits.draft };
      if (p.slip && orig.has(p.slip.id)) {
        if (p.slip.id !== p.label) slipRenames.set(p.slip.id, p.label);
        kept.add(p.slip.id);
        nextSlips.push({ ...p.slip, ...place, ...specs });
      } else {
        const base = p.slip ?? defaultSlip(dock, p.row, p.index, p.label, p.number);
        const s: Slip = { ...base, ...place, ...specs };
        if (!p.slip) s.depth = Math.max(s.depth, Math.round((specs.maxDraft + 1.5) * 10) / 10);
        nextSlips.push(s);
        added.push(s);
      }
    }
  });

  const removed = state.slips.filter((s) => !kept.has(s.id));
  const blockers = removed.map((slip) => ({ slip, reason: slipInUse(state, slip.id) })).filter((b): b is { slip: Slip; reason: string } => !!b.reason);

  const seen = new Set<string>(), dup = new Set<string>();
  for (const x of nextSlips) { if (seen.has(x.id)) dup.add(x.id); seen.add(x.id); }

  return { docks, slips: nextSlips, slipRenames, dockRenames, added, removed, blockers, duplicates: [...dup] };
}

/** The state after publishing: new docks and slips, and every reference moved to renamed slips and docks. */
export function applyPlan(s: State, plan: PublishPlan): State {
  const dr = (id: string | null | undefined) => (id ? plan.dockRenames.get(id) ?? id : id);
  // open work on a slip that no longer exists moves to its dock
  const gone = new Set(plan.removed.map((x) => x.id));
  for (const x of plan.slips) gone.delete(x.id);
  const anyRename = plan.slipRenames.size > 0 || plan.dockRenames.size > 0 || gone.size > 0;
  const sr = (id: string | null | undefined) => (id ? (gone.has(id) ? null : plan.slipRenames.get(id) ?? id) : id);
  const remap = <T extends object>(list: T[], f: (x: T) => T) => (anyRename ? list.map(f) : list);
  return {
    ...s,
    docks: plan.docks,
    slips: plan.slips,
    boats: remap(s.boats, (b) => (b.slipId && plan.slipRenames.has(b.slipId) ? { ...b, slipId: sr(b.slipId)! } : b)),
    reservations: remap(s.reservations, (r) => (r.slipId && plan.slipRenames.has(r.slipId) ? { ...r, slipId: sr(r.slipId)! } : r)),
    tasks: remap(s.tasks, (t) => (plan.slipRenames.has(t.slipId ?? "") || gone.has(t.slipId ?? "") || plan.dockRenames.has(t.dockId ?? "") ? { ...t, slipId: sr(t.slipId) ?? null, dockId: dr(t.dockId) ?? null } : t)),
    reports: remap(s.reports, (r) => (plan.slipRenames.has(r.slipId ?? "") || gone.has(r.slipId ?? "") || plan.dockRenames.has(r.dockId ?? "") ? { ...r, slipId: sr(r.slipId) ?? null, dockId: dr(r.dockId) ?? null } : r)),
    walks: remap(s.walks, (w) => ({ ...w, dockId: dr(w.dockId)!, entries: w.entries.map((e) => (plan.slipRenames.has(e.slipId) ? { ...e, slipId: sr(e.slipId)! } : e)) })),
    floatPlans: remap(s.floatPlans, (f) => (f.slipId && (plan.slipRenames.has(f.slipId) || gone.has(f.slipId)) ? { ...f, slipId: sr(f.slipId) ?? null } : f)),
    activity: remap(s.activity, (a) => (a.slipId && plan.slipRenames.has(a.slipId) ? { ...a, slipId: sr(a.slipId) } : a)),
  };
}
