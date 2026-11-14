-- Defence in depth for the single-user model: being "authenticated" is not enough.
-- app_metadata can only be written server-side (service role / SQL), never by a user,
-- so open sign-ups cannot grant access. Grant it with:
--   update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}' where email = '<owner email>';
create function is_admin() returns boolean
language sql stable set search_path = public as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'admin'
$$;
grant execute on function is_admin() to authenticated;

drop policy auth_all on vehicle_types;
drop policy auth_all on stations;
drop policy auth_all on vehicles;
drop policy auth_all on maintenance_orders;

create policy admin_all on vehicle_types for all to authenticated using ((select is_admin())) with check ((select is_admin()));
create policy admin_all on stations for all to authenticated using ((select is_admin())) with check ((select is_admin()));
create policy admin_all on vehicles for all to authenticated using ((select is_admin())) with check ((select is_admin()));
create policy admin_all on maintenance_orders for all to authenticated using ((select is_admin())) with check ((select is_admin()));
