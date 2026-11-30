import { useState } from "react";
import { Check, LifeBuoy, Phone, Plus } from "lucide-react";
import { CopyLink } from "../components/details/common";
import { useStore } from "../data/store";
import { nowISO } from "../lib/date";
import { Empty, PageHead, SlipChip } from "../components/ui";
import { FloatPlanForm } from "../components/FloatPlanForm";
import { fmtWhen, FloatPlanStatus, isOverdue } from "../components/details/FloatPlanDetails";

export default function FloatPlansPage() {
  const { state, open, update, log, toast } = useStore();
  const [tab, setTab] = useState<"out" | "back">("out");
  const [adding, setAdding] = useState(false);
  const out = state.floatPlans.filter((f) => f.status === "Out").sort((a, b) => a.returnBy.localeCompare(b.returnBy));
  const back = state.floatPlans.filter((f) => f.status !== "Out").sort((a, b) => (b.returnedAt ?? b.returnBy).localeCompare(a.returnedAt ?? a.returnBy));
  const overdue = out.filter(isOverdue).length;
  const shown = tab === "out" ? out : back;

  return (
    <div className="obs-page">
      <PageHead title="Float Plans" actions={<button className="btn primary" onClick={() => setAdding(true)}><Plus />New float plan</button>} />

      <div className="seg obs-tabs">
        <button className={tab === "out" ? "on" : ""} onClick={() => setTab("out")}>
          Out now{out.length > 0 && <span className={`obs-count ${overdue ? "" : "neutral"}`}>{out.length}</span>}
        </button>
        <button className={tab === "back" ? "on" : ""} onClick={() => setTab("back")}>History</button>
      </div>

      {shown.length === 0 ? (
        <div className="card"><Empty icon={<LifeBuoy />} text={tab === "out" ? "Nobody is out right now." : "No float plans yet."} /></div>
      ) : (
        <div className="card">
          {shown.map((f) => {
            const late = isOverdue(f);
            return (
              <div key={f.id} className={`obs-row fp-row ${late ? "late" : ""}`} onClick={() => open({ type: "floatplan", id: f.id })}>
                {f.slipId ? <SlipChip slipId={f.slipId} /> : <span className="slip-chip empty">No slip</span>}
                <div className="grow">
                  <div className="obs-title">{f.boatName} <span className="muted small" style={{ fontWeight: 500 }}>· {f.name} · {f.people} aboard</span></div>
                  <div className="small muted">{f.destination}</div>
                  <div className={`small ${late ? "" : "faint"}`} style={late ? { color: "var(--ink)", fontWeight: 600 } : undefined}>
                    {f.status === "Out" ? `Back by ${fmtWhen(f.returnBy)}` : f.returnedAt ? `Back ${fmtWhen(f.returnedAt)}` : `Was due ${fmtWhen(f.returnBy)}`}
                  </div>
                </div>
                <div className="obs-act" onClick={(e) => e.stopPropagation()}>
                  <FloatPlanStatus f={f} />
                  {f.status === "Out" && f.phone && <CopyLink className="icon-btn" href={`tel:${f.phone.replace(/[^\d+]/g, "")}`} copy={f.phone} what="Number" icon={<Phone />} ariaLabel={`Call ${f.name}`} />}
                  {f.status === "Out" && (
                    <button className="btn sm primary" onClick={() => { update("floatPlans", f.id, { status: "Returned", returnedAt: nowISO() }); log(`${f.boatName} is back`, { slipId: f.slipId, boatId: f.boatId, customerId: f.customerId }); toast(`${f.boatName} marked as back`); }}><Check />Back</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {adding && <FloatPlanForm onClose={() => setAdding(false)} />}
    </div>
  );
}
