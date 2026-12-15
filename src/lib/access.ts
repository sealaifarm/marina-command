import type { Staff } from "../data/types";

/*
 * What each person can open. Access is stored per user as a list of page paths.
 * Dashboard is always available. Settings is only for managers.
 * "Edit map" opens the layout editor; managers grant it like any page.
 * The database enforces the same rules (supabase/migrations/0003: all_pages, role_default_pages,
 * staff_can_write); tests/db.test.mjs fails if the two lists drift apart.
 */

export interface AccessPage { key: string; label: string }
export interface AccessModule { key: string; label: string; pages: AccessPage[] }

/** the layout editor's page; its own key so a manager can grant it */
export const EDIT_MAP = "/marina/map/edit";

export const ACCESS_MODULES: AccessModule[] = [
  {
    key: "marina", label: "Marina",
    pages: [
      { key: "/marina/map", label: "Marina Map" },
      { key: EDIT_MAP, label: "Edit Map" },
      { key: "/marina/dock-walks", label: "Dock Walks" },
      { key: "/marina/float-plans", label: "Float Plans" },
      { key: "/marina/tasks", label: "Tasks" },
      { key: "/marina/review", label: "Review" },
      { key: "/marina/docks", label: "Docks & Slips" },
      { key: "/marina/contacts", label: "Contacts" },
    ],
  },
  {
    key: "reservations", label: "Reservations",
    pages: [
      { key: "/reservations", label: "Reservations" },
    ],
  },
  {
    key: "customers", label: "Members",
    pages: [
      { key: "/customers", label: "Members" },
      { key: "/customers/boats", label: "Boats" },
      { key: "/customers/documents", label: "Documents" },
      { key: "/customers/leads", label: "Leads" },
      { key: "/customers/member-page", label: "Member Page" },
    ],
  },
  {
    key: "service", label: "Service",
    pages: [
      { key: "/service", label: "Work Orders" },
      { key: "/service/hours", label: "Hours" },
    ],
  },
  {
    key: "dry-stack", label: "Dry Stack",
    pages: [
      { key: "/dry-stack", label: "Launches" },
      { key: "/dry-stack/rack", label: "Rack" },
      { key: "/dry-stack/log", label: "Log" },
    ],
  },
  { key: "reports", label: "Reports", pages: [{ key: "/reports", label: "Reports" }] },
];

export const ALL_PAGES = ACCESS_MODULES.flatMap((m) => m.pages.map((p) => p.key));

export const ROLE_DEFAULTS: Record<Staff["role"], string[]> = {
  Manager: ALL_PAGES,
  Office: ALL_PAGES.filter((p) => p !== EDIT_MAP),
  Dockhand: [
    "/marina/map", "/marina/dock-walks", "/marina/float-plans", "/marina/tasks", "/marina/review",
    "/marina/contacts", "/customers", "/customers/boats", "/service",
    "/reservations", "/dry-stack", "/dry-stack/rack",
  ],
  Maintenance: ["/marina/map", "/marina/dock-walks", "/marina/float-plans", "/marina/tasks", "/marina/review", "/marina/contacts", "/service", "/service/hours"],
};

const MOVED: Record<string, string> = { "/marina/customer-reports": "/marina/review", "/customers/contacts": "/marina/contacts" };

export const isManager = (s?: Staff) => s?.role === "Manager";

/**
 * Which pages let someone change each kind of record from its details panel.
 * Mirrors staff_can_write in the database; people without one of these still see the record, read only.
 */
export const EDIT_PAGES: Record<string, string[]> = {
  customer: ["/customers"],
  boat: ["/customers", "/customers/boats"],
  reservation: ["/reservations"],
  task: ["/marina/tasks", "/marina/review", "/marina/dock-walks", "/service"],
  report: ["/marina/review", "/marina/tasks", "/service"],
  lead: ["/customers/leads"],
  floatplan: ["/marina/float-plans"],
  document: ["/customers", "/customers/documents"],
  contact: ["/marina/contacts"],
};

export function allowedPages(s?: Staff): string[] {
  if (!s) return [];
  if (s.role === "Manager") return ALL_PAGES;
  // pages moved or renamed since a person's access was saved
  return (s.allowed ?? ROLE_DEFAULTS[s.role]).map((p) => MOVED[p] ?? p);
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
