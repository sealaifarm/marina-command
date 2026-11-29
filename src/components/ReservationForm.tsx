import { useMemo, useState } from "react";
import { AlertTriangle, Sailboat, User, X } from "lucide-react";
import { useStore, uid } from "../data/store";
import type { Boat, Customer, Power, Reservation } from "../data/types";
import { byId, fullName, money } from "../data/selectors";
import { addDays, nights, nowISO, today } from "../lib/date";
import { evaluateSlip } from "../lib/recommend";
import { Field, Modal } from "./ui";
import { RecommendCard, SlipPicker, useSlipMatches } from "./SlipPicker";

export interface ResPrefill {
  slipId?: string | null;
  arrival?: string;
  departure?: string;
  customerId?: string;
  boatId?: string;
  editId?: string;
}

export function ReservationForm({ prefill, onClose }: { prefill: ResPrefill; onClose: () => void }) {
  const { state, add, update, log, toast, open } = useStore();
  const editing = prefill.editId ? byId(state.reservations, prefill.editId) : undefined;
  const initialBoat = editing ? byId(state.boats, editing.boatId) : prefill.boatId ? byId(state.boats, prefill.boatId) : undefined;

  const startCustomer = editing ? byId(state.customers, editing.customerId) : byId(state.customers, prefill.customerId ?? initialBoat?.ownerId);
  const startBoat = initialBoat ?? (startCustomer ? state.boats.find((b) => b.ownerId === startCustomer.id) : undefined);
  const [guest, setGuest] = useState({
    firstName: startCustomer?.firstName ?? "", lastName: startCustomer?.lastName ?? "", phone: startCustomer?.phone ?? "", email: startCustomer?.email ?? "",
  });
  const [newBoat, setNewBoat] = useState<{ name: string; make: string; length: string; beam: string; draft: string; power: Power }>({
    name: startBoat?.name ?? "", make: startBoat?.make ?? "", length: startBoat ? String(startBoat.length) : "", beam: startBoat ? String(startBoat.beam) : "",
    draft: startBoat ? String(startBoat.draft) : "", power: startBoat?.power ?? "30A",
  });
  const [arrival, setArrival] = useState(editing?.arrival ?? prefill.arrival ?? today());
  const [departure, setDeparture] = useState(editing?.departure ?? prefill.departure ?? addDays(prefill.arrival ?? today(), 2));
  const [eta, setEta] = useState(editing?.eta ?? state.settings.checkInTime);
  const [status, setStatus] = useState<"Confirmed" | "Pending">(editing?.status === "Pending" ? "Pending" : "Confirmed");
  const [slipId, setSlipId] = useState<string | null>(editing?.slipId ?? prefill.slipId ?? null);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [picker, setPicker] = useState(false);
  const [tried, setTried] = useState(false);

  const customer = editing ? byId(state.customers, editing.customerId) : undefined;
  const chosenBoat = editing ? byId(state.boats, editing.boatId) : undefined;
  const spec = useMemo(() => {
    if (chosenBoat) return { length: chosenBoat.length, beam: chosenBoat.beam, draft: chosenBoat.draft, power: chosenBoat.power, name: chosenBoat.name };
    const l = parseFloat(newBoat.length), b = parseFloat(newBoat.beam), d = parseFloat(newBoat.draft);
    if (!l || !b) return null;
    return { length: l, beam: b, draft: d || 0, power: newBoat.power, name: newBoat.name };
  }, [chosenBoat, newBoat]);

  const matches = useSlipMatches(spec, arrival, departure, editing?.id);
  const top = matches?.filter((m) => m.fits).slice(0, 3) ?? [];
  const chosenSlip = byId(state.slips, slipId);
  const chosenEval = chosenSlip && spec ? evaluateSlip(state, chosenSlip, spec, arrival, departure, editing?.id) : null;
  const n = departure > arrival ? nights(arrival, departure) : 0;
  const rate = editing?.rate ?? state.settings.transientRate;
  const total = spec ? n * rate * spec.length : 0;

  const guestOk = !!editing || !!(guest.firstName.trim() && guest.lastName.trim());
  const boatOk = !!editing || !!(newBoat.name.trim() && spec);
  const datesOk = departure > arrival;
  const canSave = guestOk && boatOk && datesOk;

  const save = () => {
    setTried(true);
    if (!canSave) return;
    if (editing) {
      update("reservations", editing.id, { arrival, departure, eta, slipId, notes, status: editing.status === "Checked in" ? "Checked in" : status });
      log(`Updated reservation ${editing.code}`, { reservationId: editing.id, customerId: editing.customerId, boatId: editing.boatId, slipId });
      toast("Reservation updated");
      onClose();
      return;
    }
    // Reuse the person and boat if we already know them (same email or phone, same boat name)
    const digits = (x: string) => x.replace(/\D/g, "");
    const email = guest.email.trim().toLowerCase();
    const phone = digits(guest.phone);
    let cust = state.customers.find((c) => (email && c.email.toLowerCase() === email) || (phone.length >= 7 && digits(c.phone) === phone));
    if (cust) {
      update("customers", cust.id, { phone: cust.phone || guest.phone.trim(), email: cust.email || guest.email.trim() });
    } else {
      cust = { id: uid("c"), firstName: guest.firstName.trim(), lastName: guest.lastName.trim(), phone: guest.phone.trim(), email: guest.email.trim(), city: "", kind: "transient", since: today(), notes: "" } as Customer;
      add("customers", cust);
    }
    const dims = { make: newBoat.make.trim(), length: spec!.length, beam: spec!.beam, draft: spec!.draft, power: newBoat.power };
    let boat = state.boats.find((b) => b.ownerId === cust!.id && b.name.trim().toLowerCase() === newBoat.name.trim().toLowerCase());
    if (boat) {
      update("boats", boat.id, dims);
      boat = { ...boat, ...dims };
    } else {
      boat = { id: uid("b"), name: newBoat.name.trim(), type: "Power", year: new Date().getFullYear(), registration: "", ownerId: cust.id, slipId: null, notes: "", ...dims } as Boat;
      add("boats", boat);
    }
    const maxCode = Math.max(1000, ...state.reservations.map((r) => parseInt(r.code.replace(/\D/g, ""), 10) || 0));
    const res: Reservation = {
      id: uid("r"), code: `GT-${maxCode + 1}`, customerId: cust.id, boatId: boat.id, slipId, arrival, departure, eta, status, rate, notes, createdAt: nowISO(),
    };
    add("reservations", res);
    log(`New reservation for ${boat.name}${slipId ? ` in ${slipId}` : ""}`, { reservationId: res.id, customerId: cust.id, boatId: boat.id, slipId });
    toast(`Reservation ${res.code} created`, { label: "View", run: () => open({ type: "reservation", id: res.id }) });
    onClose();
  };

  return (
    <Modal
      title={editing ? `Change reservation ${editing.code}` : "New reservation"}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <div className="left small muted">
            {spec && n > 0 ? <><b style={{ color: "var(--ink)", fontSize: 15 }}>{money(total)}</b> · {n} night{n > 1 ? "s" : ""} × {spec.length} ft × {money(rate)}</> : null}
          </div>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={save}>{editing ? "Save changes" : "Create reservation"}</button>
        </>
      }
    >
      {/* GUEST */}
      <div className="form-section">
        <h3>Guest</h3>
        {editing ? (
          <div className="row"><User size={16} /><b>{fullName(customer)}</b></div>
        ) : (
          <div className="form-grid four">
            <Field label="First name" error={tried && !guest.firstName.trim()}><input autoFocus value={guest.firstName} onChange={(e) => setGuest({ ...guest, firstName: e.target.value })} /></Field>
            <Field label="Last name" error={tried && !guest.lastName.trim()}><input value={guest.lastName} onChange={(e) => setGuest({ ...guest, lastName: e.target.value })} /></Field>
            <Field label="Phone"><input type="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} /></Field>
            <Field label="Email"><input type="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} /></Field>
          </div>
        )}
      </div>

      {/* BOAT */}
      <div className="form-section">
        <h3>Boat</h3>
        {editing ? (
          <div className="row"><Sailboat size={16} /><b>{chosenBoat?.name}</b><span className="muted small">{chosenBoat?.length} ft · {chosenBoat?.beam} ft beam · {chosenBoat?.draft} ft draft</span></div>
        ) : (
          <div className="form-grid" style={{ gridTemplateColumns: "2fr 2fr 1fr 1fr 1fr 1fr" }}>
            <Field label="Boat name" error={tried && !newBoat.name.trim()}><input value={newBoat.name} onChange={(e) => setNewBoat({ ...newBoat, name: e.target.value })} /></Field>
            <Field label="Make & model"><input value={newBoat.make} onChange={(e) => setNewBoat({ ...newBoat, make: e.target.value })} /></Field>
            <Field label="Length" error={tried && !parseFloat(newBoat.length)}><div className="unit"><input type="number" value={newBoat.length} onChange={(e) => setNewBoat({ ...newBoat, length: e.target.value })} /><span>ft</span></div></Field>
            <Field label="Beam" error={tried && !parseFloat(newBoat.beam)}><div className="unit"><input type="number" value={newBoat.beam} onChange={(e) => setNewBoat({ ...newBoat, beam: e.target.value })} /><span>ft</span></div></Field>
            <Field label="Draft"><div className="unit"><input type="number" value={newBoat.draft} onChange={(e) => setNewBoat({ ...newBoat, draft: e.target.value })} /><span>ft</span></div></Field>
            <Field label="Power">
              <select value={newBoat.power} onChange={(e) => setNewBoat({ ...newBoat, power: e.target.value as Power })}>
                <option>30A</option><option>50A</option><option>100A</option>
              </select>
            </Field>
          </div>
        )}
      </div>

      {/* DATES */}
      <div className="form-section">
        <h3>Dates</h3>
        <div className="form-grid four" style={{ gridTemplateColumns: "1fr 1fr 0.85fr 1.35fr" }}>
          <Field label="Arriving"><input type="date" value={arrival} onChange={(e) => { const v = e.target.value; setArrival(v); if (departure <= v) setDeparture(addDays(v, 1)); }} /></Field>
          <Field label="Departing" error={!datesOk}><input type="date" value={departure} min={addDays(arrival, 1)} onChange={(e) => setDeparture(e.target.value)} /></Field>
          <Field label="Arrival time"><input type="time" value={eta} onChange={(e) => setEta(e.target.value)} /></Field>
          {!editing || editing.status !== "Checked in" ? (
            <Field label="Status">
              <div className="seg fill">
                <button className={status === "Confirmed" ? "on" : ""} onClick={() => setStatus("Confirmed")}>Confirmed</button>
                <button className={status === "Pending" ? "on" : ""} onClick={() => setStatus("Pending")}>Pending</button>
              </div>
            </Field>
          ) : <div />}
        </div>
      </div>

      {/* SLIP */}
      <div className="form-section">
        <h3>
          Slip
          {spec && datesOk && <button className="link" style={{ border: 0, background: "none" }} onClick={() => setPicker(true)}>See all slips</button>}
        </h3>
        {!spec || !datesOk ? (
          <div className="empty-inline" style={{ paddingTop: 0 }}>Enter the boat size and dates to see which slips fit.</div>
        ) : (
          <>
            {chosenEval && !chosenEval.fits && (
              <div className="alert amber"><AlertTriangle /><div className="grow">Slip {slipId}: {chosenEval.problems.join(", ").toLowerCase()}.</div><button className="btn sm" onClick={() => setSlipId(null)}>Clear</button></div>
            )}
            {top.length === 0 && <div className="alert red"><AlertTriangle />No slip fits this boat for these dates.</div>}
            <div className="rec-grid">
              {top.map((m, i) => <RecommendCard key={m.slip.id} m={m} best={i === 0} selected={slipId === m.slip.id} onPick={() => setSlipId(slipId === m.slip.id ? null : m.slip.id)} />)}
            </div>
            {slipId && !top.some((m) => m.slip.id === slipId) && chosenEval?.fits && (
              <div className="picked" style={{ marginTop: 12 }}>
                <b>Slip {slipId}</b><span className="grow small muted">{chosenSlip?.length} × {chosenSlip?.width} ft · {chosenSlip?.power.join("/")}</span>
                <button className="icon-btn plain" aria-label="Clear slip" onClick={() => setSlipId(null)}><X /></button>
              </div>
            )}
            {!slipId && top.length > 0 && <div className="small muted" style={{ marginTop: 10 }}>You can also assign a slip later.</div>}
          </>
        )}
      </div>

      <div className="form-section">
        <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Requests, arrival details…" style={{ minHeight: 60 }} /></Field>
      </div>

      {picker && spec && (
        <SlipPicker boat={spec} arrival={arrival} departure={departure} excludeResId={editing?.id} current={slipId} onClose={() => setPicker(false)} onPick={(id) => { setSlipId(id); setPicker(false); }} />
      )}
    </Modal>
  );
}
