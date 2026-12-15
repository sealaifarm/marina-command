import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, Check, ChevronLeft, ChevronRight, CircleDollarSign, Clock, Columns3, Download, List, MoreHorizontal, Pause, Play, Plus, Search, Send,
  Square, Trash2, Wrench,
} from "lucide-react";
import { useStore, uid } from "../data/store";
import type { Priority, Staff, TimeEntry, WOPart, WOStage, WOUpdate, WorkOrder } from "../data/types";
import { WO_STAGES } from "../data/types";
import { byId, fullName } from "../data/selectors";
import {
  billableHours, estimateTotal, fmtClock, fmtHours, stopAllTimers, hoursLogged, isOpenWO, partsTotal, STAGE_CLS, STAGE_MESSAGE, stageIndex, timerHours, woProgress,
} from "../lib/service";
import { addDays, fmtDate, fmtDateTime, nowISO, parseISO, relDay, timeAgo, toISODate, today } from "../lib/date";
import { canOpen } from "../lib/access";
import { isCloud } from "../lib/supabase";
import { notifyMember } from "../data/cloud";
import { useMarinas } from "../components/CloudGate";
import { useUI } from "../components/Layout";
import { Avatar, Confirm, Empty, Field, Modal, PageHead, Pill, PriorityPill, SlipChip, useClickOutside } from "../components/ui";
import { FilePreview } from "../components/details/DocumentDetails";
import { ISSUE_LABEL } from "../components/ReportIssue";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const firstName = (s?: Staff) => s?.name.split(" ")[0] ?? "Someone";

/* ---------- small shared pieces ---------- */

export function StagePill({ w }: { w: Pick<WorkOrder, "stage" | "onHold" | "approval"> }) {
  if (w.onHold && w.stage !== "Complete") return <Pill cls="sp-red">On hold</Pill>;
  if (w.approval.state === "waiting") return <Pill cls="sp-amber">Waiting on member</Pill>;
  return <Pill cls={STAGE_CLS[w.stage]}>{w.stage}</Pill>;
}

function ProgressBar({ w, thin }: { w: WorkOrder; thin?: boolean }) {
  const p = Math.round(woProgress(w) * 100);
  return <div className={`progress wo-progress ${thin ? "thin" : ""} ${w.stage === "Complete" ? "green" : ""} ${w.onHold ? "held" : ""}`} title={`${p}%`}><div style={{ width: `${Math.max(p, 3)}%` }} /></div>;
}

function Assignees({ ids }: { ids: string[] }) {
  const { state } = useStore();
  if (!ids.length) return <span className="faint" style={{ fontStyle: "italic" }}>Unassigned</span>;
  return (
    <div className="avatar-stack">
      {ids.slice(0, 3).map((id) => <Avatar key={id} name={byId(state.staff, id)?.name ?? "?"} size="sm" />)}
      {ids.length === 1 && <span style={{ marginLeft: 6 }}>{firstName(byId(state.staff, ids[0]))}</span>}
    </div>
  );
}

/** Running timers in the app: one per person per work order. */
function useTick(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => set((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, [active]);
}

/* ======================= WORK ORDERS ======================= */

type WOFilter = "open" | "mine" | "waiting" | "done" | "all";

export function WorkOrdersPage() {
  const { state } = useStore();
  const ui = useUI();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "board" ? "board" : "list";
  const [f, setF] = useState<WOFilter>("open");
  const [q, setQ] = useState("");
  const me = state.currentUserId;
  const all = state.workOrders;

  const match = (w: WorkOrder) => {
    if (!q.trim()) return true;
    const c = byId(state.customers, w.customerId);
    const b = byId(state.boats, w.boatId);
    return `${w.number} ${w.title} ${fullName(c)} ${b?.name ?? ""} ${w.slipId ?? ""}`.toLowerCase().includes(q.toLowerCase().trim());
  };
  const pass: Record<WOFilter, (w: WorkOrder) => boolean> = {
    open: isOpenWO,
    mine: (w) => isOpenWO(w) && w.assigneeIds.includes(me),
    waiting: (w) => isOpenWO(w) && (w.approval.state === "waiting" || !!w.onHold),
    done: (w) => !isOpenWO(w),
    all: () => true,
  };
  const rows = all.filter(pass[f]).filter(match).sort((a, b) => {
    if (f === "done") return (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
    const pr = (p: Priority) => (p === "High" ? 0 : p === "Normal" ? 1 : 2);
    return pr(a.priority) - pr(b.priority) || (a.dueBy ?? "9999").localeCompare(b.dueBy ?? "9999") || b.createdAt.localeCompare(a.createdAt);
  });

  const open = all.filter(isOpenWO);
  const stats = {
    requested: open.filter((w) => w.stage === "Requested").length,
    waiting: open.filter((w) => w.approval.state === "waiting").length,
    working: open.filter((w) => w.stage === "In progress").length,
    ready: open.filter((w) => w.stage === "Ready").length,
  };
  const t = today();

  return (
    <>
      <PageHead title="Work Orders" sub={`${open.length} open`}
        actions={
          <div className="seg">
            <button className={view === "list" ? "on" : ""} onClick={() => setParams({}, { replace: true })}><List />List</button>
            <button className={view === "board" ? "on" : ""} onClick={() => setParams({ view: "board" }, { replace: true })}><Columns3 />Board</button>
          </div>
        } />
      <div className="stat-strip">
        <button className="stat blue" onClick={() => setF("open")}><div className="num">{stats.requested}</div><div className="lbl">New requests</div></button>
        <button className="stat amber" onClick={() => setF("waiting")}><div className="num">{stats.waiting}</div><div className="lbl">Waiting on member</div></button>
        <button className="stat dark" onClick={() => setF("open")}><div className="num">{stats.working}</div><div className="lbl">In progress</div></button>
        <button className="stat green" onClick={() => setF("open")}><div className="num">{stats.ready}</div><div className="lbl">Ready for pickup</div></button>
      </div>
      <div className="filters">
        {([["open", "Open"], ["mine", "Mine"], ["waiting", "Waiting or on hold"], ["done", "Done"], ["all", "All"]] as [WOFilter, string][]).map(([k, l]) => (
          <button key={k} className={`pill ${f === k ? "active" : ""}`} onClick={() => setF(k)}>{l} <span className="count">{all.filter(pass[k]).length}</span></button>
        ))}
        <span className="spacer" />
        <div className="search-wrap" style={{ maxWidth: 260 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Number, boat, member or slip" /></div>
      </div>

      {view === "board" ? (
        <div className="wo-board">
          {WO_STAGES.filter((s) => f === "done" || f === "all" || s !== "Complete").map((s) => {
            const col = rows.filter((w) => w.stage === s);
            return (
              <div key={s} className="wo-col">
                <div className="wo-col-head"><span className={`dot ${STAGE_CLS[s]}`} />{s}<span className="count-chip">{col.length}</span></div>
                {col.map((w) => {
                  const b = byId(state.boats, w.boatId);
                  return (
                    <button key={w.id} className="wo-card" onClick={() => nav(`/service/${w.id}`)}>
                      <div className="wo-card-top"><span className="wo-num">{w.number}</span>{w.priority === "High" && <PriorityPill p="High" />}</div>
                      <div className="wo-card-title">{w.title}</div>
                      <div className="cell-sub">{[b?.name, w.slipId].filter(Boolean).join(" · ") || "Marina work"}</div>
                      <ProgressBar w={w} thin />
                      <div className="wo-card-foot">
                        {(w.onHold || w.approval.state === "waiting") ? <StagePill w={w} /> : <Assignees ids={w.assigneeIds} />}
                        {w.dueBy && isOpenWO(w) && <span className={`small ${w.dueBy < t ? "red-text" : "muted"}`}>{relDay(w.dueBy)}</span>}
                      </div>
                    </button>
                  );
                })}
                {!col.length && <div className="wo-col-empty">Nothing here</div>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table style={{ minWidth: 860 }}>
              <thead><tr><th>Work order</th><th>Boat</th><th style={{ width: 200 }}>Progress</th><th className="hide-sm">Assigned</th><th className="hide-sm">Due</th></tr></thead>
              <tbody>
                {rows.map((w) => {
                  const b = byId(state.boats, w.boatId);
                  const c = byId(state.customers, w.customerId);
                  const late = isOpenWO(w) && w.dueBy && w.dueBy < t;
                  return (
                    <tr key={w.id} onClick={() => nav(`/service/${w.id}`)}>
                      <td><div className="cell-main">{w.title}</div><div className="cell-sub">{w.number}{w.priority === "High" ? " · High priority" : ""}</div></td>
                      <td>{b ? <><div className="cell-main">{b.name}</div><div className="cell-sub">{fullName(c)}{w.slipId ? ` · ${w.slipId}` : ""}</div></> : <span className="faint">Marina work</span>}</td>
                      <td><div className="row" style={{ gap: 8, marginBottom: 6 }}><StagePill w={w} /></div><ProgressBar w={w} thin /></td>
                      <td className="hide-sm"><Assignees ids={w.assigneeIds} /></td>
                      <td className="hide-sm">{w.stage === "Complete" ? <span className="muted">Done {w.completedAt ? relDay(toISODate(new Date(w.completedAt))).toLowerCase() : ""}</span> : w.dueBy ? <Pill cls={late ? "sp-red" : w.dueBy === t ? "sp-amber" : "sp-gray"}>{relDay(w.dueBy)}</Pill> : <span className="faint">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <Empty icon={<Wrench />} text={all.length ? "No work orders here." : "No work orders yet."} action={!all.length ? <button className="btn primary" onClick={() => ui.newWorkOrder()}><Plus />New work order</button> : undefined} />}
        </div>
      )}
    </>
  );
}

/* ======================= ONE WORK ORDER ======================= */

const NEXT_ACTION: Record<WOStage, { to: WOStage; label: string } | null> = {
  Requested: { to: "Approved", label: "Approve work" },
  Approved: { to: "Scheduled", label: "Schedule" },
  Scheduled: { to: "In progress", label: "Start work" },
  "In progress": { to: "Ready", label: "Mark ready" },
  Ready: { to: "Complete", label: "Close work order" },
  Complete: null,
};

export function WorkOrderPage() {
  const { id = "" } = useParams();
  const { state, update, remove, log, toast, open } = useStore();
  const { currentId } = useMarinas();
  const nav = useNavigate();
  const w = byId(state.workOrders, id);
  const me = state.currentUserId;
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState<null | "hold" | "schedule" | "estimate" | "delete" | "details" | "time">(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useClickOutside(menuRef, () => setMenu(false), menu);
  useTick(!!w?.timers.length);

  if (!w) return <div className="card"><Empty icon={<Wrench />} text="This work order no longer exists." action={<Link className="btn" to="/service">Back to work orders</Link>} /></div>;

  const c = byId(state.customers, w.customerId);
  const b = byId(state.boats, w.boatId);
  const report = byId(state.reports, w.reportId);
  const est = estimateTotal(w);
  const logged = hoursLogged(w);
  const myTimer = w.timers.find((t) => t.staffId === me);

  /** save a change, with an entry on the timeline (shared ones go to the member) */
  const change = (patch: Partial<WorkOrder>, u?: Omit<WOUpdate, "id" | "at" | "by">) => {
    const upd: WOUpdate | null = u ? { id: uid("wu"), at: nowISO(), by: me, ...u } : null;
    update("workOrders", w.id, { ...patch, ...(upd ? { updates: [...w.updates, upd] } : {}) });
    if (upd?.shared && w.customerId) {
      if (isCloud && currentId) void notifyMember(currentId, w.id, upd.id);
    }
    return upd;
  };

  const setStage = (to: WOStage, text?: string) => {
    const patch: Partial<WorkOrder> = { stage: to, completedAt: to === "Complete" ? nowISO() : null };
    if (to === "In progress" && !w.assigneeIds.length) patch.assigneeIds = [me];
    if (to === "Approved" && w.approval.state === "waiting") patch.approval = { state: "approved", at: nowISO(), note: "Approved by staff", by: me };
    if (to === "Complete" || to === "Ready") Object.assign(patch, { onHold: null }, w.timers.length ? stopAllTimers(w, () => uid("te")) : {});
    change(patch, { kind: "stage", stage: to, text: text?.trim() || STAGE_MESSAGE[to], shared: true });
    if (to === "Complete" && report && report.status !== "Resolved") update("reports", report.id, { status: "Resolved" });
    log(`${w.number} moved to ${to}`, { customerId: w.customerId ?? undefined, boatId: w.boatId ?? undefined });
    toast(c && to !== "Complete" ? `Moved to ${to}. ${c.firstName} can see it in the app.` : `Moved to ${to}`);
  };

  const stopTimer = (staffId: string) => {
    const t = w.timers.find((x) => x.staffId === staffId);
    if (!t) return;
    const hours = Math.max(0.1, Math.round(timerHours(t.startedAt) * 10) / 10);
    const entry: TimeEntry = { id: uid("te"), staffId, date: toISODate(new Date(t.startedAt)), hours, note: "", billable: !!w.customerId };
    update("workOrders", w.id, { timers: w.timers.filter((x) => x !== t), time: [...w.time, entry] });
    toast(`${fmtHours(hours)} added`);
  };
  const startTimer = () => {
    const patch: Partial<WorkOrder> = { timers: [...w.timers, { staffId: me, startedAt: nowISO() }] };
    if (!w.assigneeIds.includes(me)) patch.assigneeIds = [...w.assigneeIds, me];
    if (w.stage === "Approved" || w.stage === "Scheduled") {
      change({ ...patch, stage: "In progress" }, { kind: "stage", stage: "In progress", text: STAGE_MESSAGE["In progress"], shared: true });
    } else update("workOrders", w.id, patch);
  };

  const next = NEXT_ACTION[w.stage];
  const waiting = w.approval.state === "waiting";

  return (
    <div className="wo-page">
      <Link to="/service" className="back-link"><ArrowLeft />Work Orders</Link>
      <div className="wo-head">
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">{w.number}{w.source === "member" ? " · Requested in the app" : w.source === "report" ? " · From a report" : ""}</div>
          <h1>{w.title}</h1>
          <div className="wo-sub">
            <StagePill w={w} />
            {w.priority !== "Normal" && <PriorityPill p={w.priority} />}
            {b ? <button className="link" onClick={() => open({ type: "boat", id: b.id })}>{b.name}</button> : <span className="muted">Marina work</span>}
            {c && <button className="link" onClick={() => open({ type: "customer", id: c.id })}>{fullName(c)}</button>}
            {w.slipId && <SlipChip slipId={w.slipId} />}
          </div>
        </div>
        <div className="wo-actions">
          {w.stage !== "Complete" && (myTimer
            ? <button className="btn timer-on" onClick={() => stopTimer(me)}><Square />Stop · {fmtClock(timerHours(myTimer.startedAt))}</button>
            : w.stage !== "Requested" && w.stage !== "Ready" && <button className="btn" onClick={startTimer}><Play />Start timer</button>)}
          {next && !w.onHold && !(waiting && next.to === "Approved") && (
            <button className="btn primary" onClick={() => (next.to === "Scheduled" ? setModal("schedule") : setStage(next.to))}><Check />{next.label}</button>
          )}
          {w.onHold && w.stage !== "Complete" && <button className="btn primary" onClick={() => change({ onHold: null }, { kind: "hold", text: "Work has resumed.", shared: true })}><Play />Resume</button>}
          {w.stage === "Complete" && <button className="btn" onClick={() => setStage("Ready", "Work order reopened.")}>Reopen</button>}
          <div className="menu-wrap" ref={menuRef}>
            <button className="icon-btn" aria-label="More" onClick={() => setMenu((m) => !m)}><MoreHorizontal /></button>
            {menu && (
              <div className="menu" style={{ right: 0, left: "auto", minWidth: 220 }} onClick={() => setMenu(false)}>
                <button className="menu-item" onClick={() => setModal("details")}><Wrench />Edit details</button>
                {w.stage !== "Complete" && !w.onHold && <button className="menu-item" onClick={() => setModal("hold")}><Pause />Put on hold</button>}
                {w.stage !== "Requested" && w.stage !== "Complete" && <button className="menu-item" onClick={() => setStage(WO_STAGES[stageIndex(w.stage) - 1])}><ChevronLeft />Back to {WO_STAGES[stageIndex(w.stage) - 1]}</button>}
                <button className="menu-item danger" onClick={() => setModal("delete")}><Trash2 />Delete work order</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card card-pad wo-stepper-card">
        <div className="wo-stepper">
          {WO_STAGES.map((s, i) => {
            const cur = stageIndex(w.stage);
            return (
              <button key={s} className={`wo-step ${i < cur || w.stage === "Complete" ? "done" : ""} ${i === cur && w.stage !== "Complete" ? "current" : ""}`} onClick={() => s !== w.stage && (s === "Scheduled" ? setModal("schedule") : setStage(s))} title={`Move to ${s}`}>
                <span className="wo-dot">{i < cur || w.stage === "Complete" ? <Check /> : i + 1}</span>
                <span className="wo-step-l">{s}</span>
              </button>
            );
          })}
        </div>
        <ProgressBar w={w} />
        {w.onHold && w.stage !== "Complete" && <div className="alert red" style={{ margin: "16px 0 0" }}><Pause /><div><b>On hold:</b> {w.onHold}</div></div>}
        {waiting && w.quote && (
          <div className="alert amber" style={{ margin: "16px 0 0" }}>
            <CircleDollarSign />
            <div className="grow">Waiting for {c?.firstName ?? "the member"} to approve the {money(w.quote.total)} estimate. Sent {timeAgo(w.quote.sentAt).toLowerCase()}.</div>
            <button className="btn sm" onClick={() => change({ approval: { state: "approved", at: nowISO(), note: "Approved by phone", by: me }, stage: "Approved" }, { kind: "approval", stage: "Approved", text: "Estimate approved by phone.", shared: true })}>Approved by phone</button>
          </div>
        )}
        {w.approval.state === "declined" && <div className="alert red" style={{ margin: "16px 0 0" }}><div><b>{c?.firstName ?? "The member"} declined the estimate.</b>{w.approval.note ? ` “${w.approval.note}”` : ""}</div></div>}
      </div>

      <div className="wo-grid">
        <div className="wo-main">
          {(w.description || w.photo || report) && (
            <div className="card card-pad">
              <h3 className="card-h3">The work</h3>
              {w.description && <p className="wo-desc">{w.description}</p>}
              {report && <div className="small muted" style={{ marginTop: 6 }}>From a {ISSUE_LABEL[report.category].toLowerCase()} report by {report.reporterName}, {timeAgo(report.createdAt).toLowerCase()}. <button className="link" onClick={() => open({ type: "report", id: report.id })}>Open report</button></div>}
              {w.photo && <div style={{ marginTop: 14, maxWidth: 360 }}><FilePreview path={w.photo} mime="image/jpeg" height={240} /></div>}
            </div>
          )}

          <Checklist w={w} />
          <PartsAndEstimate w={w} onSend={() => setModal("estimate")} />
          <TimeCard w={w} onAdd={() => setModal("time")} onStop={stopTimer} />
        </div>

        <div className="wo-side">
          <div className="card card-pad">
            <h3 className="card-h3">Details <button className="link" onClick={() => setModal("details")}>Edit</button></h3>
            <div className="wo-facts">
              <div><span>Assigned</span><b><Assignees ids={w.assigneeIds} /></b></div>
              <div><span>Scheduled</span><b>{w.scheduledFor ? fmtDate(w.scheduledFor, { weekday: true }) : "—"}</b></div>
              <div><span>Due by</span><b>{w.dueBy ? fmtDate(w.dueBy, { weekday: true }) : "—"}</b></div>
              <div><span>Estimate</span><b>{est ? money(est) : "—"}</b></div>
              <div><span>Hours</span><b>{fmtHours(logged)}{w.estimateHours ? ` of ${fmtHours(w.estimateHours)}` : ""}</b></div>
              <div><span>Opened</span><b>{fmtDate(toISODate(new Date(w.createdAt)), { year: true })}</b></div>
            </div>
            {w.notes ? <div className="wo-notes"><span>Staff notes</span>{w.notes}</div> : null}
          </div>
          <Timeline w={w} onPost={(text, shared) => change({}, { kind: "note", text, shared })} />
        </div>
      </div>

      {modal === "hold" && <HoldModal onClose={() => setModal(null)} onSave={(why) => change({ onHold: why }, { kind: "hold", text: `On hold: ${why}`, shared: true })} />}
      {modal === "schedule" && <ScheduleModal w={w} onClose={() => setModal(null)} onSave={(date, assignees) => { change({ scheduledFor: date, assigneeIds: assignees, stage: "Scheduled", completedAt: null }, { kind: "stage", stage: "Scheduled", text: `Scheduled for ${fmtDate(date, { weekday: true })}.`, shared: true }); toast("Scheduled"); }} />}
      {modal === "estimate" && <EstimateModal w={w} onClose={() => setModal(null)} onSend={(note) => {
        const total = estimateTotal(w);
        change({ quote: { hours: w.estimateHours ?? 0, laborRate: w.laborRate, parts: partsTotal(w), total, sentAt: nowISO(), note }, approval: { state: "waiting", at: null, note: "" } },
          { kind: "estimate", text: `Estimate sent: ${money(total)}${note ? `. ${note}` : ""}`, shared: true });
        toast(c ? `Estimate sent to ${c.firstName}` : "Estimate saved");
      }} />}
      {modal === "details" && <DetailsModal w={w} onClose={() => setModal(null)} />}
      {modal === "time" && <TimeModal w={w} onClose={() => setModal(null)} />}
      {modal === "delete" && (
        <Confirm title={`Delete ${w.number}?`} danger confirmLabel="Delete" onClose={() => setModal(null)}
          text={c ? `${c.firstName} won't see it in the app anymore. Logged hours on it are removed too.` : "Logged hours on it are removed too."}
          onConfirm={() => { remove("workOrders", w.id); if (report) update("reports", report.id, { workOrderId: null }); toast(`${w.number} deleted`); nav("/service"); }} />
      )}
    </div>
  );
}

/* ---------- checklist ---------- */
function Checklist({ w }: { w: WorkOrder }) {
  const { update } = useStore();
  const [text, setText] = useState("");
  const done = w.checklist.filter((x) => x.done).length;
  const add = () => {
    if (!text.trim()) return;
    update("workOrders", w.id, { checklist: [...w.checklist, { id: uid("wc"), text: text.trim(), done: false }] });
    setText("");
  };
  return (
    <div className="card card-pad">
      <h3 className="card-h3">Checklist {w.checklist.length > 0 && <span className="muted small">{done} of {w.checklist.length} done</span>}</h3>
      <div className="wo-checks">
        {w.checklist.map((x) => (
          <div key={x.id} className={`wo-check ${x.done ? "done" : ""}`}>
            <button className="check-box" aria-label={x.done ? "Mark not done" : "Mark done"} onClick={() => update("workOrders", w.id, { checklist: w.checklist.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)) })}>{x.done && <Check />}</button>
            <span className="grow">{x.text}</span>
            <button className="icon-btn plain sm-x" aria-label="Remove step" onClick={() => update("workOrders", w.id, { checklist: w.checklist.filter((y) => y.id !== x.id) })}><Trash2 /></button>
          </div>
        ))}
      </div>
      <form className="wo-add-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a step" />
        <button className="btn" type="submit" disabled={!text.trim()}><Plus />Add</button>
      </form>
    </div>
  );
}

/* ---------- parts and estimate ---------- */
function PartsAndEstimate({ w, onSend }: { w: WorkOrder; onSend: () => void }) {
  const { state, update } = useStore();
  const [part, setPart] = useState<{ name: string; qty: string; price: string }>({ name: "", qty: "1", price: "" });
  const [hours, setHours] = useState(w.estimateHours != null ? String(w.estimateHours) : "");
  useEffect(() => setHours(w.estimateHours != null ? String(w.estimateHours) : ""), [w.estimateHours]);
  const c = byId(state.customers, w.customerId);
  const addPart = () => {
    if (!part.name.trim()) return;
    const p: WOPart = { id: uid("wp"), name: part.name.trim(), qty: Math.max(1, Number(part.qty) || 1), unitPrice: Math.max(0, Number(part.price) || 0) };
    update("workOrders", w.id, { parts: [...w.parts, p] });
    setPart({ name: "", qty: "1", price: "" });
  };
  const saveHours = () => {
    const h = hours.trim() === "" ? null : Math.max(0, Number(hours) || 0);
    if (h !== w.estimateHours) update("workOrders", w.id, { estimateHours: h });
  };
  const total = estimateTotal(w);
  const changed = w.quote && Math.abs(w.quote.total - total) > 0.009;
  return (
    <div className="card card-pad">
      <h3 className="card-h3">Parts and estimate</h3>
      {w.parts.length > 0 && (
        <table className="mini-table">
          <thead><tr><th>Part</th><th className="right">Qty</th><th className="right">Each</th><th className="right">Total</th><th /></tr></thead>
          <tbody>
            {w.parts.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td className="right">{p.qty}</td><td className="right">{money(p.unitPrice)}</td><td className="right">{money(p.qty * p.unitPrice)}</td>
                <td className="right"><button className="icon-btn plain sm-x" aria-label="Remove part" onClick={() => update("workOrders", w.id, { parts: w.parts.filter((x) => x.id !== p.id) })}><Trash2 /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form className="wo-add-row parts" onSubmit={(e) => { e.preventDefault(); addPart(); }}>
        <input value={part.name} onChange={(e) => setPart({ ...part, name: e.target.value })} placeholder="Add a part" />
        <input value={part.qty} onChange={(e) => setPart({ ...part, qty: e.target.value })} inputMode="numeric" aria-label="Quantity" className="qty" />
        <div className="unit price"><input value={part.price} onChange={(e) => setPart({ ...part, price: e.target.value })} inputMode="decimal" placeholder="Price" aria-label="Price each" /><span>$</span></div>
        <button className="btn" type="submit" disabled={!part.name.trim()}><Plus />Add</button>
      </form>
      <div className="wo-estimate">
        <label>Labor
          <div className="unit"><input value={hours} onChange={(e) => setHours(e.target.value)} onBlur={saveHours} inputMode="decimal" placeholder="0" /><span>h</span></div>
          <span className="muted small">at {money(w.laborRate)}/h</span>
        </label>
        <div className="wo-est-lines">
          <div><span>Labor</span><b>{money((w.estimateHours ?? 0) * w.laborRate)}</b></div>
          <div><span>Parts</span><b>{money(partsTotal(w))}</b></div>
          <div className="total"><span>Estimate</span><b>{money(total)}</b></div>
        </div>
      </div>
      {w.customerId && w.stage !== "Complete" && (
        <div className="wo-est-foot">
          <span className="small muted">{w.quote ? `${money(w.quote.total)} sent ${timeAgo(w.quote.sentAt).toLowerCase()}${w.approval.state === "approved" ? ", approved" : w.approval.state === "declined" ? ", declined" : ""}.${changed ? " The estimate has changed since." : ""}` : `Send it to ${c?.firstName ?? "the member"} to approve in the app.`}</span>
          <button className="btn" disabled={!total} onClick={onSend}><Send />{w.quote ? "Send again" : "Send estimate"}</button>
        </div>
      )}
    </div>
  );
}

/* ---------- time ---------- */
function TimeCard({ w, onAdd, onStop }: { w: WorkOrder; onAdd: () => void; onStop: (staffId: string) => void }) {
  const { state, update } = useStore();
  const logged = hoursLogged(w);
  const over = w.estimateHours ? logged > w.estimateHours : false;
  return (
    <div className="card card-pad">
      <h3 className="card-h3">Time <button className="link" onClick={onAdd}>Add time</button></h3>
      {w.timers.map((t) => (
        <div key={t.staffId} className="wo-timer">
          <span className="live-dot" /><b>{firstName(byId(state.staff, t.staffId))}</b> is working on it · {fmtClock(timerHours(t.startedAt))} so far
          {t.staffId !== state.currentUserId && <button className="btn sm ghost push" onClick={() => onStop(t.staffId)}>Stop</button>}
        </div>
      ))}
      {w.time.length === 0 && !w.timers.length ? <div className="empty-inline" style={{ paddingTop: 0 }}>No time logged yet. Use Start timer, or add hours by hand.</div> : (
        <table className="mini-table">
          <tbody>
            {[...w.time].sort((a, b) => b.date.localeCompare(a.date)).map((t) => (
              <tr key={t.id}>
                <td style={{ width: 110 }}>{fmtDate(t.date)}</td>
                <td><div className="cell-person"><Avatar name={byId(state.staff, t.staffId)?.name ?? "?"} size="sm" />{firstName(byId(state.staff, t.staffId))}</div></td>
                <td className="muted">{t.note}{!t.billable && <span className="tag" style={{ marginLeft: 6 }}>Not billed</span>}</td>
                <td className="right"><b>{fmtHours(t.hours)}</b></td>
                <td className="right"><button className="icon-btn plain sm-x" aria-label="Remove time" onClick={() => update("workOrders", w.id, { time: w.time.filter((x) => x.id !== t.id) })}><Trash2 /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {w.time.length > 0 && (
        <div className="wo-time-total">
          <span>{fmtHours(logged)} logged{billableHours(w) !== logged ? ` · ${fmtHours(billableHours(w))} billable` : ""}</span>
          {w.estimateHours ? <span className={over ? "red-text" : "muted"}>{over ? `${fmtHours(logged - w.estimateHours)} over the estimate` : `${fmtHours(w.estimateHours - logged)} left on the estimate`}</span> : null}
        </div>
      )}
    </div>
  );
}

/* ---------- timeline ---------- */
function Timeline({ w, onPost }: { w: WorkOrder; onPost: (text: string, shared: boolean) => void }) {
  const { state } = useStore();
  const c = byId(state.customers, w.customerId);
  const [text, setText] = useState("");
  const [shared, setShared] = useState(!!c);
  const post = () => {
    if (!text.trim()) return;
    onPost(text.trim(), shared && !!c);
    setText("");
  };
  return (
    <div className="card card-pad">
      <h3 className="card-h3">Updates</h3>
      <div className="wo-compose">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder={c && shared ? `Write an update for ${c.firstName}` : "Write a note for the team"} />
        <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
          {c ? (
            <div className="seg sm-seg">
              <button className={shared ? "on" : ""} onClick={() => setShared(true)}>To {c.firstName}</button>
              <button className={!shared ? "on" : ""} onClick={() => setShared(false)}>Staff only</button>
            </div>
          ) : <span />}
          <button className="btn sm primary" disabled={!text.trim()} onClick={post}><Send />Post</button>
        </div>
      </div>
      <div className="wo-timeline">
        {[...w.updates].reverse().map((u) => (
          <div key={u.id} className={`wo-upd ${u.shared ? "" : "internal"}`}>
            <span className={`wo-upd-dot ${u.stage ? STAGE_CLS[u.stage] : u.kind === "approval" ? "sp-green" : u.kind === "hold" ? "sp-red" : "sp-gray"}`} />
            <div className="grow">
              <div className="wo-upd-text">{u.text}</div>
              <div className="small muted">{u.byMember ? c?.firstName ?? "Member" : u.by ? firstName(byId(state.staff, u.by)) : "Marina"} · {fmtDateTime(u.at)}{!u.shared ? " · Staff only" : c && !u.byMember ? ` · ${c.firstName} can see this` : ""}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- modals ---------- */
function HoldModal({ onClose, onSave }: { onClose: () => void; onSave: (why: string) => void }) {
  const [why, setWhy] = useState("");
  const reasons = ["Waiting on parts", "Waiting on weather", "Waiting for the member", "Boat not available"];
  return (
    <Modal title="Put on hold" onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!why.trim()} onClick={() => { onSave(why.trim()); onClose(); }}><Pause />Put on hold</button></>}>
      <div style={{ paddingBottom: 18 }}>
        <Field label="Why is it on hold?" hint="The member sees this."><input autoFocus value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
        <div className="choice-row" style={{ marginTop: 10 }}>{reasons.map((r) => <button key={r} type="button" className="pill sm-pill" onClick={() => setWhy(r)}>{r}</button>)}</div>
      </div>
    </Modal>
  );
}

function ScheduleModal({ w, onClose, onSave }: { w: WorkOrder; onClose: () => void; onSave: (date: string, assignees: string[]) => void }) {
  const { state } = useStore();
  const [date, setDate] = useState(w.scheduledFor ?? addDays(today(), 1));
  const [who, setWho] = useState<string[]>(w.assigneeIds);
  const staff = state.staff.filter((s) => s.active);
  return (
    <Modal title="Schedule the work" onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!date} onClick={() => { onSave(date, who); onClose(); }}><Check />Schedule</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        <Field label="Day" span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Who's doing it" span>
          <div className="choice-row">{staff.map((s) => <button key={s.id} type="button" className={`pill ${who.includes(s.id) ? "active" : ""}`} onClick={() => setWho(who.includes(s.id) ? who.filter((x) => x !== s.id) : [...who, s.id])}>{s.name}</button>)}</div>
        </Field>
      </div>
    </Modal>
  );
}

function EstimateModal({ w, onClose, onSend }: { w: WorkOrder; onClose: () => void; onSend: (note: string) => void }) {
  const { state } = useStore();
  const c = byId(state.customers, w.customerId);
  const [note, setNote] = useState("");
  return (
    <Modal title={`Send the estimate to ${c?.firstName ?? "the member"}`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => { onSend(note.trim()); onClose(); }}><Send />Send {money(estimateTotal(w))}</button></>}>
      <div style={{ paddingBottom: 18 }}>
        <div className="wo-est-lines boxed">
          <div><span>Labor · {fmtHours(w.estimateHours ?? 0)} at {money(w.laborRate)}/h</span><b>{money((w.estimateHours ?? 0) * w.laborRate)}</b></div>
          {w.parts.map((p) => <div key={p.id}><span>{p.name}{p.qty > 1 ? ` × ${p.qty}` : ""}</span><b>{money(p.qty * p.unitPrice)}</b></div>)}
          <div className="total"><span>Total</span><b>{money(estimateTotal(w))}</b></div>
        </div>
        <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Price includes haul-out on Tuesday" /></Field>
        <p className="small muted" style={{ marginTop: 10 }}>{c?.firstName ?? "They"} can approve or decline it in the member app. You can also mark it approved if they say yes on the phone.</p>
      </div>
    </Modal>
  );
}

function DetailsModal({ w, onClose }: { w: WorkOrder; onClose: () => void }) {
  const { state, update } = useStore();
  const [v, setV] = useState({ title: w.title, description: w.description, notes: w.notes ?? "", priority: w.priority, dueBy: w.dueBy ?? "", scheduledFor: w.scheduledFor ?? "", assigneeIds: w.assigneeIds, laborRate: String(w.laborRate) });
  const staff = state.staff.filter((s) => s.active || w.assigneeIds.includes(s.id));
  return (
    <Modal title={`Edit ${w.number}`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!v.title.trim()} onClick={() => {
        update("workOrders", w.id, { title: v.title.trim(), description: v.description.trim(), notes: v.notes.trim(), priority: v.priority, dueBy: v.dueBy || null, scheduledFor: v.scheduledFor || null, assigneeIds: v.assigneeIds, laborRate: Math.max(0, Number(v.laborRate) || 0) });
        onClose();
      }}>Save</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        <Field label="What needs doing" span><input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label="Details" span hint={w.customerId ? "The member can read this." : undefined}><textarea value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} rows={3} /></Field>
        <Field label="Assigned" span>
          <div className="choice-row">{staff.map((s) => <button key={s.id} type="button" className={`pill ${v.assigneeIds.includes(s.id) ? "active" : ""}`} onClick={() => setV({ ...v, assigneeIds: v.assigneeIds.includes(s.id) ? v.assigneeIds.filter((x) => x !== s.id) : [...v.assigneeIds, s.id] })}>{s.name}</button>)}</div>
        </Field>
        <Field label="Scheduled"><input type="date" value={v.scheduledFor} onChange={(e) => setV({ ...v, scheduledFor: e.target.value })} /></Field>
        <Field label="Due by"><input type="date" value={v.dueBy} onChange={(e) => setV({ ...v, dueBy: e.target.value })} /></Field>
        <Field label="Priority"><div className="seg fill">{(["High", "Normal", "Low"] as Priority[]).map((p) => <button key={p} className={v.priority === p ? "on" : ""} onClick={() => setV({ ...v, priority: p })}>{p}</button>)}</div></Field>
        <Field label="Labor rate"><div className="unit"><input value={v.laborRate} onChange={(e) => setV({ ...v, laborRate: e.target.value })} inputMode="decimal" /><span>$/h</span></div></Field>
        <Field label="Staff notes" span hint="Only staff see these."><textarea value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} rows={2} /></Field>
      </div>
    </Modal>
  );
}

function TimeModal({ w, onClose, staffId }: { w: WorkOrder | null; onClose: () => void; staffId?: string }) {
  const { state, update, toast } = useStore();
  const open = state.workOrders.filter((x) => isOpenWO(x) || x.id === w?.id);
  const [woId, setWoId] = useState(w?.id ?? "");
  const [who, setWho] = useState(staffId ?? state.currentUserId);
  const [date, setDate] = useState(today());
  const [hours, setHours] = useState("");
  const [note, setNote] = useState("");
  const target = byId(state.workOrders, woId);
  const [billable, setBillable] = useState(!!w?.customerId);
  useEffect(() => { if (target) setBillable(!!target.customerId); }, [woId]); // eslint-disable-line react-hooks/exhaustive-deps
  const h = Math.round((Number(hours) || 0) * 4) / 4;
  return (
    <Modal title="Add time" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!target || h <= 0} onClick={() => {
        if (!target) return;
        update("workOrders", target.id, { time: [...target.time, { id: uid("te"), staffId: who, date, hours: h, note: note.trim(), billable }] });
        toast(`${fmtHours(h)} added to ${target.number}`);
        onClose();
      }}><Clock />Add {h > 0 ? fmtHours(h) : "time"}</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        {!w && (
          <Field label="Work order" span>
            <select value={woId} onChange={(e) => setWoId(e.target.value)} autoFocus>
              <option value="">Choose…</option>
              {open.map((x) => <option key={x.id} value={x.id}>{x.number} · {x.title}</option>)}
            </select>
          </Field>
        )}
        <Field label="Who">
          <select value={who} onChange={(e) => setWho(e.target.value)}>{state.staff.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </Field>
        <Field label="Day"><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Hours"><div className="unit"><input autoFocus={!!w} value={hours} onChange={(e) => setHours(e.target.value)} inputMode="decimal" placeholder="1.5" /><span>h</span></div></Field>
        <Field label="Bill the member">
          <div className="seg fill"><button className={billable ? "on" : ""} onClick={() => setBillable(true)}>Yes</button><button className={!billable ? "on" : ""} onClick={() => setBillable(false)}>No</button></div>
        </Field>
        <Field label="What was done (optional)" span><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

/* ======================= HOURS ======================= */

function weekStart(iso: string) {
  const d = parseISO(iso);
  const back = (d.getDay() + 6) % 7; // Monday
  return addDays(iso, -back);
}

export function HoursPage() {
  const { state } = useStore();
  const nav = useNavigate();
  const [week, setWeek] = useState(() => weekStart(today()));
  const [adding, setAdding] = useState(false);
  useTick(state.workOrders.some((w) => w.timers.length));
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const end = days[6];
  const t = today();

  const entries = useMemo(() => state.workOrders.flatMap((w) => w.time.filter((e) => e.date >= week && e.date <= end).map((e) => ({ e, w }))), [state.workOrders, week, end]);
  const running = state.workOrders.flatMap((w) => w.timers.map((tm) => ({ tm, w })));
  const people = state.staff.filter((s) => s.active || entries.some((x) => x.e.staffId === s.id));
  const cell = (sid: string, d: string) => entries.filter((x) => x.e.staffId === sid && x.e.date === d).reduce((a, x) => a + x.e.hours, 0);
  const total = entries.reduce((a, x) => a + x.e.hours, 0);
  const billable = entries.filter((x) => x.e.billable).reduce((a, x) => a + x.e.hours, 0);
  const value = entries.filter((x) => x.e.billable).reduce((a, x) => a + x.e.hours * x.w.laborRate, 0);

  const csv = () => {
    const rows = [["Date", "Person", "Work order", "Title", "Hours", "Billable", "Note"], ...entries.sort((a, b) => a.e.date.localeCompare(b.e.date)).map(({ e, w }) => [e.date, byId(state.staff, e.staffId)?.name ?? "", w.number, w.title, String(e.hours), e.billable ? "Yes" : "No", e.note])];
    const blob = new Blob([rows.map((r) => r.map((x) => `"${x.replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `hours-${week}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PageHead title="Hours" actions={<><button className="btn" onClick={csv} disabled={!entries.length}><Download />Download</button><button className="btn primary" onClick={() => setAdding(true)}><Plus />Add time</button></>} />
      <div className="filters">
        <div className="week-nav">
          <button className="icon-btn" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft /></button>
          <b>{fmtDate(week)} to {fmtDate(end, { year: true })}</b>
          <button className="icon-btn" aria-label="Next week" disabled={addDays(week, 7) > t} onClick={() => setWeek(addDays(week, 7))}><ChevronRight /></button>
          {week !== weekStart(t) && <button className="btn sm ghost" onClick={() => setWeek(weekStart(t))}>This week</button>}
        </div>
      </div>

      {running.length > 0 && (
        <div className="card card-pad" style={{ marginBottom: 16 }}>
          {running.map(({ tm, w }) => (
            <div key={`${w.id}${tm.staffId}`} className="wo-timer" style={{ cursor: "pointer" }} onClick={() => nav(`/service/${w.id}`)}>
              <span className="live-dot" /><b>{byId(state.staff, tm.staffId)?.name}</b> on {w.number} · {w.title}<span className="push muted">{fmtClock(timerHours(tm.startedAt))}</span>
            </div>
          ))}
        </div>
      )}

      <div className="stat-strip">
        <div className="stat dark" style={{ cursor: "default" }}><div className="num">{fmtHours(total)}</div><div className="lbl">Logged this week</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{fmtHours(billable)}</div><div className="lbl">Billable</div></div>
        <div className="stat green" style={{ cursor: "default" }}><div className="num">{money(Math.round(value))}</div><div className="lbl">Billable labor</div></div>
      </div>

      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 760 }} className="hours-table">
            <thead><tr><th>Person</th>{days.map((d) => <th key={d} className={`right ${d === t ? "today" : ""}`}>{parseISO(d).toLocaleDateString("en-US", { weekday: "short" })}<div className="cell-sub">{parseISO(d).getDate()}</div></th>)}<th className="right">Total</th></tr></thead>
            <tbody>
              {people.map((s) => {
                const sum = days.reduce((a, d) => a + cell(s.id, d), 0);
                return (
                  <tr key={s.id} style={{ cursor: "default" }}>
                    <td><div className="cell-person"><Avatar name={s.name} size="sm" /><div><div className="cell-main">{s.name}</div><div className="cell-sub">{s.role}</div></div></div></td>
                    {days.map((d) => { const h = cell(s.id, d); return <td key={d} className={`right ${d === t ? "today" : ""}`}>{h ? fmtHours(h) : <span className="faint">·</span>}</td>; })}
                    <td className="right"><b>{sum ? fmtHours(sum) : "—"}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><h2>Time this week</h2></div>
        {entries.length === 0 ? <Empty icon={<Clock />} text="No time logged this week." /> : (
          <div className="table-scroll">
            <table className="mini-table padded">
              <tbody>
                {entries.sort((a, b) => b.e.date.localeCompare(a.e.date)).map(({ e, w }) => (
                  <tr key={e.id} onClick={() => nav(`/service/${w.id}`)} style={{ cursor: "pointer" }}>
                    <td style={{ width: 120 }}>{fmtDate(e.date, { weekday: true })}</td>
                    <td style={{ width: 160 }}>{byId(state.staff, e.staffId)?.name}</td>
                    <td><div className="cell-main">{w.title}</div><div className="cell-sub">{w.number}{e.note ? ` · ${e.note}` : ""}</div></td>
                    <td>{!e.billable && <span className="tag">Not billed</span>}</td>
                    <td className="right"><b>{fmtHours(e.hours)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {adding && <TimeModal w={null} onClose={() => setAdding(false)} />}
    </>
  );
}

/** For the boat and member drawers: their work orders. */
export function useWorkOrdersFor(filter: (w: WorkOrder) => boolean) {
  const { state } = useStore();
  const me = byId(state.staff, state.currentUserId);
  return { list: state.workOrders.filter(filter).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), canSee: canOpen(me, "/service") };
}

