import type { Boat, Customer, DockWalk, Reservation, Slip, State, Task, WalkEntry } from "./types";
import { rangesOverlap, today } from "../lib/date";

export type SlipStatus = "vacant" | "occupied" | "temp" | "maintenance";

export const STATUS_META: Record<SlipStatus, { label: string; color: string; soft: string; text: string }> = {
  vacant: { label: "Available", color: "var(--slip-vacant)", soft: "var(--status-won-soft)", text: "#137A5F" },
  occupied: { label: "Occupied", color: "var(--slip-occupied)", soft: "var(--status-new-soft)", text: "#0077B8" },
  temp: { label: "Temporarily available", color: "var(--slip-temp)", soft: "var(--status-contacted-soft)", text: "#946C00" },
  maintenance: { label: "Unavailable", color: "var(--slip-maintenance)", soft: "var(--status-lost-soft)", text: "#C0392B" },
};

export const ACTIVE_RES: Reservation["status"][] = ["Pending", "Confirmed", "Checked in"];

export const fullName = (c?: Customer | null) => (c ? `${c.firstName} ${c.lastName}` : "");
export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

export function byId<T extends { id: string }>(arr: T[], id: string | null | undefined): T | undefined {
  if (!id) return undefined;
  return arr.find((x) => x.id === id);
}

export function residentBoat(state: State, slipId: string): Boat | undefined {
  return state.boats.find((b) => b.slipId === slipId);
}

export function currentGuest(state: State, slipId: string, on = today()): Reservation | undefined {
  return state.reservations.find(
    (r) => r.slipId === slipId && r.status === "Checked in" && r.arrival <= on && (r.departure >= on),
  );
}

/** The boat on a reservation: a member's boat record, or the visiting boat's details. Visiting boats have id "". */
export function resBoat(state: State, r: Reservation): Boat | undefined {
  const b = byId(state.boats, r.boatId);
  if (b) return b;
  if (!r.boatInfo) return undefined;
  return { id: "", type: "Power", year: 0, registration: "", ownerId: "", slipId: null, notes: "", ...r.boatInfo };
}

/** The person on a reservation: a member, or the visiting guest's details. Guests have id "". */
export function resGuest(state: State, r: Reservation): Customer | undefined {
  const c = byId(state.customers, r.customerId);
  if (c) return c;
  if (!r.guest) return undefined;
  return { id: "", city: "", kind: "transient", since: "", notes: "", ...r.guest };
}

/** Who is in the slip right now: a checked-in guest takes priority over the resident boat record. */
export function occupant(state: State, slipId: string): { boat: Boat; customer?: Customer; reservation?: Reservation } | null {
  const g = currentGuest(state, slipId);
  if (g) {
    const boat = resBoat(state, g);
    if (boat) return { boat, customer: resGuest(state, g), reservation: g };
  }
  const b = residentBoat(state, slipId);
  if (b) return { boat: b, customer: byId(state.customers, b.ownerId) };
  return null;
}

export function nextArrival(state: State, slipId: string, withinDays = 7): Reservation | undefined {
  const t = today();
  return state.reservations
    .filter((r) => r.slipId === slipId && (r.status === "Confirmed" || r.status === "Pending") && r.arrival >= t)
    .sort((a, b) => a.arrival.localeCompare(b.arrival))
    .find((r) => {
      const diff = (new Date(r.arrival).getTime() - new Date(t).getTime()) / 86400000;
      return diff <= withinDays;
    });
}

/**
 * A slip whose usual boat is away. Set by a manager (optionally until a date),
 * or automatically while the slip holder's boat is out on a float plan.
 */
export function tempAvailability(state: State, slip: Slip): { until: string | null; reason: string; manual: boolean } | null {
  if (slip.maintenance || slip.statusOverride === "occupied") return null;
  if (currentGuest(state, slip.id)) return null;
  if (slip.statusOverride === "temp" || slip.statusOverride === "vacant") {
    if (slip.tempUntil && slip.tempUntil < today()) return null;
    return { until: slip.tempUntil || null, reason: slip.statusNote || "", manual: true };
  }
  const boat = residentBoat(state, slip.id);
  if (!boat) return null;
  const plan = (state.floatPlans ?? []).find((f) => f.boatId === boat.id && f.status === "Out");
  if (!plan) return null;
  return { until: plan.returnBy.slice(0, 10), reason: `${boat.name} is out on a float plan`, manual: false };
}

export function slipStatus(state: State, slip: Slip): SlipStatus {
  if (slip.maintenance) return "maintenance";
  if (slip.statusOverride === "occupied") return "occupied";
  if (tempAvailability(state, slip)) return "temp";
  if (occupant(state, slip.id)) return "occupied";
  return "vacant";
}

/** Is the slip free for the full [arrival, departure) window? */
export function slipFreeFor(state: State, slip: Slip, arrival: string, departure: string, excludeResId?: string): boolean {
  if (slip.maintenance) return false;
  if (slip.statusOverride === "occupied") return false;
  if (residentBoat(state, slip.id) && !tempAvailability(state, slip)) return false;
  return !state.reservations.some(
    (r) =>
      r.id !== excludeResId &&
      r.slipId === slip.id &&
      ACTIVE_RES.includes(r.status) &&
      rangesOverlap(arrival, departure, r.arrival, r.departure),
  );
}

export function openTasksForSlip(state: State, slipId: string) {
  return state.tasks.filter((t) => t.slipId === slipId && t.status !== "Done");
}

export function lastWalkEntry(state: State, slipId: string) {
  const walks = state.walks
    .filter((w) => w.completedAt && w.entries.some((e) => e.slipId === slipId))
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const w = walks[0];
  if (!w) return null;
  return { walk: w, entry: w.entries.find((e) => e.slipId === slipId)! };
}

export function walkEntryHasProblem(e: { occupancy: string | null; match: string | null; issues: string[]; expectedBoatId: string | null }) {
  if (e.issues.length) return true;
  if (e.occupancy === "occupied" && e.match === "different") return true;
  if (e.occupancy === "occupied" && !e.expectedBoatId) return true;
  return false;
}

export function reservationTotal(r: Reservation, boat?: Boat) {
  if (r.total != null) return r.total;
  const n = Math.max(1, Math.round((new Date(r.departure).getTime() - new Date(r.arrival).getTime()) / 86400000));
  return n * r.rate * (boat?.length ?? 0);
}

export function money(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: n % 1 ? 2 : 0 });
}

/* ---------- Dock-walk observations ---------- */
export type FindingKind = "issue" | "wrong-boat" | "unexpected" | "note";
export interface Finding {
  key: string;
  walk: DockWalk;
  entry: WalkEntry;
  kinds: FindingKind[];
  task?: Task;
  state: "review" | "task" | "dismissed";
  /** a later walk saw this slip with nothing wrong */
  laterOk?: DockWalk;
}

export function findingKinds(e: WalkEntry): FindingKind[] {
  const k: FindingKind[] = [];
  if (!e.occupancy) return k;
  if (e.issues.length) k.push("issue");
  if (e.occupancy === "occupied" && e.match === "different" && e.expectedBoatId) k.push("wrong-boat");
  if (e.occupancy === "occupied" && !e.expectedBoatId) k.push("unexpected");
  if (!k.length && e.note.trim()) k.push("note");
  return k;
}

export function taskForFinding(state: State, walk: DockWalk, e: WalkEntry): Task | undefined {
  if (e.taskId) return state.tasks.find((t) => t.id === e.taskId);
  return state.tasks.find((t) => t.walkId === walk.id && t.slipId === e.slipId);
}

export function allFindings(state: State): Finding[] {
  const done = state.walks.filter((w) => w.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!));
  const out: Finding[] = [];
  for (const walk of done) {
    for (const entry of walk.entries) {
      const kinds = findingKinds(entry);
      if (!kinds.length) continue;
      const task = taskForFinding(state, walk, entry);
      const laterOk = done.find((w) => w.completedAt! > walk.completedAt! && w.entries.some((x) => x.slipId === entry.slipId && x.occupancy && !findingKinds(x).length));
      out.push({ key: `${walk.id}:${entry.slipId}`, walk, entry, kinds, task, laterOk, state: entry.dismissedAt ? "dismissed" : task ? "task" : "review" });
    }
  }
  return out;
}

/** Docks in letter order, slips by dock then number, so the map and lists stay in place. */
export function sortPlaces<T>(k: "docks" | "slips", list: T[]): T[] {
  const arr = [...list] as unknown as { id: string; dockId?: string; number?: number }[];
  if (k === "docks") arr.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  else arr.sort((a, b) => (a.dockId ?? "").localeCompare(b.dockId ?? "", undefined, { numeric: true }) || (a.number ?? 0) - (b.number ?? 0));
  return arr as unknown as T[];
}

