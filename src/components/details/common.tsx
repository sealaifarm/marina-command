import { useEffect, useState } from "react";
import { Check, Mail, MessageSquare, Phone } from "lucide-react";
import type { ReactNode } from "react";
import type { EntityRef } from "../../data/types";
import { useStore } from "../../data/store";
import { canOpen } from "../../lib/access";

/** can(page) or can([pages]): may the signed-in staff member open any of these pages? */
export function useCan() {
  const { state } = useStore();
  const me = state.staff.find((s) => s.id === state.currentUserId);
  return (p: string | string[]) => (Array.isArray(p) ? p : [p]).some((x) => canOpen(me, x));
}

/** Navigate to another record: stack it inside an open drawer, or open a drawer. */
export function useGo(inDrawer: boolean) {
  const { push, open } = useStore();
  return (ref: EntityRef) => (inDrawer ? push(ref) : open(ref));
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    t.style.position = "fixed";
    t.style.opacity = "0";
    document.body.appendChild(t);
    t.select();
    try { document.execCommand("copy"); } catch { /* nothing else to try */ }
    t.remove();
  }
}

/** A Call / Text / Email link that also copies the number or address and says so. */
export function CopyLink({ href, copy, what, icon, label, className = "btn sm", ariaLabel }: { href: string; copy: string; what: string; icon: ReactNode; label?: ReactNode; className?: string; ariaLabel?: string }) {
  const { toast } = useStore();
  const [copied, setCopied] = useState(false);
  return (
    <a
      className={`${className} ${copied ? "copied" : ""}`}
      href={href}
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        void copyText(copy);
        setCopied(true);
        toast(`${what} copied: ${copy}`);
        setTimeout(() => setCopied(false), 1600);
      }}
    >
      {copied ? <Check /> : icon}{label !== undefined && (copied ? "Copied" : label)}
    </a>
  );
}

export function ContactButtons({ phone, email }: { phone?: string; email?: string }) {
  if (!phone && !email) return null;
  const tel = phone?.replace(/[^\d+]/g, "");
  return (
    <div className="contact-row">
      {phone && <CopyLink href={`tel:${tel}`} copy={phone} what="Number" icon={<Phone />} label="Call" />}
      {phone && <CopyLink href={`sms:${tel}`} copy={phone} what="Number" icon={<MessageSquare />} label="Text" />}
      {email && <CopyLink href={`mailto:${email}`} copy={email} what="Email" icon={<Mail />} label="Email" />}
    </div>
  );
}

export function NotesBox({ value, onSave, placeholder, readOnly }: { value: string; onSave: (v: string) => void; placeholder: string; readOnly?: boolean }) {
  const [v, setV] = useState(value);
  const [saved, setSaved] = useState(false);
  useEffect(() => setV(value), [value]);
  if (readOnly) return <div className={value ? "notes-read" : "empty-inline"} style={{ paddingTop: 0 }}>{value || "No notes."}</div>;
  return (
    <div>
      <textarea
        className="notes-area"
        value={v}
        placeholder={placeholder}
        onChange={(e) => { setV(e.target.value); setSaved(false); }}
        onBlur={() => {
          if (v !== value) {
            onSave(v);
            setSaved(true);
            setTimeout(() => setSaved(false), 1800);
          }
        }}
      />
      <div className="small faint" style={{ height: 16, marginTop: 4 }}>{saved ? "Saved" : ""}</div>
    </div>
  );
}

export interface HistoryRow { at: string; text: string; color?: "green" | "blue" | "red" | "amber"; who?: string }

export function History({ rows, empty }: { rows: HistoryRow[]; empty: string }) {
  const [all, setAll] = useState(false);
  const sorted = [...rows].sort((a, b) => b.at.localeCompare(a.at));
  const shown = all ? sorted : sorted.slice(0, 6);
  if (!rows.length) return <div className="empty-inline">{empty}</div>;
  return (
    <div className="timeline">
      {shown.map((r, i) => (
        <div className="tl-item" key={i}>
          <span className={`tl-dot ${r.color ?? ""}`} />
          <div>
            <div className="tl-text">{r.text}</div>
            <div className="tl-time">{fmtStamp(r.at)}{r.who ? ` · ${r.who}` : ""}</div>
          </div>
        </div>
      ))}
      {sorted.length > 6 && (
        <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setAll((a) => !a)}>
          {all ? "Show less" : `Show all ${sorted.length}`}
        </button>
      )}
    </div>
  );
}

function fmtStamp(at: string) {
  const d = new Date(at.length <= 10 ? `${at}T12:00:00` : at);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
  if (at.length <= 10) return date;
  return `${date}, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}
