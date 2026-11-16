-- Roles. Both live in auth app_metadata (writable only with the secret key / SQL, never by the user):
--   {"role":"admin"}                                  full access (existing owner account)
--   {"role":"unit_manager","station_id":"<uuid>"}     manages only that unit's vehicles and their records
create function my_station() returns uuid
language sql stable set search_path = public as $$
  select case when (select auth.jwt()) -> 'app_metadata' ->> 'role' = 'unit_manager'
    then nullif((select auth.jwt()) -> 'app_metadata' ->> 'station_id', '')::uuid end
$$;
grant execute on function my_station() to authenticated;

-- True when the vehicle belongs to the caller's unit (unit managers only).
create function in_my_station(p_vehicle uuid) returns boolean
language sql stable set search_path = public as $$
  select exists (select 1 from vehicles v where v.id = p_vehicle and v.station_id = (select my_station()))
$$;
grant execute on function in_my_station(uuid) to authenticated;

create policy unit_read on vehicle_types for select to authenticated using ((select my_station()) is not null);
create policy unit_read on stations for select to authenticated using (id = (select my_station()));
create policy unit_all on vehicles for all to authenticated
  using (station_id = (select my_station())) with check (station_id = (select my_station()));
create policy unit_all on maintenance_orders for all to authenticated
  using ((select my_station()) is not null and in_my_station(vehicle_id))
  with check ((select my_station()) is not null and in_my_station(vehicle_id));
create policy unit_all on maintenance_stage_notes for all to authenticated
  using ((select my_station()) is not null and exists (select 1 from maintenance_orders o where o.id = order_id and in_my_station(o.vehicle_id)))
  with check ((select my_station()) is not null and exists (select 1 from maintenance_orders o where o.id = order_id and in_my_station(o.vehicle_id)));
create policy unit_all on letters for all to authenticated
  using ((select my_station()) is not null and in_my_station(vehicle_id))
  with check ((select my_station()) is not null and in_my_station(vehicle_id));
create policy unit_all on letter_files for all to authenticated
  using ((select my_station()) is not null and exists (select 1 from letters l where l.id = letter_id and in_my_station(l.vehicle_id)))
  with check ((select my_station()) is not null and exists (select 1 from letters l where l.id = letter_id and in_my_station(l.vehicle_id)));

-- Letter scans live under <letter_id>/…. New letters upload before the row exists, so an unused folder may be written to.
create policy letters_unit_rw on storage.objects for select to authenticated
  using (bucket_id = 'letters' and (select public.my_station()) is not null and exists (
    select 1 from public.letters l where l.id::text = (storage.foldername(name))[1] and public.in_my_station(l.vehicle_id)));
create policy letters_unit_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'letters' and (select public.my_station()) is not null and (
    not exists (select 1 from public.letters l where l.id::text = (storage.foldername(name))[1])
    or exists (select 1 from public.letters l where l.id::text = (storage.foldername(name))[1] and public.in_my_station(l.vehicle_id))));
create policy letters_unit_del on storage.objects for delete to authenticated
  using (bucket_id = 'letters' and (select public.my_station()) is not null and exists (
    select 1 from public.letters l where l.id::text = (storage.foldername(name))[1] and public.in_my_station(l.vehicle_id)));
