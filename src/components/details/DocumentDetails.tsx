import { useEffect, useMemo, useState } from "react";
import { Check, Download, FileText, RotateCcw, Trash2, Upload, X } from "lucide-react";
import { useStore, uid } from "../../data/store";
import type { Customer, DocKind, MemberDocument } from "../../data/types";
import { byId, fullName } from "../../data/selectors";
import { fileUrl, fmtSize, isImage, isPdf, removeFile, uploadFile, FILE_ACCEPT, checkFile, type SampleInfo } from "../../lib/files";
import { coverState, COVER_META, daysLeft, DOC_KINDS, expiryText } from "../../lib/documents";
import { fmtDate, nowISO, timeAgo } from "../../lib/date";
import { useMarinas } from "../CloudGate";
import { Confirm, DField, Field, Modal, Pill } from "../ui";
import { useGo } from "./common";

export const DOC_STATUS_CLS: Record<MemberDocument["status"], string> = { "Pending review": "sp-blue", Approved: "sp-green", Rejected: "sp-red" };

/** Status as staff see it: approved documents also show whether they're about to run out. */
export function docPill(d: MemberDocument, reminder: number) {
  if (d.archived) return { cls: "sp-gray", label: "Replaced" };
  if (d.status !== "Approved") return { cls: DOC_STATUS_CLS[d.status], label: d.status === "Rejected" ? "Sent back" : "To review" };
  const left = daysLeft(d);
  if (left !== null && left < 0) return { cls: "sp-red", label: "Expired" };
  if (left !== null && left <= reminder) return { cls: "sp-amber", label: "Expiring soon" };
  return { cls: "sp-green", label: "Approved" };
}

export function sampleInfo(state: ReturnType<typeof useStore>["state"], d: MemberDocument): SampleInfo {
  const c = byId(state.customers, d.customerId);
  return { name: fullName(c), boat: byId(state.boats, d.boatId)?.name ?? "", carrier: d.carrier, policy: d.policyNumber, liability: d.liability, expires: d.expiresOn ? fmtDate(d.expiresOn, { year: true }) : "", marina: state.settings.name };
}

export function FilePreview({ path, mime, sample, height = 420 }: { path: string; mime: string; sample?: SampleInfo; height?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    setUrl(null);
    setErr("");
    fileUrl(path, sample).then((u) => live && setUrl(u)).catch((e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="alert red">{err}</div>;
  if (!url) return <div className="doc-preview loading" style={{ height }} />;
  return (
    <div className="doc-preview">
      {isImage(mime, path) ? <img src={url} alt="" style={{ maxHeight: height }} /> : isPdf(mime, path) ? <iframe src={url} title="Document" style={{ height }} /> : <div className="empty-inline">No preview for this file.</div>}
      <a className="btn sm ghost doc-open" href={url} target="_blank" rel="noreferrer"><Download />Open</a>
    </div>
  );
}

/* ---------- drawer ---------- */
export function DocumentHeader({ id }: { id: string }) {
  const { state } = useStore();
  const d = byId(state.documents, id);
  if (!d) return null;
  const c = byId(state.customers, d.customerId);
  const pill = docPill(d, state.settings.docReminderDays ?? 30);
  return (
    <>
      <div className="row" style={{ gap: 8 }}><h2>{d.kind === "Other" ? d.title : d.kind}</h2><Pill cls={pill.cls}>{pill.label}</Pill></div>
      <div className="sub">{fullName(c)}{d.boatId ? ` · ${byId(state.boats, d.boatId)?.name ?? ""}` : ""}</div>
    </>
  );
}

export function DocumentBody({ id }: { id: string }) {
  const { state } = useStore();
  const go = useGo(true);
  const d = byId(state.documents, id);
  if (!d) return null;
  const c = byId(state.customers, d.customerId);
  const left = daysLeft(d);
  return (
    <>
      <div className="d-section">
        <FilePreview path={d.path} mime={d.mime} sample={sampleInfo(state, d)} />
      </div>
      {d.status === "Rejected" && d.reviewNote && <div className="alert red" style={{ margin: "0 0 16px" }}><div><b>Sent back:</b> {d.reviewNote}</div></div>}
      <div className="d-section">
        <h3>Details</h3>
        <div className="d-grid">
          <DField label="Member" value={c ? <button className="link" onClick={() => go({ type: "customer", id: c.id })}>{fullName(c)}</button> : "—"} />
          <DField label={d.kind === "Insurance" ? "Policy expires" : "Valid until"} value={d.expiresOn ? <>{fmtDate(d.expiresOn, { year: true })}<div className="small muted">{expiryText(left)}</div></> : "No expiry"} />
          {d.kind === "Insurance" && <DField label="Insurer" value={d.carrier} />}
          {d.kind === "Insurance" && <DField label="Policy number" value={d.policyNumber} />}
          {d.kind === "Insurance" && <DField label="Liability" value={d.liability ? `$${d.liability.toLocaleString("en-US")}` : ""} />}
          <DField label="File" value={`${d.fileName} · ${fmtSize(d.size)}`} span />
          <DField label="Uploaded" value={`${timeAgo(d.uploadedAt)} by ${d.uploadedBy === "member" ? "the member" : "staff"}`} />
          {d.reviewedAt && <DField label={d.status === "Rejected" ? "Sent back" : "Approved"} value={`${timeAgo(d.reviewedAt)}${d.reviewedBy ? ` by ${byId(state.staff, d.reviewedBy)?.name.split(" ")[0] ?? "staff"}` : ""}`} />}
        </div>
        {d.kind === "Insurance" && state.settings.insuranceMinimum && d.liability != null && d.liability < state.settings.insuranceMinimum ? (
          <div className="alert amber" style={{ marginTop: 14 }}>Liability is below the marina's ${state.settings.insuranceMinimum.toLocaleString("en-US")} minimum.</div>
        ) : null}
      </div>
    </>
  );
}

export function DocumentActions({ id }: { id: string }) {
  const { state, update, remove, log, toast, closeDrawer } = useStore();
  const [reviewing, setReviewing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const d = byId(state.documents, id);
  if (!d) return null;
  return (
    <>
      {d.status === "Pending review" && <button className="btn primary" onClick={() => setReviewing(true)}><Check />Review</button>}
      {d.status !== "Pending review" && <button className="btn" onClick={() => setReviewing(true)}><RotateCcw />Change review</button>}
      <button className="btn ghost push danger" onClick={() => setDeleting(true)} aria-label="Delete document"><Trash2 /></button>
      {reviewing && <ReviewModal doc={d} onClose={() => setReviewing(false)} />}
      {deleting && (
        <Confirm title="Delete this document?" danger confirmLabel="Delete" onClose={() => setDeleting(false)}
          text="The file and its record are removed for good. The member will need to upload it again."
          onConfirm={() => {
            remove("documents", d.id);
            void removeFile(d.path);
            log(`Deleted ${d.kind.toLowerCase()} document for ${fullName(byId(state.customers, d.customerId))}`, { customerId: d.customerId });
            toast("Document deleted");
            closeDrawer();
            void update;
          }} />
      )}
    </>
  );
}

/** Approve (with the dates and amounts filled in) or send back with a note for the member. */
export function ReviewModal({ doc, onClose }: { doc: MemberDocument; onClose: () => void }) {
  const { state, update, log, toast } = useStore();
  const [expiresOn, setExpiresOn] = useState(doc.expiresOn ?? "");
  const [carrier, setCarrier] = useState(doc.carrier ?? "");
  const [policyNumber, setPolicyNumber] = useState(doc.policyNumber ?? "");
  const [liability, setLiability] = useState(doc.liability ? String(doc.liability) : "");
  const [note, setNote] = useState(doc.reviewNote);
  const [mode, setMode] = useState<"approve" | "reject">("approve");
  const [tried, setTried] = useState(false);
  const c = byId(state.customers, doc.customerId);
  const ins = doc.kind === "Insurance";
  const min = state.settings.insuranceMinimum ?? 0;
  const liab = Number(liability.replace(/[^\d.]/g, "")) || null;
  const reasons = ["The certificate has expired", "Please list the marina as additional insured", `Liability is below $${min.toLocaleString("en-US")}`, "We can't read the file. Please send a clearer copy"];

  const save = () => {
    setTried(true);
    if (mode === "approve" && (ins || doc.kind === "Registration") && !expiresOn) return;
    if (mode === "reject" && !note.trim()) return;
    const patch: Partial<MemberDocument> = mode === "approve"
      ? { status: "Approved", expiresOn: expiresOn || null, carrier, policyNumber, liability: liab, reviewNote: "", reviewedBy: state.currentUserId, reviewedAt: nowISO(), reminders: [] }
      : { status: "Rejected", reviewNote: note.trim(), reviewedBy: state.currentUserId, reviewedAt: nowISO() };
    update("documents", doc.id, patch);
    // an approved renewal replaces the older document of the same kind
    if (mode === "approve") {
      for (const old of state.documents) {
        if (old.id !== doc.id && old.customerId === doc.customerId && old.kind === doc.kind && old.kind !== "Other" && !old.archived && (old.boatId === doc.boatId || !old.boatId || !doc.boatId)) update("documents", old.id, { archived: true });
      }
    }
    log(`${mode === "approve" ? "Approved" : "Sent back"} ${doc.kind.toLowerCase()} document for ${fullName(c)}`, { customerId: doc.customerId });
    toast(mode === "approve" ? `${doc.kind} approved` : `Sent back to ${c?.firstName ?? "the member"}`);
    onClose();
  };

  return (
    <Modal title={`Review ${doc.kind.toLowerCase()} · ${fullName(c)}`} size="wide" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className={`btn ${mode === "approve" ? "primary" : "danger"}`} onClick={save}>{mode === "approve" ? <><Check />Approve</> : <><X />Send back</>}</button></>}>
      <div className="review-grid">
        <FilePreview path={doc.path} mime={doc.mime} sample={sampleInfo(state, doc)} height={460} />
        <div>
          <div className="seg fill" style={{ marginBottom: 18 }}>
            <button className={mode === "approve" ? "on" : ""} onClick={() => setMode("approve")}>Approve</button>
            <button className={mode === "reject" ? "on" : ""} onClick={() => setMode("reject")}>Send back</button>
          </div>
          {mode === "approve" ? (
            <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
              <Field label={ins ? "Policy expires" : "Valid until"} error={tried && (ins || doc.kind === "Registration") && !expiresOn} hint="Check it against the certificate. Reminders go out before this date.">
                <input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
              </Field>
              {ins && <Field label="Insurer"><input value={carrier} onChange={(e) => setCarrier(e.target.value)} /></Field>}
              {ins && <Field label="Policy number"><input value={policyNumber} onChange={(e) => setPolicyNumber(e.target.value)} /></Field>}
              {ins && (
                <Field label="Liability coverage" hint={min ? `Your minimum is $${min.toLocaleString("en-US")}.` : undefined} error={!!min && !!liab && liab < min}>
                  <div className="unit"><input inputMode="numeric" value={liability} onChange={(e) => setLiability(e.target.value)} /><span>$</span></div>
                </Field>
              )}
            </div>
          ) : (
            <>
              <Field label={`What should ${c?.firstName ?? "the member"} fix?`} error={tried && !note.trim()} hint="They see this in their app.">
                <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} />
              </Field>
              <div className="choice-row" style={{ marginTop: 10 }}>
                {reasons.filter((r) => min || !r.startsWith("Liability")).map((r) => <button key={r} type="button" className="pill sm-pill" onClick={() => setNote(r)}>{r}</button>)}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Staff upload a document for a member (it counts as reviewed). */
export function UploadDocModal({ customerId, kind: k0 = "Insurance", onClose }: { customerId?: string; kind?: DocKind; onClose: () => void }) {
  const { state, add, update, log, toast, open } = useStore();
  const { currentId } = useMarinas();
  const members = useMemo(() => state.customers.filter((c) => c.kind === "tenant").sort((a, b) => a.lastName.localeCompare(b.lastName)), [state.customers]);
  const [cid, setCid] = useState(customerId ?? "");
  const [kind, setKind] = useState<DocKind>(k0);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [carrier, setCarrier] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [liability, setLiability] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const boats = state.boats.filter((b) => b.ownerId === cid);
  const [boatId, setBoatId] = useState<string>("");
  useEffect(() => { setBoatId(boats.find((b) => b.slipId)?.id ?? boats[0]?.id ?? ""); }, [cid]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setError("");
    if (!cid) return setError("Choose the member.");
    if (!file) return setError("Choose the file.");
    if ((kind === "Insurance" || kind === "Registration") && !expiresOn) return setError("Add the expiry date.");
    setBusy(true);
    try {
      const f = await uploadFile(currentId, `members/${cid}`, file);
      const doc: MemberDocument = {
        id: uid("doc"), customerId: cid, boatId: boatId || null, kind, title: kind === "Other" ? title || "Document" : kind, ...f,
        expiresOn: expiresOn || null, carrier, policyNumber, liability: Number(liability.replace(/[^\d.]/g, "")) || null,
        status: "Approved", reviewNote: "", uploadedBy: "staff", uploadedAt: nowISO(), reviewedBy: state.currentUserId, reviewedAt: nowISO(), reminders: [],
      };
      add("documents", doc);
      for (const old of state.documents) if (old.customerId === cid && old.kind === kind && kind !== "Other" && !old.archived) update("documents", old.id, { archived: true });
      const c = byId(state.customers, cid) as Customer;
      log(`Added ${kind.toLowerCase()} document for ${fullName(c)}`, { customerId: cid });
      toast("Document added", { label: "View", run: () => open({ type: "document", id: doc.id }) });
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Add a document" onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={() => void save()}><Upload />{busy ? "Uploading…" : "Add document"}</button></>}>
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        {error && <div className="alert red" style={{ gridColumn: "1 / -1", marginBottom: 0 }}>{error}</div>}
        {!customerId && (
          <Field label="Member" span>
            <select value={cid} onChange={(e) => setCid(e.target.value)} autoFocus>
              <option value="">Choose a member…</option>
              {members.map((c) => <option key={c.id} value={c.id}>{c.lastName}, {c.firstName}</option>)}
            </select>
          </Field>
        )}
        <Field label="Type" span>
          <div className="seg fill">{DOC_KINDS.map((x) => <button key={x} className={kind === x ? "on" : ""} onClick={() => setKind(x)}>{x}</button>)}</div>
        </Field>
        <Field label="File" span>
          <label className={`file-drop ${file ? "has" : ""}`}>
            <FileText />
            <span>{file ? `${file.name} · ${fmtSize(file.size)}` : "Choose a PDF or photo"}</span>
            <input type="file" accept={FILE_ACCEPT} onChange={(e) => { const f = e.target.files?.[0] ?? null; const p = f ? checkFile(f) : null; setError(p ?? ""); setFile(p ? null : f); }} />
          </label>
        </Field>
        {kind === "Other" && <Field label="Name" span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Survey 2026" /></Field>}
        <Field label={kind === "Insurance" ? "Policy expires" : "Valid until"}><input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} /></Field>
        {boats.length > 0 && (
          <Field label="Boat">
            <select value={boatId} onChange={(e) => setBoatId(e.target.value)}>{boats.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}<option value="">Not about one boat</option></select>
          </Field>
        )}
        {kind === "Insurance" && <Field label="Insurer"><input value={carrier} onChange={(e) => setCarrier(e.target.value)} /></Field>}
        {kind === "Insurance" && <Field label="Policy number"><input value={policyNumber} onChange={(e) => setPolicyNumber(e.target.value)} /></Field>}
        {kind === "Insurance" && <Field label="Liability coverage"><div className="unit"><input inputMode="numeric" value={liability} onChange={(e) => setLiability(e.target.value)} /><span>$</span></div></Field>}
      </div>
    </Modal>
  );
}

/** For the member drawer: their insurance standing and documents. */
export function MemberDocsSection({ c }: { c: Customer }) {
  const { state, open } = useStore();
  const [adding, setAdding] = useState(false);
  const docs = state.documents.filter((d) => d.customerId === c.id && !d.archived);
  const cover = coverState(docs, state.settings);
  const meta = COVER_META[cover.state];
  const reminder = state.settings.docReminderDays ?? 30;
  if (c.kind !== "tenant") return null;
  return (
    <div className="d-section">
      <h3>Documents <button className="link" onClick={() => setAdding(true)}>Add</button></h3>
      <div className="row" style={{ gap: 8, marginBottom: 10 }}>
        <Pill cls={meta.cls}>{meta.label}</Pill>
        {cover.doc?.expiresOn && cover.state !== "missing" && <span className="small muted">{expiryText(cover.days)}</span>}
      </div>
      {docs.length === 0 && <div className="empty-inline" style={{ paddingTop: 0 }}>Nothing on file.</div>}
      {docs.map((d) => {
        const p = docPill(d, reminder);
        return (
          <div key={d.id} className="link-card" role="button" tabIndex={0} onClick={() => open({ type: "document", id: d.id })}>
            <span className="lc-icon"><FileText /></span>
            <span className="lc-body"><div className="lc-title">{d.kind === "Other" ? d.title : d.kind}</div><div className="lc-sub">{d.expiresOn ? expiryText(daysLeft(d)) : d.fileName}</div></span>
            <Pill cls={p.cls}>{p.label}</Pill>
          </div>
        );
      })}
      {adding && <UploadDocModal customerId={c.id} onClose={() => setAdding(false)} />}
    </div>
  );
}
