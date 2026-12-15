import { useMemo, useState } from "react";
import { Camera, Send, X } from "lucide-react";
import { useStore, uid } from "../data/store";
import type { CustomerReport, ReportCategory, State } from "../data/types";
import { byId, occupant } from "../data/selectors";
import { nowISO } from "../lib/date";
import { checkFile, uploadFile } from "../lib/files";
import { makeWorkOrder } from "../lib/service";
import { useMarinas } from "./CloudGate";
import { Field, Modal } from "./ui";
import { FileDrop } from "./FileDrop";

/** Plain words for each report category, used everywhere staff see them. */
export const ISSUE_LABEL: Record<ReportCategory, string> = {
  Electrical: "Power", Water: "Water", "Dock repair": "Dock", Facilities: "Facilities", Safety: "Safety", Security: "Security", "Neighbor boat": "Another boat", Other: "Other",
};
const ORDER: ReportCategory[] = ["Electrical", "Water", "Dock repair", "Facilities", "Safety", "Security", "Neighbor boat", "Other"];

/** Title for a work order or task made from a report. */
export function reportTitle(r: Pick<CustomerReport, "category" | "message" | "slipId" | "dockId">) {
  const first = r.message.split(/[.!?\n]/)[0].trim();
  const short = first.length > 4 && first.length <= 60 ? first : ISSUE_LABEL[r.category];
  return `${short.charAt(0).toUpperCase()}${short.slice(1)}${r.slipId ? ` at ${r.slipId}` : r.dockId ? ` on dock ${r.dockId}` : ""}`;
}

/** Make a work order from a report and link the two. Returns the work order id. */
export function workOrderFromReport(
  state: State,
  r: CustomerReport,
  me: string,
  add: ReturnType<typeof useStore>["add"],
  update: ReturnType<typeof useStore>["update"],
  log: ReturnType<typeof useStore>["log"],
): string {
  const occ = r.slipId ? occupant(state, r.slipId) : null;
  const customerId = r.customerId ?? occ?.customer?.id ?? null;
  const boatId = occ?.boat && (!r.customerId || occ.boat.ownerId === r.customerId) ? occ.boat.id : state.boats.find((b) => b.ownerId === customerId)?.id ?? null;
  const wo = makeWorkOrder(state, {
    title: reportTitle(r), description: r.message, customerId, boatId, slipId: r.slipId, reportId: r.id, photo: r.photo ?? null,
    priority: r.urgent ? "High" : "Normal", source: "report",
  }, me, uid("wo"), uid("wu"));
  add("workOrders", wo);
  update("reports", r.id, { workOrderId: wo.id, status: "Reviewed" });
  log(`Opened ${wo.number} from a report`, { slipId: r.slipId ?? undefined, customerId: customerId ?? undefined });
  return wo.id;
}

/** "Report an issue" for staff: a quick note that goes to Review, where someone decides what to do with it. */
export function ReportIssueModal({ onClose, slipId: slip0 }: { onClose: () => void; slipId?: string | null }) {
  const { state, add, toast, open } = useStore();
  const { currentId } = useMarinas();
  const me = byId(state.staff, state.currentUserId);
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [location, setLocation] = useState(slip0 ? `slip:${slip0}` : "");
  const [message, setMessage] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const [kind, id] = location.split(":");
  const slipId = kind === "slip" ? id : null;
  const occ = useMemo(() => (slipId ? occupant(state, slipId) : null), [slipId, state]);

  const pick = (f: File | null) => {
    const problem = f ? checkFile(f) : null;
    setError(problem ?? "");
    if (preview) URL.revokeObjectURL(preview);
    setFile(problem ? null : f);
    setPreview(f && !problem && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  };

  const save = async () => {
    setTried(true);
    setError("");
    if (!category || !message.trim()) return;
    setBusy(true);
    try {
      const photo = file ? (await uploadFile(currentId, "staff/reports", file)).path : null;
      const r: CustomerReport = {
        id: uid("rp"), customerId: occ?.customer?.id ?? null, reporterName: me?.name ?? "Staff",
        slipId, dockId: kind === "slip" ? id[0] : kind === "dock" ? id : null, category, message: message.trim(),
        status: "New", taskId: null, createdAt: nowISO(), source: "staff", staffId: state.currentUserId, photo, urgent,
      };
      add("reports", r);
      toast("Sent to Review", { label: "View", run: () => open({ type: "report", id: r.id }) });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Report an issue" onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={() => void save()}><Send />{busy ? "Sending…" : "Send to Review"}</button>
        </>
      }>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        {error && <div className="alert red" style={{ gridColumn: "1 / -1", marginBottom: 0 }}>{error}</div>}
        <Field label="What kind of issue?" span error={tried && !category}>
          <div className="choice-row">
            {ORDER.map((c) => <button key={c} type="button" className={`pill ${category === c ? "active" : ""}`} onClick={() => setCategory(c)}>{ISSUE_LABEL[c]}</button>)}
          </div>
        </Field>
        <Field label="Where" span>
          <select value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="">Marina wide</option>
            {state.docks.map((d) => (
              <optgroup key={d.id} label={d.name}>
                <option value={`dock:${d.id}`}>On {d.name}</option>
                {state.slips.filter((s) => s.dockId === d.id).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })).map((s) => { const o = occupant(state, s.id); return <option key={s.id} value={`slip:${s.id}`}>Slip {s.id}{o ? ` · ${o.boat.name}` : ""}</option>; })}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="What's wrong?" span error={tried && !message.trim()}>
          <textarea autoFocus value={message} onChange={(e) => setMessage(e.target.value)} rows={3} placeholder="Pedestal breaker keeps tripping" />
        </Field>
        <Field label="Photo" span>
          {file ? (
            <div className="photo-chip">
              {preview ? <img src={preview} alt="" /> : <Camera />}
              <span className="grow">{file.name}</span>
              <button type="button" className="icon-btn plain" aria-label="Remove photo" onClick={() => pick(null)}><X /></button>
            </div>
          ) : (
            <FileDrop accept="image/*" icon={<Camera />} label="Drop a photo here, or click to choose (optional)" onFile={pick} />
          )}
        </Field>
        <div className="access-list" style={{ gridColumn: "1 / -1" }}>
          <div className="access-row">
            <div className="grow"><div className="cell-main">Needs attention today</div><div className="small muted">Shows at the top of Review, marked urgent.</div></div>
            <button type="button" role="switch" aria-checked={urgent} aria-label="Needs attention today" className={`switch ${urgent ? "on" : ""}`} onClick={() => setUrgent(!urgent)}><span /></button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
