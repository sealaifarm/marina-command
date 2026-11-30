import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, LifeBuoy, Minus, Plus, Wrench } from "lucide-react";
import { isCloud } from "../../lib/supabase";
import type { CustomerReport, FloatPlan, State } from "../../data/types";
import "./public.css";

/*
 * The page customers reach from a QR code. No login, big buttons, one thing per screen.
 * Cloud: talks to /api/public. Demo: reads and writes this browser's sample data.
 */

interface Info {
  marinaName: string;
  slips: string[];
  person: { name: string; phone: string; boats: { id: string; name: string; slipId: string | null }[] } | null;
  openPlans: { id: string; boatName: string; returnBy: string }[];
}

const DEMO_KEY = "marina-command:v1";
const CATEGORIES: CustomerReport["category"][] = ["Electrical", "Water", "Dock repair", "Security", "Neighbor boat", "Other"];
const CATEGORY_LABEL: Record<string, string> = { Electrical: "Power", Water: "Water", "Dock repair": "Dock", Security: "Security", "Neighbor boat": "Another boat", Other: "Something else" };

/* ---------- data access ---------- */
function demoState(): State | null {
  try { return JSON.parse(localStorage.getItem(DEMO_KEY) || "null"); } catch { return null; }
}

async function loadInfo(m: string, c: string): Promise<Info> {
  if (isCloud) {
    const r = await fetch(`/api/public?m=${encodeURIComponent(m)}${c ? `&c=${encodeURIComponent(c)}` : ""}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "This link isn't working.");
    return j;
  }
  const s = demoState();
  if (!s || m !== (s.publicCode ?? "demo")) throw new Error("This link isn't working. Please ask the marina office for a new one.");
  const cust = c ? s.customers.find((x) => x.portalToken === c) : undefined;
  return {
    marinaName: s.settings.name,
    slips: s.slips.map((x) => x.id),
    person: cust ? { name: `${cust.firstName} ${cust.lastName}`, phone: cust.phone, boats: s.boats.filter((b) => b.ownerId === cust.id).map((b) => ({ id: b.id, name: b.name, slipId: b.slipId })) } : null,
    openPlans: cust ? (s.floatPlans ?? []).filter((f) => f.customerId === cust.id && f.status === "Out").map((f) => ({ id: f.id, boatName: f.boatName, returnBy: f.returnBy })) : [],
  };
}

async function submit(m: string, c: string, body: Record<string, unknown>) {
  if (isCloud) {
    const r = await fetch("/api/public", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ m, c, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Something went wrong. Please try again.");
    return;
  }
  const s = demoState();
  if (!s) throw new Error("Something went wrong.");
  const cust = c ? s.customers.find((x) => x.portalToken === c) : undefined;
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  if (body.type === "report") {
    const slipId = s.slips.some((x) => x.id === body.slipId) ? String(body.slipId) : null;
    const rep: CustomerReport = {
      id: `rp${id}`, customerId: cust?.id ?? null, reporterName: String(body.name || (cust ? `${cust.firstName} ${cust.lastName}` : "Member")), phone: String(body.phone ?? ""),
      slipId, dockId: slipId ? s.slips.find((x) => x.id === slipId)?.dockId ?? null : null, category: body.category as CustomerReport["category"], message: String(body.message),
      status: "New", taskId: null, createdAt: new Date().toISOString(), source: "page",
    };
    s.reports = [rep, ...s.reports];
  } else if (body.type === "floatplan") {
    const boat = s.boats.find((b) => b.id === body.boatId && b.ownerId === cust?.id);
    const fp: FloatPlan = {
      id: `fp${id}`, customerId: cust?.id ?? null, boatId: boat?.id ?? null, boatName: String(body.boatName), slipId: boat?.slipId ?? (body.slipId ? String(body.slipId) : null),
      name: String(body.name), phone: String(body.phone ?? ""), people: Number(body.people) || 1, destination: String(body.destination),
      departAt: new Date(String(body.departAt)).toISOString(), returnBy: new Date(String(body.returnBy)).toISOString(),
      emergencyName: String(body.emergencyName ?? ""), emergencyPhone: String(body.emergencyPhone ?? ""), notes: String(body.notes ?? ""),
      status: "Out", source: "customer", createdAt: new Date().toISOString(), returnedAt: null,
    };
    s.floatPlans = [fp, ...(s.floatPlans ?? [])];
  } else if (body.type === "back") {
    s.floatPlans = (s.floatPlans ?? []).map((f) => (f.id === body.planId && f.customerId === cust?.id ? { ...f, status: "Returned", returnedAt: new Date().toISOString() } : f));
  }
  localStorage.setItem(DEMO_KEY, JSON.stringify(s));
}

/* ---------- helpers ---------- */
const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "long", hour: "numeric", minute: "2-digit" });

type Screen = "home" | "report" | "float" | "doneReport" | "doneFloat" | "doneBack";

export default function CustomerPage() {
  const { code = "" } = useParams();
  const [params] = useSearchParams();
  const personal = params.get("c") ?? "";
  const [info, setInfo] = useState<Info | null>(null);
  const [problem, setProblem] = useState("");
  const [screen, setScreen] = useState<Screen>("home");
  const [lastReturn, setLastReturn] = useState("");

  const refresh = () => loadInfo(code, personal).then(setInfo).catch((e) => setProblem(e.message));
  useEffect(() => { void refresh(); }, [code, personal]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);

  const first = info?.person?.name.split(" ")[0];

  return (
    <div className="pub cp">
      <header className="cp-head">
        <img src="/logo.png" alt="" />
        <span>{info?.marinaName || "Marina Command"}</span>
      </header>
      <main className="cp-main">
        {problem ? (
          <Message icon={<LifeBuoy />} title="This link isn't working" text={problem} />
        ) : !info ? (
          <p className="cp-loading">One moment…</p>
        ) : screen === "home" ? (
          <>
            <h1 className="cp-title">{first ? `Hi ${first}, how can we help?` : "How can we help?"}</h1>
            {info.openPlans.map((p) => (
              <BackButton key={p.id} plan={p} onDone={async () => { await submit(code, personal, { type: "back", planId: p.id }); await refresh(); setScreen("doneBack"); }} />
            ))}
            <button className="cp-big red" onClick={() => setScreen("report")}>
              <span className="cp-big-icon"><Wrench /></span>
              <span><b>Report a problem</b><small>Something broken or not right at the marina</small></span>
            </button>
            <button className="cp-big blue" onClick={() => setScreen("float")}>
              <span className="cp-big-icon"><LifeBuoy /></span>
              <span><b>Going out on the water</b><small>Tell us where you're going and when you'll be back</small></span>
            </button>
            <p className="cp-foot">In an emergency, call 911 or use VHF channel 16.</p>
          </>
        ) : screen === "report" ? (
          <ReportForm info={info} onBack={() => setScreen("home")} onSend={async (v) => { await submit(code, personal, { type: "report", ...v }); setScreen("doneReport"); }} />
        ) : screen === "float" ? (
          <FloatForm info={info} onBack={() => setScreen("home")} onSend={async (v) => { await submit(code, personal, { type: "floatplan", ...v }); setLastReturn(String(v.returnBy)); await refresh(); setScreen("doneFloat"); }} />
        ) : screen === "doneReport" ? (
          <Message icon={<Check />} title="Thank you. We got your message." text="Someone from the marina will take a look." action={<button className="cp-btn" onClick={() => setScreen("home")}>Done</button>} />
        ) : screen === "doneFloat" ? (
          <Message icon={<Check />} title="Have a great trip!"
            text={`We'll expect you back by ${fmtWhen(new Date(lastReturn).toISOString())}. ${info.person ? "When you're back, open this page again and tap \"I'm back\"." : "Please let the marina know when you're back."}`}
            action={<button className="cp-btn" onClick={() => setScreen("home")}>Done</button>} />
        ) : (
          <Message icon={<Check />} title="Welcome back!" text="Thanks for letting us know you're safely back." action={<button className="cp-btn" onClick={() => setScreen("home")}>Done</button>} />
        )}
      </main>
    </div>
  );
}

function BackButton({ plan, onDone }: { plan: Info["openPlans"][number]; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className="cp-big green" disabled={busy} onClick={async () => { setBusy(true); await onDone().catch(() => setBusy(false)); }}>
      <span className="cp-big-icon"><Check /></span>
      <span><b>{busy ? "One moment…" : `I'm back with ${plan.boatName}`}</b><small>Expected back by {fmtWhen(plan.returnBy)}</small></span>
    </button>
  );
}

function Message({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="cp-msg">
      <div className="cp-msg-icon">{icon}</div>
      <h1 className="cp-title">{title}</h1>
      <p className="cp-text">{text}</p>
      {action}
    </div>
  );
}

function FormShell({ title, onBack, onSubmit, busy, error, children, submitLabel }: { title: string; onBack: () => void; onSubmit: (e: FormEvent) => void; busy: boolean; error: string; children: ReactNode; submitLabel: string }) {
  return (
    <form className="cp-form" onSubmit={onSubmit} noValidate>
      <button type="button" className="cp-back" onClick={onBack}><ArrowLeft />Back</button>
      <h1 className="cp-title">{title}</h1>
      {children}
      <input name="website" tabIndex={-1} autoComplete="off" className="cp-hp" aria-hidden="true" />
      {error && <div className="cp-error">{error}</div>}
      <button className="cp-btn" disabled={busy}>{busy ? "Sending…" : submitLabel}</button>
    </form>
  );
}

function ReportForm({ info, onBack, onSend }: { info: Info; onBack: () => void; onSend: (v: Record<string, unknown>) => Promise<void> }) {
  const mySlip = info.person?.boats.find((b) => b.slipId)?.slipId ?? "";
  const [category, setCategory] = useState("");
  const [slipId, setSlipId] = useState(mySlip);
  const [message, setMessage] = useState("");
  const [name, setName] = useState(info.person?.name ?? "");
  const [phone, setPhone] = useState(info.person?.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!category) return setError("Please choose what the problem is about.");
    if (!message.trim()) return setError("Please tell us what's wrong.");
    setBusy(true); setError("");
    try { await onSend({ category, slipId, message, name, phone }); } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <FormShell title="Report a problem" onBack={onBack} onSubmit={send} busy={busy} error={error} submitLabel="Send to the marina">
      <div className="cp-field">
        <label>What is it about?</label>
        <div className="cp-choices">
          {CATEGORIES.map((c) => <button type="button" key={c} className={category === c ? "on" : ""} onClick={() => { setCategory(c); setError(""); }}>{CATEGORY_LABEL[c]}</button>)}
        </div>
      </div>
      <div className="cp-field">
        <label htmlFor="msg">What's wrong?</label>
        <textarea id="msg" rows={4} value={message} onChange={(e) => { setMessage(e.target.value); setError(""); }} placeholder="For example: no power at my slip since this morning" />
      </div>
      <div className="cp-field">
        <label htmlFor="slip">Which slip? <span>If it's about a slip</span></label>
        <select id="slip" value={slipId} onChange={(e) => setSlipId(e.target.value)}>
          <option value="">Not about a slip</option>
          {info.slips.map((s) => <option key={s} value={s}>Slip {s}</option>)}
        </select>
      </div>
      <div className="cp-field">
        <label htmlFor="name">Your name</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </div>
      <div className="cp-field">
        <label htmlFor="phone">Your phone <span>So we can call you back</span></label>
        <input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
      </div>
    </FormShell>
  );
}

function FloatForm({ info, onBack, onSend }: { info: Info; onBack: () => void; onSend: (v: Record<string, unknown>) => Promise<void> }) {
  const boats = info.person?.boats ?? [];
  const [boatId, setBoatId] = useState(boats[0]?.id ?? "");
  const [boatName, setBoatName] = useState(boats[0]?.name ?? "");
  const [name, setName] = useState(info.person?.name ?? "");
  const [phone, setPhone] = useState(info.person?.phone ?? "");
  const [people, setPeople] = useState(2);
  const [destination, setDestination] = useState("");
  const [departAt, setDepartAt] = useState(toLocalInput(new Date()));
  const [returnBy, setReturnBy] = useState(toLocalInput(new Date(Date.now() + 4 * 3600e3)));
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!boatName.trim()) return setError("Please enter your boat's name.");
    if (!name.trim()) return setError("Please enter your name.");
    if (!destination.trim()) return setError("Please tell us where you're going.");
    if (returnBy <= departAt) return setError("Your return time needs to be after you leave.");
    setBusy(true); setError("");
    try {
      await onSend({ boatId, boatName, name, phone, people, destination, departAt: new Date(departAt).toISOString(), returnBy: new Date(returnBy).toISOString(), emergencyName, emergencyPhone });
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <FormShell title="Going out on the water" onBack={onBack} onSubmit={send} busy={busy} error={error} submitLabel="Send my float plan">
      {boats.length > 1 ? (
        <div className="cp-field">
          <label>Which boat?</label>
          <div className="cp-choices">
            {boats.map((b) => <button type="button" key={b.id} className={boatId === b.id ? "on" : ""} onClick={() => { setBoatId(b.id); setBoatName(b.name); }}>{b.name}</button>)}
          </div>
        </div>
      ) : boats.length === 1 ? null : (
        <div className="cp-field">
          <label htmlFor="boat">Boat name</label>
          <input id="boat" value={boatName} onChange={(e) => { setBoatName(e.target.value); setError(""); }} />
        </div>
      )}
      {boats.length === 1 && <p className="cp-text" style={{ margin: "-4px 0 0" }}>Boat: <b>{boatName}</b></p>}
      <div className="cp-field">
        <label htmlFor="dest">Where are you going?</label>
        <input id="dest" value={destination} onChange={(e) => { setDestination(e.target.value); setError(""); }} placeholder="For example: St. Michaels and back" />
      </div>
      <div className="cp-field">
        <label htmlFor="back">When will you be back?</label>
        <input id="back" type="datetime-local" value={returnBy} onChange={(e) => { setReturnBy(e.target.value); setError(""); }} />
      </div>
      <div className="cp-field">
        <label>How many people aboard?</label>
        <div className="cp-stepper">
          <button type="button" aria-label="Fewer people" onClick={() => setPeople((p) => Math.max(1, p - 1))}><Minus /></button>
          <span>{people}</span>
          <button type="button" aria-label="More people" onClick={() => setPeople((p) => Math.min(99, p + 1))}><Plus /></button>
        </div>
      </div>
      {!info.person && (
        <>
          <div className="cp-field">
            <label htmlFor="name">Your name</label>
            <input id="name" value={name} onChange={(e) => { setName(e.target.value); setError(""); }} autoComplete="name" />
          </div>
          <div className="cp-field">
            <label htmlFor="phone">Your cell phone</label>
            <input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
          </div>
        </>
      )}
      <div className="cp-field">
        <label htmlFor="ename">Someone we can call if you're late <span>Not going with you</span></label>
        <input id="ename" value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} placeholder="Name" />
        <input type="tel" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Phone number" style={{ marginTop: 10 }} aria-label="Emergency contact phone" />
      </div>
      <details className="cp-more">
        <summary>Leaving at a different time?</summary>
        <div className="cp-field" style={{ marginTop: 12 }}>
          <label htmlFor="depart">When are you leaving?</label>
          <input id="depart" type="datetime-local" value={departAt} onChange={(e) => setDepartAt(e.target.value)} />
        </div>
      </details>
    </FormShell>
  );
}
