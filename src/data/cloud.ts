import type { RealtimeChannel } from "@supabase/supabase-js";
import { api, sb } from "../lib/supabase";
import type { MarinaSettings, Staff, State } from "./types";
import { sortPlaces } from "./selectors";

/** Collections stored in the `records` table, one row per item. */
export const RECORD_KINDS = ["docks", "slips", "customers", "boats", "reservations", "tasks", "reports", "walks", "leads", "contacts", "activity", "floatPlans", "documents", "workOrders", "launches"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];

export interface MembershipSummary { marinaId: string; marinaName: string; role: Staff["role"]; active: boolean }

export interface Invitation { id: string; email: string; full_name: string; role: Staff["role"]; allowed: string[] | null; created_at: string; expires_at: string }

const DEFAULT_SETTINGS: MarinaSettings = {
  name: "", address: "", phone: "", email: "", checkInTime: "13:00", checkOutTime: "11:00", transientRate: 3.5, walkReminderDays: 7,
};

export async function myMarinas(userId: string): Promise<MembershipSummary[]> {
  const { data, error } = await sb()
    .from("memberships")
    .select("marina_id, role, active, marinas(name)")
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((m) => ({
    marinaId: m.marina_id as string,
    marinaName: ((m.marinas as unknown as { name: string } | null)?.name) ?? "",
    role: m.role as Staff["role"],
    active: m.active as boolean,
  }));
}

export async function createMarina(name: string): Promise<string> {
  const { data, error } = await sb().rpc("create_marina", { marina_name: name });
  if (error) throw error;
  return data as string;
}

async function loadStaff(marinaId: string): Promise<Staff[]> {
  const { data, error } = await sb()
    .from("memberships")
    .select("user_id, role, allowed, active, profiles(email, full_name, phone)")
    .eq("marina_id", marinaId)
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((m) => {
    const p = m.profiles as unknown as { email: string; full_name: string; phone: string } | null;
    return {
      id: m.user_id as string,
      name: p?.full_name || p?.email || "",
      email: p?.email ?? "",
      phone: p?.phone ?? "",
      role: m.role as Staff["role"],
      allowed: (m.allowed as string[] | null) ?? undefined,
      active: m.active as boolean,
    };
  });
}

/** Everything the app needs for one marina, in the same shape as the local demo state. */
export async function loadMarinaState(marinaId: string, userId: string): Promise<State> {
  const client = sb();
  const { data: marina, error } = await client.from("marinas").select("name, settings, public_code").eq("id", marinaId).single();
  if (error) throw error;

  const rows: { kind: RecordKind; data: unknown }[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error: e } = await client.from("records").select("kind, data").eq("marina_id", marinaId).range(from, from + PAGE - 1);
    if (e) throw e;
    rows.push(...((data ?? []) as typeof rows));
    if (!data || data.length < PAGE) break;
  }

  // members who have their own login (the table arrives with migration 0003; before that, nobody)
  const { data: logins } = await client.from("member_accounts").select("customer_id").eq("marina_id", marinaId);

  const state = {
    settings: { ...DEFAULT_SETTINGS, ...(marina.settings as Partial<MarinaSettings>), name: marina.name as string },
    memberLogins: (logins ?? []).map((l) => l.customer_id as string),
    staff: await loadStaff(marinaId),
    currentUserId: userId,
    publicCode: (marina.public_code as string | null) ?? undefined,
  } as State;
  for (const k of RECORD_KINDS) (state as unknown as Record<string, unknown[]>)[k] = [];
  for (const r of rows) (state as unknown as Record<string, unknown[]>)[r.kind]?.push(r.data);
  state.activity.sort((a, b) => b.at.localeCompare(a.at));
  state.docks = sortPlaces("docks", state.docks);
  state.slips = sortPlaces("slips", state.slips);
  return state;
}

/** A save the database refused because of the person's access (not a network problem). */
export class AccessDenied extends Error {}

const isDenied = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42501" || /row-level security|access/i.test(e.message ?? ""));

export interface SaveResult {
  /** kinds whose changes the server confirmed */
  saved: RecordKind[];
  /** kinds the person may not change: their changes should be undone */
  denied: RecordKind[];
  /** first error that wasn't about access (network, server); those changes should be tried again */
  error: Error | null;
}

/**
 * Save changed records, one kind at a time, so one refused kind doesn't hold up the others.
 * A kind only counts as saved once the server confirms it.
 */
export async function saveRecords(marinaId: string, upserts: { kind: RecordKind; id: string; data: unknown }[], deletes: { kind: RecordKind; id: string }[]): Promise<SaveResult> {
  const client = sb();
  const out: SaveResult = { saved: [], denied: [], error: null };
  const kinds = Array.from(new Set([...upserts.map((u) => u.kind), ...deletes.map((d) => d.kind)]));
  for (const kind of kinds) {
    try {
      const ups = upserts.filter((u) => u.kind === kind);
      if (ups.length) {
        const { error } = await client.from("records").upsert(ups.map((u) => ({ marina_id: marinaId, kind, id: u.id, data: u.data })));
        if (isDenied(error)) throw new AccessDenied(error!.message);
        if (error) throw new Error(error.message);
      }
      const dels = deletes.filter((d) => d.kind === kind);
      if (dels.length) {
        const { data, error } = await client.from("records").delete().eq("marina_id", marinaId).eq("kind", kind).in("id", dels.map((d) => d.id)).select("id");
        if (error) throw isDenied(error) ? new AccessDenied(error.message) : new Error(error.message);
        // Row-level security turns a refused delete into "nothing deleted": check what's still there
        if ((data ?? []).length < dels.length) {
          const gone = new Set((data ?? []).map((r) => r.id as string));
          const left = dels.filter((d) => !gone.has(d.id)).map((d) => d.id);
          const { data: still } = await client.from("records").select("id").eq("marina_id", marinaId).eq("kind", kind).in("id", left);
          if ((still ?? []).length) throw new AccessDenied("not allowed to delete");
        }
      }
      out.saved.push(kind);
    } catch (e) {
      if (e instanceof AccessDenied) out.denied.push(kind);
      else if (!out.error) out.error = e as Error;
    }
  }
  return out;
}

/**
 * Marina settings. Managers save all of them; people who may edit the map save its text boxes.
 * Throws AccessDenied when the person may not make the change.
 */
export async function saveSettings(marinaId: string, before: MarinaSettings, after: MarinaSettings) {
  const { data, error } = await sb().from("marinas").update({ name: after.name, settings: after }).eq("id", marinaId).select("id");
  if (error && !isDenied(error)) throw new Error(error.message);
  if (!error && data?.length) return;
  // not a manager: only the map's text boxes can be saved, through their own function
  const onlyAreas = JSON.stringify({ ...before, areas: undefined }) === JSON.stringify({ ...after, areas: undefined });
  if (!onlyAreas) throw new AccessDenied("Only managers can change marina settings.");
  const { error: e2 } = await sb().rpc("save_map_areas", { m: marinaId, areas: after.areas ?? [] });
  if (e2) throw isDenied(e2) ? new AccessDenied(e2.message) : new Error(e2.message);
}

/** Role, page access and active status are the manager's to change; name and phone belong to the person. */
export async function saveMember(marinaId: string, before: Staff, after: Staff, selfId: string) {
  const client = sb();
  if (before.role !== after.role || before.active !== after.active || JSON.stringify(before.allowed) !== JSON.stringify(after.allowed)) {
    const { data, error } = await client.from("memberships")
      .update({ role: after.role, active: after.active, allowed: after.allowed ?? null })
      .match({ marina_id: marinaId, user_id: after.id }).select("user_id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new AccessDenied("Only managers can change someone's access.");
  }
  if (after.id === selfId && (before.name !== after.name || before.phone !== after.phone)) {
    const { error } = await client.from("profiles").update({ full_name: after.name, phone: after.phone }).eq("id", after.id);
    if (error) throw new Error(error.message);
  }
}

export async function listInvitations(marinaId: string): Promise<Invitation[]> {
  const { data, error } = await sb()
    .from("invitations")
    .select("id, email, full_name, role, allowed, created_at, expires_at")
    .eq("marina_id", marinaId)
    .is("accepted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Invitation[];
}

export async function cancelInvitation(id: string) {
  const { error } = await sb().from("invitations").delete().eq("id", id);
  if (error) throw error;
}

export const sendInvitation = (p: { marinaId: string; email: string; name: string; role: Staff["role"]; allowed: string[] }) => api<{ ok: true }>("/api/invite", p);
export const resendInvitation = (invitationId: string) => api<{ ok: true }>("/api/invite", { resendId: invitationId });

/** Live changes at the same marina: by other staff, by members, and by this person on another device. */
export function subscribeMarina(
  marinaId: string,
  onRecord: (e: { type: "upsert" | "delete"; kind: RecordKind; id: string; data?: unknown; by?: string }) => void,
  onStaffChange: () => void,
): () => void {
  const channel: RealtimeChannel = sb()
    .channel(`marina:${marinaId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "records", filter: `marina_id=eq.${marinaId}` }, (p) => {
      if (p.eventType === "DELETE") {
        const o = p.old as { kind: RecordKind; id: string };
        onRecord({ type: "delete", kind: o.kind, id: o.id });
      } else {
        const n = p.new as { kind: RecordKind; id: string; data: unknown; updated_by: string | null };
        onRecord({ type: "upsert", kind: n.kind, id: n.id, data: n.data, by: n.updated_by ?? undefined });
      }
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "memberships", filter: `marina_id=eq.${marinaId}` }, () => onStaffChange())
    .subscribe();
  return () => { sb().removeChannel(channel); };
}

export async function reloadStaff(marinaId: string) {
  return loadStaff(marinaId);
}

/* ---------- Member logins ---------- */

export interface MemberInviteStatus { hasLogin: boolean; invitedAt: string | null; expiresAt: string | null }

export async function memberInviteStatus(marinaId: string, customerId: string): Promise<MemberInviteStatus> {
  const client = sb();
  const [{ data: acc }, { data: inv }] = await Promise.all([
    client.from("member_accounts").select("customer_id").match({ marina_id: marinaId, customer_id: customerId }).maybeSingle(),
    client.from("member_invitations").select("created_at, expires_at").match({ marina_id: marinaId, customer_id: customerId }).is("accepted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return { hasLogin: !!acc, invitedAt: (inv?.created_at as string) ?? null, expiresAt: (inv?.expires_at as string) ?? null };
}

/** Create the invitation in the database, then email it. Returns the link too, in case the email doesn't arrive. */
export async function inviteMember(marinaId: string, customerId: string): Promise<{ email: string; link: string; emailed: boolean; emailError?: string }> {
  const { data, error } = await sb().rpc("create_member_invite", { m: marinaId, customer: customerId });
  if (error) throw new Error(error.message);
  const row = (data as { id: string; token: string; email: string }[])[0];
  const link = `${window.location.origin}/join?token=${row.token}`;
  try {
    await api("/api/member-invite", { invitationId: row.id });
    return { email: row.email, link, emailed: true };
  } catch (e) {
    return { email: row.email, link, emailed: false, emailError: (e as Error).message };
  }
}

/** Turn off a member's login (they can be invited again). */
export async function removeMemberLogin(marinaId: string, customerId: string) {
  const { data, error } = await sb().from("member_accounts").delete().match({ marina_id: marinaId, customer_id: customerId }).select("customer_id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new AccessDenied("You don't have access to change member logins.");
}

/**
 * Email the member about a shared work order update (when they have emails turned on).
 * The server waits for the update to be saved, so this can be called right after the change.
 */
export async function notifyMember(marinaId: string, workOrderId: string, updateId: string): Promise<boolean> {
  try {
    const r = (await api("/api/notify", { marinaId, workOrderId, updateId })) as { sent?: boolean };
    return !!r?.sent;
  } catch {
    return false;
  }
}
