import { useState } from "react";
import { useStore, uid } from "../data/store";
import type { FloatPlan } from "../data/types";
import { byId, fullName } from "../data/selectors";
import { nowISO } from "../lib/date";
import { Field, Modal } from "./ui";

/** <input type="datetime-local"> value in local time */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function FloatPlanForm({ plan, onClose }: { plan?: FloatPlan; onClose: () => void }) {
  const { state, add, update, log, toast } = useStore();
  const later = new Date(Date.now() + 4 * 3600e3);
  const [boatId, setBoatId] = useState<string>(plan?.boatId ?? "");
  const [v, setV] = useState({
    boatName: plan?.boatName ?? "",
    name: plan?.name ?? "",
    phone: plan?.phone ?? "",
    people: plan?.people ?? 2,
    destination: plan?.destination ?? "",
    departAt: toLocalInput(plan ? new Date(plan.departAt) : new Date()),
    returnBy: toLocalInput(plan ? new Date(plan.returnBy) : later),
    emergencyName: plan?.emergencyName ?? "",
    emergencyPhone: plan?.emergencyPhone ?? "",
  });
  const [tried, setTried] = useState(false);
  const boats = [...state.boats].sort((a, b) => a.name.localeCompare(b.name));

  const pickBoat = (id: string) => {
    setBoatId(id);
    const b = byId(state.boats, id);
    if (!b) return;
    const c = byId(state.customers, b.ownerId);
    setV((o) => ({ ...o, boatName: b.name, name: c ? fullName(c) : o.name, phone: c?.phone ?? o.phone }));
  };

  const ok = v.boatName.trim() && v.name.trim() && v.destination.trim() && v.returnBy > v.departAt;
  const save = () => {
    setTried(true);
    if (!ok) return;
    const b = byId(state.boats, boatId);
    const data = {
      ...v,
      boatName: v.boatName.trim(), name: v.name.trim(), destination: v.destination.trim(),
      departAt: new Date(v.departAt).toISOString(), returnBy: new Date(v.returnBy).toISOString(),
      boatId: b?.id ?? null, customerId: b?.ownerId ?? null, slipId: b?.slipId ?? null,
    };
    if (plan) update("floatPlans", plan.id, data);
    else {
      const f: FloatPlan = { id: uid("fp"), ...data, notes: "", status: "Out", source: "staff", createdAt: nowISO(), returnedAt: null };
      add("floatPlans", f);
      log(`Float plan for ${f.boatName}: ${f.destination}`, { boatId: f.boatId, customerId: f.customerId, slipId: f.slipId });
      toast("Float plan saved");
    }
    onClose();
  };

  return (
    <Modal title={plan ? "Edit float plan" : "New float plan"} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        <Field label="Boat" span>
          <select value={boatId} onChange={(e) => (e.target.value ? pickBoat(e.target.value) : setBoatId(""))}>
            <option value="">A boat not in the list</option>
            {boats.map((b) => <option key={b.id} value={b.id}>{b.name}{b.slipId ? ` · ${b.slipId}` : ""}</option>)}
          </select>
        </Field>
        {!boatId && <Field label="Boat name" span error={tried && !v.boatName.trim()}><input value={v.boatName} onChange={(e) => setV({ ...v, boatName: e.target.value })} /></Field>}
        <Field label="Skipper" error={tried && !v.name.trim()}><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Phone"><input type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
        <Field label="Going to" span error={tried && !v.destination.trim()}><input value={v.destination} onChange={(e) => setV({ ...v, destination: e.target.value })} placeholder="St. Michaels and back" /></Field>
        <Field label="Leaving"><input type="datetime-local" value={v.departAt} onChange={(e) => setV({ ...v, departAt: e.target.value })} /></Field>
        <Field label="Back by" error={tried && v.returnBy <= v.departAt}><input type="datetime-local" value={v.returnBy} onChange={(e) => setV({ ...v, returnBy: e.target.value })} /></Field>
        <Field label="People aboard"><input type="number" min={1} max={99} value={v.people} onChange={(e) => setV({ ...v, people: Math.max(1, Number(e.target.value) || 1) })} /></Field>
        <div />
        <Field label="Emergency contact"><input value={v.emergencyName} onChange={(e) => setV({ ...v, emergencyName: e.target.value })} /></Field>
        <Field label="Their phone"><input type="tel" value={v.emergencyPhone} onChange={(e) => setV({ ...v, emergencyPhone: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
