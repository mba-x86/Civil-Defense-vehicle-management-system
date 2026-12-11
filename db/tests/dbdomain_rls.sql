-- dbdomain: RLS / role matrix for ALL tables incl. vehicle_photos, cascade side effects. Rolls back.
-- Usage: psql -v ON_ERROR_STOP=1 -d <db> -f db/tests/dbdomain_rls.sql   (needs seeded units/types; creates QA-dbdomain-* rows inside the transaction)
-- Output: PASS/FAIL against the EXPECTED behaviour. A FAIL is a finding (see report).
begin;
create temp table r(n int generated always as identity, k text, v text) on commit drop;
create temp table ctx(sa uuid, sb uuid, ty uuid, va uuid, vb uuid, vam uuid, la uuid, oa uuid, ws uuid, pa uuid);
grant all on r, ctx to authenticated, anon;
insert into stations (name) values ('QA-dbdomain-A'), ('QA-dbdomain-B');
insert into vehicle_types (name) values ('QA-dbdomain-type');
insert into workshops (name, phone, address) values ('QA-dbdomain-ws', '0590000000', 'addr');
insert into ctx (sa, sb, ty, ws) select (select id from stations where name='QA-dbdomain-A'), (select id from stations where name='QA-dbdomain-B'),
  (select id from vehicle_types where name='QA-dbdomain-type'), (select id from workshops where name='QA-dbdomain-ws');
insert into vehicles (code, type_id, station_id) select 'QA-dbdomain-VA', ty, sa from ctx;
insert into vehicles (code, type_id, station_id) select 'QA-dbdomain-VB', ty, sb from ctx;
insert into vehicles (code, type_id, station_id) select 'QA-dbdomain-VAM', ty, sa from ctx;
update ctx set va = (select id from vehicles where code='QA-dbdomain-VA'), vb = (select id from vehicles where code='QA-dbdomain-VB'), vam = (select id from vehicles where code='QA-dbdomain-VAM');
insert into letters (vehicle_id, subject, letter_date) select vam, 'QA-dbdomain letter', '2026-01-01' from ctx;
update ctx set la = (select id from letters where subject='QA-dbdomain letter');
insert into letter_files (letter_id, kind, path, name, size, mime) select la, 'letter', la || '/x.pdf', 'x.pdf', 5, 'application/pdf' from ctx;
select start_maintenance(vam, 'corrective', 'normal', 'QA desc', null, null, false, la) from ctx;
update ctx set oa = (select id from maintenance_orders where vehicle_id = vam);
insert into maintenance_stage_notes (order_id, stage, note) select oa, 1, 'QA note' from ctx;
insert into vehicle_photos (vehicle_id, path, size, mime) select va, 'vehicles/' || va || '/p1.jpg', 10, 'image/jpeg' from ctx;
insert into vehicle_photos (vehicle_id, path, size, mime) select vb, 'vehicles/' || vb || '/p2.jpg', 10, 'image/jpeg' from ctx;

create or replace function pg_temp.t(label text, q text, expect text default 'ok') returns void language plpgsql as $$
declare got text := 'ok'; n int; begin
  begin execute q; get diagnostics n = row_count; if n = 0 then got := 'rows0'; end if;
  exception when others then got := sqlstate; end;
  insert into r(k, v) values (label, case when got = any(string_to_array(expect, '|')) then 'PASS' else 'FAIL expected ' || expect || ' got ' || got end);
end $$;
create or replace function pg_temp.as_role(kind text, st uuid default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case kind
    when 'admin' then json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'app_metadata', json_build_object('role', 'admin'))::text
    when 'unit' then json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'app_metadata', json_build_object('role', 'unit_manager', 'station_id', st))::text
    when 'norole' then json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'app_metadata', json_build_object())::text
    when 'badunit' then json_build_object('sub', gen_random_uuid(), 'role', 'authenticated', 'app_metadata', json_build_object('role', 'unit_manager'))::text
    else '' end, true);
  perform set_config('role', case when kind = 'anon' then 'anon' else 'authenticated' end, true);
end $$;

-- ===== NO ROLE / ANON / unit manager without station: must see and change nothing =====
-- (set_config('role') works inside a plpgsql function, so we switch with it and reset between blocks)
do $$ declare t text; begin
  foreach t in array array['vehicle_types','stations','vehicles','maintenance_orders','maintenance_stage_notes','letters','letter_files','workshops','vehicle_photos'] loop
    perform pg_temp.as_role('norole');
    execute format($f$insert into r(k, v) values (%L, (select case when count(*) = 0 then 'PASS' else 'FAIL sees ' || count(*) end from %I))$f$, 'norole reads ' || t || ' -> 0 rows', t);
    perform pg_temp.as_role('badunit');
    execute format($f$insert into r(k, v) values (%L, (select case when count(*) = 0 then 'PASS' else 'FAIL sees ' || count(*) end from %I))$f$, 'unit_manager w/o station reads ' || t || ' -> 0 rows', t);
    reset role;
  end loop;
end $$;
reset role;
select pg_temp.as_role('anon');
select pg_temp.t('anon select vehicles -> 42501', 'select 1 from vehicles', '42501');
select pg_temp.t('anon call is_admin -> 42501 (no schema auth usage)', 'select is_admin()', '42501');
select pg_temp.t('anon call start_maintenance -> 42501', $q$select start_maintenance(gen_random_uuid(),'corrective','normal','xxx',null,null)$q$, '42501');
reset role;

-- ===== unit manager of station A =====
select pg_temp.as_role('unit', (select sa from ctx));
select pg_temp.t('unit sees own vehicles (VA, VAM)', $q$select 1 from vehicles where code in ('QA-dbdomain-VA','QA-dbdomain-VAM')$q$);
select pg_temp.t('unit does NOT see station B vehicle -> rows0', $q$select 1 from vehicles where code='QA-dbdomain-VB'$q$, 'rows0');
select pg_temp.t('unit sees only own station row', $q$select 1 from stations where name='QA-dbdomain-B'$q$, 'rows0');
select pg_temp.t('unit reads vehicle_types', $q$select 1 from vehicle_types$q$);
select pg_temp.t('unit reads workshops -> rows0', $q$select 1 from workshops$q$, 'rows0');
select pg_temp.t('unit reads letters of own vehicle -> rows0', $q$select 1 from letters$q$, 'rows0');
select pg_temp.t('unit reads letter_files -> rows0', $q$select 1 from letter_files$q$, 'rows0');
select pg_temp.t('unit reads maintenance_orders -> rows0', $q$select 1 from maintenance_orders$q$, 'rows0');
select pg_temp.t('unit reads maintenance_stage_notes -> rows0', $q$select 1 from maintenance_stage_notes$q$, 'rows0');
select pg_temp.t('unit reads own vehicle photo', $q$select 1 from vehicle_photos where path like '%p1.jpg'$q$);
select pg_temp.t('unit does not read other unit photo -> rows0', $q$select 1 from vehicle_photos where path like '%p2.jpg'$q$, 'rows0');
select pg_temp.t('unit inserts photo on own vehicle', $q$insert into vehicle_photos (vehicle_id, path, size, mime) select va, 'vehicles/' || va || '/p3.jpg', 10, 'image/jpeg' from ctx$q$);
select pg_temp.t('unit inserts photo on other unit vehicle -> 42501', $q$insert into vehicle_photos (vehicle_id, path, size, mime) select vb, 'vehicles/' || vb || '/p4.jpg', 10, 'image/jpeg' from ctx$q$, '42501');
select pg_temp.t('unit inserts photo row pointing into ANOTHER vehicle''s folder is REJECTED (expected 23514)', $q$insert into vehicle_photos (vehicle_id, path, size, mime) select va, 'vehicles/' || vb || '/p2.jpg.x', 10, 'image/jpeg' from ctx$q$, '23514');
select pg_temp.t('unit moves photo to other unit vehicle -> 42501', $q$update vehicle_photos set vehicle_id = (select vb from ctx) where path like '%p3.jpg'$q$, '42501');
select pg_temp.t('unit deletes other unit photo -> rows0', $q$delete from vehicle_photos where path like '%p2.jpg'$q$, 'rows0');
select pg_temp.t('unit inserts workshop -> 42501', $q$insert into workshops (name, phone, address) values ('QA-dbdomain-ws2','0590000001','a1b')$q$, '42501');
select pg_temp.t('unit inserts letter -> 42501', $q$insert into letters (vehicle_id, subject) select va, 'QA-dbdomain l2' from ctx$q$, '42501');
select pg_temp.t('unit inserts stage note -> 42501', $q$insert into maintenance_stage_notes (order_id, stage, note) select oa, 1, 'x' from ctx$q$, '42501');
select pg_temp.t('unit set stage/finish/reopen/cancel/running on order -> rows0/P0002', $q$select finish_maintenance((select oa from ctx), null)$q$, 'P0002');
select pg_temp.t('unit cancel_maintenance -> 42501', $q$select cancel_maintenance((select oa from ctx))$q$, '42501');
select pg_temp.t('unit set_maintenance_stage -> P0002', $q$select set_maintenance_stage((select oa from ctx), 2::smallint)$q$, 'P0002');
select pg_temp.t('unit set_maintenance_running -> P0002', $q$select set_maintenance_running((select oa from ctx), true)$q$, 'P0002');
select pg_temp.t('unit reopen_maintenance -> P0002', $q$select reopen_maintenance((select oa from ctx))$q$, 'P0002');
select pg_temp.t('unit start_maintenance on own vehicle -> 42501', $q$select start_maintenance((select va from ctx),'corrective','normal','QA desc',null,null)$q$, '42501');
select pg_temp.t('unit edits status of vehicle in maintenance -> 42501', $q$update vehicles set status='ready', is_running=true where code='QA-dbdomain-VAM'$q$, '42501');
select pg_temp.t('unit edits is_running of vehicle in maintenance -> 42501', $q$update vehicles set is_running=true where code='QA-dbdomain-VAM'$q$, '42501');
select pg_temp.t('unit can add admin_list_users? -> 42501', $q$select * from admin_list_users()$q$, '42501');
select pg_temp.t('unit calls admin_delete_user -> 42501', $q$select admin_delete_user(gen_random_uuid())$q$, '42501');
select pg_temp.t('unit deletes own vehicle that is IN MAINTENANCE and has letters+scans: expected REJECTED (23503/42501), cascade would destroy admin-only data', $q$delete from vehicles where code='QA-dbdomain-VAM'$q$, '42501|23503');
reset role;
select 'after unit delete: vehicle exists', count(*) from vehicles where code='QA-dbdomain-VAM';
select 'after unit delete: letters left', count(*) from letters where subject='QA-dbdomain letter';
select 'after unit delete: letter_files left', count(*) from letter_files f where f.size = 5 and f.name = 'x.pdf';
select 'after unit delete: orders left', count(*) from maintenance_orders where description='QA desc';

-- ===== admin: everything works =====
select pg_temp.as_role('admin');
select pg_temp.t('admin sees all vehicles', $q$select 1 from vehicles where code='QA-dbdomain-VB'$q$);
select pg_temp.t('admin edits workshop', $q$update workshops set notes='n' where name='QA-dbdomain-ws'$q$);
select pg_temp.t('admin delete station in use -> 23503', $q$delete from stations where name='QA-dbdomain-B'$q$, '23503');
select pg_temp.t('admin delete type in use -> 23503', $q$delete from vehicle_types where name='QA-dbdomain-type'$q$, '23503');
reset role;
select k, v from r order by n;
rollback;
