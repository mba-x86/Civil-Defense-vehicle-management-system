# System audit and production-readiness assessment (26 Nov 2026)

Scope: the whole application (architecture, database, business workflows, security, reports/print/export, files, deployment, backup).
Method: seven specialised reviewers (security, database/business logic, admin end-to-end, letters/files/unit-manager end-to-end,
reports/print, infrastructure, architecture) worked in isolated scratch databases and containers, each with reproducible evidence;
the orchestrator then fixed the confirmed defects and re-tested. Raw findings: `docs/audit/REPORT-*.md`.

## Verdict

**The application is fit for institutional use on the stated deployment, subject to the conditions below.** No Critical finding was
found. Two High findings in the application (login guessing, and a unit manager cascade-deleting data they cannot see) and three High
findings in operations (no off-site copy, no backup alerting, backup growth) were confirmed. The application ones and the alerting and
growth ones are fixed; the off-site copy is an institutional decision (section "Conditions").

## What was verified by execution

- Fresh install and upgrade from every earlier schema; lossless; idempotent; 17 migrations.
- The maintenance state machine under illegal, repeated and concurrent calls (37 SQL checks, 12-worker stress: 0 invariant violations).
- Access rules for admin / unit manager / no role / anonymous on every table, page, route and download (3 SQL suites, browser tests).
- Backup → destroy → restore with identical checksums, including on a fresh server with different secrets.
- Production image builds and runs; the application recovers by itself after the database restarts or crashes.
- Dashboard, alerts, vehicle lists and reports always agree with independent SQL, for admins and unit managers.
- Reports/CSV: correct figures, formula-injection neutralised, Arabic fonts embedded, tables do not split rows, wide reports print landscape.
- 153 automated tests (was 15), type-check clean, 0 dependency vulnerabilities.

## Fixed during the audit

| Area | Fix |
|---|---|
| Security | Login throttling (5 per account+address, 30 per address, 20 per account, per 15 min), counted before the check; bcrypt cost 12 with automatic upgrade of old hashes; login checked inside the database and the app's database role can no longer read password hashes; photo upload tokens only for vehicles the caller can see; upload bodies capped while streaming; stored files can never be overwritten; letter scans are never cached by the browser (shared PCs); security headers; no password echoed back into forms |
| Data integrity | Database enforces "vehicle is in maintenance exactly while it has one open order"; one lock order (removes deadlocks); vehicles with an open order cannot be deleted; unit managers cannot delete vehicles that have letters or maintenance history; letter links protected; concurrent edits of one vehicle by two admins are detected; workshop renames reach existing orders |
| Correctness | Dates show the Palestine day (not UTC); vehicle codes normalised (Arabic digits, odd spaces); dates outside 1990–2100 rejected; Arabic validation messages; unit-manager reports show their unit |
| Reports | Landscape for wide reports, page numbers, phone/code direction, long-word overflow, CSV leading zeros and ISO dates, consistent sort order |
| Operations | Backup: de-duplicated archives, verified, owner-only, never overwritten, last-success marker; admin dashboard warns when the daily backup is older than 2 days or no USB copy exists after 45 days; restore works on a new server; `deploy/update.sh` (backup first, rollback image); USB copy retries, includes the office certificate authority; orphan-file cleanup tool with safety guards; Arabic error pages above the layout; documentation (recovery runbook, update, recommendations) |

## Conditions for production (decisions for the institution)

1. **Off-site, encrypted copy.** The USB drive stays at the same site as the server: it does not protect against fire, theft or ransomware,
   and it holds passwords and personal data. Use a second drive kept outside the building and encrypt it (LUKS). Consider a weekly
   cadence (one-line change, docs/DEPLOY.md §12): at the current monthly cadence a disk failure can lose up to a month of data.
2. **Rehearse the restore once** on a spare machine (docs/DEPLOY.md §10) before relying on it.
3. **Cloudflare Access** is the first barrier on the public address; the application's own login is the second. Review the Access policy
   periodically. (Not verifiable from here.)
4. **UPS and time sync** on the server (clean shutdown protects the database; correct clock matters for sessions and signed links).
5. **Before updating an existing server** read docs/DEPLOY.md §13 (vehicles whose status disagrees with their orders are reported, not
   silently changed).

## Open items (not fixed; none blocks go-live)

| Item | Why open |
|---|---|
| Session expires while a form is open → the typed input is lost (QA-ADMIN-15) | Fixing it means letting unauthenticated action requests past the gate; kept secure instead. Sessions last 14 days, so it is rare |
| Lock-out trade-off: 20 failed attempts on one account block it for up to 15 minutes, even for the real user | Inherent to throttling; self-heals; Cloudflare Access is the first barrier |
| Letters list has no search/pagination; whole-table loads on every page (fine for hundreds of vehicles; ~100 ms/3 MB at 5,000 vehicles, letters page 0.5–0.75 s at 30,000) | Not needed at current scale; revisit if the fleet grows past a few thousand |
| Uploaded images are checked by file signature, not decoded (a corrupt photo shows as a broken tile); rejected uploads give one generic message | Low impact |
| Excel behaviour of the CSV (text-formula cells, date detection, `;` list separator on some Windows setups) | Not testable here |
| Not verifiable from the development machine: USB mounting/full drive, Linux boot ordering, the Cloudflare tunnel and Access, NTP | Needs the real server |

## Business questions — status

The institution has since confirmed three of them (vehicle archiving instead of deletion, a full audit trail, and Main-Administrator-only password management). They are implemented and documented in **docs/DECISIONS.md**, together with their consequences. The remaining questions below are still open.

## Unresolved business questions (no policy was invented)

- ~~Archive instead of delete~~, ~~audit trail~~, ~~password authority~~: **decided**, see docs/DECISIONS.md. «Disable» still means delete.
- Any finished order can be reopened (not only the latest); maintenance stages can jump freely; past expected dates are accepted; finishing maintenance without a next-service date leaves the vehicle immediately overdue.
- Should plate and VIN be unique? Should the alef variants (إ/أ/ا) count as the same name?
- Should unit managers see maintenance status for their vehicles (migration 0011/0012 made it admin-only)?
- Overdue lists: most-overdue first (now consistent with the dashboard) — confirm this is what the Administration wants.
