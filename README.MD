# Civil Defence Vehicle Management System

نظام إدارة صيانة مركبات الدفاع المدني: أنواع المركبات، الوحدات، المركبات، تنبيهات التأمين والترخيص والصيانة، سير عمل الصيانة (5 مراحل)، الورشات، الكتب والمراسلات، التقارير، ومدراء الوحدات.

**Stack:** Next.js 16 (App Router, Server Actions) · TypeScript · PostgreSQL 17 (RLS) · Docker Compose. يعمل بالكامل على جهاز واحد بدون أي خدمة سحابية.

التنصيب على السيرفر: [docs/DEPLOY.md](docs/DEPLOY.md).

## Architecture
- **Database:** `db/platform.sql` (roles, `auth.uid()` / `auth.jwt()`, `auth.users`, `auth.sessions`) then `db/migrations/*.sql`, applied by `scripts/migrate.mjs`.
  Access rules live in Postgres RLS: every request runs in one transaction as role `authenticated`, with the user's claims in `request.jwt.claims` (`lib/db.ts` → `asClaims`).
- **Auth:** email + password (bcrypt via pgcrypto). The browser holds a random session token (httpOnly cookie); the database stores only its SHA-256 (`lib/session.ts`). A role or unit change, or a password change, ends the user's other sessions.
- **Files:** letter scans on disk under `STORAGE_DIR/letters/<letter>/<uuid>.<ext>` and optional vehicle photos under `STORAGE_DIR/vehicles/<vehicle>/<uuid>.<ext>`. Uploads and downloads go through `/api/files/*` with HMAC-signed, short-lived links; downloads also require a session that can see the letter (RLS); uploads are checked by content type (magic bytes) and size. A stored file is never overwritten, and `node scripts/sweep-orphans.mjs` lists (and with `--delete` removes) files no database row refers to, e.g. uploads abandoned before a form was saved.
- **Sign-in protection:** passwords are bcrypt (cost 12; older hashes are upgraded on the next sign-in) and checked inside the database. Failed sign-ins are throttled in memory (`lib/ratelimit.ts`): 5 per account and address, 30 per address, 20 per account, per 15 minutes.
- **Archive or delete:** archiving (with a reason, reversible) freezes a vehicle read-only with its whole history; deleting is permanent (guards of 0016 apply; the deleted rows stay in the audit trail).
- **Self-recovery:** `deploy/watchdog.sh` (systemd timer, every 2 min) starts stopped containers, restarts an unhealthy app and rolls back to the last version that ran healthy (`cdvms-app:good`).
- **Audit trail:** database triggers record every change (who, when, previous → new values) in an append-only, hash-chained `audit_log`; admins read it under الإعدادات ← سجل التدقيق and can verify the chain. Sign-ins are recorded too.
- **Passwords:** only the Main Administrator (`app_metadata.main`) creates accounts, sets passwords and has a self-service password change; emergency recovery: `scripts/reset-main-password.mjs`. See `docs/DECISIONS.md` for these decisions and their consequences.
- **Workflow transitions** (`start_maintenance`, `set_maintenance_stage`, `finish_maintenance`, `reopen_maintenance`, `cancel_maintenance`) are Postgres functions, so vehicle status and maintenance orders can never disagree.

## Run locally (development)
```bash
createdb cdvms
MIGRATE_DATABASE_URL=postgres://postgres@localhost/cdvms APP_DB_USER=cdvms_app APP_DB_PASSWORD=dev-pass \
  ADMIN_EMAIL=admin@example.ps ADMIN_PASSWORD=admin12345 node scripts/migrate.mjs --seed
DATABASE_URL=postgres://cdvms_app:dev-pass@localhost/cdvms FILE_SECRET=$(openssl rand -hex 32) npm run dev
npm test && npm run typecheck
psql cdvms -f db/tests/unit_manager_rls.sql   # access-rule audit (rolls back)
```
`db/demo_data.sql` adds sample vehicles.
