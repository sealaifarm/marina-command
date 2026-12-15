import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore, uid } from "../data/store";
import type { Priority } from "../data/types";
import { byId, fullName } from "../data/selectors";
import { makeWorkOrder, type WOPrefill } from "../lib/service";
import { Field, Modal } from "./ui";

/** New work order: what, for whom, and who's on it. Everything else is filled in on the work order itself. */
export function WorkOrderForm({ prefill, onClose }: { prefill: WOPrefill; onClose: () => void }) {
  const { state, add, update, log, toast } = useStore();
  const nav = useNavigate();
  const [title, setTitle] = useState(prefill.title ?? "");
  const [description, setDescription] = useState(prefill.description ?? "");
  const [customerId, setCustomerId] = useState(prefill.customerId ?? "");
  const [boatId, setBoatId] = useState(prefill.boatId ?? "");
  const [assignee, setAssignee] = useState("");
  const [dueBy, setDueBy] = useState("");
  const [priority, setPriority] = useState<Priority>(prefill.priority ?? "Normal");
  const [tried, setTried] = useState(false);

  const members = useMemo(() => state.customers.filter((c) => c.kind === "tenant" || state.boats.some((b) => b.ownerId === c.id)).sort((a, b) => a.lastName.localeCompare(b.lastName)), [state.customers, state.boats]);
  const boats = state.boats.filter((b) => b.ownerId === customerId);

  const chooseMember = (id: string) => {
    setCustomerId(id);
    const mine = state.boats.filter((b) => b.ownerId === id);
    setBoatId((mine.find((b) => b.slipId) ?? mine[0])?.id ?? "");
  };

  const save = () => {
    setTried(true);
    if (!title.trim()) return;
    const boat = byId(state.boats, boatId);
    const wo = makeWorkOrder(state, {
      ...prefill, title: title.trim(), description: description.trim(), customerId: customerId || null, boatId: boatId || null,
      slipId: prefill.slipId ?? boat?.slipId ?? null, priority,
    }, state.currentUserId, uid("wo"), uid("wu"));
    wo.assigneeIds = assignee ? [assignee] : [];
    wo.dueBy = dueBy || null;
    add("workOrders", wo);
    if (prefill.reportId) update("reports", prefill.reportId, { workOrderId: wo.id, status: "Reviewed" });
    log(`Opened ${wo.number} · ${wo.title}`, { customerId: wo.customerId ?? undefined, boatId: wo.boatId ?? undefined, slipId: wo.slipId ?? undefined });
    toast(`${wo.number} opened`);
    onClose();
    nav(`/service/${wo.id}`);
  };

  return (
    <Modal title="New work order" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Open work order</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        <Field label="What needs doing" span error={tried && !title.trim()}>
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Bottom paint and zincs" />
        </Field>
        <Field label="Member">
          <select value={customerId} onChange={(e) => chooseMember(e.target.value)}>
            <option value="">No member (marina work)</option>
            {members.map((c) => <option key={c.id} value={c.id}>{c.lastName}, {c.firstName}</option>)}
          </select>
        </Field>
        <Field label="Boat">
          <select value={boatId} onChange={(e) => setBoatId(e.target.value)} disabled={!customerId}>
            {!boats.length && <option value="">{customerId ? "No boats on file" : "Choose a member first"}</option>}
            {boats.map((b) => <option key={b.id} value={b.id}>{b.name}{b.slipId ? ` · ${b.slipId}` : ""}</option>)}
          </select>
        </Field>
        <Field label="Assign to">
          <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Unassigned</option>
            {state.staff.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Due by"><input type="date" value={dueBy} onChange={(e) => setDueBy(e.target.value)} /></Field>
        <Field label="Priority" span>
          <div className="seg fill">{(["High", "Normal", "Low"] as Priority[]).map((p) => <button key={p} className={priority === p ? "on" : ""} onClick={() => setPriority(p)}>{p}</button>)}</div>
        </Field>
        <Field label="Details" span hint={customerId ? `${fullName(byId(state.customers, customerId))} can read this in their app.` : undefined}>
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
        </Field>
      </div>
    </Modal>
  );
}
