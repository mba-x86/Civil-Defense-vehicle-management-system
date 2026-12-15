# Working on this repository

Palestinian Civil Defence vehicle management system (Arabic, RTL UI). Read `AGENTS.md` (Next.js 16 differs from older versions),
`README.MD`, `docs/DECISIONS.md` (confirmed business rules) and `docs/DEPLOY.md` (server, in Arabic) before changing behaviour.

## Rules for every session (local or cloud)
- **No AI attribution in git.** Never add `Co-Authored-By: Claude…`, «Generated with Claude Code» or any Claude author line to commits or pull requests. Commit as the configured git user.
- **Reply to the owner in English.** The app's UI text stays Arabic.
- **Branch:** `local-server` is the only and default branch. Work on it (or a short-lived branch merged back into it).
- Never commit `.env*` (except the `.example` files), `data/`, `storage/`, `backups/` or secrets.

## Setup
```bash
npm ci
# PostgreSQL 17 on localhost:5432, superuser postgres / password dev, empty database «cdvms»:
docker run -d --name cdvms-db -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:17 && sleep 5 && docker exec cdvms-db createdb -U postgres cdvms
#   (no Docker: install postgresql-17, set the postgres password to «dev», createdb cdvms)
cp .env.local.example .env.local
npm run db:setup                      # migrations + seed + first admin (admin@cd.ps / admin12345, local only)
psql -h localhost -U postgres -d cdvms -f db/demo_data.sql   # optional demo vehicles
npm run dev                           # http://localhost:3000
```

## Checks before committing
```bash
npm run typecheck && npm test         # 165+ unit tests, no database needed
# with the database (each runs in a transaction and rolls back):
for f in db/tests/*.sql; do psql -h localhost -U postgres -d cdvms -f "$f"; done
```
`db/tests/archive_audit_main.sql` ends with a `failed | total` line: failed must be 0.

## Things that bite
- Database rules live in Postgres (RLS, triggers, functions in `db/migrations/`). Add a new numbered migration; never edit an applied one.
- In browser tests, scope submit clicks to the form (`main form button[type=submit]`): the sidebar has a logout submit button.
- The audit log is append-only and hash-chained: do not try to delete or edit its rows.
- Windows checkouts: shell scripts and service files must stay LF (`.gitattributes` enforces it).
