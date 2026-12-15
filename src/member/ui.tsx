import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Camera, Check, FileUp, Minus, Pause, Plus, X } from "lucide-react";
import type { ReportCategory, WOStage } from "../data/types";
import { WO_STAGES } from "../data/types";
import { checkFile, FILE_ACCEPT, fileUrl, fmtSize, isImage, isPdf, type SampleInfo } from "../lib/files";
import { progressOf, STAGE_LABEL_MEMBER, stageIndex } from "../lib/service";
import { useMember } from "./MemberApp";

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = prev; };
  }, [onClose]);
  return createPortal(
    <>
      <div className="mb-sheet-bg" onClick={onClose} />
      <div className="mb-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="mb-sheet-grip" />
        <div className="mb-sheet-head">
          <h2>{title}</h2>
          <button className="mb-x" onClick={onClose} aria-label="Close"><X /></button>
        </div>
        {children}
      </div>
    </>,
    document.body,
  );
}

/** A form that shows the server's answer: busy while saving, the error if it failed, closes only when it worked. */
export function SheetForm({ submitLabel, onSubmit, children, danger }: { submitLabel: string; onSubmit: () => Promise<void>; children: ReactNode; danger?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit();
    } catch (err) {
      setError((err as Error).message || "Something went wrong. Please try again.");
      setBusy(false);
    }
  };
  return (
    <form className="mb-form" onSubmit={submit} noValidate>
      {children}
      {error && <div className="cp-error" role="alert">{error}</div>}
      <button className={`cp-btn ${danger ? "" : ""}`} disabled={busy}>{busy ? "Sending…" : submitLabel}</button>
    </form>
  );
}

export function StageProgress({ stage, done = 0, total = 0, onHold }: { stage: WOStage; done?: number; total?: number; onHold?: string | null }) {
  const p = progressOf(stage, done, total);
  const i = stageIndex(stage);
  return (
    <div className={`mb-progress ${onHold ? "hold" : ""}`}>
      <div className="mb-progress-track" role="progressbar" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${STAGE_LABEL_MEMBER[stage]}`}>
        <div style={{ width: `${Math.max(4, p * 100)}%` }} />
      </div>
      <div className="mb-progress-steps">
        {WO_STAGES.map((s, n) => <span key={s} className={n === i ? "now" : n < i ? "done" : ""}>{STAGE_LABEL_MEMBER[s]}</span>)}
      </div>
      {onHold && <div className="mb-hold"><Pause />Paused: {onHold}</div>}
    </div>
  );
}

export const CATEGORIES: ReportCategory[] = ["Electrical", "Water", "Dock repair", "Security", "Neighbor boat", "Facilities", "Safety", "Other"];
export const CATEGORY_LABEL: Record<ReportCategory, string> = {
  Electrical: "Power", Water: "Water", "Dock repair": "Dock", Security: "Security", "Neighbor boat": "Another boat", Facilities: "Restrooms & grounds", Safety: "Safety hazard", Other: "Something else",
};

/** Take a photo or pick a file. */
export function FilePick({ file, onFile, label, hint, photoOnly }: { file: File | null; onFile: (f: File | null) => void; label: string; hint: string; photoOnly?: boolean }) {
  const [err, setErr] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) { setPreview(null); return; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <div className="cp-field">
      <label className={`mb-file ${file ? "has" : ""}`}>
        <span className="ic">{file ? <Check /> : photoOnly ? <Camera /> : <FileUp />}</span>
        <span className="grow">
          <b>{file ? file.name : label}</b>
          <small>{file ? `${fmtSize(file.size)} · Tap to change` : hint}</small>
        </span>
        <input type="file" accept={photoOnly ? "image/*" : FILE_ACCEPT} onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          const problem = f ? checkFile(f) : null;
          setErr(problem ?? "");
          onFile(problem ? null : f);
          e.target.value = "";
        }} />
      </label>
      {preview && <img src={preview} alt="" className="mb-photo" />}
      {file && <button type="button" className="cp-back" style={{ padding: 0, fontSize: 15 }} onClick={() => onFile(null)}>Remove</button>}
      {err && <div className="cp-error">{err}</div>}
    </div>
  );
}

export function Stepper({ value, onChange, min = 1, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="cp-stepper">
      <button type="button" aria-label={`Fewer ${label}`} onClick={() => onChange(Math.max(min, value - 1))}><Minus /></button>
      <span>{value}</span>
      <button type="button" aria-label={`More ${label}`} onClick={() => onChange(Math.min(max, value + 1))}><Plus /></button>
    </div>
  );
}

/** Show a document or photo from storage. */
export function FileView({ path, mime, sample, alt }: { path: string; mime: string; sample?: SampleInfo; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const ref = useRef(path);
  ref.current = path;
  useEffect(() => {
    setUrl(null);
    fileUrl(path, sample).then((u) => { if (ref.current === path) setUrl(u); }).catch((e) => setErr((e as Error).message));
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="cp-error">{err}</div>;
  if (!url) return <div className="mb-skeleton" style={{ height: 300 }} />;
  if (isImage(mime, path)) return <img src={url} alt={alt} className="mb-photo" style={{ maxHeight: "60vh" }} />;
  if (isPdf(mime, path)) return (
    <>
      <iframe src={url} title={alt} className="mb-doc-view" />
      <a className="cp-btn ghost" href={url} target="_blank" rel="noreferrer" style={{ display: "block", textAlign: "center" }}>Open in a new tab</a>
    </>
  );
  return <a className="cp-btn ghost" href={url} target="_blank" rel="noreferrer" style={{ display: "block", textAlign: "center" }}>Download</a>;
}

export const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

export function fmtWhen(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(); y.setDate(y.getDate() - 1);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

export function fmtDayLong(iso: string | null) {
  if (!iso) return "";
  return new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

export function useBoatName() {
  const { portal } = useMember();
  return (id: string | null) => portal.boats.find((b) => b.id === id)?.name ?? null;
}
