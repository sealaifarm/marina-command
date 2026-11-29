import type { Power, Slip, State } from "../data/types";
import { residentBoat, slipFreeFor, tempAvailability } from "../data/selectors";
import { addDays, fmtDay } from "./date";

export interface BoatSpec {
  length: number;
  beam: number;
  draft: number;
  power: Power;
}

export interface SlipMatch {
  slip: Slip;
  /** free and a good fit */
  fits: boolean;
  /** can be booked for these dates (may still have warnings) */
  free: boolean;
  score: number;
  highlights: string[];
  /** why the slip can't be booked for these dates */
  blocked: string[];
  /** why the slip may not be ideal for this boat (staff can still choose it) */
  warnings: string[];
  /** blocked + warnings, for display */
  problems: string[];
  /** the usual boat is away: bookable, but use discretion */
  temp: { until: string | null; reason: string } | null;
}

export const BEAM_CLEARANCE = 1; // ft each slip needs beyond the boat's beam
export const DEPTH_CLEARANCE = 1.5; // ft under the keel at low water

export function evaluateSlip(state: State, slip: Slip, boat: BoatSpec, arrival: string, departure: string, excludeResId?: string): SlipMatch {
  const blocked: string[] = [];
  const warnings: string[] = [];
  const highlights: string[] = [];
  let score = 100;

  const free = slipFreeFor(state, slip, arrival, departure, excludeResId);
  const temp = tempAvailability(state, slip);
  if (temp?.until && departure > addDays(temp.until, 1)) warnings.push(`Only free until ${fmtDay(temp.until)}`);
  if (slip.maintenance) blocked.push("Unavailable");
  else if (slip.statusOverride === "occupied") blocked.push("Marked occupied");
  else if (residentBoat(state, slip.id) && !temp) blocked.push("A member's home slip");
  else if (!free) blocked.push("Booked for these dates");

  if (boat.length > slip.length) warnings.push(`${round(boat.length - slip.length)} ft too short`);
  if (boat.beam + BEAM_CLEARANCE > slip.width) warnings.push("Too narrow");
  if (boat.draft + DEPTH_CLEARANCE > slip.depth) warnings.push("Too shallow");

  const exactPower = slip.power.includes(boat.power);
  if (!exactPower) {
    if (boat.power === "100A") warnings.push("No 100A power");
    else {
      score -= 12;
      highlights.push(`${slip.power.join("/")} power, adapter needed`);
    }
  } else {
    highlights.push(`${boat.power} power`);
  }

  const spareLen = slip.length - boat.length;
  const spareBeam = slip.width - boat.beam;
  score -= Math.max(0, spareLen) * 1.6;
  score -= Math.max(0, spareBeam - BEAM_CLEARANCE) * 0.8;
  if (slip.type === "transient") {
    score += 15;
    highlights.unshift("Guest dock");
  }
  if (spareLen >= 0 && spareLen <= 6) highlights.unshift("Snug fit");
  else if (spareLen > 6) highlights.unshift(`${round(spareLen)} ft extra length`);
  if (slip.depth - boat.draft > 0) highlights.push(`${round(slip.depth - boat.draft)} ft under keel`);

  const available = blocked.length === 0;
  return { slip, fits: available && warnings.length === 0, free: available, score, highlights, blocked, warnings, problems: [...blocked, ...warnings], temp: temp && { until: temp.until, reason: temp.reason } };
}

/** Good fits first (best score first), then free slips with warnings, then slips that can't be booked. */
export function rankSlips(state: State, boat: BoatSpec, arrival: string, departure: string, excludeResId?: string): SlipMatch[] {
  // regular good fits first, then good fits whose usual boat is away, then free slips with warnings
  const rank = (m: SlipMatch) => (m.fits ? (m.temp ? 1 : 0) : m.free ? 2 : 3);
  return state.slips
    .map((s) => evaluateSlip(state, s, boat, arrival, departure, excludeResId))
    .sort((a, b) => rank(a) - rank(b) || b.score - a.score || a.warnings.length - b.warnings.length);
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
