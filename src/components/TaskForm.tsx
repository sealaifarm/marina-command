import { useState } from "react";
import { useStore } from "../data/store";
import type { Priority } from "../data/types";
import { today } from "../lib/date";
import { Field, Modal } from "./ui";

export interface TaskPrefill {
  slipId?: string | null;
  reportId?: string;
  /** dock walk the observation came from; the new task is linked back to it */
  walkId?: string;
  priority?: Priority;
  title?: string;
  details?: string;
}

export function TaskForm({ prefill, onClose }: { prefill: TaskPrefill; onClose: () => void }) {
  const { state, createTask, update, updateWalkEntry, toast, push, open, drawer } = useStore();
  const [title, setTitle] = useState(prefill.title ?? "");
  const [location, setLocation] = useState<string>(prefill.slipId ? `slip:${prefill.slipId}` : "");
  const [assigneeId, setAssigneeId] = useState("");
  const [due, setDue] = useState(today());
  const [priority, setPriority] = useState<Priority>(prefill.priority ?? "Normal");
  const [details, setDetails] = useState(prefill.details ?? "");
  const [tried, setTried] = useState(false);

  const save = () => {
    setTried(true);
    if (!title.trim()) return;
    const [kind, id] = location.split(":");
    const t = createTask({
      title: title.trim(),
      details,
      slipId: kind === "slip" ? id : null,
      dockId: kind === "slip" ? id[0] : kind === "dock" ? id : null,
      assigneeId: assigneeId || null,
      due: due || null,
      priority,
      reportId: prefill.reportId ?? null,
      walkId: prefill.walkId ?? null,
    });
    if (prefill.walkId && prefill.slipId) updateWalkEntry(prefill.walkId, prefill.slipId, { taskId: t.id, dismissedAt: null });
    if (prefill.reportId) update("reports", prefill.reportId, { status: "Task created", taskId: t.id });
    toast("Task created", { label: "View", run: () => (drawer.length ? push({ type: "task", id: t.id }) : open({ type: "task", id: t.id })) });
    onClose();
  };

  return (
    <Modal
      title="New task"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={save}>Create task</button>
        </>
      }
    >
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        <Field label="What needs to be done" span error={tried && !title.trim()}>
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Replace pedestal cover" />
        </Field>
        <Field label="Where">
          <select value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="">Marina wide</option>
            {state.docks.map((d) => (
              <optgroup key={d.id} label={d.name}>
                <option value={`dock:${d.id}`}>All of {d.name}</option>
                {state.slips.filter((s) => s.dockId === d.id).map((s) => <option key={s.id} value={`slip:${s.id}`}>Slip {s.id}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="Assign to">
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            <option value="">Unassigned</option>
            {state.staff.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Due">
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Priority">
          <div className="seg fill">
            {(["High", "Normal", "Low"] as Priority[]).map((p) => <button key={p} className={priority === p ? "on" : ""} onClick={() => setPriority(p)}>{p}</button>)}
          </div>
        </Field>
        <Field label="Notes" span>
          <textarea value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
