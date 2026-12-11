#!/usr/bin/env node
// Applies db/platform.sql and every pending db/migrations/*.sql in order, each in its own transaction,
// then makes sure the app's login role and the first system admin exist.
//
//   MIGRATE_DATABASE_URL  owner/superuser connection (falls back to DATABASE_URL)
//   APP_DB_USER, APP_DB_PASSWORD   login role the app connects with (least privilege; RLS applies to it)
//   ADMIN_EMAIL, ADMIN_PASSWORD    first system admin, created only while no admin exists
//   --seed                         load db/seed.sql when the database has no units yet
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = process.env.MIGRATE_DATABASE_URL || process.env.DATABASE_URL;
if (!url) { console.error('MIGRATE_DATABASE_URL is not set'); process.exit(1); }
const sql = postgres(url, { max: 1, onnotice: () => {}, connection: { TimeZone: 'UTC' } });
const log = m => console.log(`[migrate] ${m}`);

try {
  // One migration run at a time (a second `docker compose up` or a manual run must wait, not interleave).
  await sql`select pg_advisory_lock(727274)`;
  await sql.unsafe(await readFile(path.join(root, 'db/platform.sql'), 'utf8')).simple();

  const dir = path.join(root, 'db/migrations');
  const files = (await readdir(dir)).filter(f => /^\d{4}_.+\.sql$/.test(f)).sort();
  const done = new Set((await sql`select version from public.schema_migrations`).map(r => r.version));
  for (const f of files) {
    if (done.has(f)) continue;
    const text = await readFile(path.join(dir, f), 'utf8');
    await sql.begin(async tx => {
      await tx.unsafe(text).simple();
      await tx`insert into public.schema_migrations (version) values (${f})`;
    });
    log(`applied ${f}`);
  }

  const appUser = process.env.APP_DB_USER;
  const appPass = process.env.APP_DB_PASSWORD;
  if (appUser && appPass) {
    if (!/^[a-z_][a-z0-9_]{0,40}$/.test(appUser)) throw new Error('APP_DB_USER: lowercase letters, digits and _ only');
    const [{ exists }] = await sql`select exists (select 1 from pg_roles where rolname = ${appUser})`;
    await sql.unsafe(`${exists ? 'alter' : 'create'} role ${appUser} login noinherit nosuperuser nocreatedb nocreaterole nobypassrls password ${quote(appPass)}`);
    await sql.unsafe(`
      grant authenticated to ${appUser};
      grant usage on schema public, auth, extensions to ${appUser};
      revoke all on auth.users from ${appUser};
      grant select (id, email, raw_app_meta_data, raw_user_meta_data) on auth.users to ${appUser};
      grant update (last_sign_in_at) on auth.users to ${appUser};
      grant select, insert, delete on auth.sessions to ${appUser};
      grant execute on function public.auth_verify_password(text, text) to ${appUser};
      grant execute on function public.audit_event(text, text, uuid, jsonb) to ${appUser};`).simple();
    log(`app role ${appUser} ready`);
  }

  if (process.argv.includes('--seed')) {
    const [{ n }] = await sql`select count(*)::int as n from stations`;
    if (n === 0) { await sql.unsafe(await readFile(path.join(root, 'db/seed.sql'), 'utf8')).simple(); log('seed loaded'); }
  }

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const pass = process.env.ADMIN_PASSWORD;
  const [{ admins }] = await sql`select count(*)::int as admins from auth.users where raw_app_meta_data ->> 'role' = 'admin'`;
  if (admins === 0 && email && pass) {
    if (pass.length < 8) throw new Error('ADMIN_PASSWORD: 8 characters at least');
    await sql`
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
      values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', ${email},
        extensions.crypt(${pass}, extensions.gen_salt('bf', 12)), now(),
        '{"provider":"email","providers":["email"],"role":"admin","main":true}', jsonb_build_object('full_name', 'المدير الرئيسي'))`;
    log(`first admin ${email} created`);
  } else if (admins === 0) {
    log('no system admin yet: set ADMIN_EMAIL and ADMIN_PASSWORD and run again');
  }
  log('done');
} catch (e) {
  console.error('[migrate] failed:', e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}

function quote(s) { return `'${String(s).replace(/'/g, "''")}'`; }
