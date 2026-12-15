import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Lock, Plus } from "lucide-react";
import { useStore, uid } from "../data/store";
import type { RateCard, Staff } from "../data/types";
import { estimate, ratesOf } from "../lib/rates";
import { usd } from "../components/Quote";
import { Avatar, Confirm, Field, Modal, PageHead, Pill } from "../components/ui";
import { hasDemo, isEmptyMarina } from "../data/demo";
import { isCloud } from "../lib/supabase";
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
      <PageHead title="Marina" />
      <div className="card card-pad settings-card">
        <div className="form-grid">
          <Field label="Marina name" span><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Address" span><input value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} /></Field>
          <Field label="Office phone"><input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
          <Field label="Office email"><input value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        </div>
        <SaveBar dirty={dirty} onReset={() => setV(pick())} onSave={() => { setSettings(v); toast("Marina details saved"); }} />
      </div>
      <SampleData />
    </>
  );
}

/**
 * The Golden Tide sample marina. Add it to this marina (beside any docks already here), remove it, or on this device start over with it.
 */
function SampleData() {
  const { state, resetData, removeSampleData, addSampleData, toast } = useStore();
  const [ask, setAsk] = useState<"remove" | "load" | "add" | null>(null);
  const present = hasDemo(state);
  const canAdd = !present;
  const empty = isEmptyMarina(state);
  return (
    <div className="card card-pad settings-card" style={{ marginTop: 16 }}>
      <div className="form-section" style={{ marginBottom: 0 }}>
        <h3>Sample data</h3>
        <p style={{ margin: "0 0 14px", color: "var(--ink-muted)", lineHeight: 1.6 }}>
          {present ? "The sample marina's docks, members, boats, reservations and other records are in the app." : "Add sample docks, members, boats and reservations to try every page. You can remove it all later."}
        </p>
        <div className="row" style={{ gap: 8 }}>
          {present && <button className="btn danger" onClick={() => setAsk("remove")}>Remove sample data</button>}
          {canAdd && <button className="btn primary" onClick={() => setAsk("add")}>Add sample data</button>}
          {!isCloud && <button className="btn" onClick={() => setAsk("load")}>Start over with sample data</button>}
        </div>
      </div>
      {ask === "remove" && (
        <Confirm title="Remove sample data?" danger confirmLabel="Remove" onClose={() => setAsk(null)}
          text="This removes the sample docks and slips, members, boats, reservations, tasks, dock walks, float plans, leads, contacts and activity. Anything you added yourself stays."
          onConfirm={() => { removeSampleData(); toast("Sample data removed"); }} />
      )}
      {ask === "load" && (
        <Confirm title="Start over with sample data?" danger confirmLabel="Start over" onClose={() => setAsk(null)}
          text="Everything in the app on this device is replaced with the sample marina."
          onConfirm={() => { resetData(); toast("Sample marina loaded"); }} />
      )}
      {ask === "add" && (
        <Confirm title="Add sample data?" confirmLabel="Add sample data" onClose={() => setAsk(null)}
          text={`Adds 3 docks with 60 slips, 38 members with their boats, guest reservations, tasks, dock walks, float plans, leads and contacts to this marina.${empty ? "" : " Your own records stay, and the sample docks go next to yours."}${isCloud ? " Everyone on your team will see them." : ""}`}
          onConfirm={() => { addSampleData(); toast("Sample data added"); }} />
      )}
    </div>
  );
}

export function SettingsPreferences() {
  const { state, setSettings, toast } = useStore();
  const pick = () => ({
    checkInTime: state.settings.checkInTime, checkOutTime: state.settings.checkOutTime, walkReminderDays: state.settings.walkReminderDays,
    requireInsurance: state.settings.requireInsurance ?? false, insuranceMinimum: state.settings.insuranceMinimum ?? 0,
    docReminderDays: state.settings.docReminderDays ?? 30, memberSelfSignup: state.settings.memberSelfSignup ?? false,
  });
  const Toggle = ({ on, set, label, sub }: { on: boolean; set: (v: boolean) => void; label: string; sub: string }) => (
    <div className="access-row">
      <div className="grow"><div className="cell-main">{label}</div><div className="small muted">{sub}</div></div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch ${on ? "on" : ""}`} onClick={() => set(!on)}><span /></button>
    </div>
  );
  const [v, setV] = useState(pick);
  const dirty = JSON.stringify(v) !== JSON.stringify(pick());
  return (
    <>
      <PageHead title="Preferences" />
      <div className="card card-pad settings-card">
        <div className="form-section">
          <h3>Reservations</h3>
          <p className="small muted" style={{ margin: "-4px 0 14px" }}>Prices are set on the <Link to="/settings/rates" className="link" style={{ fontSize: "inherit" }}>Rates</Link> page.</p>
          <div className="form-grid three">
            <Field label="Check-in time"><input type="time" value={v.checkInTime} onChange={(e) => setV({ ...v, checkInTime: e.target.value })} /></Field>
            <Field label="Check-out time"><input type="time" value={v.checkOutTime} onChange={(e) => setV({ ...v, checkOutTime: e.target.value })} /></Field>
          </div>
        </div>
        <div className="form-section">
          <h3>Dock walks</h3>
          <div className="form-grid three">
            <Field label="Walk each dock every"><div className="unit"><input type="number" min={1} value={v.walkReminderDays} onChange={(e) => setV({ ...v, walkReminderDays: Number(e.target.value) })} /><span>days</span></div></Field>
          </div>
        </div>
        <div className="form-section">
          <h3>Insurance and documents</h3>
          <div className="access-list" style={{ marginBottom: 16 }}>
            <Toggle on={v.requireInsurance} set={(x) => setV({ ...v, requireInsurance: x })} label="Slip holders must have insurance" sub="Members without a valid certificate show up on the Dashboard and in Documents." />
          </div>
          <div className="form-grid three">
            <Field label="Minimum liability coverage" hint="Leave at 0 for no minimum."><div className="unit"><input type="number" min={0} step={50000} value={v.insuranceMinimum} onChange={(e) => setV({ ...v, insuranceMinimum: Math.max(0, Number(e.target.value)) })} /><span>$</span></div></Field>
            <Field label="Remind members before expiry" hint="Members and staff are reminded this many days ahead."><div className="unit"><input type="number" min={1} max={120} value={v.docReminderDays} onChange={(e) => setV({ ...v, docReminderDays: Math.min(120, Math.max(1, Number(e.target.value) || 30)) })} /><span>days</span></div></Field>
          </div>
        </div>
        <div className="form-section">
          <h3>Member app</h3>
          <div className="access-list">
            <Toggle on={v.memberSelfSignup} set={(x) => setV({ ...v, memberSelfSignup: x })} label="Members can sign up on their own" sub="Anyone whose email matches a member here can create a login. When off, members need an invitation from you." />
          </div>
        </div>
        <SaveBar dirty={dirty} onReset={() => setV(pick())} onSave={() => { setSettings(v); toast("Preferences saved"); }} />
      </div>
    </>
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
      <PageHead title="Users & Access" actions={<button className="btn primary" onClick={() => setEdit("new")}><Plus />{isCloud ? "Invite someone" : "Add user"}</button>} />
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
        <Field label="Email" span={!!invite && !user} error={tried && !ok && !!v.name.trim()}>
          <input type="email" readOnly={!!invite && !!user} value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        </Field>
        {!(invite && !user) && <Field label="Phone"><input type="tel" readOnly={lockDetails} value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>}
        <Field label="Role" span hint={isSelf ? "You can't change your own role." : undefined}>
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

/* ================= RATES ================= */
type RateDraft = Record<Exclude<keyof RateCard, "seasonLabel" | "longStayDiscounts">, string> & { seasonLabel: string; longStayDiscounts: boolean };
const toDraft = (c: RateCard): RateDraft => {
  const out = {} as Record<string, string | boolean>;
  for (const [k, v] of Object.entries(c)) out[k] = typeof v === "number" ? String(v) : v;
  return out as RateDraft;
};
const fromDraft = (d: RateDraft): RateCard => {
  const out = {} as Record<string, string | number | boolean>;
  for (const [k, v] of Object.entries(d)) out[k] = typeof v === "string" && k !== "seasonLabel" ? Math.max(0, Math.round((Number(v) || 0) * 100) / 100) : v;
  return out as unknown as RateCard;
};

/** Each marina's own prices: they price new reservations, the quick quote and work order labor. */
export function SettingsRates() {
  const { state, setSettings, toast } = useStore();
  const saved = ratesOf(state.settings);
  const [d, setD] = useState<RateDraft>(() => toDraft(saved));
  const card = fromDraft(d);
  const dirty = JSON.stringify(card) !== JSON.stringify(saved) || !state.settings.rates;
  const [len, setLen] = useState("34");
  const [nights, setNights] = useState("3");
  const L = parseFloat(len) || 0;
  const N = Math.max(1, Math.round(Number(nights) || 1));

  const num = (k: keyof RateDraft, label: string, unit: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <div className="unit"><input inputMode="decimal" value={d[k] as string} onChange={(e) => setD({ ...d, [k]: e.target.value.replace(/[^\d.]/g, "") })} /><span>{unit}</span></div>
    </Field>
  );

  const examples: { label: string; q: ReturnType<typeof estimate> }[] = L ? [
    { label: `${N} night${N === 1 ? "" : "s"}`, q: estimate(card, { term: "stay", length: L, nights: N, power: "30A" }) },
    { label: "One month", q: estimate(card, { term: "monthly", length: L, months: 1, power: "30A" }) },
    { label: `Season (${card.seasonLabel || "season"})`, q: estimate(card, { term: "seasonal", length: L }) },
    { label: "Annual slip", q: estimate(card, { term: "annual", length: L }) },
  ] : [];

  return (
    <>
      <PageHead title="Rates" sub="Used for new reservations, quotes and service labor. Changing them doesn't change reservations already made." />
      <div className="rates-layout">
        <div className="card card-pad settings-card">
          <div className="form-section">
            <h3>Visiting boats</h3>
            <div className="form-grid three">
              {num("nightly", "Per night", "$/ft")}
              {num("weekly", "Per week", "$/ft", "Used when it's cheaper than nights")}
              {num("monthly", "Per month", "$/ft")}
            </div>
            <div className="access-list" style={{ marginTop: 16 }}>
              <div className="access-row">
                <div className="grow"><div className="cell-main">Weekly and monthly prices for longer stays</div><div className="small muted">A 9-night stay is priced as a week plus 2 nights, if that's cheaper.</div></div>
                <button type="button" role="switch" aria-checked={d.longStayDiscounts} aria-label="Weekly and monthly prices" className={`switch ${d.longStayDiscounts ? "on" : ""}`} onClick={() => setD({ ...d, longStayDiscounts: !d.longStayDiscounts })}><span /></button>
              </div>
            </div>
          </div>
          <div className="form-section">
            <h3>Slip holders</h3>
            <div className="form-grid three">
              {num("seasonal", "Season", "$/ft")}
              <Field label="Season runs"><input value={d.seasonLabel} onChange={(e) => setD({ ...d, seasonLabel: e.target.value })} placeholder="May to October" /></Field>
              {num("annual", "Annual", "$/ft")}
            </div>
          </div>
          <div className="form-section">
            <h3>Shore power, per night</h3>
            <div className="form-grid three">
              {num("power30", "30 amp", "$")}
              {num("power50", "50 amp", "$")}
              {num("power100", "100 amp", "$")}
            </div>
          </div>
          <div className="form-section">
            <h3>Other</h3>
            <div className="form-grid three">
              {num("minLength", "Minimum length", "ft", "Smaller boats pay for this length")}
              {num("multihullPct", "Multihull extra", "%", "Added to the slip fee")}
              {num("taxPct", "Tax", "%")}
              {num("laborRate", "Service labor", "$/h", "For new work orders")}
            </div>
          </div>
          <SaveBar dirty={dirty} onReset={() => setD(toDraft(saved))} onSave={() => { setSettings({ rates: card, transientRate: card.nightly }); toast("Rates saved"); }} />
        </div>

        <div className="card card-pad rates-preview">
          <h3 className="card-h3">See what a boat pays</h3>
          <div className="form-grid" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 16 }}>
            <Field label="Boat length"><div className="unit"><input inputMode="decimal" value={len} onChange={(e) => setLen(e.target.value)} /><span>ft</span></div></Field>
            <Field label="Nights"><input inputMode="numeric" value={nights} onChange={(e) => setNights(e.target.value)} /></Field>
          </div>
          {examples.length === 0 ? <div className="empty-inline">Enter a length.</div> : examples.map((x) => (
            <div key={x.label} className="rate-example"><span>{x.label}</span><b>{usd(x.q.total)}</b></div>
          ))}
          <p className="small muted" style={{ marginTop: 12 }}>Nights and month include 30 amp power. Prices update as you type, before you save.</p>
        </div>
      </div>
    </>
  );
}
