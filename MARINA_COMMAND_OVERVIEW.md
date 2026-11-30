# Marina Command — Project Overview

_Last updated: November 30, 2026_

Marina Command is a web app for running a marina. Staff use it to see the docks, walk them, assign slips, check boats in and out, track work and manage customers. Simplicity is the guiding principle: someone with very little technical experience should understand every screen at a glance.

This document describes what exists today, how it fits together, and what is not built yet.

---

## 1. At a glance

| | |
|---|---|
| **Stage** | Supabase-backed multi-marina SaaS (auth, row-level security, live updates, email invitations). Falls back to a local demo with sample data when Supabase isn't configured. |
| **Stack** | React 18, TypeScript, Vite, React Router 6, lucide-react icons, Montserrat (via `@fontsource/montserrat`). Plain CSS. |
| **Data** | Supabase Postgres (`records` table per marina, see section 7a). Demo mode: browser `localStorage`. |
| **Auth** | Supabase Auth (email + password, confirm email, password reset). Staff join by invitation emailed with Resend. |
| **Sample marina** | "Golden Tide Marina": 4 docks, 66 slips, 56 customers, 57 boats, plus reservations, tasks, reports, dock walks, leads, contacts and 5 staff. The dates are relative to today, so the data always looks current. |
| **Run** | `npm install`, then `npm run dev`, then open http://localhost:5173 |
| **Build** | `npm run build` (type-checks, then builds into `dist/`) |
| **Repo** | The local folder is **not yet a git repository**. It is meant to go to GitHub `sealaifarm/marina-command`. |

---

## 2. Design system

The design comes from `inspirations/leads and design/index.html`, an earlier lead CRM. The new marina map follows `inspirations/marina-map-inspiration.png`.

- **Typography:** Montserrat everywhere.
- **Colors:**
  - Background `#FAFAF9` with white surfaces and soft borders.
  - Charcoal ink `#1B1B1B` for primary buttons.
  - Mint `#BFE6DB` for the active navigation item and highlights.
  - Dark sidebar `#17181A`.
- **Status colors:** blue, amber, purple, green and red pills, each with a soft background.
- **Components:**
  - Pill buttons and filter pills.
  - Stat tiles: rounded, with optional solid color.
  - Tables with hover rows.
  - Right-side drawers.
  - Centered modals, which become bottom sheets on phones.
  - Segmented controls, toasts, link cards and timelines.
- **Logo:** `public/logo.png`. It is inverted to white in the dark sidebar.
- **Responsive:**
  - Sidebar collapses to a slide-out menu below 900px.
  - Drawers go full screen and modals become bottom sheets below 720px.
  - Tables scroll sideways inside their card. The page itself never scrolls sideways; this was checked from 1440px down to 360px.
- **Language:** plain staff wording. No placeholder text or developer notes appear in the UI.

All styles are in `src/styles.css`. The public site has its own styles in `src/pages/public/public.css`.

---

## 3. Public website and login

| Route | What it is |
|---|---|
| `/welcome` | Marketing landing page. `/` shows the same page when signed out. |
| `/login` | Split-layout login, with `public/login-hero.webp` on one side. |
| `/get-started` | The same split layout, as a sign-up form. |

**Landing page sections:**
- Hero with **Log in** and **Get started** buttons.
- Features (8 cards).
- Benefits (3).
- "Up and running in three steps".
- Pricing with a monthly/yearly toggle.
- FAQ (6), a final call to action, and a footer.

**Pricing shown** (chosen by Claude; not confirmed by the owner):

| Plan | Price | Slips |
|---|---|---|
| Harbor | $149/month | Up to 75 slips |
| Marina | $299/month (marked as most popular) | Up to 300 slips |
| Fleet | Custom | Unlimited |

Yearly billing gives 2 months free.

**Login and sign-up:**
- Login asks for email and password, with show/hide.
- Sign-up asks for marina name, your name, email and password (at least 8 characters).
- The checks are on the form only. Any valid-looking email signs in.
- After signing in, the user goes to the page they originally asked for, or to the Dashboard.

**Route guard (`RequireSession` in `src/App.tsx`):**
- When signed out, `/` shows the landing page, and every other app page redirects to `/login`.
- Sign out is in the user menu at the top right and returns to `/welcome`.

---

## 4. App navigation (six modules)

There is a sidebar with an icon and name for each module. Clicking a module expands its submenu (only one is open at a time) and opens its first page. Badges show counts:
- Review: open member requests plus dock-walk findings (mint badge).
- Tasks due today or overdue.
- Overdue float plans.

| Module | Pages (route) |
|---|---|
| **Dashboard** | `/` |
| **Marina** | Marina Map `/marina/map`, Dock Walks `/marina/dock-walks` (and `/marina/dock-walks/:walkId`), Review `/marina/review`, Float Plans `/marina/float-plans`, Tasks `/marina/tasks`, Docks & Slips `/marina/docks`, Contacts `/marina/contacts` (moved from Members; the old link redirects). The layout editor is full screen at `/marina/map/edit` (the "Edit Map" permission) |
| **Members** | Members `/customers` (slip holders only), Boats `/customers/boats` (member boats only), Leads `/customers/leads`, Member Page `/customers/member-page` (the marina QR code, or look up one member and make their own QR code) |
| **Reservations** | `/reservations` (one page; old Arrivals, Departures and Availability links redirect) |
| **Reports** | `/reports` |
| **Settings** (managers) | Marina `/settings`, Users & Access `/settings/users`, Preferences `/settings/preferences`. Old links (`/settings/layout`, `/settings/docks`, `/settings/members`, `/settings/customer-page`) redirect |

**Top bar:**
- **Global search:** finds slips, boats, customers and reservation codes. You can use the keyboard to move through results.
- **New Reservation** button: shown only inside the Reservations section. On phones it is a round "+".
- **User menu:** links to Users & Access and Marina Settings, plus Sign out.

---

## 5. Features by module

_Naming: the people the marina serves are called **Members** in the app (the Customers module is labelled Members). Members are added with **Add member** on the Members page; boats with **Add boat** on the Boats page or in a member's card. Only slip holders (permanent members) are member records. The New reservation form takes the visitor's and boat's details directly and stores them on the reservation itself (`Reservation.guest`, `Reservation.boatInfo`); it links to an existing member only when the email or phone matches a slip holder, and to their boat when the name matches. Visiting guests never become member or boat records._

**Latest changes (Nov 29):**
- **Review** (`src/pages/Review.tsx`, Marina → Review) replaces Member Reports and the Findings list. One list with pills **All, Member Requests, Findings**. Every item has **Create task** (pre-filled, linked back) or **No action needed** (undo from the toast). "Show handled" reveals handled items with their task status or Restore. "Customer reports" are now called **member requests** everywhere.
- **Confirm before check in and check out.** Check in asks "Check in X? They'll be checked in to slip Y." (or "Check in early?" before the arrival date). Check out asks "Check out X?", explaining an early check-out when the stay isn't over.
- **Temporarily available** is a fourth slip status (amber/yellow). It is automatic when the slip's own boat is out on a float plan (until its back-by date), and staff with Docks & Slips access can set it in Marina → Docks & Slips with an optional "Available until" date (empty = until changed). The map legend filters are Available, Occupied, Temporarily available and Unavailable (the Needs attention filter was removed). The slip chooser in New reservation lists these slips with a small amber "Temporarily available until …" marker so staff use discretion.
- **Dock walks:** the Empty button is now neutral gray (Boat here stays blue), and after each tap the next slip scrolls fully into view just below the sticky header.

### 5.1 Dashboard
- Greeting with the date and marina name, plus a "Start a dock walk" button.
- **Stat tiles** (clickable): occupancy %, arriving today, leaving today, open tasks, and **To review** (member requests and findings).
- **Needs attention:** overdue float plans, arrivals in the next 3 days with no slip, and overdue tasks. Nothing else.
- **Recent activity:** the latest entries from the activity log.

### 5.2 Interactive Marina Map (`src/pages/MarinaMap.tsx`, `src/lib/mapLayout.ts`)

**Style:** matches the inspiration image.
- Light-blue background.
- Each dock has a dark letter badge, a gray T-head and a gray stem.
- Slips are identical rounded tiles on both sides of the stem. Odd numbers are on the left, even on the right.
- The layout comes from the Marina Layout editor (section 5.10): real dock shapes in feet on open water (no shoreline or buildings), slips drawn as long as their max boat length. Docks saved before the editor existed are drawn as straight docks until a manager reshapes them.
- Managers see an **Edit layout** button in the toolbar.

**Slip status colors:**
- Blue: occupied.
- Green: available.
- Red: unavailable.

**Markers:**
- A slip **needs attention** when it has **open tasks** (any task not marked Done). The legend filter "Needs attention" shows those slips, and the slip panel lists the tasks. There is no marker on the tile itself.
- **Manual status:** staff with Docks & Slips access can set a slip to Automatic, Temporarily available, Occupied or Unavailable (with an optional note) in Marina → Docks & Slips. A manual status overrides boats and reservations, and also changes whether the slip is offered for bookings. The slip panel shows it, with an Undo button.
- A dark ring shows the selected slip.

**Interaction:**
- Mouse-wheel or pinch zoom, drag to pan, and +, − and "show all" buttons.
- Dock buttons (All, A to D), or clicking a dock badge, zoom to that dock and dim the others.
- Legend pills with counts act as filters (including "Needs attention").
- Map search for a boat, owner, slip or arriving boat dims everything else. Picking a result zooms to the slip.
- Hovering shows the slip number and boat name. Boat names appear on the tiles when zoomed in.
- Phones held upright open zoomed in on Dock A.
- The URL `?slip=A-01` opens and zooms to that slip, which is how other pages link to the map.

**Slip side panel** (a docked panel on desktop, a bottom sheet on phones):
- **Alerts:**
  - Unavailable, with the reason and a **Make available** button.
- **In this slip:**
  - The boat (link) and owner or guest (link), with Call, Text and Email buttons.
  - For a guest: the stay (link) and **Check out** when the departure is due.
- **Coming up:** upcoming reservations for the slip, with **Check in** when due.
- **Slip details:** max length, max beam, depth, power, water, and type (annual or guest).
- **Needs attention** box at the top (red): one row per open task, showing title, status, due date, assignee and High priority. Clicking a row opens that task. A separate "Member reports" section lists open reports.
- **Notes:** editable; saves when you click away.
- **History:** activity, dock-walk findings, completed tasks and past guest stays.
- **Actions:** Reserve (if empty), Add task, Unavailable (asks for a reason).

### 5.3 Dock Walks (`src/pages/DockWalks.tsx`) — built for phones
- **Overview:**
  - One card per dock showing last walked (when and by whom), findings last time, and status: Due, Walked today or In progress.
  - Each card has a large **Start walk** or **Continue walk** button.
  - An **Findings** button links to the Findings section.
- **During a walk:**
  - A sticky header shows the progress bar and "X of N slips checked", plus a "To do" filter that shows unchecked slips only.
  - Each slip card shows the slip number and the expected boat: the resident boat or checked-in guest, with length, type, and owner or guest-until date. Otherwise it says "Should be empty".
  - Two large color buttons: **Boat here** (blue) and **Empty** (green). The chosen one fills solid and the other fades. The card turns blue or green with a check, or red with a warning when there is a problem.
  - A normal slip takes **one tap**: choosing Boat here assumes the expected boat.
  - After a tap, the page scrolls to the next unchecked slip.
- **Extra fields appear only when relevant:**
  - Boat here with an expected boat: "It's <name>" or "Different boat", which opens a boat-name field.
  - Boat here when no boat is expected: an "unexpected boat" warning and an optional name field.
  - Empty when an annual boat was expected: "<boat> is out".
  - Empty when a checked-in guest was expected: a warning.
- **Flag an issue:** chips for Shore power, Lines, Fenders, Water, Dock damage, Boat condition and Other, plus a note.
- **Saving:** every tap is saved immediately, so a walk survives the phone locking. A walk can be discarded.
- **Finish walk:**
  - Shows a summary of findings and any unchecked slips.
  - "Create tasks for these findings" is on by default and creates one task per slip with an issue, a different boat or an unexpected boat. The task is linked back to the finding. Shore power, dock damage and unexpected boats get High priority. Anything not turned into a task waits in Findings.
- **Walk summary page:** stats, findings (linked to slips), tasks created, and a full slip-by-slip table.

### 5.3a Findings (now part of Review, see "Latest changes" above)
A minimal list of what staff noticed on dock walks: a flagged issue, a different boat, an unexpected boat, or a note.
- **Two tabs:**
  - **To review:** shows a count; the same count appears as the sidebar badge.
  - **History.**
- **Each row:** the slip chip, a one-line summary, then the note and the day.
- **To review actions:**
  - **Dismiss** (can be undone from the toast).
  - **Create task** opens New task pre-filled and links the task back to the finding.
- **History rows:** show "Task to do / in progress / done" (click to open the task), or "Dismissed" with **Restore**.
- **Data:** `WalkEntry` stores `taskId` and `dismissedAt`.

### 5.3b Float Plans (`src/pages/FloatPlans.tsx`)
- **Two tabs:**
  - **Out now:** a count, overdue rows in red with "Overdue X hr".
  - **History.**
- **Each row:** slip, boat, skipper, people aboard, destination, "Back by …", Call, and **Back** (marks them returned).
- **Drawer:** trip details, skipper (customer link), boat link, emergency contact with call buttons, notes, Mark as back, Edit, Delete.
- **New float plan** (staff): pick a boat to fill in the owner, phone and slip, or type a boat that isn't listed.
- Overdue plans show as a red badge in the sidebar and in the Dashboard's "Needs attention".

### 5.3c Customer page and QR codes (`src/pages/public/CustomerPage.tsx`)
- **Public, no login:** `/m/<marina code>`, built for phones with very large buttons. It has two choices:
  - **Report a problem** → Marina → Member Reports.
  - **Going out on the water** (float plan) → Marina → Float Plans.
- **Marina QR code:** Members → Member Page. Download PNG, print a sign, copy or open the link.
- **Personal QR code:** customer drawer → **QR code**. The link adds a secret `?c=` token, so the page greets the person by name and fills in their boat, slip and phone. If they have a float plan out, an **"I'm back with <boat>"** button appears.
- **Security:** customers never get database access. `/api/public` checks the marina code (and the personal token), validates and limits every field, and can only add a report or float plan, or mark that customer's own plan as back. A hidden honeypot field filters bots. Personal tokens are random, 32 hex characters.
- **Database:** `supabase/migrations/0002_customer_page.sql` adds `marinas.public_code` and the `floatPlans` record type.

### 5.4 Tasks
- **Filters:** Open, Assigned to me, Overdue, Unassigned, Done.
- **Table columns:** a round check-off button, the task (with a priority pill and its source, "From a customer report" or "From a dock walk"), location (slip chip, dock or marina), assignee, due pill (red when overdue, amber when due today) and status.
- **New task form:**
  - What needs to be done.
  - Where (marina wide, a whole dock, or a slip).
  - Assign to, Due.
  - Priority: High, Normal or Low, shown as three equal segments.
  - Notes.
- **Task drawer:** status (To do, In progress, Done), assignee, due date, priority, location link, the boat in that slip, notes, and "Created from" links. Delete.
- Completing a task that came from a customer report marks the report Resolved.

### 5.5 Member Requests (listed in Review)
- Problems that boaters report, such as electrical, water, dock repair, security, a neighbor's boat or other.
- **Statuses:** New, then Reviewed, Task created and Resolved.
- **Cards show:** reporter, time, category, the message, a location chip, and **Create task** or **View task**.
- **Log a report:** staff record a phone call or walk-up. When a slip is picked, the reporter fills in automatically from the slip's occupant.
- **Report drawer:** the message, location (slip link with its boat and owner), reporter (customer link and contact buttons), and the linked task.
- **Actions:** Create task (pre-filled with the report text and slip; links both ways and sets the report to "Task created"), Mark reviewed, Resolve or Reopen.

### 5.6 Customers, Boats, Leads, Contacts
- **Customers:**
  - Filters: All, Slip holders, Guests. Search by name, phone, email, boat or slip.
  - Table: customer, contact, boats, slip chips, type.
  - **Add customer.**
  - Drawer: contact details and buttons, boats (with slips), reservations, notes, history. Actions: New reservation, Edit, Add boat.
- **Boats:**
  - Filters: All, In their slip, Visiting, Not at the marina.
  - Table: boat, size (length, beam, draft), owner link, slip chip, power.
  - **Add boat** (choose the owner).
  - Drawer: owner, where it is (home slip or visiting slip), **Assign or change home slip**, specifications, reservations, notes. Actions: New reservation, Edit.
  - Assign home slip only lists empty annual slips that fit the boat.
- **Leads:** styled like the original CRM.
  - Stat tiles: open, overdue follow-ups, follow up today, qualified, won.
  - Status filters: New, Contacted, Qualified, Won, Lost.
  - Table: lead, status, vessel, interest, follow-up pill, owner.
  - Drawer: status pills, follow-up date (red when overdue), owner, contact, notes. Edit, Delete.
  - **Make customer** creates a customer and a boat. Beam and draft are estimated from the length. The lead is set to Won.
- **Contacts:**
  - Vendors, service providers, emergency numbers and authorities.
  - Category filter, cards with Call and Email, add, edit and delete.

### 5.7 Reservations (transient)

_Simplified (Nov 29): a single table with filters **Upcoming, Staying now, Needs a slip, Past, Cancelled, All** (with counts). Columns: Boat (length × beam), Member, Dates ("Today → Dec 1"; "Today" is the only relative word), the arrival time when known, Slip (or Assign slip), and Check in / Check out. The Arrivals, Departures and Availability pages were removed; old links redirect. Status pills, nights and totals are not shown. The New reservation form asks for boat, member and dates (with an optional arrival time), then recommends slips. It lists every other free slip with the reason it may not be ideal, and any free slip can be chosen. The same chooser is used when assigning a slip later. Older details below may describe the previous version._
- **Reservations list:**
  - Filters: Upcoming, Staying now, Needs a slip, Past, Cancelled, All. Plus a text filter.
  - Table: boat and guest, dates and nights (with arrival time), slip chip or **Assign slip**, status, estimated total.
- **New reservation form** (one screen, top to bottom):
  1. **Guest:** search existing customers (by name, phone, email or boat), or **New guest** (first and last name, phone, email).
  2. **Boat:** choose one of the guest's boats, or enter a new boat (name, make, length, beam, draft, power).
  3. **Dates:** arriving, departing, arrival time, and status (Confirmed or Pending).
  4. **Slip:** the top 3 **recommended slips** appear as cards ("Best match" on the first). "See all slips" opens the full picker. A slip can also be assigned later.
  5. **Notes**, and a live estimated total at the bottom: nights × length × rate.
- **Editing ("Change dates"):** the guest and boat stay fixed. Dates, time, slip, status and notes can change.
- **Reservation drawer:**
  - Stay details: arriving, departing, slip, total.
  - Guest and boat links, contact buttons, notes.
  - A warning when no slip is assigned.
  - Actions depend on status: Confirm, Check in (needs a slip), Check out, Change dates, Cancel (asks first).
- **Arrivals:**
  - Grouped by day for 14 days, with a section for late arrivals that were expected earlier.
  - Each row shows time, boat and size, guest and nights, status, slip chip or **Assign slip**, Call, and **Check in**.
  - "Needs a slip" count per day, and a list of boats already arrived today.
- **Departures:** guests staying, grouped by departure day, with an overdue section, **Check out**, and boats already gone today.
- **Availability:**
  - A 14-day grid: one row per slip, one column per day, plus an "Open slips" count per day.
  - Filters: dock, minimum boat length, "Has open days" (on by default).
  - Previous/next week and Today buttons.
  - Cell colors: open (click to book that slip and date), guest staying, confirmed, pending, annual tenant, unavailable.
- **Slip recommendations (`src/lib/recommend.ts`).** A slip is a hard fail when it:
  - is unavailable;
  - is assigned to an annual tenant;
  - is booked for overlapping dates;
  - is shorter than the boat;
  - has beam under the boat's beam + 1 ft;
  - has depth under the boat's draft + 1.5 ft;
  - lacks 100A power when the boat needs it.
- **Scoring** starts at 100, then:
  - minus 1.6 per foot of extra length;
  - minus 0.8 per foot of extra width (beyond the 1 ft clearance);
  - plus 15 for guest-dock slips;
  - minus 12 when the power needs an adapter (30A/50A mismatch).
- Each card explains itself with tags such as "Snug fit", "Guest dock", "50A power" and "x ft under keel". The full picker also lists other slips that fit, and the slips that don't fit with the reason.

### 5.8 Reports
- Stat tiles: occupied today, guest nights this month, guest revenue this month (plus revenue still to come), and average nights per stay.
- Charts:
  - Arrivals over the next 14 days (bar chart).
  - Occupancy by dock.
  - Tasks in the last 30 days: open, completed, average days to complete.
  - Member reports by topic.
- Read-only. No date range picker and no export yet.

### 5.9 Settings
- **Marina:** name, address, office phone and email (save or undo).
- **Docks & Slips** moved to Marina → Docks & Slips (`/marina/docks`, its own page permission): a tab per dock and a table of slips (length, beam, depth, power, live status). Editing a slip changes its status, max length, max beam, water depth, shore power and notes. Use (annual/guest) and water were removed from the app; every slip is treated as annual.
- **Marina layout** has no Settings page any more; the editor opens from **Edit Map** on the Marina Map.
- **Users & Access** (managers only):
  - Staff list: name, email, role, what they can open, active status.
  - Add, edit, deactivate and reactivate (you can't deactivate yourself).
  - Editing a person lets you pick their role and switch modules and pages on or off (see section 8).
- **Preferences:** check-in time, check-out time, guest rate ($ per ft per night), and the dock-walk interval in days (docks show as "Due" after it).

### 5.10 Marina Layout editor (`src/pages/LayoutEditor.tsx`, `src/lib/layout.ts`, `src/lib/layoutPublish.ts`)
Full screen at `/marina/map/edit`, for people with the **Edit Map** permission (managers always; others when a manager turns it on in Users & Access). Old `/settings/layout…` links redirect. Opened from the map's **Edit Map** button and **Draw your docks** on a new marina. It covers only the physical layout; statuses, notes and bookings stay in their usual places.
- **Walkways are free pieces.** Each is a straight segment with two ends and a width. Docks are groups of walkways, so any layout (straight, L, T, U, finger docks, irregular) can be built.
  - **Draw a walkway** (pen tool or W): drag on the water. Starting or ending on another walkway joins it and puts the new walkway in that dock; drawing on open water starts a new dock.
  - **One click selects what you click:** a walkway, a slip, a label, or the whole dock by clicking its letter. Dragging a walkway moves it (pieces branching off follow); with the dock selected, dragging moves the whole dock and the round handle turns it (15° steps), and dragging the letter places the letter. Drag either end of a walkway to stretch and turn it. **+** past every free end continues it: turn left, straight, turn right or T-head (also in the panel, for end 1 or 2).
  - An empty marina opens with the pen ready and a short prompt; drawing on open water starts a new dock.
  - **Connections:** ends snap onto other walkways (their ends or anywhere along them) and a pink ring shows the joint. Moving a walkway brings along the pieces branching off it; a piece joining two walkways stretches. Alt turns snapping off. There is no grid.
  - Arrow keys nudge (Shift for 10 ft), R turns 15°, Delete removes, Esc steps back.
- **Slips** fill both sides of every walkway and skip any spot where another walkway or an earlier slip is in the way. Single slips can be removed (and brought back from their walkway).
- **Locks:** a dock or a single walkway can be locked so it can't be moved or reshaped by accident.
- **Side panel** with breadcrumbs (Marina › Dock › Walkway › Slip):
  - Dock: letter, name, lock, **slip size defaults** (max boat length, max boat beam, water depth). Defaults never override a slip: changing one updates only the slips still on the old default, and says how many kept their own size. A link applies the defaults to every slip.
  - **numbering** (zigzag, down and back, or side by side; first slip on the left or right; prefix, separator, first number, digits), walkway list with order (numbers run in this order), duplicate, delete.
  - Walkway: name, length, width, direction, lock, "number from the other end", slips on each side (count, width and length of each slip, space before the first slip, fill, select all), continue from an end, remove.
  - Number fields change the map as you type; each field edit is one undo step.
  - Slip (or several, with Shift-click): custom name (stays put when numbers around it change), its own slip width (or the walkway's), slip length (max boat length), max boat beam and water depth (each marked Default or Own, with a reset to the default), remove. Power and water live in Docks & Slips.
- **Draft and publish:** changes are a draft kept in this browser until **Publish**. Undo/redo (Ctrl+Z), Preview shows today's statuses on the new shape. Publish lists new, removed and renamed slips, and is blocked while a removed slip still has a boat or an active booking, or two slips would share a name. Publish only writes what the layout owns (dock shapes, and each slip's place, name, length, beam and depth) on top of the live slip records, so power, water, use and status changed meanwhile in Docks & Slips are kept. If someone else publishes while you have a draft, Publish is blocked and offers to start from the current layout. Blockers are checked again at the moment you confirm.
- **Renumbering is safe:** slip ids are the numbers people see. When a slip's number changes, its boat, reservations, tasks, reports, dock-walk entries, float plans and activity move with it in the same change. Open tasks and reports on a removed slip stay on its dock; finished ones keep their history. Dock walks in progress drop the removed slips (unless already checked) and gain new ones. Float plans out on the water lose the removed slip. Customer-page reports take their dock from the slip record, not the slip's label.
- **Side-tie berths:** each side of a walkway holds bow-in slips or side-tie berths (boats alongside, like a fuel or main dock), chosen in the walkway panel.  A berth is as long as its max boat length (plus 4 ft) and reaches out as far as its max beam. Switching keeps every slip and lengthens the walkway if needed.
- **Labels and areas** (T, or the text button): drag a box anywhere and type its text (two lines allowed), pick one of five colours, move it, resize it from the corners, duplicate or remove it. They're stored in the marina settings (`settings.areas`) and published with the layout, and show on the Marina Map and the Settings preview.
- **Lining up and moving slips:** each walkway side lines its slips up from end 1, centred, or to end 2 (new rows are centred, handy for T-heads). Any slip can be dragged (or nudged with arrow keys) along and away from its walkway; "Put it back in line" undoes that. Stored per row as `moves` by index.
- **Slips never vanish:** an existing slip that ends up touching a walkway or another slip stays put and turns red (both slips of an overlap); the publish review lists them as a warning. Only empty new spots are skipped where something is in the way.
- **Dock letters** can be dragged anywhere and turn with the dock; "Put the dock letter back" resets it.
- **Shortcuts** (the keyboard button or ? shows them): Ctrl/⌘ C copy, V paste, X cut, D duplicate (dock, walkway, or a slip's size onto other slips), A select all slips, Z undo, Shift+Z or Y redo; arrows nudge, R turns, Delete removes, Esc steps back. Pasted docks land right of the marina; pasted walkways find free water beside the original.
- **Depth vs draft:** depth is the water at a slip, draft is how deep a boat sits. The recommender needs a boat's draft plus clearance to fit the slip's depth.

---

## 6. How everything connects

All records live in one store and refer to each other by id. Nothing is copied between modules.

```
Dock 1─* Slip 1─0..1 Boat (resident, via Boat.slipId) *─1 Customer (Boat.ownerId)
Slip 1─* Reservation *─1 Boat, *─1 Customer          (Reservation.slipId may be null)
Slip 1─* Task           Task *─0..1 CustomerReport (Task.reportId ⇄ CustomerReport.taskId)
Task *─0..1 DockWalk (Task.walkId)      Task *─0..1 Staff (assigneeId)
Dock 1─* DockWalk 1─* WalkEntry (per slip, expectedBoatId → Boat)
CustomerReport *─0..1 Customer, *─0..1 Slip
Lead *─0..1 Staff (ownerId)  → "Make customer" creates Customer + Boat
ActivityItem → optional slipId / customerId / boatId / reservationId (feeds History panels)
```

**Derived values (`src/data/selectors.ts`):**
- **Who is in a slip:** a checked-in guest comes first; otherwise the resident boat.
- **Slip status:**
  - Unavailable when the slip has a maintenance reason.
  - Otherwise Occupied when someone is in it.
  - Otherwise Available.
- **Slip free for dates:** not unavailable, no resident boat, and no overlapping Pending, Confirmed or Checked-in reservation. Date ranges are half-open (arrival to departure).

**Navigation between records:**
- Any slip chip, boat, customer, reservation, task or report link opens a **drawer**.
- Links inside a drawer stack, with a Back arrow.
- A slip drawer has a "Show on map" button.
- Global search reaches slips (on the map), boats, customers and reservations.

**Automatic links:**
- Check-in and check-out update the reservation and write to the activity log.
- Assigning a slip logs it on the slip, boat and customer.
- Dock-walk findings become tasks linked to the walk and slip.
- A report becomes a task, and completing the task resolves the report.
- Converting a lead creates a customer and a boat.
- Every important action writes an ActivityItem, which appears in History timelines and the Dashboard.

---

## 7. Data model (TypeScript types in `src/data/types.ts`)

All ids are strings. Dates are ISO `YYYY-MM-DD`; timestamps are full ISO strings.

| Entity | Fields |
|---|---|
| **MarinaSettings** | name, address, phone, email, checkInTime, checkOutTime, transientRate ($/ft/night), walkReminderDays |
| **Dock** | id ("A"), name, description, defaults? (length, beam, depth used for new slips and slips left on default), layout? (version 2: label? {x, y}, walkways[] {id, name?, x1, y1, x2, y2, width, locked?}, rows[] {walkwayId, side, startGap, endGap, slipWidth, widths? (per-slip widths by index), fill, count, hidden?}, numbering {scheme, prefix, separator, start, digits, startSide}, rows may set sideTie (port/starboard), locked?, shape) |
| **Walkway** | id, parentId?, at (ft along parent, or "end"), turn (°), centered? (T-heads), length, width (ft) |
| **SlipRow** | id, walkwayId, side, startGap, endGap, slipWidth, slipLength, fill, count |
| **Slip** | id ("A-01"), dockId, number, side (left/right), length, width (max beam), depth, power[] (30A/50A/100A), water, type (annual/transient), maintenance? (reason when unavailable), notes, rowId? + index? (its place in the layout), name? (custom label) |
| **Customer** | id, firstName, lastName, phone, email, city, kind (tenant/transient), since, notes |
| **Boat** | id, name, make, type (Sail/Power/Catamaran/Trawler), year, length, beam, draft, power, registration, ownerId → Customer, slipId → Slip (home slip, null if none), notes |
| **Reservation** | id, code ("GT-1040"), customerId, boatId, slipId (nullable), arrival, departure, eta ("14:00"), status (Pending/Confirmed/Checked in/Checked out/Cancelled), rate, notes, createdAt |
| **Task** | id, title, details, slipId?, dockId?, assigneeId? → Staff, due?, priority (High/Normal/Low), status (To do/In progress/Done), reportId?, walkId?, createdAt, completedAt? |
| **CustomerReport** | id, customerId?, reporterName, slipId?, dockId?, category (Electrical/Water/Dock repair/Security/Neighbor boat/Other), message, status (New/Reviewed/Task created/Resolved), taskId?, createdAt |
| **DockWalk** | id, dockId, staffId, startedAt, completedAt? (null while in progress), entries[] |
| **WalkEntry** | slipId, occupancy (occupied/vacant/null), match (expected/different/null), otherBoat, issues[] (Shore power/Lines/Fenders/Water/Dock damage/Boat condition/Other), note, expectedBoatId |
| **Lead** | id, name, phone, email, boat, boatLength, interest (Annual slip/Seasonal slip/Transient/Winter storage), status (New/Contacted/Qualified/Won/Lost), followUp?, ownerId? → Staff, notes, createdAt |
| **Contact** | id, name, company, role, category (Vendor/Service/Emergency/Authority), phone, email, notes |
| **Staff** | id, name, role (Manager/Dockhand/Office/Maintenance), email, phone, allowed? (list of page paths; missing = role defaults), active |
| **ActivityItem** | id, at, staffId, text, slipId?, customerId?, boatId?, reservationId? |
| **State** | all of the above collections + settings + currentUserId |
| **Session** (auth) | email, name?, marina?, at |

**Suggested database mapping** (for example Postgres or Supabase, which the original CRM used):
- One table per entity, with the same field names in snake_case.
- `slip.power` becomes a text array or a join table.
- `dock_walk_entries` becomes its own table (walk_id, slip_id, …).
- Add `marina_id` to every table so one account can hold several marinas (needed for the Fleet plan).
- Add a `users` table linked to auth, which replaces Staff and the local session.

---

## 7a. Backend (Supabase), invitations and deployment

Set-up steps are in `SETUP.md`. The schema is in `supabase/migrations/0001_marina_command.sql`.

**Tables**
- `marinas`: id, name, settings (jsonb).
- `profiles`: one per user, created automatically on sign-up.
- `memberships`: marina_id, user_id, role, allowed pages, active.
- `invitations`: email, role, allowed, token, expires in 14 days, accepted_at.
- `records`: marina_id, kind, id, data (jsonb), updated_at, updated_by. Every operational item (dock, slip, customer, boat, reservation, task, report, dock walk, lead, contact, activity) is one row, stored in the same shape as the TypeScript types.

**Security (row-level security)**
- Active members can read and write only their own marina's rows.
- Only managers can edit the marina, change staff, or see and cancel invitations.
- A trigger keeps at least one manager per marina.
- `create_marina()` makes the caller the first manager.

**Sync**
- The store keeps working in memory.
- Changes are diffed and saved to Supabase about 0.35 s after they happen.
- Other staff's changes arrive live through Supabase Realtime.

**Server functions (`/api`, Vercel)**
- `invite`: managers only. Creates or refreshes an invitation and sends the Resend email.
- `invitation`: details for the join page.
- `accept-invite`: creates the account (already confirmed) or adds an existing account, then creates the membership.

**Flows**
- **Get started:** creates the account, then the marina, with the user as Manager. If email confirmation is on, the marina is created at first login.
- **Invite:** Settings → Users & Access → Invite someone → email → `/join` → set a password → in the marina.
- Users can belong to several marinas and switch in the user menu.
- A new marina starts empty with a "Welcome" card. **Settings → Docks & Slips → Add a dock** creates a dock with N identical slips.

**Deployment:** GitHub → Vercel (Vite framework). `vercel.json` sends every non-`/api` path to the app. The environment variables are listed in `.env.example`.

## 8. User roles and permissions

All the rules live in `src/lib/access.ts`.

- **Roles:** Manager, Office, Dockhand, Maintenance.
- **Per-user page access:**
  - Each staff member has an `allowed` list of pages (for example `/marina/tasks`). When it is missing, the role's defaults apply.
  - Dashboard is always available.
  - Role defaults:
    - Manager and Office: everything.
    - Dockhand: all of Marina, plus Customers/Boats/Contacts and all of Reservations.
    - Maintenance: Map, Dock Walks, Findings, Tasks, Member Reports and Contacts.
- **Settings:** managers only. This includes the Users & Access page, where a manager edits each person. There, each module has a switch and each of its pages has an on/off pill. Choosing a role resets the switches to that role's defaults. Managers can't change their own role.
- **Enforced in the app:**
  - The sidebar shows only allowed modules and pages.
  - Opening a page you can't access sends you to the Dashboard.
  - The Dashboard hides tiles, cards and "Needs attention" items for pages you can't open.
  - The user menu hides Settings links for non-managers.
- **Not yet enforced:**
  - Record drawers opened from global search or links (for example a customer card opened from the map) still show to everyone.
  - There is no server-side check, since there is no backend yet.
- **Current user:** the signed-in Supabase user (`currentUserId` = auth user id). In demo mode, staff member `st1`.
- **In the database:** Settings, staff and invitations are enforced by row-level security. Page-level access is enforced in the app; any active member can technically read or write their marina's records through the API.

## 9. Code map

```
src/
  App.tsx                 routes + RequireSession guard
  main.tsx                fonts + styles + app mount
  styles.css              design system and all app styles
  data/
    types.ts              data model
    seed.ts               Golden Tide Marina sample data (relative to today)
    store.tsx             StoreProvider: state, persistence, actions (add/update/remove,
                          checkIn/checkOut/assignSlip, createTask, dock-walk actions,
                          activity log), drawer stack, toasts
    selectors.ts          derived status, occupants, availability, money format
  lib/
    auth.ts               local session (sign in/out, useSession)
    date.ts               local-date helpers and formatting
    recommend.ts          slip compatibility + ranking
    layout.ts             dock geometry in feet, templates, conversion of older docks
    layoutPublish.ts      publish plan: new/removed/renumbered slips, moving references
    mapLayout.ts          layout.ts scaled for the Marina Map
  components/
    Layout.tsx            sidebar, top bar, global modals (reservation/task), toasts
    GlobalSearch.tsx      top-bar search
    EntityDrawer.tsx      stacked record drawer
    details/SlipDetails.tsx, details/Records.tsx, details/common.tsx
    ReservationForm.tsx   new/edit reservation with recommendations
    SlipPicker.tsx        full slip chooser
    TaskForm.tsx, EditModal.tsx (generic form modal), ui.tsx (pills, modal, fields…)
  pages/
    Dashboard, MarinaMap, DockWalks, MarinaWork (Tasks + Member Reports),
    People (Customers, Boats, Leads, Contacts), Reservations (list, Arrivals,
    Departures, Availability), Reports, Settings, LayoutEditor
    public/Landing.tsx, public/Login.tsx, public/public.css
```

---

## 10. Implementation status

**Working end to end** (on sample data, in one browser):
- All six modules and every submenu page listed above.
- The public site, login, sign-up and sign-out.
- Connected drawers and global search.
- Every create, edit, status-change and delete action described above.
- Slip recommendations, dock walks with automatic tasks, and the activity log.
- Responsive layout for desktop, tablet and phone.

**Not built yet or incomplete:**
1. **The Supabase backend is built but not yet connected to a live project.** It needs the keys in `SETUP.md`. The schema and row-level security were tested on a local Postgres. The live flows (sign-up, invitations, real-time sync) still need end-to-end testing on the real project.
2. **Data is stored as JSON records per marina** rather than one table per entity. This keeps sync simple. If heavy reporting is needed later, it can move to typed tables.
3. **Page-level permissions are enforced in the app only.** Marina isolation, settings and staff management are enforced in the database.
3a. **There is no offline queue.** A change made while offline shows a "Couldn't save" message and is not retried.
4. **Billing and contracts are not built:**
   - No annual or seasonal slip contracts, invoices, payments or deposits.
   - Totals are estimates (nights × length × one guest rate).
   - Pricing plans and the free trial exist only on the website.
5. **No messaging.** There are no confirmation emails or texts and no reminders. Call, Text and Email buttons open the device's own apps.
6. **No import or export**, although the website mentions spreadsheet import and report exports.
7. **Docks:**
   - The layout editor handles dock shapes, adding, renaming and deleting docks, and adding or removing slips.
   - Not yet: side-tie berths (boats lying along a walkway), moorings, landmarks (fuel dock, office), tracing over an aerial photo, warnings when docks overlap, and drafts shared between devices.
   - Dock walks still list slips by number rather than by walking route.
8. **No deleting customers or boats.** Leads, tasks and contacts can be deleted.
9. **Dock walk results don't update other records.** For example, finding a different boat doesn't reassign the slip; it only creates a task.
10. **Single marina only**, although the Fleet plan promises several marinas.
11. **Reports are basic:** fixed time ranges and no export.
12. **No customer-facing portal.** Member reports are logged by staff.
13. **No automated tests.** The local git repository has no commits yet.
14. **Content to confirm:** the website copy and plan prices were written by Claude and should be reviewed by the owner.

**Recently resolved:** "Needs attention" used to also come from dock walks and new reports, with no way to clear it from the slip. It is now driven only by open tasks, and the slip sidebar links to each one.

**Known minor issues:**
- Status timing uses the device's local time zone.
- The map's "show all" view leaves empty space on very wide or very tall screens.
- On narrow phones, small slip tiles show only the slip number; boat names appear when you zoom in or hover.

---

## 11. Suggested next steps
1. Add a backend (for example Supabase: auth, Postgres, row-level security per marina) and move the store's actions to API calls.
2. Add real sign-up, which creates the marina and its first admin, plus staff invitations.
3. Tie page access to the signed-in user, and enforce it on the server.
4. Add annual and seasonal contracts, invoicing and payments.
5. Add reservation confirmations and reminders by email or text.
6. Layout editor phase 3: side-tie berths, moorings, landmarks and tracing over an aerial photo.
7. Add CSV import and export for customers, boats and reports.
8. Initialize git, push to `sealaifarm/marina-command`, and add basic tests for recommendations and availability.
