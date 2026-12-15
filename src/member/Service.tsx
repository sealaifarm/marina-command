import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ChevronRight, Plus, Wrench } from "lucide-react";
import { useMember } from "./MemberApp";
import { fmtDayLong, fmtWhen, money, Sheet, SheetForm, StageProgress, useBoatName } from "./ui";
import { ServiceSheet } from "./Home";
import { STAGE_LABEL_MEMBER, STAGE_CLS } from "../lib/service";

export function MemberServicePage() {
  const { portal: p } = useMember();
  const nav = useNavigate();
  const boatName = useBoatName();
  const [asking, setAsking] = useState(false);
  const open = p.workOrders.filter((w) => w.stage !== "Complete");
  const done = p.workOrders.filter((w) => w.stage === "Complete");
  return (
    <>
      <div className="mb-hello">
        <h1>Service</h1>
        <p>Work on your boat, from request to done.</p>
      </div>
      <button className="cp-btn" onClick={() => setAsking(true)} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}><Plus size={20} />Request service</button>
      {open.length === 0 && done.length === 0 && (
        <div className="mb-card mb-empty"><Wrench style={{ width: 28, height: 28, color: "var(--ink-faint)" }} /><p>Nothing yet. When you ask for work on your boat, you'll follow it here step by step.</p></div>
      )}
      {open.map((w) => (
        <button key={w.id} className="mb-card" style={{ width: "100%", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", display: "block" }} onClick={() => nav(`/member/service/${w.id}`)}>
          <div className="mb-wo-top">
            <div className="grow">
              <div className="mb-wo-title">{w.title}</div>
              <div className="mb-wo-sub">{w.number}{boatName(w.boatId) ? ` · ${boatName(w.boatId)}` : ""}{w.scheduledFor && w.stage === "Scheduled" ? ` · ${fmtDayLong(w.scheduledFor)}` : ""}</div>
            </div>
            {w.approval?.state === "waiting" ? <span className="status-pill sp-blue">Estimate ready</span> : <span className={`status-pill ${STAGE_CLS[w.stage]}`}>{STAGE_LABEL_MEMBER[w.stage]}</span>}
          </div>
          <StageProgress stage={w.stage} done={w.checklistDone} total={w.checklistTotal} onHold={w.onHold} />
        </button>
      ))}
      {done.length > 0 && (
        <>
          <h2 className="mb-h2">Finished</h2>
          <div className="mb-card flush">
            {done.map((w) => (
              <button key={w.id} className="mb-row" onClick={() => nav(`/member/service/${w.id}`)}>
                <span className="grow"><b>{w.title}</b><small>{w.number} · Done {w.completedAt ? fmtWhen(w.completedAt) : ""}</small></span>
                <ChevronRight className="go" />
              </button>
            ))}
          </div>
        </>
      )}
      {asking && <ServiceSheet onClose={() => setAsking(false)} />}
    </>
  );
}

export function MemberWorkOrder() {
  const { id } = useParams();
  const { portal: p, api, act } = useMember();
  const nav = useNavigate();
  const boatName = useBoatName();
  const [deciding, setDeciding] = useState<"approve" | "decline" | null>(null);
  const w = p.workOrders.find((x) => x.id === id);
  if (!w) return <div className="mb-card mb-empty">This work order isn't here anymore. <button className="cp-back" onClick={() => nav("/member/service")}>Back to Service</button></div>;
  const lastSeen = p.me.lastSeenAt ?? "";
  const q = w.quote;
  return (
    <>
      <button className="cp-back" onClick={() => nav("/member/service")}><ArrowLeft />Service</button>
      <div>
        <div className="mb-wo-sub" style={{ fontWeight: 600 }}>{w.number}{boatName(w.boatId) ? ` · ${boatName(w.boatId)}` : ""}{w.slipId ? ` · Slip ${w.slipId}` : ""}</div>
        <h1 className="mb-title">{w.title}</h1>
        {w.description && <p className="mb-sub">{w.description}</p>}
      </div>
      <div className="mb-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <b style={{ fontSize: 18 }}>{w.stage === "Complete" ? "All done" : STAGE_LABEL_MEMBER[w.stage]}</b>
          {w.scheduledFor && w.stage !== "Complete" && <span className="mb-sub" style={{ margin: 0 }}>{fmtDayLong(w.scheduledFor)}</span>}
        </div>
        <StageProgress stage={w.stage} done={w.checklistDone} total={w.checklistTotal} onHold={w.onHold} />
        {w.checklistTotal > 0 && w.stage === "In progress" && <p className="mb-sub" style={{ fontSize: 14 }}>{w.checklistDone} of {w.checklistTotal} steps done</p>}
      </div>

      {q && (
        <div className="mb-quote">
          <div className="mb-sub" style={{ margin: 0, fontWeight: 600 }}>{w.approval.state === "waiting" ? "Estimate for your approval" : "Estimate"}</div>
          <div className="mb-quote-total">{money(q.total)}</div>
          <div className="mb-quote-lines">
            {q.hours > 0 && <div><span>Labor, about {q.hours} h</span><span>{money(q.hours * q.laborRate)}</span></div>}
            {q.parts > 0 && <div><span>Parts and materials</span><span>{money(q.parts)}</span></div>}
            {q.note && <div style={{ display: "block", color: "var(--ink)" }}>{q.note}</div>}
          </div>
          {w.approval.state === "waiting" ? (
            <div className="mb-quote-btns">
              <button className="cp-btn ghost" onClick={() => setDeciding("decline")}>Decline</button>
              <button className="cp-btn green" onClick={() => setDeciding("approve")}>Approve</button>
            </div>
          ) : (
            <span className={`status-pill ${w.approval.state === "approved" ? "sp-green" : w.approval.state === "declined" ? "sp-red" : "sp-gray"}`}>
              {w.approval.state === "approved" ? `Approved${w.approval.at ? ` ${/^(Today|Yesterday)/.test(fmtWhen(w.approval.at)) ? fmtWhen(w.approval.at).toLowerCase() : `on ${fmtWhen(w.approval.at)}`}` : ""}` : w.approval.state === "declined" ? "Declined" : "No approval needed"}
            </span>
          )}
        </div>
      )}

      <h2 className="mb-h2">Updates</h2>
      <div className="mb-card">
        {w.updates.length === 0 ? <p className="mb-sub" style={{ margin: 0 }}>No updates yet.</p> : (
          <div className="mb-timeline">
            {[...w.updates].reverse().map((u) => (
              <div key={u.id} className={`mb-tl ${u.stage ? "stage" : ""} ${u.byMember ? "me" : ""} ${!u.byMember && u.at > lastSeen ? "new" : ""}`}>
                <b>{u.text}</b>
                <small>{fmtWhen(u.at)}{u.byMember ? " · You" : ""}</small>
              </div>
            ))}
          </div>
        )}
      </div>

      {deciding && (
        <Sheet title={deciding === "approve" ? "Approve the estimate?" : "Decline the estimate?"} onClose={() => setDeciding(null)}>
          <DecideForm approve={deciding === "approve"} total={q ? money(q.total) : ""} onDone={() => setDeciding(null)} run={(note) => act(() => api.respondEstimate(w.id, deciding === "approve", note), deciding === "approve" ? "Approved. We'll get it scheduled." : "Thanks for letting us know.")} />
        </Sheet>
      )}
    </>
  );
}

function DecideForm({ approve, total, run, onDone }: { approve: boolean; total: string; run: (note: string) => Promise<void>; onDone: () => void }) {
  const [note, setNote] = useState("");
  return (
    <SheetForm submitLabel={approve ? `Approve ${total}` : "Decline"} onSubmit={async () => { await run(note); onDone(); }}>
      <p className="cp-text" style={{ margin: 0, fontSize: 16 }}>{approve ? "The marina will schedule the work. If anything changes the price, they'll ask you first." : "The marina won't start the work. You can tell them why, or call to talk it over."}</p>
      <div className="cp-field">
        <label htmlFor="note">Note for the marina <span>Optional</span></label>
        <textarea id="note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={approve ? "For example: please call before starting" : "For example: I'd like to do it in the spring"} />
      </div>
    </SheetForm>
  );
}
