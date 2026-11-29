import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarCheck, LogIn, LogOut, Search } from "lucide-react";
import { useStore } from "../data/store";
import type { Reservation } from "../data/types";
import { byId, fullName } from "../data/selectors";
import { fmtDay, today } from "../lib/date";
import { Empty, PageHead, SlipChip } from "../components/ui";
import { SlipPicker } from "../components/SlipPicker";

export function AssignSlipButton({ r, small }: { r: Reservation; small?: boolean }) {
  const { state, assignSlip, toast } = useStore();
  const [open, setOpen] = useState(false);
  const boat = byId(state.boats, r.boatId);
  if (!boat) return null;
  return (
    <>
      <button className={`btn ${small ? "sm" : ""} mint`} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>Assign slip</button>
      {open && (
        <SlipPicker boat={boat} arrival={r.arrival} departure={r.departure} excludeResId={r.id} current={r.slipId}
          onClose={() => setOpen(false)}
          onPick={(id) => { assignSlip(r.id, id); toast(`${boat.name} assigned to ${id}`); setOpen(false); }} />
      )}
    </>
  );
}

type View = "arriving" | "here" | "past";

export function ReservationsPage() {
  const { state, open, checkIn, checkOut } = useStore();
  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "here" ? "here" : params.get("view") === "past" ? "past" : "arriving";
  const setView = (v: View) => setParams(v === "arriving" ? {} : { view: v }, { replace: true });
  const [q, setQ] = useState("");
  const t = today();

  const matchesQ = (r: Reservation) => {
    const s = q.toLowerCase().trim();
    if (!s) return true;
    return `${byId(state.boats, r.boatId)?.name} ${fullName(byId(state.customers, r.customerId))} ${r.slipId ?? ""}`.toLowerCase().includes(s);
  };
  const arriving = state.reservations.filter((r) => (r.status === "Pending" || r.status === "Confirmed") && r.departure > t);
  const here = state.reservations.filter((r) => r.status === "Checked in");
  const past = state.reservations.filter((r) => r.status === "Checked out" || r.status === "Cancelled");

  const groups = useMemo(() => {
    if (view === "past") return [{ key: "past", title: "", items: past.filter(matchesQ).sort((a, b) => b.arrival.localeCompare(a.arrival)) }];
    const list = (view === "arriving" ? arriving : here).filter(matchesQ);
    const dayOf = (r: Reservation) => (view === "arriving" ? r.arrival : r.departure);
    const late = list.filter((r) => dayOf(r) < t);
    const byDay = new Map<string, Reservation[]>();
    list.filter((r) => dayOf(r) >= t).sort((a, b) => dayOf(a).localeCompare(dayOf(b))).forEach((r) => byDay.set(dayOf(r), [...(byDay.get(dayOf(r)) ?? []), r]));
    const out: { key: string; title: string; late?: boolean; items: Reservation[] }[] = [];
    if (late.length) out.push({ key: "late", title: view === "arriving" ? "Should have arrived" : "Should have left", late: true, items: late });
    byDay.forEach((items, day) => out.push({ key: day, title: view === "arriving" ? fmtDay(day) : `Leaving ${fmtDay(day)}`, items }));
    return out;
  }, [view, state, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const Row = ({ r }: { r: Reservation }) => {
    const b = byId(state.boats, r.boatId);
    const c = byId(state.customers, r.customerId);
    let when: ReactNode;
    if (view === "arriving") when = `Leaving ${fmtDay(r.departure)}`;
    else if (view === "here") when = `Arrived ${fmtDay(r.arrival)}`;
    else when = <>{fmtDay(r.arrival)} to {fmtDay(r.departure)}{r.status === "Cancelled" && <span className="faint"> · Cancelled</span>}</>;
    return (
      <div className="res-row" onClick={() => open({ type: "reservation", id: r.id })}>
        <div className="res-main">
          <div className="res-boat">{b?.name}</div>
          <div className="small muted">{fullName(c)}</div>
        </div>
        <div className="res-when small">{when}</div>
        <div className="res-slip" onClick={(e) => e.stopPropagation()}>
          {r.slipId ? <SlipChip slipId={r.slipId} /> : view === "arriving" ? <AssignSlipButton r={r} small /> : <span className="faint small">No slip</span>}
        </div>
        <div className="res-act" onClick={(e) => e.stopPropagation()}>
          {view === "arriving" && r.arrival <= t && r.slipId && <button className="btn sm primary" onClick={() => checkIn(r.id)}><LogIn />Check in</button>}
          {view === "here" && r.departure <= t && <button className="btn sm primary" onClick={() => checkOut(r.id)}><LogOut />Check out</button>}
        </div>
      </div>
    );
  };

  const count = { arriving: arriving.length, here: here.length, past: past.length };
  const labels: [View, string][] = [["arriving", "Arriving"], ["here", "Here now"], ["past", "Past"]];
  const empty = groups.every((g) => g.items.length === 0);

  return (
    <>
      <PageHead title="Reservations" sub="Who's coming, who's here, and which slip they're in." />
      <div className="filters">
        {labels.map(([k, l]) => (
          <button key={k} className={`pill ${view === k ? "active" : ""}`} onClick={() => setView(k)}>{l} <span className="count">{count[k]}</span></button>
        ))}
        <span className="spacer" />
        <div className="search-wrap" style={{ maxWidth: 260 }}>
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Boat, member or slip" />
        </div>
      </div>
      {empty ? (
        <div className="card"><Empty icon={<CalendarCheck />} text={q ? "No reservations match." : view === "arriving" ? "No arrivals coming up." : view === "here" ? "No guests staying right now." : "No past reservations yet."} /></div>
      ) : (
        groups.filter((g) => g.items.length).map((g) => (
          <div key={g.key} className="card day-card">
            {g.title && <div className={`day-head ${g.late ? "late" : ""}`}><h2>{g.title}</h2><span className="count-chip">{g.items.length}</span></div>}
            {g.items.map((r) => <Row key={r.id} r={r} />)}
          </div>
        ))
      )}
    </>
  );
}
