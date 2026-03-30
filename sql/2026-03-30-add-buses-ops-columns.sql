alter table public.buses
add column if not exists fuel_type text;

alter table public.buses
add column if not exists gps_installed boolean;

alter table public.buses
add column if not exists last_inspection timestamptz;

alter table public.buses
add column if not exists is_active boolean;

alter table public.buses
add column if not exists created_at timestamptz;

update public.buses
set gps_installed = false
where gps_installed is null;

update public.buses
set is_active = true
where is_active is null;

update public.buses
set created_at = now()
where created_at is null;

alter table public.buses
alter column gps_installed set not null;

alter table public.buses
alter column is_active set not null;

alter table public.buses
alter column created_at set not null;

alter table public.buses
alter column gps_installed set default false;

alter table public.buses
alter column is_active set default true;

alter table public.buses
alter column created_at set default now();