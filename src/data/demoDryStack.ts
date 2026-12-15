/*
 * SAMPLE DATA, part 3: Golden Tide's dry stack. Twelve boaters whose boats live in the racks,
 * today's launches (timed around the current hour, so the board always has something on it)
 * and six weeks of history for the log. Same rules as demo.ts: every id starts with "demo-".
 */
import type { Boat, Customer, Launch, MemberDocument } from "./types";
import { addDays, isoAt, today, toISODate } from "../lib/date";

const D = (id: string) => `demo-${id}`;

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PEOPLE: [string, string, string, string, string, number, string][] = [
  // first, last, city, boat, make, length, rack spot
  ["Marco", "Alvarez", "Annapolis, MD", "Reel Therapy", "Boston Whaler 280 Outrage", 28, "R1-02"],
  ["Jenna", "Bramwell", "Edgewater, MD", "Salt Life", "Grady-White Canyon 271", 27, "R1-05"],
  ["Derek", "Mills", "Severna Park, MD", "Tide Runner", "Yamaha 252SE", 25, "R1-07"],
  ["Hannah", "Cole", "Arnold, MD", "Sea Biscuit", "Regulator 26XO", 26, "R1-11"],
  ["Tyler", "Ashby", "Annapolis, MD", "Low Tide", "Sea Hunt Gamefish 25", 25, "R2-01"],
  ["Olivia", "Grant", "Davidsonville, MD", "Daydream", "Cobalt R5", 25, "R2-04"],
  ["Sam", "Patel", "Crofton, MD", "Fin & Tonic", "Scout 235 XSF", 23, "R2-06"],
  ["Rachel", "Thornquist", "Annapolis, MD", "Wake Up Call", "Chaparral 23 SSi", 23, "R2-09"],
  ["Ben", "Dunn", "Bowie, MD", "Hook Line", "Robalo R242", 24, "R2-12"],
  ["Megan", "Lowe", "Annapolis, MD", "Shore Thing", "Pursuit DC 266", 26, "R3-03"],
  ["Chris", "Navarro", "Edgewater, MD", "Sun Chaser", "Everglades 243CC", 24, "R3-08"],
  ["Ellie", "Ward", "Arnold, MD", "Bay Breeze", "Sea Ray SPX 230", 23, "R3-10"],
];

const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** a clock time this many minutes from now, on the quarter hour */
const fromNow = (min: number) => {
  const d = new Date(Date.now() + min * 60000);
  d.setMinutes(Math.round(d.getMinutes() / 15) * 15, 0, 0);
  return d;
};

export function demoDryStack(staffIds: string[]): { customers: Customer[]; boats: Boat[]; launches: Launch[]; documents: MemberDocument[] } {
  const r = rng(77);
  const customers: Customer[] = PEOPLE.map(([first, last, city], i) => ({
    id: D(`ds-c${i + 1}`), firstName: first, lastName: last, city, kind: "tenant",
    phone: `(410) 555-02${pad(10 + i)}`, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`,
    since: addDays(today(), -200 - i * 97), notes: "",
  }));
  const boats: Boat[] = PEOPLE.map(([, , , name, make, length, spot], i) => ({
    id: D(`ds-b${i + 1}`), name, make, type: "Power", year: 2016 + (i % 8), length, beam: 8.5, draft: 1.8,
    power: "30A", registration: `MD ${4100 + i * 37} DS`, ownerId: customers[i].id, slipId: null, notes: "",
    dryStack: true, rackSpot: spot,
  }));
  const who = () => staffIds[Math.floor(r() * staffIds.length)] ?? null;
  const launches: Launch[] = [];

  // six weeks of history: busier on weekends
  for (let ago = 42; ago >= 1; ago--) {
    const day = addDays(today(), -ago);
    const dow = new Date(`${day}T12:00:00`).getDay();
    const n = dow === 0 || dow === 6 ? 5 + Math.floor(r() * 4) : 1 + Math.floor(r() * 3);
    const used = new Set<number>();
    for (let k = 0; k < n; k++) {
      let b = Math.floor(r() * boats.length);
      while (used.has(b)) b = (b + 1) % boats.length;
      used.add(b);
      const h = 7 + Math.floor(r() * 5);
      const m = [0, 15, 30, 45][Math.floor(r() * 4)];
      const asked = isoAt(-ago, `${pad(h)}:${pad(m)}`);
      if (r() < 0.06) {
        launches.push({ id: D(`ln-${ago}-${k}`), boatId: boats[b].id, customerId: boats[b].ownerId, date: day, time: `${pad(h)}:${pad(m)}`, backBy: null, status: "Cancelled", note: "", source: r() < 0.7 ? "app" : "staff", requestedAt: isoAt(-ago - 1, "18:00"), launchedAt: null, launchedBy: null, returningAt: null, retrievedAt: null, retrievedBy: null, cancelledAt: isoAt(-ago, "06:30") });
        continue;
      }
      const late = r() < 0.75 ? Math.floor(r() * 8) - 3 : 8 + Math.floor(r() * 25);
      const out = new Date(new Date(asked).getTime() + late * 60000);
      const hours = 3 + r() * 5;
      const back = new Date(out.getTime() + hours * 3600000);
      const retrieved = new Date(back.getTime() + (5 + r() * 25) * 60000);
      launches.push({
        id: D(`ln-${ago}-${k}`), boatId: boats[b].id, customerId: boats[b].ownerId, date: day, time: `${pad(h)}:${pad(m)}`,
        backBy: r() < 0.6 ? hhmm(back) : null, status: "Done", note: "", source: r() < 0.7 ? "app" : "staff",
        requestedAt: isoAt(-ago - 1, `${pad(15 + Math.floor(r() * 6))}:00`),
        launchedAt: out.toISOString(), launchedBy: who(), returningAt: r() < 0.5 ? new Date(back.getTime() - 20 * 60000).toISOString() : null,
        retrievedAt: retrieved.toISOString(), retrievedBy: who(),
      });
    }
  }

  // today, around the current hour
  const t = toISODate(new Date());
  const L = (i: number, b: number, at: Date, rest: Partial<Launch>): Launch => ({
    id: D(`ln-today-${i}`), boatId: boats[b].id, customerId: boats[b].ownerId, date: toISODate(at), time: hhmm(at), backBy: null,
    status: "Scheduled", note: "", source: "app", requestedAt: isoAt(-1, "19:10"), launchedAt: null, launchedBy: null,
    returningAt: null, retrievedAt: null, retrievedBy: null, ...rest,
  });
  const ago = (min: number) => new Date(Date.now() - min * 60000);
  launches.push(
    L(1, 0, fromNow(-300), { status: "Done", backBy: hhmm(fromNow(-60)), launchedAt: ago(298).toISOString(), launchedBy: staffIds[0] ?? null, returningAt: ago(80).toISOString(), retrievedAt: ago(55).toISOString(), retrievedBy: staffIds[0] ?? null }),
    L(2, 1, fromNow(-180), { status: "In water", backBy: hhmm(fromNow(30)), launchedAt: ago(176).toISOString(), launchedBy: staffIds[0] ?? null, returningAt: ago(6).toISOString() }),
    L(3, 2, fromNow(-120), { status: "In water", backBy: hhmm(fromNow(180)), launchedAt: ago(112).toISOString(), launchedBy: staffIds[1] ?? null, source: "staff", note: "Fuel up before launch" }),
    L(4, 3, fromNow(-15), { status: "Scheduled", note: "Bringing ice, can you have the cart ready?" }),
    L(5, 4, fromNow(30), { status: "Scheduled", backBy: hhmm(fromNow(270)) }),
    L(6, 5, fromNow(75), { status: "Scheduled", source: "staff", requestedAt: ago(140).toISOString() }),
    L(7, 6, fromNow(120), { status: "Scheduled" }),
  );
  // tomorrow morning
  const tm = addDays(t, 1);
  launches.push(
    { ...L(8, 7, fromNow(0), {}), date: tm, time: "07:30", backBy: "13:00" },
    { ...L(9, 8, fromNow(0), {}), date: tm, time: "08:00" },
    { ...L(10, 9, fromNow(0), {}), date: tm, time: "09:15", note: "Kids' birthday trip" },
  );
  // insurance on file for all but one (so the office has one to chase)
  const documents: MemberDocument[] = customers.filter((_, i) => i !== 9).map((c, i) => ({
    id: D(`ds-doc${i + 1}`), customerId: c.id, boatId: boats[customers.indexOf(c)].id, kind: "Insurance", title: "Insurance certificate",
    fileName: `${c.lastName} insurance.pdf`, path: "sample:insurance", size: 150000 + i * 2700, mime: "application/pdf",
    expiresOn: addDays(today(), 90 + i * 19), carrier: ["GEICO Marine", "Progressive", "BoatUS"][i % 3], policyNumber: `DS-${520331 + i * 7919}`,
    liability: [300000, 500000][i % 2], status: "Approved", reviewNote: "", uploadedBy: "member", uploadedAt: isoAt(-60 - i, "10:00"),
    reviewedBy: staffIds[2] ?? null, reviewedAt: isoAt(-59 - i, "11:00"), reminders: [],
  }));
  return { customers, boats, launches, documents };
}
