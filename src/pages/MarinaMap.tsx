import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertTriangle, Anchor, Maximize, Minus, PenLine, Plus, Search, X } from "lucide-react";
import { useStore } from "../data/store";
import {
  fullName, nextArrival, occupant, openTasksForSlip, slipStatus, STATUS_META, type SlipStatus,
} from "../data/selectors";
import { byId } from "../data/selectors";
import { AREA_COLORS, areaFont, bowMark, layoutMarina, type SlipGeom } from "../lib/mapLayout";

/** width of the floating slip panel plus its margin */
const PANEL_PX = 532;

const MAP_BG = "#E8F1FA";
const DOCK_GRAY = "#8F9099";
const TILE_DARK_TEXT = "#1F2A24";
const TILE: Record<SlipStatus, string> = {
  occupied: "#4A7FEF",
  vacant: "#6FD09A",
  reserved: "#F5D46E",
  maintenance: "#D9534F",
};
import { SlipActions, SlipBody, SlipHeader } from "../components/details/SlipDetails";
import { Empty, useEscape } from "../components/ui";
import { canOpen } from "../lib/access";

type View = { x: number; y: number; w: number; h: number };


export default function MarinaMap() {
  const { state } = useStore();
  const me = byId(state.staff, state.currentUserId);
  const [params, setParams] = useSearchParams();
  const selected = params.get("slip");
  const [filter, setFilter] = useState<SlipStatus | "attention" | null>(null);
  const [dockFocus, setDockFocus] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [qOpen, setQOpen] = useState(false);

  const layout = useMemo(() => layoutMarina(state.docks, state.slips, state.settings.areas), [state.docks, state.slips, state.settings.areas]);
  const full: View = useMemo(() => ({ x: 0, y: 0, w: layout.width, h: layout.height }), [layout]);
  const [view, setView] = useState<View>(full);
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const anim = useRef<number>();
  const internalSel = useRef<string | null>(null);
  const internalPrev = useRef<string | null>(null);

  const info = useMemo(() => {
    const m = new Map<string, { status: SlipStatus; occ: ReturnType<typeof occupant>; attention: boolean; arriving?: ReturnType<typeof nextArrival> }>();
    for (const s of state.slips) {
      const status = slipStatus(state, s);
      const attention = openTasksForSlip(state, s.id).length > 0;
      m.set(s.id, { status, occ: occupant(state, s.id), attention, arriving: status === "reserved" ? nextArrival(state, s.id) : undefined });
    }
    return m;
  }, [state]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { vacant: 0, occupied: 0, reserved: 0, maintenance: 0, attention: 0 };
    info.forEach((v) => { c[v.status]++; if (v.attention) c.attention++; });
    return c;
  }, [info]);

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return null;
    const norm = s.replace(/[\s-]/g, "");
    const out: { slipId: string; label: string; sub: string }[] = [];
    for (const sl of state.slips) {
      const i = info.get(sl.id)!;
      const boat = i.occ?.boat;
      const cust = i.occ?.customer;
      const arrBoat = i.arriving ? byId(state.boats, i.arriving.boatId) : undefined;
      const hay = `${sl.id.replace("-", "").toLowerCase()} ${boat?.name ?? ""} ${fullName(cust)} ${arrBoat?.name ?? ""}`.toLowerCase();
      if (hay.includes(norm) || hay.includes(s)) {
        out.push({ slipId: sl.id, label: boat ? `${boat.name}` : `Slip ${sl.id}`, sub: boat ? `${sl.id} · ${fullName(cust)}` : arrBoat ? `Arriving: ${arrBoat.name}` : `${sl.length} ft · ${STATUS_META[i.status].label}` });
      }
    }
    return out;
  }, [q, state, info]);

  /* ---------- view helpers ---------- */
  const fitAspect = useCallback((v: View): View => {
    const el = wrapRef.current;
    if (!el) return v;
    const ar = el.clientWidth / Math.max(1, el.clientHeight);
    let { x, y, w, h } = v;
    if (w / h > ar) { const nh = w / ar; y -= (nh - h) / 2; h = nh; }
    else { const nw = h * ar; x -= (nw - w) / 2; w = nw; }
    return { x, y, w, h };
  }, []);

  const viewRef = useRef(view);
  viewRef.current = view;
  const animateTo = useCallback((target: View) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    const t = fitAspect(target);
    const from = viewRef.current;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 320);
      const e = 1 - Math.pow(1 - k, 3);
      setView({ x: from.x + (t.x - from.x) * e, y: from.y + (t.y - from.y) * e, w: from.w + (t.w - from.w) * e, h: from.h + (t.h - from.h) * e });
      if (k < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [fitAspect]);

  // Whole marina
  const topFit = useCallback((): View => {
    const el = wrapRef.current;
    const ar = el ? el.clientWidth / Math.max(1, el.clientHeight) : 2;
    if (ar < 1) {
      // Phones held upright: fill the height and start at the first dock; swipe or tap a dock to move along
      const h = (full.h - 8) * 1.08;
      return { x: 12, y: 8, w: h * ar, h };
    }
    return fitAspect({ x: 0, y: 0, w: full.w, h: full.h });
  }, [fitAspect, full]);
  const fit = useCallback(() => animateTo(topFit()), [animateTo, topFit]);

  useEffect(() => {
    setView(topFit());
    let last = wrapRef.current ? { w: wrapRef.current.clientWidth, h: wrapRef.current.clientHeight } : null;
    const ro = new ResizeObserver(() => {
      const el = wrapRef.current;
      if (!el || !last || !last.w || !last.h) { last = el ? { w: el.clientWidth, h: el.clientHeight } : null; return; }
      const kx = el.clientWidth / last.w, ky = el.clientHeight / last.h;
      last = { w: el.clientWidth, h: el.clientHeight };
      // keep the same zoom level and top-left anchor when the panel opens or the window resizes
      setView((v) => ({ x: v.x, y: v.y, w: v.w * kx, h: v.h * ky }));
    });
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [layout, fitAspect, topFit]);

  const focusSlip = useCallback((id: string) => {
    const g = layout.slipGeoms.find((x) => x.slip.id === id);
    if (!g) return;
    const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
    const t = fitAspect({ x: cx - 220, y: cy - 150, w: 440, h: 300 });
    // keep the slip clear of the floating panel on the right
    const el = wrapRef.current;
    if (el && el.clientWidth > 720) t.x += (PANEL_PX / 2) * (t.w / el.clientWidth);
    animateTo(t);
  }, [layout, animateTo, fitAspect]);

  const selectSlip = useCallback((id: string | null, zoom = false) => {
    const next = new URLSearchParams(params);
    if (id) next.set("slip", id); else next.delete("slip");
    internalSel.current = id;
    setParams(next, { replace: true });
    if (id && zoom) focusSlip(id);
    else if (id) ensureVisible(id);
    else if (internalPrev.current) fit(); // closing the panel: back to the whole marina
    internalPrev.current = id;
  }, [params, setParams, focusSlip]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Only move the map if the slip would end up hidden behind the floating panel. */
  const ensureVisible = (id: string) => {
    const g = layout.slipGeoms.find((x) => x.slip.id === id);
    const el = wrapRef.current;
    if (!g || !el || el.clientWidth <= 720) return;
    const v = viewRef.current;
    const k = v.w / el.clientWidth;
    const visibleRight = v.x + (el.clientWidth - PANEL_PX) * k;
    const inside = g.x >= v.x && g.x + g.w <= visibleRight && g.y >= v.y && g.y + g.h <= v.y + v.h;
    if (inside) return;
    const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
    const visW = (el.clientWidth - PANEL_PX) * k;
    animateTo({ ...v, x: cx - visW / 2, y: g.y >= v.y && g.y + g.h <= v.y + v.h ? v.y : cy - v.h / 2 });
  };

  // Zoom to the slip when it was chosen from outside the map (deep link or global search)
  useEffect(() => {
    if (selected && selected !== internalSel.current) {
      const id = selected;
      setTimeout(() => focusSlip(id), 60);
    }
    internalSel.current = selected;
  }, [selected, focusSlip]);

  const focusDock = (id: string | null) => {
    setDockFocus(id);
    if (!id) return fit();
    const d = layout.dockGeoms.find((x) => x.dock.id === id);
    if (d) animateTo(d.bbox);
  };

  useEscape(() => { if (!document.querySelector(".drawer:not(.map-panel), .modal")) selectSlip(null); }, !!selected);

  /* ---------- pan & zoom ---------- */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean; pinch?: number } | null>(null);
  const suppressClick = useRef(false);

  const toSvg = (clientX: number, clientY: number, v: View) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: v.x + ((clientX - r.left) / r.width) * v.w, y: v.y + ((clientY - r.top) / r.height) * v.h };
  };

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    setView((v) => {
      const nw = Math.min(full.w * 1.6, Math.max(180, v.w * factor));
      const k = nw / v.w;
      const px = cx ?? v.x + v.w / 2;
      const py = cy ?? v.y + v.h / 2;
      return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, w: v.w * k, h: v.h * k };
    });
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => {
        const p = toSvg(e.clientX, e.clientY, v);
        const factor = Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0022));
        const nw = Math.min(full.w * 1.6, Math.max(180, v.w * factor));
        const k = nw / v.w;
        return { x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k, w: v.w * k, h: v.h * k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [full]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (anim.current) cancelAnimationFrame(anim.current);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, view, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) };
    } else {
      drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = svgRef.current!.getBoundingClientRect();
    const d = drag.current;
    if (d.pinch && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const k = Math.min(full.w * 1.6, Math.max(180, d.view.w * (d.pinch / dist))) / d.view.w;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const p = { x: d.view.x + ((d.x - r.left) / r.width) * d.view.w, y: d.view.y + ((d.y - r.top) / r.height) * d.view.h };
      const nw = d.view.w * k, nh = d.view.h * k;
      setView({ x: p.x - ((mid.x - r.left) / r.width) * nw, y: p.y - ((mid.y - r.top) / r.height) * nh, w: nw, h: nh });
      return;
    }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    if (!d.moved) svgRef.current?.setPointerCapture?.(e.pointerId);
    d.moved = true;
    setView({ ...d.view, x: d.view.x - (dx / r.width) * d.view.w, y: d.view.y - (dy / r.height) * d.view.h });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (drag.current?.moved) suppressClick.current = true;
    if (pointers.current.size === 0) drag.current = null;
    else if (pointers.current.size === 1) {
      const [p] = [...pointers.current.values()];
      drag.current = { x: p.x, y: p.y, view, moved: true };
    }
    setTimeout(() => (suppressClick.current = false), 0);
  };

  const scale = svgRef.current ? svgRef.current.getBoundingClientRect().width / view.w : 1;
  const showNames = scale > 1.25;

  const isDim = (g: SlipGeom) => {
    const i = info.get(g.slip.id)!;
    if (matches && !matches.some((m) => m.slipId === g.slip.id)) return true;
    if (filter === "attention") return !i.attention;
    if (filter && i.status !== filter) return true;
    if (dockFocus && g.slip.dockId !== dockFocus) return true;
    return false;
  };

  const legend: { key: SlipStatus | "attention"; label: string; color: string }[] = [
    { key: "vacant", label: "Available", color: TILE.vacant },
    { key: "occupied", label: "Occupied", color: TILE.occupied },
    { key: "reserved", label: "Arriving soon", color: TILE.reserved },
    { key: "maintenance", label: "Unavailable", color: TILE.maintenance },
    { key: "attention", label: "Needs attention", color: "transparent" },
  ];

  return (
    <div className="map-page">
      <div className="map-toolbar">
        <div className="map-search">
          <Search />
          <input
            value={q}
            placeholder="Find a boat, owner or slip"
            onChange={(e) => { setQ(e.target.value); setQOpen(true); }}
            onFocus={() => setQOpen(true)}
            onBlur={() => setTimeout(() => setQOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches?.[0]) { selectSlip(matches[0].slipId, true); setQOpen(false); }
              if (e.key === "Escape") { setQ(""); }
            }}
          />
          {q && <button className="clear" onClick={() => setQ("")} aria-label="Clear search"><X /></button>}
          {qOpen && matches && (
            <div className="search-results">
              {matches.length === 0 && <div className="search-empty">No match on the map</div>}
              {matches.slice(0, 8).map((m) => (
                <div key={m.slipId} className="search-item" onMouseDown={(e) => { e.preventDefault(); selectSlip(m.slipId, true); setQOpen(false); }}>
                  <span className="si-icon" style={{ fontSize: 11, fontWeight: 700 }}>{m.slipId}</span>
                  <div><div className="si-main">{m.label}</div><div className="si-sub">{m.sub}</div></div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="seg dock-seg">
          <button className={!dockFocus ? "on" : ""} onClick={() => focusDock(null)}>All</button>
          {state.docks.map((d) => <button key={d.id} className={dockFocus === d.id ? "on" : ""} onClick={() => focusDock(dockFocus === d.id ? null : d.id)}>Dock {d.id}</button>)}
        </div>
        {canOpen(me, "/settings/layout") && state.docks.length > 0 && (
          <Link className="btn sm map-edit" to={`/settings/layout/edit${dockFocus ? `?dock=${dockFocus}` : ""}`} title="Change the shape of your docks"><PenLine />Edit layout</Link>
        )}
        <div className="map-legend">
          {legend.map((l) => (
            <button key={l.key} className={`pill ${filter === l.key ? "active" : ""}`} onClick={() => setFilter(filter === l.key ? null : l.key)}>
              {l.key === "attention" ? <AlertTriangle size={13} color={filter === l.key ? "#fff" : "var(--status-lost)"} /> : <span className="pill-dot" style={{ background: l.color, borderRadius: 3 }} />}
              {l.label}
              <span className="count">{counts[l.key]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={`map-body ${selected ? "has-panel" : ""}`}>
        <div className="map-canvas" ref={wrapRef}>
          {state.docks.length === 0 && (
            <div className="map-empty">
              <div className="card"><Empty icon={<Anchor />} text="Your docks will appear here once they're added." action={canOpen(me, "/settings/layout") ? <Link className="btn primary" to="/settings/layout/edit?add=1"><Plus />Draw your docks</Link> : undefined} /></div>
            </div>
          )}
          <svg
            ref={svgRef}
            viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onClick={(e) => { if (!suppressClick.current && e.target === e.currentTarget) selectSlip(null); }}
            role="group"
            aria-label={`Map of ${state.settings.name}`}
          >
            {/* Water */}
            <rect x={-4000} y={-4000} width={layout.width + 8000} height={layout.height + 8000} fill={MAP_BG} onClick={() => !suppressClick.current && selectSlip(null)} />
            {/* Text boxes */}
            {layout.areaGeoms.map(({ area: a, x, y, w, h }) => {
              const c = AREA_COLORS[a.color ?? "gray"];
              const lines = a.text.split("\n");
              const fs = areaFont(a.text, w, h, 26);
              return (
                <g key={a.id} pointerEvents="none" className={`area-g ${dockFocus ? "dim" : ""}`}>
                  <rect x={x} y={y} width={w} height={h} rx={8} fill={c.fill} stroke={c.line} strokeWidth={1.5} strokeDasharray="6 4" />
                  <text x={x + w / 2} y={y + h / 2 - ((lines.length - 1) * fs * 1.2) / 2} fontSize={fs} fill={c.ink} textAnchor="middle" dominantBaseline="central" fontWeight={600}>
                    {lines.map((l, i) => <tspan key={i} x={x + w / 2} dy={i ? fs * 1.2 : 0}>{l}</tspan>)}
                  </text>
                </g>
              );
            })}
            {/* Docks: walkways */}
            {layout.dockGeoms.map((d) => (
              <g key={d.dock.id} className={`dock-g ${dockFocus && dockFocus !== d.dock.id ? "dim" : ""}`} pointerEvents="none">
                {d.walkways.map((w, i) => (
                  <line key={i} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={DOCK_GRAY} strokeWidth={w.width} strokeLinecap="round" />
                ))}
              </g>
            ))}
            {/* Dock letters */}
            {layout.dockGeoms.map((d) => (
              <g key={d.dock.id} className={`dock-tag ${dockFocus && dockFocus !== d.dock.id ? "dim" : ""}`} onClick={(e) => { e.stopPropagation(); if (!suppressClick.current) focusDock(dockFocus === d.dock.id ? null : d.dock.id); }}>
                <title>{`${d.dock.name}: ${d.dock.description}`}</title>
                <rect x={d.tag.x - 15} y={d.tag.y - 14} width={30} height={28} rx={8} fill="var(--ink)" />
                <text x={d.tag.x} y={d.tag.y + 0.5} className="dock-tag-t">{d.dock.id}</text>
              </g>
            ))}
            {/* Slips */}
            {layout.slipGeoms.map((g) => {
              const i = info.get(g.slip.id)!;
              const meta = STATUS_META[i.status];
              const sel = selected === g.slip.id;
              const boat = i.occ?.boat ?? (i.arriving ? byId(state.boats, i.arriving.boatId) : undefined);
              const light = i.status === "vacant" || i.status === "reserved";
              const ink = light ? TILE_DARK_TEXT : "#fff";
              const nameFits = showNames && !!boat;
              const ta = readable(g.angle);
              const across = g.L < g.W * 1.4; // short, wide tile: write across it
              const tr = `translate(${g.cx} ${g.cy}) rotate(${across ? readable(g.angle + 90) : ta})`;
              return (
                <g
                  key={g.slip.id}
                  className={`slip-g ${sel ? "sel" : ""} ${isDim(g) ? "dim" : ""}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`Slip ${g.slip.id}, ${meta.label}${boat ? `, ${boat.name}` : ""}`}
                  onClick={(e) => { e.stopPropagation(); if (!suppressClick.current) selectSlip(sel ? null : g.slip.id); }}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectSlip(g.slip.id); } }}
                >
                  <title>{`${g.slip.id} · ${boat ? `${boat.name}${i.occ ? "" : ", arriving"}` : meta.label}`}</title>
                  <g transform={`translate(${g.cx} ${g.cy}) rotate(${g.angle})`}>
                    {sel && <rect x={-g.L / 2 - 3} y={-g.W / 2 - 3} width={g.L + 6} height={g.W + 6} rx={9} fill="none" stroke="var(--ink)" strokeWidth={2} />}
                    <rect className="slip-bg" x={-g.L / 2} y={-g.W / 2} width={g.L} height={g.W} rx={6} fill={TILE[i.status]} stroke={light ? "rgba(0,0,0,.08)" : "none"} strokeWidth={0.8} />
                    {g.bow && <path d={bowMark(g.L, g.W, g.bow)} fill={ink} opacity={0.4} />}
                  </g>
                  <g transform={tr}>
                    <text x={0} y={nameFits ? -4.5 : 0} className="slip-id" fill={ink}>{g.slip.id}</text>
                    {nameFits && <text x={0} y={6.5} className="slip-name" fill={ink} opacity={0.85}>{truncate(boat!.name, Math.max(6, Math.floor((across ? g.W : g.L) / 4.6)))}</text>}
                  </g>
                </g>
              );
            })}
          </svg>
          <div className="zoom-ctl" style={state.docks.length ? undefined : { display: "none" }}>
            <button onClick={() => zoomAt(0.7)} aria-label="Zoom in"><Plus /></button>
            <button onClick={() => zoomAt(1 / 0.7)} aria-label="Zoom out"><Minus /></button>
            <button onClick={() => { setDockFocus(null); fit(); }} aria-label="Show whole marina"><Maximize /></button>
          </div>
        </div>
        {selected && byId(state.slips, selected) && (
          <aside className="drawer map-panel" key={selected} role="dialog" aria-label={`Slip ${selected}`}>
            <div className="drawer-head">
              <div className="titles"><SlipHeader slipId={selected} /></div>
              <button className="icon-btn plain" onClick={() => selectSlip(null)} aria-label="Close"><X /></button>
            </div>
            <div className="drawer-body"><SlipBody slipId={selected} inDrawer={false} /></div>
            <div className="drawer-actions"><SlipActions slipId={selected} /></div>
          </aside>
        )}
      </div>
    </div>
  );
}

/** keep text upright: an angle between -90 and 90 degrees */
function readable(a: number) {
  let x = ((a % 360) + 360) % 360;
  if (x > 90 && x <= 270) x -= 180;
  return x;
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, Math.max(3, n - 1))}…` : s;
}
