import { useState } from "react";
import { ChevronRight, FileText, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { useMember } from "./MemberApp";
import { FilePick, FileView, fmtDayLong, fmtWhen, Sheet, SheetForm, useBoatName } from "./ui";
import type { DocKind } from "../data/types";
import type { Portal } from "./api";
import { COVER_META, coverState, daysLeft, DOC_KINDS, expiryText } from "../lib/documents";
import { fmtSize } from "../lib/files";

type Doc = Portal["documents"][number];

const STATUS_PILL: Record<Doc["status"], { cls: string; label: string }> = {
  "Pending review": { cls: "sp-blue", label: "Waiting for review" },
  Approved: { cls: "sp-green", label: "Approved" },
  Rejected: { cls: "sp-red", label: "Needs a new one" },
};

export function MemberDocuments() {
  const { portal: p } = useMember();
  const [upload, setUpload] = useState<DocKind | null>(null);
  const [view, setView] = useState<Doc | null>(null);
  const cover = coverState(p.documents, p.marina);
  const meta = COVER_META[cover.state];
  const needs = p.marina.requireInsurance && p.slips.length > 0;
  return (
    <>
      <div className="mb-hello">
        <h1>Documents</h1>
        <p>Your insurance and boat papers, in one place.</p>
      </div>

      <div className="mb-card" style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <span className={`ic ${cover.state === "ok" ? "green" : cover.state === "pending" ? "blue" : cover.state === "expiring" ? "amber" : "red"}`} style={{ width: 54, height: 54, borderRadius: 16, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", flexShrink: 0 }}>
          {cover.state === "ok" ? <ShieldCheck /> : <ShieldAlert />}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{cover.state === "ok" ? "Your insurance is on file" : meta.label}</div>
          <div className="mb-sub" style={{ fontSize: 14.5 }}>
            {cover.state === "ok" && cover.doc?.expiresOn ? `Good through ${fmtDayLong(cover.doc.expiresOn)}.`
              : cover.state === "missing" ? (needs ? `${p.marina.name} needs current insurance for every slip.${p.marina.insuranceMinimum ? ` At least $${p.marina.insuranceMinimum.toLocaleString("en-US")} liability.` : ""}` : "Upload your insurance certificate when you have it.")
              : cover.state === "pending" ? "The office will check it soon. We'll show it here when it's approved."
              : cover.state === "rejected" ? "The office couldn't accept the last certificate. See the note below."
              : `${expiryText(cover.days)}. Please upload your renewal.`}
          </div>
        </div>
      </div>
      {cover.state !== "ok" && cover.state !== "pending" && (
        <button className="cp-btn" onClick={() => setUpload("Insurance")}>Upload insurance certificate</button>
      )}

      <h2 className="mb-h2">On file <button onClick={() => setUpload("Other")}><Plus size={15} style={{ verticalAlign: -3 }} /> Add</button></h2>
      <div className="mb-card flush">
        {p.documents.length === 0 && <div className="mb-empty">Nothing yet.</div>}
        {p.documents.map((d) => {
          const left = daysLeft(d);
          const pill = d.status === "Approved" && left !== null && left < 0 ? { cls: "sp-red", label: "Expired" } : d.status === "Approved" && left !== null && left <= p.marina.docReminderDays ? { cls: "sp-amber", label: "Expiring soon" } : STATUS_PILL[d.status];
          return (
            <button key={d.id} className="mb-row" onClick={() => setView(d)}>
              <span className="doc-ic"><FileText /></span>
              <span className="grow">
                <b>{d.kind === "Other" ? d.title : d.kind}</b>
                <small>{d.expiresOn ? `${d.status === "Approved" ? expiryText(left) : `Valid until ${fmtDayLong(d.expiresOn)}`}` : `Added ${fmtWhen(d.uploadedAt)}`}</small>
                <span className={`status-pill ${pill.cls}`} style={{ marginTop: 8 }}>{pill.label}</span>
              </span>
              <ChevronRight className="go" />
            </button>
          );
        })}
      </div>

      {upload && <UploadSheet kind={upload} onClose={() => setUpload(null)} />}
      {view && <DocSheet doc={view} onClose={() => setView(null)} />}
    </>
  );
}

function DocSheet({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const { portal: p, api, act } = useMember();
  const boatName = useBoatName();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Sheet title={doc.kind === "Other" ? doc.title : doc.kind} onClose={onClose}>
      <div className="mb-form">
        {doc.status === "Rejected" && doc.reviewNote && <div className="cp-error" style={{ fontWeight: 500 }}><b>From the office:</b> {doc.reviewNote}</div>}
        <dl className="mb-kv">
          <dt>Status</dt><dd>{STATUS_PILL[doc.status].label}</dd>
          {doc.expiresOn && <><dt>Valid until</dt><dd>{fmtDayLong(doc.expiresOn)}</dd></>}
          {doc.carrier && <><dt>Insurer</dt><dd>{doc.carrier}</dd></>}
          {doc.policyNumber && <><dt>Policy</dt><dd>{doc.policyNumber}</dd></>}
          {doc.liability ? <><dt>Liability</dt><dd>${doc.liability.toLocaleString("en-US")}</dd></> : null}
          {doc.boatId && <><dt>Boat</dt><dd>{boatName(doc.boatId)}</dd></>}
          <dt>File</dt><dd>{doc.fileName} · {fmtSize(doc.size)}</dd>
        </dl>
        <FileView path={doc.path} mime={doc.mime} alt={doc.title} sample={{ name: `${p.me.firstName} ${p.me.lastName}`, boat: boatName(doc.boatId) ?? "", carrier: doc.carrier, policy: doc.policyNumber, liability: doc.liability, expires: doc.expiresOn ? fmtDayLong(doc.expiresOn) : "", marina: p.marina.name }} />
        {err && <div className="cp-error">{err}</div>}
        {doc.status === "Pending review" && (
          <button className="cp-btn ghost" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await act(() => api.removeDocument(doc.id), "Document removed"); onClose(); } catch (e) { setErr((e as Error).message); setBusy(false); }
          }}>{busy ? "Removing…" : "Remove this document"}</button>
        )}
      </div>
    </Sheet>
  );
}

export function UploadSheet({ kind: initial, onClose }: { kind: DocKind; onClose: () => void }) {
  const { portal: p, api, act } = useMember();
  const [kind, setKind] = useState<DocKind>(initial);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [carrier, setCarrier] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [liability, setLiability] = useState("");
  const [boatId, setBoatId] = useState<string | null>(p.boats.find((b) => b.slipId)?.id ?? p.boats[0]?.id ?? null);
  const ins = kind === "Insurance";
  return (
    <Sheet title={ins ? "Upload insurance" : "Upload a document"} onClose={onClose}>
      <SheetForm submitLabel="Send to the office" onSubmit={async () => {
        if (!file) throw new Error("Please choose the file or take a photo of it.");
        if ((ins || kind === "Registration") && !expiresOn) throw new Error("Please add the date it expires. It's printed on the certificate.");
        if (kind === "Other" && !title.trim()) throw new Error("Please give it a name.");
        await act(() => api.addDocument({ kind, title: kind === "Other" ? title : kind, expiresOn, carrier, policyNumber, liability, boatId, file }), "Sent. The office will review it.");
        onClose();
      }}>
        {initial !== "Insurance" && (
          <div className="cp-field">
            <label>What is it?</label>
            <div className="cp-choices">{DOC_KINDS.map((k) => <button type="button" key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{k}</button>)}</div>
          </div>
        )}
        <FilePick file={file} onFile={setFile} label={ins ? "Choose your certificate" : "Choose the file"} hint="A PDF, or a clear photo of the page" />
        {kind === "Other" && (
          <div className="cp-field"><label htmlFor="t">Name</label><input id="t" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="For example: Survey 2026" /></div>
        )}
        <div className="cp-field">
          <label htmlFor="exp">{ins ? "Policy expires on" : "Valid until"} {!(ins || kind === "Registration") && <span>Optional</span>}</label>
          <input id="exp" type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
        </div>
        {ins && (
          <>
            <div className="mb-two">
              <div className="cp-field"><label htmlFor="car">Insurer</label><input id="car" value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="BoatUS" /></div>
              <div className="cp-field"><label htmlFor="pol">Policy number</label><input id="pol" value={policyNumber} onChange={(e) => setPolicyNumber(e.target.value)} /></div>
            </div>
            <div className="cp-field">
              <label htmlFor="lia">Liability coverage {p.marina.insuranceMinimum ? <span>The marina needs at least ${p.marina.insuranceMinimum.toLocaleString("en-US")}</span> : null}</label>
              <input id="lia" inputMode="numeric" value={liability} onChange={(e) => setLiability(e.target.value)} placeholder="$500,000" />
            </div>
          </>
        )}
        {p.boats.length > 1 && (
          <div className="cp-field">
            <label>Which boat?</label>
            <div className="cp-choices">{p.boats.map((b) => <button type="button" key={b.id} className={boatId === b.id ? "on" : ""} onClick={() => setBoatId(b.id)}>{b.name}</button>)}</div>
          </div>
        )}
      </SheetForm>
    </Sheet>
  );
}
