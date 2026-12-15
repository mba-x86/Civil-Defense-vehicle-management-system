# System integrity audit: vehicles, correspondence, maintenance (15 Dec 2026)

Scope: the whole repository at `dc30fd4`: 20 migrations, `lib/`, every page and component, the file route, tests.
Method: read every data path end to end, then checked each suspected defect against a scratch PostgreSQL 17 built with
`npm run db:setup` and `db/demo_data.sql`. Every probe ran in one transaction and was **rolled back**. No application code was changed.
Baseline before the probes: `npm run typecheck` clean, 165/165 unit tests, `db/tests/*.sql` all pass (`archive_audit_main` 0 failed of 52).

Evidence labels: **Confirmed (SQL)** = reproduced in the database · **Confirmed (code)** = follows directly from the code, not run in a browser ·
**Suspected** = plausible, not reproduced.

---

## A. System overview

| Layer | What it is |
|---|---|
| UI | Next.js 16 App Router, server components; mutations are Server Actions in `lib/actions.ts` and `lib/userActions.ts`. Reads in `lib/queries.ts` build JSON rows in SQL. |
| Auth | `proxy.ts` gates every page; `lib/session.ts` resolves the cookie to claims **on every request** from `auth.users` (role changes apply at once). |
| Authorisation | PostgreSQL RLS. `withUser()` runs each request in one transaction as role `authenticated` with `request.jwt.claims`. Admin = `app_metadata.role='admin'`; unit manager = `role='unit_manager'` + `station_id`. Since 0012 unit managers see only their unit's vehicles, photos, types; letters, orders, notes and workshops are admin-only. |
| Workflow | `start_/set_maintenance_stage/finish_/reopen_/cancel_maintenance`, `set_maintenance_running` are SQL functions. Deferred constraint triggers (0016) enforce *status = 'maintenance' ⇔ exactly one open order*. |
| Correspondence | `letters` (direction `out`/`in`, `reply_to` → outgoing letter, status kept by trigger `letters_sync_reply_status`), `letter_files` on disk via signed `/api/files` links. |
| History | Append-only hash-chained `audit_log` written by triggers on every business table and `auth.users`. Archive (0018) freezes a vehicle. |
| Dashboards/reports | Computed in TypeScript from whole-table loads (`getFleet`, `getOpenOrders`, `getLetters`): `app/(app)/page.tsx`, `components/dashboard/Hero.tsx`, `lib/reports.ts`, alerts in `lib/domain.ts`. |

Data model of the three systems:

```
vehicles 1──* maintenance_orders *──1 workshops (workshop_id, + denormalised `workshop` text)
   │                  │ letter_id (0..1, unique: one order per letter, ever)
   │                  └──* maintenance_stage_notes (stage number, no stage timestamps)
   └──* letters (vehicle_id NOT NULL) ──* letter_files
           └── reply_to → letters (incoming → outgoing, same vehicle enforced)
vehicles.status ∈ {ready, maintenance, out_of_service} + vehicles.is_running (+ maintenance_orders.running copy)
```

## B. Business-logic assessment

| Requirement (from the brief) | Verdict | Where |
|---|---|---|
| Vehicle has its own identity and operational status | Partly. Operational state and maintenance state share one column; the pre-maintenance state is lost | INT-02, INT-03 |
| A maintenance request does not imply out of service | Data model supports it (`is_running`), headline readiness ignores it | INT-03 |
| Vehicle has many orders and many letters | Yes | — |
| Incoming letter without an outgoing one | Yes (`direction='in'`, `reply_to` null) | — |
| Incoming letter answering an outgoing one | Yes, status synced by trigger | (race: INT-17) |
| **General correspondence with no vehicle** | **No**: every letter must have exactly one vehicle | INT-01 |
| Maintenance references relevant correspondence | Only one letter, chosen at creation, never changeable | INT-06 |
| Stage lifecycle with per-stage history | Notes per stage only; no stage timestamps; any stage jump allowed | INT-08 |
| Completing maintenance keeps its correspondence | Yes. Cancelling deletes the order (and its link) | INT-09 |
| Changing vehicle data does not corrupt history | Mostly. Unit reassignment re-attributes history; archive freeze is incomplete | INT-04, INT-15 |
| Unit managers manage their own vehicles, not maintenance | Yes, in RLS and triggers (verified by existing suites) | INT-11 (UI link) |

What works and was verified (not issues): the maintenance invariant, lock order, duplicate open orders (unique index), letter id
pre-generation (a double submit updates instead of duplicating), vehicle optimistic lock (`version` = `updated_at`), RLS on every table for both
roles, file download needing both a signed link and an RLS-visible row, upload magic-byte checks, audit chain verification, document alerts.

---

## C. Critical issues

None at CRITICAL level. No security hole or data corruption reachable by a non-admin was found. The HIGH items are business-workflow gaps.

### INT-01 · HIGH · Correspondence: a letter cannot exist without a vehicle, and covers only one vehicle
- **Evidence:** Confirmed (SQL): `insert into letters (vehicle_id …) values (null …)` → `null value in column "vehicle_id" … violates not-null constraint`.
- **Files/objects:** `letters.vehicle_id uuid not null references vehicles on delete cascade` (0003); `letterSchema.vehicle_id: z.uuid(...)` (`lib/schemas.ts`); `LetterForm` always renders `VehiclePicker`; letters page subtitle «كل كتاب مرتبط بمركبة».
- **Observed:** general circulars, letters about several vehicles, or administrative mail cannot be registered. A letter about 3 vehicles must be entered 3 times.
- **Expected (brief §3.2, §3.4):** correspondence is an independent system; general letters exist with no vehicle.
- **Root cause:** the letters module was built as a child of vehicles (0003) and every later rule assumes a vehicle.
- **Dependencies:** `letters_reply_guard` (reply vehicle = parent vehicle), `letters_link_guard`, `start_maintenance` (`letter_mismatch`), `block_archived_child`, `audit_row` (vehicle_id), `vehicles_delete_guard` (counts letters), `deleteVehicle` (collects scan paths by vehicle), `reports.ts inScope(l.vehicle_id)`, letters list/detail (`l.vehicles?.code`), `getOutLetters`, `SendFields` (filters letters by vehicle).
- **Consequence:** the correspondence register is incomplete, so "all letters" counts and searches are not the institution's real register.
- **Correction:** decision first (see §J, Q1). If confirmed: new migration making `vehicle_id` nullable; guards rewritten with `is not distinct from`; reply inherits the parent's vehicle (null included); reports treat null as "general" (shown in all-units scope only); a «بدون مركبة / عام» choice in `LetterForm`. Multi-vehicle letters need a `letter_vehicles` link table: larger change, separate decision.
- **Verify:** SQL test inserting a general letter, a reply to it, deleting a vehicle (general letters untouched), report counts with and without unit filter.

### INT-02 · HIGH · Maintenance overwrites the vehicle's operational status; cancel and finish force «ready / running»
- **Evidence:** Confirmed (SQL). Vehicle `out_of_service / not running` → `start_maintenance(...running=false)` → `cancel_maintenance` ⇒ **`ready / true`**. Same vehicle → start → `finish_maintenance` ⇒ `ready / true`.
- **Files/objects:** `cancel_maintenance` (0013/0016: `update vehicles set status='ready', is_running=true`), `finish_maintenance` (0016), `start_maintenance` (0006: overwrites `status`), confirm text in `MaintenanceActions.tsx` («وتعود المركبة «جاهزة»»).
- **Observed:** cancelling an order entered by mistake on an out-of-service vehicle reports it ready and running on the dashboard, in reports and in the readiness gauge.
- **Expected:** cancelling restores the state before the order. Finishing returns the vehicle to service only if it is really serviceable (decision, Q2).
- **Root cause:** one enum holds both the operational state (ready / out of service) and the workflow state (maintenance); the state before maintenance is not stored anywhere.
- **Dependencies:** deferred invariant triggers (0016), `vehicles_unit_guard` (0011), `saveVehicle` (keeps `maintenance`), `buildAlerts` (skips service alert in maintenance), every readiness figure (INT-03).
- **Correction:** new migration adding `maintenance_orders.prior_status`, `prior_running` filled by `start_maintenance`; `cancel_maintenance` restores them; `finish_maintenance` takes an optional resulting status (default `ready`), exposed in the finish form. Do not split the enum now (too wide a change).
- **Verify:** extend `db/tests/dbdomain_state_machine.sql`: out_of_service → start → cancel ⇒ out_of_service/false; finish with explicit `out_of_service`; invariant still holds.

## D. Integration gaps

### INT-03 · MEDIUM · Readiness figures count «in maintenance but running» as not ready, and the formula exists three times
- **Evidence:** Confirmed (code). `Hero.tsx` `ready = status==='ready'`, gauge `pct = ready/total`; `app/(app)/page.tsx` `typeMap` (by type); `lib/reports.ts summary.group()` (`pct(r, …)` with `status==='ready'`). Running counts are shown only as a secondary line.
- **Observed:** a vehicle sent with a minor fault and `running=yes` lowers «جاهزية الأسطول» exactly like a broken one.
- **Expected (brief §3.1):** a maintenance request must not by itself mean not operational. Which number is «readiness» is a business definition (Q3).
- **Root cause:** INT-02 plus three independent implementations of the same statistic.
- **Correction:** one `fleetStats(vehicles)` in `lib/domain.ts` used by Hero, dashboard and reports; after the decision, readiness = `is_running` (or keep `status`, and label it «جاهزة دون صيانة»). Unit test that all three agree.
- **Verify:** unit test on `fleetStats`; compare dashboard and `summary` report on the same data.

### INT-04 · MEDIUM · An archived vehicle's records are not frozen: letters, scans, notes and finished orders can still be changed or deleted
- **Evidence:** Confirmed (SQL), as admin on an archived vehicle: delete letter ✔, add letter file ✔, delete letter file ✔, delete stage note ✔, update a finished order ✔, `cancel_maintenance` on a finished order (deletes it) ✔. Blocked only: new letters/orders, photo changes, any letter update that lists `vehicle_id` (the app's edit form, so editing fails with «مؤرشفة»).
- **Files:** 0018 `block_archived_child` is attached only to `letters (insert, update of vehicle_id)`, `maintenance_orders (insert)`, `vehicle_photos (insert, delete)`. `app/(app)/letters/[id]/page.tsx` shows «حذف», «تعديل», «إضافة ملفات» and file delete with no archive check.
- **Expected (docs/DECISIONS.md §1):** «becomes read-only with its whole history».
- **Consequence:** the documented guarantee does not hold; the letter page offers actions that either fail (edit) or silently alter an archived record (delete, files).
- **Correction:** new migration attaching an archive guard to `letters` (update, delete), `letter_files` (insert, delete), `maintenance_orders` (update, delete), `maintenance_stage_notes` (insert, delete), resolving the vehicle through the parent row. Keep vehicle deletion working: the guard must allow rows removed by the cascade of a vehicle delete (check `pg_trigger_depth()` or skip when the vehicle row is gone). Hide the actions on the letter page when `l.vehicles` is archived (needs `archived_at` in `LETTER_J`).
- **Verify:** add the six cases to `db/tests/archive_audit_main.sql` (expect `vehicle_archived`) plus «delete archived vehicle still cascades».

### INT-05 · MEDIUM · Pending outgoing letters of an archived vehicle can never be answered and keep counting as pending; reports disagree
- **Evidence:** Confirmed (SQL): after `archive_vehicle`, inserting the reply ⇒ `vehicle_archived`; the letter stays `pending`. Confirmed (code): `getLetters()` has no archive filter → dashboard «كتب بانتظار الرد» and the all-units `letters-pending` report include it; with a unit selected, `reports.ts inScope()` looks it up in `getFleet()` (active vehicles only) and drops it. Sum of per-unit reports ≠ all-units report.
- **Also:** a unit manager may archive their own vehicle (0018 `archive_vehicle`) while it has admin-only pending letters they cannot see, which blocks the administration's correspondence until an admin un-archives.
- **Correction:** decide (Q4) whether replies to an archived vehicle's letters may still be registered (recommended: allow incoming replies; correspondence is independent). Make every letter statistic use one scope rule (`getLetters` + the same filter in dashboard and reports). Show «مركبة مؤرشفة» on such letters.
- **Verify:** SQL test archive → reply; report test comparing all-units vs Σ units.

### INT-06 · MEDIUM · Maintenance ↔ correspondence link is minimal and one-way
- **Evidence:** Confirmed (SQL): a letter already used by a finished order cannot be linked to another order (`one_order_per_letter`). Confirmed (code): `letter_id` is written only by `start_maintenance`; no action updates it (`grep letter_id` in `lib/actions.ts`); `MaintenanceCard` shows it but cannot change it; the vehicle page «سجل الصيانة» never shows the letter; the letter page's «مرتبط بأمر صيانة» links to `/maintenance`, which lists open orders and only the last 10 finished.
- **Observed workflow break (brief §3.3 steps 1–6):** the outgoing request can be linked when the order is opened, but the incoming approval cannot be attached to the order, and a letter registered after the order was opened can never be linked. `deleteLetter` silently nulls the order's link (`on delete set null`); its confirmation text does not say so.
- **Correction:** decide (Q5) the cardinality. Minimum: actions `linkOrderLetter`/`unlinkOrderLetter` (admin, same-vehicle check reused from `start_maintenance`), show the letter in vehicle history, link the letter page to the vehicle page section, mention the link in the delete confirmation. If an order may carry several letters, a `maintenance_order_letters` table replaces `letter_id` (bigger migration).
- **Verify:** SQL tests for link/unlink/mismatch; manual check on vehicle and letter pages.

### INT-07 · MEDIUM · Any finished order can be reopened, including an older one; the timeline then overlaps and the first finish date is lost
- **Evidence:** Confirmed (SQL). Vehicle with order A (finished 50 days ago) and order B (finished today): `reopen_maintenance(A)` succeeds, A becomes open at stage 4, re-finishing gives A = 16 Oct → 15 Dec spanning B. The original `finished_at` of A survives only in the audit log.
- **Files:** `reopen_maintenance` (0016), «إعادة فتح» on every row of «آخر ما أُنجز» (`app/(app)/maintenance/page.tsx`), which can list two orders of the same vehicle.
- **Consequence:** workshop average duration (`workshops/[id]`), vehicle history order, and any future downtime statistic become wrong.
- **Correction:** in a new migration, `reopen_maintenance` refuses unless the order is the vehicle's latest (`not exists (… started_at > o.started_at)`); UI shows «إعادة فتح» only on the latest finished order per vehicle. Keeping the first finish date needs INT-08's event table.
- **Verify:** SQL test: reopen older ⇒ refused; reopen latest ⇒ OK.

### INT-08 · MEDIUM · Stage history is not recorded; stages can jump freely
- **Evidence:** Confirmed (SQL): `set_maintenance_stage(order, 5)` from stage 1 succeeds. Confirmed (schema): `maintenance_orders.stage` is the only stage data; notes carry a stage number but no stage dates exist.
- **Expected (brief §3.3 step 9):** each stage keeps its information and history.
- **Consequence:** no «time in diagnosis/repair», no proof of when the vehicle was handed over; only an admin reading raw audit JSON can reconstruct it.
- **Correction:** `maintenance_stage_events(order_id, stage, at, actor)` written by `start/set_stage/finish/reopen` (one migration, functions only, no app change needed to record); show it in the vehicle history. Whether jumps are allowed is Q6.
- **Verify:** SQL test sequence → expected event rows.

### INT-09 · MEDIUM · Cancelling an order deletes it; there is no «cancelled» state
- **Evidence:** Confirmed (code + SQL): `cancel_maintenance` = `delete from maintenance_orders` (notes cascade, letter link gone, workshop statistics change). The function also deletes **finished** orders when called directly (the UI shows it only on open ones).
- **Consequence:** a real cancellation (vehicle withdrawn from the workshop) is indistinguishable from a typo and leaves no operational record except the audit log.
- **Correction:** decision (Q7). Minimum: `cancel_maintenance` refuses finished orders. Preferred: `cancelled_at`, `cancel_reason` columns, invariant/queries treat cancelled as closed, keep «حذف» only for orders created today by mistake.
- **Verify:** SQL test cancel finished ⇒ refused; cancelled order excluded from open lists, kept in history.

### INT-10 · MEDIUM · Deleting a unit strands its unit managers, and the error they then see is wrong
- **Evidence:** Confirmed (SQL): unit with a manager and no vehicles can be deleted; the manager's `station_id` points nowhere; they sign in, see 0 vehicles, and adding a vehicle fails with FK `23503`, which `dbMessage` maps to «لا يمكن الحذف: السجل مرتبط بمركبات». Previously reported as DBDOMAIN-08 (Nov 2026), still open.
- **Files:** `deleteRef('stations')`, `admin_save_user` checks the station only when saving, `dbMessage` case `23503`.
- **Correction:** `before delete on stations` trigger refusing while `auth.users.raw_app_meta_data->>'station_id'` references it; users page shows the managers per unit; `dbMessage` distinguishes insert/update FK errors from delete.
- **Verify:** SQL test delete unit with manager ⇒ refused.

## E. Functional issues

### INT-11 · LOW · Unit-manager dashboard: maintenance card leads to a 404 and always says «لا تأخير»
- **Evidence:** Confirmed (code). `Hero.tsx` filters only the letters card for `canSend=false`; the «في الصيانة» card links to `/maintenance`, whose layout calls `requireAdmin()` → 404. `lateOrders` is 0 for unit managers because orders are not loaded (`admin ? getOpenOrders() : []`), so «لا تأخير» is shown regardless.
- **Correction:** for unit managers link to `/vehicles?status=maintenance` and hide the lateness line.
- **Verify:** sign in as a unit manager, click the card.

### INT-12 · MEDIUM · Correspondence is not searchable
- **Evidence:** Confirmed (code). `/letters` has five type chips, no text search (number, subject, sender, date range, vehicle), no pagination; documented as an open item in `docs/AUDIT.md`.
- **Expected (brief §3.2):** incoming and outgoing letters independently searchable.
- **Correction:** search by number/subject/recipient/date/vehicle in SQL (`getLetters(filter)`), page of 50. Independent of INT-01.

### INT-13 · LOW · Silent no-ops
- `addStageNote`, `deleteStageNote` return nothing on refusal (non-admin, order finished meanwhile, bad id): the form simply clears. `deleteLetterFile` redirects back as if it succeeded when no row was deleted (`deletePhoto` does report it).
- **Correction:** return an error state or redirect with `?error=` as the other actions do.

### INT-14 · LOW · Audit trail gaps for deleted records
- **Evidence:** Confirmed (SQL): deleting a letter cascades its `letter_files`; their audit rows get `vehicle_id = NULL` (`audit_row` looks the vehicle up through the already-deleted letter). Confirmed (code): `getAudit` filters by vehicle through `left join vehicles`, so after a vehicle is deleted its history cannot be found by vehicle code (DECISIONS §1 says it «remains in the audit trail»).
- **Correction:** store `vehicle_code` in `audit_log` at write time (new column, filled by `audit_row`), resolve `letter_files` vehicle via `OLD` data passed from the letters trigger or from the path's letter id captured before deletion; filter on the stored code.

### INT-15 · LOW · Historical attribution follows current data
- Unit reassignment: orders and letters store no unit, so history moves with the vehicle (letters list, workshop page, reports show the current unit). Only the audit log keeps the old unit.
- Workshop rename: `saveRef` rewrites `maintenance_orders.workshop` for every past order (app code, not a trigger); the UI already prefers `workshops.name`, so the copied text is only used after a workshop is deleted.
- **Correction:** only if historical-unit reporting is wanted (Q8): add `station_id` snapshot to `maintenance_orders` at start. Otherwise document.

### INT-16 · INFORMATIONAL · No historical maintenance reporting
All 12 reports describe the current state. There is no report of completed orders per period, per unit or per workshop, or of vehicle downtime. Depends on INT-07/INT-08 for correct durations.

## F. Database integrity

| ID | Finding | Status |
|---|---|---|
| INT-01 | `letters.vehicle_id NOT NULL` contradicts general correspondence | Confirmed |
| INT-02 | Pre-maintenance state not stored; `cancel`/`finish` hard-code `ready` | Confirmed |
| INT-04 | Archive guard covers only inserts/vehicle moves | Confirmed |
| INT-06 | `one_order_per_letter` + single `letter_id` | Confirmed |
| INT-07/08 | No stage or reopen history; `finished_at` overwritten | Confirmed |
| INT-09 | Cancel is a hard delete (also of finished orders) | Confirmed |
| INT-10 | Unit managers' `station_id` in JSON has no referential check | Confirmed |
| Redundancy | `maintenance_orders.running` duplicates `vehicles.is_running` while open (kept in sync only by the functions); `maintenance_orders.workshop` duplicates `workshops.name` | By design, keep; note the coupling |
| INT-17 | **Suspected (not reproduced):** `letters_sync_reply_status` computes «has replies» from the statement snapshot; a reply inserted and another deleted concurrently for the same outgoing letter could leave it `pending` with a reply. Low probability (single office, admin-only) | Suspected, LOW |

No orphan-producing foreign key was found besides INT-10; vehicle deletion cascades are guarded (0016) and audited.

## G. Architectural issues (no rewrite proposed)

- **Business rules split between SQL and TypeScript without a contract.** State rules are in SQL (good); statistics and scope rules are in TypeScript and duplicated (INT-03, INT-05). One `lib/stats.ts` used by dashboard, Hero and reports removes the drift.
- **Whole-table loads** (`getFleet`, `getLetters`, `getOpenOrders`) then filtering in JS. Fine at today's scale (prior audit: 100 ms at 5,000 vehicles); it is also why scope rules diverge. Move filters into SQL when INT-12 is done.
- **Error mapping by substring** (`dbMessage` checks `message.includes(...)`) and SQLSTATE: generic codes are reused for different meanings (`23503` in INT-10, `P0002` for both «not found» and «wrong state»). Raise distinct `errcode`/`hint` values in new functions.
- **No automated end-to-end coverage.** Unit tests cover pure functions; DB suites are run by hand; there is no CI and no test drives a Server Action against a database (saveLetter, startMaintenance, archive, deleteVehicle).

## H. Regression risks (dependencies to respect when fixing)

| Change | What it can break |
|---|---|
| Nullable `letters.vehicle_id` (INT-01) | `letters_reply_guard`, `start_maintenance` letter check, `block_archived_child`, `audit_row`, `vehicles_delete_guard`, `deleteVehicle` path collection, `reports.ts inScope`, `SendFields`, every `l.vehicles?.code` render, unit-manager RLS if letters are ever re-opened to them |
| Archive guards on children (INT-04) | Vehicle deletion cascade (must still pass), `saveLetter` reply-moving update, `deleteLetter` file cleanup ordering, audit triggers firing order |
| Prior-status columns (INT-02) | Deferred invariant triggers (status must still be `maintenance` exactly while open), `vehicles_unit_guard`, `saveVehicle` maintenance branch, existing open orders (backfill `prior_status='ready'`) |
| Readiness definition (INT-03) | Gauge verdict thresholds, by-type bars, `summary` CSV columns, vehicles filter `status=ready`, printed reports already handed out |
| Stage events (INT-08) / reopen rule (INT-07) | `finish_maintenance` sets stage 5; `reopen` sets stage 4; workshop average duration |
| Cancel as status (INT-09) | `one_open_order_per_vehicle` index predicate, invariant function, `getOpenOrders`, workshop load, `getUnlinkedLetters` |

## I. Recommended corrections: prioritised plan

Each step is one migration (never editing an applied one) plus its app change and SQL test, in this order because later steps depend on earlier ones.

| # | Item | Needs decision? | Size |
|---|---|---|---|
| 1 | INT-04 archive freeze for children + hide letter-page actions | No (already decided) | S |
| 2 | INT-10 block deleting a unit with managers; fix `23503` message | No | S |
| 3 | INT-07 reopen only the latest order (DB + UI) | Q6 partly; recommended default | S |
| 4 | INT-09 minimum: `cancel_maintenance` refuses finished orders | No | XS |
| 5 | INT-02 store and restore pre-maintenance status; finish chooses result | Q2 | M |
| 6 | INT-03 single `fleetStats`; readiness definition | Q3 | S |
| 7 | INT-11, INT-13 UI fixes | No | XS |
| 8 | INT-08 stage events table | Q6 | M |
| 9 | INT-06 link/unlink letters on orders; show links on vehicle and letter pages | Q5 | M |
| 10 | INT-05 replies to archived vehicles; one letter-scope rule | Q4 | S |
| 11 | INT-12 letter search and pagination | No | M |
| 12 | INT-01 general correspondence | Q1 | L |
| 13 | INT-14, INT-15, INT-16 audit code snapshot, unit snapshot, history reports | Q8 | M |
| 14 | Tests: a DB-backed test runner (vitest + scratch DB) for the Server Actions above; CI running `typecheck`, `test` and `db/tests` | No | M |

## J. Decisions needed from the institution (no policy was invented)

1. **Q1** May a letter exist without a vehicle (general correspondence)? May one letter concern several vehicles?
2. **Q2** When maintenance finishes, does the vehicle always return «جاهزة», or does the finisher choose?
3. **Q3** Does a vehicle «in maintenance but running» count toward fleet readiness?
4. **Q4** May replies be registered for letters of an archived vehicle?
5. **Q5** May a work order carry several letters (request, approval, invoice)? May one letter cover several orders?
6. **Q6** Must stages advance one at a time? Which orders may be reopened?
7. **Q7** Is there a real «cancelled» outcome for a work order, distinct from deleting a typo?
8. **Q8** Should history keep the unit a vehicle belonged to at the time?

## K. Fix status (applied 15 Dec 2026, migrations 0021–0024)

| Issue | Status | Where |
|---|---|---|
| INT-01 general correspondence | **Open**: needs Q1 | — |
| INT-02 forced «ready / running» | **Partly fixed.** Cancel restores the pre-maintenance status (`prior_status`). Finish still returns «جاهزة»: needs Q2 | 0023, `MaintenanceActions` |
| INT-03 readiness formula | **Fixed** (one `fleetStats`). The definition is unchanged: needs Q3 | `lib/domain.ts`, Hero, dashboard, reports |
| INT-04 archive freeze | **Fixed**: letters, scans, orders and notes frozen. Letter page read-only, edit page redirects | 0021, `letters/[id]` |
| INT-05 archived letters in reports | **Fixed**: letter scope follows the letter's vehicle's unit, archived vehicles marked. Replies to archived vehicles are still refused: needs Q4 | `lib/reports.ts` |
| INT-06 order ↔ letter | **Fixed for one letter**: attach, change or remove later; same-vehicle check; shown on the vehicle and letter pages. Several letters per order: needs Q5 | 0023, `OrderLetter` |
| INT-07 reopening older orders | **Fixed** in the database and the UI (`can_reopen`) | 0023, maintenance page |
| INT-08 stage history | **Fixed**: `maintenance_stage_events`, shown under each order. Free stage jumps remain: needs Q6 | 0023 |
| INT-09 cancel deletes history | **Fixed minimum**: finished and reopened orders cannot be deleted. A «cancelled» state: needs Q7 | 0023 |
| INT-10 unit deletion strands managers | **Fixed**: delete blocked, existing cases reported. `23503` message split | 0022, `dbMessage` |
| INT-11 unit-manager maintenance card | **Fixed**: links to `/vehicles?status=maintenance`, no lateness line | Hero |
| INT-12 letter search | **Fixed**: SQL search, Arabic folding, date range, 50 per page | `getLetterPage`, letters page |
| INT-13 silent no-ops | **Fixed**: notes and scans report «already gone» or the database error | `lib/actions.ts` |
| INT-14 audit gaps | **Fixed**: cascaded rows keep the vehicle; the filter finds deleted vehicles | 0024, `getAudit` |
| INT-15 attribution follows current data | **Partly fixed**: workshop renames no longer rewrite orders of archived vehicles. Unit snapshot: needs Q8 | `saveRef` |
| INT-16 historical reports | **Open**: needs Q8 | — |
| INT-17 reply race | Not reproduced; unchanged | — |

Verification: `npm run typecheck`; `npm test` (173 tests); every `db/tests/*.sql`, including the new `integrity_fixes.sql` (38 checks, 0 failed).
A browser pass as the admin covered letter search, paging, the stale-page redirect, the read-only archived letter and its edit redirect, linking a letter
from the maintenance card, the stage timeline and the dashboard cards.

## Not verified

- The unit-manager dashboard (INT-11) was checked in code only; the admin views were clicked (section K).
- INT-17 race was not reproduced.
- Deployment, backups, Cloudflare and USB paths were out of scope this time (covered by `REPORT-infra.md`).
