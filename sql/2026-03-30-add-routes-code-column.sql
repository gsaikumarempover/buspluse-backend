alter table public.routes
add column if not exists code text;

alter table public.routes
add column if not exists direction text;

alter table public.routes
add column if not exists school text;

alter table public.routes
add column if not exists district text;

alter table public.routes
add column if not exists is_active boolean;

alter table public.routes
add column if not exists created_at timestamptz;

update public.routes
set code = concat('RT-', upper(substr(replace(id::text, '-', ''), 1, 6)))
where code is null or btrim(code) = '';

update public.routes
set direction = 'morning'
where direction is null or btrim(direction) = '';

update public.routes
set is_active = true
where is_active is null;

update public.routes
set created_at = now()
where created_at is null;

alter table public.routes
alter column code set not null;

alter table public.routes
alter column direction set not null;

alter table public.routes
alter column is_active set not null;

alter table public.routes
alter column created_at set not null;

alter table public.routes
alter column is_active set default true;

alter table public.routes
alter column created_at set default now();

create unique index if not exists routes_tenant_id_code_key
on public.routes (tenant_id, code);