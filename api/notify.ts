import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, appUrl, caller, emailHtml, esc, fail, sendEmail } from "./_lib.js";

/**
 * POST /api/notify { marinaId, workOrderId, updateId }
 * Emails a member about a work order update that staff shared with them.
 * Only staff at the marina can call it, only shared updates are sent, each update is sent once,
 * and members who turned emails off in their app get nothing.
 */

type WOUpdate = { id: string; text: string; stage?: string | null; shared: boolean; kind: string; emailedAt?: string };
type WO = { id: string; number: string; title: string; customerId: string | null; boatId: string | null; stage: string; updates: WOUpdate[]; quote?: { total: number } | null };

const STAGE_MEMBER: Record<string, string> = { Requested: "Received", Approved: "Approved", Scheduled: "Scheduled", "In progress": "In progress", Ready: "Ready", Complete: "Done" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return fail(res, 405, "Method not allowed");
  try {
    const user = await caller(req);
    if (!user) return fail(res, 401, "Please log in again.");
    const { marinaId, workOrderId, updateId } = (req.body ?? {}) as { marinaId?: string; workOrderId?: string; updateId?: string };
    if (!marinaId || !workOrderId || !updateId) return fail(res, 400, "Missing details.");
    const db = admin();
    const { data: me } = await db.from("memberships").select("active").match({ marina_id: marinaId, user_id: user.id }).maybeSingle();
    if (!me?.active) return fail(res, 403, "You don't work at this marina.");

    // the app saves in the background: give the update a few seconds to arrive
    let wo: WO | null = null;
    let upd: WOUpdate | undefined;
    for (let i = 0; i < 6 && !upd; i++) {
      if (i) await wait(1500);
      const { data } = await db.from("records").select("data").match({ marina_id: marinaId, kind: "workOrders", id: workOrderId }).maybeSingle();
      wo = (data?.data as WO) ?? null;
      upd = wo?.updates?.find((u) => u.id === updateId);
    }
    if (!wo || !upd) return fail(res, 404, "That update wasn't saved.");
    if (!upd.shared || upd.emailedAt || !wo.customerId) return res.status(200).json({ sent: false });

    const { data: account } = await db.from("member_accounts").select("user_id, notify_email").match({ marina_id: marinaId, customer_id: wo.customerId }).maybeSingle();
    if (account && account.notify_email === false) return res.status(200).json({ sent: false });
    let to: string | undefined;
    if (account?.user_id) to = (await db.auth.admin.getUserById(account.user_id)).data.user?.email;
    const { data: crow } = await db.from("records").select("data").match({ marina_id: marinaId, kind: "customers", id: wo.customerId }).maybeSingle();
    const customer = crow?.data as { firstName?: string; email?: string } | undefined;
    to = to || customer?.email;
    if (!to) return res.status(200).json({ sent: false });
    const { data: boatRow } = wo.boatId ? await db.from("records").select("data").match({ marina_id: marinaId, kind: "boats", id: wo.boatId }).maybeSingle() : { data: null };
    const boat = (boatRow?.data as { name?: string } | undefined)?.name;
    const { data: marina } = await db.from("marinas").select("name").eq("id", marinaId).single();

    const origin = appUrl(req);
    const link = `${origin}/member/service/${wo.id}`;
    const estimate = upd.kind === "estimate" && wo.quote ? `$${wo.quote.total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null;
    const title = estimate ? `Your estimate is ready` : upd.stage ? `${STAGE_MEMBER[upd.stage] ?? upd.stage}: ${wo.title}` : `Update on ${wo.title}`;
    const lines = [
      `Hi ${esc(customer?.firstName ?? "there")}, here's an update on ${esc(wo.number)}${boat ? ` for ${esc(boat)}` : ""} at ${esc(marina?.name ?? "the marina")}.`,
      `<b>${esc(wo.title)}</b><br>${esc(upd.text)}`,
      ...(estimate ? [`The estimate comes to <b>${estimate}</b>. You can approve it or ask a question in the app.`] : []),
    ];
    await sendEmail({
      to,
      subject: estimate ? `Estimate ready: ${wo.title}` : title,
      html: emailHtml({ origin, title: esc(title), lines, button: { label: estimate ? "Review the estimate" : "See the work order", href: link }, foot: "You can turn these emails off in your profile in the member app." }),
      text: `${lines.join("\n\n").replace(/<br>/g, "\n").replace(/<[^>]+>/g, "")}\n\n${link}`,
    });

    // remember it was sent, so it never goes twice
    const updates = wo.updates.map((u) => (u.id === upd!.id ? { ...u, emailedAt: new Date().toISOString() } : u));
    await db.from("records").update({ data: { ...wo, updates } }).match({ marina_id: marinaId, kind: "workOrders", id: wo.id });
    res.status(200).json({ sent: true });
  } catch (e) {
    console.error(e);
    fail(res, 500, (e as Error).message || "Something went wrong.");
  }
}
