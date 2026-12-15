import { useState } from "react";
import { Field, Modal } from "./ui";
import { MemberPicker } from "./MemberPicker";

export interface FieldDef {
  key: string;
  label: string;
  type?: "text" | "number" | "select" | "member" | "date" | "textarea" | "email" | "tel" | "time";
  options?: { value: string; label: string }[];
  span?: boolean;
  unit?: string;
  required?: boolean;
  placeholder?: string;
}

export function EditModal<T extends Record<string, unknown>>({
  title, fields, initial, onSave, onClose, saveLabel = "Save", onDelete,
}: {
  title: string;
  fields: FieldDef[];
  initial: T;
  onSave: (v: T) => void;
  onClose: () => void;
  saveLabel?: string;
  onDelete?: () => void;
}) {
  const [v, setV] = useState<T>(initial);
  const [tried, setTried] = useState(false);
  const missing = fields.filter((f) => f.required && !String(v[f.key] ?? "").trim());
  const set = (k: string, val: unknown) => setV((o) => ({ ...o, [k]: val }));

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          {onDelete && <button className="btn danger left" onClick={onDelete}>Delete</button>}
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn primary"
            onClick={() => {
              setTried(true);
              if (missing.length) return;
              onSave(v);
              onClose();
            }}
          >
            {saveLabel}
          </button>
        </>
      }
    >
      <div className="form-grid" style={{ paddingBottom: 18 }}>
        {fields.map((f, i) => {
          const val = v[f.key];
          const err = tried && missing.includes(f);
          let input: JSX.Element;
          if (f.type === "member") {
            input = <MemberPicker value={String(val ?? "")} onChange={(id) => set(f.key, id)} />;
          } else if (f.type === "select") {
            input = (
              <select value={String(val ?? "")} onChange={(e) => set(f.key, e.target.value)}>
                {f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            );
          } else if (f.type === "textarea") {
            input = <textarea value={String(val ?? "")} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
          } else {
            const inp = (
              <input
                autoFocus={i === 0}
                type={f.type ?? "text"}
                step={f.type === "number" ? "0.1" : undefined}
                value={val === null || val === undefined ? "" : String(val)}
                placeholder={f.placeholder}
                onChange={(e) => set(f.key, f.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)}
              />
            );
            input = f.unit ? <div className="unit">{inp}<span>{f.unit}</span></div> : inp;
          }
          return (
            <Field key={f.key} label={f.label} span={f.span || f.type === "textarea"} error={err}>
              {input}
            </Field>
          );
        })}
      </div>
    </Modal>
  );
}
