-- Marina Command 0003: member accounts, page access enforced by the database,
-- documents, work orders and file storage.
-- Paste the whole file into the Supabase SQL editor and run it after 0001 and 0002. Safe to run again.
--
-- What changes:
--  * Staff can only write the kinds of records their pages allow (it used to be checked in the app only).
--  * Members (slip holders) can have their own login. They never read the records table directly:
--    everything they see comes from member_portal(), which returns only their own, member-safe fields,
--    and everything they do goes through the member_* functions below.
--  * New record kinds: documents and workOrders.
--  * A private storage bucket for member documents and issue photos.

-- ---------------------------------------------------------------------------
-- New record kinds
-- ---------------------------------------------------------------------------
alter table public.records drop constraint if exists records_kind_check;
alter table public.records add constraint records_kind_check check (kind in (
  'docks', 'slips', 'customers', 'boats', 'reservations', 'tasks', 'reports', 'walks', 'leads', 'contacts',
  'activity', 'floatPlans', 'documents', 'workOrders'
));
create index if not exists records_customer_idx on public.records (marina_id, kind, (data ->> 'customerId'));
create index if not exists records_owner_idx on public.records (marina_id, kind, (data ->> 'ownerId'));

-- ---------------------------------------------------------------------------
-- Page access (keep in step with src/lib/access.ts; tests/access.test.mjs checks it)
-- ---------------------------------------------------------------------------
create or replace function public.all_pages()
returns text[] language sql immutable as $$
  select array[
    '/marina/map', '/marina/map/edit', '/marina/dock-walks', '/marina/float-plans', '/marina/tasks', '/marina/review',
    '/marina/docks', '/marina/contacts',
    '/customers', '/customers/boats', '/customers/documents', '/customers/leads', '/customers/member-page',
    '/service', '/service/hours',
    '/reservations',
    '/reports'
  ];
$$;

create or replace function public.role_default_pages(r text)
returns text[] language sql immutable as $$
  select case r
    when 'Manager' then all_pages()
    when 'Office' then array_remove(all_pages(), '/marina/map/edit')
    when 'Dockhand' then array[
      '/marina/map', '/marina/dock-walks', '/marina/float-plans', '/marina/tasks', '/marina/review',
      '/marina/contacts', '/customers', '/customers/boats', '/service', '/reservations']
    when 'Maintenance' then array[
      '/marina/map', '/marina/dock-walks', '/marina/float-plans', '/marina/tasks', '/marina/review',
      '/marina/contacts', '/service', '/service/hours']
    else array[]::text[]
  end;
$$;

-- Pages the signed-in person can open at marina m (null when they don't work there).
create or replace function public.staff_pages(m uuid)
returns text[] language sql stable security definer set search_path = public as $$
  select case when ms.role = 'Manager' then all_pages() else (
    select coalesce(array_agg(case p
      when '/marina/customer-reports' then '/marina/review'
      when '/customers/contacts' then '/marina/contacts'
      else p end), array[]::text[])
    from unnest(coalesce(ms.allowed, role_default_pages(ms.role))) p
  ) end
  from memberships ms
  where ms.marina_id = m and ms.user_id = auth.uid() and ms.active;
$$;

create or replace function public.staff_has_any(m uuid, pages text[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(staff_pages(m) && pages, false);
$$;

-- Can the signed-in staff member insert, update or delete records of this kind?
-- Some pages change records they don't own: finishing a task resolves its member request,
-- publishing the map moves boats, reservations and tasks to renamed slips, and so on.
create or replace function public.staff_can_write(m uuid, k text, op text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_manager(m) or (is_member(m) and case k
    when 'docks' then staff_has_any(m, '{/marina/map/edit,/marina/docks}')
    when 'slips' then staff_has_any(m, '{/marina/map/edit,/marina/docks}')
      or (op = 'update' and staff_has_any(m, '{/marina/map}'))
    when 'customers' then staff_has_any(m, '{/customers}')
      or (op = 'update' and staff_has_any(m, '{/customers/member-page,/customers/documents}'))
    when 'boats' then staff_has_any(m, '{/customers,/customers/boats}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'reservations' then staff_has_any(m, '{/reservations}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'tasks' then staff_has_any(m, '{/marina/tasks,/marina/review,/marina/dock-walks,/service}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    -- anyone on staff can report an issue
    when 'reports' then op = 'insert'
      or staff_has_any(m, '{/marina/review,/marina/tasks,/service}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'walks' then staff_has_any(m, '{/marina/dock-walks}')
      or (op = 'update' and staff_has_any(m, '{/marina/review,/marina/tasks,/marina/map/edit}'))
    when 'leads' then staff_has_any(m, '{/customers/leads}')
    when 'contacts' then staff_has_any(m, '{/marina/contacts}')
    -- everyone's actions are logged; only managers edit or remove the log
    when 'activity' then op = 'insert'
    when 'floatPlans' then staff_has_any(m, '{/marina/float-plans}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'documents' then staff_has_any(m, '{/customers/documents,/customers}')
    when 'workOrders' then staff_has_any(m, '{/service}')
      or (op = 'insert' and staff_has_any(m, '{/marina/review}'))
      or (op = 'update' and staff_has_any(m, '{/service/hours,/marina/map/edit}'))
    else false
  end);
$$;

create or replace function public.staff_can_read(m uuid, k text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_member(m) and case k
    -- each module's own records stay with the people who use it; names, boats, slips and the
    -- schedule stay readable to all staff because every page shows them
    when 'leads' then staff_has_any(m, '{/customers/leads}')
    when 'documents' then staff_has_any(m, '{/customers,/customers/documents}')
    when 'workOrders' then staff_has_any(m, '{/service,/service/hours,/marina/review}')
    when 'contacts' then staff_has_any(m, '{/marina/contacts}')
    else true
  end;
$$;

drop policy if exists "members read records" on public.records;
drop policy if exists "members insert records" on public.records;
drop policy if exists "members update records" on public.records;
drop policy if exists "members delete records" on public.records;
drop policy if exists "staff read records" on public.records;
drop policy if exists "staff insert records" on public.records;
drop policy if exists "staff update records" on public.records;
drop policy if exists "staff delete records" on public.records;
create policy "staff read records" on public.records for select using (staff_can_read(marina_id, kind));
create policy "staff insert records" on public.records for insert with check (staff_can_write(marina_id, kind, 'insert'));
create policy "staff update records" on public.records for update
  using (staff_can_write(marina_id, kind, 'update')) with check (staff_can_write(marina_id, kind, 'update'));
create policy "staff delete records" on public.records for delete using (staff_can_write(marina_id, kind, 'delete'));

-- Text boxes on the map live in the marina's settings, which only managers can change.
-- People who may edit the map save them through this function.
create or replace function public.save_map_areas(m uuid, areas jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not staff_has_any(m, '{/marina/map/edit}') then
    raise exception 'You don''t have access to edit the map.' using errcode = '42501';
  end if;
  if jsonb_typeof(areas) <> 'array' then raise exception 'Map areas must be a list'; end if;
  update marinas set settings = settings || jsonb_build_object('areas', areas) where id = m;
end;
$$;

-- ---------------------------------------------------------------------------
-- Member accounts
-- ---------------------------------------------------------------------------

-- A login linked to one member (customer record) of one marina.
create table if not exists public.member_accounts (
  marina_id uuid not null references public.marinas (id) on delete cascade,
  customer_id text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  notify_email boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (marina_id, customer_id),
  unique (marina_id, user_id)
);
create index if not exists member_accounts_user_idx on public.member_accounts (user_id);

-- Invitations from staff for a member to set up their login. Accepted through /api/accept-invite.
create table if not exists public.member_invitations (
  id uuid primary key default gen_random_uuid(),
  marina_id uuid not null references public.marinas (id) on delete cascade,
  customer_id text not null,
  email text not null,
  full_name text not null default '',
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_at timestamptz
);
create index if not exists member_invitations_marina_idx on public.member_invitations (marina_id, customer_id);

alter table public.member_accounts enable row level security;
alter table public.member_invitations enable row level security;

-- Members see their own links; staff who can open Members see who has a login.
drop policy if exists "read member accounts" on public.member_accounts;
create policy "read member accounts" on public.member_accounts for select
  using (user_id = auth.uid() or staff_has_any(marina_id, '{/customers,/customers/member-page}'));
drop policy if exists "staff remove member accounts" on public.member_accounts;
create policy "staff remove member accounts" on public.member_accounts for delete
  using (staff_has_any(marina_id, '{/customers}'));
drop policy if exists "staff read member invitations" on public.member_invitations;
create policy "staff read member invitations" on public.member_invitations for select
  using (staff_has_any(marina_id, '{/customers,/customers/member-page}'));
drop policy if exists "staff delete member invitations" on public.member_invitations;
create policy "staff delete member invitations" on public.member_invitations for delete
  using (staff_has_any(marina_id, '{/customers,/customers/member-page}'));

create or replace function public.my_customer_id(m uuid)
returns text language sql stable security definer set search_path = public as $$
  select customer_id from member_accounts where marina_id = m and user_id = auth.uid();
$$;

-- Marinas where the signed-in person is a member (slip holder).
create or replace function public.my_member_marinas()
returns table (marina_id uuid, marina_name text, customer_id text)
language sql stable security definer set search_path = public as $$
  select a.marina_id, mar.name, a.customer_id
  from member_accounts a join marinas mar on mar.id = a.marina_id
  where a.user_id = auth.uid()
    and exists (select 1 from records r where r.marina_id = a.marina_id and r.kind = 'customers' and r.id = a.customer_id)
  order by mar.name;
$$;

-- Staff: start an invitation for a member. The app then emails it through /api/member-invite.
create or replace function public.create_member_invite(m uuid, customer text)
returns table (id uuid, token text, email text)
language plpgsql security definer set search_path = public as $$
declare c jsonb; e text; n text; inv member_invitations;
begin
  if not staff_has_any(m, '{/customers,/customers/member-page}') then
    raise exception 'You don''t have access to invite members.' using errcode = '42501';
  end if;
  select data into c from records r where r.marina_id = m and r.kind = 'customers' and r.id = customer;
  if c is null then raise exception 'This member was not found.'; end if;
  e := lower(trim(coalesce(c ->> 'email', '')));
  if e !~ '^\S+@\S+\.\S+$' then raise exception 'Add an email address for this member first.'; end if;
  if exists (select 1 from member_accounts a where a.marina_id = m and a.customer_id = customer) then
    raise exception 'This member already has a login.';
  end if;
  n := trim(coalesce(c ->> 'firstName', '') || ' ' || coalesce(c ->> 'lastName', ''));
  delete from member_invitations mi where mi.marina_id = m and mi.customer_id = customer and mi.accepted_at is null;
  insert into member_invitations (marina_id, customer_id, email, full_name, invited_by)
  values (m, customer, e, n, auth.uid()) returning * into inv;
  return query select inv.id, inv.token, inv.email;
end;
$$;

-- Members who signed up on their own: link every member record (in any marina) whose email
-- matches the confirmed email of the signed-in account. Returns how many were linked.
create or replace function public.claim_memberships()
returns integer language plpgsql security definer set search_path = public as $$
declare u record; n integer := 0; r record;
begin
  select id, email, email_confirmed_at into u from auth.users where id = auth.uid();
  if u.id is null then raise exception 'Not signed in'; end if;
  if u.email_confirmed_at is null then raise exception 'Please confirm your email first.'; end if;
  for r in
    select rec.marina_id, rec.id from records rec
    where rec.kind = 'customers' and rec.data ->> 'kind' = 'tenant'
      and lower(trim(rec.data ->> 'email')) = lower(u.email)
      and coalesce((select (mar.settings ->> 'memberSelfSignup')::boolean from marinas mar where mar.id = rec.marina_id), true)
      and not exists (select 1 from member_accounts a where a.marina_id = rec.marina_id and (a.customer_id = rec.id or a.user_id = u.id))
  loop
    insert into member_accounts (marina_id, customer_id, user_id) values (r.marina_id, r.id, u.id) on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Everything a member sees in their app, limited to their own records and member-safe fields.
-- Staff notes, other members, internal work order notes and time entries never leave the database.
create or replace function public.member_portal(m uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cid text := my_customer_id(m); c jsonb; slip_ids text[];
begin
  if cid is null then raise exception 'You are not a member of this marina.' using errcode = '42501'; end if;
  select data into c from records where marina_id = m and kind = 'customers' and id = cid;
  if c is null then raise exception 'Your member record was removed. Please call the marina office.'; end if;
  select coalesce(array_agg(data ->> 'slipId') filter (where data ->> 'slipId' is not null), '{}')
    into slip_ids from records where marina_id = m and kind = 'boats' and data ->> 'ownerId' = cid;

  return jsonb_build_object(
    'marina', (select jsonb_build_object(
        'id', mar.id, 'name', mar.name,
        'phone', coalesce(mar.settings ->> 'phone', ''), 'email', coalesce(mar.settings ->> 'email', ''),
        'address', coalesce(mar.settings ->> 'address', ''),
        'requiredDocs', coalesce(mar.settings -> 'requiredDocs',
          case when coalesce((mar.settings ->> 'requireInsurance')::boolean, false) then '["Insurance"]'::jsonb else '[]'::jsonb end),
        'insuranceMinimum', coalesce((mar.settings ->> 'insuranceMinimum')::numeric, 0),
        'docReminderDays', coalesce((mar.settings ->> 'docReminderDays')::int, 30))
      from marinas mar where mar.id = m),
    'me', jsonb_build_object(
      'customerId', cid,
      'firstName', coalesce(c ->> 'firstName', ''), 'lastName', coalesce(c ->> 'lastName', ''),
      'phone', coalesce(c ->> 'phone', ''), 'email', coalesce(c ->> 'email', ''), 'city', coalesce(c ->> 'city', ''),
      'since', coalesce(c ->> 'since', ''),
      'emergencyName', coalesce(c ->> 'emergencyName', ''), 'emergencyPhone', coalesce(c ->> 'emergencyPhone', ''),
      'notifyEmail', (select a.notify_email from member_accounts a where a.marina_id = m and a.customer_id = cid),
      'lastSeenAt', (select a.last_seen_at from member_accounts a where a.marina_id = m and a.customer_id = cid)),
    'boats', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'name', b.data ->> 'name', 'make', b.data ->> 'make', 'type', b.data ->> 'type',
        'year', b.data -> 'year', 'length', b.data -> 'length', 'beam', b.data -> 'beam', 'draft', b.data -> 'draft',
        'power', b.data ->> 'power', 'registration', b.data ->> 'registration', 'slipId', b.data -> 'slipId')
        order by b.data ->> 'name'), '[]'::jsonb)
      from records b where b.marina_id = m and b.kind = 'boats' and b.data ->> 'ownerId' = cid),
    'slips', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'dockId', s.data ->> 'dockId',
        'dockName', (select d.data ->> 'name' from records d where d.marina_id = m and d.kind = 'docks' and d.id = s.data ->> 'dockId'),
        'length', s.data -> 'length', 'width', s.data -> 'width', 'depth', s.data -> 'depth',
        'power', s.data -> 'power', 'water', s.data -> 'water') order by s.id), '[]'::jsonb)
      from records s where s.marina_id = m and s.kind = 'slips' and s.id = any (slip_ids)),
    'allSlips', (select coalesce(jsonb_agg(s.id), '[]'::jsonb) from records s where s.marina_id = m and s.kind = 'slips'),
    'reservations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'code', r.data ->> 'code', 'arrival', r.data ->> 'arrival', 'departure', r.data ->> 'departure',
        'status', r.data ->> 'status', 'slipId', r.data -> 'slipId',
        'boatName', (select b.data ->> 'name' from records b where b.marina_id = m and b.kind = 'boats' and b.id = r.data ->> 'boatId'))
        order by r.data ->> 'arrival' desc), '[]'::jsonb)
      from records r where r.marina_id = m and r.kind = 'reservations' and r.data ->> 'customerId' = cid
        and r.data ->> 'status' <> 'Cancelled'),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', d.id, 'kind', d.data ->> 'kind', 'title', d.data ->> 'title', 'fileName', d.data ->> 'fileName',
        'path', d.data ->> 'path', 'size', d.data -> 'size', 'mime', d.data ->> 'mime', 'boatId', d.data -> 'boatId',
        'expiresOn', d.data -> 'expiresOn', 'status', d.data ->> 'status', 'reviewNote', coalesce(d.data ->> 'reviewNote', ''),
        'carrier', coalesce(d.data ->> 'carrier', ''), 'policyNumber', coalesce(d.data ->> 'policyNumber', ''),
        'liability', d.data -> 'liability', 'uploadedAt', d.data ->> 'uploadedAt', 'uploadedBy', d.data ->> 'uploadedBy')
        order by d.data ->> 'uploadedAt' desc), '[]'::jsonb)
      from records d where d.marina_id = m and d.kind = 'documents' and d.data ->> 'customerId' = cid
        and coalesce(d.data ->> 'archived', 'false') <> 'true'),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'category', r.data ->> 'category', 'message', r.data ->> 'message', 'status', r.data ->> 'status',
        'slipId', r.data -> 'slipId', 'createdAt', r.data ->> 'createdAt', 'photo', r.data -> 'photo',
        'workOrderId', r.data -> 'workOrderId',
        'taskDone', (select t.data ->> 'status' = 'Done' from records t where t.marina_id = m and t.kind = 'tasks' and t.id = r.data ->> 'taskId'))
        order by r.data ->> 'createdAt' desc), '[]'::jsonb)
      from records r where r.marina_id = m and r.kind = 'reports' and r.data ->> 'customerId' = cid),
    'workOrders', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', w.id, 'number', w.data ->> 'number', 'title', w.data ->> 'title', 'description', coalesce(w.data ->> 'description', ''),
        'stage', w.data ->> 'stage', 'onHold', w.data -> 'onHold', 'boatId', w.data -> 'boatId', 'slipId', w.data -> 'slipId',
        'scheduledFor', w.data -> 'scheduledFor', 'checklistDone', (select count(*) from jsonb_array_elements(coalesce(w.data -> 'checklist', '[]')) x where (x ->> 'done')::boolean),
        'checklistTotal', jsonb_array_length(coalesce(w.data -> 'checklist', '[]')),
        'quote', w.data -> 'quote', 'approval', w.data -> 'approval',
        'updates', (select coalesce(jsonb_agg(jsonb_build_object('id', u ->> 'id', 'at', u ->> 'at', 'text', u ->> 'text', 'kind', u ->> 'kind', 'stage', u -> 'stage', 'byMember', coalesce((u ->> 'byMember')::boolean, false))
            order by u ->> 'at'), '[]'::jsonb)
          from jsonb_array_elements(coalesce(w.data -> 'updates', '[]')) u where coalesce((u ->> 'shared')::boolean, false)),
        'createdAt', w.data ->> 'createdAt', 'completedAt', w.data -> 'completedAt')
        order by w.data ->> 'createdAt' desc), '[]'::jsonb)
      from records w where w.marina_id = m and w.kind = 'workOrders' and w.data ->> 'customerId' = cid),
    'floatPlans', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id, 'boatName', f.data ->> 'boatName', 'destination', f.data ->> 'destination',
        'departAt', f.data ->> 'departAt', 'returnBy', f.data ->> 'returnBy') order by f.data ->> 'departAt' desc), '[]'::jsonb)
      from records f where f.marina_id = m and f.kind = 'floatPlans' and f.data ->> 'customerId' = cid and f.data ->> 'status' = 'Out')
  );
end;
$$;

-- Small helpers for the member functions
create or replace function public._member_or_fail(m uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare cid text := my_customer_id(m);
begin
  if cid is null then raise exception 'You are not a member of this marina.' using errcode = '42501'; end if;
  return cid;
end;
$$;

create or replace function public._rid(prefix text)
returns text language sql volatile as $$
  select prefix || to_hex((extract(epoch from clock_timestamp()) * 1000)::bigint) || substr(encode(gen_random_bytes(4), 'hex'), 1, 6);
$$;

create or replace function public._clip(v text, max int)
returns text language sql immutable as $$ select left(trim(coalesce(v, '')), max); $$;

create or replace function public._member_name(m uuid, cid text)
returns text language sql stable security definer set search_path = public as $$
  select trim(coalesce(data ->> 'firstName', '') || ' ' || coalesce(data ->> 'lastName', ''))
  from records where marina_id = m and kind = 'customers' and id = cid;
$$;

create or replace function public._log(m uuid, txt text, refs jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare new_id text := _rid('a');
begin
  insert into records (marina_id, kind, id, data)
  values (m, 'activity', new_id, jsonb_build_object('id', new_id, 'at', now(), 'staffId', null, 'text', txt) || refs);
end;
$$;

-- The member's own phone, home port and emergency contact. Name and email are changed by the office.
create or replace function public.member_update_profile(m uuid, phone text, city text, emergency_name text, emergency_phone text, notify_email boolean)
returns void language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m);
begin
  update records set data = data || jsonb_build_object(
    'phone', _clip(phone, 40), 'city', _clip(city, 100),
    'emergencyName', _clip(emergency_name, 100), 'emergencyPhone', _clip(emergency_phone, 40))
  where marina_id = m and kind = 'customers' and id = cid;
  update member_accounts set notify_email = coalesce(member_update_profile.notify_email, true)
  where marina_id = m and customer_id = cid;
end;
$$;

create or replace function public.member_seen(m uuid)
returns void language sql security definer set search_path = public as $$
  update member_accounts set last_seen_at = now() where marina_id = m and user_id = auth.uid();
$$;

-- Report an issue (member request). Lands in Review for staff.
create or replace function public.member_report(m uuid, category text, message text, slip text, photo text)
returns text language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m); c jsonb; new_id text := _rid('rp'); dock text; cat text;
begin
  if _clip(message, 2000) = '' then raise exception 'Please tell us what''s wrong.'; end if;
  cat := case when category in ('Electrical', 'Water', 'Dock repair', 'Security', 'Neighbor boat', 'Facilities', 'Safety', 'Other') then category else 'Other' end;
  select data into c from records where marina_id = m and kind = 'customers' and id = cid;
  if slip is not null and not exists (select 1 from records where marina_id = m and kind = 'slips' and records.id = slip) then slip := null; end if;
  if slip is not null then select data ->> 'dockId' into dock from records where marina_id = m and kind = 'slips' and records.id = slip; end if;
  if photo is not null and photo not like m::text || '/members/' || cid || '/%' then photo := null; end if;
  insert into records (marina_id, kind, id, data) values (m, 'reports', new_id, jsonb_build_object(
    'id', new_id, 'customerId', cid, 'reporterName', _member_name(m, cid), 'phone', coalesce(c ->> 'phone', ''),
    'slipId', slip, 'dockId', dock, 'category', cat, 'message', _clip(message, 2000), 'status', 'New', 'taskId', null,
    'createdAt', now(), 'source', 'app', 'photo', photo));
  return new_id;
end;
$$;

-- Ask the service team for work on a boat. Creates a work order waiting for staff.
create or replace function public.member_request_service(m uuid, title text, description text, boat text, photo text)
returns text language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m); new_id text := _rid('wo'); num int; slip text; rate numeric;
begin
  if _clip(title, 140) = '' then raise exception 'Please say what you need done.'; end if;
  if boat is not null and not exists (select 1 from records where marina_id = m and kind = 'boats' and records.id = boat and data ->> 'ownerId' = cid) then boat := null; end if;
  if boat is not null then select data ->> 'slipId' into slip from records where marina_id = m and kind = 'boats' and records.id = boat; end if;
  if photo is not null and photo not like m::text || '/members/' || cid || '/%' then photo := null; end if;
  select coalesce(max(nullif(regexp_replace(data ->> 'number', '\D', '', 'g'), '')::int), 1000) + 1 into num
    from records where marina_id = m and kind = 'workOrders';
  select coalesce((settings -> 'rates' ->> 'laborRate')::numeric, 125) into rate from marinas where marinas.id = m;
  insert into records (marina_id, kind, id, data) values (m, 'workOrders', new_id, jsonb_build_object(
    'id', new_id, 'number', 'WO-' || num, 'title', _clip(title, 140), 'description', _clip(description, 4000),
    'customerId', cid, 'boatId', boat, 'slipId', slip, 'reportId', null,
    'stage', 'Requested', 'onHold', null, 'priority', 'Normal', 'assigneeIds', '[]'::jsonb,
    'scheduledFor', null, 'dueBy', null, 'estimateHours', null, 'laborRate', rate,
    'parts', '[]'::jsonb, 'checklist', '[]'::jsonb, 'time', '[]'::jsonb, 'timers', '[]'::jsonb,
    'quote', null, 'approval', jsonb_build_object('state', 'not-needed', 'at', null, 'note', ''),
    'photo', photo, 'source', 'member', 'createdAt', now(), 'completedAt', null,
    'updates', jsonb_build_array(jsonb_build_object('id', _rid('u'), 'at', now(), 'by', null, 'byMember', true, 'kind', 'created',
      'text', 'Requested by ' || _member_name(m, cid), 'shared', true))));
  return new_id;
end;
$$;

-- Approve or decline an estimate the marina sent.
create or replace function public.member_respond_estimate(m uuid, wo text, approve boolean, note text)
returns void language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m); w jsonb; total text;
begin
  select data into w from records where marina_id = m and kind = 'workOrders' and id = wo and data ->> 'customerId' = cid;
  if w is null then raise exception 'We couldn''t find that work order.'; end if;
  if coalesce(w -> 'approval' ->> 'state', '') <> 'waiting' then raise exception 'This estimate isn''t waiting for an answer anymore.'; end if;
  total := coalesce(w -> 'quote' ->> 'total', '');
  w := jsonb_set(w, '{approval}', jsonb_build_object('state', case when approve then 'approved' else 'declined' end, 'at', now(), 'note', _clip(note, 1000), 'by', 'member'));
  if approve and w ->> 'stage' = 'Requested' then w := jsonb_set(w, '{stage}', '"Approved"'); end if;
  w := jsonb_set(w, '{updates}', coalesce(w -> 'updates', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
    'id', _rid('u'), 'at', now(), 'by', null, 'byMember', true, 'kind', 'approval', 'shared', true,
    'stage', case when approve then 'Approved' else null end,
    'text', case when approve then 'Estimate approved' else 'Estimate declined' end || case when _clip(note, 1000) <> '' then ': ' || _clip(note, 1000) else '' end)));
  update records set data = w where marina_id = m and kind = 'workOrders' and id = wo;
  perform _log(m, _member_name(m, cid) || case when approve then ' approved the estimate for ' else ' declined the estimate for ' end || (w ->> 'number'), jsonb_build_object('customerId', cid));
end;
$$;

-- Upload a document (insurance, registration…). The file goes to storage first, under the member's folder.
create or replace function public.member_add_document(m uuid, doc jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m); new_id text := _rid('doc'); k text; p text; boat text; exp date;
begin
  p := doc ->> 'path';
  if p is null or p not like m::text || '/members/' || cid || '/%' then raise exception 'Please upload the file again.'; end if;
  k := case when doc ->> 'kind' in ('Insurance', 'Registration', 'Photo ID', 'Other') then doc ->> 'kind' else 'Other' end;
  boat := doc ->> 'boatId';
  if boat is not null and not exists (select 1 from records where marina_id = m and kind = 'boats' and records.id = boat and data ->> 'ownerId' = cid) then boat := null; end if;
  begin exp := nullif(doc ->> 'expiresOn', '')::date; exception when others then exp := null; end;
  insert into records (marina_id, kind, id, data) values (m, 'documents', new_id, jsonb_build_object(
    'id', new_id, 'customerId', cid, 'boatId', boat, 'kind', k,
    'title', coalesce(nullif(_clip(doc ->> 'title', 120), ''), k), 'fileName', _clip(doc ->> 'fileName', 200),
    'path', p, 'size', coalesce((doc ->> 'size')::bigint, 0), 'mime', _clip(doc ->> 'mime', 100),
    'expiresOn', exp, 'carrier', _clip(doc ->> 'carrier', 120), 'policyNumber', _clip(doc ->> 'policyNumber', 80),
    'liability', case when doc ->> 'liability' ~ '^\d+(\.\d+)?$' then (doc ->> 'liability')::numeric else null end,
    'status', 'Pending review', 'reviewNote', '', 'uploadedBy', 'member', 'uploadedAt', now(),
    'reviewedBy', null, 'reviewedAt', null, 'reminders', '[]'::jsonb));
  perform _log(m, _member_name(m, cid) || ' uploaded ' || lower(k) || ' document', jsonb_build_object('customerId', cid));
  return new_id;
end;
$$;

-- Members can take back a document the office hasn't reviewed yet.
create or replace function public.member_remove_document(m uuid, doc text)
returns text language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m); d jsonb;
begin
  select data into d from records where marina_id = m and kind = 'documents' and id = doc and data ->> 'customerId' = cid;
  if d is null then raise exception 'We couldn''t find that document.'; end if;
  if d ->> 'status' <> 'Pending review' then raise exception 'The office already reviewed this document. Please call them to change it.'; end if;
  delete from records where marina_id = m and kind = 'documents' and id = doc;
  return d ->> 'path';
end;
$$;

-- Float plans from the member app, same rules as the QR page.
create or replace function public.member_float_plan(m uuid, plan jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m); new_id text := _rid('fp'); b jsonb; c jsonb; dep timestamptz; ret timestamptz;
begin
  select data into c from records where marina_id = m and kind = 'customers' and records.id = cid;
  select data into b from records where marina_id = m and kind = 'boats' and records.id = plan ->> 'boatId' and data ->> 'ownerId' = cid;
  if b is null then raise exception 'Please choose your boat.'; end if;
  if _clip(plan ->> 'destination', 200) = '' then raise exception 'Please tell us where you''re going.'; end if;
  begin dep := (plan ->> 'departAt')::timestamptz; ret := (plan ->> 'returnBy')::timestamptz;
  exception when others then raise exception 'Please check when you''ll be back.'; end;
  if ret is null or dep is null or ret <= dep then raise exception 'Please check when you''ll be back.'; end if;
  insert into records (marina_id, kind, id, data) values (m, 'floatPlans', new_id, jsonb_build_object(
    'id', new_id, 'customerId', cid, 'boatId', b ->> 'id', 'boatName', b ->> 'name', 'slipId', b -> 'slipId',
    'name', _member_name(m, cid), 'phone', coalesce(c ->> 'phone', ''),
    'people', least(99, greatest(1, coalesce((plan ->> 'people')::int, 1))), 'destination', _clip(plan ->> 'destination', 200),
    'departAt', dep, 'returnBy', ret,
    'emergencyName', _clip(coalesce(plan ->> 'emergencyName', c ->> 'emergencyName'), 100),
    'emergencyPhone', _clip(coalesce(plan ->> 'emergencyPhone', c ->> 'emergencyPhone'), 40),
    'notes', _clip(plan ->> 'notes', 1000), 'status', 'Out', 'source', 'customer', 'createdAt', now(), 'returnedAt', null));
  return new_id;
end;
$$;

create or replace function public.member_back(m uuid, plan text)
returns void language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m);
begin
  update records set data = data || jsonb_build_object('status', 'Returned', 'returnedAt', now())
  where marina_id = m and kind = 'floatPlans' and id = plan and data ->> 'customerId' = cid and data ->> 'status' = 'Out';
  if not found then raise exception 'We couldn''t find that float plan.'; end if;
end;
$$;

-- Members may read the marina row only through member_portal(); nothing else is granted to them.

-- ---------------------------------------------------------------------------
-- File storage: marina-files/<marina id>/members/<member id>/… and marina-files/<marina id>/staff/…
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marina-files', 'marina-files', false, 15728640,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'application/pdf'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.file_marina(name text)
returns uuid language plpgsql immutable as $$
begin
  return split_part(name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

drop policy if exists "marina files read" on storage.objects;
create policy "marina files read" on storage.objects for select using (
  bucket_id = 'marina-files' and (
    is_member(file_marina(name))
    or (split_part(name, '/', 2) = 'members' and split_part(name, '/', 3) = my_customer_id(file_marina(name)))
  ));
drop policy if exists "marina files upload" on storage.objects;
create policy "marina files upload" on storage.objects for insert with check (
  bucket_id = 'marina-files' and (
    is_member(file_marina(name))
    or (split_part(name, '/', 2) = 'members' and split_part(name, '/', 3) = my_customer_id(file_marina(name)))
  ));
drop policy if exists "marina files delete" on storage.objects;
create policy "marina files delete" on storage.objects for delete using (
  bucket_id = 'marina-files' and (
    staff_has_any(file_marina(name), '{/customers,/customers/documents,/marina/review,/service}')
    or (split_part(name, '/', 2) = 'members' and split_part(name, '/', 3) = my_customer_id(file_marina(name)))
  ));

-- ---------------------------------------------------------------------------
-- Grants: the functions members and staff call from the app
-- ---------------------------------------------------------------------------
revoke execute on function public._member_or_fail(uuid), public._log(uuid, text, jsonb), public._member_name(uuid, text) from public, anon, authenticated;
grant execute on function
  public.member_portal(uuid), public.member_update_profile(uuid, text, text, text, text, boolean), public.member_seen(uuid),
  public.member_report(uuid, text, text, text, text), public.member_request_service(uuid, text, text, text, text),
  public.member_respond_estimate(uuid, text, boolean, text), public.member_add_document(uuid, jsonb),
  public.member_remove_document(uuid, text), public.member_float_plan(uuid, jsonb), public.member_back(uuid, text),
  public.my_member_marinas(), public.claim_memberships(), public.create_member_invite(uuid, text),
  public.save_map_areas(uuid, jsonb), public.staff_pages(uuid)
to authenticated;

notify pgrst, 'reload schema';
