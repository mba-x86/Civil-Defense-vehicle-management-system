-- Vehicle operating state: "does the vehicle run?" is first-class and always consistent with status.
--   ready          -> running
--   out_of_service -> not running
--   maintenance    -> either (the workshop flag, chosen when sending and changeable while open)
alter table vehicles rename column maint_running to is_running;
update vehicles set is_running = (status = 'ready') where status <> 'maintenance';
alter table vehicles alter column is_running set default true;
alter table vehicles add constraint running_matches_status check (
  status = 'maintenance' or is_running = (status = 'ready')
);

-- An incoming letter is standalone: replies to outgoing letters are recorded on the outgoing letter itself.
alter table letters add constraint incoming_has_no_reply check (
  direction = 'out' or (reply_date is null and reply_number is null and reply_note is null)
);

create or replace function start_maintenance(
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
  update vehicles set status = 'maintenance', is_running = p_running where id = p_vehicle;
  return v_id;
end $$;

create or replace function set_maintenance_running(p_order uuid, p_running boolean)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  update maintenance_orders set running = p_running
    where id = p_order and finished_at is null returning vehicle_id into v_vehicle;
  if v_vehicle is null then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  update vehicles set is_running = p_running where id = v_vehicle;
end $$;

create or replace function finish_maintenance(p_order uuid, p_next_service date)
returns void language plpgsql set search_path = public as $$
declare v_vehicle uuid;
begin
  update maintenance_orders set finished_at = now(), stage = 5
    where id = p_order and finished_at is null returning vehicle_id into v_vehicle;
  if v_vehicle is null then raise exception 'order_not_open' using errcode = 'P0002'; end if;
  update vehicles set status = 'ready', is_running = true,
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
  update vehicles set status = 'maintenance', is_running = v_running where id = v_vehicle;
end $$;
