-- Marina Command 0004: Dry Stack.
-- Paste the whole file into the Supabase SQL editor and run it after 0003. Safe to run again.
--
-- What changes:
--  * New record kind: launches (one trip out of the dry stack: launch, back in the rack).
--  * New pages: /dry-stack (launches), /dry-stack/rack, /dry-stack/log, and who can use them.
--  * Members with a boat in the dry stack can ask for a launch, cancel it, and say they're heading back,
--    through member_dry_stack() and the member_*_launch functions. As before, they never read records directly.

alter table public.records drop constraint if exists records_kind_check;
alter table public.records add constraint records_kind_check check (kind in (
  'docks', 'slips', 'customers', 'boats', 'reservations', 'tasks', 'reports', 'walks', 'leads', 'contacts',
  'activity', 'floatPlans', 'documents', 'workOrders', 'launches'
));
create index if not exists records_launch_day_idx on public.records (marina_id, kind, (data ->> 'date'));

-- ---------------------------------------------------------------------------
-- Pages (keep in step with src/lib/access.ts; tests/db.test.mjs checks it)
-- ---------------------------------------------------------------------------
create or replace function public.all_pages()
returns text[] language sql immutable as $$
  select array[
    '/marina/map', '/marina/map/edit', '/marina/dock-walks', '/marina/float-plans', '/marina/tasks', '/marina/review',
    '/marina/docks', '/marina/contacts',
    '/reservations',
    '/customers', '/customers/boats', '/customers/documents', '/customers/leads', '/customers/member-page',
    '/service', '/service/hours',
    '/dry-stack', '/dry-stack/rack', '/dry-stack/log',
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
      '/marina/contacts', '/customers', '/customers/boats', '/service', '/reservations',
      '/dry-stack', '/dry-stack/rack']
    when 'Maintenance' then array[
      '/marina/map', '/marina/dock-walks', '/marina/float-plans', '/marina/tasks', '/marina/review',
      '/marina/contacts', '/service', '/service/hours']
    else array[]::text[]
  end;
$$;

create or replace function public.staff_can_write(m uuid, k text, op text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_manager(m) or (is_member(m) and case k
    when 'docks' then staff_has_any(m, '{/marina/map/edit,/marina/docks}')
    when 'slips' then staff_has_any(m, '{/marina/map/edit,/marina/docks}')
      or (op = 'update' and staff_has_any(m, '{/marina/map}'))
    when 'customers' then staff_has_any(m, '{/customers}')
      or (op = 'update' and staff_has_any(m, '{/customers/member-page,/customers/documents}'))
    -- the rack page puts boats in the dry stack and moves them between spots
    when 'boats' then staff_has_any(m, '{/customers,/customers/boats}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit,/dry-stack/rack}'))
    when 'reservations' then staff_has_any(m, '{/reservations}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'tasks' then staff_has_any(m, '{/marina/tasks,/marina/review,/marina/dock-walks,/service}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'reports' then op = 'insert'
      or staff_has_any(m, '{/marina/review,/marina/tasks,/service}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'walks' then staff_has_any(m, '{/marina/dock-walks}')
      or (op = 'update' and staff_has_any(m, '{/marina/review,/marina/tasks,/marina/map/edit}'))
    when 'leads' then staff_has_any(m, '{/customers/leads}')
    when 'contacts' then staff_has_any(m, '{/marina/contacts}')
    when 'activity' then op = 'insert'
    when 'floatPlans' then staff_has_any(m, '{/marina/float-plans}')
      or (op = 'update' and staff_has_any(m, '{/marina/map/edit}'))
    when 'documents' then staff_has_any(m, '{/customers/documents,/customers}')
    when 'workOrders' then staff_has_any(m, '{/service}')
      or (op = 'insert' and staff_has_any(m, '{/marina/review}'))
      or (op = 'update' and staff_has_any(m, '{/service/hours,/marina/map/edit}'))
    when 'launches' then staff_has_any(m, '{/dry-stack,/dry-stack/rack}')
    else false
  end);
$$;

create or replace function public.staff_can_read(m uuid, k text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_member(m) and case k
    when 'leads' then staff_has_any(m, '{/customers/leads}')
    when 'documents' then staff_has_any(m, '{/customers,/customers/documents}')
    when 'workOrders' then staff_has_any(m, '{/service,/service/hours,/marina/review}')
    when 'contacts' then staff_has_any(m, '{/marina/contacts}')
    when 'launches' then staff_has_any(m, '{/dry-stack,/dry-stack/rack,/dry-stack/log,/reports}')
    else true
  end;
$$;

-- ---------------------------------------------------------------------------
-- Members: their dry stack boats and launches
-- ---------------------------------------------------------------------------
create or replace function public.member_dry_stack(m uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare cid text := _member_or_fail(m);
begin
  return jsonb_build_object(
    'open', (select coalesce(settings ->> 'dryStackOpen', '07:00') from marinas where id = m),
    'close', (select coalesce(settings ->> 'dryStackClose', '19:00') from marinas where id = m),
    'boats', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.data ->> 'name', 'rackSpot', coalesce(b.data ->> 'rackSpot', ''))
        order by b.data ->> 'name'), '[]'::jsonb)
      from records b where b.marina_id = m and b.kind = 'boats' and b.data ->> 'ownerId' = cid
        and coalesce((b.data ->> 'dryStack')::boolean, false)),
    'launches', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'boatId', l.data ->> 'boatId', 'date', l.data ->> 'date', 'time', l.data ->> 'time',
        'backBy', l.data -> 'backBy', 'status', l.data ->> 'status', 'note', coalesce(l.data ->> 'note', ''),
        'launchedAt', l.data -> 'launchedAt', 'returningAt', l.data -> 'returningAt', 'retrievedAt', l.data -> 'retrievedAt')
        order by l.data ->> 'date' desc, l.data ->> 'time' desc), '[]'::jsonb)
      from records l where l.marina_id = m and l.kind = 'launches' and l.data ->> 'customerId' = cid
        and l.data ->> 'date' >= to_char(current_date - 30, 'YYYY-MM-DD')));
end;
$$;

-- Ask for a launch. It goes straight onto the staff's launch list.
create or replace function public.member_request_launch(m uuid, boat text, day text, at text, back text, note text)
returns text language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m); new_id text := _rid('ln'); bname text;
begin
  select data ->> 'name' into bname from records
    where marina_id = m and kind = 'boats' and id = boat and data ->> 'ownerId' = cid and coalesce((data ->> 'dryStack')::boolean, false);
  if bname is null then raise exception 'That boat isn''t in the dry stack. Please call the marina office.'; end if;
  if day !~ '^\d{4}-\d{2}-\d{2}$' or at !~ '^\d{2}:\d{2}$' then raise exception 'Please pick a day and a time.'; end if;
  -- a day of slack for time zones; the app only offers today and later
  if day::date < current_date - 1 or day::date > current_date + 60 then raise exception 'Please pick a day in the next two months.'; end if;
  if back is not null and back !~ '^\d{2}:\d{2}$' then back := null; end if;
  if exists (select 1 from records where marina_id = m and kind = 'launches' and data ->> 'boatId' = boat
      and data ->> 'date' = day and data ->> 'status' in ('Scheduled', 'In water')) then
    raise exception '% already has a launch that day.', bname;
  end if;
  insert into records (marina_id, kind, id, data) values (m, 'launches', new_id, jsonb_build_object(
    'id', new_id, 'boatId', boat, 'customerId', cid, 'date', day, 'time', at, 'backBy', back,
    'status', 'Scheduled', 'note', _clip(note, 500), 'source', 'app', 'requestedAt', now(),
    'launchedAt', null, 'launchedBy', null, 'returningAt', null, 'retrievedAt', null, 'retrievedBy', null));
  perform _log(m, 'Launch asked for: ' || bname || ' on ' || day || ' at ' || at, jsonb_build_object('customerId', cid, 'boatId', boat));
  return new_id;
end;
$$;

create or replace function public.member_cancel_launch(m uuid, launch text)
returns void language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m);
begin
  update records set data = data || jsonb_build_object('status', 'Cancelled', 'cancelledAt', now())
    where marina_id = m and kind = 'launches' and id = launch and data ->> 'customerId' = cid and data ->> 'status' = 'Scheduled';
  if not found then raise exception 'This launch can''t be cancelled anymore. Please call the marina office.'; end if;
end;
$$;

-- "I'm heading back": the dock crew sees the boat is coming in and gets the forklift ready.
create or replace function public.member_heading_back(m uuid, launch text)
returns void language plpgsql security definer set search_path = public as $$
declare cid text := _member_or_fail(m);
begin
  update records set data = data || jsonb_build_object('returningAt', now())
    where marina_id = m and kind = 'launches' and id = launch and data ->> 'customerId' = cid and data ->> 'status' = 'In water';
  if not found then raise exception 'This boat isn''t out right now.'; end if;
end;
$$;

grant execute on function
  public.member_dry_stack(uuid), public.member_request_launch(uuid, text, text, text, text, text),
  public.member_cancel_launch(uuid, text), public.member_heading_back(uuid, text)
to authenticated;

notify pgrst, 'reload schema';
