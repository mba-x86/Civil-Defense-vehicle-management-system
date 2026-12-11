# REPORT-security (saved by orchestrator from the agent's final message)

Counts: Critical 0, High 2, Medium 4, Low 4. Evidence scripts: audit/security/ (t2c.mjs, t3b.mjs, t5_actions.mjs, rls1.sql).
NOT covered by the agent: /api/files route tests (signed-link reuse, upload limits), `npm audit` (orchestrator baseline: 0 vulnerabilities).

- SECURITY-01 High — no login throttling; bcrypt cost 6 (`gen_salt('bf')` default, hashes `$2a$06$`); min password 8. 200 guesses @40 concurrent in 7.6 s, no lockout.
  Fix: cost 12 in admin_save_user + scripts/migrate.mjs, rehash on login, per-email/IP failure counter, min length 10.
- SECURITY-02 High — a unit manager can delete a vehicle and cascade-erase letters, letter_files, maintenance orders and notes (FK cascades bypass RLS); delete button is shown to unit managers; scans orphaned on disk.
  Fix: block delete for unit managers when admin-only dependents exist (trigger) / drop DELETE right. Business question: should unit managers delete vehicles at all?
- SECURITY-03 Medium (code review) — signPhotoUpload doesn't check the vehicle/unit; no quota; PUT buffers the whole body without Content-Length; tunnel points at app:3000 bypassing Caddy's 12 MB limit; orphan files never swept.
- SECURITY-04 Medium — app DB role can read/update all of auth.users. Grant update(last_sign_in_at) only; verify passwords in a SECURITY DEFINER function.
- SECURITY-05 Medium — monthly USB backup unencrypted and includes .env (DB passwords, FILE_SECRET, tunnel token). Encrypt (LUKS) and exclude the tunnel token.
- SECURITY-06 Medium — no CSP/Permissions-Policy in the app; HSTS only in Caddyfile (tunnel path skips it). No XSS sink found (defence in depth).
- SECURITY-07 Low — `table in REF_PATH` accepts `toString`/`constructor`; use Object.hasOwn (no injection: identifiers quoted).
- SECURITY-08 Low — cookie Secure default false in code; fixed 14-day sessions, no concurrency cap; admin changing own password doesn't revoke other sessions.
- SECURITY-09 Low — `authenticated` can read/write public.schema_migrations on fresh install.
- SECURITY-10 Low — requireAdmin only in layouts for /letters, /maintenance, /settings (RLS still blocks data); denied pages return HTTP 200; x-forwarded-host spoof only if the edge forwards a client header.

Verified working: every page/API route without session → /login; unit manager gets no data from other units' vehicles, letters, users, maintenance, settings, CSV ?station=<other>; admin-only Server Actions replayed as unit manager changed nothing (setStage, setRunning, finish, addStageNote, deleteStageNote, deleteRef, deleteUser); cross-origin Server Action rejected; RLS matrix on fresh scratch DB held (no auth.* read, no admin_* calls, no workshop/order writes, no COPY PROGRAM, no object creation in public); CSV formula neutralisation works; admin_* SECURITY DEFINER pin search_path; compose publishes only 80/443.
Could not verify: Cloudflare Access policy/real tunnel target, production-build behaviour, Secure-cookie behaviour behind HTTPS.
Cleanup proven: scratch DB cdvms_security and role cdvms_app_security dropped; QA-security rows and users removed.
