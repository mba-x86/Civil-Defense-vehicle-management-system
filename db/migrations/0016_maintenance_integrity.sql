-- Maintenance state machine enforced by the database: a vehicle is in maintenance exactly while it has one open order;
-- one lock order everywhere (vehicle row first); history cannot vanish through a cascade the caller cannot see;
-- letters and photos keep their integrity.

-- 0. Existing drift is REPORTED, never changed silently (what the right state is depends on what really happened to the vehicle):
--      vehicles in 'maintenance' without an open order, and vehicles with an open order that are not in 'maintenance'.
--    Review the warning in the migration log and fix those vehicles by hand (docs/DEPLOY.md, section 13).
do $$
declare v_codes text; v_n int;
begin
  select count(*), string_agg(v.code, ', ' order by v.code) into v_n, v_codes
  from vehicles v
  where (v.status = 'maintenance') <> exists (select 1 from maintenance_orders o where o.vehicle_id = v.id and o.finished_at is null);
  if v_n > 0 then
    raise warning '% vehicle(s) have a status that disagrees with their maintenance orders: %', v_n, v_codes;
  end if;
end $$;

-- 1. vehicles.status = 'maintenance'  <=>  exactly one open order (the partial unique index already caps it at one).
--    SECURITY DEFINER because unit managers cannot read maintenance_orders through RLS.
create function check_vehicle_maintenance(p_vehicle uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s vehicle_status;
begin
  select status into s from vehicles where id = p_vehicle;
  if not found then return; end if;                       -- vehicle deleted (cascade): nothing to check
  if (s = 'maintenance') <> exists (select 1 from maintenance_orders where vehicle_id = p_vehicle and finished_at is null) then
    raise exception 'maintenance_state_mismatch' using errcode = '23514';
  end if;
end $$;
create function vehicles_maintenance_check() returns trigger language plpgsql security definer set search_path = public as $$
begin perform check_vehicle_maintenance(new.id); return null; end $$;
create function orders_maintenance_check() returns trigger language plpgsql security definer set search_path = public as $$
begin perform check_vehicle_maintenance(coalesce(new.vehicle_id, old.vehicle_id)); return null; end $$;
revoke execute on function check_vehicle_maintenance(uuid), vehicles_maintenance_check(), orders_maintenance_check() from public, anon, authenticated;
create constraint trigger vehicles_maintenance_state after insert or update of status on vehicles
  deferrable initially deferred for each row execute function vehicles_maintenance_check();
create constraint trigger orders_maintenance_state after insert or update of finished_at or delete on maintenance_orders
  deferrable initially deferred for each row execute function orders_maintenance_check();

-- 2. Same lock order everywhere (vehicle row first, then its order): removes the start-vs-finish deadlock.
create or replace function finish_maintenance(p_order uuid, p_next_service date)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  select vehicle_id into v_vehicle from maintenance_orders where id = p_order;
  if v_vehicle is null then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  perform 1 from vehicles where id = v_vehicle for update;
  update maintenance_orders set finished_at = now(), stage = 5 where id = p_order and finished_at is null;
  if not found then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  update vehicles set status = 'ready', is_running = true, next_service_date = coalesce(p_next_service, next_service_date) where id = v_vehicle;
end $$;

create or replace function set_maintenance_running(p_order uuid, p_running boolean)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  select vehicle_id into v_vehicle from maintenance_orders where id = p_order;
  if v_vehicle is null then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  perform 1 from vehicles where id = v_vehicle for update;
  update maintenance_orders set running = p_running where id = p_order and finished_at is null;
  if not found then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  update vehicles set is_running = p_running where id = v_vehicle;
end $$;

create or replace function reopen_maintenance(p_order uuid)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid; v_running boolean;
begin
  select vehicle_id into v_vehicle from maintenance_orders where id = p_order;
  if v_vehicle is null then raise exception 'order_not_finished' using errcode = 'P0002'; end if;
  perform 1 from vehicles where id = v_vehicle for update;
  select running into v_running from maintenance_orders where id = p_order and finished_at is not null;
  if not found then raise exception 'order_not_finished' using errcode = 'P0002'; end if;
  if exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and finished_at is null) then
    raise exception 'vehicle_already_in_maintenance' using errcode = '23505';
  end if;
  update maintenance_orders set finished_at = null, stage = 4 where id = p_order;
  update vehicles set status = 'maintenance', is_running = v_running where id = v_vehicle;
end $$;

create or replace function cancel_maintenance(p_order uuid) returns void
language plpgsql set search_path = public as $$
declare v_vehicle uuid; v_open boolean;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select vehicle_id into v_vehicle from maintenance_orders where id = p_order;
  if v_vehicle is null then raise exception 'order_not_found' using errcode = 'P0002'; end if;
  perform 1 from vehicles where id = v_vehicle for update;
  select finished_at is null into v_open from maintenance_orders where id = p_order for update;
  if v_open is null then raise exception 'order_not_found' using errcode = 'P0002'; end if;
  delete from maintenance_orders where id = p_order;
  if v_open and not exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and finished_at is null) then
    update vehicles set status = 'ready', is_running = true where id = v_vehicle and status = 'maintenance';
  end if;
end $$;

-- 3. History must not vanish through a cascade the caller cannot even see.
--    Unit managers cannot read letters/orders (RLS) yet could delete the vehicle and cascade them away.
create function vehicles_delete_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from maintenance_orders where vehicle_id = old.id and finished_at is null) then
    raise exception 'vehicle_in_maintenance' using errcode = '23503';
  end if;
  if (select my_station()) is not null
     and (exists (select 1 from maintenance_orders where vehicle_id = old.id) or exists (select 1 from letters where vehicle_id = old.id)) then
    raise exception 'vehicle_has_history' using errcode = '42501';
  end if;
  return old;
end $$;
revoke execute on function vehicles_delete_guard() from public, anon, authenticated;
create trigger vehicles_delete_guard before delete on vehicles for each row execute function vehicles_delete_guard();

-- 4. Letters: a letter linked to a work order stays on that order's vehicle; a letter that has replies stays outgoing.
create function letters_link_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if new.vehicle_id is distinct from old.vehicle_id and exists (select 1 from maintenance_orders o where o.letter_id = new.id) then
    raise exception 'letter_linked_to_order' using errcode = '23514';
  end if;
  if new.direction = 'in' and old.direction = 'out' and exists (select 1 from letters c where c.reply_to = new.id) then
    raise exception 'letter_has_replies' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function letters_link_guard() from public, anon, authenticated;
create trigger letters_link_guard before update of vehicle_id, direction on letters for each row execute function letters_link_guard();
-- NOTE for the app: saveLetter moves replies to the new vehicle AFTER updating the parent. With this guard the parent
-- update must still be allowed (replies are not linked to orders), so no app change is required.

-- 5. A photo row can only point into its own vehicle's folder (the app already checks it; RLS lets a unit manager bypass the app).
alter table vehicle_photos add constraint vehicle_photos_path_own check (path like 'vehicles/' || vehicle_id::text || '/%') not valid;
-- (No equivalent for letter_files: after 0007 a moved reply scan keeps its ORIGINAL letter folder, so path is not <letter_id>/... by design.)
