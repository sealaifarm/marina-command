export type Power = "30A" | "50A" | "100A";

export interface Dock {
  id: string; // "A"
  name: string; // "Dock A"
  description: string;
  /** Physical shape, drawn on the map. Docks saved before the layout editor have none and are drawn as a straight dock. */
  layout?: DockLayout;
  /** sizes a new slip on this dock starts with; each slip keeps its own size once set */
  defaults?: SlipSize;
  /** part of the sample marina (removed with Settings > Remove sample data) */
  sample?: boolean;
}

/** a slip's size: the longest and widest boat it takes, and the water depth at low tide (ft) */
export interface SlipSize {
  length: number;
  beam: number;
  depth: number;
}

/*
 * Marina layout. All distances are in feet, in one flat plane for the whole marina (y grows down the map).
 * A dock is a group of straight walkways that can sit anywhere and at any angle; slips sit in rows
 * along the sides of a walkway. Walkways that touch are drawn as one connected structure.
 */
export interface DockLayout {
  version: 2;
  walkways: Walkway[];
  rows: SlipRow[];
  numbering: SlipNumbering;
  /** a locked dock can't be moved or reshaped by accident */
  locked?: boolean;
  /** where the dock's letter sits on the map, when moved by hand */
  label?: { x: number; y: number };
  /** template it started from, for display only */
  shape?: string;
}

export interface SlipNumbering {
  /** "alternate": zigzag across the walkway. "downAndBack": out along one side, back along the other. "sequential": all of one side, then all of the other. Both start on `startSide`. */
  scheme: "alternate" | "downAndBack" | "sequential";
  /** text before the number, usually the dock letter */
  prefix: string;
  separator: string;
  start: number;
  /** minimum digits, padded with zeros */
  digits: number;
  /** which side the first slip is on, walking from end 1 of each walkway (default right) */
  startSide?: "left" | "right";
}

export interface Walkway {
  id: string;
  name?: string;
  /** centre line, from end 1 to end 2. Left and right are as seen walking from end 1 to end 2. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  locked?: boolean;
}

export interface SlipRow {
  id: string;
  walkwayId: string;
  side: "left" | "right";
  /** clearance before the first slip and after the last, ft */
  startGap: number;
  endGap: number;
  /** space each slip takes along the walkway, ft */
  slipWidth: number;
  /**
   * Side-tie berths: boats lie alongside the walkway instead of bow-in.
   * `port` or `starboard` is the side of the boat against the walkway, which also sets which way the bows point.
   * Each berth is as long as its slip's max boat length (plus a little space) and reaches out as far as its max beam.
   */
  sideTie?: "port" | "starboard";
  /** where the slips sit along the walkway: from end 1 (after startGap, the default for older rows), centred, or up to end 2 (before endGap) */
  align?: "start" | "center" | "end";
  /** slips moved by hand from their spot, by index: `a` ft along the walkway, `o` ft further out from it */
  moves?: Record<string, { a: number; o: number }>;
  /** slots with a width of their own, by index */
  widths?: Record<string, number>;
  /** length drawn when neither the slip nor the dock sets a max boat length, ft */
  slipLength: number;
  /** true: as many slips as fit the walkway. false: exactly `count`. */
  fill: boolean;
  count: number;
  /** slots left empty on purpose (a fuel berth, a gap for a ramp) */
  hidden?: number[];
}

export interface Slip {
  id: string; // "A-01"
  dockId: string;
  number: number;
  side: "left" | "right";
  length: number; // ft, max LOA
  width: number; // ft, max beam
  depth: number; // ft at MLW
  power: Power[];
  water: boolean;
  type: "annual" | "transient";
  maintenance?: string; // reason when unavailable
  /** status set by a manager; overrides what boats and reservations say */
  statusOverride?: "vacant" | "occupied" | "temp";
  statusNote?: string;
  /** last day a temporarily available slip can be used (empty = until changed) */
  tempUntil?: string;
  notes: string;
  /** position in the dock layout: its row and the slot along that row */
  rowId?: string;
  index?: number;
  /** a name chosen by hand ("Fuel 1"); otherwise the dock's numbering names it */
  name?: string;
}

export interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  city: string;
  kind: "tenant" | "transient";
  since: string; // ISO date
  notes: string;
  /** secret for this customer's personal QR code */
  portalToken?: string;
}

export interface Boat {
  id: string;
  name: string;
  make: string;
  type: "Sail" | "Power" | "Catamaran" | "Trawler";
  year: number;
  length: number;
  beam: number;
  draft: number;
  power: Power;
  registration: string;
  ownerId: string;
  slipId: string | null; // home slip for annual tenants
  notes: string;
}

export type ReservationStatus = "Pending" | "Confirmed" | "Checked in" | "Checked out" | "Cancelled";

export interface GuestInfo { firstName: string; lastName: string; phone: string; email: string }
export interface BoatInfo { name: string; make: string; length: number; beam: number; draft: number; power: Power }

export interface Reservation {
  id: string;
  code: string;
  /** a member's record, or "" for a visiting guest (details in `guest`) */
  customerId: string;
  /** a member's boat record, or "" for a visiting boat (details in `boatInfo`) */
  boatId: string;
  guest?: GuestInfo;
  boatInfo?: BoatInfo;
  slipId: string | null;
  arrival: string; // ISO date
  departure: string; // ISO date
  eta: string; // "14:00"
  status: ReservationStatus;
  rate: number; // per ft per night
  notes: string;
  createdAt: string;
}

export type TaskStatus = "To do" | "In progress" | "Done";
export type Priority = "High" | "Normal" | "Low";

export interface Task {
  id: string;
  title: string;
  details: string;
  slipId: string | null;
  dockId: string | null;
  assigneeId: string | null;
  due: string | null;
  priority: Priority;
  status: TaskStatus;
  reportId: string | null;
  walkId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export type ReportStatus = "New" | "Reviewed" | "Task created" | "Resolved";

export interface CustomerReport {
  id: string;
  customerId: string | null;
  reporterName: string;
  slipId: string | null;
  dockId: string | null;
  category: "Electrical" | "Water" | "Dock repair" | "Security" | "Neighbor boat" | "Other";
  message: string;
  status: ReportStatus;
  taskId: string | null;
  createdAt: string;
  /** contact phone left on the customer page */
  phone?: string;
  /** "page" when sent from the customer QR page */
  source?: "page" | "staff";
}

export type IssueKind = "Shore power" | "Lines" | "Fenders" | "Water" | "Dock damage" | "Boat condition" | "Other";

export interface WalkEntry {
  slipId: string;
  occupancy: "occupied" | "vacant" | null;
  match: "expected" | "different" | null;
  otherBoat: string;
  issues: IssueKind[];
  note: string;
  expectedBoatId: string | null;
  /** task created from this observation */
  taskId?: string | null;
  /** set when staff decide the observation needs no action */
  dismissedAt?: string | null;
}

export interface DockWalk {
  id: string;
  dockId: string;
  staffId: string;
  startedAt: string;
  completedAt: string | null;
  entries: WalkEntry[];
}

export type LeadStatus = "New" | "Contacted" | "Qualified" | "Won" | "Lost";

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email: string;
  boat: string;
  boatLength: number;
  interest: "Annual slip" | "Seasonal slip" | "Transient" | "Winter storage";
  status: LeadStatus;
  followUp: string | null;
  ownerId: string | null;
  notes: string;
  createdAt: string;
}

export interface Contact {
  id: string;
  name: string;
  company: string;
  role: string;
  category: "Vendor" | "Service" | "Emergency" | "Authority";
  phone: string;
  email: string;
  notes: string;
}

export interface Staff {
  id: string;
  name: string;
  role: "Manager" | "Dockhand" | "Office" | "Maintenance";
  email: string;
  phone: string;
  /** pages this person can open (see src/lib/access.ts); missing = defaults for their role */
  allowed?: string[];
  active: boolean;
}

export interface ActivityItem {
  id: string;
  at: string;
  staffId: string | null;
  text: string;
  slipId?: string | null;
  customerId?: string | null;
  boatId?: string | null;
  reservationId?: string | null;
}

export interface FloatPlan {
  id: string;
  customerId: string | null;
  boatId: string | null;
  boatName: string;
  slipId: string | null;
  name: string;
  phone: string;
  people: number;
  destination: string;
  departAt: string; // ISO timestamp
  returnBy: string; // ISO timestamp
  emergencyName: string;
  emergencyPhone: string;
  notes: string;
  status: "Out" | "Returned" | "Cancelled";
  source: "customer" | "staff";
  createdAt: string;
  returnedAt: string | null;
}

/** A plain box with text drawn on the marina layout, like "Fuel dock" or "Pump-out". In feet, on the layout's plane. */
export interface MapArea {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color?: "gray" | "blue" | "green" | "amber" | "red";
}

export interface MarinaSettings {
  name: string;
  address: string;
  phone: string;
  email: string;
  checkInTime: string;
  checkOutTime: string;
  transientRate: number; // per ft per night
  walkReminderDays: number;
  /** text boxes drawn on the marina layout */
  areas?: MapArea[];
}

export interface State {
  settings: MarinaSettings;
  docks: Dock[];
  slips: Slip[];
  customers: Customer[];
  boats: Boat[];
  reservations: Reservation[];
  tasks: Task[];
  reports: CustomerReport[];
  walks: DockWalk[];
  leads: Lead[];
  contacts: Contact[];
  staff: Staff[];
  activity: ActivityItem[];
  floatPlans: FloatPlan[];
  currentUserId: string;
  /** code in the customer page link (/m/:code) */
  publicCode?: string;
}

export type EntityRef =
  | { type: "slip"; id: string }
  | { type: "customer"; id: string }
  | { type: "boat"; id: string }
  | { type: "reservation"; id: string }
  | { type: "task"; id: string }
  | { type: "report"; id: string }
  | { type: "lead"; id: string }
  | { type: "contact"; id: string }
  | { type: "floatplan"; id: string };
