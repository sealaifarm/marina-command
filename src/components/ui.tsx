import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Plus, X } from "lucide-react";
import type { LeadStatus, Priority, ReportStatus, ReservationStatus, Slip, TaskStatus } from "../data/types";
import { initials, slipStatus, STATUS_META } from "../data/selectors";
import { useStore } from "../data/store";

const RES_CLS: Record<ReservationStatus, string> = {
  Pending: "sp-amber", Confirmed: "sp-blue", "Checked in": "sp-green", "Checked out": "sp-gray", Cancelled: "sp-red",
};
const TASK_CLS: Record<TaskStatus, string> = { "To do": "sp-blue", "In progress": "sp-amber", Done: "sp-green" };
const REPORT_CLS: Record<ReportStatus, string> = { New: "sp-blue", Reviewed: "sp-purple", "Task created": "sp-amber", Resolved: "sp-green" };
const LEAD_CLS: Record<LeadStatus, string> = { New: "sp-blue", Contacted: "sp-amber", Qualified: "sp-purple", Won: "sp-green", Lost: "sp-red" };

export function Pill({ cls, children, plain }: { cls: string; children: ReactNode; plain?: boolean }) {
  return <span className={`status-pill ${cls} ${plain ? "plain" : ""}`}>{children}</span>;
}
export const ResPill = ({ s }: { s: ReservationStatus }) => <Pill cls={RES_CLS[s]}>{s}</Pill>;
export const TaskPill = ({ s }: { s: TaskStatus }) => <Pill cls={TASK_CLS[s]}>{s}</Pill>;
export const ReportPill = ({ s }: { s: ReportStatus }) => <Pill cls={REPORT_CLS[s]}>{s}</Pill>;
export const LeadPill = ({ s }: { s: LeadStatus }) => <Pill cls={LEAD_CLS[s]}>{s}</Pill>;
export const PriorityPill = ({ p }: { p: Priority }) =>
  p === "Normal" ? null : <Pill cls={p === "High" ? "sp-red" : "sp-gray"} plain>{p === "High" ? "High priority" : "Low priority"}</Pill>;

export function SlipStatusPill({ slip }: { slip: Slip }) {
  const { state } = useStore();
  const st = slipStatus(state, slip);
  const m = STATUS_META[st];
  return <span className="status-pill" style={{ background: m.soft, color: m.text }}>{m.label}</span>;
}

export function SlipChip({ slipId, onClick }: { slipId: string | null; onClick?: () => void }) {
  const { state, open } = useStore();
  if (!slipId) return <span className="slip-chip empty">No slip</span>;
  const slip = state.slips.find((s) => s.id === slipId);
  const color = slip ? STATUS_META[slipStatus(state, slip)].color : "var(--ink-faint)";
  return (
    <button
      type="button"
      className="slip-chip"
      onClick={(e) => {
        e.stopPropagation();
        if (onClick) onClick();
        else open({ type: "slip", id: slipId });
      }}
    >
      <span className="dot" style={{ background: color }} />
      {slipId}
    </button>
  );
}

export function Avatar({ name, size, mint }: { name: string; size?: "sm" | "lg"; mint?: boolean }) {
  return <span className={`avatar ${size ?? ""} ${mint ? "mint" : ""}`}>{initials(name)}</span>;
}

export function useClickOutside(ref: React.RefObject<HTMLElement>, onOut: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOut();
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, onOut, active]);
}

export function useEscape(onEsc: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onEsc();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onEsc, active]);
}

export function Modal({
  title, onClose, children, footer, size,
}: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: "wide" | "narrow" }) {
  useEscape(onClose);
  return createPortal(
    <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <div className="overlay top" onClick={onClose} />
      <div className={`modal ${size ?? ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn plain" onClick={onClose} aria-label="Close"><X /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Confirm({ title, text, confirmLabel, danger, onConfirm, onClose }: { title: string; text: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      size="narrow"
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className={`btn ${danger ? "danger" : "primary"}`} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
        </>
      }
    >
      <p style={{ margin: "0 0 14px", lineHeight: 1.7, color: "var(--ink-muted)" }}>{text}</p>
    </Modal>
  );
}

export function Field({ label, children, span, hint, error }: { label: string; children: ReactNode; span?: boolean; hint?: string; error?: boolean }) {
  return (
    <div className={`field ${span ? "span-2" : ""} ${error ? "error" : ""}`}>
      <label>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Empty({ icon, text, action }: { icon: ReactNode; text: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon}
      <p>{text}</p>
      {action}
    </div>
  );
}

export function LinkCard({ icon, title, sub, onClick, right }: { icon: ReactNode; title: ReactNode; sub?: ReactNode; onClick?: () => void; right?: ReactNode }) {
  return (
    <div role="button" tabIndex={0} className="link-card" onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}>
      <span className="lc-icon">{icon}</span>
      <span className="lc-body">
        <div className="lc-title">{title}</div>
        {sub && <div className="lc-sub">{sub}</div>}
      </span>
      {right}
      {onClick && <ChevronRight className="chev" />}
    </div>
  );
}

export function DField({ label, value, span }: { label: string; value: ReactNode; span?: boolean }) {
  return (
    <div className={`d-field ${span ? "span-2" : ""}`}>
      <label>{label}</label>
      <div className="val">{value || "—"}</div>
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function useAutoFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}

/** the small round + beside a section title; the label shows on hover and is read aloud */
export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="add-btn" onClick={onClick} title={label} aria-label={label}>
      <Plus />
    </button>
  );
}
