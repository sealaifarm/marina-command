import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarClock, Check, ChevronRight, FileUp, LifeBuoy, Mail, Phone, ShieldAlert, ShieldCheck, Ship, Sparkles, Wrench } from "lucide-react";
import { useMember } from "./MemberApp";
import { LaunchCards, LaunchSheet } from "./Launch";
import { CATEGORIES, CATEGORY_LABEL, FilePick, fmtWhen, money, Sheet, SheetForm, StageProgress, Stepper } from "./ui";
import { UploadSheet } from "./Documents";
import { docNoun, memberStatus, statusText } from "../lib/documents";
import { STAGE_LABEL_MEMBER } from "../lib/service";
import type { ReportCategory } from "../data/types";

type Open = null | "report" | "service" | "float" | "upload" | "launch";

export function MemberHome() {
  const { portal: p, api, act } = useMember();
  const nav = useNavigate();
  const [open, setOpen] = useState<Open>(null);
  const [backing, setBacking] = useState<string | null>(null);
  useEffect(() => { void api.seen().catch(() => {}); }, [api]);

  const boat = p.boats.find((b) => b.slipId) ?? p.boats[0];
  const slip = p.slips.find((s) => s.id === boat?.slipId) ?? p.slips[0];
  const rack = p.dryStack.boats.find((b) => b.id === boat?.id);
  const docs = memberStatus(p.documents, p.marina, (p.slips.length > 0 || p.dryStack.boats.length > 0));
  const docIssue = docs.items.filter((k) => k.state !== "ok").sort((a, b) => (a.state === "pending" ? 1 : 0) - (b.state === "pending" ? 1 : 0))[0];
  const waiting = p.workOrders.filter((w) => w.approval?.state === "waiting");
  const ready = p.workOrders.filter((w) => w.stage === "Ready");
  const active = p.workOrders.filter((w) => w.stage !== "Complete" && w.stage !== "Ready");
  const lastSeen = p.me.lastSeenAt ?? "";
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <>
      <div className="mb-hello">
        <h1>{greet}, {p.me.firstName}</h1>
        <p>{p.marina.name}</p>
      </div>

      {(p.floatPlans.length > 0 || waiting.length > 0 || ready.length > 0 || !!docIssue) && (
        <div>
          {p.floatPlans.map((f) => (
            <button key={f.id} className="mb-alert green" disabled={backing === f.id} onClick={async () => { setBacking(f.id); await act(() => api.back(f.id), "Welcome back!").finally(() => setBacking(null)); }}>
              <span className="ic"><Check /></span>
              <span><b>{backing === f.id ? "One moment…" : `I'm back with ${f.boatName}`}</b><small>You're out to {f.destination}. Expected back {fmtWhen(f.returnBy)}.</small></span>
            </button>
          ))}
          {waiting.map((w) => (
            <button key={w.id} className="mb-alert blue" onClick={() => nav(`/member/service/${w.id}`)}>
              <span className="ic"><Sparkles /></span>
              <span><b>Estimate ready: {w.quote ? money(w.quote.total) : w.title}</b><small>{w.title}. Tap to approve or decline.</small></span>
              <ChevronRight className="go" />
            </button>
          ))}
          {ready.map((w) => (
            <button key={w.id} className="mb-alert green" onClick={() => nav(`/member/service/${w.id}`)}>
              <span className="ic"><Wrench /></span>
              <span><b>{w.title} is done</b><small>Your boat is ready.</small></span>
              <ChevronRight className="go" />
            </button>
          ))}
          {docIssue && (
            <button className={`mb-alert ${docIssue.state === "expiring" || docIssue.state === "pending" ? "amber" : "red"}`} onClick={() => nav("/member/documents")}>
              <span className="ic">{docIssue.state === "pending" ? <CalendarClock /> : <ShieldAlert />}</span>
              <span>
                <b>{docIssue.state === "missing" ? `Add your ${docNoun(docIssue.kind)}` : docIssue.state === "rejected" ? `We need a new ${docNoun(docIssue.kind)}` : docIssue.state === "pending" ? `The office is checking your ${docNoun(docIssue.kind)}` : `Your ${statusText(docIssue).charAt(0).toLowerCase()}${statusText(docIssue).slice(1)}`}</b>
                <small>{docIssue.state === "pending" ? "We'll let you know when it's approved." : "Upload it here. A photo is fine."}</small>
              </span>
              <ChevronRight className="go" />
            </button>
          )}
        </div>
      )}

      <LaunchCards />

      {boat && (
        <div className="mb-slip">
          {rack && !boat.slipId ? <div className="mb-slip-id"><small>Rack</small><b>{rack.rackSpot || "—"}</b></div> : <div className="mb-slip-id"><small>Slip</small><b>{slip?.id ?? "—"}</b></div>}
          <div style={{ position: "relative", zIndex: 1, minWidth: 0 }}>
            <div className="mb-slip-boat">{boat.name}</div>
            <div className="mb-slip-meta">{boat.make}{boat.length ? ` · ${boat.length} ft` : ""}{slip?.dockName ? ` · ${slip.dockName}` : ""}</div>
            <div className="mb-slip-chips">
              {slip && <span>Up to {slip.length} ft</span>}
              {slip && slip.power.length > 0 && <span>{slip.power.join(" / ")} power</span>}
              {slip?.water && <span>Water</span>}
              {docs.items.length > 0 && docs.state === "ok" && <span><ShieldCheck size={12} style={{ verticalAlign: -2, marginRight: 4 }} />Papers in order</span>}
            </div>
          </div>
        </div>
      )}

      {p.dryStack.boats.length > 0 && (
        <button className="cp-btn mb-launch-btn" onClick={() => setOpen("launch")}><Ship />Launch my boat</button>
      )}

      <div className="mb-actions">
        <button className="mb-action" onClick={() => setOpen("report")}><span className="ic red"><AlertTriangle /></span><b>Report an issue</b><small>Power, water, dock, anything</small></button>
        <button className="mb-action" onClick={() => setOpen("service")}><span className="ic purple"><Wrench /></span><b>Request service</b><small>Work on your boat</small></button>
        <button className="mb-action" onClick={() => setOpen("float")}><span className="ic blue"><LifeBuoy /></span><b>Going out</b><small>Leave a float plan</small></button>
        <button className="mb-action" onClick={() => setOpen("upload")}><span className="ic dark"><FileUp /></span><b>Upload a document</b><small>Insurance, registration, ID</small></button>
      </div>

      {active.length > 0 && (
        <>
          <h2 className="mb-h2">Service in progress <button onClick={() => nav("/member/service")}>See all</button></h2>
          {active.slice(0, 3).map((w) => {
            const fresh = w.updates.some((u) => !u.byMember && u.at > lastSeen);
            return (
              <button key={w.id} className="mb-card" style={{ width: "100%", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", display: "block", marginTop: 10 }} onClick={() => nav(`/member/service/${w.id}`)}>
                <div className="mb-wo-top">
                  <div className="grow">
                    <div className="mb-wo-title">{w.title}</div>
                    <div className="mb-wo-sub">{w.number} · {STAGE_LABEL_MEMBER[w.stage]}{fresh ? " · New update" : ""}</div>
                  </div>
                  <ChevronRight style={{ color: "var(--ink-faint)" }} />
                </div>
                <StageProgress stage={w.stage} done={w.checklistDone} total={w.checklistTotal} onHold={w.onHold} />
              </button>
            );
          })}
        </>
      )}

      {p.requests.length > 0 && (
        <>
          <h2 className="mb-h2">Your reports <button onClick={() => nav("/member/requests")}>See all</button></h2>
          <div className="mb-card flush">
            {p.requests.slice(0, 3).map((r) => (
              <div key={r.id} className="mb-row" style={{ cursor: "default" }}>
                <span className="doc-ic"><AlertTriangle /></span>
                <span className="grow"><b>{r.message}</b><small>{CATEGORY_LABEL[r.category] ?? r.category} · {fmtWhen(r.createdAt)}</small></span>
                <RequestStatus r={r} />
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="mb-h2">The marina office</h2>
      <div className="mb-card">
        <div style={{ fontWeight: 700, fontSize: 17 }}>{p.marina.name}</div>
        {p.marina.address && <div className="mb-sub">{p.marina.address}</div>}
        <div className="mb-contact">
          {p.marina.phone && <a href={`tel:${p.marina.phone.replace(/[^\d+]/g, "")}`}><Phone />Call</a>}
          {p.marina.email && <a href={`mailto:${p.marina.email}`}><Mail />Email</a>}
        </div>
        <p className="mb-sub" style={{ marginTop: 14, fontSize: 14 }}>In an emergency, call 911 or use VHF channel 16.</p>
      </div>

      {open === "launch" && <LaunchSheet onClose={() => setOpen(null)} />}
      {open === "report" && <ReportSheet onClose={() => setOpen(null)} />}
      {open === "service" && <ServiceSheet onClose={() => setOpen(null)} />}
      {open === "float" && <FloatSheet onClose={() => setOpen(null)} />}
      {open === "upload" && <UploadSheet kind={docs.items.find((k) => k.state === "missing" || k.state === "expired" || k.state === "rejected" || k.state === "expiring")?.kind ?? "Insurance"} onClose={() => setOpen(null)} />}
    </>
  );
}

export function RequestStatus({ r }: { r: { status: string; workOrderId: string | null; taskDone: boolean | null } }) {
  const done = r.status === "Resolved" || r.taskDone;
  const working = !done && (r.workOrderId || r.status === "Task created");
  const label = done ? "Taken care of" : working ? "Being worked on" : r.status === "Reviewed" ? "Seen" : "Sent";
  const cls = done ? "sp-green" : working ? "sp-amber" : r.status === "Reviewed" ? "sp-purple" : "sp-blue";
  return <span className={`status-pill ${cls}`}>{label}</span>;
}

export function ReportSheet({ onClose }: { onClose: () => void }) {
  const { portal: p, api, act } = useMember();
  const mySlip = p.slips[0]?.id ?? "";
  const [category, setCategory] = useState<ReportCategory | "">("");
  const [message, setMessage] = useState("");
  const [slipId, setSlipId] = useState(mySlip);
  const [photo, setPhoto] = useState<File | null>(null);
  return (
    <Sheet title="Report an issue" onClose={onClose}>
      <SheetForm submitLabel="Send to the marina" onSubmit={async () => {
        if (!category) throw new Error("Please choose what it's about.");
        if (!message.trim()) throw new Error("Please tell us what's wrong.");
        await act(() => api.report({ category, message, slipId: slipId || null, photo }), "Thanks. The marina has your report.");
        onClose();
      }}>
        <div className="cp-field">
          <label>What is it about?</label>
          <div className="cp-choices">
            {CATEGORIES.map((c) => <button type="button" key={c} className={category === c ? "on" : ""} onClick={() => setCategory(c)}>{CATEGORY_LABEL[c]}</button>)}
          </div>
        </div>
        <div className="cp-field">
          <label htmlFor="msg">What's going on?</label>
          <textarea id="msg" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="For example: no power at my slip since this morning" />
        </div>
        <div className="cp-field">
          <label htmlFor="slip">Where? <span>Choose a slip, or leave it if it's somewhere else</span></label>
          <select id="slip" value={slipId} onChange={(e) => setSlipId(e.target.value)}>
            <option value="">Somewhere else at the marina</option>
            {[...p.allSlips].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((s) => <option key={s} value={s}>Slip {s}{s === mySlip ? " (yours)" : ""}</option>)}
          </select>
        </div>
        <FilePick file={photo} onFile={setPhoto} label="Add a photo" hint="Optional, but it helps" photoOnly />
      </SheetForm>
    </Sheet>
  );
}

export function ServiceSheet({ onClose }: { onClose: () => void }) {
  const { portal: p, api, act } = useMember();
  const nav = useNavigate();
  const [boatId, setBoatId] = useState(p.boats[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const ideas = ["Wash and wax", "Bottom paint", "Engine service", "Winterize", "Shrink wrap", "Electrical problem"];
  return (
    <Sheet title="Request service" onClose={onClose}>
      <SheetForm submitLabel="Send request" onSubmit={async () => {
        if (!title.trim()) throw new Error("Please say what you need done.");
        await act(() => api.requestService({ title, description, boatId: boatId || null, photo }), "Request sent. We'll be in touch with an estimate.");
        onClose();
        nav("/member/service");
      }}>
        {p.boats.length > 1 && (
          <div className="cp-field">
            <label>Which boat?</label>
            <div className="cp-choices">{p.boats.map((b) => <button type="button" key={b.id} className={boatId === b.id ? "on" : ""} onClick={() => setBoatId(b.id)}>{b.name}</button>)}</div>
          </div>
        )}
        <div className="cp-field">
          <label htmlFor="what">What do you need done?</label>
          <input id="what" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: engine won't start" />
          <div className="choice-row" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {ideas.map((i) => <button type="button" key={i} className="pill" onClick={() => setTitle(i)}>{i}</button>)}
          </div>
        </div>
        <div className="cp-field">
          <label htmlFor="det">Anything we should know? <span>When it started, where on the boat, when you need it</span></label>
          <textarea id="det" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <FilePick file={photo} onFile={setPhoto} label="Add a photo" hint="Optional" photoOnly />
      </SheetForm>
    </Sheet>
  );
}

const toLocalInput = (d: Date) => {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
};

export function FloatSheet({ onClose }: { onClose: () => void }) {
  const { portal: p, api, act } = useMember();
  const [boatId, setBoatId] = useState(p.boats.find((b) => b.slipId)?.id ?? p.boats[0]?.id ?? "");
  const [destination, setDestination] = useState("");
  const [departAt, setDepartAt] = useState(toLocalInput(new Date()));
  const [returnBy, setReturnBy] = useState(toLocalInput(new Date(Date.now() + 4 * 3600e3)));
  const [people, setPeople] = useState(2);
  const [emergencyName, setEmergencyName] = useState(p.me.emergencyName);
  const [emergencyPhone, setEmergencyPhone] = useState(p.me.emergencyPhone);
  if (!p.boats.length) return <Sheet title="Going out" onClose={onClose}><p className="mb-sub">There's no boat on your membership yet. Please ask the marina office to add it.</p></Sheet>;
  return (
    <Sheet title="Going out on the water" onClose={onClose}>
      <SheetForm submitLabel="Send my float plan" onSubmit={async () => {
        if (!destination.trim()) throw new Error("Please tell us where you're going.");
        if (returnBy <= departAt) throw new Error("Your return time needs to be after you leave.");
        await act(() => api.floatPlan({ boatId, destination, departAt: new Date(departAt).toISOString(), returnBy: new Date(returnBy).toISOString(), people, emergencyName, emergencyPhone, notes: "" }), "Have a great trip!");
        onClose();
      }}>
        {p.boats.length > 1 && (
          <div className="cp-field">
            <label>Which boat?</label>
            <div className="cp-choices">{p.boats.map((b) => <button type="button" key={b.id} className={boatId === b.id ? "on" : ""} onClick={() => setBoatId(b.id)}>{b.name}</button>)}</div>
          </div>
        )}
        <div className="cp-field">
          <label htmlFor="dest">Where are you going?</label>
          <input id="dest" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="For example: St. Michaels and back" />
        </div>
        <div className="cp-field">
          <label htmlFor="back">When will you be back?</label>
          <input id="back" type="datetime-local" value={returnBy} onChange={(e) => setReturnBy(e.target.value)} />
        </div>
        <div className="cp-field">
          <label>How many people aboard?</label>
          <Stepper value={people} onChange={setPeople} label="people" />
        </div>
        <div className="cp-field">
          <label htmlFor="ename">Someone we can call if you're late <span>Not going with you</span></label>
          <input id="ename" value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} placeholder="Name" />
          <input type="tel" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Phone number" aria-label="Emergency contact phone" />
        </div>
        <details className="cp-more">
          <summary>Leaving at a different time?</summary>
          <div className="cp-field" style={{ marginTop: 12 }}>
            <label htmlFor="depart">When are you leaving?</label>
            <input id="depart" type="datetime-local" value={departAt} onChange={(e) => setDepartAt(e.target.value)} />
          </div>
        </details>
      </SheetForm>
    </Sheet>
  );
}
