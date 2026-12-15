-- Integrity fixes of Dec 2026 (migrations 0021-0024; docs/audit/REPORT-integrity-2026-12.md).
-- Runs in one transaction and rolls back (needs the seed units and an admin who is the Main Administrator; creates its own vehicles).
-- Output: one row per check; the last line must read failed = 0.
begin;
create temp table res(n int generated always as identity, label text, ok boolean, detail text) on commit drop;
create temp table ctx(main_id uuid, um_id uuid, st uuid, st_empty uuid, t uuid, ws uuid,
  v_arch uuid, v_out uuid, v_hist uuid, v_link uuid, v_other uuid,
  l_arch uuid, o_arch uuid, o_out uuid, o_a uuid, o_b uuid, l_link uuid, l_foreign uuid, l_del uuid) on commit drop;
grant all on res, ctx to authenticated;

create function pg_temp.as_user(p_id uuid) returns void language plpgsql as $$
declare c jsonb;
begin
  reset role;
  select jsonb_build_object('sub', id, 'email', email, 'role', 'authenticated', 'app_metadata', raw_app_meta_data, 'user_metadata', raw_user_meta_data) into c from auth.users where id = p_id;
  perform set_config('request.jwt.claims', c::text, true);
  set local role authenticated;
end $$;
-- Runs a statement; returns 'OK' or the error message (only the error's first word is compared by the checks).
create function pg_temp.try(q text) returns text language plpgsql as $$
begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
create function pg_temp.chk(label text, ok boolean, detail text default null) returns void language sql as $$
  insert into res(label, ok, detail) values (label, coalesce(ok, false), detail) $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.try(text), pg_temp.chk(text, boolean, text) to authenticated;

insert into ctx (main_id, st, t) values (
  (select id from auth.users where raw_app_meta_data ->> 'main' = 'true'),
  (select id from stations order by name limit 1), (select id from vehicle_types order by name limit 1));
select pg_temp.as_user(main_id) from ctx;
insert into vehicles (code, type_id, station_id) select 'QA-ARCH', t, st from ctx;
insert into vehicles (code, type_id, station_id, status, is_running) select 'QA-OUT', t, st, 'out_of_service', false from ctx;
insert into vehicles (code, type_id, station_id) select 'QA-HIST', t, st from ctx;
insert into vehicles (code, type_id, station_id) select 'QA-LINK', t, st from ctx;
insert into vehicles (code, type_id, station_id) select 'QA-OTHER', t, st from ctx;
insert into workshops (name, phone, address) values ('QA workshop', '022222222', 'QA street');
update ctx set v_arch = (select id from vehicles where code = 'QA-ARCH'), v_out = (select id from vehicles where code = 'QA-OUT'),
  v_hist = (select id from vehicles where code = 'QA-HIST'), v_link = (select id from vehicles where code = 'QA-LINK'),
  v_other = (select id from vehicles where code = 'QA-OTHER'), ws = (select id from workshops where name = 'QA workshop');

-- ═══ INT-04 · an archived vehicle's history is frozen
insert into letters (vehicle_id, direction, subject, status) select v_arch, 'out', 'QA pending letter', 'pending' from ctx;
update ctx set l_arch = (select id from letters where subject = 'QA pending letter');
insert into letter_files (letter_id, kind, path, name, size, mime) select l_arch, 'letter', l_arch || '/00000000-0000-0000-0000-000000000001.pdf', 'a.pdf', 10, 'application/pdf' from ctx;
update ctx set o_arch = start_maintenance(v_arch, 'corrective', 'normal', 'QA archived order', 'QA workshop', null, false, null);
update maintenance_orders set workshop_id = (select ws from ctx) where id = (select o_arch from ctx);
insert into maintenance_stage_notes (order_id, stage, note) select o_arch, 1, 'QA note' from ctx;
select finish_maintenance(o_arch, null) from ctx;
select archive_vehicle(v_arch, 'QA retired') from ctx;

select pg_temp.chk('archived: edit a letter -> refused', pg_temp.try(format('update letters set subject = %L where id = %L', 'changed', l_arch)) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: delete a letter -> refused', pg_temp.try(format('delete from letters where id = %L', l_arch)) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: add a scan -> refused', pg_temp.try(format($q$insert into letter_files (letter_id, kind, path, name, size, mime) values (%L, 'letter', %L, 'b.pdf', 10, 'application/pdf')$q$, l_arch, l_arch || '/00000000-0000-0000-0000-000000000002.pdf')) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: delete a scan -> refused', pg_temp.try(format('delete from letter_files where letter_id = %L', l_arch)) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: add a stage note -> refused', pg_temp.try(format($q$insert into maintenance_stage_notes (order_id, stage, note) values (%L, 5, 'x')$q$, o_arch)) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: delete a stage note -> refused', pg_temp.try(format('delete from maintenance_stage_notes where order_id = %L', o_arch)) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: edit a finished order -> refused', pg_temp.try(format('update maintenance_orders set description = %L where id = %L', 'changed', o_arch)) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: delete a finished order -> refused', pg_temp.try(format('select cancel_maintenance(%L::uuid)', o_arch)) <> 'OK') from ctx;
select pg_temp.chk('archived: reply to its pending letter -> still refused (Q4 open)', pg_temp.try(format($q$insert into letters (vehicle_id, direction, subject, status, reply_to) values (%L, 'in', 'QA reply', 'received', %L)$q$, v_arch, l_arch)) like 'vehicle_archived%') from ctx;
select pg_temp.chk('archived: history still all there', (select count(*) from letters where vehicle_id = v_arch) = 1 and (select count(*) from letter_files where letter_id = l_arch) = 1
  and (select count(*) from maintenance_stage_notes where order_id = o_arch) = 1) from ctx;
select pg_temp.chk('a workshop used by an archived vehicle can still be deleted (link set to null by the database)', pg_temp.try(format('delete from workshops where id = %L', ws)) = 'OK') from ctx;
select pg_temp.chk('...and the archived order keeps the workshop name', (select workshop_id is null and workshop = 'QA workshop' from maintenance_orders where id = o_arch)) from ctx;
select pg_temp.chk('an archived vehicle can still be deleted with its whole history', pg_temp.try(format('delete from vehicles where id = %L', v_arch)) = 'OK') from ctx;
select pg_temp.chk('...its letters, scans, orders and notes went with it', not exists (select 1 from letters where id = (select l_arch from ctx))
  and not exists (select 1 from maintenance_orders where id = (select o_arch from ctx)));

-- ═══ INT-14 · a scan deleted with its letter keeps its vehicle in the audit trail
insert into letters (vehicle_id, direction, subject, status) select v_hist, 'in', 'QA letter to delete', 'received' from ctx;
update ctx set l_del = (select id from letters where subject = 'QA letter to delete');
insert into letter_files (letter_id, kind, path, name, size, mime) select l_del, 'letter', l_del || '/00000000-0000-0000-0000-000000000003.pdf', 'c.pdf', 10, 'application/pdf' from ctx;
select pg_temp.chk('a letter of an active vehicle can still be deleted', pg_temp.try(format('delete from letters where id = %L', l_del)) = 'OK') from ctx;
reset role;
select pg_temp.chk('audit: the cascaded scan deletion names the vehicle',
  (select vehicle_id from audit_log where entity = 'letter_files' and action = 'delete' order by id desc limit 1) = (select v_hist from ctx));
select pg_temp.as_user(main_id) from ctx;

-- ═══ INT-02 + INT-09 · deleting an order entered by mistake restores the vehicle
update ctx set o_out = start_maintenance(v_out, 'corrective', 'normal', 'QA mistaken order', null, null, false, null);
select pg_temp.chk('out of service -> maintenance: prior status remembered', (select prior_status = 'out_of_service' from maintenance_orders where id = o_out)) from ctx;
select cancel_maintenance(o_out) from ctx;
select pg_temp.chk('...deleting the order restores «out of service / stopped»', (select status = 'out_of_service' and not is_running from vehicles where id = v_out)) from ctx;
update ctx set o_out = start_maintenance(v_hist, 'corrective', 'normal', 'QA running order', null, null, true, null);
select cancel_maintenance(o_out) from ctx;
select pg_temp.chk('ready -> maintenance (running) -> delete: back to «ready / running»', (select status = 'ready' and is_running from vehicles where id = v_hist)) from ctx;

-- ═══ INT-08 · stage history
update ctx set o_a = start_maintenance(v_hist, 'corrective', 'normal', 'QA order A', null, null, false, null);
select set_maintenance_stage(o_a, 2::smallint) from ctx;
select set_maintenance_stage(o_a, 3::smallint) from ctx;
select finish_maintenance(o_a, null) from ctx;
select pg_temp.chk('stage history: start, stage 2, stage 3, finish',
  (select string_agg(event || ':' || stage, ',' order by id) from maintenance_stage_events where order_id = o_a) = 'start:1,stage:2,stage:3,finish:5') from ctx;
select pg_temp.chk('stage history: who did it', (select bool_and(actor = auth.jwt() ->> 'email') from maintenance_stage_events where order_id = o_a)) from ctx;
select pg_temp.chk('stage history cannot be written directly', pg_temp.try(format($q$insert into maintenance_stage_events (order_id, event, stage) values (%L, 'stage', 2)$q$, o_a)) like 'permission denied%') from ctx;
select pg_temp.chk('stage history cannot be deleted directly', pg_temp.try(format('delete from maintenance_stage_events where order_id = %L', o_a)) like 'permission denied%') from ctx;

-- ═══ INT-09 · finished work cannot be deleted
select pg_temp.chk('deleting a finished order -> refused', pg_temp.try(format('select cancel_maintenance(%L::uuid)', o_a)) like 'order_has_history%') from ctx;

-- ═══ INT-07 · only the latest order can be reopened
reset role;
update maintenance_orders set started_at = now() - interval '60 days', finished_at = now() - interval '50 days' where id = (select o_a from ctx);
select pg_temp.as_user(main_id) from ctx;
update ctx set o_b = start_maintenance(v_hist, 'periodic', 'normal', 'QA order B', null, null, false, null);
select finish_maintenance(o_b, null) from ctx;
select pg_temp.chk('reopening the OLDER order -> refused', pg_temp.try(format('select reopen_maintenance(%L::uuid)', o_a)) like 'not_latest_order%') from ctx;
select pg_temp.chk('the older order keeps its finish date', (select finished_at < now() - interval '49 days' from maintenance_orders where id = o_a)) from ctx;
select pg_temp.chk('reopening the latest order -> allowed', pg_temp.try(format('select reopen_maintenance(%L::uuid)', o_b)) = 'OK') from ctx;
select pg_temp.chk('...recorded as «reopen» at stage 4', (select event = 'reopen' and stage = 4 from maintenance_stage_events where order_id = o_b order by id desc limit 1)) from ctx;
select pg_temp.chk('a reopened (once finished) order cannot be deleted', pg_temp.try(format('select cancel_maintenance(%L::uuid)', o_b)) like 'order_has_history%') from ctx;
select finish_maintenance(o_b, null) from ctx;

-- ═══ INT-06 · a letter can be linked to an open order later, only from the same vehicle
insert into letters (vehicle_id, direction, subject, status) select v_link, 'out', 'QA repair request', 'pending' from ctx;
insert into letters (vehicle_id, direction, subject, status) select v_other, 'out', 'QA other vehicle letter', 'pending' from ctx;
update ctx set l_link = (select id from letters where subject = 'QA repair request'), l_foreign = (select id from letters where subject = 'QA other vehicle letter');
update ctx set o_a = start_maintenance(v_link, 'corrective', 'normal', 'QA link order', null, null, false, null);
select pg_temp.chk('linking another vehicle''s letter -> refused', pg_temp.try(format('update maintenance_orders set letter_id = %L where id = %L', l_foreign, o_a)) like 'letter_mismatch%') from ctx;
select pg_temp.chk('linking the vehicle''s own letter later -> allowed', pg_temp.try(format('update maintenance_orders set letter_id = %L where id = %L', l_link, o_a)) = 'OK') from ctx;
select pg_temp.chk('unlinking -> allowed', pg_temp.try(format('update maintenance_orders set letter_id = null where id = %L', o_a)) = 'OK') from ctx;
select cancel_maintenance(o_a) from ctx;

-- ═══ INT-10 · a unit with managers cannot be deleted
reset role;
insert into stations (name) values ('QA unit with a manager');
update ctx set st_empty = (select id from stations where name = 'QA unit with a manager');
select pg_temp.as_user(main_id) from ctx;
update ctx set um_id = admin_save_user(null, 'qa-um-int10@test.invalid', 'password-int10', 'QA Manager', 'unit_manager', st_empty);
select pg_temp.chk('admin_unit_managers counts the manager', (select managers = 1 from admin_unit_managers() where station_id = (select st_empty from ctx)));
select pg_temp.chk('deleting a unit that has a manager -> refused', pg_temp.try(format('delete from stations where id = %L', st_empty)) like 'station_has_managers%') from ctx;
select pg_temp.as_user(um_id) from ctx;
select pg_temp.chk('unit manager cannot list unit managers', pg_temp.try('select * from admin_unit_managers()') like 'forbidden%');
select pg_temp.chk('unit manager sees no stage history', (select count(*) = 0 from maintenance_stage_events));
select pg_temp.as_user(main_id) from ctx;
select admin_delete_user(um_id) from ctx;
select pg_temp.chk('...once the manager is gone the unit can be deleted', pg_temp.try(format('delete from stations where id = %L', st_empty)) = 'OK') from ctx;

-- ═══ The maintenance invariant still holds everywhere
reset role;
select pg_temp.chk('invariant: in maintenance iff exactly one open order', not exists (
  select 1 from vehicles v where (v.status = 'maintenance') <> exists (select 1 from maintenance_orders o where o.vehicle_id = v.id and o.finished_at is null)));

select n, label, ok, detail from res order by n;
select count(*) filter (where not ok) as failed, count(*) as total from res;
rollback;
