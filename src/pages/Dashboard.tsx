import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LifeBuoy, Plus, ChevronRight, ClipboardList, FileWarning, FileCheck2, Footprints, MapPin, MessageSquareWarning, Ship, Wrench } from "lucide-react";
import { useStore } from "../data/store";
import type { Reservation } from "../data/types";
import { byId, fullName, slipStatus, resBoat, resGuest } from "../data/selectors";
import { reviewCount } from "./Review";
import { addDays, fmtDate, timeAgo, today, relDayLc } from "../lib/date";
import { canOpen, EDIT_MAP } from "../lib/access";
import { memberDocStatus, slipHolders } from "../lib/documents";
import { fmtTime } from "../lib/dryStack";
import { useUI } from "../components/Layout";
import { SlipPicker } from "../components/SlipPicker";
import { SlipChip } from "../components/ui";

export default function Dashboard() {
  const { state, open, assignSlip, toast } = useStore();
  const nav = useNavigate();
  const ui = useUI();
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

  const openTasks = state.tasks.filter((x) => x.status !== "Done");
  const overdueTasks = openTasks.filter((x) => x.due && x.due < t);
  const dueToday = openTasks.filter((x) => x.due === t);
  const needSlip = state.reservations.filter((r) => (r.status === "Confirmed" || r.status === "Pending") && !r.slipId && r.arrival <= addDays(t, 3));
  const toReview = reviewCount(state);
  const docsWaiting = state.documents.filter((d) => d.status === "Pending review" && !d.archived).length;
  const covers = slipHolders(state).map((c) => memberDocStatus(state, c.id).state);
  const insExpired = covers.filter((x) => x === "expired" || x === "rejected" || x === "missing").length;
  const insExpiring = covers.filter((x) => x === "expiring").length;
  const newService = state.workOrders.filter((w) => w.stage === "Requested" && w.approval.state !== "waiting" && !w.onHold).length;
  const queueToday = state.launches.filter((l) => l.date === t && l.status === "Scheduled").sort((a, b) => a.time.localeCompare(b.time));
  const launchesToday = queueToday.length;
  const nextLaunch = queueToday[0];
  const people = (n: number) => (n === 1 ? "1 member" : `${n} members`);

  type Attn = { key: string; icon: JSX.Element; tone: "red" | "amber" | "blue"; title: string; sub: string; go: () => void };
  const attention: Attn[] = [
    ...(can("/marina/float-plans") ? state.floatPlans.filter((f) => f.status === "Out" && new Date(f.returnBy).getTime() < Date.now()) : []).map((f) => ({ key: `fp${f.id}`, icon: <LifeBuoy />, tone: "amber" as const, title: `${f.boatName} is not back yet`, sub: `${f.name} · ${f.phone || "no phone"}`, go: () => open({ type: "floatplan", id: f.id }) })),
    ...(can("/reservations") ? needSlip.filter((r) => r.arrival !== t) : []).map((r) => ({ key: `ns${r.id}`, icon: <MapPin />, tone: "amber" as const, title: `${resBoat(state, r)?.name} needs a slip`, sub: `Arriving ${relDayLc(r.arrival)}`, go: () => setAssigning(r) })),
    ...(can("/dry-stack") ? state.launches.filter((l) => l.status === "In water" && l.returningAt) : []).map((l) => ({ key: `ln${l.id}`, icon: <Ship />, tone: "amber" as const, title: `${byId(state.boats, l.boatId)?.name ?? "A boat"} is heading back`, sub: `Get the forklift ready · ${byId(state.boats, l.boatId)?.rackSpot ?? ""}`.replace(/ · $/, ""), go: () => nav("/dry-stack") })),
    ...(can("/dry-stack") && launchesToday ? [{ key: "lnq", icon: <Ship />, tone: "blue" as const, title: `${launchesToday === 1 ? "1 launch" : `${launchesToday} launches`} left today`, sub: `Next at ${fmtTime(nextLaunch!.time)} · ${byId(state.boats, nextLaunch!.boatId)?.name ?? ""}`, go: () => nav("/dry-stack") }] : []),
    ...(can("/service") && newService ? [{ key: "wo", icon: <Wrench />, tone: "blue" as const, title: `${newService === 1 ? "1 new service request" : `${newService} new service requests`}`, sub: "Waiting to be approved", go: () => nav("/service?view=board") }] : []),
    ...(can("/customers/documents") && docsWaiting ? [{ key: "docs", icon: <FileCheck2 />, tone: "blue" as const, title: `${docsWaiting === 1 ? "1 document" : `${docsWaiting} documents`} to review`, sub: "Sent in by members", go: () => nav("/customers/documents?show=review") }] : []),
    ...(can("/customers/documents") && insExpired ? [{ key: "insx", icon: <FileWarning />, tone: "red" as const, title: `${people(insExpired)} missing documents`, sub: "Expired, sent back or not on file", go: () => nav("/customers/documents?show=attention") }] : []),
    ...(can("/customers/documents") && insExpiring ? [{ key: "inse", icon: <FileWarning />, tone: "amber" as const, title: `${people(insExpiring)} with documents running out`, sub: `In the next ${state.settings.docReminderDays ?? 30} days`, go: () => nav("/customers/documents?show=expiring") }] : []),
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
          <button className="btn" onClick={() => ui.reportIssue()}><MessageSquareWarning />Report an issue</button>
          {can("/marina/dock-walks") && <button className="btn" onClick={() => nav("/marina/dock-walks")}><Footprints />Start a dock walk</button>}
        </div>
      </div>

      {state.docks.length === 0 && (
        <div className="card welcome-card">
          <div>
            <h2>Welcome to {state.settings.name}</h2>
          </div>
          {can(EDIT_MAP) && <button className="btn primary" onClick={() => nav(`${EDIT_MAP}?add=1`)}><Plus />Draw your docks</button>}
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

      {can("/reservations") && <TodayBoats />}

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

/** Today's arrivals and departures, with what the dock needs to know. */
function TodayBoats() {
  const { state, open } = useStore();
  const t = today();
  const arriving = state.reservations
    .filter((r) => r.arrival === t && (r.status === "Confirmed" || r.status === "Pending" || r.status === "Checked in"))
    .sort((a, b) => (a.status === "Checked in" ? 1 : 0) - (b.status === "Checked in" ? 1 : 0));
  const leaving = state.reservations
    .filter((r) => (r.status === "Checked in" && r.departure <= t) || (r.status === "Checked out" && r.departure === t))
    .sort((a, b) => (a.status === "Checked out" ? 1 : 0) - (b.status === "Checked out" ? 1 : 0) || a.departure.localeCompare(b.departure));

  const row = (r: Reservation, kind: "in" | "out") => {
    const b = resBoat(state, r);
    const g = resGuest(state, r);
    const done = kind === "in" ? r.status === "Checked in" : r.status === "Checked out";
    return (
      <div key={r.id} className={`list-row today-row ${done ? "done" : ""}`} onClick={() => open({ type: "reservation", id: r.id })}>
        <div className="grow">
          <div className="strong small">{b?.name ?? "Boat"}</div>
          {g && <div className="small muted">{fullName(g)}</div>}
        </div>
        {b && <span className="small muted nowrap">{b.length} ft</span>}
        <SlipChip slipId={r.slipId} />
      </div>
    );
  };

  const card = (title: string, list: Reservation[], kind: "in" | "out", empty: string) => (
    <div className="card">
      <div className="card-head"><h2>{title}</h2>{list.length > 0 && <span className="count-chip">{list.length}</span>}</div>
      {list.length === 0 ? <div className="empty-inline" style={{ padding: "8px 24px 22px" }}>{empty}</div> : <div className="list">{list.map((r) => row(r, kind))}</div>}
    </div>
  );

  return (
    <div className="grid-2 today-grid">
      {card("Arriving today", arriving, "in", "No arrivals today.")}
      {card("Leaving today", leaving, "out", "No departures today.")}
    </div>
  );
}
