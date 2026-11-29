import type { RealtimeChannel } from "@supabase/supabase-js";
import { api, sb } from "../lib/supabase";
import type { MarinaSettings, Staff, State } from "./types";
import { sortPlaces } from "./selectors";

/** Collections stored in the `records` table, one row per item. */
export const RECORD_KINDS = ["docks", "slips", "customers", "boats", "reservations", "tasks", "reports", "walks", "leads", "contacts", "activity", "floatPlans"] as const;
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

  const state = {
    settings: { ...DEFAULT_SETTINGS, ...(marina.settings as Partial<MarinaSettings>), name: marina.name as string },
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

export async function saveRecords(marinaId: string, upserts: { kind: RecordKind; id: string; data: unknown }[], deletes: { kind: RecordKind; id: string }[]) {
  const client = sb();
  if (upserts.length) {
    const { error } = await client.from("records").upsert(upserts.map((u) => ({ marina_id: marinaId, kind: u.kind, id: u.id, data: u.data })));
    if (error) throw error;
  }
  for (const d of deletes) {
    const { error } = await client.from("records").delete().match({ marina_id: marinaId, kind: d.kind, id: d.id });
    if (error) throw error;
  }
}

export async function saveSettings(marinaId: string, settings: MarinaSettings) {
  const { error } = await sb().from("marinas").update({ name: settings.name, settings }).eq("id", marinaId);
  if (error) throw error;
}

/** Role, page access and active status are the manager's to change; name and phone belong to the person. */
export async function saveMember(marinaId: string, before: Staff, after: Staff, selfId: string) {
  const client = sb();
  if (before.role !== after.role || before.active !== after.active || JSON.stringify(before.allowed) !== JSON.stringify(after.allowed)) {
    const { error } = await client.from("memberships")
      .update({ role: after.role, active: after.active, allowed: after.allowed ?? null })
      .match({ marina_id: marinaId, user_id: after.id });
    if (error) throw error;
  }
  if (after.id === selfId && (before.name !== after.name || before.phone !== after.phone)) {
    const { error } = await client.from("profiles").update({ full_name: after.name, phone: after.phone }).eq("id", after.id);
    if (error) throw error;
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

/** Live changes made by other staff at the same marina. */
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
