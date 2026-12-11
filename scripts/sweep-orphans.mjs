#!/usr/bin/env node
// Finds files on disk that no database row refers to (uploads abandoned before a form was saved, interrupted deletes) and
// optionally removes them. Dry run by default; only files older than --min-age-hours (default 24) are ever considered,
// so an upload that is still waiting for its form to be saved is never touched.
//
//   node --env-file=.env.local scripts/sweep-orphans.mjs                 list orphans
//   node --env-file=.env.local scripts/sweep-orphans.mjs --delete        remove them
//
//   MIGRATE_DATABASE_URL (the owner/superuser connection) and STORAGE_DIR. Run it after a backup.
//   On the server the files are only mounted into the app container, so:
//     sudo docker compose run --rm -v "$PWD/data/files:/data" -e STORAGE_DIR=/data migrate node scripts/sweep-orphans.mjs
//
// SAFETY: the app's own database login is subject to row-level security and sees NO letters or photos, so using it would make
// every file look orphaned. The script therefore refuses any connection that cannot see every row, and refuses to delete when
// the database knows no files at all.
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';

const url = process.env.MIGRATE_DATABASE_URL;
if (!url) { console.error('MIGRATE_DATABASE_URL is not set (the owner connection is required, see the header of this script)'); process.exit(1); }
const root = path.resolve(process.env.STORAGE_DIR ?? './storage');
const del = process.argv.includes('--delete');
const ageArg = process.argv.find(a => a.startsWith('--min-age-hours='));
const minAgeMs = (ageArg ? Number(ageArg.split('=')[1]) : 24) * 3_600_000;
if (!Number.isFinite(minAgeMs) || minAgeMs < 0) { console.error('--min-age-hours must be a number'); process.exit(1); }

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const [me] = await sql`select rolsuper or rolbypassrls as sees_all from pg_roles where rolname = current_user`;
  if (!me?.sees_all) { console.error('Refusing to run: this database login is subject to row-level security and would not see every file record.'); process.exit(1); }
  // Letter paths are stored relative to letters/, photo paths relative to the storage root.
  const letters = new Set((await sql`select path from letter_files`).map(r => path.join(root, 'letters', r.path)));
  const photos = new Set((await sql`select path from vehicle_photos`).map(r => path.join(root, r.path)));
  const known = new Set([...letters, ...photos]);

  async function* walk(dir) {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) yield* walk(p); else yield p;
    }
  }

  if (del && known.size === 0) { console.error('Refusing to delete: the database lists no files at all (wrong database or storage folder?).'); process.exit(1); }
  let orphans = 0, bytes = 0, young = 0;
  const now = Date.now();
  for (const base of ['letters', 'vehicles']) {
    for await (const file of walk(path.join(root, base))) {
      if (known.has(file)) continue;
      const st = await stat(file);
      if (now - st.mtimeMs < minAgeMs) { young++; continue; }
      orphans++; bytes += st.size;
      console.log(`${del ? 'removing' : 'orphan'}  ${path.relative(root, file)}  (${(st.size / 1024).toFixed(0)} KB, ${new Date(st.mtimeMs).toISOString().slice(0, 10)})`);
      if (del) await rm(file, { force: true });
    }
  }

  // The opposite problem: a database row whose file is missing (reported, never changed).
  let dangling = 0;
  for (const f of known) { try { await stat(f); } catch { dangling++; console.log(`MISSING FILE for a database row: ${path.relative(root, f)}`); } }

  console.log(`${orphans} orphan file(s), ${(bytes / 1048576).toFixed(1)} MB${del ? ' removed' : ' (dry run, use --delete to remove)'}; ${young} recent file(s) skipped; ${dangling} row(s) without a file.`);
  if (dangling) process.exitCode = 2;
} finally {
  await sql.end();
}
