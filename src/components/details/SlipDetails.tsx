import { useState } from "react";
import { AlertTriangle, CalendarCheck, CalendarPlus, ChevronRight, Info, ClipboardList, MessageSquareWarning, Sailboat, User, Ban } from "lucide-react";
import { useStore } from "../../data/store";
import { byId, fullName, money, nextArrival, occupant, tempAvailability, openTasksForSlip, reservationTotal, slipStatus, STATUS_META, walkEntryHasProblem, resBoat, resGuest } from "../../data/selectors";
import { fmtDate, fmtDay, relDay, today, relDayLc } from "../../lib/date";
import { DField, LinkCard, Modal, Field } from "../ui";
import { ContactButtons, History, NotesBox, useGo, type HistoryRow } from "./common";
import { useUI } from "../Layout";
import { CheckInButton, CheckOutButton } from "../../pages/Reservations";
import { isManager } from "../../lib/access";

export function SlipHeader({ slipId }: { slipId: string }) {
  const { state } = useStore();
  const slip = byId(state.slips, slipId)!;
  const st = STATUS_META[slipStatus(state, slip)];
  const dock = byId(state.docks, slip.dockId);
  return (
    <>
      <div className="eyebrow">{dock?.name}</div>
      <h2>Slip {slip.id}</h2>
      <div className="meta-row">
        <span className="status-pill" style={{ background: st.soft, color: st.text }}>{st.label}</span>
        {slip.type === "transient" && <span className="status-pill plain sp-gray">Guest slip</span>}
        <span className="small muted">{slip.length} ft · {slip.power.join(" / ")}</span>
      </div>
    </>
  );
}

export function SlipBody({ slipId, inDrawer }: { slipId: string; inDrawer: boolean }) {
  const { state, update, log } = useStore();
  const go = useGo(inDrawer);
  const slip = byId(state.slips, slipId);
  if (!slip) return null;
  const occ = occupant(state, slip.id);
  const temp = tempAvailability(state, slip);
  const t = today();
  const upcoming = state.reservations
    .filter((r) => r.slipId === slip.id && (r.status === "Confirmed" || r.status === "Pending") && r.departure >= t)
    .sort((a, b) => a.arrival.localeCompare(b.arrival));
  const tasks = openTasksForSlip(state, slip.id);
  const reports = state.reports.filter((r) => r.slipId === slip.id && r.status !== "Resolved");

  const history: HistoryRow[] = [
    ...state.activity.filter((a) => a.slipId === slip.id).map((a) => ({ at: a.at, text: a.text, who: byId(state.staff, a.staffId)?.name, color: "blue" as const })),
    ...state.walks.filter((w) => w.completedAt).flatMap((w) => {
      const e = w.entries.find((x) => x.slipId === slip.id);
      if (!e) return [];
      const exp = byId(state.boats, e.expectedBoatId)?.name;
      let text = e.occupancy === "vacant" ? "Dock walk: slip empty" : e.match === "different" ? `Dock walk: found ${e.otherBoat || "a different boat"}${exp ? ` instead of ${exp}` : ""}` : `Dock walk: ${exp ?? "boat"} in slip`;
      if (e.issues.length) text += ` · ${e.issues.join(", ")}`;
      if (e.note) text += ` · “${e.note}”`;
      return [{ at: w.completedAt!, text, who: byId(state.staff, w.staffId)?.name, color: walkEntryHasProblem(e) ? ("red" as const) : ("green" as const) }];
    }),
    ...state.tasks.filter((x) => x.slipId === slip.id && x.status === "Done" && x.completedAt).map((x) => ({ at: x.completedAt!, text: `Task done: ${x.title}`, color: "green" as const })),
    ...state.reservations.filter((r) => r.slipId === slip.id && r.status === "Checked out").map((r) => ({ at: r.departure, text: `Guest stay: ${resBoat(state, r)?.name} (${fmtDate(r.arrival)} – ${fmtDate(r.departure)})` })),
  ];

  return (
    <>
      {slip.maintenance && (
        <div className="alert red">
          <Ban />
          <div className="grow"><b>Unavailable.</b> {slip.maintenance !== "Unavailable" ? slip.maintenance : ""}</div>
          <button className="btn sm" onClick={() => { update("slips", slip.id, { maintenance: undefined }); log(`Made slip ${slip.id} available again`, { slipId: slip.id }); }}>Make available</button>
        </div>
      )}
      {temp && (
        <div className="alert amber">
          <Info />
          <div className="grow"><b>Temporarily available{temp.until ? ` until ${fmtDay(temp.until)}` : ""}.</b> {temp.reason}</div>
          {temp.manual && isManager(byId(state.staff, state.currentUserId)) && (
            <button className="btn sm" onClick={() => { update("slips", slip.id, { statusOverride: undefined, statusNote: undefined, tempUntil: undefined }); log(`Slip ${slip.id} status back to automatic`, { slipId: slip.id }); }}>Undo</button>
          )}
        </div>
      )}
      {!slip.maintenance && slip.statusOverride === "occupied" && (
        <div className="alert blue">
          <Info />
          <div className="grow"><b>Set to Occupied by a manager.</b> {slip.statusNote}</div>
          {isManager(byId(state.staff, state.currentUserId)) && (
            <button className="btn sm" onClick={() => { update("slips", slip.id, { statusOverride: undefined, statusNote: undefined }); log(`Slip ${slip.id} status back to automatic`, { slipId: slip.id }); }}>Undo</button>
          )}
        </div>
      )}
      {tasks.length > 0 && (
        <div className="attn-box">
          <div className="attn-head"><AlertTriangle />Needs attention</div>
          {tasks.map((x) => {
            const who = byId(state.staff, x.assigneeId)?.name;
            const overdue = x.due && x.due < t;
            return (
              <button key={x.id} type="button" className="attn-row" onClick={() => go({ type: "task", id: x.id })}>
                <div className="grow">
                  <div className="attn-title">{x.title}</div>
                  <div className="attn-sub">
                    {x.status}
                    {x.due ? ` · ${overdue ? "Overdue, was due" : "Due"} ${relDayLc(x.due)}` : ""}
                    {` · ${who ?? "Unassigned"}`}
                  </div>
                </div>
                {x.priority === "High" && <span className="status-pill plain sp-red">High</span>}
                <ChevronRight size={16} />
              </button>
            );
          })}
        </div>
      )}

      <div className="d-section">
        <h3>In this slip</h3>
        {occ ? (
          <>
            <LinkCard icon={<Sailboat />} title={occ.boat.name} sub={`${occ.boat.make} · ${occ.boat.length} ft · ${occ.boat.beam} ft beam`} onClick={occ.boat.id ? () => go({ type: "boat", id: occ.boat.id }) : undefined} />
            {occ.customer && (
              <LinkCard icon={<User />} title={fullName(occ.customer)} sub={occ.reservation ? "Guest" : `Slip holder since ${new Date(occ.customer.since).getFullYear()}`} onClick={occ.customer.id ? () => go({ type: "customer", id: occ.customer!.id }) : undefined} />
            )}
            {occ.customer && <ContactButtons phone={occ.customer.phone} email={occ.customer.email} />}
            {occ.reservation && (
              <div style={{ marginTop: 12 }}>
                <LinkCard
                  icon={<CalendarCheck />}
                  title={`Staying until ${relDay(occ.reservation.departure)}`}
                  sub={`${occ.reservation.code} · ${money(reservationTotal(occ.reservation, occ.boat))}`}
                  onClick={() => go({ type: "reservation", id: occ.reservation!.id })}
                />
                {(
                  <CheckOutButton r={occ.reservation!} block label={`Check out ${occ.boat.name}`} />
                )}
              </div>
            )}
          </>
        ) : (
          <div className="empty-inline" style={{ paddingTop: 0 }}>No boat in this slip right now.</div>
        )}
      </div>

      {upcoming.length > 0 && (
        <div className="d-section">
          <h3>Coming up</h3>
          {upcoming.map((r, i) => {
            const b = resBoat(state, r);
            const c = resGuest(state, r);
            return (
              <div key={r.id}>
                <LinkCard
                  icon={<CalendarCheck />}
                  title={`${b?.name} · ${fmtDay(r.arrival)}`}
                  sub={`${fullName(c)} · leaving ${fmtDay(r.departure)}`}
                  onClick={() => go({ type: "reservation", id: r.id })}
                />
                {i === 0 && !occ && <div style={{ marginBottom: 8 }}><CheckInButton r={r} /></div>}
              </div>
            );
          })}
        </div>
      )}

      <div className="d-section">
        <h3>Slip details</h3>
        <div className="d-grid three">
          <DField label="Max length" value={`${slip.length} ft`} />
          <DField label="Max beam" value={`${slip.width} ft`} />
          <DField label="Water depth" value={`${slip.depth} ft`} />
          <DField label="Power" value={slip.power.join(" / ")} />
          <DField label="Water" value={slip.water ? "Yes" : "No"} />
          <DField label="Type" value={slip.type === "transient" ? "Guest" : "Annual"} />
        </div>
      </div>

      {reports.length > 0 && (
        <div className="d-section">
          <h3>Member requests</h3>
          {reports.map((r) => (
            <LinkCard key={r.id} icon={<MessageSquareWarning />} title={`${r.category} · ${r.reporterName}`} sub={r.message} onClick={() => go({ type: "report", id: r.id })} />
          ))}
        </div>
      )}

      <div className="d-section">
        <h3>Notes</h3>
        <NotesBox value={slip.notes} placeholder="Add a note about this slip…" onSave={(v) => update("slips", slip.id, { notes: v })} />
      </div>

      <div className="d-section">
        <h3>History</h3>
        <History rows={history} empty="No history yet." />
      </div>
    </>
  );
}

export function SlipActions({ slipId }: { slipId: string }) {
  const { state, update, log } = useStore();
  const ui = useUI();
  const [oos, setOos] = useState(false);
  const [reason, setReason] = useState("");
  const slip = byId(state.slips, slipId);
  if (!slip) return null;
  const occ = occupant(state, slip.id);
  const arriving = nextArrival(state, slip.id, 0);
  return (
    <>
      {(!occ || slipStatus(state, slip) === "temp") && !slip.maintenance && (
        <button className="btn primary" onClick={() => ui.newReservation({ slipId: slip.id })}><CalendarPlus />Reserve</button>
      )}
      <button className="btn" onClick={() => ui.newTask({ slipId: slip.id })}><ClipboardList />Add task</button>
      {!slip.maintenance && !arriving && (
        <button className="btn ghost push" onClick={() => setOos(true)}><Ban />Mark unavailable</button>
      )}
      {oos && (
        <Modal
          title={`Mark ${slip.id} unavailable`}
          size="narrow"
          onClose={() => setOos(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setOos(false)}>Cancel</button>
              <button className="btn primary" disabled={!reason.trim()} onClick={() => { update("slips", slip.id, { maintenance: reason.trim() }); log(`Marked slip ${slip.id} unavailable: ${reason.trim()}`, { slipId: slip.id }); setOos(false); }}>Save</button>
            </>
          }
        >
          <Field label="Reason">
            <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pedestal repair, dredging…" />
          </Field>
          <div style={{ height: 16 }} />
        </Modal>
      )}
    </>
  );
}
