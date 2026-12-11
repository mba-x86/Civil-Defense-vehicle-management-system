# REPORT-dbdomain (saved by orchestrator from the agent's final message)

Method: fresh install x2, upgrade-with-data, 5k vehicles / 30k letters scale tests in scratch DBs (dropped). Added db/tests/dbdomain_state_machine.sql, db/tests/dbdomain_rls.sql, tests/dbdomain-domain.test.ts (18 pass + 3 it.fails marking known defects). Patch: audit/dbdomain/0016_dbdomain_integrity.sql (validated on fresh 0001-0015 and drifted upgraded DB).

- DBDOMAIN-01 High — unit manager can delete a vehicle in maintenance; cascades letters/scans/orders/notes they cannot read; scan files stay orphaned on disk (collected under manager's RLS). DB side verified; disk part code-review.
- DBDOMAIN-02 Medium — nothing enforces "status=maintenance iff exactly one open order"; saveVehicle read-then-write race produced ready+open order and maintenance+no order (UI can't recover). Fix: `select ... for update` in saveVehicle (patch A) + deferred constraint triggers (0016 s1).
- DBDOMAIN-03 Medium — start/finish take locks in opposite order: 22 deadlocks in 60 calls (30 concurrent rounds). 0016 s2 → 0.
- DBDOMAIN-04 Medium — answered outgoing letter can be flipped to incoming; linked letter can be moved to another vehicle (app allows 2nd). 0016 s4 blocks both.
- DBDOMAIN-05 Medium — migration 0007 aborts if a kind='reply' file sits on a non-replied letter (atomic failure); migrate.mjs has no advisory lock (patch C).
- DBDOMAIN-06 Low — abandoned uploads never cleaned (real orphan found in demo storage). Patch F: cleanup script.
- DBDOMAIN-07 Low — photo row can point at another vehicle's file path; deletePhoto then deletes that file (0016 s5 NOT VALID check).
- DBDOMAIN-08 Low — unit with manager account but no vehicles can be deleted, leaving dangling account.
- DBDOMAIN-09 Low — formatDate shows UTC day for timestamps: 00:00-03:00 Palestine time shows yesterday (patch D).
- DBDOMAIN-10 improvement — uniqueness not Arabic-aware (`CD-١٠١` vs `CD-101`, NBSP, double space, `إسعاف` vs `اسعاف`); plate/VIN not unique (patch E normalise code).
- DBDOMAIN-11 info — at 5k vehicles/30k letters getFleet ≈100 ms/3 MB on every page; getLetters 500-750 ms/13 MB and /letters renders all rows unpaginated; reports inScope 360 ms CPU. No missing index; cost = whole-table loads.
- DBDOMAIN-12 Low — 12-photo limit is check-then-insert race in app code.
App patches: A saveVehicle FOR UPDATE; B error messages; C advisory lock in migrate.mjs; D formatDate Hebron; E normalise vehicle code; F orphan cleanup script.
Patch sections: 0 repair existing drift (review rows on real server first); 1 deferred constraint triggers; 2 lock order; 3 vehicle delete guard (blocking admin deletes of vehicle with open order = hardening tied to Q1); 4 letter guards; 5 photo path check (hardening).
Verified working: idempotent install; lossless 0006→0015 upgrade; 37 state-machine checks; no duplicate open orders under concurrency; reply linkage + status-sync trigger; RLS matrix on 10 tables for no-role/anon/unit-manager; expiry boundaries.
Business questions: admin deleting a vehicle cascades all history (no archive); any finished order can be reopened; stage can jump anywhere; past expected dates accepted; deleting a letter silently unlinks its order; plate/VIN uniqueness undecided.
Not verified: real server schema state (check `letter_files where kind='reply'` read-only before applying).
