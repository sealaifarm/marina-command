import { useState } from "react";
import {
  AlertTriangle, CalendarCheck, CalendarPlus, Check, ClipboardList, Footprints, LogIn, LogOut, MapPin, Pencil, QrCode, Sailboat, Trash2, User, UserPlus, X,
} from "lucide-react";
import { useStore, uid } from "../../data/store";
import type { Boat, Customer, LeadStatus, Priority, TaskStatus } from "../../data/types";
import { byId, fullName, money, occupant, reservationTotal } from "../../data/selectors";
import { fmtDate, fmtTime, nights, nowISO, relDay, timeAgo, today, timeAgoLc } from "../../lib/date";
import { evaluateSlip } from "../../lib/recommend";
import { Confirm, DField, Modal, LeadPill, LinkCard, PriorityPill, ReportPill, ResPill, SlipChip, TaskPill } from "../ui";
import { ContactButtons, History, NotesBox, useGo } from "./common";
import { EditModal, type FieldDef } from "../EditModal";
import { SlipPicker } from "../SlipPicker";
import { useUI } from "../Layout";
import { customerPageUrl, QrPanel } from "../QrCode";

/* ================= CUSTOMER ================= */
export const customerFields: FieldDef[] = [
  { key: "firstName", label: "First name", required: true },
  { key: "lastName", label: "Last name", required: true },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "email", label: "Email", type: "email" },
  { key: "city", label: "Home port / city" },
  { key: "kind", label: "Type", type: "select", options: [{ value: "tenant", label: "Slip holder" }, { value: "transient", label: "Guest" }] },
];

export const boatFields: FieldDef[] = [
  { key: "name", label: "Boat name", required: true },
  { key: "make", label: "Make & model" },
  { key: "type", label: "Type", type: "select", options: ["Power", "Sail", "Catamaran", "Trawler"].map((x) => ({ value: x, label: x })) },
  { key: "year", label: "Year", type: "number" },
  { key: "length", label: "Length", type: "number", unit: "ft", required: true },
  { key: "beam", label: "Beam", type: "number", unit: "ft", required: true },
  { key: "draft", label: "Draft", type: "number", unit: "ft", required: true },
  { key: "power", label: "Shore power", type: "select", options: ["30A", "50A", "100A"].map((x) => ({ value: x, label: x })) },
  { key: "registration", label: "Registration", span: true },
];

export function CustomerHeader({ id }: { id: string }) {
  const { state } = useStore();
  const c = byId(state.customers, id)!;
  return (
    <>
      <div className="eyebrow">Customer</div>
      <h2>{fullName(c)}</h2>
      <div className="meta-row">
        <span className={`status-pill plain ${c.kind === "tenant" ? "sp-dark" : "sp-blue"}`}>{c.kind === "tenant" ? "Slip holder" : "Guest"}</span>
        <span className="small muted">{c.city}</span>
      </div>
    </>
  );
}

export function CustomerBody({ id }: { id: string }) {
  const { state, update } = useStore();
  const go = useGo(true);
  const [addBoat, setAddBoat] = useState(false);
  const { add, log } = useStore();
  const c = byId(state.customers, id);
  if (!c) return null;
  const boats = state.boats.filter((b) => b.ownerId === c.id);
  const res = state.reservations.filter((r) => r.customerId === c.id).sort((a, b) => b.arrival.localeCompare(a.arrival));
  const reports = state.reports.filter((r) => r.customerId === c.id);
  const history = [
    ...state.activity.filter((a) => a.customerId === c.id).map((a) => ({ at: a.at, text: a.text, who: byId(state.staff, a.staffId)?.name, color: "blue" as const })),
    ...reports.map((r) => ({ at: r.createdAt, text: `Reported: ${r.message}`, color: "amber" as const })),
  ];
  return (
    <>
      <div className="d-section">
        <h3>Contact</h3>
        <div className="d-grid">
          <DField label="Phone" value={c.phone} />
          <DField label="Email" value={c.email} span />
          <DField label="Customer since" value={fmtDate(c.since, { year: true })} />
          <DField label="Home port" value={c.city} />
        </div>
        <ContactButtons phone={c.phone} email={c.email} />
      </div>
      <div className="d-section">
        <h3>Boats <button className="link" onClick={() => setAddBoat(true)}>+ Add boat</button></h3>
        {boats.length === 0 && <div className="empty-inline" style={{ paddingTop: 0 }}>No boats yet.</div>}
        {boats.map((b) => {
          const guestSlip = state.reservations.find((r) => r.boatId === b.id && r.status === "Checked in")?.slipId;
          const slip = b.slipId ?? guestSlip ?? null;
          return (
            <LinkCard key={b.id} icon={<Sailboat />} title={b.name} sub={`${b.make} · ${b.length} ft`} onClick={() => go({ type: "boat", id: b.id })} right={slip ? <SlipChip slipId={slip} onClick={() => go({ type: "slip", id: slip })} /> : undefined} />
          );
        })}
      </div>
      <div className="d-section">
        <h3>Reservations</h3>
        {res.length === 0 && <div className="empty-inline" style={{ paddingTop: 0 }}>No reservations.</div>}
        {res.slice(0, 5).map((r) => (
          <LinkCard key={r.id} icon={<CalendarCheck />} title={`${fmtDate(r.arrival)} – ${fmtDate(r.departure)}`} sub={`${byId(state.boats, r.boatId)?.name} · ${r.slipId ?? "No slip yet"}`} onClick={() => go({ type: "reservation", id: r.id })} right={<ResPill s={r.status} />} />
        ))}
      </div>
      <div className="d-section">
        <h3>Notes</h3>
        <NotesBox value={c.notes} placeholder="Preferences, reminders, anything the team should know…" onSave={(v) => update("customers", c.id, { notes: v })} />
      </div>
      <div className="d-section">
        <h3>History</h3>
        <History rows={history} empty="No activity yet." />
      </div>
      {addBoat && (
        <EditModal
          title={`Add boat for ${c.firstName}`}
          fields={boatFields}
          initial={{ name: "", make: "", type: "Power", year: new Date().getFullYear(), length: "", beam: "", draft: "", power: "30A", registration: "" }}
          saveLabel="Add boat"
          onClose={() => setAddBoat(false)}
          onSave={(v) => {
            const b: Boat = { id: uid("b"), ...(v as unknown as Omit<Boat, "id" | "ownerId" | "slipId" | "notes">), ownerId: c.id, slipId: null, notes: "" };
            add("boats", b);
            log(`Added boat ${b.name}`, { customerId: c.id, boatId: b.id });
          }}
        />
      )}
    </>
  );
}

function newToken() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function CustomerActions({ id }: { id: string }) {
  const { state, update } = useStore();
  const ui = useUI();
  const [edit, setEdit] = useState(false);
  const [qr, setQr] = useState(false);
  const c = byId(state.customers, id);
  if (!c) return null;
  return (
    <>
      <button className="btn primary" onClick={() => ui.newReservation({ customerId: c.id })}><CalendarPlus />New reservation</button>
      {state.publicCode && <button className="btn" onClick={() => { if (!c.portalToken) update("customers", c.id, { portalToken: newToken() }); setQr(true); }}><QrCode />QR code</button>}
      <button className="btn push" onClick={() => setEdit(true)}><Pencil />Edit</button>
      {qr && c.portalToken && state.publicCode && (
        <Modal title={`QR code for ${fullName(c)}`} onClose={() => setQr(false)}>
          <p className="small muted" style={{ margin: "0 0 18px" }}>Scanning it opens the customer page with {c.firstName}'s name, boat and slip already filled in. Only give it to {c.firstName}.</p>
          <QrPanel url={customerPageUrl(state.publicCode, c.portalToken)} title={fullName(c)} subtitle={state.settings.name} fileName={`${fullName(c)} QR code`} />
          <div style={{ height: 22 }} />
        </Modal>
      )}
      {edit && <EditModal title="Edit customer" fields={customerFields} initial={c as unknown as Record<string, unknown>} onClose={() => setEdit(false)} onSave={(v) => update("customers", c.id, v as Partial<Customer>)} />}
    </>
  );
}

/* ================= BOAT ================= */
export function BoatHeader({ id }: { id: string }) {
  const { state } = useStore();
  const b = byId(state.boats, id)!;
  return (
    <>
      <div className="eyebrow">Boat</div>
      <h2>{b.name}</h2>
      <div className="meta-row">
        <span className="status-pill plain sp-gray">{b.type}</span>
        <span className="small muted">{b.make}{b.year ? `, ${b.year}` : ""}</span>
      </div>
    </>
  );
}

export function BoatBody({ id }: { id: string }) {
  const { state, update, log } = useStore();
  const go = useGo(true);
  const [pickHome, setPickHome] = useState(false);
  const b = byId(state.boats, id);
  if (!b) return null;
  const owner = byId(state.customers, b.ownerId);
  const stay = state.reservations.find((r) => r.boatId === b.id && r.status === "Checked in");
  const res = state.reservations.filter((r) => r.boatId === b.id).sort((a, z) => z.arrival.localeCompare(a.arrival));
  const t = today();
  const annualOptions = state.slips.filter((s) => s.type === "annual" && (s.id === b.slipId || evaluateSlip(state, s, b, t, "2999-01-01").fits));
  return (
    <>
      <div className="d-section">
        <h3>Owner</h3>
        {owner && <LinkCard icon={<User />} title={fullName(owner)} sub={`${owner.phone} · ${owner.email}`} onClick={() => go({ type: "customer", id: owner.id })} />}
        {owner && <ContactButtons phone={owner.phone} email={owner.email} />}
      </div>
      <div className="d-section">
        <h3>Where it is <button className="link" onClick={() => setPickHome((p) => !p)}>{b.slipId ? "Change home slip" : "Assign home slip"}</button></h3>
        {pickHome && (
          <div className="field" style={{ marginBottom: 12 }}>
            <select
              autoFocus
              value={b.slipId ?? ""}
              onChange={(e) => {
                const v = e.target.value || null;
                update("boats", b.id, { slipId: v });
                log(v ? `Assigned ${b.name} to home slip ${v}` : `Removed home slip for ${b.name}`, { boatId: b.id, slipId: v ?? b.slipId, customerId: b.ownerId });
                setPickHome(false);
              }}
            >
              <option value="">No home slip</option>
              {annualOptions.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.length} ft · {s.power.join("/")}</option>)}
            </select>
            <div className="hint">Only empty annual slips that fit this boat are listed.</div>
          </div>
        )}
        {b.slipId && <LinkCard icon={<MapPin />} title={`Home slip ${b.slipId}`} sub="Annual slip" onClick={() => go({ type: "slip", id: b.slipId! })} />}
        {stay && stay.slipId && <LinkCard icon={<MapPin />} title={`Visiting slip ${stay.slipId}`} sub={`Until ${relDay(stay.departure)}`} onClick={() => go({ type: "slip", id: stay.slipId! })} />}
        {!b.slipId && !stay && <div className="empty-inline" style={{ paddingTop: 0 }}>Not at the marina right now.</div>}
      </div>
      <div className="d-section">
        <h3>Specifications</h3>
        <div className="d-grid three">
          <DField label="Length" value={`${b.length} ft`} />
          <DField label="Beam" value={`${b.beam} ft`} />
          <DField label="Draft" value={`${b.draft} ft`} />
          <DField label="Power" value={b.power} />
          <DField label="Year" value={b.year} />
          <DField label="Registration" value={b.registration} />
        </div>
      </div>
      {res.length > 0 && (
        <div className="d-section">
          <h3>Reservations</h3>
          {res.slice(0, 4).map((r) => (
            <LinkCard key={r.id} icon={<CalendarCheck />} title={`${fmtDate(r.arrival)} – ${fmtDate(r.departure)}`} sub={r.slipId ? `Slip ${r.slipId}` : "No slip yet"} onClick={() => go({ type: "reservation", id: r.id })} right={<ResPill s={r.status} />} />
          ))}
        </div>
      )}
      <div className="d-section">
        <h3>Notes</h3>
        <NotesBox value={b.notes} placeholder="Keys, equipment, special care…" onSave={(v) => update("boats", b.id, { notes: v })} />
      </div>
    </>
  );
}

export function BoatActions({ id }: { id: string }) {
  const { state, update } = useStore();
  const ui = useUI();
  const [edit, setEdit] = useState(false);
  const b = byId(state.boats, id);
  if (!b) return null;
  return (
    <>
      <button className="btn primary" onClick={() => ui.newReservation({ customerId: b.ownerId, boatId: b.id })}><CalendarPlus />New reservation</button>
      <button className="btn push" onClick={() => setEdit(true)}><Pencil />Edit</button>
      {edit && <EditModal title="Edit boat" fields={boatFields} initial={b as unknown as Record<string, unknown>} onClose={() => setEdit(false)} onSave={(v) => update("boats", b.id, v as Partial<Boat>)} />}
    </>
  );
}

/* ================= RESERVATION ================= */
export function ReservationHeader({ id }: { id: string }) {
  const { state } = useStore();
  const r = byId(state.reservations, id)!;
  const b = byId(state.boats, r.boatId);
  return (
    <>
      <div className="eyebrow">Reservation {r.code}</div>
      <h2>{b?.name}</h2>
      <div className="meta-row">
        <ResPill s={r.status} />
        <span className="small muted">{nights(r.arrival, r.departure)} night{nights(r.arrival, r.departure) > 1 ? "s" : ""}</span>
      </div>
    </>
  );
}

export function ReservationBody({ id }: { id: string }) {
  const { state, update, assignSlip, toast } = useStore();
  const go = useGo(true);
  const [picking, setPicking] = useState(false);
  const r = byId(state.reservations, id);
  if (!r) return null;
  const b = byId(state.boats, r.boatId);
  const c = byId(state.customers, r.customerId);
  const active = r.status === "Pending" || r.status === "Confirmed";
  return (
    <>
      {active && !r.slipId && (
        <div className="alert amber">
          <AlertTriangle />
          <div className="grow"><b>No slip assigned yet.</b></div>
          <button className="btn sm primary" onClick={() => setPicking(true)}>Assign slip</button>
        </div>
      )}
      <div className="d-section">
        <h3>Stay</h3>
        <div className="d-grid">
          <DField label="Arriving" value={`${relDay(r.arrival)}${r.eta ? `, ${fmtTime(r.eta)}` : ""}`} />
          <DField label="Departing" value={relDay(r.departure)} />
          <DField label="Slip" value={r.slipId ? <SlipChip slipId={r.slipId} onClick={() => go({ type: "slip", id: r.slipId! })} /> : "Not assigned"} />
          <DField label="Estimated total" value={b ? `${money(reservationTotal(r, b))}` : "—"} />
        </div>
        {active && r.slipId && <button className="link" style={{ marginTop: 10, border: 0, background: "none" }} onClick={() => setPicking(true)}>Change slip</button>}
      </div>
      <div className="d-section">
        <h3>Guest & boat</h3>
        {c && <LinkCard icon={<User />} title={fullName(c)} sub={`${c.phone} · ${c.email}`} onClick={() => go({ type: "customer", id: c.id })} />}
        {b && <LinkCard icon={<Sailboat />} title={b.name} sub={`${b.make} · ${b.length} ft LOA · ${b.beam} ft beam · ${b.draft} ft draft · ${b.power}`} onClick={() => go({ type: "boat", id: b.id })} />}
        {c && <ContactButtons phone={c.phone} email={c.email} />}
      </div>
      <div className="d-section">
        <h3>Notes</h3>
        <NotesBox value={r.notes} placeholder="Arrival details, requests…" onSave={(v) => update("reservations", r.id, { notes: v })} />
      </div>
      <div className="small faint">Booked {timeAgoLc(r.createdAt)} · {money(r.rate)} per ft per night</div>
      {picking && b && (
        <SlipPicker
          boat={b}
          arrival={r.arrival}
          departure={r.departure}
          excludeResId={r.id}
          current={r.slipId}
          onClose={() => setPicking(false)}
          onPick={(slipId) => { assignSlip(r.id, slipId); toast(`${b.name} assigned to ${slipId}`); setPicking(false); }}
        />
      )}
    </>
  );
}

export function ReservationActions({ id }: { id: string }) {
  const { state, update, checkIn, checkOut, log } = useStore();
  const ui = useUI();
  const [cancel, setCancel] = useState(false);
  const r = byId(state.reservations, id);
  if (!r) return null;
  const t = today();
  const b = byId(state.boats, r.boatId);
  return (
    <>
      {r.status === "Pending" && <button className="btn primary" onClick={() => { update("reservations", r.id, { status: "Confirmed" }); log(`Confirmed reservation for ${b?.name}`, { reservationId: r.id, customerId: r.customerId, boatId: r.boatId, slipId: r.slipId }); }}><Check />Confirm</button>}
      {(r.status === "Confirmed" || r.status === "Pending") && r.arrival <= t && (
        <button className={`btn ${r.status === "Confirmed" ? "primary" : ""}`} disabled={!r.slipId} title={!r.slipId ? "Assign a slip first" : undefined} onClick={() => checkIn(r.id)}><LogIn />Check in</button>
      )}
      {r.status === "Checked in" && <button className="btn primary" onClick={() => checkOut(r.id)}><LogOut />Check out</button>}
      {(r.status === "Pending" || r.status === "Confirmed" || r.status === "Checked in") && (
        <button className="btn" onClick={() => ui.newReservation({ editId: r.id })}><Pencil />Change dates</button>
      )}
      {(r.status === "Pending" || r.status === "Confirmed") && <button className="btn ghost push" onClick={() => setCancel(true)}><X />Cancel</button>}
      {cancel && (
        <Confirm
          title="Cancel this reservation?"
          text={<>The reservation for <b>{b?.name}</b> on {fmtDate(r.arrival)} will be cancelled and its slip released.</>}
          confirmLabel="Cancel reservation"
          danger
          onClose={() => setCancel(false)}
          onConfirm={() => { update("reservations", r.id, { status: "Cancelled" }); log(`Cancelled reservation for ${b?.name}`, { reservationId: r.id, customerId: r.customerId, boatId: r.boatId, slipId: r.slipId }); }}
        />
      )}
    </>
  );
}

/* ================= TASK ================= */
export function TaskHeader({ id }: { id: string }) {
  const { state } = useStore();
  const x = byId(state.tasks, id)!;
  return (
    <>
      <div className="eyebrow">Task</div>
      <h2>{x.title}</h2>
      <div className="meta-row"><TaskPill s={x.status} /><PriorityPill p={x.priority} /></div>
    </>
  );
}

export function TaskBody({ id }: { id: string }) {
  const { state, update, log } = useStore();
  const go = useGo(true);
  const x = byId(state.tasks, id);
  if (!x) return null;
  const report = byId(state.reports, x.reportId);
  const walk = byId(state.walks, x.walkId);
  const occ = x.slipId ? occupant(state, x.slipId) : null;
  const setStatus = (s: TaskStatus) => {
    update("tasks", x.id, { status: s, completedAt: s === "Done" ? nowISO() : null });
    if (s === "Done") {
      log(`Completed task "${x.title}"`, { slipId: x.slipId });
      if (report && report.status !== "Resolved") update("reports", report.id, { status: "Resolved" });
    }
  };
  return (
    <>
      <div className="d-section">
        <h3>Status</h3>
        <div className="seg">
          {(["To do", "In progress", "Done"] as TaskStatus[]).map((s) => (
            <button key={s} className={x.status === s ? "on" : ""} onClick={() => setStatus(s)}>{s}</button>
          ))}
        </div>
      </div>
      <div className="d-section">
        <h3>Details</h3>
        <div className="form-grid">
          <div className="field">
            <label>Assigned to</label>
            <select value={x.assigneeId ?? ""} onChange={(e) => update("tasks", x.id, { assigneeId: e.target.value || null })}>
              <option value="">Unassigned</option>
              {state.staff.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Due</label>
            <input type="date" value={x.due ?? ""} onChange={(e) => update("tasks", x.id, { due: e.target.value || null })} />
          </div>
          <div className="field">
            <label>Priority</label>
            <select value={x.priority} onChange={(e) => update("tasks", x.id, { priority: e.target.value as Priority })}>
              <option>High</option><option>Normal</option><option>Low</option>
            </select>
          </div>
          <div className="field">
            <label>Location</label>
            <div style={{ padding: "6px 0" }}>{x.slipId ? <SlipChip slipId={x.slipId} onClick={() => go({ type: "slip", id: x.slipId! })} /> : x.dockId ? <b>Dock {x.dockId}</b> : <span className="muted">Marina wide</span>}</div>
          </div>
        </div>
      </div>
      {occ && (
        <div className="d-section">
          <h3>Boat in this slip</h3>
          <LinkCard icon={<Sailboat />} title={occ.boat.name} sub={fullName(occ.customer)} onClick={() => go({ type: "boat", id: occ.boat.id })} />
        </div>
      )}
      <div className="d-section">
        <h3>Notes</h3>
        <NotesBox value={x.details} placeholder="What needs to be done…" onSave={(v) => update("tasks", x.id, { details: v })} />
      </div>
      {(report || walk) && (
        <div className="d-section">
          <h3>Created from</h3>
          {report && <LinkCard icon={<AlertTriangle />} title={`Customer report from ${report.reporterName}`} sub={report.message} onClick={() => go({ type: "report", id: report.id })} />}
          {walk && <LinkCard icon={<Footprints />} title={`Dock walk on Dock ${walk.dockId}`} sub={`${byId(state.staff, walk.staffId)?.name} · ${timeAgo(walk.startedAt)}`} />}
        </div>
      )}
      <div className="small faint">Created {timeAgoLc(x.createdAt)}{x.completedAt ? ` · Completed ${timeAgoLc(x.completedAt)}` : ""}</div>
    </>
  );
}

export function TaskActions({ id }: { id: string }) {
  const { state, update, remove, back, drawer, closeDrawer, log } = useStore();
  const [del, setDel] = useState(false);
  const x = byId(state.tasks, id);
  if (!x) return null;
  return (
    <>
      {x.status !== "Done" ? (
        <button className="btn primary" onClick={() => { update("tasks", x.id, { status: "Done", completedAt: nowISO() }); log(`Completed task "${x.title}"`, { slipId: x.slipId }); }}><Check />Mark done</button>
      ) : (
        <button className="btn" onClick={() => update("tasks", x.id, { status: "To do", completedAt: null })}>Reopen</button>
      )}
      <button className="btn ghost push" onClick={() => setDel(true)}><Trash2 />Delete</button>
      {del && (
        <Confirm title="Delete task?" text={<>“{x.title}” will be removed.</>} confirmLabel="Delete" danger onClose={() => setDel(false)}
          onConfirm={() => {
            if (x.reportId) update("reports", x.reportId, { taskId: null, status: "Reviewed" });
            remove("tasks", x.id);
            drawer.length > 1 ? back() : closeDrawer();
          }}
        />
      )}
    </>
  );
}

/* ================= CUSTOMER REPORT ================= */
export function ReportHeader({ id }: { id: string }) {
  const { state } = useStore();
  const r = byId(state.reports, id)!;
  return (
    <>
      <div className="eyebrow">Customer report · {r.category}</div>
      <h2>{r.reporterName}</h2>
      <div className="meta-row"><ReportPill s={r.status} /><span className="small muted">{timeAgo(r.createdAt)}</span></div>
    </>
  );
}

export function ReportBody({ id }: { id: string }) {
  const { state } = useStore();
  const go = useGo(true);
  const r = byId(state.reports, id);
  if (!r) return null;
  const c = byId(state.customers, r.customerId);
  const task = byId(state.tasks, r.taskId);
  const occ = r.slipId ? occupant(state, r.slipId) : null;
  return (
    <>
      <div className="d-section">
        <h3>Message</h3>
        <div style={{ fontSize: 15, lineHeight: 1.65, background: "var(--bg)", padding: "14px 16px", borderRadius: 14 }}>“{r.message}”</div>
      </div>
      <div className="d-section">
        <h3>Location</h3>
        {r.slipId ? (
          <LinkCard icon={<MapPin />} title={`Slip ${r.slipId}`} sub={occ ? `${occ.boat.name} · ${fullName(occ.customer)}` : "Empty slip"} onClick={() => go({ type: "slip", id: r.slipId! })} />
        ) : (
          <div className="empty-inline" style={{ paddingTop: 0 }}>{r.dockId ? `Dock ${r.dockId}` : "Marina wide"}</div>
        )}
      </div>
      {!c && r.phone && (
        <div className="d-section">
          <h3>Reported by</h3>
          <div className="d-grid"><DField label="Name" value={r.reporterName} /><DField label="Phone" value={r.phone} /></div>
          <ContactButtons phone={r.phone} />
        </div>
      )}
      {c && (
        <div className="d-section">
          <h3>Reported by</h3>
          <LinkCard icon={<User />} title={fullName(c)} sub={c.phone} onClick={() => go({ type: "customer", id: c.id })} />
          <ContactButtons phone={c.phone} email={c.email} />
        </div>
      )}
      {task && (
        <div className="d-section">
          <h3>Task</h3>
          <LinkCard icon={<ClipboardList />} title={task.title} sub={`${task.status} · ${byId(state.staff, task.assigneeId)?.name ?? "Unassigned"}`} onClick={() => go({ type: "task", id: task.id })} right={<TaskPill s={task.status} />} />
        </div>
      )}
    </>
  );
}

export function ReportActions({ id }: { id: string }) {
  const { state, update } = useStore();
  const ui = useUI();
  const r = byId(state.reports, id);
  if (!r) return null;
  return (
    <>
      {!r.taskId && r.status !== "Resolved" && (
        <button className="btn primary" onClick={() => ui.newTask({ slipId: r.slipId, reportId: r.id, title: `${r.category}${r.slipId ? ` at ${r.slipId}` : ""}`, details: r.message })}><ClipboardList />Create task</button>
      )}
      {r.status === "New" && <button className="btn" onClick={() => update("reports", r.id, { status: "Reviewed" })}>Mark reviewed</button>}
      {r.status !== "Resolved" ? (
        <button className="btn ghost push" onClick={() => update("reports", r.id, { status: "Resolved" })}><Check />Resolve</button>
      ) : (
        <button className="btn ghost push" onClick={() => update("reports", r.id, { status: r.taskId ? "Task created" : "Reviewed" })}>Reopen</button>
      )}
    </>
  );
}

/* ================= LEAD ================= */
export const leadFields: FieldDef[] = [
  { key: "name", label: "Name", required: true, span: true },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "email", label: "Email", type: "email" },
  { key: "boat", label: "Boat" },
  { key: "boatLength", label: "Length", type: "number", unit: "ft" },
  { key: "interest", label: "Interested in", type: "select", options: ["Annual slip", "Seasonal slip", "Transient", "Winter storage"].map((x) => ({ value: x, label: x })) },
  { key: "followUp", label: "Follow up on", type: "date" },
  { key: "notes", label: "Notes", type: "textarea" },
];

export function LeadHeader({ id }: { id: string }) {
  const { state } = useStore();
  const l = byId(state.leads, id)!;
  return (
    <>
      <div className="eyebrow">Lead</div>
      <h2>{l.name}</h2>
      <div className="meta-row"><LeadPill s={l.status} /><span className="small muted">{l.interest}</span></div>
    </>
  );
}

export function LeadBody({ id }: { id: string }) {
  const { state, update } = useStore();
  const l = byId(state.leads, id);
  if (!l) return null;
  const overdue = l.followUp && l.followUp < today() && l.status !== "Won" && l.status !== "Lost";
  return (
    <>
      <div className="d-section">
        <h3>Status</h3>
        <div className="choice-row">
          {(["New", "Contacted", "Qualified", "Won", "Lost"] as LeadStatus[]).map((s) => (
            <button key={s} className={`pill ${l.status === s ? "active" : ""}`} onClick={() => update("leads", l.id, { status: s })}>{s}</button>
          ))}
        </div>
      </div>
      <div className="d-section">
        <h3>Follow-up</h3>
        <div className="form-grid">
          <div className="field">
            <label>Next follow-up</label>
            <input type="date" value={l.followUp ?? ""} onChange={(e) => update("leads", l.id, { followUp: e.target.value || null })} style={overdue ? { borderColor: "var(--status-lost)", color: "var(--status-lost)", fontWeight: 600 } : undefined} />
          </div>
          <div className="field">
            <label>Owner</label>
            <select value={l.ownerId ?? ""} onChange={(e) => update("leads", l.id, { ownerId: e.target.value || null })}>
              <option value="">Unassigned</option>
              {state.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>
      </div>
      <div className="d-section">
        <h3>Contact & boat</h3>
        <div className="d-grid">
          <DField label="Phone" value={l.phone} />
          <DField label="Email" value={l.email} span />
          <DField label="Boat" value={l.boat} />
          <DField label="Length" value={l.boatLength ? `${l.boatLength} ft` : ""} />
        </div>
        <ContactButtons phone={l.phone} email={l.email} />
      </div>
      <div className="d-section">
        <h3>Notes</h3>
        <NotesBox value={l.notes} placeholder="Conversation notes…" onSave={(v) => update("leads", l.id, { notes: v })} />
      </div>
    </>
  );
}

export function LeadActions({ id }: { id: string }) {
  const { state, update, add, remove, open, closeDrawer, log, toast } = useStore();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const l = byId(state.leads, id);
  if (!l) return null;
  const convert = () => {
    const [first, ...rest] = l.name.split(" ");
    const c: Customer = { id: uid("c"), firstName: first, lastName: rest.join(" "), phone: l.phone, email: l.email, city: "", kind: l.interest === "Transient" ? "transient" : "tenant", since: today(), notes: l.notes };
    add("customers", c);
    if (l.boat) {
      const len = l.boatLength || 30;
      add("boats", { id: uid("b"), name: l.boat, make: l.boat, type: "Power", year: new Date().getFullYear(), length: len, beam: Math.round(len * 0.32 * 10) / 10, draft: 4, power: len >= 40 ? "50A" : "30A", registration: "", ownerId: c.id, slipId: null, notes: "" });
    }
    update("leads", l.id, { status: "Won" });
    log(`Converted lead ${l.name} to customer`, { customerId: c.id });
    toast(`${l.name} added as a customer`);
    open({ type: "customer", id: c.id });
  };
  return (
    <>
      {l.status !== "Won" && <button className="btn primary" onClick={convert}><UserPlus />Make customer</button>}
      <button className="btn" onClick={() => setEdit(true)}><Pencil />Edit</button>
      <button className="btn ghost push" onClick={() => setDel(true)}><Trash2 />Delete</button>
      {edit && <EditModal title="Edit lead" fields={leadFields} initial={l as unknown as Record<string, unknown>} onClose={() => setEdit(false)} onSave={(v) => update("leads", l.id, v)} />}
      {del && <Confirm title="Delete this lead?" text={<>You're about to permanently delete <b>{l.name}</b>. This can't be undone.</>} confirmLabel="Delete" danger onClose={() => setDel(false)} onConfirm={() => { remove("leads", l.id); closeDrawer(); }} />}
    </>
  );
}

/* ================= CONTACT ================= */
export const contactFields: FieldDef[] = [
  { key: "name", label: "Name", required: true },
  { key: "company", label: "Company" },
  { key: "role", label: "What they do" },
  { key: "category", label: "Category", type: "select", options: ["Vendor", "Service", "Emergency", "Authority"].map((x) => ({ value: x, label: x })) },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "email", label: "Email", type: "email" },
  { key: "notes", label: "Notes", type: "textarea" },
];

export function ContactHeader({ id }: { id: string }) {
  const { state } = useStore();
  const k = byId(state.contacts, id)!;
  return (
    <>
      <div className="eyebrow">Contact · {k.category}</div>
      <h2>{k.name}</h2>
      <div className="meta-row"><span className="small muted">{k.role}{k.company && k.company !== k.name ? ` · ${k.company}` : ""}</span></div>
    </>
  );
}

export function ContactBody({ id }: { id: string }) {
  const { state } = useStore();
  const k = byId(state.contacts, id);
  if (!k) return null;
  return (
    <>
      <div className="d-section">
        <div className="d-grid">
          <DField label="Phone" value={k.phone} />
          <DField label="Email" value={k.email} span />
          <DField label="Notes" value={k.notes} span />
        </div>
        <ContactButtons phone={k.phone} email={k.email} />
      </div>
    </>
  );
}

export function ContactActions({ id }: { id: string }) {
  const { state, update, remove, closeDrawer } = useStore();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const k = byId(state.contacts, id);
  if (!k) return null;
  return (
    <>
      <button className="btn" onClick={() => setEdit(true)}><Pencil />Edit</button>
      <button className="btn ghost push" onClick={() => setDel(true)}><Trash2 />Delete</button>
      {edit && <EditModal title="Edit contact" fields={contactFields} initial={k as unknown as Record<string, unknown>} onClose={() => setEdit(false)} onSave={(v) => update("contacts", k.id, v)} />}
      {del && <Confirm title="Delete contact?" text={<><b>{k.name}</b> will be removed from your contacts.</>} confirmLabel="Delete" danger onClose={() => setDel(false)} onConfirm={() => { remove("contacts", k.id); closeDrawer(); }} />}
    </>
  );
}
