import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileCheck2, FileText, Search, Upload } from "lucide-react";
import { useStore } from "../data/store";
import { byId, fullName } from "../data/selectors";
import { coverState, COVER_META, daysLeft, expiryText, reminderDays, slipHolders, type CoverState } from "../lib/documents";
import { fmtDate, timeAgo } from "../lib/date";
import { Avatar, Empty, PageHead, Pill, SlipChip } from "../components/ui";
import { docPill, UploadDocModal } from "../components/details/DocumentDetails";

type Filter = "attention" | "review" | "expiring" | "expired" | "missing" | "all";

/** Insurance and documents: what's waiting for review, and who's about to run out. */
export function DocumentsPage() {
  const { state, open } = useStore();
  const [params] = useSearchParams();
  const fromLink = params.get("show") as Filter | null;
  const [f, setF] = useState<Filter>(fromLink && ["attention", "review", "expiring", "expired", "missing", "all"].includes(fromLink) ? fromLink : "attention");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const days = reminderDays(state.settings);

  const toReview = useMemo(
    () => state.documents.filter((d) => d.status === "Pending review" && !d.archived).sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt)),
    [state.documents],
  );

  // everyone with a slip, plus any other member with documents on file
  const members = useMemo(() => {
    const ids = new Set(slipHolders(state).map((c) => c.id));
    for (const d of state.documents) ids.add(d.customerId);
    return state.customers
      .filter((c) => ids.has(c.id))
      .map((c) => {
        const docs = state.documents.filter((d) => d.customerId === c.id && !d.archived);
        const cover = coverState(docs, state.settings);
        const slips = state.boats.filter((b) => b.ownerId === c.id && b.slipId).map((b) => b.slipId as string);
        return { c, docs, cover, slips };
      });
  }, [state.customers, state.documents, state.boats, state.settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = (s: CoverState[]) => members.filter((m) => s.includes(m.cover.state)).length;
  const counts = { expiring: count(["expiring"]), expired: count(["expired", "rejected"]), missing: count(["missing"]), ok: count(["ok"]) };

  const show: Record<Exclude<Filter, "review">, CoverState[]> = {
    attention: ["expiring", "expired", "rejected", "missing", "pending"],
    expiring: ["expiring"],
    expired: ["expired", "rejected"],
    missing: ["missing"],
    all: ["ok", "expiring", "expired", "rejected", "missing", "pending"],
  };
  const order: Record<CoverState, number> = { expired: 0, rejected: 1, pending: 2, expiring: 3, missing: 4, ok: 5 };
  const s = q.toLowerCase().trim();
  const rows = f === "review" ? [] : members
    .filter((m) => show[f].includes(m.cover.state))
    .filter((m) => !s || `${fullName(m.c)} ${m.slips.join(" ")} ${state.boats.filter((b) => b.ownerId === m.c.id).map((b) => b.name).join(" ")}`.toLowerCase().includes(s))
    .sort((a, b) => order[a.cover.state] - order[b.cover.state] || (a.cover.days ?? 9999) - (b.cover.days ?? 9999) || a.c.lastName.localeCompare(b.c.lastName));
  const reviewRows = toReview.filter((d) => !s || fullName(byId(state.customers, d.customerId)).toLowerCase().includes(s));

  const pills: { k: Filter; label: string; n: number }[] = [
    { k: "attention", label: "Needs attention", n: members.filter((m) => m.cover.state !== "ok").length },
    { k: "review", label: "To review", n: toReview.length },
    { k: "expiring", label: "Expiring soon", n: counts.expiring },
    { k: "expired", label: "Expired", n: counts.expired },
    { k: "missing", label: "No insurance", n: counts.missing },
    { k: "all", label: "All members", n: members.length },
  ];

  return (
    <>
      <PageHead title="Documents" sub={state.settings.requireInsurance ? "Insurance is required for every slip holder" : undefined}
        actions={<button className="btn primary" onClick={() => setAdding(true)}><Upload />Add document</button>} />
      <div className="stat-strip">
        <button className="stat blue" onClick={() => setF("review")}><div className="num">{toReview.length}</div><div className="lbl">To review</div></button>
        <button className="stat amber" onClick={() => setF("expiring")}><div className="num">{counts.expiring}</div><div className="lbl">Expiring in {days} days</div></button>
        <button className="stat red" onClick={() => setF("expired")}><div className="num">{counts.expired}</div><div className="lbl">Expired</div></button>
        <button className="stat" onClick={() => setF("missing")}><div className="num">{counts.missing}</div><div className="lbl">No insurance</div></button>
      </div>
      <div className="filters">
        {pills.map((p) => <button key={p.k} className={`pill ${f === p.k ? "active" : ""}`} onClick={() => setF(p.k)}>{p.label} <span className="count">{p.n}</span></button>)}
        <span className="spacer" />
        <div className="search-wrap" style={{ maxWidth: 260 }}><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Member, boat or slip" /></div>
      </div>

      {f === "review" ? (
        <div className="table-wrap">
          <div className="table-scroll">
            <table style={{ minWidth: 640 }}>
              <thead><tr><th>Member</th><th>Document</th><th className="hide-sm">Expires</th><th className="hide-sm">Sent</th><th /></tr></thead>
              <tbody>
                {reviewRows.map((d) => {
                  const c = byId(state.customers, d.customerId);
                  return (
                    <tr key={d.id} onClick={() => open({ type: "document", id: d.id })}>
                      <td><div className="cell-person"><Avatar name={fullName(c)} /><div className="cell-main">{fullName(c)}</div></div></td>
                      <td><div className="cell-main">{d.kind === "Other" ? d.title : d.kind}</div><div className="cell-sub">{d.fileName}</div></td>
                      <td className="hide-sm nowrap">{d.expiresOn ? fmtDate(d.expiresOn, { year: true }) : <span className="faint">—</span>}</td>
                      <td className="hide-sm">{timeAgo(d.uploadedAt)}</td>
                      <td className="right"><span className="btn sm">Review</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {reviewRows.length === 0 && <Empty icon={<FileCheck2 />} text="Nothing waiting for review." />}
        </div>
      ) : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table style={{ minWidth: 700 }}>
              <thead><tr><th>Member</th><th>Slip</th><th>Insurance</th><th className="hide-sm">Expires</th><th className="hide-sm">On file</th></tr></thead>
              <tbody>
                {rows.map(({ c, docs, cover, slips }) => {
                  const meta = COVER_META[cover.state];
                  const pending = docs.find((d) => d.status === "Pending review");
                  return (
                    <tr key={c.id} onClick={() => open(pending ? { type: "document", id: pending.id } : { type: "customer", id: c.id })}>
                      <td><div className="cell-person"><Avatar name={fullName(c)} /><div><div className="cell-main">{fullName(c)}</div><div className="cell-sub">{c.phone}</div></div></div></td>
                      <td>{slips.length ? slips.map((sl) => <span key={sl} style={{ marginRight: 4 }}><SlipChip slipId={sl} /></span>) : <span className="faint">—</span>}</td>
                      <td><Pill cls={meta.cls}>{meta.label}</Pill></td>
                      <td className="hide-sm nowrap">{cover.doc?.expiresOn ? <><div>{fmtDate(cover.doc.expiresOn, { year: true })}</div><div className="cell-sub">{expiryText(daysLeft(cover.doc))}</div></> : <span className="faint">—</span>}</td>
                      <td className="hide-sm">{docs.length ? docs.map((d) => { const p = docPill(d, days); return <span key={d.id} className={`doc-tag ${p.cls}`} title={p.label}><FileText />{d.kind === "Other" ? d.title : d.kind}</span>; }) : <span className="faint">Nothing</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <Empty icon={<FileCheck2 />} text={f === "attention" ? "Everyone's insurance is in order." : "No members here."} />}
        </div>
      )}
      {adding && <UploadDocModal onClose={() => setAdding(false)} />}
    </>
  );
}
