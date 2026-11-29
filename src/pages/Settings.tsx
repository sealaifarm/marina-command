import { useCallback, useEffect, useState } from "react";
import { Anchor, Check, Lock, Pencil, Plus, QrCode as QrCodeIcon, Sailboat, UserPlus } from "lucide-react";
import { useStore, uid } from "../data/store";
import type { Boat, Customer, Dock, Power, Slip, Staff } from "../data/types";
import { slipStatus, STATUS_META } from "../data/selectors";
import { Avatar, Empty, Field, Modal, PageHead, Pill } from "../components/ui";
import { isCloud } from "../lib/supabase";
import { customerPageUrl, QrPanel } from "../components/QrCode";
import { EditModal } from "../components/EditModal";
import { boatFields, customerFields } from "../components/details/Records";
import { timeAgoLc } from "../lib/date";
import { useMarinas } from "../components/CloudGate";
import { cancelInvitation, listInvitations, resendInvitation, sendInvitation, type Invitation } from "../data/cloud";
import { accessSummary, ACCESS_MODULES, allowedPages, isManager, ROLE_DEFAULTS } from "../lib/access";

function SaveBar({ dirty, onSave, onReset }: { dirty: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <div className="row" style={{ justifyContent: "flex-end", marginTop: 20 }}>
      <button className="btn ghost" disabled={!dirty} onClick={onReset}>Undo changes</button>
      <button className="btn primary" disabled={!dirty} onClick={onSave}>Save</button>
    </div>
  );
}

export function SettingsMarina() {
  const { state, setSettings, toast } = useStore();
  const pick = () => ({ name: state.settings.name, address: state.settings.address, phone: state.settings.phone, email: state.settings.email });
  const [v, setV] = useState(pick);
  const dirty = JSON.stringify(v) !== JSON.stringify(pick());
  return (
    <>
      <PageHead title="Marina" sub="Your marina's details." />
      <div className="card card-pad settings-card">
        <div className="form-grid">
          <Field label="Marina name" span><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Address" span><input value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} /></Field>
          <Field label="Office phone"><input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
          <Field label="Office email"><input value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        </div>
        <SaveBar dirty={dirty} onReset={() => setV(pick())} onSave={() => { setSettings(v); toast("Marina details saved"); }} />
      </div>
    </>
  );
}

export function SettingsPreferences() {
  const { state, setSettings, toast } = useStore();
  const pick = () => ({ checkInTime: state.settings.checkInTime, checkOutTime: state.settings.checkOutTime, transientRate: state.settings.transientRate, walkReminderDays: state.settings.walkReminderDays });
  const [v, setV] = useState(pick);
  const dirty = JSON.stringify(v) !== JSON.stringify(pick());
  return (
    <>
      <PageHead title="Preferences" sub="Defaults used across reservations and dock walks." />
      <div className="card card-pad settings-card">
        <div className="form-section">
          <h3>Reservations</h3>
          <div className="form-grid three">
            <Field label="Check-in time"><input type="time" value={v.checkInTime} onChange={(e) => setV({ ...v, checkInTime: e.target.value })} /></Field>
            <Field label="Check-out time"><input type="time" value={v.checkOutTime} onChange={(e) => setV({ ...v, checkOutTime: e.target.value })} /></Field>
            <Field label="Guest rate" hint="Per foot, per night"><div className="unit"><input type="number" step="0.25" value={v.transientRate} onChange={(e) => setV({ ...v, transientRate: Number(e.target.value) })} /><span>$</span></div></Field>
          </div>
        </div>
        <div className="form-section">
          <h3>Dock walks</h3>
          <div className="form-grid three">
            <Field label="Walk each dock every" hint="Docks show as due after this"><div className="unit"><input type="number" min={1} value={v.walkReminderDays} onChange={(e) => setV({ ...v, walkReminderDays: Number(e.target.value) })} /><span>days</span></div></Field>
          </div>
        </div>
        <SaveBar dirty={dirty} onReset={() => setV(pick())} onSave={() => { setSettings(v); toast("Preferences saved"); }} />
      </div>
    </>
  );
}

export function SettingsDocks() {
  const { state, update, add, log } = useStore();
  const [dock, setDock] = useState(state.docks[0]?.id ?? "A");
  const [edit, setEdit] = useState<Slip | "new" | null>(null);
  const [addingDock, setAddingDock] = useState(false);
  const slips = state.slips.filter((s) => s.dockId === dock).sort((a, b) => a.number - b.number);
  const d = state.docks.find((x) => x.id === dock);
  const dockModal = addingDock && (
    <AddDock
      taken={state.docks.map((x) => x.id)}
      onClose={() => setAddingDock(false)}
      onSave={(newDock, newSlips) => {
        add("docks", newDock);
        newSlips.forEach((sl) => add("slips", sl));
        log(`Added ${newDock.name} with ${newSlips.length} slips`);
        setDock(newDock.id);
      }}
    />
  );
  if (!state.docks.length) {
    return (
      <>
        <PageHead title="Docks & Slips" sub="Slip sizes and services. These drive the map and slip recommendations." />
        <div className="card"><Empty icon={<Anchor />} text="Add your first dock to see it on the marina map." action={<button className="btn primary" onClick={() => setAddingDock(true)}><Plus />Add a dock</button>} /></div>
        {dockModal}
      </>
    );
  }
  return (
    <>
      <PageHead title="Docks & Slips" sub="Slip sizes and services. These drive the map and slip recommendations." actions={<button className="btn" onClick={() => setAddingDock(true)}><Plus />Add a dock</button>} />
      {dockModal}
      <div className="filters">
        <div className="seg">
          {state.docks.map((x) => <button key={x.id} className={dock === x.id ? "on" : ""} onClick={() => setDock(x.id)}>{x.name}</button>)}
        </div>
        <span className="spacer" />
        <button className="btn" onClick={() => setEdit("new")}><Plus />Add slip to {d?.name}</button>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 700 }}>
            <thead><tr><th>Slip</th><th>Length</th><th className="hide-sm">Beam</th><th className="hide-sm">Depth</th><th>Power</th><th className="hide-sm">Type</th><th className="hide-sm">Status</th><th /></tr></thead>
            <tbody>
              {slips.map((s) => {
                const m = STATUS_META[slipStatus(state, s)];
                return (
                  <tr key={s.id} onClick={() => setEdit(s)}>
                    <td className="cell-main">{s.id}</td>
                    <td>{s.length} ft</td><td className="hide-sm">{s.width} ft</td><td className="hide-sm">{s.depth} ft</td>
                    <td>{s.power.join(" / ")}</td>
                    <td className="hide-sm">{s.type === "transient" ? "Guest" : "Annual"}</td>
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
          slip={edit === "new" ? null : edit}
          dockId={dock}
          autoLabel={edit === "new" ? undefined : STATUS_META[slipStatus(state, { ...edit, maintenance: undefined, statusOverride: undefined })].label}
          onClose={() => setEdit(null)}
          onSave={(v) => {
            if (edit === "new") {
              const n = Math.max(0, ...slips.map((s) => s.number)) + 1;
              const s: Slip = { id: `${dock}-${String(n).padStart(2, "0")}`, dockId: dock, number: n, side: n % 2 ? "left" : "right", notes: "", ...v };
              add("slips", s);
              log(`Added slip ${s.id}`, { slipId: s.id });
            } else {
              update("slips", edit.id, v);
              const before = edit.maintenance ? "Unavailable" : edit.statusOverride ?? "auto";
              const after = v.maintenance ? "Unavailable" : v.statusOverride ?? "auto";
              if (before !== after) log(after === "auto" ? `Slip ${edit.id} status back to automatic` : `Set slip ${edit.id} to ${after === "temp" ? "Temporarily available" : after === "occupied" ? "Occupied" : "Unavailable"}${v.maintenance && v.maintenance !== "Unavailable" ? `: ${v.maintenance}` : v.statusNote ? `: ${v.statusNote}` : ""}`, { slipId: edit.id });
            }
          }}
        />
      )}
    </>
  );
}

function AddDock({ taken, onClose, onSave }: { taken: string[]; onClose: () => void; onSave: (d: Dock, slips: Slip[]) => void }) {
  const next = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").find((l) => !taken.includes(l)) ?? `${taken.length + 1}`;
  const [v, setV] = useState({ id: next, count: 10, length: 40, width: 15, depth: 8, power: ["30A"] as Power[], type: "annual" as Slip["type"] });
  const idTaken = taken.includes(v.id.trim().toUpperCase());
  const ok = v.id.trim() && !idTaken && v.count > 0 && v.count <= 200 && v.length > 0 && v.power.length > 0;
  const togglePower = (p: Power) => setV({ ...v, power: v.power.includes(p) ? v.power.filter((x) => x !== p) : ([...v.power, p].sort() as Power[]) });
  const save = () => {
    const id = v.id.trim().toUpperCase();
    const dock: Dock = { id, name: `Dock ${id}`, description: v.type === "transient" ? "Guest dock" : `Boats up to ${v.length} ft` };
    const slips: Slip[] = Array.from({ length: v.count }, (_, i) => ({
      id: `${id}-${String(i + 1).padStart(2, "0")}`, dockId: id, number: i + 1, side: i % 2 === 0 ? "left" : "right",
      length: v.length, width: v.width, depth: v.depth, power: v.power, water: true, type: v.type, notes: "",
    }));
    onSave(dock, slips);
    onClose();
  };
  return (
    <Modal title="Add a dock" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>Add dock</button></>}>
      <div className="form-grid" style={{ paddingBottom: 6 }}>
        <Field label="Dock letter" error={idTaken} hint={idTaken ? "There's already a dock with this letter." : undefined}>
          <input value={v.id} maxLength={3} onChange={(e) => setV({ ...v, id: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Number of slips"><input type="number" min={1} max={200} value={v.count} onChange={(e) => setV({ ...v, count: Number(e.target.value) })} /></Field>
      </div>
      <div className="form-section" style={{ marginTop: 18 }}>
        <h3>Every slip on this dock</h3>
        <div className="form-grid three" style={{ paddingBottom: 6 }}>
          <Field label="Max length"><div className="unit"><input type="number" value={v.length} onChange={(e) => setV({ ...v, length: Number(e.target.value) })} /><span>ft</span></div></Field>
          <Field label="Max beam"><div className="unit"><input type="number" value={v.width} onChange={(e) => setV({ ...v, width: Number(e.target.value) })} /><span>ft</span></div></Field>
          <Field label="Depth"><div className="unit"><input type="number" step="0.5" value={v.depth} onChange={(e) => setV({ ...v, depth: Number(e.target.value) })} /><span>ft</span></div></Field>
        </div>
        <div className="form-grid" style={{ padding: "12px 0 6px" }}>
          <Field label="Shore power">
            <div className="choice-row">{(["30A", "50A", "100A"] as Power[]).map((p) => <button key={p} className={`pill ${v.power.includes(p) ? "active" : ""}`} onClick={() => togglePower(p)}>{p}</button>)}</div>
          </Field>
          <Field label="Use">
            <div className="seg fill">
              <button className={v.type === "annual" ? "on" : ""} onClick={() => setV({ ...v, type: "annual" })}>Annual</button>
              <button className={v.type === "transient" ? "on" : ""} onClick={() => setV({ ...v, type: "transient" })}>Guest</button>
            </div>
          </Field>
        </div>
        <p className="small muted" style={{ margin: "8px 0 14px" }}>You can change any slip afterwards.</p>
      </div>
    </Modal>
  );
}

type StatusChoice = "auto" | "temp" | "occupied" | "unavailable";
type SlipPatch = Pick<Slip, "length" | "width" | "depth" | "power" | "type" | "water" | "maintenance" | "statusOverride" | "statusNote" | "tempUntil">;

function SlipEditor({ slip, dockId, autoLabel, onClose, onSave }: { slip: Slip | null; dockId: string; autoLabel?: string; onClose: () => void; onSave: (v: SlipPatch) => void }) {
  const [v, setV] = useState({ length: slip?.length ?? 40, width: slip?.width ?? 15, depth: slip?.depth ?? 8, power: slip?.power ?? (["30A"] as Power[]), type: slip?.type ?? (dockId === "D" ? "transient" : "annual"), water: slip?.water ?? true });
  const startStatus: StatusChoice = slip?.maintenance ? "unavailable" : slip?.statusOverride === "occupied" ? "occupied" : slip?.statusOverride === "temp" || slip?.statusOverride === "vacant" ? "temp" : "auto";
  const [status, setStatus] = useState<StatusChoice>(startStatus);
  const [note, setNote] = useState(slip?.maintenance && slip.maintenance !== "Unavailable" ? slip.maintenance : slip?.statusNote ?? "");
  const [until, setUntil] = useState(slip?.tempUntil ?? "");
  const save = () => {
    onSave({
      ...v,
      maintenance: status === "unavailable" ? note.trim() || "Unavailable" : undefined,
      statusOverride: status === "temp" || status === "occupied" ? status : undefined,
      statusNote: status === "temp" || status === "occupied" ? note.trim() || undefined : undefined,
      tempUntil: status === "temp" && until ? until : undefined,
    });
    onClose();
  };
  const statusLabels: [StatusChoice, string][] = [["auto", "Automatic"], ["temp", "Temporarily available"], ["occupied", "Occupied"], ["unavailable", "Unavailable"]];
  const togglePower = (p: Power) => setV({ ...v, power: v.power.includes(p) ? v.power.filter((x) => x !== p) : [...v.power, p].sort() as Power[] });
  return (
    <Modal title={slip ? `Slip ${slip.id}` : "New slip"} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!v.power.length || !v.length} onClick={save}>Save</button></>}>
      {slip && (
        <div className="form-section">
          <h3>Status</h3>
          <div className="seg fill role-seg status-seg">
            {statusLabels.map(([k, l]) => <button key={k} className={status === k ? "on" : ""} onClick={() => setStatus(k)}>{l}</button>)}
          </div>
          <div className="small muted" style={{ margin: "8px 0 0" }}>
            {status === "auto" ? `Follows the boat in the slip, reservations and float plans. Right now: ${autoLabel}.`
              : status === "unavailable" ? "Not offered for reservations until you change it back."
              : status === "temp" ? "The usual boat is away. The slip can be booked, and staff see a reminder to use discretion."
              : "Shown as taken and not offered for reservations."}
          </div>
          {status === "temp" && (
            <div className="field" style={{ marginTop: 12 }}>
              <label>Available until</label>
              <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
              <div className="hint">{until ? "Goes back to normal after this day." : "Leave empty to keep it until you change it."}</div>
            </div>
          )}
          {status !== "auto" && (
            <div className="field" style={{ marginTop: 12 }}>
              <label>Note</label>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={status === "unavailable" ? "Pedestal repair" : status === "temp" ? "Owner away for the winter" : "Visiting boat, no reservation"} />
            </div>
          )}
        </div>
      )}
      <div className="form-grid three" style={{ paddingBottom: 6 }}>
        <Field label="Max length"><div className="unit"><input type="number" value={v.length} onChange={(e) => setV({ ...v, length: Number(e.target.value) })} /><span>ft</span></div></Field>
        <Field label="Max beam"><div className="unit"><input type="number" value={v.width} onChange={(e) => setV({ ...v, width: Number(e.target.value) })} /><span>ft</span></div></Field>
        <Field label="Depth"><div className="unit"><input type="number" step="0.5" value={v.depth} onChange={(e) => setV({ ...v, depth: Number(e.target.value) })} /><span>ft</span></div></Field>
      </div>
      <div className="form-grid" style={{ padding: "12px 0 18px" }}>
        <Field label="Shore power">
          <div className="choice-row">{(["30A", "50A", "100A"] as Power[]).map((p) => <button key={p} className={`pill ${v.power.includes(p) ? "active" : ""}`} onClick={() => togglePower(p)}>{p}</button>)}</div>
        </Field>
        <Field label="Use">
          <div className="seg fill">
            <button className={v.type === "annual" ? "on" : ""} onClick={() => setV({ ...v, type: "annual" })}>Annual</button>
            <button className={v.type === "transient" ? "on" : ""} onClick={() => setV({ ...v, type: "transient" })}>Guest</button>
          </div>
        </Field>
        <Field label="Water">
          <div className="seg fill">
            <button className={v.water ? "on" : ""} onClick={() => setV({ ...v, water: true })}>Yes</button>
            <button className={!v.water ? "on" : ""} onClick={() => setV({ ...v, water: false })}>No</button>
          </div>
        </Field>
      </div>
    </Modal>
  );
}

export function SettingsUsers() {
  const { state, update, add, toast } = useStore();
  const { currentId } = useMarinas();
  const [edit, setEdit] = useState<Staff | "new" | null>(null);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const loadInvites = useCallback(() => { if (isCloud && currentId) listInvitations(currentId).then(setInvites).catch(() => {}); }, [currentId]);
  useEffect(loadInvites, [loadInvites]);

  const invite = async (v: UserDraft): Promise<string | null> => {
    if (state.staff.some((s) => s.email.toLowerCase() === v.email)) return "This person already works here.";
    try {
      await sendInvitation({ marinaId: currentId!, email: v.email, name: v.name, role: v.role, allowed: v.allowed ?? [] });
      toast(`Invitation sent to ${v.email}`);
      loadInvites();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };

  return (
    <>
      <PageHead title="Users & Access" sub="Who can use Marina Command and what they can open." actions={<button className="btn primary" onClick={() => setEdit("new")}><Plus />{isCloud ? "Invite someone" : "Add user"}</button>} />
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 680 }}>
            <thead><tr><th>Name</th><th>Role</th><th className="hide-sm">Can open</th><th className="hide-sm">Status</th><th className="hide-sm" /></tr></thead>
            <tbody>
              {state.staff.map((s) => (
                <tr key={s.id} onClick={() => setEdit(s)} style={!s.active ? { opacity: 0.55 } : undefined}>
                  <td><div className="cell-person"><Avatar name={s.name} /><div><div className="cell-main">{s.name}{s.id === state.currentUserId && <span className="muted small"> · You</span>}</div><div className="cell-sub">{s.email}</div></div></div></td>
                  <td>{s.role}</td>
                  <td className="small hide-sm">{accessSummary(s)}{isManager(s) && <span className="muted"> · Settings</span>}</td>
                  <td className="hide-sm">{s.active ? <Pill cls="sp-green">Active</Pill> : <Pill cls="sp-gray">Deactivated</Pill>}</td>
                  <td className="hide-sm" onClick={(e) => e.stopPropagation()}>
                    {s.id !== state.currentUserId && <button className="btn sm ghost" onClick={() => update("staff", s.id, { active: !s.active })}>{s.active ? "Deactivate" : "Reactivate"}</button>}
                  </td>
                </tr>
              ))}
              {invites.map((i) => (
                <tr key={i.id} style={{ cursor: "default" }}>
                  <td><div className="cell-person"><Avatar name={i.full_name || i.email} /><div><div className="cell-main">{i.full_name || i.email}</div><div className="cell-sub">{i.email}</div></div></div></td>
                  <td>{i.role}</td>
                  <td className="small hide-sm muted">{new Date(i.expires_at) < new Date() ? "Invitation expired" : `Invited ${timeAgoLc(i.created_at)}`}</td>
                  <td className="hide-sm"><Pill cls="sp-amber">Invited</Pill></td>
                  <td>
                    <div className="row" style={{ gap: 4, justifyContent: "flex-end" }}>
                      <button className="btn sm ghost" onClick={() => resendInvitation(i.id).then(() => { toast(`Invitation sent again to ${i.email}`); loadInvites(); }).catch((e) => toast((e as Error).message))}>Resend</button>
                      <button className="btn sm ghost danger" onClick={() => cancelInvitation(i.id).then(() => { setInvites((x) => x.filter((y) => y.id !== i.id)); toast("Invitation cancelled"); })}>Cancel</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {edit && (
        <UserEditor
          invite={isCloud}
          user={edit === "new" ? null : edit}
          isSelf={edit !== "new" && edit.id === state.currentUserId}
          onToggleActive={edit !== "new" && edit.id !== state.currentUserId ? () => { update("staff", edit.id, { active: !edit.active }); setEdit(null); } : undefined}
          onClose={() => setEdit(null)}
          onSave={(v) => {
            if (edit === "new") {
              if (isCloud) return invite(v);
              add("staff", { id: uid("st"), active: true, ...v });
            } else update("staff", edit.id, v);
            return null;
          }}
        />
      )}
    </>
  );
}

type UserDraft = Pick<Staff, "name" | "email" | "phone" | "role" | "allowed">;

function UserEditor({ user, isSelf, onClose, onSave, onToggleActive, invite }: {
  user: Staff | null;
  isSelf: boolean;
  onClose: () => void;
  onSave: (v: UserDraft) => string | null | Promise<string | null>;
  onToggleActive?: () => void;
  /** cloud mode: new people get an email invitation; details belong to the person */
  invite?: boolean;
}) {
  const [v, setV] = useState<UserDraft>({
    name: user?.name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    role: user?.role ?? "Dockhand",
    allowed: user ? allowedPages(user) : ROLE_DEFAULTS.Dockhand,
  });
  const [tried, setTried] = useState(false);
  const allowed = v.allowed ?? [];
  const has = (k: string) => allowed.includes(k);
  const setPages = (keys: string[], on: boolean) =>
    setV((o) => ({ ...o, allowed: on ? Array.from(new Set([...(o.allowed ?? []), ...keys])) : (o.allowed ?? []).filter((k) => !keys.includes(k)) }));
  const ok = v.name.trim() && /^\S+@\S+\.\S+$/.test(v.email.trim());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lockDetails = !!invite && !!user && !isSelf;
  const save = async () => {
    setTried(true);
    if (!ok) return;
    setBusy(true);
    const err = await onSave({ ...v, name: v.name.trim(), email: v.email.trim().toLowerCase() });
    setBusy(false);
    if (err) return setError(err);
    onClose();
  };

  return (
    <Modal
      title={user ? "Edit user" : invite ? "Invite someone" : "Add user"}
      onClose={onClose}
      footer={
        <>
          {onToggleActive && user && <button className={`btn ghost left ${user.active ? "danger" : ""}`} onClick={onToggleActive}>{user.active ? "Deactivate" : "Reactivate"}</button>}
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={() => void save()}>{busy ? "One moment…" : user ? "Save" : invite ? "Send invitation" : "Add user"}</button>
        </>
      }
    >
      <div className="form-grid" style={{ paddingBottom: 22 }}>
        {error && <div className="alert red span-2" style={{ gridColumn: "1 / -1", marginBottom: 0 }}>{error}</div>}
        <Field label="Full name" span error={tried && !v.name.trim()}><input autoFocus={!lockDetails} readOnly={lockDetails} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <Field label="Email" span={!!invite && !user} error={tried && !ok && !!v.name.trim()} hint={invite && !user ? "We'll email them a link to create their account and join." : undefined}>
          <input type="email" readOnly={!!invite && !!user} value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        </Field>
        {!(invite && !user) && <Field label="Phone"><input type="tel" readOnly={lockDetails} value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>}
        <Field label="Role" span hint={isSelf ? "You can't change your own role. Ask another manager." : v.role === "Manager" ? "Managers can open Settings, invite people and change anyone's access. You can have more than one." : undefined}>
          <div className="seg fill role-seg">
            {(["Manager", "Office", "Dockhand", "Maintenance"] as Staff["role"][]).map((r) => (
              <button key={r} disabled={isSelf && r !== "Manager"} className={v.role === r ? "on" : ""} onClick={() => setV({ ...v, role: r, allowed: ROLE_DEFAULTS[r] })}>{r}</button>
            ))}
          </div>
        </Field>
      </div>

      <div className="form-section">
        <h3>What they can open</h3>
        <div className="access-list">
          <div className="access-row">
            <div className="grow"><div className="strong">Dashboard</div></div>
            <span className="small muted">Always</span>
          </div>
          {ACCESS_MODULES.map((m) => {
            const keys = m.pages.map((p) => p.key);
            const on = keys.some(has);
            return (
              <div key={m.key} className="access-row">
                <div className="grow">
                  <div className="strong">{m.label}</div>
                  {on && m.pages.length > 1 && (
                    <div className="choice-row" style={{ marginTop: 10 }}>
                      {m.pages.map((p) => (
                        <button key={p.key} type="button" className={`pill sm-pill ${has(p.key) ? "active" : ""}`} onClick={() => setPages([p.key], !has(p.key))}>
                          {has(p.key) && <Check size={13} />}{p.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button type="button" role="switch" aria-checked={on} aria-label={m.label} className={`switch ${on ? "on" : ""}`} onClick={() => setPages(keys, !on)}><span /></button>
              </div>
            );
          })}
          <div className="access-row">
            <div className="grow"><div className="strong">Settings</div></div>
            <span className="small muted row" style={{ gap: 6 }}><Lock size={13} />{v.role === "Manager" ? "Yes, as a manager" : "Managers only"}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function SettingsCustomerPage() {
  const { state } = useStore();
  if (!state.publicCode) {
    return (
      <>
        <PageHead title="Member Page" sub="A QR code your members scan to report problems or file a float plan." />
        <div className="card"><Empty icon={<QrCodeIcon />} text="The member page needs one more database update. Run supabase/migrations/0002_customer_page.sql in Supabase, then refresh." /></div>
      </>
    );
  }
  return (
    <>
      <PageHead title="Member Page" sub="A QR code your members scan to report problems or file a float plan. No app or login needed." />
      <div className="card card-pad">
        <QrPanel url={customerPageUrl(state.publicCode)} title={state.settings.name} subtitle="Need help or going out?" fileName={`${state.settings.name} QR code`} />
        <div className="qr-what">
          <div><b>Report a problem</b>Arrives in Marina → Review.</div>
          <div><b>Going out on the water</b>Arrives in Marina → Float Plans.</div>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 14 }}>Print it for the dock office, gates and restrooms. For a code that fills in a member's name, boat and slip for them, open the member and choose QR code.</p>
    </>
  );
}

export function SettingsMembers() {
  const { state, add, log, open } = useStore();
  const [adding, setAdding] = useState<"member" | "boat" | null>(null);
  const members = [...state.customers].filter((c) => c.kind === "tenant").sort((a, b) => a.lastName.localeCompare(b.lastName));
  return (
    <>
      <PageHead title="Members & Boats" sub="Add members and their boats. Everyone on the team can see them in Members and Boats." />
      <div className="add-cards">
        <button className="card add-card" onClick={() => setAdding("member")}>
          <span className="lc-icon"><UserPlus /></span>
          <span><b>Add a member</b><span className="small muted">Name, phone and email</span></span>
        </button>
        <button className="card add-card" onClick={() => setAdding("boat")} disabled={!members.length}>
          <span className="lc-icon"><Sailboat /></span>
          <span><b>Add a boat</b><span className="small muted">{members.length ? "Size, power and who owns it" : "Add a member first"}</span></span>
        </button>
      </div>
      {adding === "member" && (
        <EditModal
          title="Add a member"
          fields={customerFields}
          initial={{ firstName: "", lastName: "", phone: "", email: "", city: "" }}
          saveLabel="Add member"
          onClose={() => setAdding(null)}
          onSave={(v) => {
            const c = { id: uid("c"), ...(v as object), kind: "tenant", since: new Date().toISOString().slice(0, 10), notes: "" } as Customer;
            add("customers", c);
            log(`Added member ${c.firstName} ${c.lastName}`, { customerId: c.id });
            open({ type: "customer", id: c.id });
          }}
        />
      )}
      {adding === "boat" && (
        <EditModal
          title="Add a boat"
          fields={[{ key: "ownerId", label: "Owner", type: "select", span: true, options: members.map((c) => ({ value: c.id, label: `${c.lastName}, ${c.firstName}` })) }, ...boatFields]}
          initial={{ ownerId: members[0]?.id ?? "", name: "", make: "", type: "Power", year: new Date().getFullYear(), length: "", beam: "", draft: "", power: "30A", registration: "" }}
          saveLabel="Add boat"
          onClose={() => setAdding(null)}
          onSave={(v) => {
            const b = { id: uid("b"), ...(v as object), slipId: null, notes: "" } as Boat;
            add("boats", b);
            log(`Added boat ${b.name}`, { boatId: b.id, customerId: b.ownerId });
            open({ type: "boat", id: b.id });
          }}
        />
      )}
    </>
  );
}
