import { useMemo, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { useStore } from "../data/store";
import { byId, occupant } from "../data/selectors";
import { fmtDate } from "../lib/date";
import { rankSlips, type BoatSpec, type SlipMatch } from "../lib/recommend";
import { Modal } from "./ui";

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

export function SlipPicker({
  boat, arrival, departure, excludeResId, current, onPick, onClose,
}: {
  boat: BoatSpec & { name?: string };
  arrival: string;
  departure: string;
  excludeResId?: string;
  current?: string | null;
  onPick: (slipId: string) => void;
  onClose: () => void;
}) {
  const { state } = useStore();
  const matches = useSlipMatches(boat, arrival, departure, excludeResId) ?? [];
  const [showAll, setShowAll] = useState(false);
  const [sel, setSel] = useState<string | null>(current ?? null);
  const fitting = matches.filter((m) => m.fits);
  const top = fitting.slice(0, 3);
  const rest = fitting.slice(3);
  const nonFit = matches.filter((m) => !m.fits);

  return (
    <Modal
      title={`Choose a slip${boat.name ? ` for ${boat.name}` : ""}`}
      size="wide"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!sel || sel === current} onClick={() => sel && onPick(sel)}>Assign {sel ?? "slip"}</button>
        </>
      }
    >
      <div className="small muted" style={{ marginBottom: 16 }}>
        {boat.length} ft long · {boat.beam} ft beam · {boat.draft} ft draft · {boat.power} · {fmtDate(arrival)} – {fmtDate(departure)}
      </div>
      {top.length === 0 ? (
        <div className="alert amber">No slip fits this boat for these dates. Try different dates or check the slips below.</div>
      ) : (
        <>
          <div className="section-label">Recommended</div>
          <div className="rec-grid">
            {top.map((m, i) => <RecommendCard key={m.slip.id} m={m} best={i === 0} selected={sel === m.slip.id} onPick={() => setSel(m.slip.id)} />)}
          </div>
        </>
      )}
      {rest.length > 0 && (
        <>
          <div className="section-label" style={{ marginTop: 22 }}>Other slips that fit · {rest.length}</div>
          <div className="slip-list">
            {rest.map((m) => (
              <button type="button" key={m.slip.id} className={`slip-row ${sel === m.slip.id ? "selected" : ""}`} onClick={() => setSel(m.slip.id)}>
                <b>{m.slip.id}</b>
                <span className="muted">{m.slip.length} × {m.slip.width} ft · {m.slip.depth} ft · {m.slip.power.join("/")}</span>
                <span className="grow" />
                <span className="small muted hide-sm">{m.highlights[0]}</span>
                {sel === m.slip.id && <Check size={16} />}
              </button>
            ))}
          </div>
        </>
      )}
      <button className="btn ghost sm" style={{ margin: "16px 0 10px" }} onClick={() => setShowAll((s) => !s)}>
        {showAll ? "Hide slips that don't fit" : `Show slips that don't fit · ${nonFit.length}`}
      </button>
      {showAll && (
        <div className="slip-list" style={{ marginBottom: 16 }}>
          {nonFit.map((m) => {
            const occ = occupant(state, m.slip.id);
            return (
              <div key={m.slip.id} className="slip-row disabled">
                <b>{m.slip.id}</b>
                <span className="muted">{m.slip.length} × {m.slip.width} ft</span>
                <span className="grow" />
                <span className="small" style={{ color: "var(--status-lost)" }}>{m.problems[0]}{occ && m.problems[0] === "Assigned to a tenant" ? ` · ${occ.boat.name}` : ""}</span>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
