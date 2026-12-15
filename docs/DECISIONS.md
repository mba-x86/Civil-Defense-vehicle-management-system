# Confirmed business decisions and how the system implements them

These decisions were confirmed by the institution (Nov 2026) and replace the open questions in `docs/AUDIT.md`.
Each section says what was decided, how it behaves now, and the consequences that follow from it.

---

## 1. Vehicles: archive (reversible) and delete (permanent)

**Decision.** First (Nov 2026): vehicles are archived, never deleted. **Revised (Dec 2026): the delete button is restored**, next to archiving.

**How it works**
- **«أرشفة»** (admins, and unit managers for their own unit): asks for a reason; the vehicle leaves the operational fleet, alerts and reports, becomes
  read-only with its whole history (maintenance, letters and scans, photos), and appears under **المركبات ← الأرشيف** and in the report
  **سجل المركبات المؤرشفة**. It can be un-archived. A vehicle in maintenance cannot be archived.
- **«حذف»**: permanent. The vehicle, its maintenance orders and notes, its letters with their scans, and its photos are removed (files too).
  The confirmation lists what will go and points to archiving as the alternative. An archived vehicle can also be deleted.
- Rules kept from the audit (migration 0016): a vehicle with an open maintenance order cannot be deleted; a unit manager cannot delete a vehicle that has letters
  or maintenance history (those are admin-only records he cannot even see).
- **What stays after a deletion:** every deleted row (the vehicle and everything with it) remains in the audit trail with who and when. The scanned files and photos do not
  (they are removed from the disk); they remain only in backups taken before the deletion.

**Consequences**
- Deletion is the one action that loses documents. Prefer archiving for vehicles that only left service.
- An archived vehicle keeps its code reserved; a deleted one frees it.
- «Movement sheets» (كشوف الحركة) do not exist in the system yet; when they are added they must follow the same rule (removed on delete, kept on archive).

---

## 2. A comprehensive audit trail

**Decision.** The system records who did each action, what changed, when, and the previous and new values where applicable.

**How it works**
- Recorded **by the database itself** (triggers), so no code path, script or future feature can change data without a record. Covered: vehicles,
  vehicle types, units, workshops, maintenance orders and their stage notes, letters and their files, vehicle photos, **user accounts** (create, role/unit change,
  password change shown only as «changed», delete) and **sign-ins** (successful, and failed attempts for real accounts).
- Each entry has: time (stored in UTC, shown in Palestine time), actor (name, email, role), action (add / edit / delete / archive / un-archive / sign-in),
  the record and its readable name, the vehicle it belongs to, and for an edit **only the changed fields as «previous ← new»**. Inserts and deletes keep the full row.
- Screen: **الإعدادات ← سجل التدقيق** (admins only): filters by area, action, user, vehicle code and date range, pagination, and a **«التحقق من سلامة السجل»** button.
  Each vehicle page (admins) shows its own recent history.
- **Tamper-evident.** The log is append-only (the database rejects update, delete and truncate, even for the owner) and **hash-chained**: each entry carries a hash of
  its content and of the previous entry, so editing or removing a past entry breaks the chain and the verification button reports the first broken entry.
- The order of events follows an ever-increasing number, not the clock, so a clock correction never reorders history.
- Backed up with the database like everything else.

**Limits (stated plainly)**
- Reading is not logged (who *viewed* a letter), only changes and sign-ins.
- Removing the **newest** entries cannot be detected by the chain alone (there is nothing after them to break); backups are the protection.
- A database superuser can disable the protections, but the broken chain would then show it.
- Only admins can read the log. Unit managers cannot see even their own unit's history (a choice that can be widened).
- The log grows forever (small rows; years of normal use are a few hundred MB at most) and is never deleted.
- Changes made by server tools (migrations, the recovery script, bulk imports) appear with the actor **«النظام»**.

---

## 3. Password management belongs to the Main Administrator

**Decision.** Only the Main Administrator may change their own password; password management for everyone else stays under the Main Administrator's authority.

**How it is interpreted** (the decision does not define «Main Administrator», so this is stated openly)
- The **Main Administrator (المدير الرئيسي)** is one designated administrator account: the one created by the installer (on existing installations, the first administrator ever created). It is
  marked in the account's metadata, which only the system itself can write.
- Only the Main Administrator can **create accounts** (a new account needs a password) and **set or reset anyone's password**. Other administrators can still manage roles/units
  of accounts but cannot touch a password or create an account.
- Only the Main Administrator has a **self-service password change** (**تغيير كلمة المرور**): it requires the current password, throttles guessing like sign-in, and ends the account's other sessions.
  No other user (unit managers, other administrators) can change their own password: they ask the Main Administrator.
- The Main Administrator **cannot be deleted or demoted**; the role can be **handed over** to another administrator (users page, «جعله المدير الرئيسي»), recorded in the audit trail.
- All of it is enforced in the database functions, not only in the screens.

**Consequences to be aware of**
- **Recovery.** If the Main Administrator forgets the password, nobody inside the application can reset it. The server operator uses
  `scripts/reset-main-password.mjs` from the server console (docs/DEPLOY.md). Keep the Main Administrator's password somewhere safe.
- **Accountability.** The Main Administrator knows every initial password, and users cannot change them. An action by a unit manager could therefore be contested («the administrator knew my password»).
  Mitigation: give each user a long random password (not a pattern), hand it over in person, and treat the audit trail as strong but not conclusive evidence. If this becomes a concern, the decision can be revisited to allow users to change their own password while the Main Administrator keeps the reset authority.
- **Continuity.** The Main Administrator is a single point of dependency (leave, resignation): hand the role over before it is needed.
- A non-main administrator cannot onboard a unit manager alone; the Main Administrator must do it.
- Deleting an account removes the login but the audit trail keeps its e-mail and history («disable» still means delete; a separate «suspend» was not requested).

---

## 4. Vehicle photos: four views (revised Dec 2026)

The free gallery (any number of photos) was replaced by **four fixed views, one optional photo each**: الأمام, الخلف, اليمين, اليسار, laid out like a technical drawing sheet
(front and back on top, right and left below). Click a slot or drop a picture on it: it is uploaded and saved at once; a new photo **replaces** the old one of that view
(the old file is removed). Each slot can be replaced or deleted (asks first). Archived vehicles show their photos read-only. Migration 0020 gave existing photos a view in the order
they were added; a fifth or later photo is kept in the database and on disk but not shown.

---

## 5. Integrity fixes (Dec 2026, migrations 0021–0024)

Fixes from `docs/audit/REPORT-integrity-2026-12.md` that needed no new business decision. Each one follows a rule already decided, or makes the
database refuse a state the UI never meant to allow. The open questions (Q1–Q8 in that report) are **not** settled here.

- **An archived vehicle's history is frozen (0021).** This completes decision 1: its letters, letter scans, maintenance orders and stage notes can no longer
  be edited, added or deleted. Unarchiving the vehicle makes them editable again. The letter page of an archived vehicle opens read-only and says why.
  Deleting the archived vehicle (permanent delete) still removes everything with it.
- **A unit with unit managers cannot be deleted (0022).** Move or remove its managers first. Managers stranded by an earlier delete are reported once
  when the update runs (`docs/DEPLOY.md` §18).
- **Deleting a work order is for typos only (0023).** The vehicle returns to the status it had before it was sent («جاهزة» or «خارج الخدمة»), not always
  «جاهزة». A finished order, or one that was finished and reopened, cannot be deleted: it is history. Finishing still returns the vehicle «جاهزة» (Q2 open).
- **Only a vehicle's latest order can be reopened (0023)**, and only while nothing else is open and the vehicle is not archived. Reopening an older order
  made the timeline overlap.
- **Stage history is recorded (0023).** Every start, stage move, finish and reopen is stored with its time and the user who did it. The vehicle page shows it
  under each order («مراحل الأمر»). Orders older than 0023 only have their start and finish. Stages may still move freely (Q6 open).
- **A work order's letter can be attached, changed or removed later** from the maintenance card. Only letters of the same vehicle that are not on another
  order can be chosen; the database refuses any other (0023). It is still one letter per order (Q5 open).
- **Letters are searchable and paged.** Search covers number, subject, sender/recipient, notes and vehicle code or plate, and ignores hamza, taa marbuta and
  digit forms. The list can be limited to a date range, with 50 letters per page.
- **One readiness formula** (`fleetStats` in `lib/domain.ts`) feeds the dashboard, the type breakdown and the reports. The definition itself is unchanged:
  ready = status «جاهزة» (Q3 open).
- **Reports count a letter in its vehicle's unit even after the vehicle is archived**, so per-unit totals add up to the all-units total. Pending letters of
  archived vehicles are marked «(مؤرشفة)».
- **The audit filter finds deleted vehicles** by their code (taken from their own audit entries). Notes and scans deleted together with their order or letter
  stay linked to the vehicle (0024).

