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
  /** someone to call in an emergency; members keep this up to date in their app */
  emergencyName?: string;
  emergencyPhone?: string;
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
  /** kept in the dry stack (launched by forklift) instead of a wet slip */
  dryStack?: boolean;
  /** where it sits in the racks, e.g. "R2-14" */
  rackSpot?: string;
}

export type LaunchStatus = "Scheduled" | "In water" | "Done" | "Cancelled";

/** One trip out of the dry stack: launched in the morning, back in the rack when it returns. */
export interface Launch {
  id: string;
  boatId: string;
  customerId: string;
  /** the day and time the boater wants it in the water (local, "YYYY-MM-DD" and "HH:MM") */
  date: string;
  time: string;
  /** when they expect to be back, if they said */
  backBy: string | null;
  status: LaunchStatus;
  note: string;
  source: "app" | "staff";
  requestedAt: string;
  launchedAt: string | null;
  launchedBy: string | null;
  /** the boater tapped "I'm heading back" */
  returningAt: string | null;
  retrievedAt: string | null;
  retrievedBy: string | null;
  cancelledAt?: string | null;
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
  /** price from the marina's rate card when it was booked (older reservations: rate x length x nights) */
  total?: number;
  multihull?: boolean;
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
export type ReportCategory = "Electrical" | "Water" | "Dock repair" | "Security" | "Neighbor boat" | "Facilities" | "Safety" | "Other";

export interface CustomerReport {
  id: string;
  customerId: string | null;
  reporterName: string;
  slipId: string | null;
  dockId: string | null;
  category: ReportCategory;
  message: string;
  status: ReportStatus;
  taskId: string | null;
  createdAt: string;
  /** contact phone left on the customer page */
  phone?: string;
  /** "page": the QR page; "app": a member's own login; "staff": reported by someone on staff */
  source?: "page" | "staff" | "app";
  /** staff member who reported it (source "staff") */
  staffId?: string | null;
  /** a photo in file storage */
  photo?: string | null;
  /** work order created from this request */
  workOrderId?: string | null;
  /** how soon it needs attention, when reported by staff */
  urgent?: boolean;
}

/* ---------- Documents ---------- */
export type DocKind = "Insurance" | "Registration" | "Photo ID" | "Other";
export type DocStatus = "Pending review" | "Approved" | "Rejected";

export interface MemberDocument {
  id: string;
  customerId: string;
  boatId: string | null;
  kind: DocKind;
  title: string;
  fileName: string;
  /** where the file is kept (cloud: storage path; demo: this browser) */
  path: string;
  size: number;
  mime: string;
  /** last day the document is valid (ISO date) */
  expiresOn: string | null;
  /** insurance details, read off the certificate */
  carrier?: string;
  policyNumber?: string;
  /** liability coverage, $ */
  liability?: number | null;
  status: DocStatus;
  /** why it was sent back, shown to the member */
  reviewNote: string;
  uploadedBy: "member" | "staff";
  uploadedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  /** expiry reminders already sent ("30", "7", "0", "expired") */
  reminders?: string[];
  /** replaced by a newer document of the same kind */
  archived?: boolean;
}

/* ---------- Service ---------- */
export const WO_STAGES = ["Requested", "Approved", "Scheduled", "In progress", "Ready", "Complete"] as const;
export type WOStage = (typeof WO_STAGES)[number];

export interface WOPart { id: string; name: string; qty: number; unitPrice: number }
export interface WOCheck { id: string; text: string; done: boolean }
export interface TimeEntry { id: string; staffId: string; date: string; hours: number; note: string; billable: boolean }
export interface WOUpdate {
  id: string;
  at: string;
  /** staff member, or null for the member or the system */
  by: string | null;
  byMember?: boolean;
  kind: "created" | "stage" | "note" | "approval" | "estimate" | "hold";
  text: string;
  stage?: WOStage | null;
  /** set by the server once the member was emailed about it */
  emailedAt?: string;
  /** shown to the member in their app (and emailed when they get emails) */
  shared: boolean;
}
export interface WOQuote { hours: number; laborRate: number; parts: number; total: number; sentAt: string; note: string }

export interface WorkOrder {
  id: string;
  number: string;
  title: string;
  /** what's being done; members see it */
  description: string;
  customerId: string | null;
  boatId: string | null;
  slipId: string | null;
  reportId: string | null;
  stage: WOStage;
  /** why work is paused (waiting on parts, weather…), or null */
  onHold: string | null;
  priority: Priority;
  assigneeIds: string[];
  scheduledFor: string | null;
  dueBy: string | null;
  estimateHours: number | null;
  /** $ per hour, from the marina's rates when the work order was made */
  laborRate: number;
  parts: WOPart[];
  checklist: WOCheck[];
  time: TimeEntry[];
  /** running timers, one per person */
  timers: { staffId: string; startedAt: string }[];
  /** the estimate sent to the member */
  quote: WOQuote | null;
  approval: { state: "not-needed" | "waiting" | "approved" | "declined"; at: string | null; note: string; by?: string };
  updates: WOUpdate[];
  photo?: string | null;
  source: "staff" | "member" | "report";
  /** staff-only notes */
  notes?: string;
  createdAt: string;
  completedAt: string | null;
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

/** What the marina charges, used by the price estimator and new reservations. All $. */
export interface RateCard {
  /** per foot of boat length */
  nightly: number;
  weekly: number;
  monthly: number;
  seasonal: number;
  annual: number;
  /** months in the season, for display ("May to October") */
  seasonLabel: string;
  /** boats shorter than this pay for this length */
  minLength: number;
  /** extra per night for shore power */
  power30: number;
  power50: number;
  power100: number;
  /** % extra for catamarans and other wide boats */
  multihullPct: number;
  /** % sales or occupancy tax added to the total (0 = none) */
  taxPct: number;
  /** stays of 7+ nights use the weekly rate, 28+ the monthly rate */
  longStayDiscounts: boolean;
  /** $ per hour for service work */
  laborRate: number;
}

export interface MarinaSettings {
  name: string;
  address: string;
  phone: string;
  email: string;
  checkInTime: string;
  /** dry stack hours: launches can be asked for between these times */
  dryStackOpen?: string;
  dryStackClose?: string;
  checkOutTime: string;
  transientRate: number; // per ft per night
  walkReminderDays: number;
  /** text boxes drawn on the marina layout */
  areas?: MapArea[];
  /** rate card; missing until a manager saves rates (defaults from transientRate) */
  rates?: RateCard;
  /** documents every slip holder must keep on file */
  requiredDocs?: DocKind[];
  /** older setting, read when requiredDocs isn't set: insurance required */
  requireInsurance?: boolean;
  /** minimum liability coverage, $ (0 = no minimum) */
  insuranceMinimum?: number;
  /** remind members this many days before a document expires */
  docReminderDays?: number;
  /** members can create their own login with the email the marina has on file */
  memberSelfSignup?: boolean;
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
  documents: MemberDocument[];
  workOrders: WorkOrder[];
  launches: Launch[];
  currentUserId: string;
  /** code in the customer page link (/m/:code) */
  publicCode?: string;
  /** members (customer ids) who have their own login; not a record, loaded with the marina */
  memberLogins?: string[];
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
  | { type: "floatplan"; id: string }
  | { type: "document"; id: string };
