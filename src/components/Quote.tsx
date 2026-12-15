import { useState } from "react";
import { Copy } from "lucide-react";
import { useStore } from "../data/store";
import type { Power } from "../data/types";
import { addDays, today } from "../lib/date";
import { estimate, ratesOf, type Quote, type Term } from "../lib/rates";
import { Field, Modal } from "./ui";
import { useUI } from "./Layout";

export const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The line-by-line price from a rate card, with the total. */
export function PriceBox({ quote, nights, taxPct, label }: { quote: Quote; nights?: number; taxPct: number; label?: string }) {
  return (
    <div className="price-box">
      <div className="price-lines">
        {quote.lines.map((l) => <div key={l.label}><span>{l.label}<small>{l.detail}</small></span><b>{usd(l.amount)}</b></div>)}
        {quote.tax > 0 && <div><span>Tax<small>{taxPct}%</small></span><b>{usd(quote.tax)}</b></div>}
        {quote.lines.length === 0 && <div><span className="muted">No rate set for this. Add it in Settings, Rates.</span><b /></div>}
      </div>
      <div className="price-total">
        <span>{label ?? (nights ? `${nights} night${nights === 1 ? "" : "s"}` : "Total")}{quote.perNight && nights && nights > 1 ? ` · ${usd(quote.perNight)} a night` : ""}</span>
        <b>{usd(quote.total)}</b>
      </div>
      {quote.note && <div className="small muted" style={{ marginTop: 8 }}>{quote.note}</div>}
    </div>
  );
}

const TERMS: { k: Term; l: string }[] = [{ k: "stay", l: "Nights" }, { k: "monthly", l: "Monthly" }, { k: "seasonal", l: "Season" }, { k: "annual", l: "Annual" }];

/** Quick quote: price any boat for any stay, from the marina's own rate card. */
export function QuoteModal({ onClose }: { onClose: () => void }) {
  const { state, toast } = useStore();
  const ui = useUI();
  const card = ratesOf(state.settings);
  const [term, setTerm] = useState<Term>("stay");
  const [length, setLength] = useState("");
  const [nights, setNights] = useState("3");
  const [months, setMonths] = useState("1");
  const [power, setPower] = useState<Power | "none">("30A");
  const [multihull, setMultihull] = useState(false);
  const len = parseFloat(length) || 0;
  const n = Math.max(1, Math.round(Number(nights) || 1));
  const m = Math.max(1, Math.round(Number(months) || 1));
  const q = len ? estimate(card, { term, length: len, nights: n, months: m, power, multihull }) : null;
  const label = term === "stay" ? undefined : term === "monthly" ? `${m} month${m === 1 ? "" : "s"}` : term === "seasonal" ? `Season, ${card.seasonLabel}` : "One year";

  const copy = () => {
    if (!q) return;
    const text = [`Quote for a ${len} ft ${multihull ? "multihull" : "boat"} at ${state.settings.name}`, ...q.lines.map((l) => `${l.label}: ${usd(l.amount)}`), ...(q.tax ? [`Tax: ${usd(q.tax)}`] : []), `Total: ${usd(q.total)}`].join("\n");
    void navigator.clipboard?.writeText(text).then(() => toast("Quote copied"));
  };

  return (
    <Modal title="Price a slip" onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>Close</button>
        {q && <button className="btn" onClick={copy}><Copy />Copy</button>}
        {q && term === "stay" && <button className="btn primary" onClick={() => { onClose(); ui.newReservation({ arrival: today(), departure: addDays(today(), n) }); }}>Make a reservation</button>}
      </>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        <Field label="How long" span>
          <div className="seg fill">{TERMS.map((t) => <button key={t.k} className={term === t.k ? "on" : ""} onClick={() => setTerm(t.k)}>{t.l}</button>)}</div>
        </Field>
        <Field label="Boat length"><div className="unit"><input autoFocus inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} placeholder="34" /><span>ft</span></div></Field>
        {term === "stay" && <Field label="Nights"><input inputMode="numeric" value={nights} onChange={(e) => setNights(e.target.value)} /></Field>}
        {term === "monthly" && <Field label="Months"><input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} /></Field>}
        {(term === "stay" || term === "monthly") && (
          <Field label="Shore power">
            <select value={power} onChange={(e) => setPower(e.target.value as Power | "none")}><option value="none">None</option><option>30A</option><option>50A</option><option>100A</option></select>
          </Field>
        )}
        {card.multihullPct > 0 && (
          <Field label="Hull">
            <div className="seg fill"><button className={!multihull ? "on" : ""} onClick={() => setMultihull(false)}>Monohull</button><button className={multihull ? "on" : ""} onClick={() => setMultihull(true)}>Multihull</button></div>
          </Field>
        )}
        <div style={{ gridColumn: "1 / -1" }}>
          {q ? <PriceBox quote={q} nights={term === "stay" ? n : undefined} taxPct={card.taxPct} label={label} /> : <div className="price-box empty">Enter the boat's length to see the price.</div>}
        </div>
      </div>
    </Modal>
  );
}
