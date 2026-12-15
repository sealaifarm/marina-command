import type { Boat, Launch, State } from "../data/types";
import { toISODate } from "./date";

/*
 * Dry stack: boats that live in the racks and go in and out by forklift.
 * A launch is one trip: asked for (Scheduled), in the water, then back in the rack (Done).
 */

export const isActive = (l: Pick<Launch, "status">) => l.status === "Scheduled" || l.status === "In water";

export const dryBoats = (state: Pick<State, "boats">) =>
  state.boats.filter((b) => b.dryStack).sort((a, b) => (a.rackSpot ?? "").localeCompare(b.rackSpot ?? "", undefined, { numeric: true }) || a.name.localeCompare(b.name));

/** "09:30" as "9:30 AM" */
export function fmtTime(hm: string | null | undefined): string {
  if (!hm) return "";
  const [h, m] = hm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** an ISO moment as "9:32 AM" */
export const clockOf = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "");

/** the moment a launch was asked for */
export const askedFor = (l: Pick<Launch, "date" | "time">) => new Date(`${l.date}T${l.time}:00`);

/** minutes between the time asked for and the launch (negative: early); null until launched */
export function minutesLate(l: Pick<Launch, "date" | "time" | "launchedAt">): number | null {
  if (!l.launchedAt) return null;
  return Math.round((new Date(l.launchedAt).getTime() - askedFor(l).getTime()) / 60000);
}

/** on time means in the water within 10 minutes of the time asked for */
export const ON_TIME_MIN = 10;

/** how long a boat was (or has been) out, in minutes */
export function minutesOut(l: Pick<Launch, "launchedAt" | "retrievedAt">, now = Date.now()): number {
  if (!l.launchedAt) return 0;
  return Math.max(0, Math.round(((l.retrievedAt ? new Date(l.retrievedAt).getTime() : now) - new Date(l.launchedAt).getTime()) / 60000));
}

export const fmtMinutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);

/** where a dry stack boat is right now, in a few words */
export function boatNow(state: Pick<State, "launches">, b: Boat): { label: string; cls: string; launch?: Launch } {
  const t = toISODate(new Date());
  const mine = state.launches.filter((l) => l.boatId === b.id && isActive(l));
  const out = mine.find((l) => l.status === "In water");
  if (out) return { label: out.returningAt ? "Heading back" : "In the water", cls: out.returningAt ? "sp-amber" : "sp-blue", launch: out };
  const next = mine.filter((l) => l.date >= t).sort((a, c) => `${a.date}${a.time}`.localeCompare(`${c.date}${c.time}`))[0];
  if (next) return { label: next.date === t ? `Launch at ${fmtTime(next.time)}` : "Launch booked", cls: "sp-purple", launch: next };
  return { label: "In the rack", cls: "sp-gray" };
}

/** launch times offered between opening and closing, every 15 minutes */
export function timeSlots(open = "07:00", close = "19:00", after?: string): string[] {
  const toMin = (hm: string) => { const [h, m] = hm.split(":").map(Number); return h * 60 + m; };
  const out: string[] = [];
  for (let m = toMin(open); m <= toMin(close); m += 15) {
    const hm = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    if (!after || hm > after) out.push(hm);
  }
  return out;
}

/** the current local time plus some minutes, as "HH:MM" */
export function clockPlus(min: number): string {
  const d = new Date(Date.now() + min * 60000);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
