-- Security hardening for an internet-reachable deployment.
--  1. bcrypt cost 12 (was pgcrypto's default 6) for every new or changed password.
--  2. Login is checked inside the database (auth_verify_password): the app role no longer needs to read password hashes
--     (scripts/migrate.mjs now grants it column-level access to auth.users only), and hashes made with the old cost are
--     upgraded to cost 12 the next time that user signs in successfully.

create or replace function admin_save_user(p_id uuid, p_email text, p_password text, p_name text, p_role text, p_station uuid)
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
    -- Revoke existing sessions so a changed role, unit or password takes effect at the next request.
    delete from auth.sessions where user_id = v_id and v_id <> (select auth.uid());
  end if;
  return v_id;
end $$;

-- Email + password → the account's claims, or no row. Unknown emails cost the same time as a wrong password.
create function auth_verify_password(p_email text, p_password text)
returns table (o_id uuid, o_email text, o_app jsonb, o_meta jsonb)
language plpgsql security definer set search_path = public, auth, extensions as $$
declare u auth.users%rowtype;
begin
  select * into u from auth.users a where lower(a.email) = lower(p_email) and a.encrypted_password is not null;
  if not found then
    perform crypt(p_password, gen_salt('bf', 12));
    return;
  end if;
  if u.encrypted_password <> crypt(p_password, u.encrypted_password) then return; end if;
  if substring(u.encrypted_password from 5 for 2) ~ '^\d\d$' and substring(u.encrypted_password from 5 for 2)::int < 12 then
    update auth.users a set encrypted_password = crypt(p_password, gen_salt('bf', 12)) where a.id = u.id;
  end if;
  return query select u.id, u.email::text, u.raw_app_meta_data, u.raw_user_meta_data;
end $$;
-- Only the app's login role (granted in scripts/migrate.mjs) may call it, never signed-in users.
revoke all on function auth_verify_password(text, text) from public, anon, authenticated;
