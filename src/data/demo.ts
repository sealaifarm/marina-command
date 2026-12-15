/*
 * SAMPLE DATA for Golden Tide Marina. Temporary: remove before launch.
 *
 * Everything that came from here can be taken out again:
 * - in the app: Settings > Marina > Remove sample data (calls `removeDemo`)
 * - in code: delete this file and make `buildSeed()` in seed.ts return `emptyState()`
 *
 * How it is tagged: every record id starts with "demo-", except docks and slips, whose ids are the
 * names people see ("A", "A-07"). Sample docks carry `sample: true` and are removed with their slips.
 * Added to a marina that already has docks, the sample takes the next free dock letters and sits beside them.
 * Map text boxes have "demo-" ids too. Staff are left alone (the app needs a signed-in user).
 *
 * Layout: shore at the bottom of the map, open water and the fuel dock at the top. Three identical T-shaped docks
 * run up from shore, 20 slips each: 18 bow-in slips along the stem and 2 side-tie berths on the T-head for big boats.
 * Two boats sit on a T-head right now: a member's yacht on C-19 and a guest on B-19.
 * Members are slip holders only. Visiting guests live on their reservation, not as member records.
 */
import type {
  ActivityItem, Boat, Contact, Customer, CustomerReport, Dock, DockLayout, DockWalk, FloatPlan, Lead, Power,
  Reservation, Slip, SlipRow, SlipSize, Staff, State, Task, WalkEntry, Walkway,
} from "./types";
import { addDays, isoAt, today } from "../lib/date";
import { defaultNumbering, shapeDock, shapeMarina } from "../lib/layout";
import { defaultRates } from "../lib/rates";
import { demoExtras } from "./demoExtra";
import { demoDryStack } from "./demoDryStack";

export const DEMO_PREFIX = "demo-";
export const DEMO_DOCK_IDS = ["A", "B", "C"];
const D = (id: string) => `${DEMO_PREFIX}${id}`;
/** a moment `h` hours before now (negative: later), so "today" records never sit in the future */
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600000).toISOString();

/* ---------------------------------------------------------------- */
/* Layout                                                            */
/* ---------------------------------------------------------------- */

/** every dock is the same: a stem with 9 slips a side, and a T-head with 2 side-tie berths */
const STEM = 160;
const SLIP_WIDTH = 16;
const HEAD = 140;
const SLIP: SlipSize = { length: 42, beam: 15, depth: 8 };
const HEAD_SLIP: SlipSize = { length: 60, beam: 22, depth: 12 };
const SLIP_POWER: Power[] = ["30A", "50A"];
const HEAD_POWER: Power[] = ["50A", "100A"];
/** where each dock leaves the shore, ft along the shoreline */
const DOCK_X: Record<string, number> = { A: 80, B: 260, C: 440 };

/** a straight stem running out from shore (up the map), with a T-head across its end */
function tDock(id: string): Dock {
  const x = DOCK_X[id];
  const stem: Walkway = { id: `${id}-stem`, name: "Main walkway", x1: x, y1: 0, x2: x, y2: -STEM, width: 8 };
  // the head runs left to right, so its left side faces open water
  const head: Walkway = { id: `${id}-head`, name: "T-head", x1: x - HEAD / 2, y1: -STEM, x2: x + HEAD / 2, y2: -STEM, width: 10 };
  const stemRow = (side: "left" | "right"): SlipRow => ({
    id: `${id}-stem-${side}`, walkwayId: stem.id, side, startGap: 8, endGap: 8, slipWidth: SLIP_WIDTH, slipLength: SLIP.length, fill: true, count: 0, align: "start",
  });
  const headRow: SlipRow = {
    id: `${id}-head-out`, walkwayId: head.id, side: "left", startGap: 4, endGap: 4, slipWidth: 20, slipLength: HEAD_SLIP.length, fill: false, count: 2, align: "center", sideTie: "starboard",
  };
  const layout: DockLayout = { version: 2, walkways: [stem, head], rows: [stemRow("left"), stemRow("right"), headRow], numbering: defaultNumbering(id), shape: "T-shape" };
  return { id, name: `Dock ${id}`, description: "Slips up to 42 ft. T-head for boats up to 60 ft.", layout, defaults: SLIP, sample: true };
}

function makeSlips(docks: Dock[]): Slip[] {
  const out: Slip[] = [];
  for (const dock of docks) {
    for (const p of shapeDock(dock, dock.layout!, []).slips) {
      const head = !!p.row.sideTie;
      const size = head ? HEAD_SLIP : SLIP;
      out.push({
        id: p.label, dockId: dock.id, number: p.number, side: p.side, rowId: p.row.id, index: p.index,
        length: size.length, width: size.beam, depth: size.depth, power: head ? HEAD_POWER : SLIP_POWER,
        water: true, type: head ? "transient" : "annual", notes: "",
      });
    }
  }
  const set = (id: string, patch: Partial<Slip>) => Object.assign(out.find((x) => x.id === id)!, patch);
  set("A-07", { maintenance: "Finger pier boards being replaced" });
  set("B-11", { type: "transient", notes: "Guest slip. Easy approach from the fairway." });
  set("B-12", { type: "transient", notes: "Guest slip." });
  set("B-14", { notes: "Strong current on the outer end at ebb tide." });
  set("C-19", { type: "annual", notes: "Annual T-head berth." });
  return out;
}

/* ---------------------------------------------------------------- */
/* Members and their boats                                           */
/* ---------------------------------------------------------------- */

type M = [slip: string, first: string, last: string, phone: string, city: string, yearsAgo: number, boat: string, make: string, type: Boat["type"], year: number, len: number, beam: number, draft: number, power: Power, reg: string];

const MEMBERS: M[] = [
  ["A-01", "Margaret", "Lindqvist", "(443) 555-0112", "Annapolis, MD", 9, "Halcyon", "Catalina 30", "Sail", 1996, 30, 10.8, 5.3, "30A", "MD 2281 HL"],
  ["A-02", "Tom", "Okafor", "(410) 555-0131", "Edgewater, MD", 4, "Reel Time", "Boston Whaler 285 Conquest", "Power", 2018, 28, 9.5, 2, "30A", "MD 7310 RT"],
  ["A-03", "Diane", "Castellano", "(301) 555-0145", "Bowie, MD", 6, "Second Wind", "Hunter 31", "Sail", 2008, 31, 11, 5, "30A", "MD 4417 SW"],
  ["A-05", "Gregory", "Pemberton", "(410) 555-0158", "Annapolis, MD", 14, "Osprey", "J/Boats J/30", "Sail", 1983, 30, 11, 5.3, "30A", "MD 1093 OS"],
  ["A-06", "Alicia", "Moreno", "(443) 555-0166", "Severna Park, MD", 3, "Knot Working", "Grady-White Canyon 306", "Power", 2016, 30, 10.7, 2.5, "30A", "MD 8820 KW"],
  ["A-08", "Hank", "Sullivan", "(410) 555-0173", "Annapolis, MD", 11, "Salty Dog", "Pearson 30", "Sail", 1979, 30, 9.5, 5, "30A", "MD 3305 SD"],
  ["A-09", "Nina", "Abernathy", "(202) 555-0119", "Washington, DC", 2, "Seas the Day", "Sea Ray Sundancer 290", "Power", 2012, 29, 9.6, 3, "30A", "MD 6612 ST"],
  ["A-11", "Frank", "Delgado", "(410) 555-0182", "Arnold, MD", 5, "Pelican", "Regulator 28", "Power", 2020, 28, 9.6, 1.8, "30A", "MD 9047 PL"],
  ["A-12", "Rachel", "Kim", "(703) 555-0127", "Alexandria, VA", 1, "Daybreak", "Beneteau Oceanis 31", "Sail", 2011, 31, 10.9, 6, "30A", "VA 2210 DB"],
  ["A-13", "Laura", "Benson", "(410) 555-0190", "Annapolis, MD", 7, "Kestrel", "C&C 30", "Sail", 1985, 30, 10.8, 5.2, "30A", "MD 5108 KS"],
  ["A-14", "Samuel", "Ortiz", "(443) 555-0118", "Glen Burnie, MD", 2, "Freedom", "Parker 2820", "Power", 2019, 28, 9.5, 1.9, "30A", "MD 7726 FR"],
  ["A-15", "Megan", "Fairbanks", "(301) 555-0153", "Laurel, MD", 5, "Moonlight", "Catalina 34", "Sail", 2003, 34, 11.8, 5.5, "30A", "MD 3349 ML"],
  ["B-01", "Charles", "Whitaker", "(410) 555-0104", "Annapolis, MD", 12, "Northern Light", "Sabre 38 Salon Express", "Power", 2015, 38, 13, 3.4, "50A", "MD 5521 NL"],
  ["B-02", "Elena", "Vasquez", "(443) 555-0138", "Crofton, MD", 7, "Compass Rose", "Island Packet 38", "Sail", 2001, 38, 13.1, 4.7, "30A", "MD 7764 CR"],
  ["B-03", "Dennis", "Harrington", "(410) 555-0151", "Davidsonville, MD", 8, "Liberty", "Tartan 4000", "Sail", 2009, 40, 13.1, 5, "30A", "MD 3390 LB"],
  ["B-04", "Joan", "Marlowe", "(410) 555-0163", "Annapolis, MD", 16, "Blue Heron", "Grand Banks 36 Classic", "Trawler", 1988, 36, 12.8, 4, "30A", "MD 1187 BH"],
  ["B-06", "Marcus", "Bell", "(301) 555-0170", "Columbia, MD", 3, "Aquaholic", "Tiara 39 Coupe", "Power", 2017, 39, 13.2, 3.3, "50A", "MD 8401 AQ"],
  ["B-07", "Sophie", "Laurent", "(202) 555-0186", "Washington, DC", 2, "Wind Dancer", "Jeanneau Sun Odyssey 410", "Sail", 2021, 41, 13.3, 6.9, "30A", "MD 9915 WD"],
  ["B-08", "Robert", "Nakamura", "(410) 555-0192", "Annapolis, MD", 6, "Island Time", "Back Cove 41", "Power", 2019, 41, 13.9, 3.5, "50A", "MD 6630 IT"],
  ["B-09", "Karen", "Ellsworth", "(443) 555-0109", "Pasadena, MD", 10, "Serenity", "Catalina 385", "Sail", 2014, 38, 12.8, 6.3, "30A", "MD 2048 SE"],
  ["B-10", "Owen", "Gallagher", "(410) 555-0124", "Gibson Island, MD", 5, "Spindrift", "Hinckley Picnic Boat 40", "Power", 2010, 40, 12.8, 2.5, "50A", "MD 4772 SP"],
  ["B-13", "Gerald", "Pike", "(410) 555-0110", "Annapolis, MD", 9, "Sea Spirit", "Mainship 34 Pilot", "Power", 2006, 34, 12, 3, "30A", "MD 2093 SS"],
  ["B-15", "Hannah", "Weiss", "(202) 555-0134", "Washington, DC", 4, "Whisper", "Sabre 386", "Sail", 2007, 38, 12.9, 6, "30A", "MD 6617 WH"],
  ["B-16", "Daniel", "Osei", "(443) 555-0181", "Columbia, MD", 1, "Bluewater", "Jeanneau Sun Odyssey 389", "Sail", 2019, 39, 13, 6.4, "30A", "MD 8834 BW"],
  ["C-01", "William", "Prescott", "(410) 555-0135", "Annapolis, MD", 13, "Endeavour", "Sabre 42 Salon Express", "Power", 2016, 42, 14.1, 3.6, "50A", "USCG 1187402"],
  ["C-02", "Lisa", "Hollis", "(703) 555-0147", "McLean, VA", 4, "Calypso", "Grand Banks 42 Classic", "Trawler", 1994, 42, 13.7, 4.2, "50A", "USCG 1045518"],
  ["C-03", "David", "Kincaid", "(410) 555-0159", "Annapolis, MD", 9, "Odyssey", "Nordic Tug 37", "Trawler", 2011, 37, 12.9, 3.9, "30A", "USCG 1230977"],
  ["C-04", "Angela", "Reyes", "(443) 555-0168", "Ellicott City, MD", 7, "Moonraker", "Passport 40", "Sail", 1986, 40, 12.6, 5.8, "30A", "USCG 0889934"],
  ["C-05", "James", "Thornton", "(410) 555-0177", "Annapolis, MD", 3, "Restless", "Beneteau Swift Trawler 41", "Trawler", 2016, 41, 14.1, 3.5, "50A", "USCG 1271150"],
  ["C-06", "Michael", "Sinclair", "(301) 555-0184", "Potomac, MD", 2, "Silver Lining", "Back Cove 39O", "Power", 2018, 39, 13, 3.2, "50A", "USCG 1289043"],
  ["C-07", "Catherine", "Donovan", "(410) 555-0195", "Annapolis, MD", 18, "Avalon", "Hinckley Bermuda 40", "Sail", 1972, 41, 11.8, 4.3, "30A", "USCG 0587231"],
  ["C-09", "Paul", "Winslow", "(443) 555-0102", "Kent Island, MD", 6, "Wanderer", "Kadey-Krogen 39", "Trawler", 2008, 39, 14.5, 4.3, "50A", "USCG 1201876"],
  ["C-10", "Steven", "Rourke", "(410) 555-0116", "Annapolis, MD", 8, "Sundowner", "Eastbay 38", "Power", 2004, 38, 13.5, 3.5, "50A", "USCG 1155390"],
  ["C-12", "Jennifer", "Talbot", "(202) 555-0129", "Washington, DC", 1, "Starlight", "Beneteau Oceanis 40.1", "Sail", 2020, 40, 13.1, 7.2, "30A", "USCG 1298812"],
  ["C-13", "Monica", "Fairfax", "(410) 555-0197", "Annapolis, MD", 10, "Grace Note", "Island Packet 380", "Sail", 2004, 38, 13.1, 4.6, "30A", "USCG 1144620"],
  ["C-14", "Raymond", "Pruitt", "(703) 555-0161", "Arlington, VA", 3, "Driftwood", "Mainship 400 Trawler", "Trawler", 2008, 40, 14.6, 3.8, "50A", "USCG 1213387"],
  ["C-15", "Yuki", "Tanaka", "(410) 555-0148", "Annapolis, MD", 2, "Tailwind", "J/Boats J/122", "Sail", 2008, 40, 12.5, 7.2, "30A", "USCG 1209954"],
  ["C-19", "Richard", "Beaumont", "(410) 555-0142", "Annapolis, MD", 5, "Lady Grace", "Hatteras 60 Motor Yacht", "Power", 2009, 60, 18.4, 5.3, "100A", "USCG 1219905"],
];

const emailDomains = ["example.com", "example.net", "example.org"];

/* ---------------------------------------------------------------- */
/* Visiting boats (they stay on their reservations)                  */
/* ---------------------------------------------------------------- */

type G = [first: string, last: string, phone: string, boat: string, make: string, len: number, beam: number, draft: number, power: Power];

const GUESTS: Record<string, G> = {
  oldSalt: ["Alan", "Mercer", "(919) 555-0133", "Old Salt", "Grand Banks 46", 46, 15.5, 4.6, "50A"],
  quicksilver: ["Ben", "Carter", "(302) 555-0148", "Quicksilver", "Tiara 39", 39, 13.2, 3.3, "30A"],
  cormorant: ["Helen", "Brooks", "(207) 555-0161", "Cormorant", "Catalina 425", 42, 13.5, 6.3, "30A"],
  mistral: ["Peter", "Lund", "(401) 555-0174", "Mistral", "Swan 48", 48, 14.8, 8, "50A"],
  farHorizon: ["Grace", "Whitfield", "(305) 555-0187", "Far Horizon", "Nordhavn 60", 60, 18.3, 6.3, "100A"],
  twoFathoms: ["Marco", "Bianchi", "(609) 555-0115", "Two Fathoms", "Lagoon 50", 50, 26.2, 4.6, "50A"],
  aria: ["Sarah", "Nguyen", "(757) 555-0126", "Aria", "Beneteau Gran Turismo 45", 45, 14, 3.6, "50A"],
  northbound: ["Ruth", "Avery", "(843) 555-0139", "Northbound", "Kadey-Krogen 52", 52, 17.8, 5.3, "50A"],
  seaQuill: ["Ingrid", "Holm", "(212) 555-0152", "Sea Quill", "Hallberg-Rassy 40", 40, 12.9, 6.6, "30A"],
  saltWhisper: ["Kyle", "Foster", "(410) 555-0165", "Salt Whisper", "Catalina 315", 31, 11.5, 5.7, "30A"],
  dolceVita: ["Antonio", "Russo", "(954) 555-0178", "La Dolce Vita", "Azimut 60", 60, 16.5, 4.9, "50A"],
  blueMoon: ["Claire", "Dawson", "(631) 555-0191", "Blue Moon", "Sabre 42 Salon Express", 42, 14.1, 3.6, "50A"],
  bellaLuna: ["Victor", "Hale", "(561) 555-0103", "Bella Luna", "Sunseeker 75", 75, 19, 5.5, "100A"],
};

/* ---------------------------------------------------------------- */

export function buildDemo(): State {
  const T = today();
  const docks = DEMO_DOCK_IDS.map(tDock);
  const slips = makeSlips(docks);

  const staff: Staff[] = [
    { id: "st1", name: "Jordan Ellis", role: "Manager", email: "jordan@goldentidemarina.com", phone: "(410) 555-0101", active: true },
    { id: "st2", name: "Sam Turner", role: "Dockhand", email: "sam@goldentidemarina.com", phone: "(410) 555-0144", active: true },
    { id: "st3", name: "Priya Shah", role: "Office", email: "priya@goldentidemarina.com", phone: "(410) 555-0122", active: true },
    { id: "st4", name: "Luis Ortega", role: "Maintenance", email: "luis@goldentidemarina.com", phone: "(410) 555-0187", active: true },
    { id: "st5", name: "Kate Brennan", role: "Dockhand", email: "kate@goldentidemarina.com", phone: "(410) 555-0163", active: true },
  ];

  const customers: Customer[] = [];
  const boats: Boat[] = [];
  MEMBERS.forEach(([slipId, first, last, phone, city, yearsAgo, boat, make, type, year, len, beam, draft, power, reg], i) => {
    const cid = D(`c${i + 1}`);
    customers.push({
      id: cid, firstName: first, lastName: last, phone, city, kind: "tenant",
      email: `${first}.${last}@${emailDomains[i % 3]}`.toLowerCase(),
      since: addDays(T, -Math.round(yearsAgo * 365 + i * 11)), notes: "",
      portalToken: i < 6 ? `demo${(i + 1) * 7919}` : undefined,
    });
    boats.push({ id: D(`b${i + 1}`), name: boat, make, type, year, length: len, beam, draft, power, registration: reg, ownerId: cid, slipId, notes: "" });
  });
  const member = (slipId: string) => customers[MEMBERS.findIndex((m) => m[0] === slipId)];
  const boatIn = (slipId: string) => boats.find((b) => b.slipId === slipId)!;
  // a second boat, kept on a trailer in the yard
  boats.push({ id: D("b-trailer"), name: "Little Wing", make: "Boston Whaler 170 Montauk", type: "Power", year: 2019, length: 17, beam: 7.2, draft: 1, power: "30A", registration: "MD 4471 LW", ownerId: member("A-02").id, slipId: null, notes: "On a trailer in the yard." });

  member("A-01").notes = "Prefers text messages. Away most of January.";
  member("A-08").notes = "Lives aboard May through October.";
  member("C-19").notes = "Captain Mike Dorsey runs the boat. Call him first: (410) 555-0175.";
  member("C-07").notes = "Member since the marina opened.";
  boatIn("A-05").notes = "Owner asked us to check the bilge pump after heavy rain.";
  boatIn("B-08").notes = "Spare keys in the office lockbox.";
  boatIn("C-03").notes = "At Bay Boatworks for bottom paint.";

  // Odyssey is hauled out at the yard, so her slip can take a guest for now
  const c03 = slips.find((s) => s.id === "C-03")!;
  Object.assign(c03, { statusOverride: "temp", statusNote: "Odyssey is at the yard for bottom paint", tempUntil: addDays(T, 10) });

  /* Reservations: visiting guests, details kept on the reservation */
  let rc = 1040;
  const res = (g: G, slipId: string | null, arr: number, dep: number, status: Reservation["status"], eta: string, notes = "", bookedDaysBefore = 12): Reservation => {
    const [first, last, phone, name, make, length, beam, draft, power] = g;
    rc++;
    return {
      id: D(`r${rc}`), code: `GT-${rc}`, customerId: "", boatId: "",
      guest: { firstName: first, lastName: last, phone, email: `${first}.${last}@example.com`.toLowerCase() },
      boatInfo: { name, make, length, beam, draft, power },
      slipId, arrival: addDays(T, arr), departure: addDays(T, dep), eta, status, rate: 3.5, notes,
      createdAt: isoAt(arr - bookedDaysBefore, "10:30"),
    };
  };
  const reservations: Reservation[] = [
    res(GUESTS.oldSalt, "B-19", -2, 2, "Checked in", "14:00", "Pump-out requested before departure."),
    res(GUESTS.quicksilver, "B-11", -1, 1, "Checked in", "15:30"),
    res(GUESTS.cormorant, "B-12", -3, 0, "Checked in", "13:00", "Leaving early, before 10 AM."),
    res(GUESTS.mistral, "A-19", 0, 2, "Confirmed", "15:00", "Deep keel, 8 ft draft."),
    res(GUESTS.farHorizon, "C-20", 0, 3, "Confirmed", "13:30", "Needs 100A shore power."),
    res(GUESTS.twoFathoms, null, 1, 4, "Pending", "16:00", "Wide catamaran, 26 ft beam. Coming from Cape May.", 3),
    res(GUESTS.seaQuill, "B-11", 2, 4, "Pending", "14:00", "", 1),
    res(GUESTS.aria, "A-20", 3, 5, "Confirmed", "12:00"),
    res(GUESTS.northbound, "B-19", 6, 9, "Confirmed", "11:30", "Heading south for the winter."),
    res(GUESTS.bellaLuna, null, 4, 6, "Cancelled", "14:00", "Changed plans because of the weather."),
    res(GUESTS.saltWhisper, "A-10", -12, -10, "Checked out", "16:00"),
    res(GUESTS.dolceVita, "C-20", -20, -17, "Checked out", "12:00"),
    res(GUESTS.blueMoon, "B-12", -30, -28, "Checked out", "14:30"),
  ];
  const resv = (code: string) => reservations.find((r) => r.code === code)!;

  /* Tasks */
  const task = (n: number, t: Omit<Task, "id" | "reportId" | "walkId" | "completedAt"> & Partial<Pick<Task, "reportId" | "walkId" | "completedAt">>): Task =>
    ({ id: D(`t${n}`), reportId: null, walkId: null, completedAt: null, ...t });
  const tasks: Task[] = [
    task(1, { title: "Replace shore power cord", details: "Cord insulation cracked near the plug. Unplugged for safety.", slipId: "B-03", dockId: "B", assigneeId: "st4", due: T, priority: "High", status: "To do", walkId: D("w2"), createdAt: isoAt(-1, "07:45") }),
    task(2, { title: "Tighten aft cleat", details: "Cleat moves when the line is loaded.", slipId: "C-01", dockId: "C", assigneeId: "st4", due: addDays(T, 1), priority: "Normal", status: "In progress", reportId: D("rp2"), createdAt: isoAt(-3, "10:15") }),
    task(3, { title: "Pump-out for Old Salt", details: "Before she leaves.", slipId: "B-19", dockId: "B", assigneeId: "st2", due: addDays(T, 2), priority: "Normal", status: "To do", createdAt: isoAt(-2, "14:40") }),
    task(4, { title: "Restock dock carts", details: "Two carts missing from Dock B.", slipId: null, dockId: "B", assigneeId: "st5", due: T, priority: "Low", status: "To do", createdAt: hoursAgo(1.5) }),
    task(5, { title: "Replace finger pier boards", details: "Three boards soft on the outer end.", slipId: "A-07", dockId: "A", assigneeId: "st4", due: addDays(T, 5), priority: "High", status: "In progress", createdAt: isoAt(-6, "13:00") }),
    task(6, { title: "Re-tie bow line on Osprey", details: "Bow line chafing on the piling.", slipId: "A-05", dockId: "A", assigneeId: "st2", due: addDays(T, -5), priority: "Normal", status: "Done", walkId: D("w1"), createdAt: isoAt(-6, "08:00"), completedAt: isoAt(-5, "15:10") }),
    task(7, { title: "Install de-icers on Dock C", details: "Before the first hard freeze.", slipId: null, dockId: "C", assigneeId: "st4", due: addDays(T, 7), priority: "Normal", status: "To do", createdAt: isoAt(-4, "09:20") }),
    task(8, { title: "Fix water spigot", details: "No water at the spigot.", slipId: "B-02", dockId: "B", assigneeId: "st4", due: addDays(T, -7), priority: "Normal", status: "Done", reportId: D("rp5"), createdAt: isoAt(-8, "10:40"), completedAt: isoAt(-7, "11:30") }),
    task(9, { title: "Replace dock light at end of Dock A", details: "Light on the T-head is out.", slipId: null, dockId: "A", assigneeId: "st5", due: addDays(T, -2), priority: "Normal", status: "To do", createdAt: isoAt(-5, "17:05") }),
    task(10, { title: "Call Lady Grace's captain about winter haul-out", details: "Confirm the date with Mike Dorsey.", slipId: "C-19", dockId: "C", assigneeId: "st1", due: addDays(T, 3), priority: "Low", status: "To do", createdAt: isoAt(-1, "11:00") }),
  ];

  /* Member requests */
  const rep = (n: number, slipId: string | null, category: CustomerReport["category"], message: string, status: CustomerReport["status"], day: number, time: string, taskId: string | null = null, guest?: { name: string; phone: string }): CustomerReport => {
    const c = slipId ? member(slipId) : undefined;
    return {
      id: D(`rp${n}`), customerId: c?.id ?? null, reporterName: c ? `${c.firstName} ${c.lastName}` : guest?.name ?? "Guest",
      slipId, dockId: slipId ? slipId[0] : null, category, message, status, taskId, createdAt: isoAt(day, time),
      phone: c?.phone ?? guest?.phone, source: "page",
    };
  };
  const reports: CustomerReport[] = [
    { ...rep(1, "B-08", "Electrical", "The power pedestal trips every time I turn on the heater.", "Reviewed", 0, "07:40"), createdAt: hoursAgo(2), workOrderId: D("wo1021"), source: "app" },
    rep(2, "C-01", "Dock repair", "The aft cleat on my slip is loose. It moves a lot when the wind picks up.", "Task created", -3, "09:50", D("t2")),
    rep(3, "A-06", "Neighbor boat", "The boat next to me has a fender that came loose and is rubbing my hull.", "New", -1, "16:20"),
    rep(4, null, "Security", "The gate code on the main ramp didn't work last night around 10 PM.", "Reviewed", -1, "06:55", null, { name: "Ben Carter", phone: GUESTS.quicksilver[2] }),
    rep(5, "B-02", "Water", "No water at the spigot this morning.", "Resolved", -8, "10:20", D("t8")),
    rep(6, "C-12", "Other", "Could someone check that my canvas cover is still secure after the wind last night?", "New", -1, "17:45"),
  ];

  /* Dock walks */
  const expectedFor = (slipId: string, at: string): string | null => {
    const g = reservations.find((r) => r.slipId === slipId && r.status !== "Cancelled" && r.status !== "Pending" && r.arrival < at && r.departure >= at);
    if (g) return `guest:${g.id}`;
    return boats.find((b) => b.slipId === slipId)?.id ?? null;
  };
  const walk = (n: number, dockId: string, staffId: string, day: number, start: string, end: string, tweak: Record<string, Partial<WalkEntry>> = {}): DockWalk => {
    const on = addDays(T, day);
    return {
      id: D(`w${n}`), dockId, staffId, startedAt: isoAt(day, start), completedAt: isoAt(day, end),
      entries: slips.filter((s) => s.dockId === dockId).map((s) => {
        const expected = expectedFor(s.id, on);
        return { slipId: s.id, occupancy: expected ? "occupied" : "vacant", match: expected ? "expected" : null, otherBoat: "", issues: [], note: "", expectedBoatId: expected, ...tweak[s.id] };
      }),
    };
  };
  const walks: DockWalk[] = [
    walk(1, "A", "st2", -6, "07:30", "07:55", {
      "A-05": { issues: ["Lines"], note: "Bow line chafing on the piling.", taskId: D("t6") },
      "A-04": { occupancy: "occupied", match: null, otherBoat: "Small gray center console, no name" },
    }),
    walk(2, "B", "st5", -1, "07:15", "07:42", {
      "B-03": { issues: ["Shore power"], note: "Cord cracked near the plug. Unplugged it for safety.", taskId: D("t1") },
      "B-06": { issues: ["Fenders"], note: "Fenders hanging too low. Told the owner.", dismissedAt: isoAt(-1, "10:05") },
      "B-09": { match: "different", otherBoat: "Catalina 36 \"Sea Biscuit\"" },
    }),
    walk(3, "C", "st2", -2, "16:00", "16:24", {
      "C-03": { occupancy: "vacant", match: null, note: "Odyssey is at the yard." },
      "C-04": { occupancy: "vacant", match: null },
      "C-12": { issues: ["Boat condition"], note: "Canvas cover loose on the bow after the wind." },
    }),
    walk(4, "C", "st5", -12, "08:00", "08:21"),
  ];

  /* Leads */
  const lead = (n: number, l: Omit<Lead, "id">): Lead => ({ id: D(`l${n}`), ...l });
  const leads: Lead[] = [
    lead(1, { name: "Victor Ramsey", phone: "(410) 555-0231", email: "v.ramsey@example.com", boat: "Sabre 38", boatLength: 38, interest: "Annual slip", status: "New", followUp: T, ownerId: "st3", notes: "Moving his boat from Baltimore in the spring.", createdAt: isoAt(-1, "14:00") }),
    lead(2, { name: "Heather Cole", phone: "(443) 555-0212", email: "hcole@example.net", boat: "Beneteau 45", boatLength: 45, interest: "Seasonal slip", status: "Contacted", followUp: addDays(T, -2), ownerId: "st1", notes: "Wants May through October.", createdAt: isoAt(-8, "10:00") }),
    lead(3, { name: "Martin Fowler-Grey", phone: "(401) 555-0244", email: "mfg@example.org", boat: "Viking 48", boatLength: 48, interest: "Annual slip", status: "Qualified", followUp: addDays(T, 1), ownerId: "st1", notes: "Ready to sign once a Dock C slip opens. C-08 or C-11 would work.", createdAt: isoAt(-15, "09:00") }),
    lead(4, { name: "Rosa Jimenez", phone: "(860) 555-0221", email: "rosa.j@example.com", boat: "Catalina 30", boatLength: 30, interest: "Winter storage", status: "Won", followUp: null, ownerId: "st3", notes: "Hauling out December 10.", createdAt: isoAt(-30, "11:00") }),
    lead(5, { name: "Derek Wynn", phone: "(617) 555-0214", email: "dwynn@example.net", boat: "Grady-White 25", boatLength: 25, interest: "Annual slip", status: "Lost", followUp: null, ownerId: "st1", notes: "Chose a marina closer to home.", createdAt: isoAt(-40, "11:00") }),
    lead(6, { name: "Felicity Grant", phone: "(410) 555-0251", email: "fgrant@example.org", boat: "Hinckley 43", boatLength: 43, interest: "Transient", status: "New", followUp: addDays(T, 3), ownerId: null, notes: "", createdAt: hoursAgo(4) }),
    lead(7, { name: "Omar Haddad", phone: "(443) 555-0209", email: "omar.haddad@example.com", boat: "Lagoon 42", boatLength: 42, interest: "Seasonal slip", status: "Contacted", followUp: addDays(T, 5), ownerId: "st3", notes: "Catamaran. Needs a wide berth, so a T-head.", createdAt: isoAt(-4, "16:00") }),
    lead(8, { name: "Beth Sorensen", phone: "(410) 555-0262", email: "beth.sorensen@example.net", boat: "Catalina 27", boatLength: 27, interest: "Annual slip", status: "Qualified", followUp: addDays(T, 2), ownerId: "st3", notes: "Toured Dock A. Likes A-04.", createdAt: isoAt(-6, "13:15") }),
  ];

  /* Contacts */
  const contact = (n: number, c: Omit<Contact, "id">): Contact => ({ id: D(`k${n}`), ...c });
  const contacts: Contact[] = [
    contact(1, { name: "Harbor Master Office", company: "City of Annapolis", role: "Harbor master", category: "Authority", phone: "(410) 555-0300", email: "harbormaster@example.gov", notes: "VHF channel 16, then 9." }),
    contact(2, { name: "US Coast Guard Sector", company: "USCG", role: "Search and rescue", category: "Emergency", phone: "(410) 555-0911", email: "", notes: "" }),
    contact(3, { name: "Tom Becker", company: "Becker Marine Electric", role: "Marine electrician", category: "Service", phone: "(410) 555-0410", email: "tom@example.com", notes: "Pedestal and shore power repairs." }),
    contact(4, { name: "Chesapeake Divers", company: "Chesapeake Divers", role: "Hull cleaning and diving", category: "Service", phone: "(410) 555-0788", email: "dive@example.com", notes: "" }),
    contact(5, { name: "Anne Castillo", company: "Bay Fuel Supply", role: "Fuel delivery", category: "Vendor", phone: "(443) 555-0290", email: "orders@example.com", notes: "Deliveries Tuesday and Friday." }),
    contact(6, { name: "Pete Lawson", company: "Lawson Pump-Out", role: "Pump-out service", category: "Service", phone: "(410) 555-0670", email: "", notes: "" }),
    contact(7, { name: "Fire and EMS", company: "Anne Arundel County", role: "Emergency services", category: "Emergency", phone: "911", email: "", notes: "Non-emergency: (410) 555-0200" }),
    contact(8, { name: "Bay Boatworks", company: "Bay Boatworks", role: "Haul-out and repairs", category: "Service", phone: "(410) 555-0321", email: "yard@example.com", notes: "Odyssey is there for bottom paint." }),
  ];

  /* Float plans */
  const fp = (n: number, slipId: string, departDay: number, departTime: string, returnDay: number, returnTime: string, status: FloatPlan["status"], destination: string, people: number, source: FloatPlan["source"], emergency: [string, string], notes = ""): FloatPlan => {
    const b = boatIn(slipId), c = member(slipId);
    return {
      id: D(`fp${n}`), customerId: c.id, boatId: b.id, boatName: b.name, slipId, name: `${c.firstName} ${c.lastName}`, phone: c.phone,
      people, destination, departAt: isoAt(departDay, departTime), returnBy: isoAt(returnDay, returnTime),
      emergencyName: emergency[0], emergencyPhone: emergency[1], notes, status, source,
      createdAt: isoAt(departDay, departTime), returnedAt: status === "Returned" ? isoAt(returnDay, returnTime) : null,
    };
  };
  const floatPlans: FloatPlan[] = [
    { ...fp(1, "A-02", 0, "07:30", 0, "16:00", "Out", "Fishing off Thomas Point", 3, "customer", ["Ada Okafor", "(410) 555-0132"]), departAt: hoursAgo(3), createdAt: hoursAgo(3.2), returnBy: hoursAgo(-6) },
    fp(2, "B-10", -1, "09:00", -1, "20:00", "Out", "St. Michaels for dinner and back", 2, "customer", ["Maeve Gallagher", "(410) 555-0125"]),
    fp(3, "C-04", -2, "08:00", 2, "17:00", "Out", "Oxford, then Solomons Island. Anchoring overnight.", 4, "staff", ["Luis Reyes", "(443) 555-0169"], "VHF 16 and 68."),
    fp(4, "B-07", -3, "10:00", -3, "18:00", "Returned", "Day sail on the bay", 2, "customer", ["Marc Laurent", "(202) 555-0187"]),
    fp(5, "B-01", -6, "08:30", -5, "15:00", "Returned", "Rock Hall overnight", 3, "customer", ["Ellen Whitaker", "(410) 555-0105"]),
    fp(6, "C-09", 1, "07:00", 3, "17:00", "Cancelled", "Cambridge", 2, "customer", ["June Winslow", "(443) 555-0103"], "Cancelled because of the wind forecast."),
  ];

  /* Recent activity */
  const act = (n: number, day: number, time: string, staffId: string, text: string, refs: Partial<ActivityItem> = {}): ActivityItem => ({ id: D(`a${n}`), at: isoAt(day, time), staffId, text, ...refs });
  const activity: ActivityItem[] = [
    { ...act(1, 0, "00:00", "st5", "Added task: Restock dock carts"), at: hoursAgo(1.5) },
    act(2, -1, "15:40", "st2", "Checked in Quicksilver", { slipId: "B-11", reservationId: resv("GT-1042").id }),
    act(3, -1, "11:10", "st3", `Created reservation ${resv("GT-1047").code} for Sea Quill`, { slipId: "B-11", reservationId: resv("GT-1047").id }),
    act(4, -1, "07:42", "st5", "Completed dock walk on Dock B"),
    act(5, -2, "16:24", "st2", "Completed dock walk on Dock C"),
    act(6, -2, "14:25", "st3", "Checked in Old Salt", { slipId: "B-19", reservationId: resv("GT-1041").id }),
    act(7, -3, "13:20", "st3", "Checked in Cormorant", { slipId: "B-12", reservationId: resv("GT-1043").id }),
    act(8, -4, "09:00", "st1", "Marked slip C-03 temporarily available", { slipId: "C-03", boatId: boatIn("C-03").id }),
    act(9, -6, "07:55", "st2", "Completed dock walk on Dock A"),
    act(10, -10, "10:30", "st3", "Checked out Salt Whisper", { slipId: "A-10", reservationId: resv("GT-1051").id }),
  ];

  const base = { customers, boats, slips, docks };
  const extra = demoExtras(base);
  const dry = demoDryStack(["st2", "st5", "st1"]);

  return {
    settings: {
      name: "Golden Tide Marina",
      address: "12 Harbor Point Rd, Annapolis, MD 21403",
      phone: "(410) 555-0100",
      email: "office@goldentidemarina.com",
      checkInTime: "13:00",
      checkOutTime: "11:00",
      transientRate: 3.5,
      walkReminderDays: 7,
      areas: [
        { id: D("area1"), text: "Fuel dock", x: 180, y: -265, w: 160, h: 26, color: "blue" },
      ],
      rates: defaultRates(3.5),
      requiredDocs: ["Insurance"],
      insuranceMinimum: 300000,
      docReminderDays: 30,
      dryStackOpen: "07:00",
      dryStackClose: "19:00",
      memberSelfSignup: true,
    },
    docks,
    slips,
    customers: [...customers, ...dry.customers],
    boats: [...boats, ...dry.boats],
    reservations,
    tasks: [...tasks, ...extra.tasks],
    reports,
    walks: [...walks, ...extra.walks],
    leads,
    contacts,
    staff,
    activity,
    floatPlans,
    documents: [...extra.documents, ...dry.documents],
    workOrders: extra.workOrders,
    launches: dry.launches,
    currentUserId: "st1",
    publicCode: "demo",
    memberLogins: [member("A-02").id, member("A-05").id, member("B-08").id, member("C-07").id],
  };
}

/**
 * A browser that saved the sample before documents, work orders and dock walk history existed:
 * add them, so every page has something to show.
 */
export function upgradeDemo(s: State): State {
  const out = { ...s, documents: s.documents ?? [], workOrders: s.workOrders ?? [], launches: s.launches ?? [] };
  // the dry stack came later: give a saved sample its racks
  if (s.launches === undefined && hasDemo(s) && !s.boats.some((b) => b.dryStack)) {
    const dry = demoDryStack(s.staff.filter((x) => x.active).map((x) => x.id));
    out.customers = [...s.customers, ...dry.customers];
    out.boats = [...s.boats, ...dry.boats];
    out.launches = dry.launches;
    out.documents = [...out.documents, ...dry.documents];
    out.settings = { dryStackOpen: "07:00", dryStackClose: "19:00", ...s.settings };
  }
  if (s.documents !== undefined || !hasDemo(s)) return out;
  const extra = demoExtras(s);
  const have = new Set(s.walks.map((w) => w.id));
  return {
    ...out,
    documents: [...extra.documents, ...out.documents],
    workOrders: extra.workOrders,
    walks: [...s.walks, ...extra.walks.filter((w) => !have.has(w.id))],
    tasks: [...s.tasks, ...extra.tasks.filter((t) => !s.tasks.some((x) => x.id === t.id))],
    reports: s.reports.map((r) => (r.id === D("rp1") && !r.workOrderId ? { ...r, status: "Reviewed", workOrderId: D("wo1021"), source: "app" } : r)),
    settings: { rates: defaultRates(s.settings.transientRate), requiredDocs: ["Insurance"], insuranceMinimum: 300000, docReminderDays: 30, memberSelfSignup: true, ...s.settings },
    memberLogins: s.memberLogins ?? s.customers.filter((c) => c.id.startsWith("demo-")).slice(0, 4).map((c) => c.id),
  };
}

/* ---------------------------------------------------------------- */
/* Taking it out again                                               */
/* ---------------------------------------------------------------- */

const isDemo = (x: { id: string }) => x.id.startsWith(DEMO_PREFIX);

/** true while any sample record is still in the data */
export function hasDemo(s: State): boolean {
  return s.customers.some(isDemo) || s.boats.some(isDemo) || s.reservations.some(isDemo) || s.tasks.some(isDemo) || s.leads.some(isDemo) || s.walks.some(isDemo) || (s.workOrders ?? []).some(isDemo);
}

/**
 * The data with every sample record taken out: the sample docks and their slips, and every record with a "demo-" id.
 * Records added by hand stay; any of their links to a removed slip, member or boat are cleared.
 */
export function removeDemo(s: State): State {
  const sampleDock = (d: Dock) => d.sample || (!s.docks.some((x) => x.sample) && DEMO_DOCK_IDS.includes(d.id) && hasDemo(s));
  const gone = new Set(s.docks.filter(sampleDock).map((d) => d.id));
  const docks = s.docks.filter((d) => !gone.has(d.id));
  const slips = s.slips.filter((x) => !gone.has(x.dockId));
  const slipIds = new Set(slips.map((x) => x.id));
  const keep = <T extends { id: string }>(list: T[]) => list.filter((x) => !isDemo(x));
  const customers = keep(s.customers);
  const custIds = new Set(customers.map((x) => x.id));
  const boats = keep(s.boats).filter((b) => custIds.has(b.ownerId)).map((b) => (b.slipId && !slipIds.has(b.slipId) ? { ...b, slipId: null } : b));
  const boatIds = new Set(boats.map((x) => x.id));
  const slipOk = (id: string | null | undefined) => (id && slipIds.has(id) ? id : null);
  return {
    ...s,
    settings: { ...s.settings, areas: (s.settings.areas ?? []).filter((a) => !isDemo(a)) },
    docks,
    slips,
    customers,
    boats,
    reservations: keep(s.reservations).map((r) => ({ ...r, slipId: slipOk(r.slipId), customerId: custIds.has(r.customerId) ? r.customerId : "", boatId: boatIds.has(r.boatId) ? r.boatId : "" })),
    tasks: keep(s.tasks).map((t) => ({ ...t, slipId: slipOk(t.slipId), dockId: t.dockId && docks.some((d) => d.id === t.dockId) ? t.dockId : null })),
    reports: keep(s.reports).map((r) => ({ ...r, slipId: slipOk(r.slipId), customerId: r.customerId && custIds.has(r.customerId) ? r.customerId : null })),
    walks: keep(s.walks).filter((w) => docks.some((d) => d.id === w.dockId)),
    leads: keep(s.leads),
    contacts: keep(s.contacts),
    activity: keep(s.activity),
    floatPlans: keep(s.floatPlans ?? []).map((f) => ({ ...f, slipId: slipOk(f.slipId), boatId: f.boatId && boatIds.has(f.boatId) ? f.boatId : null, customerId: f.customerId && custIds.has(f.customerId) ? f.customerId : null })),
    documents: keep(s.documents ?? []).filter((d) => custIds.has(d.customerId)),
    workOrders: keep(s.workOrders ?? []).map((w) => ({ ...w, slipId: slipOk(w.slipId), boatId: w.boatId && boatIds.has(w.boatId) ? w.boatId : null, customerId: w.customerId && custIds.has(w.customerId) ? w.customerId : null })),
    launches: keep(s.launches ?? []).filter((l) => boatIds.has(l.boatId)),
    memberLogins: (s.memberLogins ?? []).filter((id) => custIds.has(id)),
  };
}

/**
 * The sample, moved out of the way of a marina's own docks: it takes the next free dock letters
 * (slips, records and notes follow) and sits to the right of the docks already on the map.
 */
function fitDemo(s: State, d: State): State {
  if (!s.docks.length) return d;
  const used = new Set(s.docks.map((x) => x.id));
  const free = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").filter((l) => !used.has(l));
  const map: Record<string, string> = Object.fromEntries(DEMO_DOCK_IDS.map((l, i) => [l, free[i] ?? `${l}${i + 2}`]));
  let j = JSON.stringify({ ...d, docks: [] });
  j = j.replace(/\b([ABC])-(\d{2}|stem|head)/g, (_m, l: string, r: string) => `${map[l]}-${r}`);
  j = j.replace(/"dockId":"([ABC])"/g, (_m, l: string) => `"dockId":"${map[l]}"`);
  j = j.replace(/\bDock ([ABC])\b/g, (_m, l: string) => `Dock ${map[l]}`);
  const out = JSON.parse(j) as State;
  // to the right of everything already on the map
  const box = shapeMarina(s.docks, s.slips, s.settings.areas).bbox;
  const dx = Math.ceil(box.x + box.w + 80 - (DOCK_X.A - 70));
  out.docks = d.docks.map((x) => {
    const id = map[x.id];
    const L = x.layout!;
    return {
      ...x, id, name: `Dock ${id}`,
      layout: {
        ...L,
        numbering: { ...L.numbering, prefix: id },
        walkways: L.walkways.map((w) => ({ ...w, id: w.id.replace(/^[ABC]/, id), x1: w.x1 + dx, x2: w.x2 + dx })),
        rows: L.rows.map((r) => ({ ...r, id: r.id.replace(/^[ABC]/, id), walkwayId: r.walkwayId.replace(/^[ABC]/, id) })),
      },
    };
  });
  out.settings = { ...out.settings, areas: (d.settings.areas ?? []).map((a) => ({ ...a, x: a.x + dx })) };
  return out;
}

/** true when the marina has nothing in it yet, so the sample can go in without clashing with real records */
export function isEmptyMarina(s: State): boolean {
  return !s.docks.length && !s.slips.length && !s.customers.length && !s.boats.length && !s.reservations.length;
}

/**
 * The sample marina added to this marina's data (for a live marina, where staff and settings are real).
 * The marina's own name, details, staff and signed-in user stay; sample work done by the sample staff is
 * credited to the signed-in user.
 */
export function addDemo(s: State): State {
  const d = fitDemo(s, buildDemo());
  const me = s.currentUserId;
  const who = (id: string | null) => (id ? me : null);
  return {
    ...s,
    settings: { ...s.settings, areas: [...(s.settings.areas ?? []), ...(d.settings.areas ?? [])] },
    docks: [...s.docks, ...d.docks],
    slips: [...s.slips, ...d.slips],
    customers: [...s.customers, ...d.customers],
    boats: [...s.boats, ...d.boats],
    reservations: [...s.reservations, ...d.reservations],
    tasks: [...s.tasks, ...d.tasks.map((t) => ({ ...t, assigneeId: who(t.assigneeId) }))],
    reports: [...s.reports, ...d.reports],
    walks: [...s.walks, ...d.walks.map((w) => ({ ...w, staffId: me }))],
    leads: [...s.leads, ...d.leads.map((l) => ({ ...l, ownerId: who(l.ownerId) }))],
    contacts: [...s.contacts, ...d.contacts],
    activity: [...d.activity.map((a) => ({ ...a, staffId: who(a.staffId) })), ...s.activity],
    floatPlans: [...(s.floatPlans ?? []), ...d.floatPlans],
    documents: [...(s.documents ?? []), ...d.documents.map((x) => ({ ...x, reviewedBy: who(x.reviewedBy) }))],
    workOrders: [...(s.workOrders ?? []), ...d.workOrders.map((w) => ({
      ...w,
      assigneeIds: w.assigneeIds.length ? [me] : [],
      time: w.time.map((t) => ({ ...t, staffId: me })),
      timers: w.timers.map((t) => ({ ...t, staffId: me })),
      updates: w.updates.map((u) => ({ ...u, by: who(u.by) })),
    }))],
    launches: [...(s.launches ?? []), ...(d.launches ?? []).map((l) => ({ ...l, launchedBy: l.launchedBy && who(l.launchedBy), retrievedBy: l.retrievedBy && who(l.retrievedBy) }))],
  };
}
