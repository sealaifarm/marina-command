import type { Power, Slip, State } from "../data/types";
import { residentBoat, slipFreeFor } from "../data/selectors";

export interface BoatSpec {
  length: number;
  beam: number;
  draft: number;
  power: Power;
}

export interface SlipMatch {
  slip: Slip;
  fits: boolean;
  free: boolean;
  score: number;
  highlights: string[];
  problems: string[];
}

export const BEAM_CLEARANCE = 1; // ft each slip needs beyond the boat's beam
export const DEPTH_CLEARANCE = 1.5; // ft under the keel at low water

/** deepest draft a slip takes */
export const maxDraftOf = (slip: Slip) => slip.maxDraft ?? slip.depth - DEPTH_CLEARANCE;

export function evaluateSlip(state: State, slip: Slip, boat: BoatSpec, arrival: string, departure: string, excludeResId?: string): SlipMatch {
  const problems: string[] = [];
  const highlights: string[] = [];
  let score = 100;

  const free = slipFreeFor(state, slip, arrival, departure, excludeResId);
  if (slip.maintenance) problems.push("Unavailable");
  else if (slip.statusOverride === "occupied") problems.push("Marked occupied");
  else if (residentBoat(state, slip.id) && slip.statusOverride !== "vacant") problems.push("Assigned to a tenant");
  else if (!free) problems.push("Booked for these dates");

  if (boat.length > slip.length) problems.push(`Too short by ${round(boat.length - slip.length)} ft`);
  if (boat.beam + BEAM_CLEARANCE > slip.width) problems.push(`Too narrow for ${round(boat.beam)} ft beam`);
  if (boat.draft > maxDraftOf(slip)) problems.push(`Too shallow for ${round(boat.draft)} ft draft`);

  const exactPower = slip.power.includes(boat.power);
  if (!exactPower) {
    if (boat.power === "100A") problems.push("No 100A power");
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
  highlights.push(`${round(maxDraftOf(slip) + DEPTH_CLEARANCE - boat.draft)} ft under keel`);

  return { slip, fits: problems.length === 0, free, score, highlights, problems };
}

export function rankSlips(state: State, boat: BoatSpec, arrival: string, departure: string, excludeResId?: string): SlipMatch[] {
  return state.slips
    .map((s) => evaluateSlip(state, s, boat, arrival, departure, excludeResId))
    .sort((a, b) => (a.fits === b.fits ? b.score - a.score : a.fits ? -1 : 1));
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
