# Civil Defence Vehicle Management System

نظام إدارة صيانة مركبات الدفاع المدني: أنواع المركبات، الوحدات، المركبات، تنبيهات التأمين والترخيص والصيانة، سير عمل الصيانة (5 مراحل)، الورشات، الكتب والمراسلات، التقارير، ومدراء الوحدات.

**Stack:** Next.js 16 (App Router, Server Actions) · TypeScript · PostgreSQL 17 (RLS) · Docker Compose. يعمل بالكامل على جهاز واحد بدون أي خدمة سحابية.

التنصيب على السيرفر: [docs/DEPLOY.md](docs/DEPLOY.md).

## Architecture
- **Database:** `db/platform.sql` (roles, `auth.uid()` / `auth.jwt()`, `auth.users`, `auth.sessions`) then `db/migrations/*.sql`, applied by `scripts/migrate.mjs`.
  Access rules live in Postgres RLS: every request runs in one transaction as role `authenticated`, with the user's claims in `request.jwt.claims` (`lib/db.ts` → `asClaims`).
- **Auth:** email + password (bcrypt via pgcrypto). The browser holds a random session token (httpOnly cookie); the database stores only its SHA-256 (`lib/session.ts`). A role or unit change, or a password change, ends the user's other sessions.
- **Files:** letter scans on disk under `STORAGE_DIR/letters/<letter>/<uuid>.<ext>`. Uploads and downloads go through `/api/files/*` with HMAC-signed, short-lived links; downloads also require a session that can see the letter (RLS); uploads are checked by content type (magic bytes) and size.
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
