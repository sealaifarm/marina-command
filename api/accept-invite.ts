import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, caller, fail } from "./_lib.js";

/**
 * POST /api/accept-invite { token, name?, password? }
 * Works for staff invitations and for members' invitations to their own login.
 *  - New person: creates their account (already confirmed, since the link came to their inbox) and adds them to the marina.
 *  - Existing account: must be signed in as the invited email; adds them to the marina.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return fail(res, 405, "Method not allowed");
  try {
    const { token, name, password } = (req.body ?? {}) as { token?: string; name?: string; password?: string };
    if (!token) return fail(res, 400, "This invitation link is incomplete.");
    const db = admin();
    const { data: staffInv, error: invErr } = await db.from("invitations").select("*").eq("token", token).maybeSingle();
    if (invErr) throw invErr;
    const memberInv = staffInv ? null : (await db.from("member_invitations").select("*").eq("token", token).maybeSingle()).data;
    const inv = staffInv ?? memberInv;
    if (!inv) return fail(res, 404, "This invitation link isn't valid anymore.");
    if (inv.accepted_at) return fail(res, 410, "This invitation has already been used.");
    if (new Date(inv.expires_at) < new Date()) return fail(res, 410, "This invitation has expired.");

    const { data: profile } = await db.from("profiles").select("id").eq("email", inv.email.toLowerCase()).maybeSingle();
    let userId: string;
    if (profile) {
      const user = await caller(req);
      if (!user || user.id !== profile.id) return fail(res, 401, "Please log in with the invited email to accept.");
      userId = user.id;
    } else {
      if (!password || password.length < 8) return fail(res, 400, "Your password needs at least 8 characters.");
      const fullName = (name ?? "").trim() || inv.full_name;
      const { data, error } = await db.auth.admin.createUser({ email: inv.email, password, email_confirm: true, user_metadata: { full_name: fullName, ...(memberInv ? { account: "member" } : {}) } });
      if (error || !data.user) return fail(res, 400, error?.message ?? "We couldn't create your account.");
      userId = data.user.id;
      await db.from("profiles").upsert({ id: userId, email: inv.email, full_name: fullName });
    }

    if (memberInv) {
      // one login per member and one member per login at each marina
      await db.from("member_accounts").delete().match({ marina_id: inv.marina_id, user_id: userId });
      const { error: aErr } = await db.from("member_accounts").upsert(
        { marina_id: inv.marina_id, customer_id: memberInv.customer_id, user_id: userId },
        { onConflict: "marina_id,customer_id" },
      );
      if (aErr) throw aErr;
      await db.from("member_invitations").update({ accepted_at: new Date().toISOString() }).eq("id", inv.id);
      return res.status(200).json({ ok: true, marinaId: inv.marina_id, kind: "member" });
    }
    const { error: mErr } = await db.from("memberships").upsert(
      { marina_id: inv.marina_id, user_id: userId, role: inv.role, allowed: inv.allowed, active: true },
      { onConflict: "marina_id,user_id" },
    );
    if (mErr) throw mErr;
    await db.from("invitations").update({ accepted_at: new Date().toISOString() }).eq("id", inv.id);
    res.status(200).json({ ok: true, marinaId: inv.marina_id, kind: "staff" });
  } catch (e) {
    console.error(e);
    fail(res, 500, (e as Error).message || "Something went wrong.");
  }
}
