import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, fail } from "./_lib.js";

/** GET /api/invitation?token=…  → what the join page needs to show. Public, but only reveals data for a valid token. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return fail(res, 405, "Method not allowed");
  try {
    const token = String(req.query.token ?? "");
    if (!token) return fail(res, 400, "This invitation link is incomplete.");
    const db = admin();
    let kind: "staff" | "member" = "staff";
    let { data: inv, error: invErr } = await db.from("invitations").select("email, full_name, role, marina_id, expires_at, accepted_at").eq("token", token).maybeSingle();
    if (invErr) throw invErr;
    if (!inv) {
      // a member's invitation to their own login
      const m = await db.from("member_invitations").select("email, full_name, marina_id, expires_at, accepted_at").eq("token", token).maybeSingle();
      if (m.data) { inv = { ...m.data, role: "Member" }; kind = "member"; }
    }
    if (!inv) return fail(res, 404, "This invitation link isn't valid anymore.");
    if (inv.accepted_at) return fail(res, 410, "This invitation has already been used.");
    if (new Date(inv.expires_at) < new Date()) return fail(res, 410, "This invitation has expired.");
    const [{ data: marina }, { data: profile }] = await Promise.all([
      db.from("marinas").select("name").eq("id", inv.marina_id).single(),
      db.from("profiles").select("id").eq("email", inv.email.toLowerCase()).maybeSingle(),
    ]);
    res.status(200).json({ email: inv.email, name: inv.full_name, role: inv.role, marinaId: inv.marina_id, marinaName: marina?.name ?? "", hasAccount: !!profile, kind });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Something went wrong.");
  }
}
