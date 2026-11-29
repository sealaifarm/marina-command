import type { Staff } from "../data/types";

/*
 * What each person can open. Access is stored per user as a list of page paths.
 * Dashboard is always available. Settings is only for managers.
 */

export interface AccessPage { key: string; label: string }
export interface AccessModule { key: string; label: string; pages: AccessPage[] }

export const ACCESS_MODULES: AccessModule[] = [
  {
    key: "marina", label: "Marina",
    pages: [
      { key: "/marina/map", label: "Marina Map" },
      { key: "/marina/dock-walks", label: "Dock Walks" },
      { key: "/marina/observations", label: "Observations" },
      { key: "/marina/float-plans", label: "Float Plans" },
      { key: "/marina/tasks", label: "Tasks" },
      { key: "/marina/customer-reports", label: "Customer Reports" },
    ],
  },
  {
    key: "customers", label: "Customers",
    pages: [
      { key: "/customers", label: "Customers" },
      { key: "/customers/boats", label: "Boats" },
      { key: "/customers/leads", label: "Leads" },
      { key: "/customers/contacts", label: "Contacts" },
    ],
  },
  {
    key: "reservations", label: "Reservations",
    pages: [
      { key: "/reservations", label: "Reservations" },
      { key: "/reservations/arrivals", label: "Arrivals" },
      { key: "/reservations/departures", label: "Departures" },
      { key: "/reservations/availability", label: "Availability" },
    ],
  },
  { key: "reports", label: "Reports", pages: [{ key: "/reports", label: "Reports" }] },
];

export const ALL_PAGES = ACCESS_MODULES.flatMap((m) => m.pages.map((p) => p.key));

export const ROLE_DEFAULTS: Record<Staff["role"], string[]> = {
  Manager: ALL_PAGES,
  Office: ALL_PAGES,
  Dockhand: [
    "/marina/map", "/marina/dock-walks", "/marina/observations", "/marina/float-plans", "/marina/tasks", "/marina/customer-reports",
    "/customers", "/customers/boats", "/customers/contacts",
    "/reservations", "/reservations/arrivals", "/reservations/departures", "/reservations/availability",
  ],
  Maintenance: ["/marina/map", "/marina/dock-walks", "/marina/observations", "/marina/float-plans", "/marina/tasks", "/marina/customer-reports", "/customers/contacts"],
};

export const isManager = (s?: Staff) => s?.role === "Manager";

export function allowedPages(s?: Staff): string[] {
  if (!s) return [];
  if (s.role === "Manager") return ALL_PAGES;
  return s.allowed ?? ROLE_DEFAULTS[s.role];
}

/** Can this person open the given app path? */
export function canOpen(s: Staff | undefined, path: string): boolean {
  if (!s) return false;
  if (path === "/" || path === "") return true;
  if (path.startsWith("/settings")) return isManager(s);
  const page = [...ALL_PAGES].sort((a, b) => b.length - a.length).find((k) => path === k || path.startsWith(`${k}/`));
  if (!page) return true;
  return allowedPages(s).includes(page);
}

export function accessSummary(s: Staff): string {
  const allowed = allowedPages(s);
  if (ALL_PAGES.every((p) => allowed.includes(p))) return "Everything";
  const mods = ACCESS_MODULES.filter((m) => m.pages.some((p) => allowed.includes(p.key))).map((m) => m.label);
  return mods.length ? mods.join(", ") : "Dashboard only";
}
