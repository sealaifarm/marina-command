import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarCheck, Sailboat, Search, SquareDashed, User, Wrench } from "lucide-react";
import { useStore } from "../data/store";
import { fullName, occupant, resBoat } from "../data/selectors";
import { fmtDate } from "../lib/date";
import { useClickOutside } from "./ui";
import { canOpen } from "../lib/access";

interface Result {
  key: string;
  group: string;
  icon: JSX.Element;
  title: string;
  sub: string;
  go: () => void;
}

export function GlobalSearch({ mobileOpen, onDone }: { mobileOpen?: boolean; onDone?: () => void }) {
  const { state, open } = useStore();
  const me = state.staff.find((s) => s.id === state.currentUserId);
  const can = (...pages: string[]) => pages.some((p) => canOpen(me, p));
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const [hl, setHl] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setFocus(false), focus);

  const results = useMemo<Result[]>(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 1) return [];
    const out: Result[] = [];
    const norm = s.replace(/\s|-/g, "");
    state.slips
      .filter((sl) => sl.id.toLowerCase().replace("-", "").includes(norm) || `dock ${sl.dockId}`.toLowerCase() === s)
      .slice(0, 4)
      .forEach((sl) => {
        const occ = occupant(state, sl.id);
        out.push({
          key: `s${sl.id}`, group: "Slips", icon: <SquareDashed />, title: `Slip ${sl.id}`,
          sub: occ ? `${occ.boat.name} · ${fullName(occ.customer)}` : `${sl.length} ft · Empty`,
          go: () => nav(`/marina/map?slip=${sl.id}`),
        });
      });
    (can("/customers", "/customers/boats", "/marina/map") ? state.boats : [])
      .filter((b) => `${b.name} ${b.make} ${b.registration}`.toLowerCase().includes(s))
      .slice(0, 5)
      .forEach((b) => {
        const owner = state.customers.find((c) => c.id === b.ownerId);
        out.push({ key: `b${b.id}`, group: "Boats", icon: <Sailboat />, title: b.name, sub: `${b.make} · ${fullName(owner)}${b.slipId ? ` · ${b.slipId}` : ""}`, go: () => open({ type: "boat", id: b.id }) });
      });
    (can("/customers") ? state.customers : [])
      .filter((c) => c.kind === "tenant")
      .filter((c) => `${c.firstName} ${c.lastName} ${c.email} ${c.phone}`.toLowerCase().includes(s))
      .slice(0, 5)
      .forEach((c) => out.push({ key: `c${c.id}`, group: "Members", icon: <User />, title: fullName(c), sub: `${c.phone} · ${c.kind === "tenant" ? "Slip holder" : "Guest"}`, go: () => open({ type: "customer", id: c.id }) }));
    (can("/reservations") ? state.reservations : [])
      .filter((r) => r.code.toLowerCase().includes(s))
      .slice(0, 3)
      .forEach((r) => {
        const b = resBoat(state, r);
        out.push({ key: `r${r.id}`, group: "Reservations", icon: <CalendarCheck />, title: r.code, sub: `${b?.name ?? ""} · ${fmtDate(r.arrival)} – ${fmtDate(r.departure)}`, go: () => open({ type: "reservation", id: r.id }) });
      });
    (can("/service") ? state.workOrders : [])
      .filter((w) => `${w.number} ${w.title}`.toLowerCase().includes(s))
      .slice(0, 4)
      .forEach((w) => out.push({ key: `w${w.id}`, group: "Work orders", icon: <Wrench />, title: `${w.number} · ${w.title}`, sub: w.stage, go: () => nav(`/service/${w.id}`) }));
    return out;
  }, [q, state, nav, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (r: Result) => {
    r.go();
    setQ("");
    setFocus(false);
    onDone?.();
  };

  let lastGroup = "";
  return (
    <div className={`search-wrap ${mobileOpen ? "mobile-open" : ""}`} ref={ref}>
      <Search />
      <input
        value={q}
        autoFocus={mobileOpen}
        placeholder="Search boats, members or slips…"
        onChange={(e) => { setQ(e.target.value); setHl(0); setFocus(true); }}
        onFocus={() => setFocus(true)}
        onBlur={() => { if (mobileOpen && !q) onDone?.(); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHl((h) => Math.min(h + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setHl((h) => Math.max(h - 1, 0)); }
          if (e.key === "Enter" && results[hl]) choose(results[hl]);
          if (e.key === "Escape") { setQ(""); setFocus(false); onDone?.(); }
        }}
      />
      {focus && q.trim() && (
        <div className="search-results">
          {results.length === 0 && <div className="search-empty">Nothing found for “{q}”</div>}
          {results.map((r, i) => {
            const header = r.group !== lastGroup ? <div className="search-group">{r.group}</div> : null;
            lastGroup = r.group;
            return (
              <div key={r.key}>
                {header}
                <div className={`search-item ${i === hl ? "hl" : ""}`} onMouseEnter={() => setHl(i)} onMouseDown={(e) => { e.preventDefault(); choose(r); }}>
                  <span className="si-icon">{r.icon}</span>
                  <div>
                    <div className="si-main">{r.title}</div>
                    <div className="si-sub">{r.sub}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
