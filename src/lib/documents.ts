import type { Customer, DocKind, MarinaSettings, MemberDocument, State } from "../data/types";
import { daysBetween, today } from "./date";

/*
 * Insurance and other member documents: what's on file, what's missing, and what's about to expire.
 */

export const DOC_KINDS: DocKind[] = ["Insurance", "Registration", "Photo ID", "Other"];

export type CoverState = "ok" | "expiring" | "expired" | "pending" | "rejected" | "missing";

export const COVER_META: Record<CoverState, { label: string; cls: string }> = {
  ok: { label: "Insured", cls: "sp-green" },
  expiring: { label: "Expiring soon", cls: "sp-amber" },
  expired: { label: "Expired", cls: "sp-red" },
  pending: { label: "Waiting for review", cls: "sp-blue" },
  rejected: { label: "Needs a new certificate", cls: "sp-red" },
  missing: { label: "No insurance on file", cls: "sp-gray" },
};

export const reminderDays = (s: Pick<MarinaSettings, "docReminderDays">) => s.docReminderDays ?? 30;

/** days until a document expires (negative: already expired), or null when it doesn't */
export function daysLeft(d: Pick<MemberDocument, "expiresOn">, on = today()): number | null {
  return d.expiresOn ? daysBetween(on, d.expiresOn) : null;
}

/** documents still in use (not replaced by a newer one) */
export const current = (docs: MemberDocument[]) => docs.filter((d) => !d.archived);

/**
 * Where a member stands on insurance. The best current certificate counts:
 * an approved one that's valid wins; a pending renewal shows as pending only when nothing valid is on file.
 */
export function coverState(docs: Pick<MemberDocument, "kind" | "status" | "expiresOn" | "archived">[], s: Pick<MarinaSettings, "docReminderDays">): { state: CoverState; doc?: Pick<MemberDocument, "kind" | "status" | "expiresOn" | "archived">; days: number | null } {
  const ins = docs.filter((d) => d.kind === "Insurance" && !d.archived);
  const approved = ins.filter((d) => d.status === "Approved").sort((a, b) => (b.expiresOn ?? "9999").localeCompare(a.expiresOn ?? "9999"));
  const best = approved[0];
  const pending = ins.find((d) => d.status === "Pending review");
  if (best) {
    const days = daysLeft(best);
    if (days === null || days > reminderDays(s)) return { state: "ok", doc: best, days };
    if (days >= 0) return { state: pending ? "pending" : "expiring", doc: best, days };
    return { state: pending ? "pending" : "expired", doc: best, days };
  }
  if (pending) return { state: "pending", doc: pending, days: daysLeft(pending) };
  const rejected = ins.find((d) => d.status === "Rejected");
  if (rejected) return { state: "rejected", doc: rejected, days: null };
  return { state: "missing", days: null };
}

/** slip holders: members with a boat in a slip */
export function slipHolders(state: Pick<State, "customers" | "boats">): Customer[] {
  const holders = new Set(state.boats.filter((b) => b.slipId).map((b) => b.ownerId));
  return state.customers.filter((c) => c.kind === "tenant" && holders.has(c.id));
}

export function memberCover(state: Pick<State, "documents" | "settings">, customerId: string) {
  return coverState(state.documents.filter((d) => d.customerId === customerId), state.settings);
}

export function expiryText(days: number | null): string {
  if (days === null) return "No expiry date";
  if (days < -1) return `Expired ${-days} days ago`;
  if (days === -1) return "Expired yesterday";
  if (days === 0) return "Expires today";
  if (days === 1) return "Expires tomorrow";
  return `Expires in ${days} days`;
}
