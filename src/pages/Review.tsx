import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { Camera, Check, ClipboardList, MessageSquareWarning, Wrench } from "lucide-react";
import { useStore, findingTaskDraft } from "../data/store";
import { allFindings, byId, type Finding } from "../data/selectors";
import type { CustomerReport } from "../data/types";
import { nowISO, relDay, timeAgo } from "../lib/date";
import { Empty, PageHead, SlipChip } from "../components/ui";
import { useUI } from "../components/Layout";
import { ISSUE_LABEL, workOrderFromReport } from "../components/ReportIssue";
import { canOpen } from "../lib/access";
import { STAGE_CLS } from "../lib/service";

const TOPIC: Record<string, string> = ISSUE_LABEL;

function findingTitle(f: Finding, boatName?: string): string {
  const e = f.entry;
  if (f.kinds.includes("wrong-boat")) return `Found ${e.otherBoat || "a different boat"}${boatName ? ` instead of ${boatName}` : ""}`;
  if (f.kinds.includes("unexpected")) return `Unexpected boat${e.otherBoat ? `: ${e.otherBoat}` : ""}`;
  if (e.issues.length) return e.issues.join(", ");
  return e.note;
}

type Item =
  | { kind: "request"; key: string; at: string; r: CustomerReport; open: boolean }
  | { kind: "finding"; key: string; at: string; f: Finding; open: boolean };

export const requestIsOpen = (r: CustomerReport) => (r.status === "New" || r.status === "Reviewed") && !r.taskId && !r.workOrderId;

/** Everything waiting for a decision: member requests and dock walk findings. */
export function reviewCount(state: Parameters<typeof allFindings>[0]) {
  return state.reports.filter(requestIsOpen).length + allFindings(state).filter((f) => f.state === "review").length;
}

export default function ReviewPage() {
  const { state, open, add, update, log, updateWalkEntry, toast } = useStore();
  const ui = useUI();
  const navTo = useNavigate();
  const me = byId(state.staff, state.currentUserId);
  const canService = canOpen(me, "/service");
  const toWorkOrder = (r: CustomerReport) => {
    const id = workOrderFromReport(state, r, state.currentUserId, add, update, log);
    toast("Work order opened");
    if (canService) navTo(`/service/${id}`);
  };
  const [params, setParams] = useSearchParams();
  const type = (params.get("type") === "requests" ? "requests" : params.get("type") === "findings" ? "findings" : "all") as "all" | "requests" | "findings";
  const setType = (t: typeof type) => setParams(t === "all" ? {} : { type: t }, { replace: true });
  const [handled, setHandled] = useState(false);

  const items = useMemo<Item[]>(() => {
    const req: Item[] = state.reports.map((r) => ({ kind: "request", key: `r${r.id}`, at: r.createdAt, r, open: requestIsOpen(r) }));
    const fin: Item[] = allFindings(state).map((f) => ({ kind: "finding", key: `f${f.key}`, at: f.walk.completedAt!, f, open: f.state === "review" }));
    // urgent reports first, then newest
    return [...req, ...fin].sort((a, b) => Number(b.kind === "request" && !!b.r.urgent && b.open) - Number(a.kind === "request" && !!a.r.urgent && a.open) || b.at.localeCompare(a.at));
  }, [state]);

  const pending = items.filter((i) => i.open);
  const pool = handled ? items.filter((i) => !i.open) : pending;
  const shown = pool.filter((i) => type === "all" || (type === "requests" ? i.kind === "request" : i.kind === "finding"));
  const count = (k: typeof type) => pool.filter((i) => k === "all" || (k === "requests" ? i.kind === "request" : i.kind === "finding")).length;

  const taskFromRequest = (r: CustomerReport) => ui.newTask({ slipId: r.slipId, reportId: r.id, title: `${TOPIC[r.category] ?? r.category}${r.slipId ? ` at ${r.slipId}` : ""}`, details: r.message });
  const taskFromFinding = (f: Finding) => {
    const draft = findingTaskDraft(f.entry, byId(state.boats, f.entry.expectedBoatId)?.name);
    ui.newTask({ slipId: f.entry.slipId, walkId: f.walk.id, title: draft?.title ?? `Follow up at ${f.entry.slipId}`, details: draft?.details ?? f.entry.note, priority: draft?.priority ?? "Normal" });
  };
  const noAction = (i: Item) => {
    if (i.kind === "request") {
      const prev = i.r.status;
      update("reports", i.r.id, { status: "Resolved" });
      toast("Marked as no action needed", { label: "Undo", run: () => update("reports", i.r.id, { status: prev }) });
    } else {
      updateWalkEntry(i.f.walk.id, i.f.entry.slipId, { dismissedAt: nowISO() });
      toast("Marked as no action needed", { label: "Undo", run: () => updateWalkEntry(i.f.walk.id, i.f.entry.slipId, { dismissedAt: null }) });
    }
  };
  const reopen = (i: Item) => (i.kind === "request" ? update("reports", i.r.id, { status: "New" }) : updateWalkEntry(i.f.walk.id, i.f.entry.slipId, { dismissedAt: null }));

  return (
    <>
      <PageHead title="Review" actions={<button className="btn" onClick={() => ui.reportIssue()}><MessageSquareWarning />Report an issue</button>} />
      <div className="filters">
        {([["all", "All"], ["requests", "Reports"], ["findings", "Dock walk findings"]] as const).map(([k, l]) => (
          <button key={k} className={`pill ${type === k ? "active" : ""}`} onClick={() => setType(k)}>{l} <span className="count">{count(k)}</span></button>
        ))}
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => setHandled((h) => !h)}>{handled ? "Back to review" : "Show handled"}</button>
      </div>

      {shown.length === 0 ? (
        <div className="card"><Empty icon={<Check />} text={handled ? "Nothing handled yet." : "You're all caught up."} /></div>
      ) : (
        <div className="card">
          {shown.map((i) => {
            if (i.kind === "request") {
              const r = i.r;
              const task = byId(state.tasks, r.taskId);
              const wo = byId(state.workOrders, r.workOrderId);
              const who = r.source === "staff" ? "Staff report" : r.source === "app" ? "From the member app" : "Member request";
              return (
                <div key={i.key} className="obs-row fp-row" onClick={() => open({ type: "report", id: r.id })}>
                  {r.slipId ? <SlipChip slipId={r.slipId} /> : <span className="slip-chip empty">{r.dockId ? `Dock ${r.dockId}` : "Marina"}</span>}
                  <div className="grow">
                    <div className="obs-title">{r.message}</div>
                    <div className="small muted">{r.urgent && i.open && <span className="status-pill sp-red" style={{ marginRight: 6 }}>Urgent</span>}<span className="review-kind">{who}</span> · {TOPIC[r.category] ?? r.category} · {r.reporterName} · {timeAgo(r.createdAt)}{r.photo && <> · <Camera className="inline-ic" />Photo</>}</div>
                  </div>
                  <div className="obs-act" onClick={(e) => e.stopPropagation()}>
                    {i.open ? (
                      <>
                        <button className="btn sm ghost" onClick={() => noAction(i)}>No action needed</button>
                        <button className={`btn sm ${r.customerId || r.category === "Neighbor boat" ? "" : "primary"}`} onClick={() => taskFromRequest(r)}><ClipboardList />Create task</button>
                        <button className={`btn sm ${r.customerId || r.category === "Neighbor boat" ? "primary" : ""}`} onClick={() => toWorkOrder(r)}><Wrench />Work order</button>
                      </>
                    ) : wo ? (
                      <button className="status-btn" onClick={() => canService && navTo(`/service/${wo.id}`)}><span className={`status-pill ${STAGE_CLS[wo.stage]}`}>{wo.number} · {wo.stage}</span></button>
                    ) : task ? (
                      <button className="status-btn" onClick={() => open({ type: "task", id: task.id })}><span className={`status-pill ${task.status === "Done" ? "sp-green" : task.status === "In progress" ? "sp-amber" : "sp-blue"}`}>{task.status === "Done" ? "Task done" : task.status === "In progress" ? "Task in progress" : "Task to do"}</span></button>
                    ) : (
                      <><span className="status-pill plain sp-gray">No action needed</span><button className="btn sm ghost" onClick={() => reopen(i)}>Restore</button></>
                    )}
                  </div>
                </div>
              );
            }
            const f = i.f;
            const e = f.entry;
            const title = findingTitle(f, byId(state.boats, e.expectedBoatId)?.name);
            const note = e.note && e.note !== title ? e.note : "";
            return (
              <div key={i.key} className="obs-row">
                <SlipChip slipId={e.slipId} />
                <div className="grow">
                  <div className="obs-title">{title}</div>
                  <div className="small muted"><span className="review-kind">Dock walk</span>{note ? ` · ${note}` : ""} · {relDay(f.walk.completedAt!.slice(0, 10))}</div>
                </div>
                <div className="obs-act">
                  {i.open ? (
                    <>
                      <button className="btn sm ghost" onClick={() => noAction(i)}>No action needed</button>
                      <button className="btn sm primary" onClick={() => taskFromFinding(f)}><ClipboardList />Create task</button>
                    </>
                  ) : f.task ? (
                    <button className="status-btn" onClick={() => open({ type: "task", id: f.task!.id })}><span className={`status-pill ${f.task.status === "Done" ? "sp-green" : f.task.status === "In progress" ? "sp-amber" : "sp-blue"}`}>{f.task.status === "Done" ? "Task done" : f.task.status === "In progress" ? "Task in progress" : "Task to do"}</span></button>
                  ) : (
                    <><span className="status-pill plain sp-gray">No action needed</span><button className="btn sm ghost" onClick={() => reopen(i)}>Restore</button></>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
