-- Marina Command: multi-marina schema with row-level security.
-- Paste the whole file into the Supabase SQL editor and run it. Safe to run again.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row per marina (tenant). Settings hold check-in time, rates, etc.
create table if not exists public.marinas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  settings jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Basic person details, one per auth user. Filled automatically on sign-up.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  phone text not null default '',
  created_at timestamptz not null default now()
);

-- Who works at which marina, their role and which pages they can open.
create table if not exists public.memberships (
  marina_id uuid not null references public.marinas (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('Manager', 'Office', 'Dockhand', 'Maintenance')),
  allowed text[],                -- null = defaults for the role
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (marina_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships (user_id);

-- Pending staff invitations. Accepted through the /api/accept-invite function.
create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  marina_id uuid not null references public.marinas (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null check (role in ('Manager', 'Office', 'Dockhand', 'Maintenance')),
  allowed text[],
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz
);
create index if not exists invitations_marina_idx on public.invitations (marina_id);

-- All operational data (docks, slips, customers, boats, reservations, tasks,
-- reports, dock walks, leads, contacts, activity). One row per record, the
-- record itself in `data`. Every row belongs to exactly one marina.
create table if not exists public.records (
  marina_id uuid not null references public.marinas (id) on delete cascade,
  kind text not null check (kind in ('docks', 'slips', 'customers', 'boats', 'reservations', 'tasks', 'reports', 'walks', 'leads', 'contacts', 'activity', 'floatPlans')),
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  primary key (marina_id, kind, id)
);

-- ---------------------------------------------------------------------------
-- Helpers (security definer so policies don't recurse)
-- ---------------------------------------------------------------------------

create or replace function public.is_member(m uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where marina_id = m and user_id = auth.uid() and active);
$$;

create or replace function public.is_manager(m uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where marina_id = m and user_id = auth.uid() and active and role = 'Manager');
$$;

create or replace function public.shares_marina(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships a join memberships b on a.marina_id = b.marina_id
    where a.user_id = auth.uid() and a.active and b.user_id = other
  );
$$;

-- Create a marina and make the caller its first manager.
create or replace function public.create_marina(marina_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if coalesce(trim(marina_name), '') = '' then raise exception 'Marina name is required'; end if;
  insert into marinas (name, created_by, settings)
  values (trim(marina_name), auth.uid(), jsonb_build_object(
    'name', trim(marina_name), 'address', '', 'phone', '', 'email', '',
    'checkInTime', '13:00', 'checkOutTime', '11:00', 'transientRate', 3.5, 'walkReminderDays', 7))
  returning id into new_id;
  insert into memberships (marina_id, user_id, role) values (new_id, auth.uid(), 'Manager');
  return new_id;
end;
$$;

-- Keep a profile for every auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); new.updated_by = auth.uid(); return new; end;
$$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before update on public.records
  for each row execute function public.touch_updated_at();

-- A manager can't remove the last active manager of a marina.
create or replace function public.keep_one_manager()
returns trigger language plpgsql as $$
begin
  if (tg_op = 'DELETE' and old.role = 'Manager')
     or (tg_op = 'UPDATE' and old.role = 'Manager' and (new.role <> 'Manager' or not new.active)) then
    if not exists (select 1 from memberships where marina_id = old.marina_id and role = 'Manager' and active
                   and user_id <> old.user_id) then
      raise exception 'A marina needs at least one manager';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists memberships_keep_manager on public.memberships;
create trigger memberships_keep_manager before update or delete on public.memberships
  for each row execute function public.keep_one_manager();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.marinas enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.records enable row level security;

-- Marinas: members can read, managers can edit. Created only through create_marina().
drop policy if exists "members read marina" on public.marinas;
create policy "members read marina" on public.marinas for select using (is_member(id));
drop policy if exists "managers update marina" on public.marinas;
create policy "managers update marina" on public.marinas for update using (is_manager(id)) with check (is_manager(id));

-- Profiles: you and your co-workers can read; you edit your own.
drop policy if exists "read own and co-worker profiles" on public.profiles;
create policy "read own and co-worker profiles" on public.profiles for select
  using (id = auth.uid() or shares_marina(id));
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- Memberships: everyone sees their own; members see their marina's staff; managers manage staff.
drop policy if exists "read memberships" on public.memberships;
create policy "read memberships" on public.memberships for select
  using (user_id = auth.uid() or is_member(marina_id));
drop policy if exists "managers update staff" on public.memberships;
create policy "managers update staff" on public.memberships for update
  using (is_manager(marina_id)) with check (is_manager(marina_id));
drop policy if exists "managers remove staff" on public.memberships;
create policy "managers remove staff" on public.memberships for delete using (is_manager(marina_id));

-- Invitations: managers only. Accepting happens server-side with the service key.
drop policy if exists "managers read invitations" on public.invitations;
create policy "managers read invitations" on public.invitations for select using (is_manager(marina_id));
drop policy if exists "managers delete invitations" on public.invitations;
create policy "managers delete invitations" on public.invitations for delete using (is_manager(marina_id));

-- Records: active members of the marina can read and write that marina's data only.
drop policy if exists "members read records" on public.records;
create policy "members read records" on public.records for select using (is_member(marina_id));
drop policy if exists "members insert records" on public.records;
create policy "members insert records" on public.records for insert with check (is_member(marina_id));
drop policy if exists "members update records" on public.records;
create policy "members update records" on public.records for update using (is_member(marina_id)) with check (is_member(marina_id));
drop policy if exists "members delete records" on public.records;
create policy "members delete records" on public.records for delete using (is_member(marina_id));

-- ---------------------------------------------------------------------------
-- Live updates between staff
-- ---------------------------------------------------------------------------
alter table public.records replica identity full;
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'records') then
    alter publication supabase_realtime add table public.records;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'memberships') then
    alter publication supabase_realtime add table public.memberships;
  end if;
end $$;

-- Profiles for anyone who signed up before this ran
insert into public.profiles (id, email, full_name)
select id, email, coalesce(raw_user_meta_data ->> 'full_name', '') from auth.users
on conflict (id) do nothing;

-- Make the new tables visible to the API right away
notify pgrst, 'reload schema';
