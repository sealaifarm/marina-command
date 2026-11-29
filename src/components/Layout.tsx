import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Anchor, BarChart3, CalendarCheck, Check, ChevronDown, LayoutDashboard, LogOut, Menu, Plus, Search, Settings, Users,
} from "lucide-react";
import { useStore } from "../data/store";
import { allFindings } from "../data/selectors";
import { today } from "../lib/date";
import { Avatar, useClickOutside } from "./ui";
import { signOut } from "../lib/auth";
import { useMarinas } from "./CloudGate";
import { canOpen, isManager } from "../lib/access";
import { GlobalSearch } from "./GlobalSearch";
import { EntityDrawer } from "./EntityDrawer";
import { ReservationForm, type ResPrefill } from "./ReservationForm";
import { TaskForm, type TaskPrefill } from "./TaskForm";

interface NavSub { to: string; label: string; badge?: number; soft?: boolean }
interface NavModule { key: string; label: string; icon: JSX.Element; to: string; subs?: NavSub[] }

interface UI {
  newReservation: (p?: ResPrefill) => void;
  newTask: (p?: TaskPrefill) => void;
}
const UICtx = createContext<UI>({ newReservation: () => {}, newTask: () => {} });
export const useUI = () => useContext(UICtx);

export function Layout() {
  const { state, toasts, dismissToast } = useStore();
  const loc = useLocation();
  const nav = useNavigate();
  const [navOpen, setNavOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [resForm, setResForm] = useState<ResPrefill | null>(null);
  const [taskForm, setTaskForm] = useState<TaskPrefill | null>(null);
  const t = today();

  const overdueFloat = state.floatPlans.filter((f) => f.status === "Out" && new Date(f.returnBy).getTime() < Date.now()).length;
  const toReview = allFindings(state).filter((f) => f.state === "review").length;
  const newReports = state.reports.filter((r) => r.status === "New").length;
  const arrivalsToday = state.reservations.filter((r) => r.arrival === t && (r.status === "Confirmed" || r.status === "Pending")).length;
  const departuresToday = state.reservations.filter((r) => r.departure === t && r.status === "Checked in").length;
  const myOpenTasks = state.tasks.filter((x) => x.status !== "Done" && x.due && x.due <= t).length;

  const modules: NavModule[] = [
    { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard />, to: "/" },
    {
      key: "marina", label: "Marina", icon: <Anchor />, to: "/marina/map",
      subs: [
        { to: "/marina/map", label: "Marina Map" },
        { to: "/marina/dock-walks", label: "Dock Walks" },
        { to: "/marina/observations", label: "Observations", badge: toReview },
        { to: "/marina/float-plans", label: "Float Plans", badge: overdueFloat },
        { to: "/marina/tasks", label: "Tasks", badge: myOpenTasks, soft: true },
        { to: "/marina/customer-reports", label: "Member Reports", badge: newReports },
      ],
    },
    {
      key: "customers", label: "Members", icon: <Users />, to: "/customers",
      subs: [
        { to: "/customers", label: "Members" },
        { to: "/customers/boats", label: "Boats" },
        { to: "/customers/leads", label: "Leads" },
        { to: "/customers/contacts", label: "Contacts" },
      ],
    },
    {
      key: "reservations", label: "Reservations", icon: <CalendarCheck />, to: "/reservations",
      subs: [
        { to: "/reservations", label: "Reservations" },
        { to: "/reservations/arrivals", label: "Arrivals", badge: arrivalsToday, soft: true },
        { to: "/reservations/departures", label: "Departures", badge: departuresToday, soft: true },
        { to: "/reservations/availability", label: "Availability" },
      ],
    },
    { key: "reports", label: "Reports", icon: <BarChart3 />, to: "/reports" },
    {
      key: "settings", label: "Settings", icon: <Settings />, to: "/settings",
      subs: [
        { to: "/settings", label: "Marina" },
        { to: "/settings/layout", label: "Marina Layout" },
        { to: "/settings/docks", label: "Docks & Slips" },
        { to: "/settings/members", label: "Members & Boats" },
        { to: "/settings/users", label: "Users & Access" },
        { to: "/settings/customer-page", label: "Member Page" },
        { to: "/settings/preferences", label: "Preferences" },
      ],
    },
  ];

  // Only show what the signed-in staff member is allowed to open
  const me = state.staff.find((s) => s.id === state.currentUserId);
  const visible: NavModule[] = modules
    .map((m) => {
      if (!m.subs) return m;
      const subs = m.subs.filter((x) => canOpen(me, x.to));
      return { ...m, subs, to: subs[0]?.to ?? m.to };
    })
    .filter((m) => m.key === "dashboard" || (m.subs ? m.subs.length > 0 : canOpen(me, m.to)));

  const activeKey = loc.pathname === "/" ? "dashboard" : loc.pathname.split("/")[1];
  const [expanded, setExpanded] = useState<string>(activeKey);
  useEffect(() => {
    setExpanded(activeKey);
    setNavOpen(false);
  }, [activeKey, loc.pathname]);

  const ui = useMemo<UI>(() => ({ newReservation: (p) => setResForm(p ?? {}), newTask: (p) => setTaskForm(p ?? {}) }), []);
  const isMap = loc.pathname.startsWith("/marina/map");

  return (
    <UICtx.Provider value={ui}>
      <div className={`shell ${navOpen ? "nav-open" : ""}`}>
        <aside className="sidebar">
          <div className="brand">
            <img src="/logo.png" alt="" />
            <span>Marina Command</span>
          </div>
          <nav className="nav">
            {visible.map((m) => {
              const isActive = activeKey === m.key;
              const isOpen = expanded === m.key && !!m.subs;
              return (
                <div key={m.key}>
                  <button
                    className={`nav-item ${isActive ? "active" : ""} ${isOpen ? "expanded" : ""}`}
                    onClick={() => {
                      if (m.subs) {
                        if (isActive) setExpanded(isOpen ? "" : m.key);
                        else { setExpanded(m.key); nav(m.to); }
                      } else nav(m.to);
                    }}
                  >
                    {m.icon}
                    {m.label}
                    {m.subs && <ChevronDown className="chev" />}
                  </button>
                  {isOpen && (
                    <div className="subnav">
                      {m.subs!.map((s) => (
                        <NavLink key={s.to} to={s.to} end>
                          {s.label}
                          {!!s.badge && <span className={`badge ${s.soft ? "soft" : ""}`}>{s.badge}</span>}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
          <div className="sidebar-foot">
            <div className="nav-item" style={{ cursor: "default" }}>
              <Avatar name={state.settings.name} size="sm" mint />
              <div style={{ minWidth: 0 }}>
                <div style={{ color: "#fff", fontWeight: 600, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{state.settings.name}</div>
                <div style={{ fontSize: 11.5, opacity: 0.6 }}>{state.slips.length} slips · {state.docks.length} docks</div>
              </div>
            </div>
          </div>
        </aside>
        <div className="scrim" onClick={() => setNavOpen(false)} />

        <div className="main">
          <header className="topbar" style={isMap ? { background: "var(--bg)", borderBottomColor: "var(--border)" } : undefined}>
            <button className="icon-btn plain menu-btn" onClick={() => setNavOpen(true)} aria-label="Open menu"><Menu /></button>
            <div className="mobile-brand"><img src="/logo.png" alt="" />Marina Command</div>
            <GlobalSearch mobileOpen={mobileSearch} onDone={() => setMobileSearch(false)} />
            <div className="topbar-right">
              <button className="icon-btn plain show-mobile" onClick={() => setMobileSearch(true)} aria-label="Search"><Search /></button>
              {activeKey === "reservations" && (
                <>
                  <button className="btn primary hide-mobile" onClick={() => ui.newReservation()}>
                    <Plus /> New Reservation
                  </button>
                  <button className="icon-btn show-mobile new-res-mobile" onClick={() => ui.newReservation()} aria-label="New reservation"><Plus /></button>
                </>
              )}
              <UserMenu name={me?.name ?? ""} role={me?.role ?? ""} manager={isManager(me)} />
            </div>
          </header>
          <main className={`content ${isMap ? "full" : ""}`}>
            {canOpen(me, loc.pathname) ? <Outlet /> : <Navigate to="/" replace />}
          </main>
        </div>
      </div>

      <EntityDrawer />
      {resForm && <ReservationForm prefill={resForm} onClose={() => setResForm(null)} />}
      {taskForm && <TaskForm prefill={taskForm} onClose={() => setTaskForm(null)} />}

      <div className="toasts">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <Check />
            {t.text}
            {t.action && <button onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </UICtx.Provider>
  );
}

function UserMenu({ name, role, manager }: { name: string; role: string; manager: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const { marinas, currentId, switchTo } = useMarinas();
  const others = marinas.filter((m) => m.active);
  useClickOutside(ref, () => setOpen(false), open);
  return (
    <div className="menu-wrap" ref={ref}>
      <div className="user-chip" onClick={() => setOpen((o) => !o)}>
        <Avatar name={name} />
        <span>{name}</span>
        <ChevronDown className="chev" size={14} color="var(--ink-faint)" />
      </div>
      {open && (
        <div className="menu">
          <div className="menu-head">
            <div className="strong">{name}</div>
            <div className="small muted">{role}</div>
          </div>
          <div className="menu-divider" />
          {others.length > 1 && (
            <>
              {others.map((m) => (
                <button key={m.marinaId} className="menu-item" onClick={() => { setOpen(false); if (m.marinaId !== currentId) { nav("/"); switchTo(m.marinaId); } }}>
                  <Anchor />{m.marinaName}{m.marinaId === currentId && <Check size={15} style={{ marginLeft: "auto", color: "var(--ink)" }} />}
                </button>
              ))}
              <div className="menu-divider" />
            </>
          )}
          {manager && <button className="menu-item" onClick={() => { nav("/settings/users"); setOpen(false); }}><Users />Users & Access</button>}
          {manager && <button className="menu-item" onClick={() => { nav("/settings"); setOpen(false); }}><Settings />Marina Settings</button>}
          {manager && <div className="menu-divider" />}
          <button className="menu-item" onClick={() => { void signOut().then(() => nav("/welcome")); }}><LogOut />Sign out</button>
        </div>
      )}
    </div>
  );
}

