-- A unit that still has unit managers cannot be deleted (audit INT-10, first reported as DBDOMAIN-08).
-- A manager's unit lives in auth.users.raw_app_meta_data ->> 'station_id', which no foreign key can protect: deleting the unit left
-- the account signed in to an empty unit, where adding a vehicle failed with a foreign-key error.

-- Existing accounts that already point to a deleted unit are REPORTED, not changed (an administrator reassigns or deletes them).
do $$
declare v_list text; v_n int;
begin
  select count(*), string_agg(u.email, ', ' order by u.email) into v_n, v_list
  from auth.users u
  where u.raw_app_meta_data ->> 'role' = 'unit_manager'
    and not exists (select 1 from stations s where s.id::text = u.raw_app_meta_data ->> 'station_id');
  if v_n > 0 then
    raise warning '% unit manager account(s) belong to a unit that no longer exists: % (reassign them under الإعدادات ← المستخدمون)', v_n, v_list;
  end if;
end $$;

create function stations_managers_guard() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  if exists (select 1 from auth.users u where u.raw_app_meta_data ->> 'role' = 'unit_manager'
             and u.raw_app_meta_data ->> 'station_id' = old.id::text) then
    raise exception 'station_has_managers' using errcode = '23503';
  end if;
  return old;
end $$;
revoke execute on function stations_managers_guard() from public, anon, authenticated;
create trigger stations_managers_guard before delete on stations for each row execute function stations_managers_guard();

-- Admins see, per unit, how many manager accounts it has (the settings page disables «حذف» for those units).
create function admin_unit_managers() returns table (station_id uuid, managers int)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select (u.raw_app_meta_data ->> 'station_id')::uuid, count(*)::int
    from auth.users u
    where u.raw_app_meta_data ->> 'role' = 'unit_manager' and nullif(u.raw_app_meta_data ->> 'station_id', '') is not null
    group by 1;
end $$;
revoke all on function admin_unit_managers() from public, anon;
grant execute on function admin_unit_managers() to authenticated;
