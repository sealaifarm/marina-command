import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ActivityItem, DockWalk, EntityRef, IssueKind, Reservation, State, Task, WalkEntry } from "./types";
import { buildSeed } from "./seed";
import { addDemo, removeDemo } from "./demo";
import { nowISO, today } from "../lib/date";
import { byId, resBoat, residentBoat, sortPlaces } from "./selectors";
import { applyPlan, type PublishPlan } from "../lib/layoutPublish";
import { AccessDenied, RECORD_KINDS, reloadStaff, saveMember, saveRecords, saveSettings, subscribeMarina, type RecordKind } from "./cloud";
import { upgradeDemo } from "./demo";

const KEY = "marina-command:v1";

type Collections = Omit<State, "settings" | "currentUserId" | "publicCode" | "memberLogins">;
type CollKey = keyof Collections;
type Item<K extends CollKey> = Collections[K][number];

export function uid(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      // fill in collections added after this browser first saved its data
      return upgradeDemo({ ...s, floatPlans: s.floatPlans ?? [], publicCode: s.publicCode ?? "demo" });
    }
  } catch {
    /* fall through to a fresh start */
  }
  return buildSeed();
}

export interface Toast {
  id: string;
  text: string;
  action?: { label: string; run: () => void };
}

interface Ctx {
  state: State;
  add: <K extends CollKey>(k: K, item: Item<K>) => void;
  update: <K extends CollKey>(k: K, id: string, patch: Partial<Item<K>>) => void;
  remove: <K extends CollKey>(k: K, id: string) => void;
  setSettings: (patch: Partial<State["settings"]>) => void;
  log: (text: string, refs?: Partial<ActivityItem>) => void;
  checkIn: (resId: string) => void;
  checkOut: (resId: string) => void;
  assignSlip: (resId: string, slipId: string | null) => void;
  createTask: (t: Partial<Task> & { title: string }) => Task;
  startWalk: (dockId: string) => string;
  updateWalkEntry: (walkId: string, slipId: string, patch: Partial<WalkEntry>) => void;
  completeWalk: (walkId: string, createTasks: boolean) => number;
  discardWalk: (walkId: string) => void;
  resetData: () => void;
  /** take out the Golden Tide sample marina, keeping anything added by hand */
  removeSampleData: () => void;
  /** add the sample marina next to what is already here (an empty live marina) */
  addSampleData: () => void;
  /** replace the docks and slips with a published layout, moving every reference to renamed slips */
  publishLayout: (plan: PublishPlan) => void;
  // UI
  drawer: EntityRef[];
  open: (ref: EntityRef) => void;
  push: (ref: EntityRef) => void;
  back: () => void;
  closeDrawer: () => void;
  toasts: Toast[];
  toast: (text: string, action?: Toast["action"]) => void;
  dismissToast: (id: string) => void;
  /** cloud mode: are all changes on the server? */
  saveState: SaveState;
  retrySave: () => void;
}

export type SaveState = "saved" | "saving" | "offline";

const KIND_LABEL: Record<RecordKind, string> = {
  docks: "docks", slips: "slips", customers: "members", boats: "boats", reservations: "reservations", tasks: "tasks",
  reports: "member requests", walks: "dock walks", leads: "leads", contacts: "contacts", activity: "the activity log",
  floatPlans: "float plans", documents: "documents", workOrders: "work orders", launches: "launches",
};

type Rec = { id: string };
/** the list with one item put in (or taken out, when item is undefined) */
function putItem(list: Rec[], id: string, item: Rec | undefined): Rec[] {
  const i = list.findIndex((x) => x.id === id);
  if (!item) return i < 0 ? list : list.filter((x) => x.id !== id);
  if (i < 0) return [item, ...list];
  if (list[i] === item) return list;
  const out = list.slice();
  out[i] = item;
  return out;
}

const StoreCtx = createContext<Ctx | null>(null);

/**
 * Holds all marina data in memory.
 * Demo mode: saved to this browser's localStorage.
 * Cloud mode (marinaId given): every change is saved to Supabase, and changes made by
 * other staff arrive live.
 */
export function StoreProvider({ children, initial, marinaId }: { children: ReactNode; initial?: State; marinaId?: string }) {
  const [state, setState] = useState<State>(() => initial ?? load());
  const [drawer, setDrawer] = useState<EntityRef[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  /** What the server has confirmed (cloud mode). A change only moves here once the save succeeds. */
  const synced = useRef<State>(state);
  const saveTimer = useRef<number>();
  const retryTimer = useRef<number>();
  const pushing = useRef(false);
  const pushAgain = useRef(false);
  const retryDelay = useRef(2000);
  const [saveState, setSaveState] = useState<SaveState>("saved");

  useEffect(() => {
    if (!marinaId) {
      localStorage.setItem(KEY, JSON.stringify(state));
      return;
    }
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void pushChanges(); }, 350);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Don't let someone close the tab with changes that aren't saved yet
  useEffect(() => {
    if (!marinaId || saveState === "saved") return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [marinaId, saveState]);

  /** One save at a time; changes made while saving go out right after. */
  async function pushChanges() {
    if (!marinaId) return;
    if (pushing.current) { pushAgain.current = true; return; }
    pushing.current = true;
    window.clearTimeout(retryTimer.current);
    try {
      do {
        pushAgain.current = false;
        await pushOnce();
      } while (pushAgain.current);
    } finally {
      pushing.current = false;
    }
  }

  async function pushOnce() {
    const next = stateRef.current;
    const prev = synced.current;
    const upserts: { kind: RecordKind; id: string; data: Rec }[] = [];
    const deletes: { kind: RecordKind; id: string; was: Rec }[] = [];
    for (const k of RECORD_KINDS) {
      const before = new Map((prev[k] as Rec[]).map((x) => [x.id, x]));
      const after = next[k] as Rec[];
      for (const item of after) if (before.get(item.id) !== item) upserts.push({ kind: k, id: item.id, data: item });
      const ids = new Set(after.map((x) => x.id));
      for (const [id, was] of before) if (!ids.has(id)) deletes.push({ kind: k, id, was });
    }
    const settingsChanged = prev.settings !== next.settings;
    const staffChanged = prev.staff !== next.staff;
    if (!upserts.length && !deletes.length && !settingsChanged && !staffChanged) {
      setSaveState("saved");
      return;
    }
    setSaveState("saving");
    const denied: string[] = [];
    let failed: Error | null = null;

    const res = await saveRecords(marinaId!, upserts, deletes);
    failed = res.error;
    // confirmed: now the server has them
    let conf = synced.current;
    for (const k of res.saved) {
      let list = conf[k] as Rec[];
      for (const u of upserts) if (u.kind === k) list = putItem(list, u.id, u.data);
      for (const d of deletes) if (d.kind === k) list = putItem(list, d.id, undefined);
      conf = { ...conf, [k]: list };
    }
    synced.current = conf;
    // refused: put back what the server has, so the screen matches the truth
    if (res.denied.length) {
      denied.push(...res.denied.map((k) => KIND_LABEL[k]));
      setState((s) => {
        let out = s;
        for (const k of res.denied) {
          let list = out[k] as Rec[];
          const server = new Map((synced.current[k] as Rec[]).map((x) => [x.id, x]));
          for (const u of upserts) if (u.kind === k && list.find((x) => x.id === u.id) === u.data) list = putItem(list, u.id, server.get(u.id));
          for (const d of deletes) if (d.kind === k && !list.some((x) => x.id === d.id)) list = putItem(list, d.id, server.get(d.id) ?? d.was);
          out = { ...out, [k]: list };
        }
        return out;
      });
    }

    if (settingsChanged) {
      try {
        await saveSettings(marinaId!, prev.settings, next.settings);
        synced.current = { ...synced.current, settings: next.settings };
      } catch (e) {
        if (e instanceof AccessDenied) {
          denied.push("marina settings");
          const back = synced.current.settings;
          setState((s) => (s.settings === next.settings ? { ...s, settings: back } : s));
        } else failed ??= e as Error;
      }
    }

    if (staffChanged) {
      const before = new Map(prev.staff.map((x) => [x.id, x]));
      try {
        for (const st of next.staff) {
          const b = before.get(st.id);
          if (b && b !== st) await saveMember(marinaId!, b, st, next.currentUserId);
        }
        synced.current = { ...synced.current, staff: next.staff };
      } catch (e) {
        if (e instanceof AccessDenied) {
          denied.push("users");
          const back = synced.current.staff;
          setState((s) => (s.staff === next.staff ? { ...s, staff: back } : s));
        } else failed ??= e as Error;
      }
    }

    if (denied.length) toastRef.current(`You don't have access to change ${Array.from(new Set(denied)).join(" or ")}, so that change was undone.`);
    if (failed) {
      console.error(failed);
      setSaveState("offline");
      // try again on its own, waiting a little longer each time (up to a minute)
      window.clearTimeout(retryTimer.current);
      retryTimer.current = window.setTimeout(() => { void pushChanges(); }, retryDelay.current);
      retryDelay.current = Math.min(60000, retryDelay.current * 2);
    } else {
      retryDelay.current = 2000;
      if (stateRef.current === next) setSaveState("saved");
    }
  }
  const retrySave = useCallback(() => { retryDelay.current = 2000; void pushChanges(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Try again as soon as the connection comes back
  useEffect(() => {
    if (!marinaId) return;
    const h = () => void pushChanges();
    window.addEventListener("online", h);
    return () => window.removeEventListener("online", h);
  }, [marinaId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Demo mode: pick up changes made in another tab (for example the customer page)
  useEffect(() => {
    if (marinaId) return;
    const h = (e: StorageEvent) => { if (e.key === KEY && e.newValue) setState((s) => ({ ...s, ...(JSON.parse(e.newValue!) as State) })); };
    window.addEventListener("storage", h);
    return () => window.removeEventListener("storage", h);
  }, [marinaId]);

  // Live updates: other staff, members, and this person's other devices
  useEffect(() => {
    if (!marinaId) return;
    return subscribeMarina(
      marinaId,
      (ev) => {
        const serverBefore = (synced.current[ev.kind] as Rec[]).find((x) => x.id === ev.id);
        const incoming = ev.type === "delete" ? undefined : (ev.data as Rec);
        // our own save coming back: nothing new
        if (incoming && serverBefore && JSON.stringify(serverBefore) === JSON.stringify(incoming)) return;
        synced.current = { ...synced.current, [ev.kind]: putItem(synced.current[ev.kind] as Rec[], ev.id, incoming) };
        setState((s) => {
          const local = (s[ev.kind] as Rec[]).find((x) => x.id === ev.id);
          // a change made here that isn't saved yet wins; it goes out with the next save
          if (local !== serverBefore) return s;
          return { ...s, [ev.kind]: putItem(s[ev.kind] as Rec[], ev.id, incoming) };
        });
      },
      async () => {
        const staff = await reloadStaff(marinaId);
        synced.current = { ...synced.current, staff };
        setState((s) => ({ ...s, staff }));
      },
    );
  }, [marinaId]);

  const add = useCallback(<K extends CollKey>(k: K, item: Item<K>) => {
    setState((s) => ({ ...s, [k]: k === "docks" || k === "slips" ? sortPlaces(k, [...(s[k] as Item<K>[]), item]) : [item, ...(s[k] as Item<K>[])] }));
  }, []);

  const update = useCallback(<K extends CollKey>(k: K, id: string, patch: Partial<Item<K>>) => {
    setState((s) => ({ ...s, [k]: (s[k] as Item<K>[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  }, []);

  const remove = useCallback(<K extends CollKey>(k: K, id: string) => {
    setState((s) => ({ ...s, [k]: (s[k] as Item<K>[]).filter((x) => x.id !== id) }));
  }, []);

  const setSettings = useCallback((patch: Partial<State["settings"]>) => {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  }, []);

  const log = useCallback((text: string, refs: Partial<ActivityItem> = {}) => {
    setState((s) => ({
      ...s,
      activity: [{ id: uid("a"), at: nowISO(), staffId: s.currentUserId, text, ...refs }, ...s.activity].slice(0, 400),
    }));
  }, []);

  const toast = useCallback((text: string, action?: Toast["action"]) => {
    const id = uid("toast");
    setToasts((t) => [...t, { id, text, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const resRefs = (r: Reservation): Partial<ActivityItem> => ({ reservationId: r.id, boatId: r.boatId, customerId: r.customerId, slipId: r.slipId });

  const checkIn = useCallback((resId: string) => {
    const r = byId(stateRef.current.reservations, resId);
    if (!r) return;
    const boat = resBoat(stateRef.current, r);
    update("reservations", resId, { status: "Checked in", arrival: r.arrival > today() ? today() : r.arrival });
    log(`Checked in ${boat?.name ?? "boat"}`, resRefs(r));
    toast(`${boat?.name ?? "Boat"} checked in${r.slipId ? ` to ${r.slipId}` : ""}`);
  }, [update, log, toast]);

  const checkOut = useCallback((resId: string) => {
    const r = byId(stateRef.current.reservations, resId);
    if (!r) return;
    const boat = resBoat(stateRef.current, r);
    update("reservations", resId, { status: "Checked out", departure: today() < r.departure ? today() : r.departure });
    log(`Checked out ${boat?.name ?? "boat"}`, resRefs(r));
    toast(`${boat?.name ?? "Boat"} checked out${r.slipId ? `. ${r.slipId} is now free` : ""}`);
  }, [update, log, toast]);

  const assignSlip = useCallback((resId: string, slipId: string | null) => {
    const r = byId(stateRef.current.reservations, resId);
    if (!r) return;
    const boat = resBoat(stateRef.current, r);
    update("reservations", resId, { slipId });
    log(slipId ? `Assigned ${boat?.name ?? "boat"} to slip ${slipId}` : `Removed slip from ${boat?.name ?? "reservation"}`, { ...resRefs(r), slipId: slipId ?? r.slipId });
  }, [update, log]);

  const createTask = useCallback((t: Partial<Task> & { title: string }) => {
    const task: Task = {
      id: uid("t"),
      details: "",
      slipId: null,
      dockId: t.slipId ? t.slipId[0] : null,
      assigneeId: null,
      due: today(),
      priority: "Normal",
      status: "To do",
      reportId: null,
      walkId: null,
      createdAt: nowISO(),
      completedAt: null,
      ...t,
    };
    add("tasks", task);
    log(`Created task "${task.title}"`, { slipId: task.slipId });
    return task;
  }, [add, log]);

  const startWalk = useCallback((dockId: string) => {
    const s = stateRef.current;
    const existing = s.walks.find((w) => w.dockId === dockId && !w.completedAt);
    if (existing) return existing.id;
    const id = uid("w");
    const entries: WalkEntry[] = s.slips
      .filter((sl) => sl.dockId === dockId)
      .map((sl) => {
        const guest = s.reservations.find((r) => r.slipId === sl.id && r.status === "Checked in");
        const expected = guest ? guest.boatId || `guest:${guest.id}` : residentBoat(s, sl.id)?.id ?? null;
        return { slipId: sl.id, occupancy: null, match: null, otherBoat: "", issues: [], note: "", expectedBoatId: expected };
      });
    const walk: DockWalk = { id, dockId, staffId: s.currentUserId, startedAt: nowISO(), completedAt: null, entries };
    setState((st) => ({ ...st, walks: [walk, ...st.walks] }));
    return id;
  }, []);

  const updateWalkEntry = useCallback((walkId: string, slipId: string, patch: Partial<WalkEntry>) => {
    setState((s) => ({
      ...s,
      walks: s.walks.map((w) =>
        w.id !== walkId ? w : { ...w, entries: w.entries.map((e) => (e.slipId === slipId ? { ...e, ...patch } : e)) },
      ),
    }));
  }, []);

  const completeWalk = useCallback((walkId: string, createTasks: boolean) => {
    const s = stateRef.current;
    const w = byId(s.walks, walkId);
    if (!w) return 0;
    const links: Record<string, string> = {};
    if (createTasks) {
      for (const e of w.entries) {
        if (!e.occupancy) continue;
        const draft = findingTaskDraft(e, byId(s.boats, e.expectedBoatId)?.name);
        if (!draft) continue;
        const t = createTask({ ...draft, slipId: e.slipId, walkId });
        links[e.slipId] = t.id;
      }
    }
    setState((st) => ({
      ...st,
      walks: st.walks.map((x) => (x.id === walkId ? { ...x, completedAt: nowISO(), entries: x.entries.map((e) => (links[e.slipId] ? { ...e, taskId: links[e.slipId] } : e)) } : x)),
    }));
    log(`Completed dock walk on Dock ${w.dockId}`);
    return Object.keys(links).length;
  }, [createTask, log]);

  const discardWalk = useCallback((walkId: string) => remove("walks", walkId), [remove]);

  const resetData = useCallback(() => setState(buildSeed()), []);
  const removeSampleData = useCallback(() => setState((s) => removeDemo(s)), []);
  const addSampleData = useCallback(() => setState((s) => addDemo(s)), []);

  const publishLayout = useCallback((plan: PublishPlan) => {
    setState((s) => applyPlan(s, plan));
    const bits = [
      plan.added.length && `added ${plan.added.length} slip${plan.added.length === 1 ? "" : "s"}`,
      plan.removed.length && `removed ${plan.removed.length}`,
      plan.slipRenames.size && `renumbered ${plan.slipRenames.size}`,
    ].filter(Boolean);
    log(`Updated the marina layout${bits.length ? `: ${bits.join(", ")}` : ""}`);
  }, [log]);

  const open = useCallback((ref: EntityRef) => setDrawer([ref]), []);
  const push = useCallback((ref: EntityRef) => setDrawer((d) => [...d, ref]), []);
  const back = useCallback(() => setDrawer((d) => d.slice(0, -1)), []);
  const closeDrawer = useCallback(() => setDrawer([]), []);

  const value = useMemo<Ctx>(
    () => ({
      state, add, update, remove, setSettings, log, checkIn, checkOut, assignSlip, createTask,
      startWalk, updateWalkEntry, completeWalk, discardWalk, resetData, removeSampleData, addSampleData, publishLayout,
      drawer, open, push, back, closeDrawer, toasts, toast, dismissToast, saveState, retrySave,
    }),
    [state, add, update, remove, setSettings, log, checkIn, checkOut, assignSlip, createTask, startWalk, updateWalkEntry, completeWalk, discardWalk, resetData, removeSampleData, addSampleData, publishLayout, drawer, open, push, back, closeDrawer, toasts, toast, dismissToast, saveState, retrySave],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside provider");
  return c;
}

/** Title, notes and priority for a task made from a dock-walk observation, or null when nothing was wrong. */
export function findingTaskDraft(e: WalkEntry, expectedName?: string): { title: string; details: string; priority: Task["priority"] } | null {
  const wrongBoat = e.occupancy === "occupied" && e.match === "different" && !!e.expectedBoatId;
  const unexpected = e.occupancy === "occupied" && !e.expectedBoatId;
  if (!e.issues.length && !wrongBoat && !unexpected) return null;
  const parts: string[] = [];
  if (wrongBoat) parts.push(`Found ${e.otherBoat || "a different boat"}${expectedName ? ` instead of ${expectedName}` : ""}.`);
  if (unexpected) parts.push(`Boat in a slip that should be empty${e.otherBoat ? `: ${e.otherBoat}` : ""}.`);
  if (e.note) parts.push(e.note);
  const title = e.issues.length
    ? `${e.issues.join(", ")} at ${e.slipId}`
    : wrongBoat ? `Identify boat in ${e.slipId}` : `Unexpected boat in ${e.slipId}`;
  const priority = e.issues.includes("Shore power") || e.issues.includes("Dock damage") || unexpected ? "High" : "Normal";
  return { title, details: parts.join(" "), priority };
}

export const ISSUE_KINDS: IssueKind[] = ["Shore power", "Lines", "Fenders", "Water", "Dock damage", "Boat condition", "Other"];
