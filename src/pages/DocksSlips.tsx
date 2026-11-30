import { useState } from "react";
import { Link } from "react-router-dom";
import { Anchor, Pencil, Plus } from "lucide-react";
import { useStore } from "../data/store";
import type { Power, Slip } from "../data/types";
import { slipStatus, STATUS_META } from "../data/selectors";
import { Empty, Field, Modal, PageHead } from "../components/ui";
import { canOpen, EDIT_MAP } from "../lib/access";

export default function DocksSlipsPage() {
  const { state, update, log } = useStore();
  const me = state.staff.find((s) => s.id === state.currentUserId);
  const [dock, setDock] = useState(state.docks[0]?.id ?? "A");
  const [edit, setEdit] = useState<Slip | null>(null);
  const shown = state.docks.some((d) => d.id === dock) ? dock : state.docks[0]?.id;
  const slips = state.slips.filter((s) => s.dockId === shown).sort((a, b) => a.number - b.number);

  if (!state.docks.length) {
    return (
      <>
        <PageHead title="Docks & Slips" />
        <div className="card">
          <Empty icon={<Anchor />} text="No docks yet." action={canOpen(me, EDIT_MAP) ? <Link className="btn primary" to={`${EDIT_MAP}?add=1`}><Plus />Draw your docks</Link> : undefined} />
        </div>
      </>
    );
  }
  return (
    <>
      <PageHead title="Docks & Slips" />
      <div className="filters">
        <div className="seg">
          {state.docks.map((x) => <button key={x.id} className={shown === x.id ? "on" : ""} onClick={() => setDock(x.id)}>{x.name}</button>)}
        </div>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 620 }}>
            <thead><tr><th>Slip</th><th>Length</th><th className="hide-sm">Beam</th><th className="hide-sm">Depth</th><th>Power</th><th className="hide-sm">Status</th><th /></tr></thead>
            <tbody>
              {slips.map((s) => {
                const m = STATUS_META[slipStatus(state, s)];
                return (
                  <tr key={s.id} onClick={() => setEdit(s)}>
                    <td className="cell-main">{s.id}</td>
                    <td>{s.length} ft</td>
                    <td className="hide-sm">{s.width} ft</td>
                    <td className="hide-sm">{s.depth} ft</td>
                    <td>{s.power.join(" / ")}</td>
                    <td className="hide-sm"><span className="status-pill" style={{ background: m.soft, color: m.text }}>{m.label}</span></td>
                    <td><Pencil size={15} color="var(--ink-faint)" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {edit && (
        <SlipEditor
          slip={edit}
          onClose={() => setEdit(null)}
          onSave={(v) => {
            update("slips", edit.id, v);
            const before = edit.maintenance ? "Unavailable" : edit.statusOverride ?? "auto";
            const after = v.maintenance ? "Unavailable" : v.statusOverride ?? "auto";
            if (before !== after) log(after === "auto" ? `Slip ${edit.id} status back to automatic` : `Set slip ${edit.id} to ${after === "temp" ? "Temporarily available" : after === "occupied" ? "Occupied" : "Unavailable"}${v.maintenance && v.maintenance !== "Unavailable" ? `: ${v.maintenance}` : v.statusNote ? `: ${v.statusNote}` : ""}`, { slipId: edit.id });
            if (edit.length !== v.length || edit.width !== v.width || edit.depth !== v.depth) log(`Changed slip ${edit.id} size to ${v.length} × ${v.width} ft, ${v.depth} ft deep`, { slipId: edit.id });
          }}
        />
      )}
    </>
  );
}

type StatusChoice = "auto" | "temp" | "occupied" | "unavailable";
type SlipPatch = Pick<Slip, "length" | "width" | "depth" | "power" | "notes" | "maintenance" | "statusOverride" | "statusNote" | "tempUntil">;

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

function SlipEditor({ slip, onClose, onSave }: { slip: Slip; onClose: () => void; onSave: (v: SlipPatch) => void }) {
  const [size, setSize] = useState({ length: String(slip.length), width: String(slip.width), depth: String(slip.depth) });
  const [power, setPower] = useState<Power[]>(slip.power);
  const [notes, setNotes] = useState(slip.notes ?? "");
  const startStatus: StatusChoice = slip.maintenance ? "unavailable" : slip.statusOverride === "occupied" ? "occupied" : slip.statusOverride === "temp" || slip.statusOverride === "vacant" ? "temp" : "auto";
  const [status, setStatus] = useState<StatusChoice>(startStatus);
  const [note, setNote] = useState(slip.maintenance && slip.maintenance !== "Unavailable" ? slip.maintenance : slip.statusNote ?? "");
  const [until, setUntil] = useState(slip.tempUntil ?? "");
  const bad = (k: keyof typeof size) => !(num(size[k]) > 0);
  const ok = power.length > 0 && !bad("length") && !bad("width") && !bad("depth");

  const save = () => {
    if (!ok) return;
    onSave({
      length: num(size.length), width: num(size.width), depth: num(size.depth),
      power, notes: notes.trim(),
      maintenance: status === "unavailable" ? note.trim() || "Unavailable" : undefined,
      statusOverride: status === "temp" || status === "occupied" ? status : undefined,
      statusNote: status === "temp" || status === "occupied" ? note.trim() || undefined : undefined,
      tempUntil: status === "temp" && until ? until : undefined,
    });
    onClose();
  };
  const statusLabels: [StatusChoice, string][] = [["auto", "Automatic"], ["temp", "Temporarily available"], ["occupied", "Occupied"], ["unavailable", "Unavailable"]];
  const togglePower = (p: Power) => setPower(power.includes(p) ? power.filter((x) => x !== p) : ([...power, p].sort() as Power[]));
  const sizeField = (k: keyof typeof size, label: string) => (
    <Field label={label} error={bad(k)}>
      <div className="unit"><input type="number" min={1} step="0.5" inputMode="decimal" value={size[k]} onChange={(e) => setSize({ ...size, [k]: e.target.value })} /><span>ft</span></div>
    </Field>
  );

  return (
    <Modal title={`Slip ${slip.id}`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>Save</button></>}>
      <div className="form-section">
        <h3>Status</h3>
        <div className="seg fill role-seg status-seg">
          {statusLabels.map(([k, l]) => <button key={k} className={status === k ? "on" : ""} onClick={() => setStatus(k)}>{l}</button>)}
        </div>
        {status === "temp" && (
          <div className="field" style={{ marginTop: 12 }}>
            <label>Available until</label>
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </div>
        )}
        {status !== "auto" && (
          <div className="field" style={{ marginTop: 12 }}>
            <label>Note</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={status === "unavailable" ? "Pedestal repair" : status === "temp" ? "Owner away for the winter" : "Visiting boat"} />
          </div>
        )}
      </div>
      <div className="form-grid three" style={{ paddingTop: 4 }}>
        {sizeField("length", "Max length")}
        {sizeField("width", "Max beam")}
        {sizeField("depth", "Water depth")}
      </div>
      <div className="form-grid" style={{ padding: "12px 0 18px" }}>
        <Field label="Shore power" span>
          <div className="choice-row">{(["30A", "50A", "100A"] as Power[]).map((p) => <button key={p} className={`pill ${power.includes(p) ? "active" : ""}`} onClick={() => togglePower(p)}>{p}</button>)}</div>
        </Field>
        <Field label="Notes" span>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
