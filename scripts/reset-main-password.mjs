#!/usr/bin/env node
// Emergency recovery: sets a new password for the Main Administrator when it has been forgotten.
// Only the Main Administrator can change passwords inside the application, so if that password is lost nobody else can reset it;
// this is the way back in. It needs access to the server's database, i.e. physical / console access to the server.
//
//   On the server:   sudo docker compose run --rm -it migrate node scripts/reset-main-password.mjs
//   Development:     node --env-file=.env.local scripts/reset-main-password.mjs
//
// The new password is typed (hidden), or taken from NEW_PASSWORD. The change is recorded in the audit trail (actor «system»,
// as a password change that shows «(changed)», never the value) and all of the account's sessions end.
import postgres from 'postgres';

const url = process.env.MIGRATE_DATABASE_URL;
if (!url) { console.error('MIGRATE_DATABASE_URL is not set (the owner connection is required)'); process.exit(1); }

function askHidden(prompt) {
  return new Promise(resolve => {
    if (!process.stdin.isTTY) { console.error('A terminal is needed to type the password (use `docker compose run --rm -it`), or set NEW_PASSWORD.'); process.exit(1); }
    process.stdout.write(prompt);
    let pw = '';
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    const onData = ch => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', onData); process.stdout.write('\n'); resolve(pw); return; }
        if (c === '\u0003') process.exit(130);                       // Ctrl+C
        if (c === '\u007f' || c === '\b') pw = pw.slice(0, -1); else pw += c;
      }
    };
    process.stdin.on('data', onData);
  });
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const mains = await sql`select id, email from auth.users where raw_app_meta_data ->> 'main' = 'true'`;
  if (mains.length !== 1) { console.error(`Expected exactly one Main Administrator, found ${mains.length}.`); process.exitCode = 1; }
  else {
    const pw = process.env.NEW_PASSWORD ?? await askHidden(`New password for ${mains[0].email} (8 characters at least): `);
    if (pw.length < 8) { console.error('The password must have at least 8 characters.'); process.exitCode = 1; }
    else {
      if (!process.env.NEW_PASSWORD) {
        const again = await askHidden('Type it again: ');
        if (again !== pw) { console.error('The two entries differ. Nothing was changed.'); process.exit(1); }
      }
      await sql.begin(async tx => {
        await tx`update auth.users set encrypted_password = extensions.crypt(${pw}, extensions.gen_salt('bf', 12)), updated_at = now() where id = ${mains[0].id}`;
        await tx`delete from auth.sessions where user_id = ${mains[0].id}`;
      });
      console.log(`Password changed for ${mains[0].email}. Their open sessions were ended; they can sign in with the new password now.`);
    }
  }
} finally {
  await sql.end();
}
