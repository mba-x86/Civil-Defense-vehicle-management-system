-- Removing a work order (entered by mistake). The workshop it pointed to stays in the directory;
-- its state is derived from the orders that still reference it.
create function cancel_maintenance(p_order uuid) returns void
language plpgsql set search_path = public as $$
declare v_vehicle uuid; v_open boolean;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select vehicle_id, finished_at is null into v_vehicle, v_open from maintenance_orders where id = p_order for update;
  if v_vehicle is null then raise exception 'order_not_found' using errcode = 'P0002'; end if;
  delete from maintenance_orders where id = p_order;
  if v_open and not exists (select 1 from maintenance_orders where vehicle_id = v_vehicle and finished_at is null) then
    update vehicles set status = 'ready', is_running = true where id = v_vehicle and status = 'maintenance';
  end if;
end $$;
revoke all on function cancel_maintenance(uuid) from public, anon;
grant execute on function cancel_maintenance(uuid) to authenticated;
