import { useStore } from "../data/store";
import { byId, money, reservationTotal, slipStatus } from "../data/selectors";
import { addDays, daysBetween, nights, parseISO, today } from "../lib/date";
import { PageHead } from "../components/ui";

function HBars({ rows }: { rows: { label: string; value: number; max: number; text: string }[] }) {
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div className="hbar" key={r.label} title={`${r.label}: ${r.text}`}>
          <div className="hbar-label">{r.label}</div>
          <div className="hbar-track"><div style={{ width: `${r.max ? (r.value / r.max) * 100 : 0}%` }} /></div>
          <div className="hbar-val">{r.text}</div>
        </div>
      ))}
    </div>
  );
}

export default function ReportsPage() {
  const { state } = useStore();
  const t = today();
  const monthStart = `${t.slice(0, 7)}-01`;
  const nextMonth = (() => { const d = parseISO(monthStart); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 10); })();
  const monthName = parseISO(t).toLocaleDateString("en-US", { month: "long" });

  const usable = state.slips.filter((s) => !s.maintenance);
  const occupied = usable.filter((s) => slipStatus(state, s) === "occupied").length;
  const valid = state.reservations.filter((r) => r.status !== "Cancelled");

  let guestNights = 0;
  let revenue = 0;
  for (const r of valid) {
    const s = r.arrival > monthStart ? r.arrival : monthStart;
    const e = r.departure < nextMonth ? r.departure : nextMonth;
    const n = Math.max(0, daysBetween(s, e));
    guestNights += n;
    revenue += n * r.rate * (byId(state.boats, r.boatId)?.length ?? 0);
  }
  const stays = valid.map((r) => nights(r.arrival, r.departure));
  const avgStay = stays.length ? stays.reduce((a, b) => a + b, 0) / stays.length : 0;

  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i));
  const arrivalsPerDay = days.map((d) => valid.filter((r) => r.arrival === d && r.status !== "Checked out").length);
  const maxArr = Math.max(1, ...arrivalsPerDay);

  const dockRows = state.docks.map((d) => {
    const ds = state.slips.filter((s) => s.dockId === d.id && !s.maintenance);
    const occ = ds.filter((s) => slipStatus(state, s) === "occupied").length;
    const pct = ds.length ? Math.round((occ / ds.length) * 100) : 0;
    return { label: d.name, value: pct, max: 100, text: `${pct}%` };
  });

  const cats = Array.from(new Set(state.reports.map((r) => r.category)));
  const catRows = cats.map((c) => ({ label: c, value: state.reports.filter((r) => r.category === c).length, max: 0, text: "" }))
    .sort((a, b) => b.value - a.value);
  const catMax = Math.max(1, ...catRows.map((c) => c.value));
  catRows.forEach((c) => { c.max = catMax; c.text = String(c.value); });

  const done30 = state.tasks.filter((x) => x.status === "Done" && x.completedAt && daysBetween(x.completedAt.slice(0, 10), t) <= 30);
  const avgClose = done30.length ? done30.reduce((a, x) => a + Math.max(0, (new Date(x.completedAt!).getTime() - new Date(x.createdAt).getTime()) / 86400000), 0) / done30.length : 0;
  const upcomingRevenue = valid.filter((r) => r.status === "Confirmed" || r.status === "Pending").reduce((a, r) => a + reservationTotal(r, byId(state.boats, r.boatId)), 0);

  return (
    <>
      <PageHead title="Reports" sub={`How ${state.settings.name} is doing.`} />
      <div className="stat-strip">
        <div className="stat dark" style={{ cursor: "default" }}><div className="num">{Math.round((occupied / Math.max(1, usable.length)) * 100)}%</div><div className="lbl">Occupied today</div><div className="hint">{occupied} of {usable.length} slips</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{guestNights}</div><div className="lbl">Guest nights in {monthName}</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{money(revenue)}</div><div className="lbl">Guest revenue in {monthName}</div><div className="hint">{money(upcomingRevenue)} still to come</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{avgStay.toFixed(1)}</div><div className="lbl">Nights per guest stay</div></div>
      </div>

      <div className="grid-2">
        <div className="card card-pad">
          <h2 className="report-h">Arrivals, next 14 days</h2>
          <div className="vbars">
            {days.map((d, i) => {
              const dt = parseISO(d);
              return (
                <div className="vbar" key={d} title={`${dt.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}: ${arrivalsPerDay[i]} arrival${arrivalsPerDay[i] === 1 ? "" : "s"}`}>
                  <div className="vbar-val">{arrivalsPerDay[i] || ""}</div>
                  <div className="vbar-col"><div style={{ height: `${(arrivalsPerDay[i] / maxArr) * 100}%` }} /></div>
                  <div className={`vbar-x ${d === t ? "today" : ""}`}>{i === 0 ? "Today" : dt.toLocaleDateString("en-US", { weekday: "narrow" })}<br />{i === 0 ? "" : dt.getDate()}</div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="card card-pad">
          <h2 className="report-h">Occupancy by dock</h2>
          <HBars rows={dockRows} />
        </div>
        <div className="card card-pad">
          <h2 className="report-h">Tasks, last 30 days</h2>
          <div className="mini-stats">
            <div><div className="num">{state.tasks.filter((x) => x.status !== "Done").length}</div><div className="lbl">Open now</div></div>
            <div><div className="num">{done30.length}</div><div className="lbl">Completed</div></div>
            <div><div className="num">{avgClose.toFixed(1)}</div><div className="lbl">Days to complete</div></div>
          </div>
        </div>
        <div className="card card-pad">
          <h2 className="report-h">Customer reports by topic</h2>
          <HBars rows={catRows} />
        </div>
      </div>
    </>
  );
}
