import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, appUrl, caller, fail, sendMemberInviteEmail } from "./_lib.js";

/**
 * POST /api/member-invite { invitationId }
 * Emails a member invitation. Staff create the invitation with the create_member_invite() database
 * function (which checks their access); this only sends invitations the caller created themselves.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return fail(res, 405, "Method not allowed");
  try {
    const user = await caller(req);
    if (!user) return fail(res, 401, "Please log in again.");
    const { invitationId } = (req.body ?? {}) as { invitationId?: string };
    if (!invitationId) return fail(res, 400, "Missing invitation.");
    const db = admin();
    const { data: inv, error } = await db.from("member_invitations").select("*").eq("id", invitationId).is("accepted_at", null).maybeSingle();
    if (error) throw error;
    if (!inv || inv.invited_by !== user.id) return fail(res, 404, "This invitation no longer exists.");
    const { data: me } = await db.from("memberships").select("active").match({ marina_id: inv.marina_id, user_id: user.id }).maybeSingle();
    if (!me?.active) return fail(res, 403, "You don't work at this marina anymore.");
    const { data: marina } = await db.from("marinas").select("name").eq("id", inv.marina_id).single();
    await sendMemberInviteEmail({ to: inv.email, name: inv.full_name, marinaName: marina?.name ?? "Your marina", link: `${appUrl(req)}/join?token=${inv.token}` });
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    fail(res, 500, (e as Error).message || "Something went wrong.");
  }
}
