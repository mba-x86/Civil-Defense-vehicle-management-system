-- Civil Defence vehicle maintenance: schema, RLS, workflow functions.
create type vehicle_status as enum ('ready', 'maintenance', 'out_of_service');
create type maintenance_kind as enum ('periodic', 'corrective', 'emergency');
create type maintenance_priority as enum ('normal', 'high', 'urgent');

create table vehicle_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text,
  created_at timestamptz not null default now()
);
create unique index vehicle_types_name_uq on vehicle_types (lower(btrim(name)));

create table stations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  governorate text,
  phone text,
  created_at timestamptz not null default now()
);
create unique index stations_name_uq on stations (lower(btrim(name)));

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  code text not null check (char_length(btrim(code)) between 2 and 32),
  plate text,
  vin text,
  make text,
  model text,
  year smallint check (year between 1970 and 2100),
  fuel text,
  mileage_km integer check (mileage_km >= 0),
  equipment text,
  notes text,
  type_id uuid not null references vehicle_types (id) on delete restrict,
  station_id uuid not null references stations (id) on delete restrict,
  status vehicle_status not null default 'ready',
  insurance_expiry date,
  license_expiry date,
  next_service_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index vehicles_code_uq on vehicles (lower(btrim(code)));
create index vehicles_type_idx on vehicles (type_id);
create index vehicles_station_idx on vehicles (station_id);
create index vehicles_status_idx on vehicles (status);

create table maintenance_orders (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles (id) on delete cascade,
  kind maintenance_kind not null default 'corrective',
  priority maintenance_priority not null default 'normal',
  description text not null check (char_length(btrim(description)) >= 3),
  workshop text,
  expected_date date,
  stage smallint not null default 1 check (stage between 1 and 5),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_open_order_per_vehicle on maintenance_orders (vehicle_id) where finished_at is null;
create index maintenance_orders_vehicle_idx on maintenance_orders (vehicle_id, started_at desc);

create function touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger vehicles_touch before update on vehicles
  for each row execute function touch_updated_at();

-- Workflow: every transition is atomic and keeps vehicles.status consistent.
create function start_maintenance(
  p_vehicle uuid, p_kind maintenance_kind, p_priority maintenance_priority,
  p_description text, p_workshop text, p_expected date
) returns uuid language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  perform 1 from vehicles where id = p_vehicle for update;
  if not found then raise exception 'vehicle_not_found' using errcode = 'P0002'; end if;
  insert into maintenance_orders (vehicle_id, kind, priority, description, workshop, expected_date)
    values (p_vehicle, p_kind, p_priority, p_description, p_workshop, p_expected)
    returning id into v_id;
  update vehicles set status = 'maintenance' where id = p_vehicle;
  return v_id;
end $$;

create function set_maintenance_stage(p_order uuid, p_stage smallint)
returns void language plpgsql set search_path = public as $$
begin
  if p_stage not between 1 and 5 then raise exception 'invalid_stage' using errcode = '22023'; end if;
  update maintenance_orders set stage = p_stage where id = p_order and finished_at is null;
  if not found then raise exception 'order_not_open' using errcode = 'P0002'; end if;
end $$;

create function finish_maintenance(p_order uuid, p_next_service date)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  update maintenance_orders set finished_at = now(), stage = 5
    where id = p_order and finished_at is null returning vehicle_id into v_vehicle;
  if v_vehicle is null then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  update vehicles set status = 'ready',
    next_service_date = coalesce(p_next_service, next_service_date)
    where id = v_vehicle;
end $$;

create function reopen_maintenance(p_order uuid)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  select vehicle_id into v_vehicle from maintenance_orders where id = p_order and finished_at is not null;
  if v_vehicle is null then raise exception 'order_not_finished' using errcode = 'P0002'; end if;
  if exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and finished_at is null) then
    raise exception 'vehicle_already_in_maintenance' using errcode = '23505';
  end if;
  update maintenance_orders set finished_at = null, stage = 4 where id = p_order;
  update vehicles set status = 'maintenance' where id = v_vehicle;
end $$;

-- Single-user system: any authenticated user has full access, anonymous none.
alter table vehicle_types enable row level security;
alter table stations enable row level security;
alter table vehicles enable row level security;
alter table maintenance_orders enable row level security;

create policy auth_all on vehicle_types for all to authenticated using (true) with check (true);
create policy auth_all on stations for all to authenticated using (true) with check (true);
create policy auth_all on vehicles for all to authenticated using (true) with check (true);
create policy auth_all on maintenance_orders for all to authenticated using (true) with check (true);

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
