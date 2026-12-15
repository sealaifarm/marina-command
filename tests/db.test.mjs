// Database rules, tested on a real Postgres (PGlite) with a stand-in for Supabase's auth and storage.
// Run: npm run test:db
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { ALL_PAGES, ROLE_DEFAULTS } from "../src/lib/access.ts";

const SUPABASE_STANDIN = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create publication supabase_realtime;
`;

const U = {
  manager: "00000000-0000-0000-0000-00000000000a",
  dockhand: "00000000-0000-0000-0000-00000000000b",
  maint: "00000000-0000-0000-0000-00000000000c",
  limited: "00000000-0000-0000-0000-00000000000d",
  member: "00000000-0000-0000-0000-00000000000e",
  member2: "00000000-0000-0000-0000-00000000000f",
  stranger: "00000000-0000-0000-0000-000000000010",
  claimer: "00000000-0000-0000-0000-000000000011",
  unconfirmed: "00000000-0000-0000-0000-000000000012",
};
const M = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

let db;

async function as(user, fn) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user ?? ""}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
const q = (sql, params) => db.query(sql, params);
const rec = (kind, id, data, marina = M) => q(`insert into records (marina_id, kind, id, data) values ($1, $2, $3, $4)`, [marina, kind, id, JSON.stringify({ id, ...data })]);
async function fails(p, re) {
  await assert.rejects(p, re ?? /row-level security|access|not a member|permission/i);
}

test.before(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_STANDIN);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  await db.exec(`
    grant usage on schema public, auth, storage to authenticated, anon;
    grant all on all tables in schema public to authenticated;
    grant all on storage.objects to authenticated;
    grant select on auth.users to authenticated;
  `);
  for (const [k, id] of Object.entries(U)) {
    await q(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)`, [id, `${k}@example.com`, k === "unconfirmed" ? null : new Date().toISOString()]);
  }
  await q(`insert into profiles (id, email) select id, email from auth.users on conflict do nothing`);
  await q(`insert into marinas (id, name, settings) values ($1, 'Test Marina', '{}'), ($2, 'Other Marina', '{}')`, [M, OTHER]);
  await q(`insert into memberships (marina_id, user_id, role, allowed) values
    ($1, $2, 'Manager', null), ($1, $3, 'Dockhand', null), ($1, $4, 'Maintenance', null), ($1, $5, 'Office', '{/marina/map}')`,
    [M, U.manager, U.dockhand, U.maint, U.limited]);
  await rec("customers", "c1", { firstName: "Ada", lastName: "Okafor", email: "ada@example.com", phone: "1", kind: "tenant", notes: "STAFF ONLY NOTE", portalToken: "secret" });
  await rec("customers", "c2", { firstName: "Ben", lastName: "Neighbor", email: "ben@example.com", phone: "2", kind: "tenant", notes: "" });
  await rec("customers", "c3", { firstName: "Cal", lastName: "Claimer", email: "claimer@example.com", phone: "3", kind: "tenant", notes: "" });
  await rec("customers", "c4", { firstName: "Una", lastName: "Confirmed", email: "unconfirmed@example.com", phone: "4", kind: "tenant", notes: "" });
  await rec("boats", "b1", { name: "Osprey", ownerId: "c1", slipId: "A-01", length: 40 });
  await rec("boats", "b2", { name: "Neighbor Boat", ownerId: "c2", slipId: "A-02", length: 30 });
  await rec("slips", "A-01", { dockId: "A", length: 45, notes: "INTERNAL" });
  await rec("slips", "A-02", { dockId: "A", length: 35 });
  await rec("docks", "A", { name: "Dock A" });
  await rec("leads", "l1", { name: "Lead" });
  await rec("workOrders", "wo1", {
    number: "WO-1001", title: "Bottom paint", customerId: "c1", stage: "Requested", checklist: [{ id: "x", text: "Sand", done: true }, { id: "y", text: "Paint", done: false }],
    time: [{ id: "t", staffId: U.maint, hours: 3 }], notes: "INTERNAL WO NOTE", quote: { total: 900 }, approval: { state: "waiting" },
    updates: [{ id: "u1", at: "2026-01-01", text: "Shared update", shared: true }, { id: "u2", at: "2026-01-02", text: "Private staff note", shared: false }],
    createdAt: "2026-01-01",
  });
  await rec("workOrders", "wo2", { number: "WO-1002", title: "Someone else's", customerId: "c2", stage: "Requested", updates: [], createdAt: "2026-01-01" });
  await q(`insert into member_accounts (marina_id, customer_id, user_id) values ($1, 'c1', $2), ($1, 'c2', $3)`, [M, U.member, U.member2]);
});

test("the database and the app agree on pages and role defaults", async () => {
  const all = (await q(`select all_pages() as p`)).rows[0].p;
  assert.deepEqual([...all].sort(), [...ALL_PAGES].sort());
  for (const role of Object.keys(ROLE_DEFAULTS)) {
    const p = (await q(`select role_default_pages($1) as p`, [role])).rows[0].p;
    assert.deepEqual([...p].sort(), [...ROLE_DEFAULTS[role]].sort(), role);
  }
});

test("staff only write what their pages allow", async () => {
  // a dockhand can't touch leads or delete docks
  await as(U.dockhand, async () => {
    assert.equal((await q(`select count(*)::int n from records where kind = 'leads'`)).rows[0].n, 0, "dockhand can't read leads");
    await fails(q(`insert into records (marina_id, kind, id, data) values ($1, 'leads', 'l2', '{}')`, [M]));
    const del = await q(`delete from records where marina_id = $1 and kind = 'docks' returning id`, [M]);
    assert.equal(del.rows.length, 0, "dockhand can't delete docks");
    await fails(q(`insert into records (marina_id, kind, id, data) values ($1, 'docks', 'Z', '{}')`, [M]));
    // but can check people in and log a task
    await q(`insert into records (marina_id, kind, id, data) values ($1, 'tasks', 't1', '{"id":"t1"}')`, [M]);
    await q(`insert into records (marina_id, kind, id, data) values ($1, 'activity', 'a1', '{"id":"a1"}')`, [M]);
  });
  // someone with only the map can report an issue and mark a slip, but not edit members
  await as(U.limited, async () => {
    await q(`insert into records (marina_id, kind, id, data) values ($1, 'reports', 'r1', '{"id":"r1"}')`, [M]);
    const up = await q(`update records set data = data || '{"statusOverride":"temp"}' where marina_id = $1 and kind = 'slips' and id = 'A-02' returning id`, [M]);
    assert.equal(up.rows.length, 1);
    const cu = await q(`update records set data = data || '{"notes":"x"}' where marina_id = $1 and kind = 'customers' returning id`, [M]);
    assert.equal(cu.rows.length, 0);
    await fails(q(`insert into records (marina_id, kind, id, data) values ($1, 'customers', 'c9', '{}')`, [M]));
    // upsert onto an existing row they can't change fails loudly, not silently
    await fails(q(`insert into records (marina_id, kind, id, data) values ($1, 'customers', 'c1', '{}') on conflict (marina_id, kind, id) do update set data = excluded.data`, [M]));
    // activity can be added, not rewritten
    const a = await q(`update records set data = '{}' where marina_id = $1 and kind = 'activity' returning id`, [M]);
    assert.equal(a.rows.length, 0);
  });
  // a manager can do anything at their marina, and nothing at another
  await as(U.manager, async () => {
    await q(`insert into records (marina_id, kind, id, data) values ($1, 'leads', 'l3', '{"id":"l3"}')`, [M]);
    await fails(q(`insert into records (marina_id, kind, id, data) values ($1, 'leads', 'l3', '{}')`, [OTHER]));
    assert.equal((await q(`select count(*)::int n from records where marina_id = $1`, [OTHER])).rows[0].n, 0);
  });
});

test("staff only read the modules they have", async () => {
  await rec("documents", "d-read", { customerId: "c4", kind: "Insurance", status: "Approved" });
  await rec("contacts", "k1", { name: "Harbor master" });
  const n = (kind) => q(`select count(*)::int n from records where kind = $1`, [kind]).then((r) => r.rows[0].n);
  // someone with only the map still sees the marina (slips, boats, members' names) but no service, documents or contacts
  await as(U.limited, async () => {
    assert.ok((await n("slips")) > 0);
    assert.ok((await n("customers")) > 0);
    assert.equal(await n("workOrders"), 0);
    assert.equal(await n("documents"), 0);
    assert.equal(await n("contacts"), 0);
  });
  // maintenance works in service, not in members' documents
  await as(U.maint, async () => {
    assert.ok((await n("workOrders")) > 0);
    assert.equal(await n("documents"), 0);
  });
  await as(U.dockhand, async () => assert.equal(await n("documents"), 1));
});

test("map text boxes save for people with Edit Map, not others", async () => {
  await q(`update memberships set allowed = '{/marina/map,/marina/map/edit}' where user_id = $1`, [U.limited]);
  await as(U.limited, () => q(`select save_map_areas($1, '[{"id":"x","text":"Fuel"}]'::jsonb)`, [M]));
  assert.equal((await q(`select settings->'areas'->0->>'text' t from marinas where id = $1`, [M])).rows[0].t, "Fuel");
  await as(U.dockhand, () => fails(q(`select save_map_areas($1, '[]'::jsonb)`, [M]), /access to edit the map/));
  await q(`update memberships set allowed = '{/marina/map}' where user_id = $1`, [U.limited]);
});

test("members can't read the records table at all", async () => {
  await as(U.member, async () => {
    assert.equal((await q(`select count(*)::int n from records`)).rows[0].n, 0);
    await fails(q(`insert into records (marina_id, kind, id, data) values ($1, 'reports', 'rx', '{}')`, [M]));
    assert.equal((await q(`select count(*)::int n from marinas`)).rows[0].n, 0);
  });
});

test("the member portal shows only the member's own, member-safe data", async () => {
  const p = await as(U.member, async () => (await q(`select member_portal($1) p`, [M])).rows[0].p);
  assert.equal(p.me.firstName, "Ada");
  assert.equal(p.marina.name, "Test Marina");
  assert.deepEqual(p.boats.map((b) => b.name), ["Osprey"]);
  assert.deepEqual(p.slips.map((s) => s.id), ["A-01"]);
  assert.equal(p.slips[0].dockName, "Dock A");
  assert.deepEqual(p.workOrders.map((w) => w.number), ["WO-1001"]);
  assert.deepEqual(p.workOrders[0].updates.map((u) => u.text), ["Shared update"]);
  assert.equal(p.workOrders[0].checklistDone, 1);
  assert.equal(p.workOrders[0].checklistTotal, 2);
  const json = JSON.stringify(p);
  for (const secret of ["STAFF ONLY NOTE", "secret", "INTERNAL", "Private staff note", "Neighbor Boat", "Someone else"]) {
    assert.ok(!json.includes(secret), `portal leaks "${secret}"`);
  }
  await as(U.stranger, () => fails(q(`select member_portal($1)`, [M]), /not a member/));
  await as(U.member, () => fails(q(`select member_portal($1)`, [OTHER]), /not a member/));
});

test("members act only on their own records", async () => {
  await as(U.member, async () => {
    await q(`select member_update_profile($1, '555-1212', 'Annapolis', 'Sam', '555-0000', false)`, [M]);
    const id = (await q(`select member_report($1, 'Electrical', 'No power', 'A-01', null) id`, [M])).rows[0].id;
    assert.ok(id.startsWith("rp"));
    const wo = (await q(`select member_request_service($1, 'Wax the hull', 'Before May', 'b2', null) id`, [M])).rows[0].id;
    await q(`select member_respond_estimate($1, 'wo1', true, 'Go ahead')`, [M]);
    await fails(q(`select member_respond_estimate($1, 'wo2', true, '')`, [M]), /couldn't find/);
    const doc = (await q(`select member_add_document($1, $2::jsonb) id`, [M, JSON.stringify({ kind: "Insurance", path: `${M}/members/c1/policy.pdf`, fileName: "policy.pdf", expiresOn: "2027-05-01", liability: "500000" })])).rows[0].id;
    await fails(q(`select member_add_document($1, $2::jsonb)`, [M, JSON.stringify({ kind: "Insurance", path: `${M}/members/c2/x.pdf` })]), /upload the file again/);
    const plan = (await q(`select member_float_plan($1, $2::jsonb) id`, [M, JSON.stringify({ boatId: "b1", destination: "Bay", departAt: "2026-06-01T10:00:00Z", returnBy: "2026-06-01T18:00:00Z" })])).rows[0].id;
    await fails(q(`select member_float_plan($1, $2::jsonb)`, [M, JSON.stringify({ boatId: "b2", destination: "Bay", departAt: "2026-06-01T10:00:00Z", returnBy: "2026-06-01T18:00:00Z" })]), /choose your boat/);
    await q(`select member_back($1, $2)`, [M, plan]);
    const p = (await q(`select member_portal($1) p`, [M])).rows[0].p;
    assert.equal(p.me.phone, "555-1212");
    assert.equal(p.me.notifyEmail, false);
    assert.equal(p.requests[0].message, "No power");
    const mine = p.workOrders.find((w) => w.id === wo);
    assert.equal(mine.boatId, null, "can't request work on someone else's boat");
    assert.equal(p.workOrders.find((w) => w.id === "wo1").stage, "Approved");
    assert.equal(p.documents[0].id, doc);
    assert.equal(p.documents[0].status, "Pending review");
    assert.equal(p.floatPlans.length, 0);
    await q(`select member_remove_document($1, $2)`, [M, doc]);
  });
  const c1 = (await q(`select data from records where kind = 'customers' and id = 'c1'`)).rows[0].data;
  assert.equal(c1.notes, "STAFF ONLY NOTE", "profile update keeps staff fields");
  assert.equal(c1.firstName, "Ada", "members can't rename themselves");
});

test("work order numbers keep counting up", async () => {
  const nums = (await q(`select data->>'number' n from records where kind = 'workOrders' order by 1`)).rows.map((r) => r.n);
  assert.ok(nums.includes("WO-1003"), nums.join(","));
});

test("members sign up with a confirmed, matching email", async () => {
  assert.equal(await as(U.claimer, async () => (await q(`select claim_memberships() n`)).rows[0].n), 1);
  assert.equal(await as(U.claimer, async () => (await q(`select claim_memberships() n`)).rows[0].n), 0, "claiming twice links nothing new");
  await as(U.unconfirmed, () => fails(q(`select claim_memberships()`), /confirm your email/));
  await as(U.stranger, async () => assert.equal((await q(`select claim_memberships() n`)).rows[0].n, 0));
  const mine = await as(U.claimer, async () => (await q(`select * from my_member_marinas()`)).rows);
  assert.deepEqual(mine.map((r) => r.customer_id), ["c3"]);
  await q(`update marinas set settings = settings || '{"memberSelfSignup": false}' where id = $1`, [M]);
  await rec("customers", "c5", { firstName: "Late", lastName: "Comer", email: "stranger@example.com", kind: "tenant" });
  await as(U.stranger, async () => assert.equal((await q(`select claim_memberships() n`)).rows[0].n, 0, "self sign-up turned off"));
});

test("staff invite members; others can't", async () => {
  await as(U.dockhand, () => fails(q(`select * from create_member_invite($1, 'c2')`, [M]), /already has a login/));
  const inv = await as(U.dockhand, async () => (await q(`select * from create_member_invite($1, 'c4')`, [M])).rows[0]);
  assert.equal(inv.email, "unconfirmed@example.com");
  assert.equal(inv.token.length, 48);
  await as(U.maint, () => fails(q(`select * from create_member_invite($1, 'c4')`, [M]), /access to invite/));
  await as(U.member, () => fails(q(`select * from create_member_invite($1, 'c4')`, [M]), /access to invite/));
});

test("files: members use their own folder, staff the marina's", async () => {
  const put = (name) => q(`insert into storage.objects (bucket_id, name) values ('marina-files', $1)`, [name]);
  await as(U.member, async () => {
    await put(`${M}/members/c1/policy.pdf`);
    await fails(put(`${M}/members/c2/sneaky.pdf`));
    await fails(put(`${M}/staff/x.pdf`));
  });
  await as(U.member2, async () => {
    assert.equal((await q(`select count(*)::int n from storage.objects where name like $1`, [`${M}/members/c1/%`])).rows[0].n, 0);
  });
  await as(U.dockhand, async () => {
    await put(`${M}/staff/photo.jpg`);
    assert.ok((await q(`select count(*)::int n from storage.objects`)).rows[0].n >= 2);
    await fails(put(`${OTHER}/staff/photo.jpg`));
  });
});

test("dry stack: members ask for launches on their own rack boats; staff with the module run them", async () => {
  await rec("boats", "ds1", { name: "Reel Therapy", ownerId: "c1", slipId: null, dryStack: true, rackSpot: "R1-02" });
  await rec("boats", "ds2", { name: "Not Mine", ownerId: "c2", slipId: null, dryStack: true, rackSpot: "R1-03" });
  const day = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  let id;
  await as(U.member, async () => {
    id = (await q(`select member_request_launch($1, 'ds1', $2, '08:30', '14:00', 'Ice please') id`, [M, day])).rows[0].id;
    await fails(q(`select member_request_launch($1, 'ds1', $2, '09:00', null, '')`, [M, day]), /already has a launch/);
    await fails(q(`select member_request_launch($1, 'ds2', $2, '09:00', null, '')`, [M, day]), /isn't in the dry stack/);
    await fails(q(`select member_request_launch($1, 'b1', $2, '09:00', null, '')`, [M, day]), /isn't in the dry stack/);
    const p = (await q(`select member_dry_stack($1) p`, [M])).rows[0].p;
    assert.deepEqual(p.boats.map((b) => b.id), ["ds1"]);
    assert.equal(p.launches[0].status, "Scheduled");
    await fails(q(`select member_heading_back($1, $2)`, [M, id]), /isn't out/);
  });
  await as(U.member2, () => fails(q(`select member_cancel_launch($1, $2)`, [M, id]), /can't be cancelled/));
  // the dockhand launches it; maintenance (no dry stack) can't even see it
  await as(U.dockhand, async () => {
    const up = await q(`update records set data = data || '{"status":"In water"}' where marina_id = $1 and kind = 'launches' and id = $2 returning id`, [M, id]);
    assert.equal(up.rows.length, 1);
    const spot = await q(`update records set data = data || '{"rackSpot":"R3-01"}' where marina_id = $1 and kind = 'boats' and id = 'ds1' returning id`, [M]);
    assert.equal(spot.rows.length, 1);
  });
  await as(U.maint, async () => {
    assert.equal((await q(`select count(*)::int n from records where kind = 'launches'`)).rows[0].n, 0);
  });
  await as(U.member, async () => {
    await q(`select member_heading_back($1, $2)`, [M, id]);
    await fails(q(`select member_cancel_launch($1, $2)`, [M, id]), /can't be cancelled/);
  });
});
