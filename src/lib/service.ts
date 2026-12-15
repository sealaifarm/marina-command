import type { WOStage, WorkOrder } from "../data/types";
import { WO_STAGES } from "../data/types";

/*
 * Work orders move through six stages. The progress bar members and staff see is the stage,
 * nudged forward by the checklist while the work is in progress.
 */

export const STAGE_LABEL_MEMBER: Record<WOStage, string> = {
  Requested: "Received", Approved: "Approved", Scheduled: "Scheduled", "In progress": "In progress", Ready: "Ready", Complete: "Done",
};

export const STAGE_CLS: Record<WOStage, string> = {
  Requested: "sp-blue", Approved: "sp-purple", Scheduled: "sp-purple", "In progress": "sp-amber", Ready: "sp-green", Complete: "sp-gray",
};

export function stageIndex(s: WOStage) {
  return Math.max(0, WO_STAGES.indexOf(s));
}

/** 0 to 1 */
export function progressOf(stage: WOStage, checklistDone = 0, checklistTotal = 0): number {
  const i = stageIndex(stage);
  const last = WO_STAGES.length - 1;
  let p = i / last;
  if (stage === "In progress" && checklistTotal > 0) p += (checklistDone / checklistTotal) * (1 / last) * 0.9;
  return Math.min(1, p);
}

export function woProgress(w: Pick<WorkOrder, "stage" | "checklist">) {
  return progressOf(w.stage, w.checklist.filter((c) => c.done).length, w.checklist.length);
}

export const partsTotal = (w: Pick<WorkOrder, "parts">) => w.parts.reduce((a, p) => a + p.qty * p.unitPrice, 0);
export const hoursLogged = (w: Pick<WorkOrder, "time">) => w.time.reduce((a, t) => a + t.hours, 0);
export const billableHours = (w: Pick<WorkOrder, "time">) => w.time.filter((t) => t.billable).reduce((a, t) => a + t.hours, 0);

/** what the estimate comes to: estimated hours at the labor rate, plus parts */
export function estimateTotal(w: Pick<WorkOrder, "estimateHours" | "laborRate" | "parts">) {
  return Math.round(((w.estimateHours ?? 0) * w.laborRate + partsTotal(w)) * 100) / 100;
}

/** hours a running timer has been going */
export const timerHours = (startedAt: string) => Math.max(0, (Date.now() - new Date(startedAt).getTime()) / 3600000);

export function fmtHours(h: number) {
  if (h === 0) return "0 h";
  const r = Math.round(h * 10) / 10;
  return `${r % 1 ? r.toFixed(1) : r} h`;
}

export const isOpenWO = (w: Pick<WorkOrder, "stage">) => w.stage !== "Complete";

/** next number in the WO-#### series */
export function nextWONumber(list: Pick<WorkOrder, "number">[]) {
  const max = list.reduce((m, w) => Math.max(m, Number(w.number.replace(/\D/g, "")) || 0), 1000);
  return `WO-${max + 1}`;
}
