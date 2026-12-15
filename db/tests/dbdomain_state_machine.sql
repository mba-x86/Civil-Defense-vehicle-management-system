-- dbdomain: maintenance state machine + letter integrity checks. Runs in a transaction and ROLLS BACK.
-- Usage: psql -v ON_ERROR_STOP=1 -d <db> -f db/tests/dbdomain_state_machine.sql   (needs seeded units/types)
-- Each line prints PASS/FAIL against the EXPECTED behaviour; FAIL lines are findings (see audit report DBDOMAIN-xx).
begin;
create temp table r(n int generated always as identity, k text, v text) on commit drop;
grant all on r to authenticated;
create temp table ctx as select (select id from stations order by name limit 1) st, (select id from vehicle_types limit 1) ty;
grant all on ctx to authenticated;
insert into vehicles (code, type_id, station_id) select 'QA-dbdomain-' || g, ty, st from ctx, generate_series(1, 6) g;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated',
  'app_metadata', json_build_object('role', 'admin'))::text, true);
set local role authenticated;
-- t(label, sql, expected): expected is 'ok' or a SQLSTATE; records PASS/FAIL.
create or replace function pg_temp.t(label text, q text, expect text default 'ok') returns void language plpgsql as $$
declare got text := 'ok'; n int; begin
  begin execute q; get diagnostics n = row_count; if n = 0 and q ~* '^select 1 ' then got := 'norows'; end if; set constraints all immediate; set constraints all deferred;
  exception when others then got := sqlstate; end;
  insert into r(k, v) values (label, case when got = any(string_to_array(expect, '|')) then 'PASS' else 'FAIL expected ' || expect || ' got ' || got end);
end $$;
create or replace function pg_temp.veh(i int) returns uuid language sql as $$ select id from vehicles where code = 'QA-dbdomain-' || i $$;
create or replace function pg_temp.ord(i int, fin boolean default false) returns uuid language sql as $$
  select id from maintenance_orders where vehicle_id = pg_temp.veh(i) and (finished_at is not null) = fin order by started_at desc limit 1 $$;
create or replace function pg_temp.inv() returns text language sql as $$
  select coalesce(string_agg(code || ':' || status, ','), 'none') from (
    select v.code, v.status from vehicles v where v.code like 'QA-dbdomain-%'
      and ((v.status = 'maintenance') <> exists (select 1 from maintenance_orders o where o.vehicle_id = v.id and o.finished_at is null))) x $$;

-- legal flow
select pg_temp.t('start vehicle1', $q$select start_maintenance(pg_temp.veh(1),'corrective','normal','desc ok',null,null,false,null)$q$);
select pg_temp.t('start vehicle1 again (already open) -> 23505', $q$select start_maintenance(pg_temp.veh(1),'corrective','normal','desc ok',null,null)$q$, '23505');
select pg_temp.t('stage 3', $q$select set_maintenance_stage(pg_temp.ord(1), 3::smallint)$q$);
select pg_temp.t('stage 0 -> 22023', $q$select set_maintenance_stage(pg_temp.ord(1), 0::smallint)$q$, '22023');
select pg_temp.t('stage 6 -> 22023', $q$select set_maintenance_stage(pg_temp.ord(1), 6::smallint)$q$, '22023');
select pg_temp.t('stage on unknown order -> P0002', $q$select set_maintenance_stage(gen_random_uuid(), 2::smallint)$q$, 'P0002');
select pg_temp.t('running yes while open', $q$select set_maintenance_running(pg_temp.ord(1), true)$q$);
select pg_temp.t('vehicle is_running follows order', $q$select 1 from vehicles where id = pg_temp.veh(1) and is_running$q$);
select pg_temp.t('finish', $q$select finish_maintenance(pg_temp.ord(1), '2027-01-01')$q$);
select pg_temp.t('finish twice -> P0002', $q$select finish_maintenance(pg_temp.ord(1, true), null)$q$, 'P0002');
select pg_temp.t('stage on finished order -> P0002', $q$select set_maintenance_stage(pg_temp.ord(1, true), 2::smallint)$q$, 'P0002');
select pg_temp.t('running on finished order -> P0002', $q$select set_maintenance_running(pg_temp.ord(1, true), true)$q$, 'P0002');
select pg_temp.t('vehicle ready+running after finish', $q$select 1 from vehicles where id = pg_temp.veh(1) and status='ready' and is_running and next_service_date='2027-01-01'$q$);
select pg_temp.t('reopen finished', $q$select reopen_maintenance(pg_temp.ord(1, true))$q$);
select pg_temp.t('reopen an open order -> P0002', $q$select reopen_maintenance(pg_temp.ord(1))$q$, 'P0002');
-- 0023: a reopened order was finished once, so it is history and cannot be deleted; it is finished again instead.
select pg_temp.t('cancel a reopened order -> 23514', $q$select cancel_maintenance(pg_temp.ord(1))$q$, '23514');
select pg_temp.t('finish the reopened order', $q$select finish_maintenance(pg_temp.ord(1), null)$q$);
select pg_temp.t('vehicle1 back to ready after finishing again', $q$select 1 from vehicles where id = pg_temp.veh(1) and status='ready' and is_running$q$);
-- reopen when another order is open
select pg_temp.t('v2 start', $q$select start_maintenance(pg_temp.veh(2),'periodic','high','first job',null,null)$q$);
select pg_temp.t('v2 finish', $q$select finish_maintenance(pg_temp.ord(2), null)$q$);
select pg_temp.t('v2 start second', $q$select start_maintenance(pg_temp.veh(2),'periodic','high','second job',null,null)$q$);
select pg_temp.t('v2 reopen OLD order while another open -> 23505', $q$select reopen_maintenance((select id from maintenance_orders where vehicle_id=pg_temp.veh(2) and finished_at is not null))$q$, '23505');
select pg_temp.t('v2 finish second', $q$select finish_maintenance(pg_temp.ord(2), null)$q$);
-- cancel of a FINISHED order is refused (0023) and does not touch the vehicle
select pg_temp.t('v2 start third', $q$select start_maintenance(pg_temp.veh(2),'periodic','high','third job',null,null)$q$);
select pg_temp.t('v2 cancel a finished (old) order while 3rd open -> 23514', $q$select cancel_maintenance((select id from maintenance_orders where vehicle_id=pg_temp.veh(2) and finished_at is not null limit 1))$q$, '23514');
select pg_temp.t('v2 still maintenance after cancelling finished order', $q$select 1 from vehicles where id = pg_temp.veh(2) and status='maintenance'$q$);
select pg_temp.t('v2 finish third', $q$select finish_maintenance(pg_temp.ord(2), null)$q$);
select pg_temp.t('v2 reopen older finished order (documented behaviour: allowed)', $q$select reopen_maintenance((select id from maintenance_orders where vehicle_id=pg_temp.veh(2) and finished_at is not null order by started_at limit 1))$q$);
-- bad inputs
select pg_temp.t('start unknown vehicle -> P0002', $q$select start_maintenance(gen_random_uuid(),'corrective','normal','desc ok',null,null)$q$, 'P0002');
select pg_temp.t('start with 2-char description -> 23514', $q$select start_maintenance(pg_temp.veh(3),'corrective','normal','ab',null,null)$q$, '23514');
-- running flag rules
select pg_temp.t('v3 set out_of_service+running=true -> 23514', $q$update vehicles set status='out_of_service', is_running=true where id=pg_temp.veh(3)$q$, '23514');
select pg_temp.t('v3 set ready+running=false -> 23514', $q$update vehicles set status='ready', is_running=false where id=pg_temp.veh(3)$q$, '23514');
-- DIRECT status edits that bypass the workflow (current schema does not prevent them -> FAIL lines are DBDOMAIN findings)
select pg_temp.t('v4: direct status=maintenance without open order is REJECTED (expected 23514)', $q$update vehicles set status='maintenance', is_running=false where id=pg_temp.veh(4)$q$, '23514');
select pg_temp.t('v5 start', $q$select start_maintenance(pg_temp.veh(5),'corrective','normal','desc ok',null,null)$q$);
select pg_temp.t('v5: status=ready while an order is open is REJECTED (expected 23514)', $q$update vehicles set status='ready', is_running=true where id=pg_temp.veh(5)$q$, '23514');
-- letter/maintenance link integrity
insert into letters (id, vehicle_id, subject, letter_date) values ('00000000-0000-0000-0000-00000000dd01', pg_temp.veh(6), 'QA out letter', '2026-01-01');
insert into letters (id, vehicle_id, subject, letter_date) values ('00000000-0000-0000-0000-00000000dd02', pg_temp.veh(3), 'QA out letter other vehicle', '2026-01-01');
select pg_temp.t('send v6 with letter of v3 -> P0002', $q$select start_maintenance(pg_temp.veh(6),'corrective','normal','desc ok',null,null,false,'00000000-0000-0000-0000-00000000dd02')$q$, 'P0002');
select pg_temp.t('send v6 with own letter', $q$select start_maintenance(pg_temp.veh(6),'corrective','normal','desc ok',null,null,false,'00000000-0000-0000-0000-00000000dd01')$q$);
select pg_temp.t('move a letter linked to an order onto another vehicle is REJECTED (expected 23514)', $q$update letters set vehicle_id = pg_temp.veh(3) where id='00000000-0000-0000-0000-00000000dd01'$q$, '23514');
update letters set vehicle_id = pg_temp.veh(6) where id='00000000-0000-0000-0000-00000000dd01';  -- restore if the previous line was allowed
-- reply linkage
insert into letters (id, vehicle_id, subject, direction, status, reply_to, letter_date) values ('00000000-0000-0000-0000-00000000dd03', pg_temp.veh(6), 'QA reply', 'in', 'received', '00000000-0000-0000-0000-00000000dd01', '2026-01-05');
select pg_temp.t('parent becomes replied', $q$select 1 from letters where id='00000000-0000-0000-0000-00000000dd01' and status='replied'$q$);
select pg_temp.t('reply on other vehicle -> P0002', $q$insert into letters (vehicle_id, subject, direction, status, reply_to) values (pg_temp.veh(3),'QA bad reply','in','received','00000000-0000-0000-0000-00000000dd01')$q$, 'P0002');
select pg_temp.t('reply to incoming -> P0002', $q$insert into letters (vehicle_id, subject, direction, status, reply_to) values (pg_temp.veh(6),'QA bad reply','in','received','00000000-0000-0000-0000-00000000dd03')$q$, 'P0002');
select pg_temp.t('out letter with reply_to -> 23514', $q$insert into letters (vehicle_id, subject, reply_to) values (pg_temp.veh(6),'QA bad out reply','00000000-0000-0000-0000-00000000dd01')$q$, '23514');
select pg_temp.t('self reply -> P0002', $q$update letters set reply_to = id where id='00000000-0000-0000-0000-00000000dd03'$q$, 'P0002');
select pg_temp.t('direction/status mismatch -> 23514', $q$insert into letters (vehicle_id, subject, direction, status) values (pg_temp.veh(6),'QA mismatch','in','pending')$q$, '23514');
select pg_temp.t('turn an answered out letter into incoming while replies exist is REJECTED (expected 23514)', $q$update letters set direction='in', status='received' where id='00000000-0000-0000-0000-00000000dd01'$q$, '23514');
update letters set direction='out', status='replied' where id='00000000-0000-0000-0000-00000000dd01' and direction='in'; -- restore if allowed
select pg_temp.t('delete reply -> parent pending again', $q$delete from letters where id='00000000-0000-0000-0000-00000000dd03'$q$);
select pg_temp.t('parent pending', $q$select 1 from letters where id='00000000-0000-0000-0000-00000000dd01' and status='pending'$q$);
select pg_temp.t('delete letter linked to open order keeps the order (letter_id nulled)', $q$delete from letters where id='00000000-0000-0000-0000-00000000dd01'$q$);
select pg_temp.t('invariant: vehicle in maintenance iff exactly one open order', $q$select 1 where pg_temp.inv() = 'none'$q$);
select 'INVARIANT_VIOLATIONS', pg_temp.inv();
reset role;
select k, v from r order by n;
rollback;
