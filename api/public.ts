import type { VercelRequest, VercelResponse } from "@vercel/node";
import { admin, fail } from "./_lib.js";

/*
 * The customer page behind the QR codes. No login.
 *   GET  /api/public?m=<marina code>[&c=<personal code>]   → what the page needs to show
 *   POST /api/public  { m, c?, type: "report" | "floatplan" | "back", ... }
 * Customers never touch the database directly: this function checks the marina code,
 * validates every field and only ever adds a problem report or a float plan
 * (or marks the customer's own float plan as back).
 */

const CATEGORIES = ["Electrical", "Water", "Dock repair", "Security", "Neighbor boat", "Other"];
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const rid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

type Row = { id: string; data: Record<string, unknown> };

async function context(m: string, c: string) {
  const db = admin();
  const { data: marina, error } = await db.from("marinas").select("id, name").eq("public_code", m).maybeSingle();
  if (error) throw error;
  if (!marina) return null;
  const records = (kind: string) => db.from("records").select("id, data").eq("marina_id", marina.id).eq("kind", kind);

  const { data: slips } = await records("slips");
  let person: { id: string; name: string; phone: string; boats: { id: string; name: string; slipId: string | null }[] } | null = null;
  let openPlans: { id: string; boatName: string; returnBy: string }[] = [];
  if (c) {
    const { data: cust } = await records("customers").filter("data->>portalToken", "eq", c).maybeSingle();
    if (cust) {
      const d = (cust as Row).data;
      const { data: boats } = await records("boats").filter("data->>ownerId", "eq", cust.id);
      const { data: plans } = await records("floatPlans").filter("data->>customerId", "eq", cust.id).filter("data->>status", "eq", "Out");
      person = {
        id: cust.id,
        name: `${d.firstName ?? ""} ${d.lastName ?? ""}`.trim(),
        phone: String(d.phone ?? ""),
        boats: ((boats ?? []) as Row[]).map((b) => ({ id: b.id, name: String(b.data.name ?? ""), slipId: (b.data.slipId as string | null) ?? null })),
      };
      openPlans = ((plans ?? []) as Row[]).map((p) => ({ id: p.id, boatName: String(p.data.boatName ?? ""), returnBy: String(p.data.returnBy ?? "") }));
    }
  }
  const slipIds = ((slips ?? []) as Row[]).map((s) => s.id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  /** each slip's dock; slip names can be anything ("Fuel", "T-1"), so the dock is never guessed from the name */
  const slipDock = new Map(((slips ?? []) as Row[]).map((s) => [s.id, String(s.data.dockId ?? "") || null]));
  return { db, marina, slipIds, slipDock, person, openPlans };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    if (req.method === "GET") {
      const ctx = await context(String(req.query.m ?? ""), String(req.query.c ?? ""));
      if (!ctx) return fail(res, 404, "This link isn't working. Please ask the marina office for a new one.");
      return res.status(200).json({
        marinaName: ctx.marina.name,
        slips: ctx.slipIds,
        person: ctx.person && { name: ctx.person.name, phone: ctx.person.phone, boats: ctx.person.boats },
        openPlans: ctx.openPlans,
      });
    }
    if (req.method !== "POST") return fail(res, 405, "Method not allowed");

    const b = (req.body ?? {}) as Record<string, unknown>;
    if (str(b.website, 10)) return res.status(200).json({ ok: true }); // bots fill hidden fields
    const ctx = await context(str(b.m, 64), str(b.c, 128));
    if (!ctx) return fail(res, 404, "This link isn't working. Please ask the marina office for a new one.");
    const { db, marina, slipIds, slipDock, person } = ctx;
    const insert = (kind: string, id: string, data: Record<string, unknown>) =>
      db.from("records").insert({ marina_id: marina.id, kind, id, data, updated_by: null });

    if (b.type === "report") {
      const message = str(b.message, 2000);
      if (!message) return fail(res, 400, "Please tell us what's wrong.");
      const category = CATEGORIES.includes(String(b.category)) ? String(b.category) : "Other";
      const slipId = slipIds.includes(String(b.slipId)) ? String(b.slipId) : null;
      const id = rid("rp");
      const { error } = await insert("reports", id, {
        id, customerId: person?.id ?? null, reporterName: str(b.name, 100) || person?.name || "Member", phone: str(b.phone, 40) || person?.phone || "",
        slipId, dockId: slipId ? slipDock.get(slipId) ?? null : null, category, message, status: "New", taskId: null,
        createdAt: new Date().toISOString(), source: "page",
      });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (b.type === "floatplan") {
      const boatName = str(b.boatName, 100);
      const name = str(b.name, 100);
      const destination = str(b.destination, 200);
      const departAt = new Date(String(b.departAt));
      const returnBy = new Date(String(b.returnBy));
      if (!boatName || !name || !destination) return fail(res, 400, "Please fill in your boat, your name and where you're going.");
      if (isNaN(departAt.getTime()) || isNaN(returnBy.getTime()) || returnBy <= departAt) return fail(res, 400, "Please check when you'll be back.");
      const boat = person?.boats.find((x) => x.id === b.boatId);
      const id = rid("fp");
      const { error } = await insert("floatPlans", id, {
        id, customerId: person?.id ?? null, boatId: boat?.id ?? null, boatName, slipId: boat?.slipId ?? (slipIds.includes(String(b.slipId)) ? String(b.slipId) : null),
        name, phone: str(b.phone, 40), people: Math.min(99, Math.max(1, Number(b.people) || 1)), destination,
        departAt: departAt.toISOString(), returnBy: returnBy.toISOString(),
        emergencyName: str(b.emergencyName, 100), emergencyPhone: str(b.emergencyPhone, 40), notes: str(b.notes, 1000),
        status: "Out", source: "customer", createdAt: new Date().toISOString(), returnedAt: null,
      });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (b.type === "back") {
      if (!person) return fail(res, 403, "Please use your personal link.");
      const { data: plan } = await db.from("records").select("id, data").match({ marina_id: marina.id, kind: "floatPlans", id: str(b.planId, 64) }).maybeSingle();
      if (!plan || (plan as Row).data.customerId !== person.id) return fail(res, 404, "We couldn't find that float plan.");
      const { error } = await db.from("records").update({ data: { ...(plan as Row).data, status: "Returned", returnedAt: new Date().toISOString() } })
        .match({ marina_id: marina.id, kind: "floatPlans", id: plan.id });
      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return fail(res, 400, "Unknown request.");
  } catch (e) {
    console.error(e);
    fail(res, 500, "Something went wrong. Please try again, or call the marina office.");
  }
}
