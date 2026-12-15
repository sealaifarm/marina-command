import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, appUrl, emailHtml, esc, fail, sendEmail } from "./_lib.js";

/**
 * GET /api/cron-reminders — run once a day by Vercel Cron (see vercel.json).
 *
 * Document expiry reminders (insurance, registration, ID, anything with an expiry date):
 *  - the member gets one email when a document is about to run out (the marina's "remind before" days)
 *    and one more when it has expired;
 *  - the marina's managers (and anyone who can open Documents) get one short summary of the members reminded.
 * Each reminder is written on the document (`reminders`), keyed by its expiry date, so nothing is sent twice
 * and a renewed document starts fresh. Members who already sent a renewal for review aren't reminded.
 */

type Doc = { id: string; customerId: string; kind: string; title?: string; status: string; archived?: boolean; expiresOn?: string | null; reminders?: string[] };
type Customer = { id: string; firstName: string; lastName: string; email?: string; kind: string };

const DAY = 86_400_000;
const daysUntil = (iso: string, now: Date) => Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${now.toISOString().slice(0, 10)}T12:00:00Z`)) / DAY);
const fmt = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return fail(res, 401, "Not allowed.");
  const now = new Date();
  const origin = appUrl(req);
  const db = admin();
  const summary: { marina: string; members: number; staff: number }[] = [];
  try {
    const { data: marinas, error } = await db.from("marinas").select("id, name, settings");
    if (error) throw error;
    for (const m of marinas ?? []) {
      const settings = (m.settings ?? {}) as { docReminderDays?: number; phone?: string; email?: string };
      const ahead = settings.docReminderDays ?? 30;
      const { data: rows, error: e1 } = await db.from("records").select("id, data").match({ marina_id: m.id, kind: "documents" });
      if (e1) throw e1;
      const docs = (rows ?? []).map((r) => r.data as Doc);
      if (!docs.length) continue;
      const { data: crow } = await db.from("records").select("data").match({ marina_id: m.id, kind: "customers" });
      const customers = new Map((crow ?? []).map((r) => [(r.data as Customer).id, r.data as Customer]));
      const { data: optOut } = await db.from("member_accounts").select("customer_id").match({ marina_id: m.id, notify_email: false });
      const quiet = new Set((optOut ?? []).map((x) => x.customer_id as string));
      const { data: withApp } = await db.from("member_accounts").select("customer_id").eq("marina_id", m.id);
      const hasApp = new Set((withApp ?? []).map((x) => x.customer_id as string));

      const staffLines: string[] = [];
      let sentMembers = 0;
      for (const d of docs) {
        if (d.archived || d.status !== "Approved" || !d.expiresOn) continue;
        const left = daysUntil(d.expiresOn, now);
        const stage = left < 0 ? "expired" : left <= ahead ? "soon" : null;
        if (!stage || left < -30) continue;
        const key = `${stage}:${d.expiresOn}`;
        if ((d.reminders ?? []).includes(key)) continue;
        // a renewal already waiting for review: nothing to remind about
        if (docs.some((x) => x.customerId === d.customerId && x.kind === d.kind && !x.archived && x.status === "Pending review")) continue;
        const c = customers.get(d.customerId);
        if (!c) continue;
        const what = d.kind === "Insurance" ? "boat insurance" : d.kind === "Registration" ? "boat registration" : d.kind === "Photo ID" ? "photo ID" : (d.title || "document");
        const when = stage === "expired" ? `expired on ${fmt(d.expiresOn)}` : left === 0 ? "expires today" : `expires on ${fmt(d.expiresOn)}`;
        let emailed = false;
        if (c.email && !quiet.has(c.id)) {
          const app = hasApp.has(c.id);
          const contact = [settings.phone, settings.email].filter(Boolean).join(" or ");
          const lines = [
            `Hi ${esc(c.firstName)}, the ${what} we have on file for you at ${esc(m.name)} ${when}.`,
            app ? "Please upload the new one in the member app. It only takes a minute, and you can take a photo of it with your phone." : `Please send the new one to the marina office${contact ? ` (${esc(contact)})` : ""}.`,
          ];
          try {
            await sendEmail({
              to: c.email,
              subject: stage === "expired" ? `Your ${what} has expired` : `Your ${what} ${when}`,
              html: emailHtml({ origin, title: stage === "expired" ? `Your ${what} has expired` : `Time to renew your ${what}`, lines, button: app ? { label: "Upload the new one", href: `${origin}/member/documents` } : undefined, foot: `You get this because you keep a boat at ${esc(m.name)}.` }),
              text: `${lines.join("\n\n").replace(/<[^>]+>/g, "")}${app ? `\n\n${origin}/member/documents` : ""}`,
            });
            emailed = true;
            sentMembers++;
          } catch (e) {
            console.error(`reminder to ${d.customerId} failed`, e);
          }
        }
        staffLines.push(`${esc(c.firstName)} ${esc(c.lastName)}: ${what} ${when}${emailed ? "" : " (no email sent)"}`);
        const reminders = [...(d.reminders ?? []), key];
        await db.from("records").update({ data: { ...d, reminders } }).match({ marina_id: m.id, kind: "documents", id: d.id });
      }

      if (staffLines.length) {
        const { data: team } = await db.from("memberships").select("role, allowed, profiles(email, full_name)").match({ marina_id: m.id, active: true });
        const to = (team ?? [])
          .filter((t) => t.role === "Manager" || (t.allowed ? (t.allowed as string[]).includes("/customers/documents") : t.role === "Office"))
          .map((t) => (t.profiles as unknown as { email: string } | null)?.email)
          .filter((x): x is string => !!x);
        for (const email of to) {
          try {
            await sendEmail({
              to: email,
              subject: `${staffLines.length === 1 ? "1 member" : `${staffLines.length} members`} reminded about documents`,
              html: emailHtml({ origin, title: "Document reminders", lines: [`These members at ${esc(m.name)} were reminded today:`, staffLines.map((l) => `• ${l}`).join("<br>")], button: { label: "Open Documents", href: `${origin}/customers/documents` } }),
              text: `These members at ${m.name} were reminded today:\n${staffLines.map((l) => `- ${l.replace(/&[a-z#0-9]+;/g, "")}`).join("\n")}\n\n${origin}/customers/documents`,
            });
          } catch (e) {
            console.error("staff summary failed", e);
          }
        }
        summary.push({ marina: m.id, members: sentMembers, staff: to.length });
      }
    }
    res.status(200).json({ ok: true, summary });
  } catch (e) {
    console.error(e);
    fail(res, 500, (e as Error).message || "Something went wrong.");
  }
}
