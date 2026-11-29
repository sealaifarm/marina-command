import type { Dock, MapArea, Slip, State } from "../data/types";
import { defaultSlip, shapeDocks } from "./layout";
import { sortPlaces } from "../data/selectors";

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
  /** text boxes on the layout */
  areas?: MapArea[];
}

export interface PublishPlan {
  docks: Dock[];
  /** text boxes on the layout; undefined leaves the live ones as they are */
  areas?: MapArea[];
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
    for (const p of shapes[di].slips) {
      // the layout owns a slip's place, name and size; everything else (services, use, status, notes) is taken
      // from the live slip, so changes made elsewhere while the layout was being edited are kept
      const owned = {
        id: p.label, dockId: dock.id, number: p.number, side: p.side, rowId: p.row.id, index: p.index,
        name: p.slip?.name?.trim() || undefined, length: p.size.length, width: p.size.beam, depth: p.size.depth,
      };
      const live = p.slip ? orig.get(p.slip.id) : undefined;
      if (live && p.slip) {
        if (p.slip.id !== p.label) slipRenames.set(p.slip.id, p.label);
        kept.add(p.slip.id);
        nextSlips.push({ ...live, ...owned });
      } else {
        const base = p.slip ?? defaultSlip(dock, p.row, p.index, p.label, p.number);
        const s: Slip = { ...base, ...owned };
        nextSlips.push(s);
        added.push(s);
      }
    }
  });

  const removed = state.slips.filter((s) => !kept.has(s.id));
  const blockers = removed.map((slip) => ({ slip, reason: slipInUse(state, slip.id) })).filter((b): b is { slip: Slip; reason: string } => !!b.reason);

  const seen = new Set<string>(), dup = new Set<string>();
  for (const x of nextSlips) { if (seen.has(x.id)) dup.add(x.id); seen.add(x.id); }

  const areas = JSON.stringify(draft.areas ?? []) !== JSON.stringify(state.settings.areas ?? []) ? draft.areas ?? [] : undefined;
  return { docks, areas, slips: nextSlips, slipRenames, dockRenames, added, removed, blockers, duplicates: [...dup] };
}

const OPEN_TASK = (status: string) => status !== "Done";
const OPEN_REPORT = (status: string) => status !== "Resolved";

/**
 * The state after publishing: new docks and slips, and every reference moved to renamed slips and docks.
 * - Boats and active reservations never point at a removed slip (planPublish blocks that).
 * - Open tasks, open reports and boats still out on a float plan that point at a removed slip move to its dock.
 *   Finished ones keep the old slip number as history.
 * - A dock walk in progress drops removed slips and gains the dock's new ones.
 */
export function applyPlan(s: State, plan: PublishPlan): State {
  const dr = (id: string | null | undefined) => (id ? plan.dockRenames.get(id) ?? id : id);
  const liveIds = new Set(plan.slips.map((x) => x.id));
  const gone = new Set(plan.removed.map((x) => x.id).filter((id) => !liveIds.has(id)));
  const sr = (id: string) => plan.slipRenames.get(id) ?? id;
  const renamed = (id: string | null | undefined) => !!id && plan.slipRenames.has(id);
  const movesDock = (id: string | null | undefined) => !!id && plan.dockRenames.has(id);
  const dockOfRemoved = new Map(plan.removed.map((x) => [x.id, dr(x.dockId)!]));
  const addedByDock = new Map<string, Slip[]>();
  for (const x of plan.added) { const l = addedByDock.get(x.dockId); if (l) l.push(x); else addedByDock.set(x.dockId, [x]); }

  /** a slip reference on an open record: renamed, or moved to the dock when its slip is gone */
  const openRef = <T extends { slipId: string | null; dockId: string | null }>(x: T): T => {
    if (x.slipId && gone.has(x.slipId)) return { ...x, slipId: null, dockId: dockOfRemoved.get(x.slipId) ?? dr(x.dockId) ?? null };
    if (renamed(x.slipId) || movesDock(x.dockId)) return { ...x, slipId: x.slipId ? sr(x.slipId) : null, dockId: dr(x.dockId) ?? null };
    return x;
  };
  /** a slip reference kept as history: renamed if the slip lives on, left as it was if the slip is gone */
  const histRef = <T extends { slipId: string | null; dockId: string | null }>(x: T): T =>
    renamed(x.slipId) || movesDock(x.dockId) ? { ...x, slipId: x.slipId ? sr(x.slipId) : null, dockId: dr(x.dockId) ?? null } : x;

  return {
    ...s,
    ...(plan.areas ? { settings: { ...s.settings, areas: plan.areas } } : {}),
    docks: sortPlaces("docks", plan.docks),
    slips: sortPlaces("slips", plan.slips),
    boats: s.boats.map((b) => (renamed(b.slipId) ? { ...b, slipId: sr(b.slipId!) } : b)),
    reservations: s.reservations.map((r) => (renamed(r.slipId) ? { ...r, slipId: sr(r.slipId!) } : r)),
    tasks: s.tasks.map((t) => (OPEN_TASK(t.status) ? openRef(t) : histRef(t))),
    reports: s.reports.map((r) => (OPEN_REPORT(r.status) ? openRef(r) : histRef(r))),
    walks: s.walks.map((w) => {
      let entries = w.entries.map((e) => (renamed(e.slipId) ? { ...e, slipId: sr(e.slipId) } : e));
      const dockId = dr(w.dockId)!;
      if (!w.completedAt) {
        entries = entries.filter((e) => !gone.has(e.slipId) || e.occupancy || e.note || e.issues.length);
        const have = new Set(entries.map((e) => e.slipId));
        for (const x of addedByDock.get(dockId) ?? []) {
          if (!have.has(x.id)) entries.push({ slipId: x.id, occupancy: null, match: null, otherBoat: "", issues: [], note: "", expectedBoatId: null });
        }
      }
      const changed = dockId !== w.dockId || entries.length !== w.entries.length || entries.some((e, i) => e !== w.entries[i]);
      return changed ? { ...w, dockId, entries } : w;
    }),
    floatPlans: s.floatPlans.map((f) => {
      if (!f.slipId) return f;
      if (gone.has(f.slipId)) return f.status === "Out" ? { ...f, slipId: null } : f;
      return renamed(f.slipId) ? { ...f, slipId: sr(f.slipId) } : f;
    }),
    activity: s.activity.map((a) => (renamed(a.slipId) ? { ...a, slipId: sr(a.slipId!) } : a)),
  };
}
