import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, LifeBuoy, Plus, ChevronRight, ClipboardList, Footprints, LogIn, LogOut, MapPin, MessageSquareWarning } from "lucide-react";
import { useStore } from "../data/store";
import type { Reservation } from "../data/types";
import { allFindings, byId, fullName, slipStatus, STATUS_META } from "../data/selectors";
import { addDays, daysBetween, fmtDate, fmtTime, timeAgo, today, relDayLc } from "../lib/date";
import { ResPill, SlipChip } from "../components/ui";
import { canOpen } from "../lib/access";
import { SlipPicker } from "../components/SlipPicker";

export default function Dashboard() {
  const { state, open, checkIn, checkOut, assignSlip, toast } = useStore();
  const nav = useNavigate();
  const t = today();
  const [assigning, setAssigning] = useState<Reservation | null>(null);
  const me = byId(state.staff, state.currentUserId);
  const can = (path: string) => canOpen(me, path);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const statuses = state.slips.map((s) => slipStatus(state, s));
  const occupied = statuses.filter((s) => s === "occupied").length;
  const usable = state.slips.filter((s) => !s.maintenance).length;
  const pct = Math.round((occupied / Math.max(1, usable)) * 100);

  const arrivals = state.reservations.filter((r) => r.arrival === t && (r.status === "Confirmed" || r.status === "Pending")).sort((a, b) => a.eta.localeCompare(b.eta));
  const arrived = state.reservations.filter((r) => r.arrival === t && r.status === "Checked in");
  const departures = state.reservations.filter((r) => r.status === "Checked in" && r.departure <= t);
  const openTasks = state.tasks.filter((x) => x.status !== "Done");
  const overdueTasks = openTasks.filter((x) => x.due && x.due < t);
  const dueToday = openTasks.filter((x) => x.due === t);
  const newReports = state.reports.filter((r) => r.status === "New");
  const needSlip = state.reservations.filter((r) => (r.status === "Confirmed" || r.status === "Pending") && !r.slipId && r.arrival <= addDays(t, 3));
  const walksDue = state.docks.filter((d) => {
    const last = state.walks.filter((w) => w.dockId === d.id && w.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))[0];
    return !last || daysBetween(last.completedAt!.slice(0, 10), t) >= state.settings.walkReminderDays;
  });
  const toReview = allFindings(state).filter((f) => f.state === "review");

  type Attn = { key: string; icon: JSX.Element; tone: "red" | "amber" | "blue"; title: string; sub: string; go: () => void };
  const attention: Attn[] = [
    ...(can("/marina/float-plans") ? state.floatPlans.filter((f) => f.status === "Out" && new Date(f.returnBy).getTime() < Date.now()) : []).map((f) => ({ key: `fp${f.id}`, icon: <LifeBuoy />, tone: "red" as const, title: `${f.boatName} is not back yet`, sub: `${f.name} · ${f.phone || "no phone"}`, go: () => open({ type: "floatplan", id: f.id }) })),
    ...(can("/reservations/arrivals") ? needSlip : []).map((r) => ({ key: `ns${r.id}`, icon: <MapPin />, tone: "amber" as const, title: `${byId(state.boats, r.boatId)?.name} needs a slip`, sub: `Arriving ${relDayLc(r.arrival)}${r.eta ? ` at ${fmtTime(r.eta)}` : ""}`, go: () => setAssigning(r) })),
    ...(can("/marina/tasks") ? overdueTasks : []).map((x) => ({ key: `ot${x.id}`, icon: <ClipboardList />, tone: "red" as const, title: x.title, sub: `Overdue since ${relDayLc(x.due!)}`, go: () => open({ type: "task", id: x.id }) })),
    ...(can("/marina/customer-reports") ? newReports : []).map((r) => ({ key: `nr${r.id}`, icon: <MessageSquareWarning />, tone: "blue" as const, title: `${r.reporterName}: ${r.category}`, sub: `${r.slipId ? `${r.slipId} · ` : ""}${timeAgo(r.createdAt)}`, go: () => open({ type: "report", id: r.id }) })),
    ...(can("/marina/observations") ? toReview : []).map((f) => ({ key: `wf${f.key}`, icon: <AlertTriangle />, tone: "amber" as const, title: `Dock walk observation at ${f.entry.slipId}`, sub: f.entry.match === "different" ? `Found ${f.entry.otherBoat || "another boat"}` : f.entry.issues.join(", ") || (f.entry.occupancy === "occupied" && !f.entry.expectedBoatId ? "Unexpected boat" : "Note to review"), go: () => nav("/marina/observations") })),
    ...(can("/marina/dock-walks") ? walksDue : []).map((d) => ({ key: `wd${d.id}`, icon: <Footprints />, tone: "blue" as const, title: `${d.name} is due for a walk`, sub: "Tap to start", go: () => nav("/marina/dock-walks") })),
  ];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{greet}, {me?.name.split(" ")[0]}</h1>
          <p>{fmtDate(t, { weekday: true, year: true })} · {state.settings.name}</p>
        </div>
        <div className="actions">
          {can("/marina/dock-walks") && <button className="btn" onClick={() => nav("/marina/dock-walks")}><Footprints />Start a dock walk</button>}
        </div>
      </div>

      {state.docks.length === 0 && (
        <div className="card welcome-card">
          <div>
            <h2>Welcome to {state.settings.name}</h2>
            <p className="muted">Start by adding your docks and slips. Then invite your team from Users & Access.</p>
          </div>
          {can("/settings/docks") && <button className="btn primary" onClick={() => nav("/settings/docks/layout?add=1")}><Plus />Draw your docks</button>}
        </div>
      )}
      <div className="stat-strip">
        {can("/marina/map") && (
        <button className="stat dark" onClick={() => nav("/marina/map")}>
          <div className="num">{pct}%</div>
          <div className="lbl">Occupied</div>
          <div className="hint">{occupied} of {usable} slips</div>
        </button>
        )}
        {can("/reservations/arrivals") && (
        <button className="stat" onClick={() => nav("/reservations/arrivals")}>
          <div className="num">{arrivals.length}</div>
          <div className="lbl">Arriving today</div>
          <div className="hint">{arrived.length ? `${arrived.length} already in` : arrivals[0] ? `First at ${fmtTime(arrivals[0].eta)}` : "No more today"}</div>
        </button>
        )}
        {can("/reservations/departures") && (
        <button className="stat" onClick={() => nav("/reservations/departures")}>
          <div className="num">{departures.length}</div>
          <div className="lbl">Leaving today</div>
          <div className="hint">Check-out by {fmtTime(state.settings.checkOutTime)}</div>
        </button>
        )}
        {can("/marina/tasks") && (
        <button className={`stat ${overdueTasks.length ? "amber" : ""}`} onClick={() => nav("/marina/tasks")}>
          <div className="num">{openTasks.length}</div>
          <div className="lbl">Open tasks</div>
          <div className="hint">{overdueTasks.length ? `${overdueTasks.length} overdue` : `${dueToday.length} due today`}</div>
        </button>
        )}
        {can("/marina/customer-reports") && (
        <button className={`stat ${newReports.length ? "red" : ""}`} onClick={() => nav("/marina/customer-reports")}>
          <div className="num">{newReports.length}</div>
          <div className="lbl">New member reports</div>
          <div className="hint">{newReports.length ? "Waiting for review" : "All reviewed"}</div>
        </button>
        )}
      </div>

      <div className="grid-3">
        <div className="stack">
          {can("/reservations/arrivals") && (
          <div className="card">
            <div className="card-head"><h2>Arriving today</h2><a onClick={() => nav("/reservations/arrivals")}>All arrivals <ChevronRight size={14} /></a></div>
            {arrivals.length === 0 && arrived.length === 0 && <div className="empty-inline" style={{ padding: "8px 24px 22px" }}>No arrivals today.</div>}
            <div className="list">
              {arrivals.map((r) => {
                const b = byId(state.boats, r.boatId);
                return (
                  <div className="list-row" key={r.id} onClick={() => open({ type: "reservation", id: r.id })}>
                    <div className="time">{fmtTime(r.eta)}</div>
                    <div className="grow">
                      <div className="strong">{b?.name} <span className="muted small" style={{ fontWeight: 500 }}>{b?.length} ft</span></div>
                      <div className="small muted">{fullName(byId(state.customers, r.customerId))}</div>
                    </div>
                    <span className="hide-sm"><ResPill s={r.status} /></span>
                    <div onClick={(e) => e.stopPropagation()} className="row">
                      {r.slipId ? <SlipChip slipId={r.slipId} /> : <button className="btn sm mint" onClick={() => setAssigning(r)}>Assign slip</button>}
                      {r.slipId && <button className="btn sm primary" onClick={() => checkIn(r.id)}><LogIn />Check in</button>}
                    </div>
                  </div>
                );
              })}
              {arrived.map((r) => (
                <div className="list-row" key={r.id} onClick={() => open({ type: "reservation", id: r.id })} style={{ opacity: 0.65 }}>
                  <div className="time">✓</div>
                  <div className="grow"><div className="strong">{byId(state.boats, r.boatId)?.name}</div><div className="small muted">Checked in</div></div>
                  <SlipChip slipId={r.slipId} />
                </div>
              ))}
            </div>
          </div>
          )}

          {can("/reservations/departures") && (
          <div className="card">
            <div className="card-head"><h2>Leaving today</h2><a onClick={() => nav("/reservations/departures")}>All departures <ChevronRight size={14} /></a></div>
            {departures.length === 0 && <div className="empty-inline" style={{ padding: "8px 24px 22px" }}>Nobody is due to leave today.</div>}
            <div className="list">
              {departures.map((r) => {
                const b = byId(state.boats, r.boatId);
                return (
                  <div className="list-row" key={r.id} onClick={() => open({ type: "reservation", id: r.id })}>
                    <div className="time">{r.departure < t ? <span style={{ color: "var(--status-lost)" }}>Late</span> : fmtTime(state.settings.checkOutTime)}</div>
                    <div className="grow"><div className="strong">{b?.name}</div><div className="small muted">{fullName(byId(state.customers, r.customerId))}</div></div>
                    <div onClick={(e) => e.stopPropagation()} className="row">
                      <SlipChip slipId={r.slipId} />
                      <button className="btn sm" onClick={() => checkOut(r.id)}><LogOut />Check out</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {can("/marina/map") && (
          <div className="card">
            <div className="card-head"><h2>Docks</h2><a onClick={() => nav("/marina/map")}>Open map <ChevronRight size={14} /></a></div>
            <div style={{ padding: "6px 24px 20px" }}>
              {state.docks.map((d) => {
                const ds = state.slips.filter((s) => s.dockId === d.id);
                const st = ds.map((s) => slipStatus(state, s));
                const c = (k: string) => st.filter((x) => x === k).length;
                return (
                  <div key={d.id} className="dock-line" onClick={() => nav(`/marina/map?slip=${ds[0].id}`)}>
                    <div className="dock-badge sm">{d.id}</div>
                    <div style={{ flex: 1 }}>
                      <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                        <span className="small strong">{d.name}</span>
                        <span className="small muted">{c("vacant")} open · {c("occupied")} occupied</span>
                      </div>
                      <div className="occ-bar">
                        {(["occupied", "reserved", "vacant", "maintenance"] as const).map((k) => c(k) ? <div key={k} style={{ width: `${(c(k) / ds.length) * 100}%`, background: STATUS_META[k].color }} title={`${STATUS_META[k].label}: ${c(k)}`} /> : null)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-head"><h2>Needs attention</h2>{attention.length > 0 && <span className="count-chip">{attention.length}</span>}</div>
            {attention.length === 0 ? <div className="empty-inline" style={{ padding: "8px 24px 22px" }}>All caught up.</div> : (
              <div className="list">
                {attention.slice(0, 9).map((a) => (
                  <div key={a.key} className="list-row" onClick={a.go}>
                    <span className={`attn-icon ${a.tone}`}>{a.icon}</span>
                    <div className="grow"><div className="strong small">{a.title}</div><div className="small muted">{a.sub}</div></div>
                    <ChevronRight size={16} color="var(--ink-faint)" />
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card">
            <div className="card-head"><h2>Recent activity</h2></div>
            <div style={{ padding: "8px 24px 14px" }}>
              <div className="timeline">
                {state.activity.slice(0, 7).map((a) => (
                  <div className="tl-item" key={a.id} style={{ cursor: a.reservationId || a.slipId ? "pointer" : undefined }}
                    onClick={() => a.reservationId ? open({ type: "reservation", id: a.reservationId }) : a.slipId ? open({ type: "slip", id: a.slipId }) : undefined}>
                    <span className="tl-dot blue" />
                    <div><div className="tl-text">{a.text}</div><div className="tl-time">{timeAgo(a.at)} · {byId(state.staff, a.staffId)?.name.split(" ")[0]}</div></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {assigning && (() => {
        const b = byId(state.boats, assigning.boatId)!;
        return (
          <SlipPicker boat={b} arrival={assigning.arrival} departure={assigning.departure} excludeResId={assigning.id} current={assigning.slipId}
            onClose={() => setAssigning(null)}
            onPick={(id) => { assignSlip(assigning.id, id); toast(`${b.name} assigned to ${id}`); setAssigning(null); }} />
        );
      })()}
    </>
  );
}
