-- User administration without a secret key in the app: SECURITY DEFINER functions that only a system admin can call.
-- Accounts are email/password, confirmed on creation; the role lives in app_metadata (read by RLS and the app).

create function admin_list_users()
returns table (id uuid, email text, full_name text, role text, station_id uuid, last_sign_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
    select u.id, u.email::text, u.raw_user_meta_data ->> 'full_name', u.raw_app_meta_data ->> 'role',
           nullif(u.raw_app_meta_data ->> 'station_id', '')::uuid, u.last_sign_in_at, u.created_at
    from auth.users u order by u.created_at;
end $$;

create function admin_save_user(p_id uuid, p_email text, p_password text, p_name text, p_role text, p_station uuid)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare v_id uuid := p_id; v_email text := lower(btrim(p_email)); v_meta jsonb;
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role not in ('admin', 'unit_manager') then raise exception 'bad_role' using errcode = '22023'; end if;
  if p_role = 'unit_manager' and not exists (select 1 from stations where id = p_station) then raise exception 'bad_station' using errcode = '22023'; end if;
  if p_password is not null and char_length(p_password) < 8 then raise exception 'weak_password' using errcode = '22023'; end if;
  if v_id = (select auth.uid()) and p_role <> 'admin' then raise exception 'self_demote' using errcode = '22023'; end if;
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
      crypt(p_password, gen_salt('bf')), now(), v_meta, jsonb_build_object('full_name', btrim(p_name)), now(), now(), '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  else
    update auth.users set
      raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'station_id' || v_meta,
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', btrim(p_name)),
      encrypted_password = case when p_password is null then encrypted_password else crypt(p_password, gen_salt('bf')) end,
      updated_at = now()
    where id = v_id;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    -- Revoke existing sessions so a changed role or unit takes effect at the next request.
    delete from auth.sessions where user_id = v_id and v_id <> (select auth.uid());
  end if;
  return v_id;
end $$;

create function admin_delete_user(p_id uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_id = (select auth.uid()) then raise exception 'self_delete' using errcode = '22023'; end if;
  delete from auth.users where id = p_id;
end $$;

revoke all on function admin_list_users(), admin_save_user(uuid, text, text, text, text, uuid), admin_delete_user(uuid) from public, anon;
grant execute on function admin_list_users(), admin_save_user(uuid, text, text, text, text, uuid), admin_delete_user(uuid) to authenticated;
