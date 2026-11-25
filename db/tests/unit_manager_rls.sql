-- Permission audit for a unit manager. Runs inside a transaction and rolls back; safe on production.
-- Usage: paste into the Supabase SQL editor (or execute_sql). Every line should read OK for own unit and BLOCKED / rows=0 otherwise.
begin;
create temp table r(n int generated always as identity, k text, v text) on commit drop;
create temp table ids as select
  (select id from stations order by name limit 1) mine, (select id from stations order by name desc limit 1) other,
  (select id from vehicle_types limit 1) t, (select id from workshops limit 1) w;
alter table ids add column mv uuid, add column ov uuid;
update ids set mv = (select id from vehicles where station_id = ids.mine and status <> 'maintenance' limit 1),
               ov = (select id from vehicles where station_id = ids.other and status <> 'maintenance' limit 1);
grant all on r, ids to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated',
  'app_metadata', json_build_object('role', 'unit_manager', 'station_id', (select mine from ids)))::text, true);
set local role authenticated;
create or replace function pg_temp.t(label text, q text) returns void language plpgsql as $$
declare n int; begin
  execute q; get diagnostics n = row_count; insert into r(k, v) values (label, 'OK rows=' || n);
exception when others then insert into r(k, v) values (label, 'BLOCKED: ' || left(sqlerrm, 70)); end $$;
select pg_temp.t('add vehicle to own unit (expect OK rows=1)', format($q$insert into vehicles (code, type_id, station_id) values ('QA-1', %L, %L)$q$, (select t from ids), (select mine from ids)));
select pg_temp.t('add vehicle to other unit (expect BLOCKED)', format($q$insert into vehicles (code, type_id, station_id) values ('QA-2', %L, %L)$q$, (select t from ids), (select other from ids)));
select pg_temp.t('edit own vehicle (expect OK rows=1)', format($q$update vehicles set notes = 'qa' where id = %L$q$, (select mv from ids)));
select pg_temp.t('edit other unit vehicle (expect rows=0)', format($q$update vehicles set notes = 'qa' where id = %L$q$, (select ov from ids)));
select pg_temp.t('move own vehicle to other unit (expect BLOCKED)', format($q$update vehicles set station_id = %L where id = %L$q$, (select other from ids), (select mv from ids)));
select pg_temp.t('delete other unit vehicle (expect rows=0)', format($q$delete from vehicles where id = %L$q$, (select ov from ids)));
select pg_temp.t('maintenance on other unit vehicle (expect BLOCKED)', format($q$select start_maintenance(%L, 'corrective', 'normal', 'اختبار الصلاحيات', null, null)$q$, (select ov from ids)));
select pg_temp.t('send own vehicle to maintenance (expect BLOCKED)', format($q$select start_maintenance(%L, 'corrective', 'normal', 'اختبار الصلاحيات', null, null)$q$, (select mv from ids)));
select pg_temp.t('set own vehicle status to maintenance (expect BLOCKED)', format($q$update vehicles set status = 'maintenance' where id = %L$q$, (select mv from ids)));
select pg_temp.t('letter on other unit vehicle (expect BLOCKED)', format($q$insert into letters (vehicle_id, subject) values (%L, 'اختبار')$q$, (select ov from ids)));
select pg_temp.t('read own unit letters (expect rows=0)', $q$select 1 from letters$q$);
select pg_temp.t('read own unit maintenance (expect rows=0)', $q$select 1 from maintenance_orders$q$);
select pg_temp.t('add vehicle type (expect BLOCKED)', $q$insert into vehicle_types (name) values ('QA type')$q$);
select pg_temp.t('add unit (expect BLOCKED)', $q$insert into stations (name) values ('QA unit')$q$);
select pg_temp.t('edit workshop (expect rows=0)', format($q$update workshops set phone = '000000' where id = %L$q$, (select w from ids)));
select pg_temp.t('list users (expect BLOCKED)', $q$select * from admin_list_users()$q$);
select pg_temp.t('read other unit vehicles (expect rows=0)', format($q$select 1 from vehicles where station_id = %L$q$, (select other from ids)));
reset role;
select k, v from r order by n;
rollback;
