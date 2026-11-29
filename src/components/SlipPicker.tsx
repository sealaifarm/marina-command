import { useMemo, useState } from "react";
import { AlertTriangle, Check, Sparkles } from "lucide-react";
import { useStore } from "../data/store";
import { byId } from "../data/selectors";
import { rankSlips, type BoatSpec, type SlipMatch } from "../lib/recommend";
import { Modal } from "./ui";
import { fmtDay } from "../lib/date";

export function useSlipMatches(boat: BoatSpec | null, arrival: string, departure: string, excludeResId?: string) {
  const { state } = useStore();
  return useMemo(() => {
    if (!boat || !boat.length || !boat.beam || !arrival || !departure || departure <= arrival) return null;
    return rankSlips(state, boat, arrival, departure, excludeResId);
  }, [state, boat?.length, boat?.beam, boat?.draft, boat?.power, arrival, departure, excludeResId]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function RecommendCard({ m, best, selected, onPick }: { m: SlipMatch; best?: boolean; selected?: boolean; onPick: () => void }) {
  const { state } = useStore();
  const dock = byId(state.docks, m.slip.dockId);
  return (
    <button type="button" className={`rec-card ${selected ? "selected" : ""}`} onClick={onPick}>
      <div className="rec-top">
        <span className="rec-slip">{m.slip.id}</span>
        {best && <span className="rec-best"><Sparkles />Best match</span>}
        {selected && <span className="rec-check"><Check /></span>}
      </div>
      <div className="rec-dock">{dock?.name} · {m.slip.length} × {m.slip.width} ft · {m.slip.depth} ft deep</div>
      <div className="rec-tags">
        {m.highlights.slice(0, 3).map((h) => <span key={h} className="tag">{h}</span>)}
      </div>
    </button>
  );
}

/**
 * Recommended slips first, then every other free slip with the reason it may not be ideal.
 * Any free slip can be chosen. Slips that are booked or unavailable for the dates are not offered.
 */
export function SlipChooser({ matches, selected, onSelect }: { matches: SlipMatch[]; selected: string | null; onSelect: (id: string | null) => void }) {
  const [showAll, setShowAll] = useState(false);
  const free = matches.filter((m) => m.free);
  const top = free.filter((m) => m.fits && !m.temp).slice(0, 3);
  const others = free.filter((m) => !top.includes(m));
  const blockedCount = matches.length - free.length;
  // temporarily available slips always show, so staff know they exist
  const visibleOthers = showAll ? others : others.filter((m, i) => i < 6 || m.temp);
  const toggle = (id: string) => onSelect(selected === id ? null : id);

  if (!free.length) {
    return <div className="alert red"><AlertTriangle />Every slip is booked or unavailable for these dates.</div>;
  }
  return (
    <div className="chooser">
      {top.length > 0 ? (
        <div className="rec-grid">
          {top.map((m, i) => <RecommendCard key={m.slip.id} m={m} best={i === 0} selected={selected === m.slip.id} onPick={() => toggle(m.slip.id)} />)}
        </div>
      ) : (
        <div className="alert amber"><AlertTriangle />No free slip is a perfect fit. Choose the best option below.</div>
      )}
      {others.length > 0 && (
        <>
          <div className="section-label" style={{ marginTop: 18 }}>{top.length ? "Other free slips" : "Free slips"}</div>
          <div className="slip-list">
            {visibleOthers.map((m) => (
              <button type="button" key={m.slip.id} className={`slip-row ${selected === m.slip.id ? "selected" : ""}`} onClick={() => toggle(m.slip.id)}>
                <b>{m.slip.id}</b>
                <span className="muted hide-sm">{m.slip.length} × {m.slip.width} ft · {m.slip.depth} ft deep</span>
                <span className="grow" />
                {m.temp && <span className="slip-temp" title={m.temp.reason}><span className="dot" />Temporarily available{m.temp.until ? ` until ${fmtDay(m.temp.until)}` : ""}</span>}
                {(() => { const w = m.temp ? m.warnings.filter((x) => !x.startsWith("Only free until")) : m.warnings; return w.length ? <span className="slip-warn"><AlertTriangle size={13} />{w.join(", ")}</span> : !m.temp && <span className="small muted">{m.highlights[0]}</span>; })()}
                {selected === m.slip.id && <Check size={16} />}
              </button>
            ))}
          </div>
          {others.length > visibleOthers.length || (showAll && others.length > 6) ? (
            <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setShowAll((s) => !s)}>
              {showAll ? "Show fewer" : `Show all ${others.length} free slips`}
            </button>
          ) : null}
        </>
      )}
      {blockedCount > 0 && <div className="small faint" style={{ marginTop: 10 }}>{blockedCount} other slip{blockedCount > 1 ? "s are" : " is"} booked or unavailable for these dates.</div>}
    </div>
  );
}

/** Pick a slip for an existing reservation. */
export function SlipPicker({
  boat, arrival, departure, excludeResId, current, onPick, onClose, title, confirmLabel,
}: {
  title?: string;
  confirmLabel?: string;
  boat: BoatSpec & { name?: string };
  arrival: string;
  departure: string;
  excludeResId?: string;
  current?: string | null;
  onPick: (slipId: string) => void;
  onClose: () => void;
}) {
  const matches = useSlipMatches(boat, arrival, departure, excludeResId) ?? [];
  const [sel, setSel] = useState<string | null>(current ?? null);
  return (
    <Modal
      title={title ?? `Choose a slip${boat.name ? ` for ${boat.name}` : ""}`}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!sel || sel === current} onClick={() => sel && onPick(sel)}>{confirmLabel ? (sel ? `${confirmLabel} to ${sel}` : confirmLabel) : sel ? `Assign ${sel}` : "Assign slip"}</button>
        </>
      }
    >
      <div className="small muted" style={{ marginBottom: 16 }}>
        {boat.length} ft long · {boat.beam} ft beam · {boat.draft} ft draft · {boat.power} · {fmtDay(arrival)} → {fmtDay(departure)}
      </div>
      <SlipChooser matches={matches} selected={sel} onSelect={setSel} />
      <div style={{ height: 18 }} />
    </Modal>
  );
}
