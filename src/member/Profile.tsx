import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, LogOut, Plus, Sailboat } from "lucide-react";
import { memberSignOut, useMember } from "./MemberApp";
import { CATEGORY_LABEL, FileView, fmtWhen, SheetForm } from "./ui";
import { ReportSheet, RequestStatus } from "./Home";

export function MemberProfile() {
  const { portal: p, api, act } = useMember();
  const nav = useNavigate();
  const [phone, setPhone] = useState(p.me.phone);
  const [city, setCity] = useState(p.me.city);
  const [emergencyName, setEmergencyName] = useState(p.me.emergencyName);
  const [emergencyPhone, setEmergencyPhone] = useState(p.me.emergencyPhone);
  const [notifyEmail, setNotifyEmail] = useState(p.me.notifyEmail);
  const since = p.me.since ? new Date(`${p.me.since}T12:00:00`).getFullYear() : null;
  return (
    <>
      <div className="mb-hello">
        <h1>{p.me.firstName} {p.me.lastName}</h1>
        <p>{since ? `Member since ${since}` : p.marina.name}</p>
      </div>

      {p.boats.length > 0 && (
        <>
          <h2 className="mb-h2">Your boats</h2>
          <div className="mb-card flush">
            {p.boats.map((b) => (
              <div key={b.id} className="mb-row" style={{ cursor: "default" }}>
                <span className="doc-ic"><Sailboat /></span>
                <span className="grow">
                  <b>{b.name}</b>
                  <small>{[b.make, b.year || null, b.length ? `${b.length} ft` : null, b.beam ? `${b.beam} ft beam` : null, b.draft ? `${b.draft} ft draft` : null].filter(Boolean).join(" · ")}</small>
                  {b.registration && <small>Registration {b.registration}</small>}
                </span>
                {b.slipId && <span className="status-pill sp-blue">Slip {b.slipId}</span>}
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="mb-h2">Your details</h2>
      <div className="mb-card">
        <SheetForm submitLabel="Save" onSubmit={() => act(() => api.updateProfile({ phone, city, emergencyName, emergencyPhone, notifyEmail }), "Saved")}>
          <div className="cp-field">
            <label htmlFor="em">Email <span>To change it, ask the marina office</span></label>
            <input id="em" value={p.me.email} readOnly style={{ background: "var(--bg)", color: "var(--ink-muted)" }} />
          </div>
          <div className="mb-two">
            <div className="cp-field"><label htmlFor="ph">Cell phone</label><input id="ph" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" /></div>
            <div className="cp-field"><label htmlFor="ci">Home town</label><input id="ci" value={city} onChange={(e) => setCity(e.target.value)} /></div>
          </div>
          <div className="cp-field">
            <label htmlFor="en">Emergency contact <span>Someone we can call if we can't reach you</span></label>
            <input id="en" value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} placeholder="Name" />
            <input type="tel" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Phone number" aria-label="Emergency contact phone" />
          </div>
          <div className="mb-switch-row">
            <div className="grow"><b>Email me updates</b><small>Service progress, estimates and insurance reminders</small></div>
            <button type="button" role="switch" aria-checked={notifyEmail} aria-label="Email me updates" className={`switch ${notifyEmail ? "on" : ""}`} onClick={() => setNotifyEmail((v) => !v)}><span /></button>
          </div>
        </SheetForm>
      </div>

      <div className="mb-card flush" style={{ marginTop: 16 }}>
        <button className="mb-row" onClick={() => nav("/member/requests")}><span className="doc-ic"><AlertTriangle /></span><span className="grow"><b>Your reports</b><small>Issues you've told the marina about</small></span></button>
        <button className="mb-row" onClick={() => void memberSignOut().then(() => nav("/member/login"))}><span className="doc-ic"><LogOut /></span><span className="grow"><b>Sign out</b></span></button>
      </div>
    </>
  );
}

export function MemberRequests() {
  const { portal: p } = useMember();
  const nav = useNavigate();
  const [reporting, setReporting] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <button className="cp-back" onClick={() => nav(-1)}><ArrowLeft />Back</button>
      <div className="mb-hello"><h1>Your reports</h1><p>What you've told the marina, and where it stands.</p></div>
      <button className="cp-btn" onClick={() => setReporting(true)} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}><Plus size={20} />Report an issue</button>
      <div className="mb-card flush">
        {p.requests.length === 0 && <div className="mb-empty">Nothing reported yet.</div>}
        {p.requests.map((r) => (
          <div key={r.id}>
            <button className="mb-row" onClick={() => setOpen(open === r.id ? null : r.id)}>
              <span className="doc-ic"><AlertTriangle /></span>
              <span className="grow"><b>{r.message}</b><small>{CATEGORY_LABEL[r.category] ?? r.category}{r.slipId ? ` · Slip ${r.slipId}` : ""} · {fmtWhen(r.createdAt)}</small></span>
              <RequestStatus r={r} />
            </button>
            {open === r.id && r.photo && <div style={{ padding: "0 18px 16px" }}><FileView path={r.photo} mime="image/jpeg" alt="Photo" /></div>}
          </div>
        ))}
      </div>
      {reporting && <ReportSheet onClose={() => setReporting(false)} />}
    </>
  );
}
