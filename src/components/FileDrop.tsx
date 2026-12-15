import { useState, type ReactNode } from "react";

/**
 * A box to click or drop a file onto. `accept` follows the file input's rule
 * ("image/*", ".pdf,image/*"); a dropped file of another kind is ignored with the reason.
 */
export function FileDrop({
  accept, icon, label, onFile, className = "file-drop", children,
}: {
  accept: string;
  icon?: ReactNode;
  label?: ReactNode;
  onFile: (f: File) => void;
  className?: string;
  /** replaces the icon and label, e.g. the member app's larger layout */
  children?: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const fits = (f: File) =>
    accept.split(",").map((a) => a.trim().toLowerCase()).some((a) =>
      a.endsWith("/*") ? f.type.startsWith(a.slice(0, -1)) : a.startsWith(".") ? f.name.toLowerCase().endsWith(a) : f.type === a);
  return (
    <label
      className={`${className} ${over ? "over" : ""}`}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f && fits(f)) onFile(f);
      }}
    >
      {children ?? <>{icon}<span>{over ? "Drop it here" : label}</span></>}
      <input type="file" accept={accept} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </label>
  );
}
