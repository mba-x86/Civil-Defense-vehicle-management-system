-- Sending a vehicle to maintenance (and running the work order) is reserved to the system admin.
-- Unit managers keep read access to their own unit's maintenance records.
drop policy unit_all on maintenance_orders;
drop policy unit_all on maintenance_stage_notes;
create policy unit_read on maintenance_orders for select to authenticated
  using ((select my_station()) is not null and in_my_station(vehicle_id));
create policy unit_read on maintenance_stage_notes for select to authenticated
  using ((select my_station()) is not null and exists (select 1 from maintenance_orders o where o.id = order_id and in_my_station(o.vehicle_id)));

-- Unit managers can edit their vehicles, but the maintenance state belongs to the maintenance workflow.
create function vehicles_unit_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if (select my_station()) is null then return new; end if;
  if tg_op = 'INSERT' and new.status = 'maintenance' then
    raise exception 'maintenance_admin_only' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.status is distinct from old.status) and (new.status = 'maintenance' or old.status = 'maintenance') then
    raise exception 'maintenance_admin_only' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.status = 'maintenance' and new.is_running is distinct from old.is_running then
    raise exception 'maintenance_admin_only' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger vehicles_unit_guard before insert or update of status, is_running on vehicles
  for each row execute function vehicles_unit_guard();
revoke execute on function vehicles_unit_guard() from anon, public, authenticated;
