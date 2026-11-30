import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LifeBuoy, Plus, ChevronRight, ClipboardList, Footprints, MapPin } from "lucide-react";
import { useStore } from "../data/store";
import type { Reservation } from "../data/types";
import { byId, slipStatus, resBoat } from "../data/selectors";
import { reviewCount } from "./Review";
import { addDays, fmtDate, fmtTime, timeAgo, today, relDayLc } from "../lib/date";
import { canOpen } from "../lib/access";
import { SlipPicker } from "../components/SlipPicker";

export default function Dashboard() {
  const { state, open, assignSlip, toast } = useStore();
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

  const arrivals = state.reservations.filter((r) => r.arrival === t && (r.status === "Confirmed" || r.status === "Pending"));
  const arrived = state.reservations.filter((r) => r.arrival === t && r.status === "Checked in");
  const departures = state.reservations.filter((r) => r.status === "Checked in" && r.departure <= t);
  const openTasks = state.tasks.filter((x) => x.status !== "Done");
  const overdueTasks = openTasks.filter((x) => x.due && x.due < t);
  const dueToday = openTasks.filter((x) => x.due === t);
  const needSlip = state.reservations.filter((r) => (r.status === "Confirmed" || r.status === "Pending") && !r.slipId && r.arrival <= addDays(t, 3));
  const toReview = reviewCount(state);

  type Attn = { key: string; icon: JSX.Element; tone: "red" | "amber" | "blue"; title: string; sub: string; go: () => void };
  const attention: Attn[] = [
    ...(can("/marina/float-plans") ? state.floatPlans.filter((f) => f.status === "Out" && new Date(f.returnBy).getTime() < Date.now()) : []).map((f) => ({ key: `fp${f.id}`, icon: <LifeBuoy />, tone: "red" as const, title: `${f.boatName} is not back yet`, sub: `${f.name} · ${f.phone || "no phone"}`, go: () => open({ type: "floatplan", id: f.id }) })),
    ...(can("/reservations") ? needSlip : []).map((r) => ({ key: `ns${r.id}`, icon: <MapPin />, tone: "amber" as const, title: `${resBoat(state, r)?.name} needs a slip`, sub: `Arriving ${relDayLc(r.arrival)}`, go: () => setAssigning(r) })),
    ...(can("/marina/tasks") ? overdueTasks : []).map((x) => ({ key: `ot${x.id}`, icon: <ClipboardList />, tone: "red" as const, title: x.title, sub: `Overdue since ${relDayLc(x.due!)}`, go: () => open({ type: "task", id: x.id }) })),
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
          {can("/settings/layout") && <button className="btn primary" onClick={() => nav("/settings/layout/edit?add=1")}><Plus />Draw your docks</button>}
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
        {can("/reservations") && (
        <button className="stat" onClick={() => nav("/reservations")}>
          <div className="num">{arrivals.length}</div>
          <div className="lbl">Arriving today</div>
          <div className="hint">{arrived.length ? `${arrived.length} already in` : arrivals.length ? "Still to come" : "No more today"}</div>
        </button>
        )}
        {can("/reservations") && (
        <button className="stat" onClick={() => nav("/reservations?view=here")}>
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
        {can("/marina/review") && (
        <button className={`stat ${toReview ? "blue" : ""}`} onClick={() => nav("/marina/review")}>
          <div className="num">{toReview}</div>
          <div className="lbl">To review</div>
          <div className="hint">{toReview ? "Member requests and findings" : "All caught up"}</div>
        </button>
        )}
      </div>

      <div className="grid-3">
        <div className="card">
          <div className="card-head"><h2>Needs attention</h2>{attention.length > 0 && <span className="count-chip">{attention.length}</span>}</div>
          {attention.length === 0 ? <div className="empty-inline" style={{ padding: "8px 24px 22px" }}>All caught up.</div> : (
            <div className="list">
              {attention.map((a) => (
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

      {assigning && (() => {
        const b = resBoat(state, assigning)!;
        return (
          <SlipPicker boat={b} arrival={assigning.arrival} departure={assigning.departure} excludeResId={assigning.id} current={assigning.slipId}
            onClose={() => setAssigning(null)}
            onPick={(id) => { assignSlip(assigning.id, id); toast(`${b.name} assigned to ${id}`); setAssigning(null); }} />
        );
      })()}
    </>
  );
}
