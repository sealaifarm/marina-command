import { useState } from "react";
import { Check, Pencil, Sailboat, Trash2, User } from "lucide-react";
import { useStore } from "../../data/store";
import type { FloatPlan } from "../../data/types";
import { byId } from "../../data/selectors";
import { nowISO } from "../../lib/date";
import { Confirm, DField, LinkCard, SlipChip } from "../ui";
import { ContactButtons, NotesBox, useGo } from "./common";
import { FloatPlanForm } from "../FloatPlanForm";

export const isOverdue = (f: FloatPlan) => f.status === "Out" && new Date(f.returnBy).getTime() < Date.now();

/** "Today 5:00 PM", "Tomorrow 9:30 AM", "Sat, Nov 30, 4:00 PM" */
export function fmtWhen(iso: string) {
  const d = new Date(iso);
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - t.getTime()) / 86400000);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Tomorrow ${time}`;
  if (diff === -1) return `Yesterday ${time}`;
  return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}, ${time}`;
}

export function overdueBy(f: FloatPlan) {
  const mins = Math.round((Date.now() - new Date(f.returnBy).getTime()) / 60000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return h < 48 ? `${h} hr` : `${Math.floor(h / 24)} days`;
}

export function FloatPlanStatus({ f }: { f: FloatPlan }) {
  if (f.status === "Returned") return <span className="status-pill sp-green">Back</span>;
  if (f.status === "Cancelled") return <span className="status-pill sp-gray">Cancelled</span>;
  if (isOverdue(f)) return <span className="status-pill sp-red">Overdue {overdueBy(f)}</span>;
  return <span className="status-pill sp-blue">Out</span>;
}

export function FloatPlanHeader({ id }: { id: string }) {
  const { state } = useStore();
  const f = byId(state.floatPlans, id)!;
  return (
    <>
      <div className="eyebrow">Float plan</div>
      <h2>{f.boatName}</h2>
      <div className="meta-row"><FloatPlanStatus f={f} /><span className="small muted">{f.destination}</span></div>
    </>
  );
}

export function FloatPlanBody({ id }: { id: string }) {
  const { state, update } = useStore();
  const go = useGo(true);
  const f = byId(state.floatPlans, id);
  if (!f) return null;
  const overdue = isOverdue(f);
  return (
    <>
      {overdue && (
        <div className="alert red"><div className="grow"><b>Not back yet.</b> Expected {fmtWhen(f.returnBy).toLowerCase()}. Call them, then their emergency contact.</div></div>
      )}
      <div className="d-section">
        <h3>Trip</h3>
        <div className="d-grid">
          <DField label="Left" value={fmtWhen(f.departAt)} />
          <DField label="Back by" value={fmtWhen(f.returnBy)} />
          <DField label="Going to" value={f.destination} span />
          <DField label="People aboard" value={f.people} />
          <DField label="Slip" value={f.slipId ? <SlipChip slipId={f.slipId} onClick={() => go({ type: "slip", id: f.slipId! })} /> : "—"} />
        </div>
      </div>
      <div className="d-section">
        <h3>Skipper</h3>
        {f.customerId ? (
          <LinkCard icon={<User />} title={f.name} sub={f.phone} onClick={() => go({ type: "customer", id: f.customerId! })} />
        ) : (
          <div className="d-grid"><DField label="Name" value={f.name} /><DField label="Phone" value={f.phone} /></div>
        )}
        {f.boatId && <LinkCard icon={<Sailboat />} title={f.boatName} sub="Boat" onClick={() => go({ type: "boat", id: f.boatId! })} />}
        <ContactButtons phone={f.phone} />
      </div>
      <div className="d-section">
        <h3>Emergency contact</h3>
        <div className="d-grid"><DField label="Name" value={f.emergencyName} /><DField label="Phone" value={f.emergencyPhone} /></div>
        <ContactButtons phone={f.emergencyPhone} />
      </div>
      <div className="d-section">
        <h3>Notes</h3>
        <NotesBox value={f.notes} placeholder="Radio channel, route, anything useful…" onSave={(v) => update("floatPlans", f.id, { notes: v })} />
      </div>
    </>
  );
}

export function FloatPlanActions({ id }: { id: string }) {
  const { state, update, remove, closeDrawer, log, toast } = useStore();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const f = byId(state.floatPlans, id);
  if (!f) return null;
  return (
    <>
      {f.status === "Out" ? (
        <button className="btn primary" onClick={() => { update("floatPlans", f.id, { status: "Returned", returnedAt: nowISO() }); log(`${f.boatName} is back`, { slipId: f.slipId, customerId: f.customerId, boatId: f.boatId }); toast(`${f.boatName} marked as back`); }}><Check />Mark as back</button>
      ) : (
        <button className="btn" onClick={() => update("floatPlans", f.id, { status: "Out", returnedAt: null })}>Mark as still out</button>
      )}
      <button className="btn" onClick={() => setEdit(true)}><Pencil />Edit</button>
      <button className="btn ghost push" onClick={() => setDel(true)}><Trash2 />Delete</button>
      {edit && <FloatPlanForm plan={f} onClose={() => setEdit(false)} />}
      {del && <Confirm title="Delete this float plan?" text={<>The float plan for <b>{f.boatName}</b> will be removed.</>} confirmLabel="Delete" danger onClose={() => setDel(false)} onConfirm={() => { remove("floatPlans", f.id); closeDrawer(); }} />}
    </>
  );
}
