import { useState } from "react";
import { Anchor, ArrowDownToLine, Ship } from "lucide-react";
import { useMember } from "./MemberApp";
import { Sheet, SheetForm } from "./ui";
import type { DryStack } from "./api";
import { addDays, fmtDate, relDay, today } from "../lib/date";
import { clockOf, clockPlus, fmtTime, timeSlots } from "../lib/dryStack";

type L = DryStack["launches"][number];

/** the launches still to come or under way, soonest first */
export function upcomingLaunches(ds: DryStack): L[] {
  const t = today();
  return ds.launches
    .filter((l) => l.status === "In water" || (l.status === "Scheduled" && l.date >= t))
    .sort((a, b) => (a.status === "In water" ? -1 : b.status === "In water" ? 1 : `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)));
}

const when = (l: Pick<L, "date" | "time">) => `${relDay(l.date)}${["Today", "Tomorrow"].includes(relDay(l.date)) ? "" : ` ${fmtDate(l.date)}`} at ${fmtTime(l.time)}`;

/** On Home: the boat that's out ("I'm heading back"), or the next launch (with Cancel). */
export function LaunchCards() {
  const { portal: p, api, act } = useMember();
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<L | null>(null);
  const name = (id: string) => p.dryStack.boats.find((b) => b.id === id)?.name ?? "Your boat";
  const list = upcomingLaunches(p.dryStack);
  if (!list.length) return null;
  return (
    <>
      {list.map((l) =>
        l.status === "In water" ? (
          <div key={l.id} className="mb-card mb-launch out">
            <span className="ic blue"><Ship /></span>
            <div className="grow">
              <b>{name(l.boatId)} is in the water</b>
              <small>Launched at {clockOf(l.launchedAt)}{l.backBy ? `. Back by ${fmtTime(l.backBy)}` : ""}</small>
              {l.returningAt ? (
                <div className="mb-launch-done"><ArrowDownToLine />The crew knows you're coming in.</div>
              ) : (
                <button className="cp-btn" disabled={busy === l.id} onClick={async () => { setBusy(l.id); await act(() => api.headingBack(l.id), "Thanks. We'll be ready at the dock.").finally(() => setBusy(null)); }}>
                  {busy === l.id ? "One moment…" : "I'm heading back"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div key={l.id} className="mb-card mb-launch">
            <span className="ic purple"><Anchor /></span>
            <div className="grow">
              <b>{name(l.boatId)} launches {when(l).replace(/^Today/, "today").replace(/^Tomorrow/, "tomorrow")}</b>
              <small>{l.backBy ? `Back by ${fmtTime(l.backBy)}. ` : ""}We'll have it in the water and waiting.</small>
              <button className="mb-link" onClick={() => setCancelling(l)}>Cancel this launch</button>
            </div>
          </div>
        ),
      )}
      {cancelling && (
        <Sheet title="Cancel this launch?" onClose={() => setCancelling(null)}>
          <SheetForm submitLabel="Yes, cancel it" danger onSubmit={async () => { await act(() => api.cancelLaunch(cancelling.id), "Launch cancelled"); setCancelling(null); }}>
            <p className="mb-sub" style={{ marginTop: 0 }}>{name(cancelling.boatId)}, {when(cancelling).charAt(0).toLowerCase() + when(cancelling).slice(1)}.</p>
          </SheetForm>
        </Sheet>
      )}
    </>
  );
}

/** Ask for a launch: which boat, which day, what time. */
export function LaunchSheet({ onClose }: { onClose: () => void }) {
  const { portal: p, api, act } = useMember();
  const ds = p.dryStack;
  const t = today();
  const [boatId, setBoatId] = useState(ds.boats[0]?.id ?? "");
  // late in the day, start on tomorrow
  const [day, setDay] = useState(() => (timeSlots(ds.open, ds.close, clockPlus(25)).length ? t : addDays(t, 1)));
  const [time, setTime] = useState("");
  const [backBy, setBackBy] = useState("");
  const [note, setNote] = useState("");
  // today: from about half an hour from now
  const slots = timeSlots(ds.open, ds.close, day === t ? clockPlus(25) : undefined);
  const days = [t, addDays(t, 1), addDays(t, 2)];
  const other = !days.includes(day);
  if (!ds.boats.length) return <Sheet title="Launch my boat" onClose={onClose}><p className="mb-sub">Your boat isn't in the dry stack. Please ask the marina office.</p></Sheet>;

  return (
    <Sheet title="Launch my boat" onClose={onClose}>
      <SheetForm submitLabel="Ask for this launch" onSubmit={async () => {
        if (!time) throw new Error("Please pick a time.");
        const boat = ds.boats.find((b) => b.id === boatId);
        await act(() => api.requestLaunch({ boatId, date: day, time, backBy: backBy || null, note }), `Done. ${boat?.name ?? "Your boat"} will be in the water ${day === t ? "today" : relDay(day).toLowerCase()} at ${fmtTime(time)}.`);
        onClose();
      }}>
        {ds.boats.length > 1 && (
          <div className="cp-field">
            <label>Which boat?</label>
            <div className="cp-choices">{ds.boats.map((b) => <button type="button" key={b.id} className={boatId === b.id ? "on" : ""} onClick={() => setBoatId(b.id)}>{b.name}</button>)}</div>
          </div>
        )}
        <div className="cp-field">
          <label>Which day?</label>
          <div className="cp-choices">
            {days.map((d) => <button type="button" key={d} className={day === d ? "on" : ""} onClick={() => { setDay(d); setTime(""); }}>{d === t ? "Today" : relDay(d)}</button>)}
            <button type="button" className={other ? "on" : ""} onClick={() => { setDay(addDays(t, 3)); setTime(""); }}>Another day</button>
          </div>
          {other && <input type="date" value={day} min={t} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />}
        </div>
        <div className="cp-field">
          <label>What time?</label>
          {slots.length ? (
            <div className="mb-times">{slots.map((s) => <button type="button" key={s} className={time === s ? "on" : ""} onClick={() => setTime(s)}>{fmtTime(s)}</button>)}</div>
          ) : <p className="mb-sub" style={{ margin: 0 }}>No more launches today. Please pick another day.</p>}
        </div>
        <details className="cp-more">
          <summary>Back by, or a note for the crew</summary>
          <div className="cp-field" style={{ marginTop: 12 }}>
            <label htmlFor="back">Back around <span>Optional</span></label>
            <select id="back" value={backBy} onChange={(e) => setBackBy(e.target.value)}>
              <option value="">Not sure</option>
              {timeSlots(ds.open, ds.close, time || undefined).map((s) => <option key={s} value={s}>{fmtTime(s)}</option>)}
            </select>
          </div>
          <div className="cp-field">
            <label htmlFor="note">Note <span>Optional</span></label>
            <input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ice, fuel, help loading…" />
          </div>
        </details>
      </SheetForm>
    </Sheet>
  );
}
