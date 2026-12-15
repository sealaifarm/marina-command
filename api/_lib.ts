import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import type { VercelRequest, VercelResponse } from "@vercel/node";

// Server-only helpers for the /api functions. Secrets come from Vercel environment variables.

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

/** Supabase with the service role key: bypasses row-level security, so every function checks permissions itself. */
export function admin(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
}

/** The signed-in user making the request, from the Authorization header. */
export async function caller(req: VercelRequest) {
  const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

export function fail(res: VercelResponse, status: number, error: string) {
  res.status(status).json({ error });
}

export const ROLES = ["Manager", "Office", "Dockhand", "Maintenance"] as const;

export function appUrl(req: VercelRequest) {
  return process.env.APP_URL || `https://${req.headers["x-forwarded-host"] ?? req.headers.host}`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The branded email shell: logo, heading, a few lines, an optional button and a small footer. */
export function emailHtml(p: { origin: string; title: string; lines: string[]; button?: { label: string; href: string }; foot?: string }) {
  return `<!doctype html><html><body style="margin:0;background:#FAFAF9;font-family:Montserrat,Helvetica,Arial,sans-serif;color:#1B1B1B">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border:1px solid #EAEBE7;border-radius:20px;padding:32px">
      <tr><td style="padding-bottom:24px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px;vertical-align:middle"><img src="${p.origin}/logo-dark.png" width="28" height="28" alt="" style="display:block;border:0"></td><td style="font-size:15px;font-weight:700;vertical-align:middle">Marina Command</td></tr></table></td></tr>
      <tr><td style="font-size:22px;font-weight:700;line-height:1.3;padding-bottom:12px">${p.title}</td></tr>
      ${p.lines.map((l) => `<tr><td style="font-size:15px;line-height:1.6;color:#4a4a48;padding-bottom:14px">${l}</td></tr>`).join("")}
      ${p.button ? `<tr><td style="padding:10px 0 24px"><a href="${p.button.href}" style="display:inline-block;background:#1B1B1B;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:14px 26px;border-radius:999px">${p.button.label}</a></td></tr>` : ""}
      ${p.foot ? `<tr><td style="font-size:13px;line-height:1.6;color:#767674">${p.foot}</td></tr>` : ""}
    </table>
  </td></tr></table></body></html>`;
}

export { esc };

export async function sendEmail(p: { to: string; subject: string; html: string; text: string }) {
  const resend = new Resend(env("RESEND_API_KEY"));
  const { error } = await resend.emails.send({ from: env("RESEND_FROM"), to: p.to, subject: p.subject, html: p.html, text: p.text });
  if (error) throw new Error(`Email could not be sent: ${error.message}`);
}

export async function sendMemberInviteEmail(p: { to: string; name: string; marinaName: string; link: string }) {
  const first = p.name.split(" ")[0];
  const origin = new URL(p.link).origin;
  await sendEmail({
    to: p.to,
    subject: `Your ${p.marinaName} member account`,
    html: emailHtml({
      origin,
      title: `Your ${esc(p.marinaName)} member account`,
      lines: [
        `${first ? `Hi ${esc(first)}, ` : ""}<b>${esc(p.marinaName)}</b> set up a member account for you.`,
        "See your slip, report an issue, follow service work on your boat and keep your insurance up to date, all from your phone.",
      ],
      button: { label: "Set up my account", href: p.link },
      foot: "This link works for 30 days. If you weren't expecting it, you can ignore this email.",
    }),
    text: `${p.marinaName} set up a member account for you.\n\nSet it up: ${p.link}\n\nThis link works for 30 days.`,
  });
}

export async function sendInviteEmail(p: { to: string; name: string; marinaName: string; inviterName: string; role: string; link: string }) {
  const resend = new Resend(env("RESEND_API_KEY"));
  const first = p.name.split(" ")[0];
  const html = `<!doctype html><html><body style="margin:0;background:#FAFAF9;font-family:Montserrat,Helvetica,Arial,sans-serif;color:#1B1B1B">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border:1px solid #EAEBE7;border-radius:20px;padding:32px">
      <tr><td style="padding-bottom:24px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:10px;vertical-align:middle"><img src="${new URL(p.link).origin}/logo-dark.png" width="28" height="28" alt="" style="display:block;border:0"></td><td style="font-size:15px;font-weight:700;vertical-align:middle">Marina Command</td></tr></table></td></tr>
      <tr><td style="font-size:22px;font-weight:700;line-height:1.3;padding-bottom:12px">Join ${esc(p.marinaName)}</td></tr>
      <tr><td style="font-size:15px;line-height:1.6;color:#4a4a48;padding-bottom:24px">${first ? `Hi ${esc(first)}, ` : ""}${esc(p.inviterName)} invited you to join <b>${esc(p.marinaName)}</b> on Marina Command as <b>${esc(p.role)}</b>.</td></tr>
      <tr><td style="padding-bottom:24px"><a href="${p.link}" style="display:inline-block;background:#1B1B1B;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:14px 26px;border-radius:999px">Accept invitation</a></td></tr>
      <tr><td style="font-size:13px;line-height:1.6;color:#767674">This link works for 14 days. If you weren't expecting it, you can ignore this email.</td></tr>
    </table>
  </td></tr></table></body></html>`;
  const { error } = await resend.emails.send({
    from: env("RESEND_FROM"),
    to: p.to,
    subject: `You're invited to join ${p.marinaName} on Marina Command`,
    html,
    text: `${p.inviterName} invited you to join ${p.marinaName} on Marina Command as ${p.role}.\n\nAccept the invitation: ${p.link}\n\nThis link works for 14 days.`,
  });
  if (error) throw new Error(`Email could not be sent: ${error.message}`);
}
