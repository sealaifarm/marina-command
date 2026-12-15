import type { Customer, DocKind, MarinaSettings, MemberDocument, State } from "../data/types";
import { daysBetween, today } from "./date";

/*
 * Member documents: insurance, registration, ID or anything else. Each marina picks which ones
 * slip holders must keep on file (Settings > Preferences); everything here works the same for each kind.
 */

export const DOC_KINDS: DocKind[] = ["Insurance", "Registration", "Photo ID", "Other"];
/** kinds a marina can require (anything else is "Other") */
export const REQUIRABLE: DocKind[] = ["Insurance", "Registration", "Photo ID"];

export type DocState = "ok" | "expiring" | "expired" | "pending" | "rejected" | "missing";

export const STATE_META: Record<DocState, { label: string; cls: string }> = {
  ok: { label: "All set", cls: "sp-green" },
  expiring: { label: "Expiring soon", cls: "sp-amber" },
  expired: { label: "Expired", cls: "sp-red" },
  pending: { label: "To review", cls: "sp-blue" },
  rejected: { label: "Sent back", cls: "sp-red" },
  missing: { label: "Missing", cls: "sp-gray" },
};

/** worst first */
export const STATE_ORDER: DocState[] = ["expired", "rejected", "missing", "expiring", "pending", "ok"];

type DocLike = Pick<MemberDocument, "kind" | "status" | "expiresOn" | "archived">;
type Prefs = Pick<MarinaSettings, "docReminderDays" | "requiredDocs" | "requireInsurance">;

export const reminderDays = (s: Pick<MarinaSettings, "docReminderDays">) => s.docReminderDays ?? 30;

/** which documents every slip holder must have (older settings only had "require insurance") */
export function requiredDocs(s: Pick<MarinaSettings, "requiredDocs" | "requireInsurance">): DocKind[] {
  return s.requiredDocs ?? (s.requireInsurance ? ["Insurance"] : []);
}

/** days until a document expires (negative: already expired), or null when it doesn't */
export function daysLeft(d: Pick<MemberDocument, "expiresOn">, on = today()): number | null {
  return d.expiresOn ? daysBetween(on, d.expiresOn) : null;
}

/** documents still in use (not replaced by a newer one) */
export const current = <T extends Pick<MemberDocument, "archived">>(docs: T[]) => docs.filter((d) => !d.archived);

export interface KindStatus { kind: DocKind; state: DocState; doc?: DocLike; days: number | null }

/**
 * Where a member stands on one kind of document. The best current one counts:
 * a valid approved one wins; a renewal waiting for review shows only when nothing valid is on file.
 */
export function kindStatus(docs: DocLike[], kind: DocKind, s: Pick<MarinaSettings, "docReminderDays">): KindStatus {
  const mine = docs.filter((d) => d.kind === kind && !d.archived);
  const approved = mine.filter((d) => d.status === "Approved").sort((a, b) => (b.expiresOn ?? "9999").localeCompare(a.expiresOn ?? "9999"));
  const best = approved[0];
  const pending = mine.find((d) => d.status === "Pending review");
  if (best) {
    const days = daysLeft(best);
    if (days === null || days > reminderDays(s)) return { kind, state: "ok", doc: best, days };
    if (days >= 0) return { kind, state: pending ? "pending" : "expiring", doc: best, days };
    return { kind, state: pending ? "pending" : "expired", doc: best, days };
  }
  if (pending) return { kind, state: "pending", doc: pending, days: daysLeft(pending) };
  const rejected = mine.find((d) => d.status === "Rejected");
  if (rejected) return { kind, state: "rejected", doc: rejected, days: null };
  return { kind, state: "missing", days: null };
}

export interface MemberStatus { state: DocState; items: KindStatus[]; worst?: KindStatus }

/**
 * A member's documents overall: every required kind, plus any other kind they've sent in
 * (so an expiring registration still shows even when only insurance is required).
 * `required` is false for members without a slip: nothing is missing for them.
 */
export function memberStatus(docs: DocLike[], s: Prefs, required = true): MemberStatus {
  const kinds = new Set<DocKind>(required ? requiredDocs(s) : []);
  for (const d of docs) if (!d.archived && d.kind !== "Other") kinds.add(d.kind);
  const items = [...kinds].map((k) => kindStatus(docs, k, s));
  const worst = [...items].sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state))[0];
  return { state: worst?.state ?? "ok", items, worst };
}

/** one plain sentence for a kind's status, for staff and members */
export function statusText(k: KindStatus): string {
  const name = k.kind === "Photo ID" ? "Photo ID" : k.kind.toLowerCase();
  const Name = k.kind;
  switch (k.state) {
    case "missing": return `No ${name} on file`;
    case "rejected": return `${Name} sent back`;
    case "pending": return `${Name} waiting for review`;
    case "expired": return `${Name} ${expiryText(k.days).toLowerCase()}`;
    case "expiring": return `${Name} ${expiryText(k.days).toLowerCase()}`;
    default: return k.days !== null ? `${Name} ${expiryText(k.days).toLowerCase()}` : `${Name} on file`;
  }
}

/** slip holders: members with a boat in a slip */
export function slipHolders(state: Pick<State, "customers" | "boats">): Customer[] {
  const holders = new Set(state.boats.filter((b) => b.slipId || b.dryStack).map((b) => b.ownerId));
  return state.customers.filter((c) => c.kind === "tenant" && holders.has(c.id));
}

export function memberDocStatus(state: Pick<State, "documents" | "settings" | "boats">, customerId: string) {
  const hasSlip = state.boats.some((b) => b.ownerId === customerId && (b.slipId || b.dryStack));
  return memberStatus(state.documents.filter((d) => d.customerId === customerId), state.settings, hasSlip);
}

export function expiryText(days: number | null): string {
  if (days === null) return "No expiry date";
  if (days < -1) return `Expired ${-days} days ago`;
  if (days === -1) return "Expired yesterday";
  if (days === 0) return "Expires today";
  if (days === 1) return "Expires tomorrow";
  return `Expires in ${days} days`;
}

/** for the member app: how to name a kind in a sentence */
export const docNoun = (k: DocKind) => (k === "Insurance" ? "insurance certificate" : k === "Registration" ? "boat registration" : k === "Photo ID" ? "photo ID" : "document");
