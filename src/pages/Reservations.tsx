import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarCheck, Calculator, LogIn, LogOut, Search } from "lucide-react";
import { QuoteModal } from "../components/Quote";
import { useStore } from "../data/store";
import type { Reservation } from "../data/types";
import { byId, fullName, slipFreeFor, resBoat, resGuest } from "../data/selectors";
import { fmtDay, fmtTime, today } from "../lib/date";
import { Confirm, Empty, PageHead, SlipChip } from "../components/ui";
import { SlipPicker } from "../components/SlipPicker";

export function AssignSlipButton({ r, small }: { r: Reservation; small?: boolean }) {
  const { state, assignSlip, toast } = useStore();
  const [open, setOpen] = useState(false);
  const boat = resBoat(state, r);
  if (!boat) return null;
  return (
    <>
      <button className={`btn ${small ? "sm" : ""} mint`} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>Assign slip</button>
      {open && (
        <SlipPicker boat={boat} arrival={r.arrival} departure={r.departure} excludeResId={r.id} current={r.slipId}
          onClose={() => setOpen(false)}
          onPick={(id) => { assignSlip(r.id, id); toast(`${boat.name} assigned to ${id}`); setOpen(false); }} />
      )}
    </>
  );
}

/**
 * Check a boat in, even before its arrival day. A boat needs a slip that is free from today:
 * if it has none (or its slip is taken until the booked arrival), staff choose one first.
 */
export function CheckInButton({ r, small }: { r: Reservation; small?: boolean }) {
  const { state, assignSlip, checkIn } = useStore();
  const [choosing, setChoosing] = useState(false);
  const [confirming, setConfirming] = useState<"early" | "now" | null>(null);
  const boat = resBoat(state, r);
  const t = today();
  const from = r.arrival < t ? r.arrival : t;
  const slip = byId(state.slips, r.slipId);
  const slipReady = !!slip && (r.arrival <= t || slipFreeFor(state, slip, t, r.arrival, r.id));
  const go = () => (slipReady ? checkIn(r.id) : setChoosing(true));
  return (
    <>
      <button className={`btn ${small ? "sm" : ""} primary`} onClick={(e) => { e.stopPropagation(); if (r.arrival > t) setConfirming("early"); else if (slipReady) setConfirming("now"); else setChoosing(true); }}>
        <LogIn />Check in
      </button>
      {confirming === "early" && (
        <Confirm
          title="Check in early?"
          text={<><b>{boat?.name}</b> is booked to arrive {fmtDay(r.arrival)}. Check in today instead?</>}
          confirmLabel="Check in today"
          onClose={() => setConfirming(null)}
          onConfirm={go}
        />
      )}
      {confirming === "now" && (
        <Confirm
          title={`Check in ${boat?.name ?? "this boat"}?`}
          text={<>They'll be checked in to slip <b>{r.slipId}</b>.</>}
          confirmLabel="Check in"
          onClose={() => setConfirming(null)}
          onConfirm={() => checkIn(r.id)}
        />
      )}
      {choosing && boat && (
        <SlipPicker
          boat={boat}
          arrival={from}
          departure={r.departure}
          excludeResId={r.id}
          current={null}
          title={r.slipId ? `${r.slipId} isn't free yet. Choose a slip for ${boat.name}` : `Choose a slip to check in ${boat.name}`}
          confirmLabel="Check in"
          onClose={() => setChoosing(false)}
          onPick={(id) => { assignSlip(r.id, id); checkIn(r.id); setChoosing(false); }}
        />
      )}
    </>
  );
}

/** Check a guest out, after confirming. Frees the slip. */
export function CheckOutButton({ r, small, block, label }: { r: Reservation; small?: boolean; block?: boolean; label?: string }) {
  const { state, checkOut } = useStore();
  const [confirming, setConfirming] = useState(false);
  const boat = resBoat(state, r);
  const early = r.departure > today();
  return (
    <>
      <button className={`btn ${small ? "sm" : ""} ${block ? "block" : ""} primary`} onClick={(e) => { e.stopPropagation(); setConfirming(true); }}><LogOut />{label ?? "Check out"}</button>
      {confirming && (
        <Confirm
          title={`Check out ${boat?.name ?? "this boat"}?`}
          text={early ? <>They're booked until {fmtDay(r.departure)}. Checking out now ends the stay today{r.slipId ? <> and frees slip <b>{r.slipId}</b></> : null}.</> : <>{r.slipId ? <>Slip <b>{r.slipId}</b> will be free.</> : "Their stay will end."}</>}
          confirmLabel="Check out"
          onClose={() => setConfirming(false)}
          onConfirm={() => checkOut(r.id)}
        />
      )}
    </>
  );
}

type View = "upcoming" | "staying" | "noslip" | "past" | "cancelled" | "all";

const VIEWS: [View, string][] = [["upcoming", "Upcoming"], ["staying", "Staying now"], ["noslip", "Needs a slip"], ["past", "Past"], ["cancelled", "Cancelled"], ["all", "All"]];

export function ReservationsPage() {
  const { state, open } = useStore();
  const [params, setParams] = useSearchParams();
  const raw = params.get("view");
  const view: View = VIEWS.some(([k]) => k === raw) ? (raw as View) : raw === "here" ? "staying" : "upcoming";
  const setView = (v: View) => setParams(v === "upcoming" ? {} : { view: v }, { replace: true });
  const [q, setQ] = useState("");
  const t = today();

  const active = (r: Reservation) => r.status === "Pending" || r.status === "Confirmed";
  const tests: Record<View, (r: Reservation) => boolean> = {
    upcoming: (r) => active(r) && r.departure > t,
    staying: (r) => r.status === "Checked in",
    noslip: (r) => active(r) && !r.slipId && r.departure > t,
    past: (r) => r.status === "Checked out",
    cancelled: (r) => r.status === "Cancelled",
    all: () => true,
  };
  const [quoting, setQuoting] = useState(false);
  const rows = useMemo(() => {
    const s = q.toLowerCase().trim();
    const list = state.reservations.filter(tests[view]).filter((r) => {
      if (!s) return true;
      return `${resBoat(state, r)?.name} ${fullName(resGuest(state, r))} ${r.slipId ?? ""}`.toLowerCase().includes(s);
    });
    if (view === "staying") return list.sort((a, b) => a.departure.localeCompare(b.departure));
    if (view === "past" || view === "cancelled" || view === "all") return list.sort((a, b) => b.arrival.localeCompare(a.arrival));
    return list.sort((a, b) => (a.arrival + a.eta).localeCompare(b.arrival + b.eta));
  }, [state, view, q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHead title="Reservations" actions={<button className="btn" onClick={() => setQuoting(true)}><Calculator />Price a slip</button>} />
      {quoting && <QuoteModal onClose={() => setQuoting(false)} />}
      <div className="filters">
        {VIEWS.map(([k, l]) => (
          <button key={k} className={`pill ${view === k ? "active" : ""}`} onClick={() => setView(k)}>
            {k === "noslip" && <span className="pill-dot" style={{ background: "var(--status-contacted)" }} />}
            {l} <span className="count">{state.reservations.filter(tests[k]).length}</span>
          </button>
        ))}
        <span className="spacer" />
        <div className="search-wrap" style={{ maxWidth: 260 }}>
          <Search />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Boat, member or slip" />
        </div>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table style={{ minWidth: 720 }}>
            <thead><tr><th>Boat</th><th className="hide-sm">Member</th><th>Dates</th><th>Slip</th><th className="hide-sm" /></tr></thead>
            <tbody>
              {rows.map((r) => {
                const b = resBoat(state, r);
                const c = resGuest(state, r);
                const lateIn = active(r) && r.arrival < t;
                const lateOut = r.status === "Checked in" && r.departure < t;
                const showEta = active(r) && !!r.eta;
                const action = active(r)
                  ? <CheckInButton r={r} small />
                  : r.status === "Checked in"
                    ? <CheckOutButton r={r} small />
                    : null;
                return (
                  <tr key={r.id} onClick={() => open({ type: "reservation", id: r.id })}>
                    <td>
                      <div className="cell-main">{b?.name}</div>
                      <div className="cell-sub">{b ? `${b.length} ft × ${b.beam} ft` : ""}<span className="show-sm-inline"> · {fullName(c)}</span></div>
                    </td>
                    <td className="hide-sm">{fullName(c)}</td>
                    <td>
                      <div className={`cell-main nowrap ${lateIn || lateOut ? "late-text" : ""}`}>{fmtDay(r.arrival)} → {fmtDay(r.departure)}</div>
                      {showEta && <div className="cell-sub">Arriving {fmtTime(r.eta)}</div>}
                      {r.status === "Cancelled" && view === "all" && <div className="cell-sub">Cancelled</div>}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {r.slipId ? <SlipChip slipId={r.slipId} /> : active(r) ? <AssignSlipButton r={r} small /> : <span className="faint">—</span>}
                      {action && <div className="show-sm" style={{ marginTop: 8 }}>{action}</div>}
                    </td>
                    <td className="hide-sm num-col" onClick={(e) => e.stopPropagation()}>{action}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <Empty icon={<CalendarCheck />} text={q ? "No reservations match." : "No reservations here."} />}
      </div>
    </>
  );
}
