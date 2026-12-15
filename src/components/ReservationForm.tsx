import { useMemo, useState } from "react";
import { AlertTriangle, Sailboat, User } from "lucide-react";
import { useStore, uid } from "../data/store";
import type { Power, Reservation } from "../data/types";
import { byId, fullName, resBoat, resGuest } from "../data/selectors";
import { addDays, nights, nowISO, today } from "../lib/date";
import { estimate, ratesOf } from "../lib/rates";
import { evaluateSlip } from "../lib/recommend";
import { Field, Modal } from "./ui";
import { PriceBox } from "./Quote";
import { SlipChooser, useSlipMatches } from "./SlipPicker";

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
  const initialBoat = editing ? resBoat(state, editing) : prefill.boatId ? byId(state.boats, prefill.boatId) : undefined;

  const startCustomer = editing ? resGuest(state, editing) : byId(state.customers, prefill.customerId ?? initialBoat?.ownerId);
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
  const [eta, setEta] = useState(editing?.eta ?? "");
  const status = "Confirmed" as const;
  const [slipId, setSlipId] = useState<string | null>(editing?.slipId ?? prefill.slipId ?? null);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [tried, setTried] = useState(false);

  const customer = editing ? resGuest(state, editing) : undefined;
  const chosenBoat = editing ? resBoat(state, editing) : undefined;
  const spec = useMemo(() => {
    if (chosenBoat) return { length: chosenBoat.length, beam: chosenBoat.beam, draft: chosenBoat.draft, power: chosenBoat.power, name: chosenBoat.name };
    const l = parseFloat(newBoat.length), b = parseFloat(newBoat.beam), d = parseFloat(newBoat.draft);
    if (!l || !b) return null;
    return { length: l, beam: b, draft: d || 0, power: newBoat.power, name: newBoat.name };
  }, [chosenBoat, newBoat]);

  const matches = useSlipMatches(spec, arrival, departure, editing?.id);
  const chosenSlip = byId(state.slips, slipId);
  const chosenEval = chosenSlip && spec ? evaluateSlip(state, chosenSlip, spec, arrival, departure, editing?.id) : null;
  const card = ratesOf(state.settings);
  const rate = editing?.rate ?? card.nightly;
  const [multihull, setMultihull] = useState(editing?.multihull ?? false);
  const stayNights = departure > arrival ? nights(arrival, departure) : 0;
  const quote = spec && stayNights ? estimate(card, { term: "stay", length: spec.length, nights: stayNights, power: spec.power, multihull }) : null;
  // a reservation made before rate cards keeps its old per-foot price
  const keepOld = !!editing && editing.total == null;

  const guestOk = !!editing || !!(guest.firstName.trim() && guest.lastName.trim());
  const boatOk = !!editing || !!(newBoat.name.trim() && spec);
  const datesOk = departure > arrival;
  const canSave = guestOk && boatOk && datesOk;

  const save = () => {
    setTried(true);
    if (!canSave) return;
    if (editing) {
      update("reservations", editing.id, { arrival, departure, eta, slipId, notes, ...(quote && !keepOld ? { total: quote.total, multihull } : {}) });
      log(`Updated reservation ${editing.code}`, { reservationId: editing.id, customerId: editing.customerId, boatId: editing.boatId, slipId });
      toast("Reservation updated");
      onClose();
      return;
    }
    // Members (slip holders) are linked to their records. Visiting guests stay on the reservation only.
    const digits = (x: string) => x.replace(/\D/g, "");
    const email = guest.email.trim().toLowerCase();
    const phone = digits(guest.phone);
    const member = state.customers.find((c) => c.kind === "tenant" && ((email && c.email.toLowerCase() === email) || (phone.length >= 7 && digits(c.phone) === phone)));
    const memberBoat = member && state.boats.find((b) => b.ownerId === member.id && b.name.trim().toLowerCase() === newBoat.name.trim().toLowerCase());
    const guestInfo = { firstName: guest.firstName.trim(), lastName: guest.lastName.trim(), phone: guest.phone.trim(), email: guest.email.trim() };
    const boatInfo = { name: newBoat.name.trim(), make: newBoat.make.trim(), length: spec!.length, beam: spec!.beam, draft: spec!.draft, power: newBoat.power };
    const maxCode = Math.max(1000, ...state.reservations.map((r) => parseInt(r.code.replace(/\D/g, ""), 10) || 0));
    const res: Reservation = {
      id: uid("r"), code: `GT-${maxCode + 1}`, customerId: member?.id ?? "", boatId: memberBoat?.id ?? "",
      guest: member ? undefined : guestInfo, boatInfo: memberBoat ? undefined : boatInfo,
      slipId, arrival, departure, eta, status, rate, notes, createdAt: nowISO(), total: quote?.total, multihull,
    };
    add("reservations", res);
    log(`New reservation for ${boatInfo.name}${slipId ? ` in ${slipId}` : ""}`, { reservationId: res.id, customerId: res.customerId || null, boatId: res.boatId || null, slipId });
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
          <button className="btn ghost" onClick={onClose}>{editing ? "Cancel" : "Close"}</button>
          <button className="btn primary" onClick={save}>{editing ? "Save changes" : "Create reservation"}</button>
        </>
      }
    >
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

      {/* GUEST */}
      <div className="form-section">
        <h3>Member</h3>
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

      {/* DATES */}
      <div className="form-section">
        <h3>Dates</h3>
        <div className="form-grid three">
          <Field label="Arriving" hint={arrival === today() ? "Today" : undefined}><input type="date" value={arrival} onChange={(e) => { const v = e.target.value; if (!v) return; setArrival(v); if (departure <= v) setDeparture(addDays(v, 1)); }} /></Field>
          <Field label="Leaving" error={!datesOk} hint={datesOk ? undefined : "Must be after the arrival day"}><input type="date" value={departure} min={addDays(arrival, 1)} onChange={(e) => e.target.value && setDeparture(e.target.value)} /></Field>
          <Field label="Arrival time" hint="Optional"><input type="time" value={eta} onChange={(e) => setEta(e.target.value)} /></Field>
        </div>
      </div>

      {/* SLIP */}
      <div className="form-section">
        <h3>Slip</h3>
        {!spec || !datesOk ? (
          <div className="empty-inline" style={{ paddingTop: 0 }}>Enter the boat's length and beam and the dates to see which slips are free.</div>
        ) : (
          <>
            {chosenEval && !chosenEval.free && (
              <div className="alert amber"><AlertTriangle /><div className="grow">Slip {slipId} is no longer free for these dates.</div><button className="btn sm" onClick={() => setSlipId(null)}>Clear</button></div>
            )}
            <SlipChooser matches={matches ?? []} selected={slipId} onSelect={setSlipId} />
          </>
        )}
      </div>

      {quote && !keepOld && (
        <div className="form-section">
          <h3>Price</h3>
          <PriceBox quote={quote} nights={stayNights} taxPct={card.taxPct} />
          {card.multihullPct > 0 && (
            <label className="check-row"><input type="checkbox" checked={multihull} onChange={(e) => setMultihull(e.target.checked)} />Multihull (adds {card.multihullPct}% to the slip fee)</label>
          )}
        </div>
      )}

      <div className="form-section">
        <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Requests, arrival details…" style={{ minHeight: 60 }} /></Field>
      </div>

    </Modal>
  );
}
