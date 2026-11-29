import { useMemo, useState } from "react";
import { Check, ClipboardList, Eye } from "lucide-react";
import { useStore, findingTaskDraft } from "../data/store";
import { allFindings, byId, type Finding } from "../data/selectors";
import { nowISO, relDay } from "../lib/date";
import { Empty, SlipChip } from "../components/ui";
import { useUI } from "../components/Layout";

function headline(f: Finding, boatName?: string): string {
  const e = f.entry;
  if (f.kinds.includes("wrong-boat")) return `Found ${e.otherBoat || "a different boat"}${boatName ? ` instead of ${boatName}` : ""}`;
  if (f.kinds.includes("unexpected")) return `Unexpected boat${e.otherBoat ? `: ${e.otherBoat}` : ""}`;
  if (e.issues.length) return e.issues.join(", ");
  return e.note;
}

/** Findings from dock walks, shown on the Dock Walks page. */
export function Findings() {
  const { state, open, updateWalkEntry, toast } = useStore();
  const ui = useUI();
  const findings = useMemo(() => allFindings(state), [state]);
  const toReview = findings.filter((f) => f.state === "review");
  const history = findings.filter((f) => f.state !== "review");
  const [tab, setTab] = useState<"review" | "history">("review");
  const shown = tab === "review" ? toReview : history;

  const makeTask = (f: Finding) => {
    const draft = findingTaskDraft(f.entry, byId(state.boats, f.entry.expectedBoatId)?.name);
    ui.newTask({
      slipId: f.entry.slipId,
      walkId: f.walk.id,
      title: draft?.title ?? `Follow up at ${f.entry.slipId}`,
      details: draft?.details ?? f.entry.note,
      priority: draft?.priority ?? "Normal",
    });
  };

  const dismiss = (f: Finding) => {
    updateWalkEntry(f.walk.id, f.entry.slipId, { dismissedAt: nowISO() });
    toast(`${f.entry.slipId} dismissed`, { label: "Undo", run: () => updateWalkEntry(f.walk.id, f.entry.slipId, { dismissedAt: null }) });
  };

  return (
    <div className="findings">
      <div className="findings-head">
        <h2>Findings</h2>
        <p className="muted small">What staff noticed on their walks. Turn anything that needs work into a task.</p>
      </div>

      <div className="seg obs-tabs">
        <button className={tab === "review" ? "on" : ""} onClick={() => setTab("review")}>
          To review{toReview.length > 0 && <span className="obs-count">{toReview.length}</span>}
        </button>
        <button className={tab === "history" ? "on" : ""} onClick={() => setTab("history")}>History</button>
      </div>

      {shown.length === 0 ? (
        <div className="card">
          <Empty icon={tab === "review" ? <Check /> : <Eye />} text={tab === "review" ? "You're all caught up." : "Nothing here yet."} />
        </div>
      ) : (
        <div className="card">
          {shown.map((f) => {
            const e = f.entry;
            const title = headline(f, byId(state.boats, e.expectedBoatId)?.name);
            const note = e.note && e.note !== title ? e.note : "";
            return (
              <div key={f.key} className="obs-row">
                <SlipChip slipId={e.slipId} />
                <div className="grow">
                  <div className="obs-title">{title}</div>
                  <div className="small muted">{note ? `${note} · ` : ""}{relDay(f.walk.completedAt!.slice(0, 10))}</div>
                </div>
                <div className="obs-act">
                  {f.state === "review" && (
                    <>
                      <button className="btn sm ghost" onClick={() => dismiss(f)}>Dismiss</button>
                      <button className="btn sm primary" onClick={() => makeTask(f)}><ClipboardList />Create task</button>
                    </>
                  )}
                  {f.task && <button className="status-btn" onClick={() => open({ type: "task", id: f.task!.id })} aria-label="Open task"><span className={`status-pill ${f.task.status === "Done" ? "sp-green" : f.task.status === "In progress" ? "sp-amber" : "sp-blue"}`}>{f.task.status === "Done" ? "Task done" : f.task.status === "In progress" ? "Task in progress" : "Task to do"}</span></button>}
                  {f.state === "dismissed" && (
                    <>
                      <span className="status-pill plain sp-gray">Dismissed</span>
                      <button className="btn sm ghost" onClick={() => updateWalkEntry(f.walk.id, e.slipId, { dismissedAt: null })}>Restore</button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
