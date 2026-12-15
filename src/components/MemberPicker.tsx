import { useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { useStore } from "../data/store";
import { fullName } from "../data/selectors";
import { useClickOutside, useEscape } from "./ui";

export interface PickItem { id: string; name: string; sub: string; hay: string }

/**
 * Choose a member by typing part of their name, boat or slip.
 * Members are the marina's slip holders; a long list of names is hard to scroll, so it searches.
 */
export function MemberPicker({ value, onChange, emptyLabel }: { value: string; onChange: (id: string) => void; emptyLabel?: string; autoFocus?: boolean }) {
  const { state } = useStore();
  const members = useMemo(() => {
    const boatsOf = new Map<string, { name: string; slipId: string | null }[]>();
    for (const b of state.boats) boatsOf.set(b.ownerId, [...(boatsOf.get(b.ownerId) ?? []), { name: b.name, slipId: b.slipId }]);
    return state.customers
      .filter((c) => c.kind === "tenant")
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
      .map((c) => {
        const boats = boatsOf.get(c.id) ?? [];
        const sub = boats.map((b) => (b.slipId ? `${b.name} · ${b.slipId}` : b.name)).join(", ");
        return { id: c.id, name: `${c.lastName}, ${c.firstName}`, sub, hay: `${fullName(c)} ${c.lastName} ${sub}`.toLowerCase() };
      });
  }, [state.customers, state.boats]);
  return <SearchPicker items={members} value={value} onChange={onChange} emptyLabel={emptyLabel} placeholder="Choose a member" search="Type a name, boat or slip" />;
}

/** A field that searches a list as you type; the list shows only while you type (or press the down arrow). */
export function SearchPicker({
  items, value, onChange, emptyLabel, placeholder, search,
}: {
  items: PickItem[];
  value: string;
  onChange: (id: string) => void;
  /** offered at the top when choosing nothing is allowed, e.g. "No member (marina work)" */
  emptyLabel?: string;
  placeholder: string;
  search: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [browse, setBrowse] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useClickOutside(box, () => setOpen(false), open);
  useEscape(() => setOpen(false), open);
  const members = items;

  const s = q.trim().toLowerCase();
  const list = s ? members.filter((m) => s.split(/\s+/).every((w) => m.hay.includes(w))) : members;
  const current = members.find((m) => m.id === value);
  const pick = (id: string) => { onChange(id); setOpen(false); setQ(""); setBrowse(false); };

  return (
    <div className="picker" ref={box}>
      {open ? (
        <div className="picker-input">
          <Search />
          <input
            autoFocus
            value={q}
            placeholder={search}
            onChange={(e) => { setQ(e.target.value); setHi(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setBrowse(true); setHi((h) => Math.min(h + 1, list.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
              if (e.key === "Enter" && list[hi]) { e.preventDefault(); pick(list[hi].id); }
            }}
          />
        </div>
      ) : (
        <button type="button" className="picker-btn" onClick={() => setOpen(true)}>
          <span className={current ? "" : "faint"}>{current ? current.name : emptyLabel ?? placeholder}</span>
          {current && emptyLabel ? <X onClick={(e) => { e.stopPropagation(); onChange(""); }} aria-label="Clear" /> : <ChevronDown />}
        </button>
      )}
      {open && (s || browse) && (
        <div className="picker-list" role="listbox">
          {emptyLabel && !s && <button type="button" className="picker-opt" onClick={() => pick("")}><span className="muted">{emptyLabel}</span></button>}
          {list.slice(0, 60).map((m, i) => (
            <button key={m.id} type="button" role="option" aria-selected={m.id === value} className={`picker-opt ${i === hi ? "hi" : ""} ${m.id === value ? "on" : ""}`} onMouseEnter={() => setHi(i)} onClick={() => pick(m.id)}>
              <span className="strong">{m.name}</span>
              {m.sub && <span className="small muted">{m.sub}</span>}
            </button>
          ))}
          {list.length === 0 && <div className="picker-none">Nothing matches "{q}"</div>}
        </div>
      )}
    </div>
  );
}
