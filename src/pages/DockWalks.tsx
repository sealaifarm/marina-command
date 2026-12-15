import { useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { WalkHistory, WalkInsights } from "./WalkInsights";
import {
  AlertTriangle, ArrowLeft, Check, ChevronRight, CircleSlash, Clock, Flag, Footprints, Sailboat, Trash2,
} from "lucide-react";
import { useStore, ISSUE_KINDS } from "../data/store";
import type { DockWalk, WalkEntry } from "../data/types";
import { byId, fullName, walkEntryHasProblem, resBoat } from "../data/selectors";
import { daysBetween, fmtDateTime, today, relDayLc, timeAgoLc } from "../lib/date";
import { Confirm, Empty, Modal, PageHead } from "../components/ui";

/* ================= OVERVIEW ================= */
export function DockWalksPage() {
  const { state, startWalk } = useStore();
  const nav = useNavigate();
  const t = today();
  const inProgress = state.walks.filter((w) => !w.completedAt);
  const done = state.walks.filter((w) => w.completedAt).sort((a, b) => b.completedAt!.localeCompare(a.completedAt!));

  const begin = (dockId: string) => nav(`/marina/dock-walks/${startWalk(dockId)}`);
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "history" ? "history" : params.get("tab") === "insights" ? "insights" : "walk";
  const tabs = (
    <div className="seg">
      {([["walk", "Walk"], ["history", "History"], ["insights", "Insights"]] as const).map(([k, l]) => (
        <button key={k} className={tab === k ? "on" : ""} onClick={() => setParams(k === "walk" ? {} : { tab: k }, { replace: true })}>{l}</button>
      ))}
    </div>
  );
  if (tab !== "walk") {
    return (
      <>
        <PageHead title="Dock Walks" actions={tabs} />
        {tab === "history" ? <WalkHistory /> : <WalkInsights />}
      </>
    );
  }

  return (
    <>
      <PageHead title="Dock Walks" actions={tabs} />

      {inProgress.map((w) => {
        const n = w.entries.filter((e) => e.occupancy).length;
        return (
          <div key={w.id} className="alert blue" style={{ alignItems: "center", marginBottom: 18 }}>
            <Footprints />
            <div className="grow"><b>Dock {w.dockId} walk in progress</b> · {n} of {w.entries.length} slips checked · started {timeAgoLc(w.startedAt)}</div>
            <button className="btn sm primary" onClick={() => nav(`/marina/dock-walks/${w.id}`)}>Continue</button>
          </div>
        );
      })}

      {state.docks.length === 0 && <div className="card"><Empty icon={<Footprints />} text="Once your docks are added, you can walk them here." /></div>}
      <div className="walk-docks">
        {state.docks.map((d) => {
          const slips = state.slips.filter((s) => s.dockId === d.id);
          const last = done.find((w) => w.dockId === d.id);
          const active = inProgress.find((w) => w.dockId === d.id);
          const age = last ? daysBetween(last.completedAt!.slice(0, 10), t) : null;
          const due = age === null || age >= state.settings.walkReminderDays;
          const findings = last ? last.entries.filter(walkEntryHasProblem).length : 0;
          return (
            <div key={d.id} className="card walk-dock">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div className="dock-badge">{d.id}</div>
                {active ? <span className="status-pill sp-blue">In progress</span> : age === 0 ? <span className="status-pill sp-green">Walked today</span> : due ? <span className="status-pill sp-amber">Due</span> : null}
              </div>
              <h3>{d.name}</h3>
              <div className="muted small">{d.description} · {slips.length} slips</div>
              <div className="walk-meta">
                <Clock size={14} />
                {last ? <>Last walked {relDayLc(last.completedAt!.slice(0, 10))} by {byId(state.staff, last.staffId)?.name.split(" ")[0]}</> : "Not walked yet"}
              </div>
              {last && findings > 0 && <div className="walk-meta" style={{ color: "#B4302E" }}><AlertTriangle size={14} />{findings} finding{findings > 1 ? "s" : ""} last time</div>}
              <button className={`btn lg block ${active ? "" : "primary"}`} style={{ marginTop: 16 }} onClick={() => begin(d.id)}>
                <Footprints />{active ? "Continue walk" : "Start walk"}
              </button>
            </div>
          );
        })}
      </div>

    </>
  );
}

/* ================= ACTIVE WALK / SUMMARY ================= */
export function DockWalkRun() {
  const { walkId } = useParams();
  const { state } = useStore();
  const walk = byId(state.walks, walkId);
  const nav = useNavigate();
  if (!walk) {
    return <Empty icon={<Footprints />} text="This dock walk was not found." action={<button className="btn" onClick={() => nav("/marina/dock-walks")}>Back to Dock Walks</button>} />;
  }
  return walk.completedAt ? <WalkSummary walk={walk} /> : <ActiveWalk walk={walk} />;
}

function ActiveWalk({ walk }: { walk: DockWalk }) {
  const { state, updateWalkEntry, completeWalk, discardWalk, toast } = useStore();
  const nav = useNavigate();
  const [remainingOnly, setRemainingOnly] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [makeTasks, setMakeTasks] = useState(true);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const checked = walk.entries.filter((e) => e.occupancy).length;
  const total = walk.entries.length;
  const findings = walk.entries.filter((e) => e.occupancy && walkEntryHasProblem(e));
  const dock = byId(state.docks, walk.dockId);

  const goNext = (afterSlip: string) => {
    const idx = walk.entries.findIndex((e) => e.slipId === afterSlip);
    const next = walk.entries.slice(idx + 1).find((e) => !e.occupancy) ?? walk.entries.find((e) => !e.occupancy && e.slipId !== afterSlip);
    if (!next) return;
    // Bring the whole next card into view, just below the sticky header, with some breathing room
    setTimeout(() => {
      const el = refs.current.get(next.slipId);
      if (!el) return;
      const header = document.querySelector(".walk-progress")?.getBoundingClientRect().bottom ?? 140;
      const top = el.getBoundingClientRect().top + window.scrollY - header - 20;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }, 150);
  };

  const finish = () => {
    const made = completeWalk(walk.id, makeTasks);
    toast(made ? `Walk saved. ${made} task${made > 1 ? "s" : ""} created` : "Walk saved");
    setFinishing(false);
  };

  const shown = remainingOnly ? walk.entries.filter((e) => !e.occupancy) : walk.entries;

  return (
    <div className="walk">
      <div className="walk-head">
        <button className="icon-btn plain" onClick={() => nav("/marina/dock-walks")} aria-label="Back"><ArrowLeft /></button>
        <div className="grow">
          <div className="walk-title">{dock?.name} walk</div>
          <div className="small muted">{checked} of {total} slips checked</div>
        </div>
        <button className={`pill ${remainingOnly ? "active" : ""}`} onClick={() => setRemainingOnly((r) => !r)}>To do <span className="count">{total - checked}</span></button>
      </div>
      <div className="progress green walk-progress"><div style={{ width: `${(checked / total) * 100}%` }} /></div>

      <div className="walk-list">
        {shown.map((e) => (
          <WalkCard
            key={e.slipId}
            entry={e}
            refCb={(el) => { if (el) refs.current.set(e.slipId, el); }}
            onChange={(patch) => {
              const wasEmpty = !e.occupancy;
              updateWalkEntry(walk.id, e.slipId, patch);
              if (wasEmpty && patch.occupancy) goNext(e.slipId);
            }}
          />
        ))}
        {shown.length === 0 && (
          <div className="walk-done-note"><Check />Every slip is checked.</div>
        )}
      </div>

      <div className="walk-foot">
        <button className="btn ghost" onClick={() => setDiscard(true)} aria-label="Discard walk"><Trash2 /></button>
        <button className={`btn lg ${checked === total ? "primary" : ""}`} style={{ flex: 1 }} onClick={() => setFinishing(true)}>
          {checked === total ? <><Check />Finish walk</> : `Finish walk (${total - checked} left)`}
        </button>
      </div>

      {finishing && (
        <Modal
          title="Finish dock walk"
          size="narrow"
          onClose={() => setFinishing(false)}
          footer={<><button className="btn ghost" onClick={() => setFinishing(false)}>Keep walking</button><button className="btn primary" onClick={finish}>Save walk</button></>}
        >
          {checked < total && <div className="alert amber"><AlertTriangle />{total - checked} slip{total - checked > 1 ? "s were" : " was"} not checked.</div>}
          {findings.length === 0 ? (
            <div className="alert green"><Check />No problems found.</div>
          ) : (
            <>
              <div className="section-label">{findings.length} finding{findings.length > 1 ? "s" : ""}</div>
              {findings.map((f) => <div key={f.slipId} className="finding-line"><b>{f.slipId}</b> {describeFinding(f, state.boats)}</div>)}
              <label className="check-line">
                <input type="checkbox" checked={makeTasks} onChange={(e) => setMakeTasks(e.target.checked)} />
                Create tasks for these findings
              </label>
            </>
          )}
        </Modal>
      )}
      {discard && <Confirm title="Discard this walk?" text="Everything recorded on this walk will be lost." confirmLabel="Discard" danger onClose={() => setDiscard(false)} onConfirm={() => { discardWalk(walk.id); nav("/marina/dock-walks"); }} />}
    </div>
  );
}

function describeFinding(e: WalkEntry, boats: { id: string; name: string }[]) {
  const parts: string[] = [];
  const exp = boats.find((b) => b.id === e.expectedBoatId)?.name;
  if (e.occupancy === "occupied" && e.match === "different") parts.push(`${e.otherBoat || "Different boat"}${exp ? ` instead of ${exp}` : ""}`);
  if (e.occupancy === "occupied" && !e.expectedBoatId) parts.push(`Unexpected boat${e.otherBoat ? `: ${e.otherBoat}` : ""}`);
  if (e.issues.length) parts.push(e.issues.join(", "));
  if (e.note) parts.push(`“${e.note}”`);
  return parts.join(" · ");
}

function WalkCard({ entry: e, onChange, refCb }: { entry: WalkEntry; onChange: (p: Partial<WalkEntry>) => void; refCb: (el: HTMLDivElement | null) => void }) {
  const { state } = useStore();
  const [flagOpen, setFlagOpen] = useState(e.issues.length > 0 || !!e.note);
  const guestStay = e.expectedBoatId?.startsWith("guest:") ? byId(state.reservations, e.expectedBoatId.slice(6)) : undefined;
  const expected = byId(state.boats, e.expectedBoatId) ?? (guestStay ? resBoat(state, guestStay) : undefined);
  const guestRes = useMemo(() => state.reservations.find((r) => r.slipId === e.slipId && r.status === "Checked in"), [state.reservations, e.slipId]);
  const owner = expected ? byId(state.customers, expected.ownerId) : undefined;
  const done = !!e.occupancy;
  const problem = done && walkEntryHasProblem(e);

  const setOcc = (occ: "occupied" | "vacant") => {
    if (e.occupancy === occ) return onChange({ occupancy: null, match: null });
    onChange({ occupancy: occ, match: occ === "occupied" ? (expected ? "expected" : null) : null, otherBoat: occ === "vacant" ? "" : e.otherBoat });
  };

  return (
    <div ref={refCb} className={`walk-card ${done ? `done ${e.occupancy}` : ""} ${problem ? "problem" : ""}`}>
      <div className="wc-top">
        <div className="wc-slip">{e.slipId}</div>
        <div className="wc-expect">
          {expected ? (
            <>
              <div className="wc-boat"><Sailboat size={14} />{expected.name}</div>
              <div className="small muted">{expected.length} ft {expected.type.toLowerCase()} · {guestRes ? `Guest until ${relDayLc(guestRes.departure)}` : fullName(owner)}</div>
            </>
          ) : (
            <div className="small muted">Should be empty</div>
          )}
        </div>
        {done && <span className={`wc-check ${problem ? "warn" : ""}`}>{problem ? <AlertTriangle /> : <Check />}</span>}
      </div>

      <div className="wc-buttons">
        <button className={`wc-btn occ ${e.occupancy === "occupied" ? "on" : ""} ${e.occupancy === "vacant" ? "off" : ""}`} onClick={() => setOcc("occupied")}>
          <Sailboat />Boat here
        </button>
        <button className={`wc-btn vac ${e.occupancy === "vacant" ? "on" : ""} ${e.occupancy === "occupied" ? "off" : ""}`} onClick={() => setOcc("vacant")}>
          <CircleSlash />Empty
        </button>
      </div>

      {e.occupancy === "occupied" && expected && (
        <div className="wc-extra">
          <div className="seg wc-seg">
            <button className={e.match === "expected" ? "on" : ""} onClick={() => onChange({ match: "expected", otherBoat: "" })}>It's {expected.name}</button>
            <button className={e.match === "different" ? "on" : ""} onClick={() => onChange({ match: "different" })}>Different boat</button>
          </div>
          {e.match === "different" && (
            <input className="input wc-input" autoFocus placeholder="Name of the boat in the slip" value={e.otherBoat} onChange={(ev) => onChange({ otherBoat: ev.target.value })} />
          )}
        </div>
      )}
      {e.occupancy === "occupied" && !expected && (
        <div className="wc-extra">
          <div className="wc-note warn"><AlertTriangle size={15} />No boat is expected here.</div>
          <input className="input wc-input" placeholder="Boat name, if you can see it" value={e.otherBoat} onChange={(ev) => onChange({ otherBoat: ev.target.value })} />
        </div>
      )}
      {e.occupancy === "vacant" && expected && !guestRes && (
        <div className="wc-extra"><div className="wc-note">{expected.name} is out.</div></div>
      )}
      {e.occupancy === "vacant" && guestRes && (
        <div className="wc-extra"><div className="wc-note warn"><AlertTriangle size={15} />Guest {expected?.name} should still be here.</div></div>
      )}

      <div className="wc-flag-row">
        {!flagOpen ? (
          <button className="wc-flag" onClick={() => setFlagOpen(true)}><Flag size={14} />Flag an issue</button>
        ) : (
          <div className="wc-issues">
            <div className="choice-row">
              {ISSUE_KINDS.map((k) => {
                const on = e.issues.includes(k);
                return (
                  <button key={k} className={`pill issue ${on ? "active" : ""}`} onClick={() => onChange({ issues: on ? e.issues.filter((x) => x !== k) : [...e.issues, k] })}>{k}</button>
                );
              })}
            </div>
            <textarea className="notes-area" style={{ minHeight: 60, marginTop: 10 }} placeholder="Add a note" value={e.note} onChange={(ev) => onChange({ note: ev.target.value })} />
          </div>
        )}
      </div>
    </div>
  );
}

function WalkSummary({ walk }: { walk: DockWalk }) {
  const { state, open } = useStore();
  const nav = useNavigate();
  const staff = byId(state.staff, walk.staffId);
  const findings = walk.entries.filter(walkEntryHasProblem);
  const occ = walk.entries.filter((e) => e.occupancy === "occupied").length;
  const vac = walk.entries.filter((e) => e.occupancy === "vacant").length;
  const tasks = state.tasks.filter((t) => t.walkId === walk.id);
  const mins = Math.max(1, Math.round((new Date(walk.completedAt!).getTime() - new Date(walk.startedAt).getTime()) / 60000));
  return (
    <>
      <PageHead
        title={`Dock ${walk.dockId} walk`}
        sub={`${fmtDateTime(walk.completedAt!)} · ${staff?.name} · ${mins} min`}
        actions={<button className="btn" onClick={() => nav("/marina/dock-walks")}><ArrowLeft />All walks</button>}
      />
      <div className="stat-strip">
        <div className="stat dark"><div className="num">{walk.entries.filter((e) => e.occupancy).length}</div><div className="lbl">Slips checked</div></div>
        <div className="stat"><div className="num">{occ}</div><div className="lbl">Boats seen</div></div>
        <div className="stat"><div className="num">{vac}</div><div className="lbl">Empty slips</div></div>
        <div className={`stat ${findings.length ? "red" : "green"}`}><div className="num">{findings.length}</div><div className="lbl">Findings</div></div>
      </div>
      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h2>Findings</h2></div>
          {findings.length === 0 ? <div className="empty-inline" style={{ padding: "10px 24px 22px" }}>Everything looked right.</div> : (
            <div className="list">
              {findings.map((f) => (
                <div key={f.slipId} className="list-row" onClick={() => open({ type: "slip", id: f.slipId })}>
                  <div className="dock-badge sm red">{f.slipId}</div>
                  <div className="grow small">{describeFinding(f, state.boats)}</div>
                  <ChevronRight size={16} color="var(--ink-faint)" />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h2>Tasks from this walk</h2></div>
          {tasks.length === 0 ? <div className="empty-inline" style={{ padding: "10px 24px 22px" }}>No tasks were created.</div> : (
            <div className="list">
              {tasks.map((t) => (
                <div key={t.id} className="list-row" onClick={() => open({ type: "task", id: t.id })}>
                  <div className="grow"><div className="strong small">{t.title}</div><div className="small muted">{byId(state.staff, t.assigneeId)?.name ?? "Unassigned"}</div></div>
                  <span className={`status-pill ${t.status === "Done" ? "sp-green" : t.status === "In progress" ? "sp-amber" : "sp-blue"}`}>{t.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="table-wrap" style={{ marginTop: 18 }}>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Slip</th><th>Seen</th><th>Expected</th><th className="hide-sm">Notes</th></tr></thead>
            <tbody>
              {walk.entries.map((e) => {
                const exp = byId(state.boats, e.expectedBoatId);
                return (
                  <tr key={e.slipId} onClick={() => open({ type: "slip", id: e.slipId })}>
                    <td className="cell-main">{e.slipId}</td>
                    <td>
                      {!e.occupancy ? <span className="faint">Not checked</span> : e.occupancy === "vacant" ? "Empty" : e.match === "different" || !exp ? <span style={{ color: "#B4302E", fontWeight: 600 }}>{e.otherBoat || "Unknown boat"}</span> : exp.name}
                    </td>
                    <td className="muted">{exp?.name ?? "Empty"}</td>
                    <td className="hide-sm small">{[e.issues.join(", "), e.note].filter(Boolean).join(" · ") || <span className="faint">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
