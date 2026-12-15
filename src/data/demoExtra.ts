/*
 * SAMPLE DATA, part 2: member documents, work orders and three months of dock walk history for Golden Tide.
 * Same rules as demo.ts: every id starts with "demo-", and it all goes with Settings > Remove sample data.
 */
import type { Customer, CustomerReport, DockWalk, MemberDocument, State, Task, WalkEntry, WorkOrder, WOUpdate, IssueKind } from "./types";
import { addDays, isoAt, today } from "../lib/date";

const D = (id: string) => `demo-${id}`;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString();

/** a fixed sequence of "random" numbers, so the sample looks the same every time */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CARRIERS = ["BoatUS", "Progressive", "GEICO Marine", "Markel", "Chubb", "Travelers", "Nationwide"];

export interface DemoExtras {
  documents: MemberDocument[];
  workOrders: WorkOrder[];
  walks: DockWalk[];
  tasks: Task[];
  reports: CustomerReport[];
}

export function demoExtras(s: Pick<State, "customers" | "boats" | "slips" | "docks">): DemoExtras {
  const T = today();
  const members = s.customers.filter((c) => c.id.startsWith("demo-c") && c.kind === "tenant");
  const boatOf = (c: Customer) => s.boats.find((b) => b.ownerId === c.id && b.slipId) ?? s.boats.find((b) => b.ownerId === c.id);
  const bySlip = (slip: string) => {
    const b = s.boats.find((x) => x.slipId === slip && x.id.startsWith("demo-"));
    return { boat: b, member: members.find((c) => c.id === b?.ownerId) };
  };
  const r = rng(2026);

  /* ---------- Documents: insurance for most slip holders, some registrations ---------- */
  const documents: MemberDocument[] = [];
  members.forEach((c, i) => {
    const b = boatOf(c);
    const carrier = CARRIERS[i % CARRIERS.length];
    const base = {
      customerId: c.id, boatId: b?.id ?? null, mime: "application/pdf", uploadedBy: (i % 3 ? "member" : "staff") as MemberDocument["uploadedBy"],
      reviewNote: "", reminders: [] as string[], carrier, policyNumber: `${carrier.slice(0, 3).toUpperCase()}-${(104729 * (i + 3)) % 9000000 + 1000000}`,
      liability: [300000, 500000, 1000000][i % 3], size: 180000 + i * 3100,
    };
    const doc = (n: string, patch: Partial<MemberDocument>): MemberDocument => ({
      id: D(`doc${n}`), kind: "Insurance", title: "Insurance certificate", fileName: `${c.lastName} insurance ${T.slice(0, 4)}.pdf`, path: "sample:insurance",
      expiresOn: addDays(T, 60 + ((i * 37) % 300)), status: "Approved", uploadedAt: isoAt(-40 - i * 3, "10:00"), reviewedBy: "st3", reviewedAt: isoAt(-39 - i * 3, "14:00"),
      ...base, ...patch,
    });
    if (i % 13 === 5) return; // no insurance on file yet
    if (i === 2) documents.push(doc(`${i}`, { expiresOn: addDays(T, -5), reminders: ["30", "7", "0"] }));
    else if (i === 9) documents.push(doc(`${i}`, { expiresOn: addDays(T, -21), reminders: ["30", "7", "0"] }));
    else if (i === 4) documents.push(doc(`${i}`, { expiresOn: addDays(T, 6), reminders: ["30", "7"] }));
    else if (i === 11) documents.push(doc(`${i}`, { expiresOn: addDays(T, 18), reminders: ["30"] }));
    else if (i === 17) documents.push(doc(`${i}`, { expiresOn: addDays(T, 27), reminders: ["30"] }));
    else if (i === 7 || i === 21 || i === 30) {
      // a renewal waiting for the office; the old one is still on file
      documents.push(doc(`${i}old`, { expiresOn: addDays(T, 3), archived: true }));
      documents.push(doc(`${i}`, { status: "Pending review", uploadedBy: "member", uploadedAt: hoursAgo(3 + i), reviewedBy: null, reviewedAt: null, expiresOn: addDays(T, 368) }));
    } else if (i === 14) {
      documents.push(doc(`${i}`, { status: "Rejected", reviewNote: "The certificate needs to list Golden Tide Marina as additional insured. Please ask your agent for an updated one.", liability: 100000, expiresOn: addDays(T, 200) }));
    } else documents.push(doc(`${i}`, {}));
    if (i < 8) {
      documents.push({
        ...base, id: D(`reg${i}`), kind: "Registration", title: "Boat registration", fileName: `${b?.name ?? "Boat"} registration.pdf`, path: "sample:registration",
        expiresOn: addDays(T, 120 + i * 29), status: "Approved", uploadedAt: isoAt(-90 - i, "09:00"), reviewedBy: "st3", reviewedAt: isoAt(-89 - i, "09:30"), carrier: "", policyNumber: "", liability: null,
      });
    }
  });

  /* ---------- Work orders ---------- */
  const upd = (n: string, at: string, text: string, kind: WOUpdate["kind"], shared: boolean, by: string | null = "st4", stage: WOUpdate["stage"] = null, byMember = false): WOUpdate =>
    ({ id: D(`u${n}`), at, by, kind, text, shared, stage, byMember });
  const wo = (n: number, slip: string, w: Partial<WorkOrder> & Pick<WorkOrder, "title" | "stage" | "createdAt">): WorkOrder => {
    const { boat, member } = bySlip(slip);
    return {
      id: D(`wo${n}`), number: `WO-${n}`, description: "", customerId: member?.id ?? null, boatId: boat?.id ?? null, slipId: slip, reportId: null,
      onHold: null, priority: "Normal", assigneeIds: ["st4"], scheduledFor: null, dueBy: null, estimateHours: null, laborRate: 125,
      parts: [], checklist: [], time: [], timers: [], quote: null, approval: { state: "not-needed", at: null, note: "" }, updates: [], source: "staff",
      completedAt: null, ...w,
    };
  };
  const workOrders: WorkOrder[] = [
    wo(1015, "B-01", {
      title: "Annual engine service", description: "Oil and filters, impellers, belts and a check of the cooling system on both engines.", stage: "Complete",
      createdAt: isoAt(-24, "09:00"), completedAt: isoAt(-12, "16:00"), estimateHours: 6, scheduledFor: addDays(T, -14),
      parts: [{ id: "p1", name: "Oil and filter kit", qty: 2, unitPrice: 145 }, { id: "p2", name: "Raw water impeller", qty: 2, unitPrice: 68 }],
      checklist: [{ id: "c1", text: "Change oil and filters", done: true }, { id: "c2", text: "Replace impellers", done: true }, { id: "c3", text: "Check belts and hoses", done: true }, { id: "c4", text: "Sea trial", done: true }],
      time: [{ id: "t1", staffId: "st4", date: addDays(T, -14), hours: 4, note: "Port and starboard oil, impellers", billable: true }, { id: "t2", staffId: "st4", date: addDays(T, -13), hours: 2.5, note: "Belts, sea trial", billable: true }],
      quote: { hours: 6, laborRate: 125, parts: 426, total: 1176, sentAt: isoAt(-23, "10:00"), note: "" }, approval: { state: "approved", at: isoAt(-23, "18:20"), note: "", by: "member" },
      updates: [upd("1015a", isoAt(-24, "09:00"), "Work order opened", "created", true), upd("1015b", isoAt(-23, "10:00"), "Estimate sent: $1,176", "estimate", true), upd("1015c", isoAt(-23, "18:20"), "Estimate approved", "approval", true, null, "Approved", true), upd("1015d", isoAt(-14, "08:00"), "Work started", "stage", true, "st4", "In progress"), upd("1015e", isoAt(-12, "16:00"), "All done. Both engines are running well.", "stage", true, "st4", "Complete")],
    }),
    wo(1016, "C-01", {
      title: "Install new VHF antenna", description: "Replace the cracked antenna and run new coax to the helm.", stage: "Complete",
      createdAt: isoAt(-30, "11:00"), completedAt: isoAt(-20, "15:00"), estimateHours: 3,
      parts: [{ id: "p1", name: "8 ft VHF antenna", qty: 1, unitPrice: 189 }, { id: "p2", name: "RG-8X coax, 30 ft", qty: 1, unitPrice: 42 }],
      time: [{ id: "t1", staffId: "st4", date: addDays(T, -20), hours: 3.5, note: "", billable: true }],
      updates: [upd("1016a", isoAt(-30, "11:00"), "Work order opened", "created", true), upd("1016b", isoAt(-20, "15:00"), "Antenna installed and tested on channel 16.", "stage", true, "st4", "Complete")],
    }),
    wo(1018, "A-05", {
      title: "Replace bilge pump", description: "The aft bilge pump runs but doesn't move water. Replace the pump and float switch.", stage: "In progress", priority: "High",
      createdAt: isoAt(-3, "08:30"), scheduledFor: T, estimateHours: 4,
      parts: [{ id: "p1", name: "Rule 2000 GPH bilge pump", qty: 1, unitPrice: 189 }, { id: "p2", name: "Float switch", qty: 1, unitPrice: 54 }],
      checklist: [{ id: "c1", text: "Remove old pump", done: true }, { id: "c2", text: "Install new pump and float switch", done: true }, { id: "c3", text: "Rewire to the panel", done: false }, { id: "c4", text: "Test with a hose", done: false }],
      time: [{ id: "t1", staffId: "st4", date: T, hours: 2.5, note: "Old pump out, new one mounted", billable: true }],
      timers: [{ staffId: "st4", startedAt: hoursAgo(0.6) }],
      quote: { hours: 4, laborRate: 125, parts: 243, total: 743, sentAt: isoAt(-3, "09:15"), note: "" }, approval: { state: "approved", at: isoAt(-3, "12:02"), note: "Please go ahead.", by: "member" },
      updates: [upd("1018a", isoAt(-3, "08:30"), "Work order opened", "created", true), upd("1018b", isoAt(-3, "09:15"), "Estimate sent: $743", "estimate", true), upd("1018c", isoAt(-3, "12:02"), "Estimate approved: Please go ahead.", "approval", true, null, "Approved", true), upd("1018d", isoAt(-1, "16:00"), "Scheduled for today", "stage", true, "st1", "Scheduled"), upd("1018e", hoursAgo(3), "Work started. Old pump is out.", "stage", true, "st4", "In progress"), upd("1018f", hoursAgo(2.5), "Wiring at the panel is corroded; may need a new breaker.", "note", false)],
    }),
    wo(1019, "B-04", {
      title: "Winterize engines and water system", description: "Antifreeze in the engines, water system and heads before the first freeze.", stage: "Scheduled",
      createdAt: isoAt(-6, "10:00"), scheduledFor: addDays(T, 2), estimateHours: 5, assigneeIds: ["st4", "st2"],
      parts: [{ id: "p1", name: "Antifreeze, gallon", qty: 6, unitPrice: 14 }, { id: "p2", name: "Fogging oil", qty: 1, unitPrice: 12 }],
      checklist: [{ id: "c1", text: "Engines", done: false }, { id: "c2", text: "Fresh water system", done: false }, { id: "c3", text: "Heads and holding tank", done: false }, { id: "c4", text: "Generator", done: false }],
      quote: { hours: 5, laborRate: 125, parts: 96, total: 721, sentAt: isoAt(-6, "11:00"), note: "" }, approval: { state: "approved", at: isoAt(-5, "08:40"), note: "", by: "st3" },
      updates: [upd("1019a", isoAt(-6, "10:00"), "Work order opened", "created", true, "st3"), upd("1019b", isoAt(-6, "11:00"), "Estimate sent: $721", "estimate", true, "st3"), upd("1019c", isoAt(-5, "08:40"), "Estimate approved by phone", "approval", true, "st3", "Approved"), upd("1019d", isoAt(-4, "09:00"), `Scheduled for ${addDays(T, 2)}`, "stage", true, "st1", "Scheduled")],
    }),
    wo(1020, "C-07", {
      title: "Bottom paint and new zincs", description: "Haul out, pressure wash, sand and two coats of ablative bottom paint. Replace shaft and trim tab zincs.", stage: "Requested",
      createdAt: isoAt(-2, "13:00"), estimateHours: 14, assigneeIds: [],
      parts: [{ id: "p1", name: "Ablative bottom paint, gallon", qty: 3, unitPrice: 245 }, { id: "p2", name: "Zinc set", qty: 1, unitPrice: 118 }, { id: "p3", name: "Haul-out and blocking", qty: 1, unitPrice: 420 }],
      quote: { hours: 14, laborRate: 125, parts: 1273, total: 3023, sentAt: isoAt(-1, "10:30"), note: "Includes haul-out and blocking. Paint color: blue." }, approval: { state: "waiting", at: null, note: "" },
      updates: [upd("1020a", isoAt(-2, "13:00"), "Work order opened", "created", true, "st3"), upd("1020b", isoAt(-1, "10:30"), "Estimate sent: $3,023", "estimate", true, "st3")],
    }),
    wo(1021, "B-08", {
      title: "Shore power inlet corroded", description: "Pedestal trips when the heater runs. Inspect the boat's shore power inlet and cord.", stage: "Approved", priority: "High",
      createdAt: hoursAgo(1.6), estimateHours: 1.5, reportId: D("rp1"), source: "report", assigneeIds: ["st4"],
      updates: [upd("1021a", hoursAgo(1.6), "Work order opened from your request", "created", true, "st1")],
    }),
    wo(1022, "C-12", {
      title: "Canvas repair", description: "Restitch the bow cover seam and replace two snaps.", stage: "In progress", onHold: "Waiting for canvas from the supplier",
      createdAt: isoAt(-8, "09:00"), estimateHours: 2,
      parts: [{ id: "p1", name: "Sunbrella, yard", qty: 2, unitPrice: 38 }, { id: "p2", name: "Snap kit", qty: 1, unitPrice: 19 }],
      time: [{ id: "t1", staffId: "st4", date: addDays(T, -6), hours: 1, note: "Measured and removed cover", billable: true }],
      updates: [upd("1022a", isoAt(-8, "09:00"), "Work order opened", "created", true), upd("1022b", isoAt(-6, "15:00"), "Cover is off and measured.", "stage", true, "st4", "In progress"), upd("1022c", isoAt(-5, "10:00"), "On hold: Waiting for canvas from the supplier", "hold", true)],
    }),
    wo(1023, "A-08", {
      title: "Wash and wax", description: "Full wash, compound and wax of the hull and topsides.", stage: "Ready",
      createdAt: isoAt(-9, "08:00"), estimateHours: 8, assigneeIds: ["st2"],
      parts: [{ id: "p1", name: "Compound and wax", qty: 1, unitPrice: 64 }],
      checklist: [{ id: "c1", text: "Wash", done: true }, { id: "c2", text: "Compound", done: true }, { id: "c3", text: "Wax", done: true }],
      time: [{ id: "t1", staffId: "st2", date: addDays(T, -4), hours: 4, note: "", billable: true }, { id: "t2", staffId: "st2", date: addDays(T, -3), hours: 3.5, note: "", billable: true }],
      updates: [upd("1023a", isoAt(-9, "08:00"), "Work order opened", "created", true), upd("1023b", isoAt(-4, "08:00"), "Started", "stage", true, "st2", "In progress"), upd("1023c", isoAt(-3, "15:30"), "She's shining. Ready whenever you are.", "stage", true, "st2", "Ready")],
    }),
    wo(1024, "A-02", {
      title: "Windlass is slow to pull the anchor up", description: "It started last weekend. Makes a grinding noise.", stage: "Requested", source: "member", assigneeIds: [],
      createdAt: hoursAgo(2.2),
      updates: [upd("1024a", hoursAgo(2.2), `Requested by ${bySlip("A-02").member ? `${bySlip("A-02").member!.firstName} ${bySlip("A-02").member!.lastName}` : "the member"}`, "created", true, null, null, true)],
    }),
  ];
  // the pedestal request now has its work order
  const reports: CustomerReport[] = [];

  /* ---------- Dock walk history: about 12 weeks, every 4 to 9 days per dock ---------- */
  const walks: DockWalk[] = [];
  const tasks: Task[] = [];
  const staffIds = ["st2", "st5", "st2", "st5", "st1"];
  const kinds: IssueKind[] = ["Lines", "Fenders", "Shore power", "Boat condition", "Water", "Dock damage", "Lines", "Fenders"];
  const notes: Record<IssueKind, string[]> = {
    Lines: ["Bow line chafing.", "Spring line too loose.", "Stern line tied short."],
    Fenders: ["Fenders hanging too low.", "Missing a fender on the starboard side."],
    "Shore power": ["Cord lying in the water.", "Pedestal cover cracked.", "Breaker tripped."],
    "Boat condition": ["Canvas loose.", "Bilge pump running often.", "Sitting low at the stern."],
    Water: ["Hose left running.", "Spigot dripping."],
    "Dock damage": ["Loose board on the finger pier.", "Cleat moving."],
    Other: ["Trash left on the dock."],
  };
  // slips that keep having trouble, so the pattern shows in the insights
  const repeat: Record<string, IssueKind> = { "A-07": "Dock damage", "B-03": "Shore power", "C-12": "Boat condition", "B-15": "Lines" };
  let n = 0;
  for (const dock of ["A", "B", "C"]) {
    if (!s.docks.some((d) => d.id === dock)) continue;
    let day = -88 + Math.floor(r() * 5);
    const stopAt = dock === "A" ? -7 : dock === "B" ? -2 : -13;
    while (day < stopAt) {
      n++;
      const staffId = staffIds[Math.floor(r() * staffIds.length)];
      const startH = 7 + Math.floor(r() * 3);
      const mins = 16 + Math.floor(r() * 16);
      const start = `${String(startH).padStart(2, "0")}:${String(Math.floor(r() * 4) * 15).padStart(2, "0")}`;
      const startedAt = isoAt(day, start);
      const completedAt = new Date(new Date(startedAt).getTime() + mins * 60000).toISOString();
      const entries: WalkEntry[] = s.slips.filter((x) => x.dockId === dock).map((sl) => {
        const boat = s.boats.find((b) => b.slipId === sl.id);
        const e: WalkEntry = { slipId: sl.id, occupancy: boat ? (r() < 0.93 ? "occupied" : "vacant") : "vacant", match: boat ? "expected" : null, otherBoat: "", issues: [], note: "", expectedBoatId: boat?.id ?? null };
        if (e.occupancy === "vacant") e.match = null;
        const rep = repeat[sl.id];
        const hit = rep ? r() < 0.45 : r() < 0.045;
        if (hit && e.occupancy) {
          const k = rep ?? kinds[Math.floor(r() * kinds.length)];
          e.issues = [k];
          e.note = notes[k][Math.floor(r() * notes[k].length)];
          // most old findings were fixed with a task; the rest needed nothing
          if (r() < 0.62) {
            const created = completedAt;
            const doneAfter = 0.3 + r() * 5;
            const tid = D(`th${n}-${sl.id}`);
            tasks.push({
              id: tid, title: `${k} at ${sl.id}`, details: e.note, slipId: sl.id, dockId: dock, assigneeId: k === "Shore power" || k === "Dock damage" ? "st4" : staffId,
              due: addDays(T, day + 1), priority: k === "Shore power" || k === "Dock damage" ? "High" : "Normal", status: "Done", reportId: null, walkId: D(`wh${n}`),
              createdAt: created, completedAt: new Date(new Date(created).getTime() + doneAfter * 86400000).toISOString(),
            });
            e.taskId = tid;
          } else e.dismissedAt = new Date(new Date(completedAt).getTime() + 3 * 3600000).toISOString();
        }
        return e;
      });
      walks.push({ id: D(`wh${n}`), dockId: dock, staffId, startedAt, completedAt, entries });
      day += 4 + Math.floor(r() * 6);
    }
  }
  return { documents, workOrders, walks, tasks, reports };
}
