-- Official letters (كتب) linked to vehicles, file storage, and "vehicle keeps running while in maintenance".
create type letter_status as enum ('pending', 'replied');

create table letters (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles (id) on delete cascade,
  number text check (number is null or char_length(btrim(number)) <= 60),
  subject text not null check (char_length(btrim(subject)) between 3 and 200),
  recipient text check (recipient is null or char_length(btrim(recipient)) <= 120),
  letter_date date not null default current_date,
  status letter_status not null default 'pending',
  reply_date date,
  reply_number text check (reply_number is null or char_length(btrim(reply_number)) <= 60),
  reply_note text check (reply_note is null or char_length(reply_note) <= 1000),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  constraint replied_has_date check (status = 'pending' or reply_date is not null)
);
create index letters_vehicle_idx on letters (vehicle_id, letter_date desc);
create index letters_pending_idx on letters (letter_date) where status = 'pending';

create table letter_files (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references letters (id) on delete cascade,
  kind text not null check (kind in ('letter', 'reply')),
  path text not null unique,
  name text not null check (char_length(name) between 1 and 200),
  size integer not null check (size between 0 and 10485760),
  mime text not null,
  created_at timestamptz not null default now()
);
create index letter_files_letter_idx on letter_files (letter_id);

alter table maintenance_orders add column letter_id uuid references letters (id) on delete set null;
alter table maintenance_orders add column running boolean not null default false;
alter table vehicles add column maint_running boolean not null default false;
create unique index one_order_per_letter on maintenance_orders (letter_id) where letter_id is not null;

-- start_maintenance gains running/letter parameters (old 6-arg callers keep working through defaults).
drop function start_maintenance(uuid, maintenance_kind, maintenance_priority, text, text, date);
create function start_maintenance(
  p_vehicle uuid, p_kind maintenance_kind, p_priority maintenance_priority,
  p_description text, p_workshop text, p_expected date,
  p_running boolean default false, p_letter uuid default null
) returns uuid language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  perform 1 from vehicles where id = p_vehicle for update;
  if not found then raise exception 'vehicle_not_found' using errcode = 'P0002'; end if;
  if p_letter is not null and not exists (select 1 from letters where id = p_letter and vehicle_id = p_vehicle) then
    raise exception 'letter_mismatch' using errcode = 'P0002';
  end if;
  insert into maintenance_orders (vehicle_id, kind, priority, description, workshop, expected_date, running, letter_id)
    values (p_vehicle, p_kind, p_priority, p_description, p_workshop, p_expected, p_running, p_letter)
    returning id into v_id;
  update vehicles set status = 'maintenance', maint_running = p_running where id = p_vehicle;
  return v_id;
end $$;

create function set_maintenance_running(p_order uuid, p_running boolean)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  update maintenance_orders set running = p_running
    where id = p_order and finished_at is null returning vehicle_id into v_vehicle;
  if v_vehicle is null then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  update vehicles set maint_running = p_running where id = v_vehicle;
end $$;

create or replace function finish_maintenance(p_order uuid, p_next_service date)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  update maintenance_orders set finished_at = now(), stage = 5
    where id = p_order and finished_at is null returning vehicle_id into v_vehicle;
  if v_vehicle is null then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  update vehicles set status = 'ready', maint_running = false,
    next_service_date = coalesce(p_next_service, next_service_date)
    where id = v_vehicle;
end $$;

create or replace function reopen_maintenance(p_order uuid)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid; v_running boolean;
begin
  select vehicle_id, running into v_vehicle, v_running from maintenance_orders where id = p_order and finished_at is not null;
  if v_vehicle is null then raise exception 'order_not_finished' using errcode = 'P0002'; end if;
  if exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and finished_at is null) then
    raise exception 'vehicle_already_in_maintenance' using errcode = '23505';
  end if;
  update maintenance_orders set finished_at = null, stage = 4 where id = p_order;
  update vehicles set status = 'maintenance', maint_running = v_running where id = v_vehicle;
end $$;

alter table letters enable row level security;
alter table letter_files enable row level security;
create policy admin_all on letters for all to authenticated using ((select is_admin())) with check ((select is_admin()));
create policy admin_all on letter_files for all to authenticated using ((select is_admin())) with check ((select is_admin()));
revoke all on letters, letter_files from anon, public;
grant select, insert, update, delete on letters, letter_files to authenticated;
revoke execute on function start_maintenance(uuid, maintenance_kind, maintenance_priority, text, text, date, boolean, uuid) from anon, public;
revoke execute on function set_maintenance_running(uuid, boolean) from anon, public;
grant execute on function start_maintenance(uuid, maintenance_kind, maintenance_priority, text, text, date, boolean, uuid) to authenticated;
grant execute on function set_maintenance_running(uuid, boolean) to authenticated;

-- Private bucket, 10 MB per file, scans and photos only; admin-only access.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('letters', 'letters', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
create policy letters_admin on storage.objects for all to authenticated
  using (bucket_id = 'letters' and (select public.is_admin()))
  with check (bucket_id = 'letters' and (select public.is_admin()));
