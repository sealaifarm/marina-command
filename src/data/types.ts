export type Power = "30A" | "50A" | "100A";

export interface Dock {
  id: string; // "A", also the letter in front of its slip numbers
  name: string; // "Dock A"
  description: string;
  /** Physical shape, drawn on the map. Docks saved before the layout editor have none and are drawn as a straight dock. */
  layout?: DockLayout;
}

/*
 * Marina layout. All distances are in feet. The shore runs along the top of the map (y = 0) and water is y > 0.
 * A dock is a small tree of straight walkways; slips sit in rows along the sides of a walkway.
 */
export interface DockLayout {
  /** where the first walkway leaves the shore */
  x: number;
  y: number;
  /** degrees; 0 points straight out from the shore, positive turns clockwise */
  heading: number;
  walkways: Walkway[];
  rows: SlipRow[];
  /** "alternate": odd numbers on the left, even on the right. "downAndBack": out along the left side, back along the right. */
  numbering: "alternate" | "downAndBack";
  startAt: number;
  /** template it started from, for display only */
  shape?: string;
}

export interface Walkway {
  id: string;
  /** missing for the first walkway, which starts at the dock's x/y */
  parentId?: string;
  /** where it joins its parent, in ft from the parent's start, or at the parent's far end */
  at: number | "end";
  /** degrees relative to the parent: 0 continues straight, 90 turns left on the map, -90 turns right */
  turn: number;
  /** T-heads: the walkway extends equally both ways from where it joins */
  centered?: boolean;
  length: number;
  width: number;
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
  /** default max boat length for new slips in this row, ft */
  slipLength: number;
  /** true: as many slips as fit the walkway. false: exactly `count`. */
  fill: boolean;
  count: number;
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
  statusOverride?: "vacant" | "occupied";
  statusNote?: string;
  notes: string;
  /** position in the dock layout */
  rowId?: string;
  index?: number;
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

export interface Reservation {
  id: string;
  code: string;
  customerId: string;
  boatId: string;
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

export interface MarinaSettings {
  name: string;
  address: string;
  phone: string;
  email: string;
  checkInTime: string;
  checkOutTime: string;
  transientRate: number; // per ft per night
  walkReminderDays: number;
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
