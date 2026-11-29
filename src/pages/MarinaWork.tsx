import { useMemo, useState } from "react";
import { Check, ClipboardList, MessageSquareWarning, Plus } from "lucide-react";
import { useStore, uid } from "../data/store";
import type { CustomerReport, Task } from "../data/types";
import { byId, fullName, occupant } from "../data/selectors";
import { nowISO, relDay, timeAgo, today } from "../lib/date";
import { Avatar, Empty, Field, Modal, PageHead, Pill, PriorityPill, ReportPill, SlipChip, TaskPill } from "../components/ui";
import { useUI } from "../components/Layout";

/* ================= TASKS ================= */
type TF = "open" | "mine" | "overdue" | "unassigned" | "done";

export function TasksPage() {
  const { state, open, update, log } = useStore();
  const ui = useUI();
  const [f, setF] = useState<TF>("open");
  const t = today();
  const tests: Record<TF, (x: Task) => boolean> = {
    open: (x) => x.status !== "Done",
    mine: (x) => x.status !== "Done" && x.assigneeId === state.currentUserId,
    overdue: (x) => x.status !== "Done" && !!x.due && x.due < t,
    unassigned: (x) => x.status !== "Done" && !x.assigneeId,
    done: (x) => x.status === "Done",
  };
  const labels: [TF, string][] = [["open", "Open"], ["mine", "Assigned to me"], ["overdue", "Overdue"], ["unassigned", "Unassigned"], ["done", "Done"]];
  const prio = { High: 0, Normal: 1, Low: 2 };
  const rows = state.tasks.filter(tests[f]).sort((a, b) =>
    f === "done" ? (b.completedAt ?? "").localeCompare(a.completedAt ?? "") : (a.due ?? "9999").localeCompare(b.due ?? "9999") || prio[a.priority] - prio[b.priority],
  );

  const toggle = (x: Task) => {
    const done = x.status !== "Done";
    update("tasks", x.id, { status: done ? "Done" : "To do", completedAt: done ? nowISO() : null });
    if (done) {
      log(`Completed task "${x.title}"`, { slipId: x.slipId });
      if (x.reportId) update("reports", x.reportId, { status: "Resolved" });
    }
  };

  return (
    <>
      <PageHead title="Tasks" sub="Work to be done around the marina." actions={<button className="btn primary" onClick={() => ui.newTask()}><Plus />New task</button>} />
      <div className="filters">
        {labels.map(([k, l]) => (
          <button key={k} className={`pill ${f === k ? "active" : ""}`} onClick={() => setF(k)}>
            {k === "overdue" && <span className="pill-dot" style={{ background: "var(--status-lost)" }} />}
            {l} <span className="count">{state.tasks.filter(tests[k]).length}</span>
          </button>
        ))}
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 720 }}>
            <thead><tr><th style={{ width: 54 }} /><th>Task</th><th>Where</th><th className="hide-sm">Assigned to</th><th>Due</th><th className="hide-sm">Status</th></tr></thead>
            <tbody>
              {rows.map((x) => {
                const who = byId(state.staff, x.assigneeId);
                const overdue = x.status !== "Done" && x.due && x.due < t;
                const dueToday = x.status !== "Done" && x.due === t;
                return (
                  <tr key={x.id} onClick={() => open({ type: "task", id: x.id })}>
                    <td style={{ paddingRight: 0 }}>
                      <button className={`task-check ${x.status === "Done" ? "on" : ""}`} aria-label={x.status === "Done" ? "Reopen task" : "Mark done"} onClick={(e) => { e.stopPropagation(); toggle(x); }}><Check /></button>
                    </td>
                    <td>
                      <div className="cell-main" style={x.status === "Done" ? { textDecoration: "line-through", color: "var(--ink-muted)" } : undefined}>{x.title}</div>
                      <div className="row" style={{ gap: 6, marginTop: 3, flexWrap: "wrap" }}>
                        <PriorityPill p={x.priority} />
                        {x.reportId && <span className="cell-sub">From a customer report</span>}
                        {x.walkId && <span className="cell-sub">From a dock walk</span>}
                      </div>
                    </td>
                    <td>{x.slipId ? <SlipChip slipId={x.slipId} /> : <span className="muted">{x.dockId ? `Dock ${x.dockId}` : "Marina"}</span>}</td>
                    <td className="hide-sm">{who ? <div className="cell-person"><Avatar name={who.name} size="sm" />{who.name.split(" ")[0]}</div> : <span className="faint">Unassigned</span>}</td>
                    <td>
                      {x.status === "Done" ? <span className="muted small">{x.completedAt ? timeAgo(x.completedAt) : ""}</span>
                        : x.due ? <Pill cls={overdue ? "sp-red" : dueToday ? "sp-amber" : "sp-gray"}>{overdue ? `Overdue · ${relDay(x.due)}` : relDay(x.due)}</Pill> : <span className="faint">—</span>}
                    </td>
                    <td className="hide-sm"><TaskPill s={x.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<ClipboardList />} text={f === "done" ? "No finished tasks yet." : "Nothing to do here."} />}
      </div>
    </>
  );
}

/* ================= CUSTOMER REPORTS ================= */
type RF = "open" | "New" | "Reviewed" | "Task created" | "Resolved" | "all";

export function CustomerReportsPage() {
  const { state, open } = useStore();
  const ui = useUI();
  const [f, setF] = useState<RF>("open");
  const [logOpen, setLogOpen] = useState(false);
  const test = (r: CustomerReport) => (f === "all" ? true : f === "open" ? r.status !== "Resolved" : r.status === f);
  const rows = state.reports.filter(test).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const labels: [RF, string][] = [["open", "Open"], ["New", "New"], ["Reviewed", "Reviewed"], ["Task created", "Task created"], ["Resolved", "Resolved"], ["all", "All"]];

  return (
    <>
      <PageHead title="Customer Reports" sub="Problems customers tell you about. Turn them into tasks when work is needed." actions={<button className="btn primary" onClick={() => setLogOpen(true)}><Plus />Log a report</button>} />
      <div className="filters">
        {labels.map(([k, l]) => (
          <button key={k} className={`pill ${f === k ? "active" : ""}`} onClick={() => setF(k)}>
            {k === "New" && <span className="pill-dot" style={{ background: "var(--status-new)" }} />}
            {l} <span className="count">{state.reports.filter((r) => (k === "all" ? true : k === "open" ? r.status !== "Resolved" : r.status === k)).length}</span>
          </button>
        ))}
      </div>
      <div className="report-list">
        {rows.map((r) => {
          const task = byId(state.tasks, r.taskId);
          return (
            <div key={r.id} className={`card report-card ${r.status === "New" ? "new" : ""}`} onClick={() => open({ type: "report", id: r.id })}>
              <div className="rc-head">
                <Avatar name={r.reporterName} />
                <div className="grow">
                  <div className="strong">{r.reporterName}</div>
                  <div className="small muted">{timeAgo(r.createdAt)} · {r.category}</div>
                </div>
                <ReportPill s={r.status} />
              </div>
              <div className="rc-msg">“{r.message}”</div>
              <div className="rc-foot" onClick={(e) => e.stopPropagation()}>
                {r.slipId ? <SlipChip slipId={r.slipId} /> : <span className="small muted">{r.dockId ? `Dock ${r.dockId}` : "Marina wide"}</span>}
                <span className="grow" />
                {task ? (
                  <button className="btn sm" onClick={() => open({ type: "task", id: task.id })}><ClipboardList />{task.status === "Done" ? "Task done" : "View task"}</button>
                ) : r.status !== "Resolved" ? (
                  <button className="btn sm primary" onClick={() => ui.newTask({ slipId: r.slipId, reportId: r.id, title: `${r.category}${r.slipId ? ` at ${r.slipId}` : ""}`, details: r.message })}><ClipboardList />Create task</button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {rows.length === 0 && <div className="card"><Empty icon={<MessageSquareWarning />} text="No reports here." /></div>}
      {logOpen && <LogReport onClose={() => setLogOpen(false)} />}
    </>
  );
}

function LogReport({ onClose }: { onClose: () => void }) {
  const { state, add, toast } = useStore();
  const [slipId, setSlipId] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState<CustomerReport["category"]>("Other");
  const [message, setMessage] = useState("");
  const [tried, setTried] = useState(false);
  const occ = useMemo(() => (slipId ? occupant(state, slipId) : null), [slipId, state]);
  const reporter = name || (occ?.customer ? fullName(occ.customer) : "");
  const save = () => {
    setTried(true);
    if (!message.trim() || !reporter.trim()) return;
    const customer = occ?.customer && (!name || name === fullName(occ.customer)) ? occ.customer : state.customers.find((c) => fullName(c).toLowerCase() === name.toLowerCase());
    add("reports", { id: uid("rp"), customerId: customer?.id ?? null, reporterName: reporter.trim(), slipId: slipId || null, dockId: slipId ? slipId[0] : null, category, message: message.trim(), status: "New", taskId: null, createdAt: nowISO() });
    toast("Report logged");
    onClose();
  };
  return (
    <Modal title="Log a customer report" onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save report</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        <Field label="Slip">
          <select value={slipId} onChange={(e) => setSlipId(e.target.value)}>
            <option value="">Not about a slip</option>
            {state.slips.map((s) => <option key={s.id} value={s.id}>{s.id}{occupant(state, s.id) ? ` · ${occupant(state, s.id)!.boat.name}` : ""}</option>)}
          </select>
        </Field>
        <Field label="Reported by" error={tried && !reporter.trim()}>
          <input value={name || reporter} onChange={(e) => setName(e.target.value)} placeholder="Customer name" />
        </Field>
        <Field label="Category" span>
          <div className="choice-row">
            {(["Electrical", "Water", "Dock repair", "Security", "Neighbor boat", "Other"] as CustomerReport["category"][]).map((c) => (
              <button key={c} type="button" className={`pill ${category === c ? "active" : ""}`} onClick={() => setCategory(c)}>{c}</button>
            ))}
          </div>
        </Field>
        <Field label="What did they report" span error={tried && !message.trim()}>
          <textarea autoFocus value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
