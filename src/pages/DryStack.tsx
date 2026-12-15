import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ChevronLeft, ChevronRight, Download, MoreHorizontal, Phone, Plus, Search, Ship } from "lucide-react";
import { useStore, uid } from "../data/store";
import { byId, fullName } from "../data/selectors";
import type { Boat, Launch } from "../data/types";
import { addDays, fmtDate, nowISO, parseISO, relDay, today } from "../lib/date";
import {
  boatNow, clockOf, dryBoats, fmtMinutes, fmtTime, isActive, minutesLate, minutesOut, ON_TIME_MIN, timeSlots, askedFor,
} from "../lib/dryStack";
import { Confirm, Empty, Field, Modal, PageHead, Pill, useClickOutside } from "../components/ui";
import { SearchPicker } from "../components/MemberPicker";
import { useCan } from "../components/details/common";

/* ======================= LAUNCHES: the day's board ======================= */

export function LaunchesPage() {
  const { state, update, log, toast } = useStore();
  const can = useCan();
  const t = today();
  const [day, setDay] = useState(t);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Launch | null>(null);
  const [cancelling, setCancelling] = useState<Launch | null>(null);
  const [, tick] = useState(0);
  // keep "late" and "out for" current
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(i); }, []);

  const ofDay = state.launches.filter((l) => l.date === day);
  // a boat still out from an earlier day shows on today's board too
  const stillOut = day === t ? state.launches.filter((l) => l.status === "In water" && l.date < t) : [];
  const queue = ofDay.filter((l) => l.status === "Scheduled").sort((a, b) => a.time.localeCompare(b.time));
  const out = [...stillOut, ...ofDay.filter((l) => l.status === "In water")]
    .sort((a, b) => (a.returningAt ? 0 : 1) - (b.returningAt ? 0 : 1) || (a.backBy ?? "99").localeCompare(b.backBy ?? "99"));
  const done = ofDay.filter((l) => l.status === "Done").sort((a, b) => (b.retrievedAt ?? "").localeCompare(a.retrievedAt ?? ""));
  const coming = out.filter((l) => l.returningAt).length;

  const boatOf = (l: Launch) => byId(state.boats, l.boatId);
  const launch = (l: Launch) => {
    const b = boatOf(l);
    update("launches", l.id, { status: "In water", launchedAt: nowISO(), launchedBy: state.currentUserId });
    log(`Launched ${b?.name ?? "a boat"}`, { boatId: l.boatId, customerId: l.customerId });
    toast(`${b?.name} is in the water`, { label: "Undo", run: () => update("launches", l.id, { status: "Scheduled", launchedAt: null, launchedBy: null }) });
  };
  const retrieve = (l: Launch) => {
    const b = boatOf(l);
    update("launches", l.id, { status: "Done", retrievedAt: nowISO(), retrievedBy: state.currentUserId });
    log(`${b?.name ?? "A boat"} is back in the rack`, { boatId: l.boatId, customerId: l.customerId });
    toast(`${b?.name} is back in ${b?.rackSpot || "the rack"}`, { label: "Undo", run: () => update("launches", l.id, { status: "In water", retrievedAt: null, retrievedBy: null }) });
  };
  const editable = can(["/dry-stack", "/dry-stack/rack"]);

  return (
    <>
      <PageHead title="Launches" actions={editable && <button className="btn primary" onClick={() => setAdding(true)}><Plus />Add launch</button>} />
      <div className="filters">
        <div className="week-nav">
          <button className="icon-btn" aria-label="Day before" onClick={() => setDay(addDays(day, -1))}><ChevronLeft /></button>
          <b>{["Today", "Tomorrow", "Yesterday"].includes(relDay(day)) ? `${relDay(day)}, ${fmtDate(day)}` : fmtDate(day, { weekday: true })}</b>
          <button className="icon-btn" aria-label="Day after" onClick={() => setDay(addDays(day, 1))}><ChevronRight /></button>
          {day !== t && <button className="btn sm ghost" onClick={() => setDay(t)}>Today</button>}
        </div>
      </div>

      <div className="ds-board">
        <section className="ds-col">
          <div className="ds-col-head"><ArrowUpFromLine />To launch<span className="count-chip">{queue.length}</span></div>
          {queue.map((l) => (
            <LaunchCard key={l.id} l={l} editable={editable}
              action={<button className="btn primary ds-go" onClick={() => launch(l)}>Launched</button>}
              menu={[["Change time", () => setEditing(l)], ["Cancel launch", () => setCancelling(l)]]} />
          ))}
          {!queue.length && <div className="ds-empty">{ofDay.length ? "Everyone's out." : day < t ? "No launches." : "No launches yet."}</div>}
        </section>
        <section className="ds-col">
          <div className="ds-col-head"><Ship />In the water<span className="count-chip">{out.length}</span>{coming > 0 && <span className="ds-coming">{coming} heading back</span>}</div>
          {out.map((l) => (
            <LaunchCard key={l.id} l={l} editable={editable}
              action={<button className={`btn ds-go ${l.returningAt ? "primary" : ""}`} onClick={() => retrieve(l)}><ArrowDownToLine />Back in rack</button>}
              menu={[["Undo launch", () => update("launches", l.id, { status: "Scheduled", launchedAt: null, launchedBy: null, returningAt: null })]]} />
          ))}
          {!out.length && <div className="ds-empty">Nobody's out.</div>}
        </section>
      </div>

      {done.length > 0 && (
        <div className="card" style={{ marginTop: 18 }}>
          <div className="card-head"><h2>Back in the rack</h2><span className="count-chip">{done.length}</span></div>
          <div className="table-scroll">
            <table className="mini-table padded">
              <tbody>
                {done.map((l) => {
                  const b = boatOf(l);
                  return (
                    <tr key={l.id}>
                      <td><div className="cell-main">{b?.name}</div><div className="cell-sub">{fullName(byId(state.customers, l.customerId))}</div></td>
                      <td className="muted">{clockOf(l.launchedAt)} to {clockOf(l.retrievedAt)}</td>
                      <td className="right"><b>{fmtMinutes(minutesOut(l))}</b></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adding && <LaunchModal day={day < t ? t : day} onClose={() => setAdding(false)} />}
      {editing && <LaunchModal launch={editing} day={editing.date} onClose={() => setEditing(null)} />}
      {cancelling && (
        <Confirm title="Cancel this launch?" danger confirmLabel="Cancel launch" onClose={() => setCancelling(null)}
          text={`${boatOf(cancelling)?.name} won't be launched at ${fmtTime(cancelling.time)}. Let ${byId(state.customers, cancelling.customerId)?.firstName ?? "the owner"} know.`}
          onConfirm={() => { update("launches", cancelling.id, { status: "Cancelled", cancelledAt: nowISO() }); log(`Cancelled the launch for ${boatOf(cancelling)?.name}`, { boatId: cancelling.boatId, customerId: cancelling.customerId }); }} />
      )}
    </>
  );
}

function LaunchCard({ l, action, menu, editable }: { l: Launch; action: JSX.Element; menu: [string, () => void][]; editable: boolean }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);
  const b = byId(state.boats, l.boatId);
  const c = byId(state.customers, l.customerId);
  const waiting = l.status === "Scheduled" ? Math.round((Date.now() - askedFor(l).getTime()) / 60000) : 0;
  const late = l.status === "Scheduled" && l.date === today() && waiting > ON_TIME_MIN;
  return (
    <div className={`ds-card ${l.returningAt && l.status === "In water" ? "coming" : ""} ${late ? "late" : ""}`}>
      <div className="ds-time">
        {l.status === "Scheduled" ? <><b>{fmtTime(l.time).replace(/ (AM|PM)/, "")}</b><small>{fmtTime(l.time).slice(-2)}</small></>
          : <><b>{fmtMinutes(minutesOut(l)).replace(/ min$/, "m").replace(" h ", ":")}</b><small>out</small></>}
      </div>
      <div className="grow">
        <div className="ds-boat">{b?.name ?? "Boat"} {b?.rackSpot && <span className="ds-spot">{b.rackSpot}</span>}</div>
        <div className="cell-sub">{fullName(c)}{b ? ` · ${b.length} ft` : ""}</div>
        <div className="ds-meta">
          {l.status === "Scheduled" && late && <Pill cls="sp-red">{fmtMinutes(waiting)} late</Pill>}
          {l.status === "In water" && l.returningAt && <Pill cls="sp-amber">Heading back · {clockOf(l.returningAt)}</Pill>}
          {l.status === "In water" && <span className="small muted">In at {clockOf(l.launchedAt)}{l.backBy ? ` · back by ${fmtTime(l.backBy)}` : ""}</span>}
          {l.status === "Scheduled" && l.backBy && <span className="small muted">Back by {fmtTime(l.backBy)}</span>}
          {l.source === "staff" && l.status === "Scheduled" && <span className="small muted">By phone</span>}
        </div>
        {l.note && <div className="ds-note">{l.note}</div>}
      </div>
      {editable && (
        <div className="ds-actions">
          {action}
          <div className="row" style={{ gap: 4 }}>
            {c?.phone && <a className="icon-btn plain" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${c.firstName}`} title={`Call ${c.phone}`}><Phone /></a>}
            <div style={{ position: "relative" }} ref={ref}>
              <button className="icon-btn plain" aria-label="More" onClick={() => setOpen(!open)}><MoreHorizontal /></button>
              {open && (
                <div className="menu" style={{ right: 0, left: "auto" }}>
                  {menu.map(([label, run]) => <button key={label} className="menu-item" onClick={() => { setOpen(false); run(); }}>{label}</button>)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Add a launch (someone called) or change its time. */
function LaunchModal({ launch, day, onClose }: { launch?: Launch; day: string; onClose: () => void }) {
  const { state, add, update, log, toast } = useStore();
  const boats = dryBoats(state);
  const [boatId, setBoatId] = useState(launch?.boatId ?? "");
  const [date, setDate] = useState(launch?.date ?? day);
  const [time, setTime] = useState(launch?.time ?? "");
  const [backBy, setBackBy] = useState(launch?.backBy ?? "");
  const [note, setNote] = useState(launch?.note ?? "");
  const [tried, setTried] = useState(false);
  const slots = timeSlots(state.settings.dryStackOpen, state.settings.dryStackClose);
  const items = useMemo(() => boats.map((b) => {
    const c = byId(state.customers, b.ownerId);
    return { id: b.id, name: b.name, sub: [b.rackSpot, fullName(c)].filter(Boolean).join(" · "), hay: `${b.name} ${b.rackSpot ?? ""} ${fullName(c)}`.toLowerCase() };
  }), [boats, state.customers]);
  const clash = !launch && boatId && state.launches.some((l) => l.boatId === boatId && l.date === date && isActive(l));

  const save = () => {
    setTried(true);
    if (!boatId || !time || clash) return;
    const b = byId(state.boats, boatId)!;
    if (launch) {
      update("launches", launch.id, { date, time, backBy: backBy || null, note: note.trim() });
      toast(`${b.name} moved to ${fmtTime(time)}${date !== launch.date ? `, ${relDay(date).toLowerCase()}` : ""}`);
    } else {
      const l: Launch = {
        id: uid("ln"), boatId, customerId: b.ownerId, date, time, backBy: backBy || null, status: "Scheduled", note: note.trim(), source: "staff",
        requestedAt: nowISO(), launchedAt: null, launchedBy: null, returningAt: null, retrievedAt: null, retrievedBy: null,
      };
      add("launches", l);
      log(`Booked a launch for ${b.name}, ${relDay(date).toLowerCase()} at ${fmtTime(time)}`, { boatId, customerId: b.ownerId });
      toast(`${b.name} booked for ${fmtTime(time)}`);
    }
    onClose();
  };

  return (
    <Modal title={launch ? "Change launch" : "Add a launch"} size="narrow" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>{launch ? "Save" : "Book launch"}</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        {!launch && (
          <Field label="Boat" span error={tried && (!boatId || !!clash)}>
            <SearchPicker items={items} value={boatId} onChange={setBoatId} placeholder="Choose a boat" search="Type a boat, spot or owner" />
            {clash && <span className="hint" style={{ color: "var(--status-lost)" }}>Already booked that day.</span>}
          </Field>
        )}
        <Field label="Day"><input type="date" value={date} min={launch ? undefined : today()} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Time" error={tried && !time}>
          <select value={time} onChange={(e) => setTime(e.target.value)}>
            <option value="">Choose…</option>
            {[...new Set([...(launch ? [launch.time] : []), ...slots])].sort().map((s) => <option key={s} value={s}>{fmtTime(s)}</option>)}
          </select>
        </Field>
        <Field label="Back by">
          <select value={backBy} onChange={(e) => setBackBy(e.target.value)}>
            <option value="">Not sure</option>
            {slots.filter((s) => !time || s > time).map((s) => <option key={s} value={s}>{fmtTime(s)}</option>)}
          </select>
        </Field>
        <Field label="Note" span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ice, fuel, extra hands…" /></Field>
      </div>
    </Modal>
  );
}

/* ======================= RACK: which boat is where ======================= */

export function RackPage() {
  const { state, update, log, toast } = useStore();
  const can = useCan();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Boat | null>(null);
  const boats = dryBoats(state);
  const s = q.trim().toLowerCase();
  const rows = boats.filter((b) => !s || `${b.name} ${b.rackSpot ?? ""} ${fullName(byId(state.customers, b.ownerId))}`.toLowerCase().includes(s));
  const out = boats.filter((b) => state.launches.some((l) => l.boatId === b.id && l.status === "In water")).length;
  const editable = can(["/dry-stack/rack"]);
  const lastOut = (b: Boat) => state.launches.filter((l) => l.boatId === b.id && l.launchedAt).sort((a, c) => (c.launchedAt ?? "").localeCompare(a.launchedAt ?? ""))[0];

  return (
    <>
      <PageHead title="Rack" sub={`${boats.length} boats · ${out} in the water`} actions={editable && <button className="btn primary" onClick={() => setAdding(true)}><Plus />Add boat</button>} />
      <div className="filters">
        <div className="search-wrap" style={{ maxWidth: 300 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Boat, spot or owner" /></div>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 640 }}>
            <thead><tr><th style={{ width: 90 }}>Spot</th><th>Boat</th><th>Now</th><th className="hide-sm">Last out</th></tr></thead>
            <tbody>
              {rows.map((b) => {
                const now = boatNow(state, b);
                const last = lastOut(b);
                return (
                  <tr key={b.id} onClick={() => editable && setEditing(b)} style={editable ? undefined : { cursor: "default" }}>
                    <td>{b.rackSpot ? <span className="ds-spot lg">{b.rackSpot}</span> : <span className="faint">—</span>}</td>
                    <td><div className="cell-main">{b.name}</div><div className="cell-sub">{fullName(byId(state.customers, b.ownerId))} · {b.make} · {b.length} ft</div></td>
                    <td><Pill cls={now.cls}>{now.label}</Pill></td>
                    <td className="hide-sm muted">{last?.launchedAt ? relDay(last.date) : "Not yet"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<Ship />} text={boats.length ? "No boat matches." : "No boats in the dry stack yet."} action={!boats.length && editable ? <button className="btn primary" onClick={() => setAdding(true)}><Plus />Add boat</button> : undefined} />}
      </div>
      {adding && <RackModal onClose={() => setAdding(false)} />}
      {editing && (
        <RackModal boat={editing} onClose={() => setEditing(null)}
          onRemove={() => {
            update("boats", editing.id, { dryStack: false, rackSpot: "" });
            log(`Took ${editing.name} out of the dry stack`, { boatId: editing.id, customerId: editing.ownerId });
            toast(`${editing.name} is no longer in the dry stack`);
            setEditing(null);
          }} />
      )}
    </>
  );
}

function RackModal({ boat, onClose, onRemove }: { boat?: Boat; onClose: () => void; onRemove?: () => void }) {
  const { state, update, log, toast } = useStore();
  const [boatId, setBoatId] = useState(boat?.id ?? "");
  const [spot, setSpot] = useState(boat?.rackSpot ?? "");
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState(false);
  const items = useMemo(() => state.boats.filter((b) => !b.dryStack && state.customers.some((c) => c.id === b.ownerId && c.kind === "tenant")).map((b) => {
    const c = byId(state.customers, b.ownerId);
    return { id: b.id, name: b.name, sub: [fullName(c), b.slipId ? `slip ${b.slipId}` : "", `${b.length} ft`].filter(Boolean).join(" · "), hay: `${b.name} ${fullName(c)}`.toLowerCase() };
  }).sort((a, b) => a.name.localeCompare(b.name)), [state.boats, state.customers]);
  const taken = spot.trim() && state.boats.find((b) => b.dryStack && b.id !== boatId && (b.rackSpot ?? "").toLowerCase() === spot.trim().toLowerCase());

  const save = () => {
    setTried(true);
    if (!boatId || taken) return;
    const b = byId(state.boats, boatId)!;
    update("boats", boatId, { dryStack: true, rackSpot: spot.trim().toUpperCase() });
    if (!boat) {
      log(`Put ${b.name} in the dry stack${spot.trim() ? ` at ${spot.trim().toUpperCase()}` : ""}`, { boatId, customerId: b.ownerId });
      toast(`${b.name} added to the rack`);
    }
    onClose();
  };
  return (
    <Modal title={boat ? boat.name : "Add a boat to the rack"} size="narrow" onClose={onClose}
      footer={<>
        {onRemove && <button className="btn danger left" onClick={() => setRemoving(true)}>Take out of dry stack</button>}
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save}>Save</button>
      </>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        {!boat && (
          <Field label="Boat" span error={tried && !boatId}>
            <SearchPicker items={items} value={boatId} onChange={setBoatId} placeholder="Choose a boat" search="Type a boat or owner" />
            <span className="hint">Not listed? Add the boat on the member's page first.</span>
          </Field>
        )}
        <Field label="Rack spot" span error={!!taken}>
          <input value={spot} onChange={(e) => setSpot(e.target.value)} placeholder="R2-14" />
          {taken && <span className="hint" style={{ color: "var(--status-lost)" }}>{taken.name} is in {taken.rackSpot}.</span>}
        </Field>
      </div>
      {removing && <Confirm title="Take this boat out of the dry stack?" confirmLabel="Take out" danger onClose={() => setRemoving(false)} onConfirm={() => onRemove?.()}
        text="It stays on the member's page. Its launch history stays in the log." />}
    </Modal>
  );
}

/* ======================= LOG: how launches went ======================= */

type Period = 7 | 30 | 90;

export function LaunchLogPage() {
  const { state } = useStore();
  const [period, setPeriod] = useState<Period>(30);
  const [q, setQ] = useState("");
  const t = today();
  const from = addDays(t, -period + 1);
  const all = state.launches.filter((l) => l.date >= from && l.date <= t && l.status !== "Scheduled");
  const ran = all.filter((l) => l.launchedAt);
  const late = ran.map((l) => minutesLate(l) ?? 0);
  const onTime = ran.length ? Math.round((late.filter((m) => m <= ON_TIME_MIN).length / ran.length) * 100) : 0;
  const waits = late.map((m) => Math.max(0, m)).sort((a, b) => a - b);
  const typicalWait = waits.length ? waits[Math.floor(waits.length / 2)] : 0;
  const fromApp = all.length ? Math.round((all.filter((l) => l.source === "app").length / all.length) * 100) : 0;
  const byDow = [0, 0, 0, 0, 0, 0, 0];
  ran.forEach((l) => byDow[parseISO(l.date).getDay()]++);
  const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const busiest = byDow.indexOf(Math.max(...byDow));

  const s = q.trim().toLowerCase();
  const rows = all
    .filter((l) => !s || `${byId(state.boats, l.boatId)?.name ?? ""} ${fullName(byId(state.customers, l.customerId))}`.toLowerCase().includes(s))
    .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const staffName = (id: string | null) => (id ? byId(state.staff, id)?.name.split(" ")[0] ?? "" : "");

  const csv = () => {
    const head = ["Date", "Boat", "Owner", "Asked for", "Launched", "Minutes late", "Back in rack", "Time out", "Launched by", "Asked by", "Status"];
    const body = rows.map((l) => [l.date, byId(state.boats, l.boatId)?.name ?? "", fullName(byId(state.customers, l.customerId)), l.time, clockOf(l.launchedAt), String(minutesLate(l) ?? ""), clockOf(l.retrievedAt), l.launchedAt ? fmtMinutes(minutesOut(l)) : "", staffName(l.launchedBy), l.source === "app" ? "App" : "Phone", l.status]);
    const blob = new Blob([[head, ...body].map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `launches-${from}-to-${t}.csv`;
    a.click();
  };

  return (
    <>
      <PageHead title="Launch log" actions={<button className="btn" onClick={csv} disabled={!rows.length}><Download />Download</button>} />
      <div className="filters">
        {([7, 30, 90] as Period[]).map((p) => <button key={p} className={`pill ${period === p ? "active" : ""}`} onClick={() => setPeriod(p)}>Last {p} days</button>)}
        <span className="spacer" />
        <div className="search-wrap" style={{ maxWidth: 260 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Boat or owner" /></div>
      </div>
      <div className="stat-strip">
        <div className="stat dark" style={{ cursor: "default" }}><div className="num">{ran.length}</div><div className="lbl">Launches</div></div>
        <div className="stat green" style={{ cursor: "default" }}><div className="num">{ran.length ? `${onTime}%` : "—"}</div><div className="lbl">On time (within {ON_TIME_MIN} min)</div></div>
        <div className="stat" style={{ cursor: "default" }}><div className="num">{ran.length ? fmtMinutes(typicalWait) : "—"}</div><div className="lbl">Typical wait</div></div>
        <div className="stat blue" style={{ cursor: "default" }}><div className="num">{all.length ? `${fromApp}%` : "—"}</div><div className="lbl">Asked for in the app</div>{ran.length > 0 && <div className="hint">Busiest on {DOW[busiest]}s</div>}</div>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 820 }}>
            <thead><tr><th>Day</th><th>Boat</th><th>Asked for</th><th>Launched</th><th>Back in rack</th><th className="hide-sm">Out</th><th className="hide-sm">By</th></tr></thead>
            <tbody>
              {rows.map((l) => {
                const m = minutesLate(l);
                return (
                  <tr key={l.id} style={{ cursor: "default" }}>
                    <td className="nowrap">{fmtDate(l.date, { weekday: true })}</td>
                    <td><div className="cell-main">{byId(state.boats, l.boatId)?.name}</div><div className="cell-sub">{fullName(byId(state.customers, l.customerId))}</div></td>
                    <td>{fmtTime(l.time)}<div className="cell-sub">{l.source === "app" ? "In the app" : "By phone"}</div></td>
                    <td>{l.status === "Cancelled" ? <Pill cls="sp-gray">Cancelled</Pill> : <>{clockOf(l.launchedAt)}{m !== null && <div className={`cell-sub ${m > ON_TIME_MIN ? "red-text" : ""}`}>{m > 0 ? `${m} min late` : "On time"}</div>}</>}</td>
                    <td>{l.retrievedAt ? clockOf(l.retrievedAt) : l.status === "In water" ? <Pill cls="sp-blue">Still out</Pill> : <span className="faint">—</span>}</td>
                    <td className="hide-sm">{l.launchedAt ? fmtMinutes(minutesOut(l)) : ""}</td>
                    <td className="hide-sm muted">{staffName(l.launchedBy)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<Ship />} text="No launches in this period." />}
      </div>
    </>
  );
}
