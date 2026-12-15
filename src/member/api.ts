import type { Launch, LaunchStatus, CustomerReport, DocKind, DocStatus, FloatPlan, MemberDocument, Power, ReportCategory, State, WOQuote, WOStage, WorkOrder } from "../data/types";
import { isCloud, sb } from "../lib/supabase";
import { removeFile, uploadFile } from "../lib/files";
import { nextWONumber } from "../lib/service";
import { ratesOf } from "../lib/rates";
import { requiredDocs } from "../lib/documents";
import { addDays, today } from "../lib/date";

/*
 * Everything the member app reads and does.
 * Cloud: member_portal() and the member_* database functions (supabase/migrations/0003), which only ever
 * touch the signed-in member's own records. Demo: the same, on this browser's sample data.
 */

export interface Portal {
  marina: { id: string; name: string; phone: string; email: string; address: string; requiredDocs: DocKind[]; insuranceMinimum: number; docReminderDays: number };
  me: { customerId: string; firstName: string; lastName: string; phone: string; email: string; city: string; since: string; emergencyName: string; emergencyPhone: string; notifyEmail: boolean; lastSeenAt: string | null };
  boats: { id: string; name: string; make: string; type: string; year: number; length: number; beam: number; draft: number; power: Power; registration: string; slipId: string | null }[];
  slips: { id: string; dockId: string; dockName: string | null; length: number; width: number; depth: number; power: Power[]; water: boolean }[];
  allSlips: string[];
  reservations: { id: string; code: string; arrival: string; departure: string; status: string; slipId: string | null; boatName: string | null }[];
  documents: { id: string; kind: DocKind; title: string; fileName: string; path: string; size: number; mime: string; boatId: string | null; expiresOn: string | null; status: DocStatus; reviewNote: string; carrier: string; policyNumber: string; liability: number | null; uploadedAt: string; uploadedBy: string }[];
  requests: { id: string; category: ReportCategory; message: string; status: CustomerReport["status"]; slipId: string | null; createdAt: string; photo: string | null; workOrderId: string | null; taskDone: boolean | null }[];
  workOrders: { id: string; number: string; title: string; description: string; stage: WOStage; onHold: string | null; boatId: string | null; slipId: string | null; scheduledFor: string | null; checklistDone: number; checklistTotal: number; quote: WOQuote | null; approval: WorkOrder["approval"]; updates: { id: string; at: string; text: string; kind: string; stage: WOStage | null; byMember: boolean }[]; createdAt: string; completedAt: string | null }[];
  floatPlans: { id: string; boatName: string; destination: string; departAt: string; returnBy: string }[];
  /** boats in the dry stack and their launches (last 30 days and ahead) */
  dryStack: DryStack;
}

export interface DryStack {
  open: string;
  close: string;
  boats: { id: string; name: string; rackSpot: string }[];
  launches: { id: string; boatId: string; date: string; time: string; backBy: string | null; status: LaunchStatus; note: string; launchedAt: string | null; returningAt: string | null; retrievedAt: string | null }[];
}
export interface LaunchInput { boatId: string; date: string; time: string; backBy: string | null; note: string }

export interface DocInput { kind: DocKind; title?: string; expiresOn: string; carrier: string; policyNumber: string; liability: string; boatId: string | null; file: File }
export interface PlanInput { boatId: string; destination: string; departAt: string; returnBy: string; people: number; emergencyName: string; emergencyPhone: string; notes: string }

export interface MemberApi {
  marinaId: string;
  portal(): Promise<Portal>;
  updateProfile(p: { phone: string; city: string; emergencyName: string; emergencyPhone: string; notifyEmail: boolean }): Promise<void>;
  report(p: { category: ReportCategory; message: string; slipId: string | null; photo: File | null }): Promise<void>;
  requestService(p: { title: string; description: string; boatId: string | null; photo: File | null }): Promise<void>;
  respondEstimate(woId: string, approve: boolean, note: string): Promise<void>;
  addDocument(d: DocInput): Promise<void>;
  removeDocument(id: string): Promise<void>;
  floatPlan(p: PlanInput): Promise<void>;
  back(planId: string): Promise<void>;
  requestLaunch(p: LaunchInput): Promise<void>;
  cancelLaunch(id: string): Promise<void>;
  headingBack(id: string): Promise<void>;
  seen(): Promise<void>;
}

/* ------------------------------------------------------------------ */
/* Cloud                                                               */
/* ------------------------------------------------------------------ */

const friendly = (e: { message?: string } | null) => new Error((e?.message ?? "Something went wrong. Please try again.").replace(/^.*?ERROR:\s*/, ""));

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb().rpc(fn, args);
  if (error) throw friendly(error);
  return data as T;
}

export function cloudApi(marinaId: string, customerId: string): MemberApi {
  const folder = `members/${customerId}`;
  return {
    marinaId,
    async portal() {
      const [p, dryStack] = await Promise.all([rpc<Portal>("member_portal", { m: marinaId }), rpc<DryStack>("member_dry_stack", { m: marinaId })]);
      return { ...p, dryStack };
    },
    requestLaunch: (p) => rpc("member_request_launch", { m: marinaId, boat: p.boatId, day: p.date, at: p.time, back: p.backBy, note: p.note }),
    cancelLaunch: (id) => rpc("member_cancel_launch", { m: marinaId, launch: id }),
    headingBack: (id) => rpc("member_heading_back", { m: marinaId, launch: id }),
    updateProfile: (p) => rpc("member_update_profile", { m: marinaId, phone: p.phone, city: p.city, emergency_name: p.emergencyName, emergency_phone: p.emergencyPhone, notify_email: p.notifyEmail }),
    async report(p) {
      const photo = p.photo ? (await uploadFile(marinaId, folder, p.photo)).path : null;
      await rpc("member_report", { m: marinaId, category: p.category, message: p.message, slip: p.slipId, photo });
    },
    async requestService(p) {
      const photo = p.photo ? (await uploadFile(marinaId, folder, p.photo)).path : null;
      await rpc("member_request_service", { m: marinaId, title: p.title, description: p.description, boat: p.boatId, photo });
    },
    respondEstimate: (wo, approve, note) => rpc("member_respond_estimate", { m: marinaId, wo, approve, note }),
    async addDocument(d) {
      const f = await uploadFile(marinaId, folder, d.file);
      try {
        await rpc("member_add_document", { m: marinaId, doc: { kind: d.kind, title: d.title, expiresOn: d.expiresOn, carrier: d.carrier, policyNumber: d.policyNumber, liability: d.liability.replace(/[^\d.]/g, ""), boatId: d.boatId, ...f } });
      } catch (e) {
        await removeFile(f.path);
        throw e;
      }
    },
    async removeDocument(id) {
      const path = await rpc<string>("member_remove_document", { m: marinaId, doc: id });
      await removeFile(path);
    },
    floatPlan: (p) => rpc("member_float_plan", { m: marinaId, plan: p }),
    back: (plan) => rpc("member_back", { m: marinaId, plan }),
    seen: () => rpc("member_seen", { m: marinaId }),
  };
}

export async function myMemberMarinas(): Promise<{ marinaId: string; marinaName: string; customerId: string }[]> {
  const { data, error } = await sb().rpc("my_member_marinas");
  if (error) throw friendly(error);
  return ((data ?? []) as { marina_id: string; marina_name: string; customer_id: string }[]).map((r) => ({ marinaId: r.marina_id, marinaName: r.marina_name, customerId: r.customer_id }));
}

/** Link the signed-in account to member records with the same email. */
export async function claimMemberships(): Promise<number> {
  const { data, error } = await sb().rpc("claim_memberships");
  if (error) throw friendly(error);
  return Number(data ?? 0);
}

/* ------------------------------------------------------------------ */
/* Demo: the sample marina in this browser                             */
/* ------------------------------------------------------------------ */

const KEY = "marina-command:v1";
export const DEMO_MEMBER_KEY = "marina-command:member";

function readState(): State {
  const s = JSON.parse(localStorage.getItem(KEY) || "null") as State | null;
  if (!s) throw new Error("Open the staff app once to load the sample marina.");
  return { ...s, documents: s.documents ?? [], workOrders: s.workOrders ?? [], floatPlans: s.floatPlans ?? [], launches: s.launches ?? [] };
}
function writeState(s: State) {
  localStorage.setItem(KEY, JSON.stringify(s));
  // let an open staff tab pick it up
  window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: JSON.stringify(s) }));
}
const rid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();
const clip = (v: string, n: number) => (v ?? "").trim().slice(0, n);

/** the same view as member_portal(), built from local data */
export function buildPortal(s: State, cid: string): Portal {
  const c = s.customers.find((x) => x.id === cid);
  if (!c) throw new Error("Your member record was removed. Please call the marina office.");
  const boats = s.boats.filter((b) => b.ownerId === cid);
  const slipIds = boats.map((b) => b.slipId).filter(Boolean) as string[];
  const seen = JSON.parse(localStorage.getItem(`${DEMO_MEMBER_KEY}:seen:${cid}`) || "null") as string | null;
  const prefs = JSON.parse(localStorage.getItem(`${DEMO_MEMBER_KEY}:notify:${cid}`) || "true") as boolean;
  return {
    marina: { id: "demo", name: s.settings.name, phone: s.settings.phone, email: s.settings.email, address: s.settings.address, requiredDocs: requiredDocs(s.settings), insuranceMinimum: s.settings.insuranceMinimum ?? 0, docReminderDays: s.settings.docReminderDays ?? 30 },
    me: { customerId: cid, firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email, city: c.city, since: c.since, emergencyName: c.emergencyName ?? "", emergencyPhone: c.emergencyPhone ?? "", notifyEmail: prefs, lastSeenAt: seen },
    boats: boats.map((b) => ({ id: b.id, name: b.name, make: b.make, type: b.type, year: b.year, length: b.length, beam: b.beam, draft: b.draft, power: b.power, registration: b.registration, slipId: b.slipId })).sort((a, b) => a.name.localeCompare(b.name)),
    slips: s.slips.filter((x) => slipIds.includes(x.id)).map((x) => ({ id: x.id, dockId: x.dockId, dockName: s.docks.find((d) => d.id === x.dockId)?.name ?? null, length: x.length, width: x.width, depth: x.depth, power: x.power, water: x.water })),
    allSlips: s.slips.map((x) => x.id),
    reservations: s.reservations.filter((r) => r.customerId === cid && r.status !== "Cancelled").map((r) => ({ id: r.id, code: r.code, arrival: r.arrival, departure: r.departure, status: r.status, slipId: r.slipId, boatName: s.boats.find((b) => b.id === r.boatId)?.name ?? null })).sort((a, b) => b.arrival.localeCompare(a.arrival)),
    documents: s.documents.filter((d) => d.customerId === cid && !d.archived).map((d) => ({ id: d.id, kind: d.kind, title: d.title, fileName: d.fileName, path: d.path, size: d.size, mime: d.mime, boatId: d.boatId, expiresOn: d.expiresOn, status: d.status, reviewNote: d.reviewNote, carrier: d.carrier ?? "", policyNumber: d.policyNumber ?? "", liability: d.liability ?? null, uploadedAt: d.uploadedAt, uploadedBy: d.uploadedBy })).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    requests: s.reports.filter((r) => r.customerId === cid).map((r) => ({ id: r.id, category: r.category, message: r.message, status: r.status, slipId: r.slipId, createdAt: r.createdAt, photo: r.photo ?? null, workOrderId: r.workOrderId ?? null, taskDone: r.taskId ? s.tasks.find((t) => t.id === r.taskId)?.status === "Done" : null })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    workOrders: s.workOrders.filter((w) => w.customerId === cid).map((w) => ({
      id: w.id, number: w.number, title: w.title, description: w.description, stage: w.stage, onHold: w.onHold, boatId: w.boatId, slipId: w.slipId, scheduledFor: w.scheduledFor,
      checklistDone: w.checklist.filter((x) => x.done).length, checklistTotal: w.checklist.length, quote: w.quote, approval: w.approval,
      updates: w.updates.filter((u) => u.shared).map((u) => ({ id: u.id, at: u.at, text: u.text, kind: u.kind, stage: u.stage ?? null, byMember: !!u.byMember })).sort((a, b) => a.at.localeCompare(b.at)),
      createdAt: w.createdAt, completedAt: w.completedAt,
    })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    floatPlans: s.floatPlans.filter((f) => f.customerId === cid && f.status === "Out").map((f) => ({ id: f.id, boatName: f.boatName, destination: f.destination, departAt: f.departAt, returnBy: f.returnBy })),
    dryStack: {
      open: s.settings.dryStackOpen ?? "07:00",
      close: s.settings.dryStackClose ?? "19:00",
      boats: boats.filter((b) => b.dryStack).map((b) => ({ id: b.id, name: b.name, rackSpot: b.rackSpot ?? "" })),
      launches: s.launches.filter((l) => l.customerId === cid && l.date >= addDays(today(), -30))
        .map((l) => ({ id: l.id, boatId: l.boatId, date: l.date, time: l.time, backBy: l.backBy, status: l.status, note: l.note, launchedAt: l.launchedAt, returningAt: l.returningAt, retrievedAt: l.retrievedAt }))
        .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`)),
    },
  };
}

export function demoApi(cid: string): MemberApi {
  const name = (s: State) => { const c = s.customers.find((x) => x.id === cid)!; return `${c.firstName} ${c.lastName}`; };
  const change = async (fn: (s: State) => State | void) => {
    await new Promise((r) => setTimeout(r, 250)); // feel like a real save
    const s = readState();
    writeState(fn(s) ?? s);
  };
  const log = (s: State, text: string) => { s.activity = [{ id: rid("a"), at: now(), staffId: null, text, customerId: cid }, ...s.activity].slice(0, 400); };
  return {
    marinaId: "demo",
    portal: async () => buildPortal(readState(), cid),
    updateProfile: (p) => change((s) => {
      localStorage.setItem(`${DEMO_MEMBER_KEY}:notify:${cid}`, JSON.stringify(p.notifyEmail));
      s.customers = s.customers.map((c) => (c.id === cid ? { ...c, phone: clip(p.phone, 40), city: clip(p.city, 100), emergencyName: clip(p.emergencyName, 100), emergencyPhone: clip(p.emergencyPhone, 40) } : c));
    }),
    async report(p) {
      if (!p.message.trim()) throw new Error("Please tell us what's wrong.");
      const photo = p.photo ? (await uploadFile(null, "", p.photo)).path : null;
      await change((s) => {
        const c = s.customers.find((x) => x.id === cid)!;
        const slip = s.slips.find((x) => x.id === p.slipId);
        s.reports = [{ id: rid("rp"), customerId: cid, reporterName: name(s), phone: c.phone, slipId: slip?.id ?? null, dockId: slip?.dockId ?? null, category: p.category, message: clip(p.message, 2000), status: "New", taskId: null, createdAt: now(), source: "app", photo }, ...s.reports];
      });
    },
    async requestService(p) {
      if (!p.title.trim()) throw new Error("Please say what you need done.");
      const photo = p.photo ? (await uploadFile(null, "", p.photo)).path : null;
      await change((s) => {
        const boat = s.boats.find((b) => b.id === p.boatId && b.ownerId === cid);
        const w: WorkOrder = {
          id: rid("wo"), number: nextWONumber(s.workOrders), title: clip(p.title, 140), description: clip(p.description, 4000), customerId: cid, boatId: boat?.id ?? null, slipId: boat?.slipId ?? null, reportId: null,
          stage: "Requested", onHold: null, priority: "Normal", assigneeIds: [], scheduledFor: null, dueBy: null, estimateHours: null, laborRate: ratesOf(s.settings).laborRate,
          parts: [], checklist: [], time: [], timers: [], quote: null, approval: { state: "not-needed", at: null, note: "" }, photo, source: "member", createdAt: now(), completedAt: null,
          updates: [{ id: rid("u"), at: now(), by: null, byMember: true, kind: "created", text: `Requested by ${name(s)}`, shared: true }],
        };
        s.workOrders = [w, ...s.workOrders];
      });
    },
    respondEstimate: (wo, approve, note) => change((s) => {
      const w = s.workOrders.find((x) => x.id === wo && x.customerId === cid);
      if (!w || w.approval.state !== "waiting") throw new Error("This estimate isn't waiting for an answer anymore.");
      const n = clip(note, 1000);
      s.workOrders = s.workOrders.map((x) => x.id !== wo ? x : {
        ...x,
        approval: { state: approve ? "approved" : "declined", at: now(), note: n, by: "member" },
        stage: approve && x.stage === "Requested" ? "Approved" : x.stage,
        updates: [...x.updates, { id: rid("u"), at: now(), by: null, byMember: true, kind: "approval", shared: true, stage: approve ? "Approved" : null, text: `Estimate ${approve ? "approved" : "declined"}${n ? `: ${n}` : ""}` }],
      });
      log(s, `${name(s)} ${approve ? "approved" : "declined"} the estimate for ${w.number}`);
    }),
    async addDocument(d) {
      const f = await uploadFile(null, "", d.file);
      await change((s) => {
        const doc: MemberDocument = {
          id: rid("doc"), customerId: cid, boatId: d.boatId, kind: d.kind, title: d.title || d.kind, fileName: f.fileName, path: f.path, size: f.size, mime: f.mime,
          expiresOn: d.expiresOn || null, carrier: clip(d.carrier, 120), policyNumber: clip(d.policyNumber, 80), liability: Number(d.liability.replace(/[^\d.]/g, "")) || null,
          status: "Pending review", reviewNote: "", uploadedBy: "member", uploadedAt: now(), reviewedBy: null, reviewedAt: null, reminders: [],
        };
        s.documents = [doc, ...s.documents];
        log(s, `${name(s)} uploaded ${d.kind.toLowerCase()} document`);
      });
    },
    async removeDocument(id) {
      let path = "";
      await change((s) => {
        const d = s.documents.find((x) => x.id === id && x.customerId === cid);
        if (!d) throw new Error("We couldn't find that document.");
        if (d.status !== "Pending review") throw new Error("The office already reviewed this document. Please call them to change it.");
        path = d.path;
        s.documents = s.documents.filter((x) => x.id !== id);
      });
      await removeFile(path);
    },
    floatPlan: (p) => change((s) => {
      const b = s.boats.find((x) => x.id === p.boatId && x.ownerId === cid);
      if (!b) throw new Error("Please choose your boat.");
      if (!p.destination.trim()) throw new Error("Please tell us where you're going.");
      if (!(new Date(p.returnBy) > new Date(p.departAt))) throw new Error("Please check when you'll be back.");
      const c = s.customers.find((x) => x.id === cid)!;
      const fp: FloatPlan = {
        id: rid("fp"), customerId: cid, boatId: b.id, boatName: b.name, slipId: b.slipId, name: name(s), phone: c.phone, people: Math.min(99, Math.max(1, p.people)),
        destination: clip(p.destination, 200), departAt: new Date(p.departAt).toISOString(), returnBy: new Date(p.returnBy).toISOString(),
        emergencyName: clip(p.emergencyName, 100), emergencyPhone: clip(p.emergencyPhone, 40), notes: clip(p.notes, 1000), status: "Out", source: "customer", createdAt: now(), returnedAt: null,
      };
      s.floatPlans = [fp, ...s.floatPlans];
    }),
    back: (plan) => change((s) => {
      s.floatPlans = s.floatPlans.map((f) => (f.id === plan && f.customerId === cid ? { ...f, status: "Returned", returnedAt: now() } : f));
    }),
    requestLaunch: (p) => change((s) => {
      const b = s.boats.find((x) => x.id === p.boatId && x.ownerId === cid && x.dryStack);
      if (!b) throw new Error("That boat isn't in the dry stack. Please call the marina office.");
      if (!p.date || !p.time) throw new Error("Please pick a day and a time.");
      if (s.launches.some((l) => l.boatId === b.id && l.date === p.date && (l.status === "Scheduled" || l.status === "In water"))) throw new Error(`${b.name} already has a launch that day.`);
      const l: Launch = { id: rid("ln"), boatId: b.id, customerId: cid, date: p.date, time: p.time, backBy: p.backBy, status: "Scheduled", note: clip(p.note, 500), source: "app", requestedAt: now(), launchedAt: null, launchedBy: null, returningAt: null, retrievedAt: null, retrievedBy: null };
      s.launches = [l, ...s.launches];
      log(s, `Launch asked for: ${b.name} on ${p.date} at ${p.time}`);
    }),
    cancelLaunch: (id) => change((s) => {
      const l = s.launches.find((x) => x.id === id && x.customerId === cid);
      if (!l || l.status !== "Scheduled") throw new Error("This launch can't be cancelled anymore. Please call the marina office.");
      s.launches = s.launches.map((x) => (x.id === id ? { ...x, status: "Cancelled", cancelledAt: now() } : x));
    }),
    headingBack: (id) => change((s) => {
      const l = s.launches.find((x) => x.id === id && x.customerId === cid);
      if (!l || l.status !== "In water") throw new Error("This boat isn't out right now.");
      s.launches = s.launches.map((x) => (x.id === id ? { ...x, returningAt: now() } : x));
    }),
    seen: async () => localStorage.setItem(`${DEMO_MEMBER_KEY}:seen:${cid}`, JSON.stringify(now())),
  };
}

/** demo sign-in: which sample member is using the member app on this browser */
export function demoMember(): string | null {
  try { return (JSON.parse(localStorage.getItem(DEMO_MEMBER_KEY) || "null") as { customerId: string } | null)?.customerId ?? null; } catch { return null; }
}
export function setDemoMember(customerId: string | null) {
  if (customerId) localStorage.setItem(DEMO_MEMBER_KEY, JSON.stringify({ customerId }));
  else localStorage.removeItem(DEMO_MEMBER_KEY);
}
/** find a sample member by the email they typed */
export function demoFindMember(email: string): string | null {
  try {
    const s = readState();
    const e = email.trim().toLowerCase();
    return s.customers.find((c) => c.kind === "tenant" && c.email.toLowerCase() === e)?.id ?? null;
  } catch {
    return null;
  }
}
export function demoSampleEmail(): string | null {
  try {
    const s = readState();
    const ids = s.memberLogins ?? [];
    return (s.customers.find((c) => ids.includes(c.id)) ?? s.customers.find((c) => c.kind === "tenant"))?.email ?? null;
  } catch {
    return null;
  }
}

export { isCloud };
