-- Customer page (QR codes) and float plans.
-- Paste into the Supabase SQL editor and run. Safe to run again.

-- A private code per marina used in the customer page link (/m/<code>)
alter table public.marinas add column if not exists public_code text;
update public.marinas set public_code = encode(gen_random_bytes(8), 'hex') where public_code is null;
alter table public.marinas alter column public_code set default encode(gen_random_bytes(8), 'hex');
create unique index if not exists marinas_public_code_idx on public.marinas (public_code);

-- Allow float plans as a record type
alter table public.records drop constraint if exists records_kind_check;
alter table public.records add constraint records_kind_check check (kind in (
  'docks', 'slips', 'customers', 'boats', 'reservations', 'tasks', 'reports', 'walks', 'leads', 'contacts', 'activity', 'floatPlans'
));

-- Customers never get database access: the /api/public function checks the marina code,
-- validates every field and only adds problem reports and float plans.

notify pgrst, 'reload schema';
