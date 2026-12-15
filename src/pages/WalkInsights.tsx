import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Footprints, Repeat } from "lucide-react";
import { useStore } from "../data/store";
import type { DockWalk, WalkEntry } from "../data/types";
import { byId, walkEntryHasProblem } from "../data/selectors";
import { addDays, daysBetween, fmtDate, parseISO, toISODate, today } from "../lib/date";
import { Avatar, Empty, Pill, SlipChip } from "../components/ui";
import { HBars } from "./Reports";

/*
 * Dock walk history and insights: everything here comes from walks staff already did.
 */

const localDay = (iso: string) => toISODate(new Date(iso));
const minutes = (w: DockWalk) => Math.max(1, Math.round((new Date(w.completedAt!).getTime() - new Date(w.startedAt).getTime()) / 60000));

/** what was wrong at a slip, in plain words */
export function findingKinds(e: WalkEntry): string[] {
  const out: string[] = [...e.issues];
  if (e.occupancy === "occupied" && e.match === "different") out.push("Wrong boat");
  else if (e.occupancy === "occupied" && !e.expectedBoatId) out.push("Unexpected boat");
  return out;
}

const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

/* ================= HISTORY ================= */
export function WalkHistory() {
  const { state } = useStore();
  const nav = useNavigate();
  const [dock, setDock] = useState<string>("all");
  const [shown, setShown] = useState(40);
  const walks = useMemo(() => state.walks.filter((w) => w.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!)), [state.walks]);
  const rows = walks.filter((w) => dock === "all" || w.dockId === dock);

  return (
    <>
      <div className="filters">
        <button className={`pill ${dock === "all" ? "active" : ""}`} onClick={() => setDock("all")}>All docks <span className="count">{walks.length}</span></button>
        {state.docks.map((d) => <button key={d.id} className={`pill ${dock === d.id ? "active" : ""}`} onClick={() => setDock(d.id)}>{d.name} <span className="count">{walks.filter((w) => w.dockId === d.id).length}</span></button>)}
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 720 }}>
            <thead><tr><th>Walk</th><th>Walked by</th><th className="hide-sm right">Time</th><th className="right">Slips</th><th>Findings</th><th className="hide-sm">Follow-up</th></tr></thead>
            <tbody>
              {rows.slice(0, shown).map((w) => {
                const s = byId(state.staff, w.staffId);
                const found = w.entries.filter((e) => e.occupancy && walkEntryHasProblem(e));
                const tasks = found.map((e) => byId(state.tasks, e.taskId)).filter(Boolean);
                const open = tasks.filter((t) => t!.status !== "Done").length;
                const dismissed = found.filter((e) => e.dismissedAt).length;
                return (
                  <tr key={w.id} onClick={() => nav(`/marina/dock-walks/${w.id}`)}>
                    <td><div className="cell-main">{byId(state.docks, w.dockId)?.name ?? `Dock ${w.dockId}`}</div><div className="cell-sub">{fmtDate(localDay(w.completedAt!), { weekday: true, year: true })} · {new Date(w.completedAt!).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</div></td>
                    <td>{s ? <div className="cell-person"><Avatar name={s.name} size="sm" />{s.name.split(" ")[0]}</div> : <span className="faint">—</span>}</td>
                    <td className="hide-sm right">{fmtMin(minutes(w))}</td>
                    <td className="right">{w.entries.filter((e) => e.occupancy).length} of {w.entries.length}</td>
                    <td>{found.length ? <Pill cls="sp-red">{found.length} finding{found.length > 1 ? "s" : ""}</Pill> : <Pill cls="sp-green">All good</Pill>}</td>
                    <td className="hide-sm small muted">{found.length === 0 ? "—" : open ? `${open} task${open > 1 ? "s" : ""} open` : tasks.length ? "All tasks done" : dismissed === found.length ? "No action needed" : "Waiting for review"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<Footprints />} text="No dock walks yet." />}
        {rows.length > shown && <div style={{ padding: 16, textAlign: "center" }}><button className="btn" onClick={() => setShown((n) => n + 40)}>Show more</button></div>}
      </div>
    </>
  );
}

/* ================= INSIGHTS ================= */
const PERIODS = [{ k: 28, l: "4 weeks" }, { k: 84, l: "12 weeks" }, { k: 182, l: "6 months" }];

export function WalkInsights() {
  const { state, open } = useStore();
  const [days, setDays] = useState(84);
  const t = today();
  const from = addDays(t, -days + 1);
  const every = state.settings.walkReminderDays;
  const walks = useMemo(
    () => state.walks.filter((w) => w.completedAt && localDay(w.completedAt) >= from).sort((a, b) => a.completedAt!.localeCompare(b.completedAt!)),
    [state.walks, from],
  );

  if (!state.walks.some((w) => w.completedAt)) return <div className="card"><Empty icon={<Footprints />} text="Insights show up after your first few dock walks." /></div>;

  // walks per week
  const weeks = Math.ceil(days / 7);
  const weekStarts = Array.from({ length: weeks }, (_, i) => addDays(t, -(weeks - i) * 7 + 1));
  const perWeek = weekStarts.map((ws) => walks.filter((w) => { const d = localDay(w.completedAt!); return d >= ws && d < addDays(ws, 7); }).length);
  const maxWeek = Math.max(1, ...perWeek);

  // on schedule: share of days each dock was within its walk interval
  const onTime = state.docks.map((d) => {
    const all = state.walks.filter((w) => w.dockId === d.id && w.completedAt).map((w) => localDay(w.completedAt!)).sort();
    let ok = 0;
    for (let i = 0; i < days; i++) {
      const day = addDays(from, i);
      const last = [...all].reverse().find((x) => x <= day);
      if (last && daysBetween(last, day) < every) ok++;
    }
    const pct = Math.round((ok / days) * 100);
    return { label: d.name, value: pct, max: 100, text: `${pct}%` };
  });
  const overall = onTime.length ? Math.round(onTime.reduce((a, r) => a + r.value, 0) / onTime.length) : 0;

  // findings
  const entries = walks.flatMap((w) => w.entries.filter((e) => e.occupancy && walkEntryHasProblem(e)).map((e) => ({ e, w })));
  const kinds = new Map<string, number>();
  for (const { e } of entries) for (const k of findingKinds(e)) kinds.set(k, (kinds.get(k) ?? 0) + 1);
  const kindMax = Math.max(1, ...kinds.values());
  const kindRows = [...kinds.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, max: kindMax, text: String(value) }));

  // slips with problems on more than one walk
  const bySlip = new Map<string, { n: number; last: string; kinds: Set<string> }>();
  for (const { e, w } of entries) {
    const cur = bySlip.get(e.slipId) ?? { n: 0, last: "", kinds: new Set<string>() };
    cur.n++;
    if (w.completedAt! > cur.last) cur.last = w.completedAt!;
    findingKinds(e).forEach((k) => cur.kinds.add(k));
    bySlip.set(e.slipId, cur);
  }
  const repeat = [...bySlip.entries()].filter(([, v]) => v.n >= 2).sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last)).slice(0, 8);

  // follow-up on findings
  const followTasks = entries.map(({ e }) => byId(state.tasks, e.taskId)).filter((x): x is NonNullable<typeof x> => !!x);
  const doneTasks = followTasks.filter((x) => x.status === "Done" && x.completedAt);
  const avgFix = doneTasks.length ? doneTasks.reduce((a, x) => a + Math.max(0, (new Date(x.completedAt!).getTime() - new Date(x.createdAt).getTime()) / 86400000), 0) / doneTasks.length : null;
  const mins = walks.map(minutes).filter((m) => m <= 180).sort((a, b) => a - b);
  const median = mins.length ? mins[Math.floor(mins.length / 2)] : 0;

  // who walks
  const people = new Map<string, number>();
  for (const w of walks) people.set(w.staffId, (people.get(w.staffId) ?? 0) + 1);
  const peopleMax = Math.max(1, ...people.values());
  const peopleRows = [...people.entries()].sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ label: byId(state.staff, id)?.name.split(" ")[0] ?? "Former staff", value, max: peopleMax, text: String(value) }));

  return (
    <>
      <div className="filters">
        {PERIODS.map((p) => <button key={p.k} className={`pill ${days === p.k ? "active" : ""}`} onClick={() => setDays(p.k)}>Last {p.l}</button>)}
      </div>
      <div className="stat-strip">
        <div className="stat dark" style={{ cursor: "default" }}><div className="num">{walks.length}</div><div className="lbl">Walks</div><div className="hint">{(walks.length / weeks).toFixed(1)} a week</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{overall}%</div><div className="lbl">Of days on schedule</div><div className="hint">Every dock walked within {every} days</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{entries.length}</div><div className="lbl">Findings</div><div className="hint">{walks.length ? (entries.length / walks.length).toFixed(1) : 0} per walk</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{median ? fmtMin(median) : "—"}</div><div className="lbl">Typical walk</div></div>
      </div>

      <div className="grid-2">
        <div className="card card-pad">
          <h2 className="report-h">Walks per week</h2>
          <div className="vbars">
            {perWeek.map((n, i) => (
              <div className="vbar" key={weekStarts[i]} title={`Week of ${fmtDate(weekStarts[i])}: ${n} walk${n === 1 ? "" : "s"}`}>
                <div className="vbar-val">{n || ""}</div>
                <div className="vbar-col"><div style={{ height: `${(n / maxWeek) * 100}%` }} /></div>
                <div className="vbar-x">{i === perWeek.length - 1 ? "This" : parseISO(weekStarts[i]).toLocaleDateString("en-US", { month: "numeric", day: "numeric" })}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card card-pad">
          <h2 className="report-h">On schedule, by dock</h2>
          <HBars rows={onTime} />
          <p className="small muted" style={{ marginTop: 14 }}>Share of days the dock had been walked in the last {every} days. Change how often in Settings.</p>
        </div>
        <div className="card card-pad">
          <h2 className="report-h">What walks find</h2>
          {kindRows.length ? <HBars rows={kindRows} /> : <div className="empty-inline">No findings in this period.</div>}
        </div>
        <div className="card card-pad">
          <h2 className="report-h">Fixing what's found</h2>
          <div className="mini-stats">
            <div><div className="num">{followTasks.length}</div><div className="lbl">Tasks from findings</div></div>
            <div><div className="num">{followTasks.length ? `${Math.round((doneTasks.length / followTasks.length) * 100)}%` : "—"}</div><div className="lbl">Done</div></div>
            <div><div className="num">{avgFix === null ? "—" : avgFix.toFixed(1)}</div><div className="lbl">Days to fix</div></div>
          </div>
          {peopleRows.length > 0 && <><h2 className="report-h" style={{ marginTop: 22 }}>Who walks</h2><HBars rows={peopleRows} /></>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><h2><Repeat size={16} style={{ verticalAlign: -2, marginRight: 6 }} />Slips with repeat problems</h2></div>
        {repeat.length === 0 ? <div className="empty-inline" style={{ padding: "8px 24px 22px" }}>No slip had problems on more than one walk.</div> : (
          <div className="table-scroll">
            <table className="mini-table padded">
              <tbody>
                {repeat.map(([slipId, v]) => (
                  <tr key={slipId} onClick={() => open({ type: "slip", id: slipId })} style={{ cursor: "pointer" }}>
                    <td style={{ width: 90 }}><SlipChip slipId={slipId} /></td>
                    <td><div className="cell-main"><AlertTriangle size={13} style={{ verticalAlign: -2, marginRight: 6, color: "var(--status-lost)" }} />{[...v.kinds].join(", ")}</div><div className="cell-sub">Last seen {fmtDate(localDay(v.last))}</div></td>
                    <td className="right"><b>{v.n} walks</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
