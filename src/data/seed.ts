import type {
  ActivityItem, Boat, FloatPlan, Contact, Customer, CustomerReport, Dock, DockWalk, Lead, Power, Reservation, Slip, Staff, State, Task, WalkEntry,
} from "./types";
import { addDays, isoAt, today } from "../lib/date";

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const docks: Dock[] = [
  { id: "A", name: "Dock A", description: "Small boats up to 35 ft" },
  { id: "B", name: "Dock B", description: "Mid-size boats up to 45 ft" },
  { id: "C", name: "Dock C", description: "Large boats up to 60 ft" },
  { id: "D", name: "Dock D", description: "Guest dock for transient boats" },
];

function makeSlips(): Slip[] {
  const out: Slip[] = [];
  const add = (dockId: string, n: number, f: (i: number) => Partial<Slip>) => {
    for (let i = 1; i <= n; i++) {
      out.push({
        id: `${dockId}-${String(i).padStart(2, "0")}`,
        dockId,
        number: i,
        side: i % 2 === 1 ? "left" : "right",
        length: 30,
        width: 12,
        depth: 7,
        power: ["30A"],
        water: true,
        type: "annual",
        notes: "",
        ...f(i),
      });
    }
  };
  add("A", 20, (i) => ({ length: i <= 10 ? 30 : 35, width: 12, depth: 7, power: ["30A"] }));
  add("B", 20, (i) => ({ length: i <= 10 ? 40 : 45, width: 15, depth: 8, power: ["30A", "50A"] as Power[] }));
  add("C", 16, (i) => ({ length: i <= 6 ? 50 : i <= 12 ? 55 : 60, width: 18, depth: 10, power: ["50A"] as Power[] }));
  const dLen = [40, 45, 50, 55, 60, 65, 70, 80, 90, 100];
  const dWid = [16, 18, 20, 22, 22, 24, 26, 26, 28, 30];
  add("D", 10, (i) => ({
    length: dLen[i - 1],
    width: dWid[i - 1],
    depth: 12,
    type: "transient",
    power: (dLen[i - 1] >= 60 ? ["50A", "100A"] : ["30A", "50A"]) as Power[],
  }));
  const a07 = out.find((s) => s.id === "A-07")!;
  a07.maintenance = "Finger pier boards being replaced";
  const c11 = out.find((s) => s.id === "C-11")!;
  c11.maintenance = "Pedestal replacement";
  out.find((s) => s.id === "D-02")!.notes = "Closest to fuel dock. Good for quick turnarounds.";
  out.find((s) => s.id === "B-14")!.notes = "Strong current on the outer side at ebb tide.";
  return out;
}

const firstNames = ["James", "Linda", "Robert", "Patricia", "Michael", "Barbara", "William", "Elizabeth", "David", "Susan", "Richard", "Jessica", "Thomas", "Karen", "Charles", "Nancy", "Daniel", "Lisa", "Matthew", "Margaret", "Anthony", "Sandra", "Mark", "Ashley", "Steven", "Emily", "Paul", "Donna", "Andrew", "Michelle", "Joshua", "Carol", "Kenneth", "Amanda", "Kevin", "Melissa", "Brian", "Deborah", "George", "Rebecca", "Edward", "Laura", "Ronald", "Helen", "Timothy", "Anna", "Jason", "Grace", "Jeffrey", "Claire", "Ryan", "Olivia"];
const lastNames = ["Whitaker", "Morrison", "Calloway", "Hendricks", "Ashford", "Delgado", "Pemberton", "Sullivan", "Fairbanks", "Holloway", "Kensington", "Marlowe", "Thornton", "Vance", "Castellano", "Brennan", "Lindqvist", "Okafor", "Reyes", "Abernathy", "Prescott", "Nakamura", "Gallagher", "Winslow", "Harrington", "Beaumont", "Sinclair", "Donovan", "Ellsworth", "Mercer", "Langley", "Caldwell", "Rourke", "Hollis", "Stratton", "Bishop", "Farrell", "Garrison", "Hale", "Kincaid", "Lowell", "Monroe", "Norris", "Oakley", "Pierce", "Quinn", "Rhodes", "Sawyer", "Talbot", "Underwood", "Waverly", "Yates"];
const cities = ["Annapolis, MD", "Newport, RI", "Mystic, CT", "Charleston, SC", "Portland, ME", "Boston, MA", "Baltimore, MD", "Norfolk, VA", "Greenwich, CT", "Hyannis, MA"];
const boatNames = ["Sea Breeze", "Blue Heron", "Second Wind", "Knot Working", "Wind Dancer", "Serenity", "Aquaholic", "Reel Time", "Salty Dog", "Island Time", "Osprey", "Northern Star", "Seas the Day", "Liberty", "Halcyon", "Mariner's Rest", "Tide Runner", "Wanderer", "Pelican", "Calypso", "Grace", "Lady Jane", "Moonraker", "Silver Lining", "Sundowner", "Kestrel", "Driftwood", "Daybreak", "Endeavour", "Starlight", "Sea Spirit", "Whisper", "Odyssey", "Bluewater", "Compass Rose", "Freedom", "Nautilus", "High Tide", "Spindrift", "Morning Star", "Restless", "Avalon", "Windward", "Seafarer", "Gypsy Rose"];

const models: Record<string, { make: string; type: Boat["type"]; len: number; beam: number; draft: number }[]> = {
  A: [
    { make: "Catalina 30", type: "Sail", len: 30, beam: 10.8, draft: 5.3 },
    { make: "Boston Whaler 285", type: "Power", len: 28, beam: 9.5, draft: 2 },
    { make: "Hunter 33", type: "Sail", len: 33, beam: 11.3, draft: 5 },
    { make: "Grady-White 306", type: "Power", len: 30, beam: 10.7, draft: 2.5 },
    { make: "J/Boats J/30", type: "Sail", len: 29, beam: 11, draft: 5.3 },
    { make: "Beneteau Oceanis 31", type: "Sail", len: 31, beam: 10.9, draft: 6 },
  ],
  B: [
    { make: "Beneteau Oceanis 40.1", type: "Sail", len: 40, beam: 13.1, draft: 7.2 },
    { make: "Sabre 42 Salon Express", type: "Power", len: 42, beam: 14.1, draft: 3.6 },
    { make: "Back Cove 41", type: "Power", len: 41, beam: 13.9, draft: 3.5 },
    { make: "Jeanneau Sun Odyssey 410", type: "Sail", len: 41, beam: 13.3, draft: 6.9 },
    { make: "Island Packet 420", type: "Sail", len: 42, beam: 13.6, draft: 5 },
    { make: "Hinckley Picnic Boat 40", type: "Power", len: 40, beam: 12.8, draft: 2.5 },
  ],
  C: [
    { make: "Hatteras 54", type: "Power", len: 54, beam: 17.2, draft: 5 },
    { make: "Viking 52", type: "Power", len: 52, beam: 17, draft: 4.8 },
    { make: "Fleming 55", type: "Trawler", len: 55, beam: 17.4, draft: 5 },
    { make: "Hylas 54", type: "Sail", len: 54, beam: 16.1, draft: 7.5 },
    { make: "Outer Reef 580", type: "Trawler", len: 58, beam: 17.5, draft: 5.2 },
    { make: "Sabre 58 Salon Express", type: "Power", len: 57, beam: 16.8, draft: 4.5 },
  ],
};

export function buildSeed(): State {
  const r = rng(42);
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  const T = today();
  const slips = makeSlips();

  const staff: Staff[] = [
    { id: "st1", name: "Jordan Ellis", role: "Manager", email: "jordan@goldentidemarina.com", phone: "(410) 555-0101", active: true },
    { id: "st2", name: "Sam Turner", role: "Dockhand", email: "sam@goldentidemarina.com", phone: "(410) 555-0144", active: true },
    { id: "st3", name: "Priya Shah", role: "Office", email: "priya@goldentidemarina.com", phone: "(410) 555-0122", active: true },
    { id: "st4", name: "Luis Ortega", role: "Maintenance", email: "luis@goldentidemarina.com", phone: "(410) 555-0187", active: true },
    { id: "st5", name: "Kate Brennan", role: "Dockhand", email: "kate@goldentidemarina.com", phone: "(410) 555-0163", active: true },
  ];

  const customers: Customer[] = [];
  const boats: Boat[] = [];
  let ci = 0;
  let bi = 0;

  const newCustomer = (kind: Customer["kind"]): Customer => {
    const fn = firstNames[ci % firstNames.length];
    const ln = lastNames[(ci * 7) % lastNames.length];
    ci++;
    const c: Customer = {
      id: `c${ci}`,
      firstName: fn,
      lastName: ln,
      phone: `(${pick(["410", "443", "401", "860", "617"])}) 555-${String(1000 + Math.floor(r() * 8999)).slice(0, 4)}`,
      email: `${fn.toLowerCase()}.${ln.toLowerCase()}@${pick(["gmail.com", "outlook.com", "icloud.com", "yahoo.com"])}`,
      city: pick(cities),
      kind,
      since: addDays(T, -Math.floor(200 + r() * 2400)),
      notes: "",
    };
    customers.push(c);
    return c;
  };

  // Annual tenants on docks A–C
  const vacantPlan: Record<string, string[]> = {
    A: ["A-04", "A-12", "A-17", "A-20"],
    B: ["B-03", "B-10", "B-15", "B-19"],
    C: ["C-05", "C-14", "C-16"],
  };
  for (const dock of ["A", "B", "C"]) {
    for (const s of slips.filter((x) => x.dockId === dock)) {
      if (s.maintenance || vacantPlan[dock].includes(s.id)) continue;
      const owner = newCustomer("tenant");
      const m = pick(models[dock]);
      const len = Math.min(m.len, s.length);
      bi++;
      boats.push({
        id: `b${bi}`,
        name: boatNames[(bi - 1) % boatNames.length],
        make: m.make,
        type: m.type,
        year: 1998 + Math.floor(r() * 26),
        length: len,
        beam: m.beam,
        draft: m.draft,
        power: dock === "A" ? "30A" : dock === "B" ? (r() > 0.5 ? "50A" : "30A") : "50A",
        registration: `${pick(["MD", "RI", "CT", "VA", "MA"])} ${1000 + Math.floor(r() * 8999)} ${pick(["AB", "BK", "CT", "DL", "EM"])}`,
        ownerId: owner.id,
        slipId: s.id,
        notes: "",
      });
    }
  }
  // A few owners with a second boat
  const secondBoatOwner = customers[3];
  bi++;
  boats.push({ id: `b${bi}`, name: "Little Wing", make: "Boston Whaler 170", type: "Power", year: 2019, length: 17, beam: 7.2, draft: 1, power: "30A", registration: "MD 4471 LW", ownerId: secondBoatOwner.id, slipId: null, notes: "Stored on trailer in the yard." });

  customers[0].notes = "Prefers text messages. Away most of January.";
  customers[5].notes = "Liveaboard during summer months.";
  boats[2].notes = "Owner asked us to check bilge pump after heavy rain.";
  boats[8].notes = "Keys in office lockbox.";

  // Transient guests and their boats
  const transientBoats: { name: string; make: string; type: Boat["type"]; length: number; beam: number; draft: number; power: Power }[] = [
    { name: "Wavelength", make: "Leopard 45", type: "Catamaran", length: 45, beam: 24.5, draft: 4.5, power: "50A" },
    { name: "Far Horizon", make: "Nordhavn 63", type: "Trawler", length: 63, beam: 19.5, draft: 6.5, power: "100A" },
    { name: "La Dolce Vita", make: "Azimut 60", type: "Power", length: 60, beam: 16.5, draft: 4.9, power: "50A" },
    { name: "Mistral", make: "Swan 48", type: "Sail", length: 48, beam: 14.8, draft: 8, power: "50A" },
    { name: "Two Fathoms", make: "Lagoon 50", type: "Catamaran", length: 50, beam: 26.2, draft: 4.6, power: "50A" },
    { name: "Old Salt", make: "Grand Banks 46", type: "Trawler", length: 46, beam: 15.5, draft: 4.6, power: "50A" },
    { name: "Quicksilver", make: "Tiara 39", type: "Power", length: 39, beam: 13.2, draft: 3.3, power: "30A" },
    { name: "Sea Quill", make: "Hallberg-Rassy 44", type: "Sail", length: 44, beam: 13.8, draft: 6.9, power: "30A" },
    { name: "Aria", make: "Beneteau Gran Turismo 45", type: "Power", length: 45, beam: 14, draft: 3.6, power: "50A" },
    { name: "Northbound", make: "Kadey-Krogen 52", type: "Trawler", length: 52, beam: 17.8, draft: 5.3, power: "50A" },
    { name: "Bella Luna", make: "Sunseeker 75", type: "Power", length: 75, beam: 19, draft: 5.5, power: "100A" },
    { name: "Cormorant", make: "Catalina 425", type: "Sail", length: 42, beam: 13.5, draft: 6.3, power: "30A" },
    { name: "Salt Whisper", make: "Jeanneau 349", type: "Sail", length: 34, beam: 11.3, draft: 6.4, power: "30A" },
  ];
  const tb: Boat[] = transientBoats.map((t) => {
    const owner = newCustomer("transient");
    bi++;
    const b: Boat = { id: `b${bi}`, ...t, year: 2005 + Math.floor(r() * 19), registration: `${pick(["FL", "NC", "NY", "ME", "NJ"])} ${1000 + Math.floor(r() * 8999)} ${pick(["TR", "VS", "GX"])}`, ownerId: owner.id, slipId: null, notes: "" };
    boats.push(b);
    return b;
  });

  let rc = 1040;
  // Visiting guests are not members: their details live on the reservation only.
  const res = (b: Boat, slipId: string | null, arr: number, dep: number, status: Reservation["status"], eta = "14:00", notes = ""): Reservation => ({
    id: `r${rc}`,
    code: `GT-${rc++}`,
    customerId: "",
    boatId: "",
    guest: (() => { const c = customers.find((x) => x.id === b.ownerId)!; return { firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email }; })(),
    boatInfo: { name: b.name, make: b.make, length: b.length, beam: b.beam, draft: b.draft, power: b.power },
    slipId,
    arrival: addDays(T, arr),
    departure: addDays(T, dep),
    eta,
    status,
    rate: 3.5,
    notes,
    createdAt: isoAt(Math.min(arr, 0) - 12),
  });

  const reservations: Reservation[] = [
    res(tb[0], "D-03", -2, 1, "Checked in"),
    res(tb[1], "D-07", -1, 3, "Checked in", "11:00", "Needs 100A. Pump-out requested before departure."),
    res(tb[6], "D-01", -4, 0, "Checked in", "15:00"),
    res(tb[2], "D-05", 0, 2, "Confirmed", "13:30"),
    res(tb[4], null, 0, 3, "Confirmed", "16:30", "Wide catamaran. Arriving from Cape May."),
    res(tb[3], null, 0, 1, "Pending", "18:00", "Deep keel."),
    res(tb[10], "D-10", 1, 4, "Confirmed", "12:00", "Owner aboard with crew of 3."),
    res(tb[5], null, 1, 2, "Pending", "10:00"),
    res(tb[7], "B-10", 3, 6, "Confirmed", "15:00"),
    res(tb[8], null, 5, 7, "Pending", "14:00"),
    res(tb[9], "D-06", 8, 12, "Confirmed", "11:30"),
    res(tb[11], "D-04", -9, -6, "Checked out"),
    res(tb[12], "A-17", -20, -18, "Checked out"),
    res(tb[0], "D-02", -40, -37, "Checked out"),
    res(tb[12], null, 2, 4, "Cancelled", "14:00", "Changed plans due to weather."),
  ];

  const tasks: Task[] = [
    { id: "t1", title: "Replace shore power cord", details: "Cord insulation cracked near the plug end.", slipId: "B-07", dockId: "B", assigneeId: "st4", due: T, priority: "High", status: "To do", reportId: null, walkId: "w2", createdAt: isoAt(-1, "08:40"), completedAt: null },
    { id: "t2", title: "Fix loose cleat", details: "Aft cleat moving when loaded.", slipId: "C-03", dockId: "C", assigneeId: "st4", due: addDays(T, 1), priority: "Normal", status: "In progress", reportId: "rp2", walkId: null, createdAt: isoAt(-2, "10:15"), completedAt: null },
    { id: "t3", title: "Pump-out for Far Horizon", details: "Before departure.", slipId: "D-07", dockId: "D", assigneeId: "st2", due: addDays(T, 2), priority: "Normal", status: "To do", reportId: null, walkId: null, createdAt: isoAt(-1, "11:20"), completedAt: null },
    { id: "t4", title: "Restock dock carts", details: "Dock B and C carts are missing.", slipId: null, dockId: "B", assigneeId: "st5", due: T, priority: "Low", status: "To do", reportId: null, walkId: null, createdAt: isoAt(0, "07:50"), completedAt: null },
    { id: "t5", title: "Check water spigot", details: "Low pressure reported.", slipId: "A-09", dockId: "A", assigneeId: null, due: addDays(T, 2), priority: "Normal", status: "To do", reportId: null, walkId: null, createdAt: isoAt(0, "09:05"), completedAt: null },
    { id: "t6", title: "Replace finger pier boards", details: "Three boards soft on the outer end.", slipId: "A-07", dockId: "A", assigneeId: "st4", due: addDays(T, 4), priority: "High", status: "In progress", reportId: null, walkId: null, createdAt: isoAt(-5, "13:00"), completedAt: null },
    { id: "t7", title: "Re-tie lines on Osprey", details: "Bow line chafing.", slipId: "A-13", dockId: "A", assigneeId: "st2", due: addDays(T, -1), priority: "Normal", status: "Done", reportId: null, walkId: "w1", createdAt: isoAt(-3, "09:30"), completedAt: isoAt(-2, "15:10") },
    { id: "t8", title: "Clean fuel dock", details: "", slipId: null, dockId: "D", assigneeId: "st5", due: addDays(T, -2), priority: "Low", status: "Done", reportId: null, walkId: null, createdAt: isoAt(-4, "08:00"), completedAt: isoAt(-2, "12:00") },
  ];

  const ownerOf = (slipId: string) => {
    const b = boats.find((x) => x.slipId === slipId);
    return b ? customers.find((c) => c.id === b.ownerId) ?? null : null;
  };
  const rep = (id: string, slipId: string | null, cat: CustomerReport["category"], message: string, status: CustomerReport["status"], dayOffset: number, time: string, taskId: string | null = null, guest?: string): CustomerReport => {
    const c = slipId ? ownerOf(slipId) : null;
    return {
      id,
      customerId: c?.id ?? null,
      reporterName: c ? `${c.firstName} ${c.lastName}` : guest ?? "Guest",
      slipId,
      dockId: slipId ? slipId[0] : null,
      category: cat,
      message,
      status,
      taskId,
      createdAt: isoAt(dayOffset, time),
    };
  };
  const reports: CustomerReport[] = [
    rep("rp1", "B-12", "Electrical", "The power pedestal keeps tripping whenever I turn on the air conditioning.", "New", 0, "08:12"),
    rep("rp2", "C-03", "Dock repair", "The aft cleat on my slip is loose. It moves quite a bit when the wind picks up.", "Task created", -2, "09:40", "t2"),
    rep("rp3", "A-15", "Neighbor boat", "The boat next to me has a fender that came loose and is rubbing my hull.", "New", 0, "07:35"),
    rep("rp4", null, "Security", "Gate code on the main ramp did not work last night around 10 PM.", "Reviewed", -1, "06:55", null, "Laura Hollis"),
    rep("rp5", "B-02", "Water", "No water at the spigot this morning.", "Resolved", -6, "10:20"),
    rep("rp6", "C-08", "Other", "Could someone check whether my canvas cover is still secure after the storm?", "New", -1, "17:45"),
  ];

  // Past dock walks
  const expectedFor = (slipId: string) => boats.find((b) => b.slipId === slipId)?.id ?? null;
  const walkEntries = (dockId: string, tweak: (e: WalkEntry) => void = () => {}) =>
    slips.filter((s) => s.dockId === dockId).map((s) => {
      const expected = expectedFor(s.id);
      const e: WalkEntry = { slipId: s.id, occupancy: expected ? "occupied" : "vacant", match: expected ? "expected" : null, otherBoat: "", issues: [], note: "", expectedBoatId: expected };
      tweak(e);
      return e;
    });
  const walks: DockWalk[] = [
    {
      id: "w1", dockId: "A", staffId: "st2", startedAt: isoAt(-3, "07:30"), completedAt: isoAt(-3, "07:58"),
      entries: walkEntries("A", (e) => {
        if (e.slipId === "A-13") { e.issues = ["Lines"]; e.note = "Bow line chafing on the piling."; }
        if (e.slipId === "A-12") { e.occupancy = "occupied"; e.match = "different"; e.otherBoat = "Red Boston Whaler, no name"; }
      }),
    },
    {
      id: "w2", dockId: "B", staffId: "st5", startedAt: isoAt(-1, "07:15"), completedAt: isoAt(-1, "07:40"),
      entries: walkEntries("B", (e) => {
        if (e.slipId === "B-07") { e.issues = ["Shore power"]; e.note = "Cord cracked near plug. Unplugged for safety."; }
        if (e.slipId === "B-16") { e.occupancy = "vacant"; e.match = null; e.note = "Owner out for the weekend."; }
      }),
    },
    { id: "w3", dockId: "C", staffId: "st2", startedAt: isoAt(-9, "08:00"), completedAt: isoAt(-9, "08:20"), entries: walkEntries("C") },
    { id: "w4", dockId: "D", staffId: "st5", startedAt: isoAt(-2, "16:00"), completedAt: isoAt(-2, "16:12"), entries: walkEntries("D") },
  ];

  const leads: Lead[] = [
    { id: "l1", name: "Victor Ramsey", phone: "(410) 555-2231", email: "v.ramsey@gmail.com", boat: "Sabre 38", boatLength: 38, interest: "Annual slip", status: "New", followUp: T, ownerId: "st3", notes: "Moving from Baltimore in spring.", createdAt: isoAt(-1, "14:00") },
    { id: "l2", name: "Heather Cole", phone: "(443) 555-8812", email: "hcole@outlook.com", boat: "Beneteau 45", boatLength: 45, interest: "Seasonal slip", status: "Contacted", followUp: addDays(T, -2), ownerId: "st1", notes: "Wants May through October.", createdAt: isoAt(-8, "10:00") },
    { id: "l3", name: "Martin Fowler-Grey", phone: "(401) 555-3344", email: "mfg@icloud.com", boat: "Viking 48", boatLength: 48, interest: "Annual slip", status: "Qualified", followUp: addDays(T, 1), ownerId: "st1", notes: "Ready to sign once a C dock slip opens.", createdAt: isoAt(-15, "09:00") },
    { id: "l4", name: "Rosa Jimenez", phone: "(860) 555-9021", email: "rosa.j@gmail.com", boat: "Catalina 30", boatLength: 30, interest: "Winter storage", status: "Won", followUp: null, ownerId: "st3", notes: "", createdAt: isoAt(-30, "11:00") },
    { id: "l5", name: "Derek Wynn", phone: "(617) 555-7714", email: "dwynn@yahoo.com", boat: "Grady-White 25", boatLength: 25, interest: "Annual slip", status: "Lost", followUp: null, ownerId: "st1", notes: "Chose a marina closer to home.", createdAt: isoAt(-40, "11:00") },
    { id: "l6", name: "Felicity Grant", phone: "(410) 555-6651", email: "fgrant@gmail.com", boat: "Hinckley 43", boatLength: 43, interest: "Transient", status: "New", followUp: addDays(T, 3), ownerId: null, notes: "", createdAt: isoAt(0, "08:30") },
    { id: "l7", name: "Omar Haddad", phone: "(443) 555-1209", email: "omar.haddad@outlook.com", boat: "Lagoon 42", boatLength: 42, interest: "Seasonal slip", status: "Contacted", followUp: addDays(T, 5), ownerId: "st3", notes: "Catamaran. Needs a wide slip.", createdAt: isoAt(-4, "16:00") },
  ];

  const contacts: Contact[] = [
    { id: "k1", name: "Harbor Master Office", company: "City of Annapolis", role: "Harbor master", category: "Authority", phone: "(410) 555-0300", email: "harbormaster@annapolis.gov", notes: "Channel 16 / 9 on VHF." },
    { id: "k2", name: "US Coast Guard Sector", company: "USCG", role: "Search & rescue", category: "Emergency", phone: "(410) 555-0911", email: "", notes: "" },
    { id: "k3", name: "Tom Becker", company: "Becker Marine Electric", role: "Marine electrician", category: "Service", phone: "(410) 555-4410", email: "tom@beckerelectric.com", notes: "Handles pedestal and shore power repairs." },
    { id: "k4", name: "Chesapeake Divers", company: "Chesapeake Divers", role: "Hull cleaning & diving", category: "Service", phone: "(410) 555-7788", email: "dive@chesdivers.com", notes: "" },
    { id: "k5", name: "Anne Castillo", company: "Bay Fuel Supply", role: "Fuel delivery", category: "Vendor", phone: "(443) 555-2290", email: "orders@bayfuel.com", notes: "Deliveries Tuesday and Friday." },
    { id: "k6", name: "Pete Lawson", company: "Lawson Pump-Out", role: "Pump-out service", category: "Service", phone: "(410) 555-6670", email: "", notes: "" },
    { id: "k7", name: "Fire & EMS", company: "Anne Arundel County", role: "Emergency services", category: "Emergency", phone: "911", email: "", notes: "Non-emergency: (410) 555-0200" },
    { id: "k8", name: "Marine Supply Co.", company: "Marine Supply Co.", role: "Dock hardware", category: "Vendor", phone: "(410) 555-3321", email: "sales@marinesupplyco.com", notes: "Account #GT-2231" },
  ];

  const activity: ActivityItem[] = [
    { id: "a1", at: isoAt(-2, "14:20"), staffId: "st3", text: "Checked in Wavelength", slipId: "D-03", reservationId: reservations[0].id, boatId: tb[0].id, customerId: tb[0].ownerId },
    { id: "a2", at: isoAt(-1, "11:05"), staffId: "st2", text: "Checked in Far Horizon", slipId: "D-07", reservationId: reservations[1].id, boatId: tb[1].id, customerId: tb[1].ownerId },
    { id: "a3", at: isoAt(-4, "15:30"), staffId: "st3", text: "Checked in Quicksilver", slipId: "D-01", reservationId: reservations[2].id, boatId: tb[6].id, customerId: tb[6].ownerId },
    { id: "a4", at: isoAt(-6, "10:00"), staffId: "st3", text: "Checked out Cormorant", slipId: "D-04", reservationId: reservations[11].id, boatId: tb[11].id, customerId: tb[11].ownerId },
  ];

  const fp = (id: string, b: Boat, departOff: number, departTime: string, returnOff: number, returnTime: string, status: FloatPlan["status"], dest: string, people: number, source: FloatPlan["source"]): FloatPlan => {
    const c = customers.find((x) => x.id === b.ownerId)!;
    return {
      id, customerId: c.id, boatId: b.id, boatName: b.name, slipId: b.slipId, name: `${c.firstName} ${c.lastName}`, phone: c.phone,
      people, destination: dest, departAt: isoAt(departOff, departTime), returnBy: isoAt(returnOff, returnTime),
      emergencyName: "Family at home", emergencyPhone: "(410) 555-0199", notes: "", status, source,
      createdAt: isoAt(departOff, departTime), returnedAt: status === "Returned" ? isoAt(returnOff, returnTime) : null,
    };
  };
  const residentBoats = boats.filter((b) => b.slipId);
  const floatPlans: FloatPlan[] = [
    fp("fp1", residentBoats[4], 0, "08:30", 0, "17:00", "Out", "St. Michaels and back", 3, "customer"),
    fp("fp2", residentBoats[11], -1, "07:00", 0, "06:00", "Out", "Solomons Island", 2, "customer"),
    fp("fp3", residentBoats[20], -1, "09:00", 2, "16:00", "Out", "Oxford, overnight at anchor", 4, "staff"),
    fp("fp4", residentBoats[7], -3, "10:00", -3, "18:00", "Returned", "Day sail on the bay", 2, "customer"),
  ];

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
    },
    docks,
    slips,
    customers: customers.filter((c) => c.kind === "tenant"),
    boats: boats.filter((b) => !tb.includes(b)),
    reservations,
    tasks,
    reports,
    walks,
    leads,
    contacts,
    staff,
    activity,
    floatPlans,
    currentUserId: "st1",
    publicCode: "demo",
  };
}
