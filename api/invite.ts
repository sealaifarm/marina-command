import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, appUrl, caller, fail, ROLES, sendInviteEmail } from "./_lib.js";

/**
 * POST /api/invite
 *  { marinaId, email, name, role, allowed }  → create an invitation and email it
 *  { resendId }                              → email an existing invitation again (with a fresh link)
 * Only active managers of the marina can invite.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return fail(res, 405, "Method not allowed");
  try {
    const user = await caller(req);
    if (!user) return fail(res, 401, "Please log in again.");
    const db = admin();
    const body = (req.body ?? {}) as { marinaId?: string; email?: string; name?: string; role?: string; allowed?: string[]; resendId?: string };

    let invite: { id: string; marina_id: string; email: string; full_name: string; role: string; token: string };
    if (body.resendId) {
      const { data, error } = await db.from("invitations").select("*").eq("id", body.resendId).is("accepted_at", null).single();
      if (error || !data) return fail(res, 404, "This invitation no longer exists.");
      invite = data;
    } else {
      const email = (body.email ?? "").trim().toLowerCase();
      if (!body.marinaId || !/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, "Please enter a valid email address.");
      if (!ROLES.includes(body.role as (typeof ROLES)[number])) return fail(res, 400, "Please choose a role.");
      invite = { id: "", marina_id: body.marinaId, email, full_name: (body.name ?? "").trim(), role: body.role!, token: "" };
    }

    // Caller must be an active manager of this marina
    const { data: me, error: meErr } = await db.from("memberships").select("role, active").match({ marina_id: invite.marina_id, user_id: user.id }).maybeSingle();
    if (meErr) throw meErr;
    if (!me || !me.active || me.role !== "Manager") return fail(res, 403, "Only managers can invite people.");

    // Already on the team?
    const { data: existing } = await db.from("profiles").select("id").eq("email", invite.email.toLowerCase()).maybeSingle();
    if (existing) {
      const { data: member } = await db.from("memberships").select("user_id").match({ marina_id: invite.marina_id, user_id: existing.id }).maybeSingle();
      if (member) return fail(res, 409, "This person already works here.");
    }

    if (body.resendId) {
      const { data, error } = await db.from("invitations")
        .update({ token: cryptoToken(), expires_at: new Date(Date.now() + 14 * 864e5).toISOString() })
        .eq("id", invite.id).select("*").single();
      if (error) throw error;
      invite = data;
    } else {
      await db.from("invitations").delete().match({ marina_id: invite.marina_id }).eq("email", invite.email.toLowerCase()).is("accepted_at", null);
      const { data, error } = await db.from("invitations").insert({
        marina_id: invite.marina_id, email: invite.email, full_name: invite.full_name, role: invite.role,
        allowed: Array.isArray(body.allowed) ? body.allowed : null, invited_by: user.id,
      }).select("*").single();
      if (error) throw error;
      invite = data;
    }

    const [{ data: marina }, { data: inviter }] = await Promise.all([
      db.from("marinas").select("name").eq("id", invite.marina_id).single(),
      db.from("profiles").select("full_name, email").eq("id", user.id).single(),
    ]);
    await sendInviteEmail({
      to: invite.email,
      name: invite.full_name,
      marinaName: marina?.name ?? "your marina",
      inviterName: inviter?.full_name || inviter?.email || "Your manager",
      role: invite.role,
      link: `${appUrl(req)}/join?token=${invite.token}`,
    });
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    fail(res, 500, (e as Error).message || "Something went wrong.");
  }
}

function cryptoToken() {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
