import { useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck, ChevronLeft, ChevronRight, LogIn, LogOut, Phone, Search } from "lucide-react";
import { useStore } from "../data/store";
import type { Reservation } from "../data/types";
import { ACTIVE_RES, byId, fullName, money, reservationTotal, residentBoat } from "../data/selectors";
import { addDays, fmtDate, fmtTime, nights, parseISO, relDay, today, relDayLc } from "../lib/date";
import { Empty, PageHead, ResPill, SlipChip } from "../components/ui";
import { SlipPicker } from "../components/SlipPicker";
import { useUI } from "../components/Layout";

function AssignSlipButton({ r, small }: { r: Reservation; small?: boolean }) {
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

/* ================= RESERVATIONS LIST ================= */
type ResFilter = "upcoming" | "inhouse" | "noslip" | "past" | "cancelled" | "all";

export function ReservationsPage() {
  const { state, open } = useStore();
  const [f, setF] = useState<ResFilter>("upcoming");
  const [q, setQ] = useState("");
  const t = today();

  const groups: Record<ResFilter, (r: Reservation) => boolean> = {
    upcoming: (r) => (r.status === "Pending" || r.status === "Confirmed") && r.departure >= t,
    inhouse: (r) => r.status === "Checked in",
    noslip: (r) => (r.status === "Pending" || r.status === "Confirmed") && !r.slipId && r.departure >= t,
    past: (r) => r.status === "Checked out",
    cancelled: (r) => r.status === "Cancelled",
    all: () => true,
  };
  const labels: [ResFilter, string][] = [["upcoming", "Upcoming"], ["inhouse", "Staying now"], ["noslip", "Needs a slip"], ["past", "Past"], ["cancelled", "Cancelled"], ["all", "All"]];

  const rows = useMemo(() => {
    const s = q.toLowerCase().trim();
    return state.reservations
      .filter(groups[f])
      .filter((r) => {
        if (!s) return true;
        const b = byId(state.boats, r.boatId);
        const c = byId(state.customers, r.customerId);
        return `${r.code} ${b?.name} ${fullName(c)} ${r.slipId ?? ""}`.toLowerCase().includes(s);
      })
      .sort((a, b) => (f === "past" || f === "cancelled" ? b.arrival.localeCompare(a.arrival) : a.arrival.localeCompare(b.arrival)));
  }, [state, f, q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHead title="Reservations" sub="Every booking, its guest, boat and slip." />
      <div className="filters">
        {labels.map(([k, l]) => (
          <button key={k} className={`pill ${f === k ? "active" : ""}`} onClick={() => setF(k)}>
            {k === "noslip" && <span className="pill-dot" style={{ background: "var(--status-contacted)" }} />}
            {l} <span className="count">{state.reservations.filter(groups[k]).length}</span>
          </button>
        ))}
        <span className="spacer" />
        <div className="search-wrap" style={{ maxWidth: 260 }}>
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by guest, boat, slip" />
        </div>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 760 }}>
            <thead><tr><th>Guest & boat</th><th>Dates</th><th>Slip</th><th className="hide-sm">Status</th><th className="num-col hide-sm">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const b = byId(state.boats, r.boatId);
                const c = byId(state.customers, r.customerId);
                const n = nights(r.arrival, r.departure);
                return (
                  <tr key={r.id} onClick={() => open({ type: "reservation", id: r.id })}>
                    <td>
                      <div className="cell-main">{b?.name}</div>
                      <div className="cell-sub">{fullName(c)} · {b?.length} ft</div>
                    </td>
                    <td>
                      <div className="cell-main">{relDay(r.arrival)} → {relDay(r.departure)}</div>
                      <div className="cell-sub">{n} night{n > 1 ? "s" : ""}{r.eta && r.status !== "Checked in" && r.status !== "Checked out" ? ` · arriving ${fmtTime(r.eta)}` : ""}</div>
                    </td>
                    <td>{r.slipId ? <SlipChip slipId={r.slipId} /> : ACTIVE_RES.includes(r.status) ? <AssignSlipButton r={r} small /> : <span className="faint">—</span>}</td>
                    <td className="hide-sm"><ResPill s={r.status} /></td>
                    <td className="num-col hide-sm cell-main">{money(reservationTotal(r, b))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<CalendarCheck />} text="No reservations here." />}
      </div>
    </>
  );
}

/* ================= ARRIVALS ================= */
export function ArrivalsPage() {
  const { state, open, checkIn } = useStore();
  const t = today();
  const upcoming = state.reservations
    .filter((r) => (r.status === "Pending" || r.status === "Confirmed") && r.arrival <= addDays(t, 13) && r.departure > t)
    .sort((a, b) => (a.arrival + a.eta).localeCompare(b.arrival + b.eta));
  const late = upcoming.filter((r) => r.arrival < t);
  const arrivedToday = state.reservations.filter((r) => r.status === "Checked in" && r.arrival === t);
  const days = Array.from(new Set(upcoming.filter((r) => r.arrival >= t).map((r) => r.arrival)));

  const Row = ({ r }: { r: Reservation }) => {
    const b = byId(state.boats, r.boatId);
    const c = byId(state.customers, r.customerId);
    const canCheckIn = r.arrival <= t;
    return (
      <div className="arr-row" onClick={() => open({ type: "reservation", id: r.id })}>
        <div className="arr-time">{fmtTime(r.eta) || "—"}</div>
        <div className="arr-main">
          <div className="arr-boat">{b?.name} <span className="muted small">{b?.length} ft {b?.type.toLowerCase()}</span></div>
          <div className="small muted">{fullName(c)} · {nights(r.arrival, r.departure)} night{nights(r.arrival, r.departure) > 1 ? "s" : ""}, leaving {relDayLc(r.departure)}</div>
        </div>
        <ResPill s={r.status} />
        <div className="arr-slip">{r.slipId ? <SlipChip slipId={r.slipId} /> : <AssignSlipButton r={r} small />}</div>
        <div className="arr-act" onClick={(e) => e.stopPropagation()}>
          {c?.phone && <a className="icon-btn hide-sm" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${fullName(c)}`}><Phone /></a>}
          {canCheckIn && r.slipId && <button className="btn sm primary" onClick={() => checkIn(r.id)}><LogIn />Check in</button>}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHead title="Arrivals" sub="Who is coming in, when, and where they will tie up." />
      {late.length > 0 && (
        <div className="card day-card">
          <div className="day-head"><AlertTriangle size={16} color="var(--status-lost)" /><h2>Expected earlier, not checked in</h2><span className="count-chip">{late.length}</span></div>
          {late.map((r) => <Row key={r.id} r={r} />)}
        </div>
      )}
      {days.length === 0 && late.length === 0 && <div className="card"><Empty icon={<CalendarCheck />} text="No arrivals in the next two weeks." /></div>}
      {days.map((d) => {
        const list = upcoming.filter((r) => r.arrival === d);
        const noSlip = list.filter((r) => !r.slipId).length;
        return (
          <div className="card day-card" key={d}>
            <div className="day-head">
              <h2>{relDay(d)}</h2>
              <span className="muted small">{fmtDate(d, { weekday: true })}</span>
              <span className="count-chip">{list.length}</span>
              {noSlip > 0 && <span className="status-pill sp-amber" style={{ marginLeft: "auto" }}>{noSlip} need{noSlip === 1 ? "s" : ""} a slip</span>}
            </div>
            {list.map((r) => <Row key={r.id} r={r} />)}
          </div>
        );
      })}
      {arrivedToday.length > 0 && (
        <div className="card day-card">
          <div className="day-head"><h2>Already arrived today</h2><span className="count-chip">{arrivedToday.length}</span></div>
          {arrivedToday.map((r) => {
            const b = byId(state.boats, r.boatId);
            return (
              <div key={r.id} className="arr-row done" onClick={() => open({ type: "reservation", id: r.id })}>
                <div className="arr-time">✓</div>
                <div className="arr-main"><div className="arr-boat">{b?.name}</div><div className="small muted">{fullName(byId(state.customers, r.customerId))}</div></div>
                <ResPill s={r.status} />
                <div className="arr-slip"><SlipChip slipId={r.slipId} /></div>
                <div className="arr-act" />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

/* ================= DEPARTURES ================= */
export function DeparturesPage() {
  const { state, open, checkOut } = useStore();
  const t = today();
  const staying = state.reservations.filter((r) => r.status === "Checked in").sort((a, b) => a.departure.localeCompare(b.departure));
  const overdue = staying.filter((r) => r.departure < t);
  const days = Array.from(new Set(staying.filter((r) => r.departure >= t && r.departure <= addDays(t, 13)).map((r) => r.departure)));
  const leftToday = state.reservations.filter((r) => r.status === "Checked out" && r.departure === t);

  const Row = ({ r }: { r: Reservation }) => {
    const b = byId(state.boats, r.boatId);
    const c = byId(state.customers, r.customerId);
    return (
      <div className="arr-row" onClick={() => open({ type: "reservation", id: r.id })}>
        <div className="arr-time">{fmtTime(state.settings.checkOutTime)}</div>
        <div className="arr-main">
          <div className="arr-boat">{b?.name} <span className="muted small">{b?.length} ft</span></div>
          <div className="small muted">{fullName(c)} · arrived {relDayLc(r.arrival)} · {money(reservationTotal(r, b))}</div>
        </div>
        <div className="arr-slip"><SlipChip slipId={r.slipId} /></div>
        <div className="arr-act" onClick={(e) => e.stopPropagation()}>
          {r.departure <= t && <button className="btn sm primary" onClick={() => checkOut(r.id)}><LogOut />Check out</button>}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHead title="Departures" sub="Guests leaving the marina." />
      {overdue.length > 0 && (
        <div className="card day-card">
          <div className="day-head"><AlertTriangle size={16} color="var(--status-lost)" /><h2>Past departure date</h2><span className="count-chip">{overdue.length}</span></div>
          {overdue.map((r) => <Row key={r.id} r={r} />)}
        </div>
      )}
      {days.length === 0 && overdue.length === 0 && <div className="card"><Empty icon={<LogOut />} text="No departures in the next two weeks." /></div>}
      {days.map((d) => {
        const list = staying.filter((r) => r.departure === d);
        return (
          <div className="card day-card" key={d}>
            <div className="day-head"><h2>{relDay(d)}</h2><span className="muted small">{fmtDate(d, { weekday: true })}</span><span className="count-chip">{list.length}</span></div>
            {list.map((r) => <Row key={r.id} r={r} />)}
          </div>
        );
      })}
      {leftToday.length > 0 && (
        <div className="card day-card">
          <div className="day-head"><h2>Already left today</h2><span className="count-chip">{leftToday.length}</span></div>
          {leftToday.map((r) => (
            <div key={r.id} className="arr-row done" onClick={() => open({ type: "reservation", id: r.id })}>
              <div className="arr-time">✓</div>
              <div className="arr-main"><div className="arr-boat">{byId(state.boats, r.boatId)?.name}</div></div>
              <div className="arr-slip"><SlipChip slipId={r.slipId} /></div>
              <div className="arr-act" />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/* ================= AVAILABILITY ================= */
export function AvailabilityPage() {
  const { state, open } = useStore();
  const ui = useUI();
  const t = today();
  const [start, setStart] = useState(t);
  const [dock, setDock] = useState<string>("all");
  const [minLen, setMinLen] = useState("");
  const [onlyFree, setOnlyFree] = useState(true);
  const DAYS = 14;
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(start, i));
  const len = parseFloat(minLen) || 0;

  type Cell = { kind: "free" } | { kind: "tenant"; label: string; boatId: string } | { kind: "res"; r: Reservation; label: string; start: boolean } | { kind: "oos"; label: string };
  const grid = useMemo(() => {
    return state.slips
      .filter((s) => (dock === "all" || s.dockId === dock) && s.length >= len)
      .map((s) => {
        const tenant = residentBoat(state, s.id);
        const res = state.reservations.filter((r) => r.slipId === s.id && ACTIVE_RES.includes(r.status));
        const cells: Cell[] = dates.map((d, i) => {
          if (s.maintenance) return { kind: "oos", label: i === 0 ? "Unavailable" : "" };
          if (s.statusOverride === "occupied") return { kind: "oos", label: i === 0 ? "Marked occupied" : "" };
          if (tenant && s.statusOverride !== "vacant") return { kind: "tenant", label: i === 0 ? tenant.name : "", boatId: tenant.id };
          const r = res.find((x) => x.arrival <= d && d < x.departure);
          if (r) return { kind: "res", r, label: byId(state.boats, r.boatId)?.name ?? "", start: r.arrival === d || i === 0 };
          return { kind: "free" };
        });
        return { slip: s, cells, free: cells.filter((c) => c.kind === "free").length };
      })
      .filter((row) => !onlyFree || row.free > 0);
  }, [state, dock, len, start, onlyFree]); // eslint-disable-line react-hooks/exhaustive-deps

  const freePerDay = dates.map((_, i) => grid.filter((g) => g.cells[i].kind === "free").length);

  return (
    <>
      <PageHead title="Availability" sub="Open slips over the next two weeks. Click an open day to book it." />
      <div className="filters">
        <div className="seg">
          <button className={dock === "all" ? "on" : ""} onClick={() => setDock("all")}>All docks</button>
          {state.docks.map((d) => <button key={d.id} className={dock === d.id ? "on" : ""} onClick={() => setDock(d.id)}>{d.id}</button>)}
        </div>
        <div className="unit" style={{ width: 170 }}>
          <input className="input" type="number" placeholder="Boat length" value={minLen} onChange={(e) => setMinLen(e.target.value)} style={{ borderRadius: 999, paddingLeft: 16 }} />
          <span>ft</span>
        </div>
        <button className={`pill ${onlyFree ? "active" : ""}`} onClick={() => setOnlyFree((o) => !o)}>Has open days</button>
        <span className="spacer" />
        <div className="row">
          <button className="icon-btn" onClick={() => setStart(addDays(start, -7))} aria-label="Previous week"><ChevronLeft /></button>
          <button className="btn sm" onClick={() => setStart(t)} disabled={start === t}>Today</button>
          <button className="icon-btn" onClick={() => setStart(addDays(start, 7))} aria-label="Next week"><ChevronRight /></button>
        </div>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table className="avail">
            <thead>
              <tr>
                <th className="sticky-col">Slip</th>
                {dates.map((d) => {
                  const dt = parseISO(d);
                  return (
                    <th key={d} className={`day ${d === t ? "today" : ""} ${dt.getDay() === 0 || dt.getDay() === 6 ? "wknd" : ""}`}>
                      <div>{dt.toLocaleDateString("en-US", { weekday: "short" })}</div>
                      <div className="dnum">{dt.getDate()}</div>
                    </th>
                  );
                })}
              </tr>
              <tr className="free-row">
                <th className="sticky-col">Open slips</th>
                {freePerDay.map((n, i) => <th key={i} className="day">{n}</th>)}
              </tr>
            </thead>
            <tbody>
              {grid.map(({ slip, cells }) => (
                <tr key={slip.id}>
                  <td className="sticky-col" onClick={() => open({ type: "slip", id: slip.id })}>
                    <div className="cell-main">{slip.id}</div>
                    <div className="cell-sub">{slip.length} ft · {slip.power.join("/")}</div>
                  </td>
                  {cells.map((c, i) => {
                    const d = dates[i];
                    if (c.kind === "free") return <td key={i} className="av free" title={`Book ${slip.id} on ${fmtDate(d)}`} onClick={() => ui.newReservation({ slipId: slip.id, arrival: d, departure: addDays(d, 1) })}><span>+</span></td>;
                    if (c.kind === "tenant") return <td key={i} className="av tenant" onClick={() => open({ type: "boat", id: c.boatId })}>{c.label && <span className="av-label">{c.label}</span>}</td>;
                    if (c.kind === "oos") return <td key={i} className="av oos" onClick={() => open({ type: "slip", id: slip.id })}>{c.label && <span className="av-label">{c.label}</span>}</td>;
                    return (
                      <td key={i} className={`av res ${c.r.status === "Pending" ? "pending" : c.r.status === "Checked in" ? "in" : ""} ${c.start ? "start" : ""}`} onClick={() => open({ type: "reservation", id: c.r.id })}>
                        {c.start && <span className="av-label">{c.label}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {grid.length === 0 && <Empty icon={<CalendarCheck />} text="No slips match these filters." />}
      </div>
      <div className="avail-legend">
        <span><i className="av-sw free" />Open</span>
        <span><i className="av-sw in" />Guest staying</span>
        <span><i className="av-sw res" />Confirmed</span>
        <span><i className="av-sw pending" />Pending</span>
        <span><i className="av-sw tenant" />Annual tenant</span>
        <span><i className="av-sw oos" />Unavailable</span>
      </div>
    </>
  );
}
