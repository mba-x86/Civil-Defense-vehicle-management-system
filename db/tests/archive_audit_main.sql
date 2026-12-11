-- Business decisions of Nov 2026: vehicles are archived (never deleted), everything is audited, only the Main Administrator manages passwords.
-- Runs in one transaction and rolls back (safe on any database that has the demo data: 3 units, vehicles, an admin who is the Main Administrator).
-- Deletion was restored in migration 0019 (next to archiving); the delete checks follow that.
-- Output: one row per check; the last line must read failed = 0.
begin;
create temp table res(n int generated always as identity, label text, ok boolean, detail text) on commit drop;
create temp table ctx(main_id uuid, um_id uuid, adm2_id uuid, st_mine uuid, st_other uuid, v_mine uuid, v_other uuid, v_busy uuid);
grant all on res, ctx to authenticated;
insert into ctx (main_id, st_mine, st_other) values (
  (select id from auth.users where raw_app_meta_data ->> 'main' = 'true'),
  (select id from stations order by name limit 1), (select id from stations order by name desc limit 1));
update ctx set v_mine = (select id from vehicles where station_id = ctx.st_mine and status = 'ready' and archived_at is null order by code limit 1),
               v_other = (select id from vehicles where station_id = ctx.st_other and status = 'ready' and archived_at is null order by code limit 1),
               v_busy = (select id from vehicles where station_id = ctx.st_other and status = 'ready' and archived_at is null order by code desc limit 1);

create function pg_temp.as_user(p_id uuid) returns void language plpgsql as $$
declare c jsonb;
begin
  reset role;
  select jsonb_build_object('sub', id, 'email', email, 'role', 'authenticated', 'app_metadata', raw_app_meta_data, 'user_metadata', raw_user_meta_data) into c from auth.users where id = p_id;
  perform set_config('request.jwt.claims', c::text, true);
  set local role authenticated;
end $$;
create function pg_temp.try(q text) returns text language plpgsql as $$
begin execute q; return 'OK'; exception when others then return sqlerrm; end $$;
create function pg_temp.chk(label text, ok boolean, detail text default null) returns void language sql as $$
  insert into res(label, ok, detail) values (label, coalesce(ok, false), detail) $$;
grant execute on function pg_temp.as_user(uuid), pg_temp.try(text), pg_temp.chk(text, boolean, text) to authenticated;

-- ═══ Main administrator creates a second administrator and a unit manager (through the real functions)
select pg_temp.as_user(main_id) from ctx;
select pg_temp.chk('main admin is main', is_main_admin());
update ctx set adm2_id = admin_save_user(null, 'qa-adm2@test.invalid', 'password-adm2', 'QA Admin Two', 'admin', null);
update ctx set um_id = admin_save_user(null, 'qa-um@test.invalid', 'password-um1', 'QA Unit Manager', 'unit_manager', st_mine);
reset role;
select pg_temp.chk('new admin is NOT main', not coalesce((select (raw_app_meta_data ->> 'main')::boolean from auth.users where id = (select adm2_id from ctx)), false));
select pg_temp.as_user(main_id) from ctx;
insert into letters (vehicle_id, subject) select v_mine, 'QA letter that must survive archiving' from ctx;

-- ═══ Password authority
select pg_temp.as_user(adm2_id) from ctx;
select pg_temp.chk('non-main admin is admin but not main', is_admin() and not is_main_admin());
select pg_temp.chk('non-main admin cannot create users', pg_temp.try($q$select admin_save_user(null, 'qa-x@test.invalid', 'password-x1', 'X', 'admin', null)$q$) like '%main_only%');
select pg_temp.chk('non-main admin cannot set another user''s password', pg_temp.try(format($q$select admin_save_user(%L, null, 'password-new1', 'QA Unit Manager', 'unit_manager', %L)$q$, (select um_id from ctx), (select st_mine from ctx))) like '%main_only%');
select pg_temp.chk('non-main admin may edit a user without touching the password', pg_temp.try(format($q$select admin_save_user(%L, null, null, 'QA Unit Manager 2', 'unit_manager', %L)$q$, (select um_id from ctx), (select st_mine from ctx))) = 'OK');
select pg_temp.chk('non-main admin cannot edit the main admin', pg_temp.try(format($q$select admin_save_user(%L, null, null, 'hijack', 'admin', null)$q$, (select main_id from ctx))) like '%main_only%');
select pg_temp.chk('non-main admin cannot delete the main admin', pg_temp.try(format($q$select admin_delete_user(%L)$q$, (select main_id from ctx))) like '%main_protected%');
select pg_temp.chk('non-main admin cannot change own password', pg_temp.try(format($q$select admin_save_user(%L, null, 'password-self1', 'QA Admin Two', 'admin', null)$q$, (select adm2_id from ctx))) like '%main_only%');
select pg_temp.chk('non-main admin cannot use the self-service function', pg_temp.try($q$select main_change_own_password('password-adm2', 'password-new1', '')$q$) like '%forbidden%');
select pg_temp.chk('non-main admin cannot take the main role', pg_temp.try(format($q$select admin_transfer_main(%L)$q$, (select adm2_id from ctx))) like '%forbidden%');

select pg_temp.as_user(um_id) from ctx;
select pg_temp.chk('unit manager has no password function', pg_temp.try($q$select main_change_own_password('password-um1', 'password-new1', '')$q$) like '%forbidden%');
select pg_temp.chk('unit manager has no user administration', pg_temp.try($q$select admin_save_user(null, 'qa-y@test.invalid', 'password-y11', 'Y', 'admin', null)$q$) like '%forbidden%');

select pg_temp.as_user(main_id) from ctx;
select pg_temp.chk('main admin cannot demote self', pg_temp.try(format($q$select admin_save_user(%L, null, null, 'x', 'unit_manager', %L)$q$, (select main_id from ctx), (select st_mine from ctx))) like '%self_demote%');
select pg_temp.chk('main admin cannot delete self', pg_temp.try(format($q$select admin_delete_user(%L)$q$, (select main_id from ctx))) like '%self_delete%');
select pg_temp.chk('main admin must use the self-service function for own password', pg_temp.try(format($q$select admin_save_user(%L, null, 'password-self1', 'x', 'admin', null)$q$, (select main_id from ctx))) like '%use_self_service%');
select pg_temp.chk('main admin sets another user''s password', pg_temp.try(format($q$select admin_save_user(%L, null, 'password-um2x', 'QA Unit Manager', 'unit_manager', %L)$q$, (select um_id from ctx), (select st_mine from ctx))) = 'OK');
select pg_temp.chk('wrong current password is refused', pg_temp.try($q$select main_change_own_password('definitely-wrong', 'password-new1', '')$q$) like '%wrong_password%');
select pg_temp.chk('too-short new password is refused', pg_temp.try($q$select main_change_own_password('admin12345', 'short', '')$q$) like '%weak_password%');

-- ═══ Archive instead of delete
select pg_temp.as_user(um_id) from ctx;
select pg_temp.chk('unit manager cannot DELETE own vehicle that has letters (history is admin-only)', pg_temp.try(format($q$delete from vehicles where id = %L$q$, (select v_mine from ctx))) like '%vehicle_has_history%');
select pg_temp.chk('archiving needs a reason', pg_temp.try(format($q$select archive_vehicle(%L, ' ')$q$, (select v_mine from ctx))) like '%reason_required%');
select pg_temp.chk('unit manager cannot archive another unit''s vehicle', pg_temp.try(format($q$select archive_vehicle(%L, 'سبب الاختبار')$q$, (select v_other from ctx))) like '%forbidden%');
select pg_temp.chk('unit manager archives own vehicle', pg_temp.try(format($q$select archive_vehicle(%L, 'تم بيعها في مزاد')$q$, (select v_mine from ctx))) = 'OK');
select pg_temp.chk('archive recorded who/when/why', (select archived_at is not null and archive_reason = 'تم بيعها في مزاد' and archived_by = 'qa-um@test.invalid' from vehicles where id = (select v_mine from ctx)));
select pg_temp.chk('archived vehicle is read-only', pg_temp.try(format($q$update vehicles set notes = 'x' where id = %L$q$, (select v_mine from ctx))) like '%vehicle_archived%');
select pg_temp.chk('archiving twice is refused', pg_temp.try(format($q$select archive_vehicle(%L, 'مرة ثانية')$q$, (select v_mine from ctx))) like '%already_archived%');
select pg_temp.as_user(main_id) from ctx;
select pg_temp.chk('the archived vehicle''s letters are still there', exists (select 1 from letters where vehicle_id = (select v_mine from ctx) and subject like 'QA letter%'));
select pg_temp.chk('no letter can be added to an archived vehicle', pg_temp.try(format($q$insert into letters (vehicle_id, subject) values (%L, 'اختبار')$q$, (select v_mine from ctx))) like '%vehicle_archived%');
select pg_temp.chk('an archived vehicle cannot be sent to maintenance', pg_temp.try(format($q$select start_maintenance(%L, 'corrective', 'normal', 'اختبار', null, null)$q$, (select v_mine from ctx))) like '%vehicle_archived%');
create temp table del_res as select pg_temp.try(format($q$delete from vehicles where id = %L$q$, (select v_other from ctx))) as r;
select pg_temp.chk('admin can DELETE a vehicle (restored Dec 2026)', (select r from del_res) = 'OK' and not exists (select 1 from vehicles where id = (select v_other from ctx)), (select r from del_res));
select pg_temp.chk('a vehicle in maintenance cannot be archived', pg_temp.try(format($q$select start_maintenance(%L, 'corrective', 'normal', 'اختبار', null, null)$q$, (select v_busy from ctx))) = 'OK'
  and pg_temp.try(format($q$select archive_vehicle(%L, 'سبب الاختبار')$q$, (select v_busy from ctx))) like '%vehicle_in_maintenance%');
select pg_temp.chk('admin un-archives; vehicle is editable again', pg_temp.try(format($q$select unarchive_vehicle(%L)$q$, (select v_mine from ctx))) = 'OK'
  and pg_temp.try(format($q$update vehicles set notes = 'qa' where id = %L$q$, (select v_mine from ctx))) = 'OK');

-- ═══ Audit trail
reset role;
select pg_temp.chk('audit rows exist for the actions above', (select count(*) from audit_log) >= 8, (select count(*)::text from audit_log));
select pg_temp.chk('archive is recorded as «archive» with the actor', exists (select 1 from audit_log where action = 'archive' and actor_email = 'qa-um@test.invalid' and entity = 'vehicles' and vehicle_id = (select v_mine from ctx)
  and new_data ->> 'archive_reason' = 'تم بيعها في مزاد'));
select pg_temp.chk('un-archive is recorded', exists (select 1 from audit_log where action = 'unarchive' and actor_email = (select email from auth.users where id = (select main_id from ctx))));
select pg_temp.chk('edit shows previous AND new value, only changed fields', exists (select 1 from audit_log where action = 'update' and entity = 'vehicles' and old_data = '{"notes": null}'::jsonb and new_data = '{"notes": "qa"}'::jsonb));
select pg_temp.chk('account creation is audited without any password hash', exists (select 1 from audit_log where action = 'insert' and entity = 'user' and label = 'qa-um@test.invalid')
  and not exists (select 1 from audit_log where entity = 'user' and (coalesce(old_data::text, '') || coalesce(new_data::text, '')) ~ '\$2[aby]\$'));
select pg_temp.chk('password change is audited as «changed», never the value', exists (select 1 from audit_log where entity = 'user' and action = 'update' and new_data ->> 'password' = '(changed)'));
select pg_temp.chk('maintenance order is audited', exists (select 1 from audit_log where entity = 'maintenance_orders' and action = 'insert'));
select pg_temp.chk('letter creation is audited and tied to its vehicle', exists (select 1 from audit_log where entity = 'letters' and action = 'insert' and vehicle_id = (select v_mine from ctx)));
select pg_temp.as_user(main_id) from ctx;
select pg_temp.chk('hash chain verifies', (select ok from audit_verify()), (select checked::text from audit_verify()));
select pg_temp.as_user(um_id) from ctx;
select pg_temp.chk('unit manager reads no audit rows', (select count(*) from audit_log) = 0);
select pg_temp.chk('unit manager cannot call audit_verify', pg_temp.try('select * from audit_verify()') like '%forbidden%');
select pg_temp.chk('nobody can insert into the audit log directly', pg_temp.try($q$insert into audit_log (at, actor_email, action, entity, row_hash) values (now(), 'x', 'x', 'x', 'x')$q$) ilike '%permission denied%');
select pg_temp.chk('nobody can update the audit log', pg_temp.try($q$update audit_log set action = 'x'$q$) ilike '%permission denied%');
select pg_temp.chk('nobody can delete from the audit log', pg_temp.try($q$delete from audit_log$q$) ilike '%permission denied%');
reset role;
select pg_temp.chk('even the database owner cannot edit a row (append-only trigger)', pg_temp.try($q$update audit_log set action = 'x'$q$) like '%append_only%');
select pg_temp.chk('even the database owner cannot truncate', pg_temp.try($q$truncate audit_log$q$) like '%append_only%');
-- tamper with the trigger switched off, as a determined DBA could: the chain must expose it
alter table audit_log disable trigger audit_no_change;
update audit_log set new_data = '{"tampered": true}'::jsonb where id = (select min(id) + 2 from audit_log);
alter table audit_log enable trigger audit_no_change;
select pg_temp.as_user(main_id) from ctx;
select pg_temp.chk('tampering with a past row is detected by audit_verify', (select not ok and first_bad = (select min(id) + 2 from audit_log) from audit_verify()));

-- ═══ Main administrator hand-over
select pg_temp.as_user(main_id) from ctx;
select pg_temp.chk('main transfers the role to another admin', pg_temp.try(format($q$select admin_transfer_main(%L)$q$, (select adm2_id from ctx))) = 'OK');
select pg_temp.as_user(adm2_id) from ctx;
select pg_temp.chk('the new main admin is main', is_main_admin());
select pg_temp.as_user(main_id) from ctx;
select pg_temp.chk('the old main admin is no longer main', not is_main_admin());

reset role;
select n, label, ok, detail from res order by n;
select count(*) filter (where not ok) as failed, count(*) as total from res;
rollback;
