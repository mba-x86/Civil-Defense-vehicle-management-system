-- Confirmed business decisions (Nov 2026):
--   1. Vehicles are ARCHIVED, never deleted: their whole history (maintenance, letters, scans, photos) stays and stays readable.
--   2. A complete AUDIT TRAIL: who did what, when, with the previous and new values. Append-only and hash-chained, so a silent edit is detectable.
--   3. Only the MAIN ADMINISTRATOR manages passwords (their own, and everyone else's).

-- ═════════════ 1. Archive instead of delete ═════════════
alter table vehicles
  add column archived_at timestamptz,
  add column archived_by text,
  add column archive_reason text check (archive_reason is null or char_length(btrim(archive_reason)) between 3 and 500),
  add constraint vehicles_archive_complete check ((archived_at is null) = (archive_reason is null));
create index vehicles_archived_idx on vehicles (archived_at desc) where archived_at is not null;

-- No application login can delete a vehicle any more (only a DBA, deliberately). RLS policies stay for SELECT/INSERT/UPDATE.
revoke delete on vehicles from authenticated;

-- An archived vehicle is read-only: nothing about it changes except being un-archived.
create function vehicles_archive_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.archived_at is not null then raise exception 'vehicle_archived' using errcode = '23514'; end if;
  if tg_op = 'UPDATE' and old.archived_at is not null and new.archived_at is not null then raise exception 'vehicle_archived' using errcode = '23514'; end if;
  return new;
end $$;
create trigger vehicles_archive_guard before insert or update on vehicles for each row execute function vehicles_archive_guard();

-- …and nothing new can be attached to it (orders, letters) and its photos are frozen.
create function block_archived_child() returns trigger language plpgsql security definer set search_path = public as $$
declare v uuid := coalesce(case when tg_op <> 'DELETE' then new.vehicle_id end, case when tg_op <> 'INSERT' then old.vehicle_id end);
begin
  if exists (select 1 from vehicles where id = v and archived_at is not null) then raise exception 'vehicle_archived' using errcode = '23514'; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger letters_archived_guard before insert or update of vehicle_id on letters for each row execute function block_archived_child();
create trigger orders_archived_guard before insert on maintenance_orders for each row execute function block_archived_child();
create trigger photos_archived_guard before insert or delete on vehicle_photos for each row execute function block_archived_child();

create function archive_vehicle(p_vehicle uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v vehicles%rowtype;
begin
  if not (is_admin() or ((select my_station()) is not null and in_my_station(p_vehicle))) then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
  select * into v from vehicles where id = p_vehicle for update;
  if not found then raise exception 'vehicle_not_found' using errcode = 'P0002'; end if;
  if v.archived_at is not null then raise exception 'already_archived' using errcode = '23514'; end if;
  if v.status = 'maintenance' or exists (select 1 from maintenance_orders where vehicle_id = p_vehicle and finished_at is null) then
    raise exception 'vehicle_in_maintenance' using errcode = '23503';
  end if;
  update vehicles set archived_at = now(), archive_reason = btrim(p_reason),
    archived_by = coalesce((select auth.jwt()) ->> 'email', 'system') where id = p_vehicle;
end $$;

create function unarchive_vehicle(p_vehicle uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() or ((select my_station()) is not null and in_my_station(p_vehicle))) then raise exception 'forbidden' using errcode = '42501'; end if;
  update vehicles set archived_at = null, archive_reason = null, archived_by = null where id = p_vehicle and archived_at is not null;
  if not found then raise exception 'not_archived' using errcode = 'P0002'; end if;
end $$;
revoke execute on function vehicles_archive_guard(), block_archived_child() from public, anon, authenticated;
revoke execute on function archive_vehicle(uuid, text), unarchive_vehicle(uuid) from public, anon;
grant execute on function archive_vehicle(uuid, text), unarchive_vehicle(uuid) to authenticated;

-- ═════════════ 2. Main administrator ═════════════
-- Marked in app_metadata ({"main": true}); that field is only ever written by the functions below / the installer, so a user cannot grant it to themselves.
create function is_main_admin() returns boolean language sql stable set search_path = public as $$
  select is_admin() and coalesce((((select auth.jwt()) -> 'app_metadata') ->> 'main')::boolean, false)
$$;
grant execute on function is_main_admin() to authenticated;

-- Existing installations: the first administrator ever created becomes the Main Administrator (the installer's account).
update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"main": true}'::jsonb
where raw_app_meta_data ->> 'role' = 'admin'
  and id = (select id from auth.users where raw_app_meta_data ->> 'role' = 'admin' order by created_at, id limit 1)
  and not exists (select 1 from auth.users where raw_app_meta_data ->> 'main' = 'true');

drop function admin_list_users();
create function admin_list_users()
returns table (id uuid, email text, full_name text, role text, station_id uuid, is_main boolean, last_sign_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select u.id, u.email::text, u.raw_user_meta_data ->> 'full_name', u.raw_app_meta_data ->> 'role',
           nullif(u.raw_app_meta_data ->> 'station_id', '')::uuid, coalesce((u.raw_app_meta_data ->> 'main')::boolean, false),
           u.last_sign_in_at, u.created_at
    from auth.users u order by u.created_at;
end $$;
revoke all on function admin_list_users() from public, anon;
grant execute on function admin_list_users() to authenticated;

-- Account administration. Passwords (setting them at creation or later) belong to the Main Administrator only; the Main Administrator
-- cannot be demoted or deleted, and changes their own password through main_change_own_password (which asks for the current one).
create or replace function admin_save_user(p_id uuid, p_email text, p_password text, p_name text, p_role text, p_station uuid)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_id uuid := p_id; v_email text := lower(btrim(p_email)); v_meta jsonb; v_target_main boolean := false;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role not in ('admin', 'unit_manager') then raise exception 'bad_role' using errcode = '22023'; end if;
  if p_role = 'unit_manager' and not exists (select 1 from stations where id = p_station) then raise exception 'bad_station' using errcode = '22023'; end if;
  if p_password is not null and char_length(p_password) < 8 then raise exception 'weak_password' using errcode = '22023'; end if;
  if v_id = (select auth.uid()) and p_role <> 'admin' then raise exception 'self_demote' using errcode = '22023'; end if;
  if v_id is not null then
    select coalesce((raw_app_meta_data ->> 'main')::boolean, false) into v_target_main from auth.users where id = v_id;
    if v_target_main and p_role <> 'admin' then raise exception 'main_protected' using errcode = '42501'; end if;
    if v_target_main and not is_main_admin() then raise exception 'main_only' using errcode = '42501'; end if;
  end if;
  if (v_id is null or p_password is not null) and not is_main_admin() then raise exception 'main_only' using errcode = '42501'; end if;
  if p_password is not null and v_id = (select auth.uid()) then raise exception 'use_self_service' using errcode = '22023'; end if;
  v_meta := case when p_role = 'admin' then '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb
    else jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'role', 'unit_manager', 'station_id', p_station) end;

  if v_id is null then
    if p_password is null then raise exception 'weak_password' using errcode = '22023'; end if;
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email' using errcode = '22023'; end if;
    if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'email_taken' using errcode = '23505'; end if;
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      crypt(p_password, gen_salt('bf', 12)), now(), v_meta, jsonb_build_object('full_name', btrim(p_name)), now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  else
    update auth.users set
      raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'station_id' || v_meta,
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', btrim(p_name)),
      encrypted_password = case when p_password is null then encrypted_password else crypt(p_password, gen_salt('bf', 12)) end,
      updated_at = now()
    where id = v_id;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    -- A changed role, unit or password takes effect at once: the user's other sessions end.
    delete from auth.sessions where user_id = v_id and v_id <> (select auth.uid());
  end if;
  return v_id;
end $$;

create or replace function admin_delete_user(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id = (select auth.uid()) then raise exception 'self_delete' using errcode = '22023'; end if;
  if exists (select 1 from auth.users where id = p_id and coalesce((raw_app_meta_data ->> 'main')::boolean, false)) then raise exception 'main_protected' using errcode = '42501'; end if;
  delete from auth.users where id = p_id;
end $$;

-- The Main Administrator changes their own password: the current one is required, and every other session of theirs ends.
create function main_change_own_password(p_current text, p_new text, p_keep_token_hash text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not is_main_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if char_length(coalesce(p_new, '')) < 8 then raise exception 'weak_password' using errcode = '22023'; end if;
  if p_new = p_current then raise exception 'same_password' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users where id = (select auth.uid()) and encrypted_password = crypt(p_current, encrypted_password)) then
    raise exception 'wrong_password' using errcode = '28000';
  end if;
  update auth.users set encrypted_password = crypt(p_new, gen_salt('bf', 12)), updated_at = now() where id = (select auth.uid());
  delete from auth.sessions where user_id = (select auth.uid()) and token_hash <> coalesce(p_keep_token_hash, '');
end $$;

-- Hand the Main Administrator role to another administrator (for example when the post changes hands).
create function admin_transfer_main(p_to uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_main_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_to = (select auth.uid()) then raise exception 'self_transfer' using errcode = '22023'; end if;
  if not exists (select 1 from auth.users where id = p_to and raw_app_meta_data ->> 'role' = 'admin') then raise exception 'not_admin' using errcode = 'P0002'; end if;
  update auth.users set raw_app_meta_data = raw_app_meta_data - 'main' where id = (select auth.uid());
  update auth.users set raw_app_meta_data = raw_app_meta_data || '{"main": true}'::jsonb where id = p_to;
end $$;
revoke all on function main_change_own_password(text, text, text), admin_transfer_main(uuid) from public, anon;
grant execute on function main_change_own_password(text, text, text), admin_transfer_main(uuid) to authenticated;

-- ═════════════ 3. Audit trail ═════════════
create table audit_log (
  id bigserial primary key,                 -- the order of events (the clock can step; this cannot)
  at timestamptz not null,
  actor_id uuid, actor_email text not null, actor_name text, actor_role text,
  action text not null,                     -- insert | update | delete | archive | unarchive | login | login_failed
  entity text not null,                     -- table name, or 'user' / 'session'
  entity_id text,
  label text,                               -- readable name at that time (vehicle code, letter subject, …)
  vehicle_id uuid,                          -- the vehicle the event belongs to (history per vehicle)
  old_data jsonb, new_data jsonb,           -- insert: new row · delete: old row · update: only the changed fields, before / after
  prev_hash text, row_hash text not null    -- hash chain: editing or removing a past row breaks every hash after it
);
create index audit_log_at_idx on audit_log (at desc);
create index audit_log_vehicle_idx on audit_log (vehicle_id, id desc) where vehicle_id is not null;
create index audit_log_entity_idx on audit_log (entity, id desc);
create index audit_log_actor_idx on audit_log (actor_email, id desc);

alter table audit_log enable row level security;
create policy audit_admin_read on audit_log for select to authenticated using ((select is_admin()));
revoke all on audit_log from anon, public, authenticated;
grant select on audit_log to authenticated;
revoke all on sequence audit_log_id_seq from anon, public, authenticated;

create function audit_immutable() returns trigger language plpgsql as $$
begin raise exception 'audit_log_is_append_only' using errcode = '42501'; end $$;
create trigger audit_no_change before update or delete on audit_log for each row execute function audit_immutable();
create trigger audit_no_truncate before truncate on audit_log for each statement execute function audit_immutable();

create function audit_canon(p_id bigint, p_at timestamptz, p_actor uuid, p_email text, p_action text, p_entity text, p_entity_id text, p_old jsonb, p_new jsonb)
returns text language sql immutable as $$
  select concat_ws('|', p_id::text, to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'), coalesce(p_actor::text, ''), p_email, p_action, p_entity,
    coalesce(p_entity_id, ''), coalesce(p_old::text, ''), coalesce(p_new::text, ''))
$$;

-- The single writer. The actor comes from the request claims the application sets for the whole transaction (auth.jwt()).
create function audit_write(p_action text, p_entity text, p_entity_id text, p_label text, p_vehicle uuid, p_old jsonb, p_new jsonb,
                            p_actor_email text default null, p_actor_id uuid default null)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  v_id bigint; v_at timestamptz := clock_timestamp(); v_prev text; v_actor uuid; v_email text;
begin
  perform pg_advisory_xact_lock(727275);    -- one writer at a time keeps the chain linear
  v_actor := coalesce(nullif(claims ->> 'sub', '')::uuid, p_actor_id);
  v_email := coalesce(nullif(claims ->> 'email', ''), p_actor_email, 'system');
  select row_hash into v_prev from audit_log order by id desc limit 1;
  v_id := nextval('audit_log_id_seq');
  insert into audit_log (id, at, actor_id, actor_email, actor_name, actor_role, action, entity, entity_id, label, vehicle_id, old_data, new_data, prev_hash, row_hash)
  values (v_id, v_at, v_actor, v_email, claims -> 'user_metadata' ->> 'full_name', claims -> 'app_metadata' ->> 'role', p_action, p_entity, p_entity_id,
          left(p_label, 200), p_vehicle, p_old, p_new, v_prev,
          encode(digest(coalesce(v_prev, '') || '|' || audit_canon(v_id, v_at, v_actor, v_email, p_action, p_entity, p_entity_id, p_old, p_new), 'sha256'), 'hex'));
  return v_id;
end $$;

-- Row changes of every business table.
create function audit_row() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  src jsonb := coalesce(n, o);
  oc jsonb; nc jsonb; act text := lower(tg_op); vid uuid;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, o -> k), jsonb_object_agg(k, n -> k) into oc, nc
      from jsonb_object_keys(n) k where (o -> k) is distinct from (n -> k) and k <> 'updated_at';
    if nc is null then return null; end if;          -- only housekeeping changed: nothing to record
    if tg_table_name = 'vehicles' then
      if o ->> 'archived_at' is null and n ->> 'archived_at' is not null then act := 'archive';
      elsif o ->> 'archived_at' is not null and n ->> 'archived_at' is null then act := 'unarchive'; end if;
    end if;
    o := oc; n := nc;
  end if;
  vid := case tg_table_name
    when 'vehicles' then (src ->> 'id')::uuid
    when 'letters' then (src ->> 'vehicle_id')::uuid
    when 'maintenance_orders' then (src ->> 'vehicle_id')::uuid
    when 'vehicle_photos' then (src ->> 'vehicle_id')::uuid
    when 'maintenance_stage_notes' then (select vehicle_id from maintenance_orders where id = (src ->> 'order_id')::uuid)
    when 'letter_files' then (select vehicle_id from letters where id = (src ->> 'letter_id')::uuid)
  end;
  perform audit_write(act, tg_table_name, src ->> 'id',
    coalesce(src ->> 'code', src ->> 'name', src ->> 'subject', left(src ->> 'description', 80), left(src ->> 'note', 80), src ->> 'path'),
    vid, o, n);
  return null;
end $$;
create trigger audit_vehicles after insert or update or delete on vehicles for each row execute function audit_row();
create trigger audit_vehicle_types after insert or update or delete on vehicle_types for each row execute function audit_row();
create trigger audit_stations after insert or update or delete on stations for each row execute function audit_row();
create trigger audit_workshops after insert or update or delete on workshops for each row execute function audit_row();
create trigger audit_maintenance_orders after insert or update or delete on maintenance_orders for each row execute function audit_row();
create trigger audit_stage_notes after insert or update or delete on maintenance_stage_notes for each row execute function audit_row();
create trigger audit_letters after insert or update or delete on letters for each row execute function audit_row();
create trigger audit_letter_files after insert or update or delete on letter_files for each row execute function audit_row();
create trigger audit_vehicle_photos after insert or update or delete on vehicle_photos for each row execute function audit_row();

-- Accounts: only non-secret facts are recorded; a password change shows as «changed», never the hash.
create function audit_user() returns trigger language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  o jsonb; n jsonb; oc jsonb; nc jsonb; act text := lower(tg_op);
begin
  if tg_op <> 'INSERT' then
    o := jsonb_build_object('email', old.email, 'full_name', old.raw_user_meta_data ->> 'full_name', 'role', old.raw_app_meta_data ->> 'role',
      'station_id', old.raw_app_meta_data ->> 'station_id', 'main', coalesce((old.raw_app_meta_data ->> 'main')::boolean, false));
  end if;
  if tg_op <> 'DELETE' then
    n := jsonb_build_object('email', new.email, 'full_name', new.raw_user_meta_data ->> 'full_name', 'role', new.raw_app_meta_data ->> 'role',
      'station_id', new.raw_app_meta_data ->> 'station_id', 'main', coalesce((new.raw_app_meta_data ->> 'main')::boolean, false));
  end if;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, o -> k), jsonb_object_agg(k, n -> k) into oc, nc from jsonb_object_keys(n) k where (o -> k) is distinct from (n -> k);
    if old.encrypted_password is distinct from new.encrypted_password then
      oc := coalesce(oc, '{}'::jsonb) || '{"password": "(hidden)"}'::jsonb; nc := coalesce(nc, '{}'::jsonb) || '{"password": "(changed)"}'::jsonb;
    end if;
    if nc is null then return null; end if;           -- sign-in time, tokens… are not account changes
    o := oc; n := nc;
  end if;
  perform audit_write(act, 'user', coalesce(new.id, old.id)::text, coalesce(new.email, old.email), null, o, n);
  return null;
end $$;
create trigger audit_users after insert or update or delete on auth.users for each row execute function audit_user();

-- Sign-ins (called by the application's login role, before any session exists). Failed attempts are recorded only for real accounts.
create function audit_event(p_action text, p_email text, p_actor_id uuid, p_details jsonb) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if p_action not in ('login', 'login_failed') then raise exception 'bad_action' using errcode = '22023'; end if;
  if p_action = 'login_failed' and not exists (select 1 from auth.users where lower(email) = lower(p_email)) then return; end if;
  perform audit_write(p_action, 'session', p_actor_id::text, p_email, null, null, p_details, left(p_email, 200), p_actor_id);
end $$;

-- Integrity check: walks the chain from the first row; returns where it breaks (admins only).
create function audit_verify() returns table (ok boolean, checked bigint, first_bad bigint)
language plpgsql security definer set search_path = public, extensions as $$
declare r audit_log; prev text := ''; n bigint := 0;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  for r in select * from audit_log order by id loop
    n := n + 1;
    if coalesce(r.prev_hash, '') <> prev
       or r.row_hash <> encode(digest(prev || '|' || audit_canon(r.id, r.at, r.actor_id, r.actor_email, r.action, r.entity, r.entity_id, r.old_data, r.new_data), 'sha256'), 'hex') then
      return query select false, n, r.id; return;
    end if;
    prev := r.row_hash;
  end loop;
  return query select true, n, null::bigint;
end $$;

revoke execute on function audit_write(text, text, text, text, uuid, jsonb, jsonb, text, uuid), audit_row(), audit_user(), audit_immutable() from public, anon, authenticated;
revoke execute on function audit_event(text, text, uuid, jsonb) from public, anon, authenticated;   -- granted to the app's login role by scripts/migrate.mjs
revoke execute on function audit_verify() from public, anon;
grant execute on function audit_verify() to authenticated;
