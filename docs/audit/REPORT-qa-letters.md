# REPORT-qa-letters (saved by orchestrator from the agent's final message)
Coverage: letters, file handling, vehicle photos, unit-manager role (two units) tested in Chrome and cross-checked with psql and the files on disk, including the 0016 delete guard and 0017 login changes. 0 Critical, 0 High, 1 Medium, 5 Low, 4 Info. Cleanup proven.

- QALET-01 Medium defect — after sign-out, scans already viewed can still be opened from the browser cache (file route sent `cache-control: private, max-age=3600`; signed-out re-request still 200 from cache; without cookies 401). Shared office PC exposure up to 1 h. Fix: `no-store` for letter files. [FIXED by orchestrator; photos keep 10 min]
- QALET-02 Low — dead end for unit managers: vehicle page showed «متابعة الصيانة» but /maintenance is not-found for them; «حذف» offered on vehicles the server refuses to delete (message clear, nothing lost). [maintenance link FIXED]
- QALET-03 Low — UserForm said unit manager manages «صيانة وكتب» (contradicts migrations 0011/0012). [FIXED]
- QALET-04 Low — session expiring mid-photo-upload shows «تعذّر الاتصال بالخادم» instead of a session message (nothing stored, no orphan).
- QALET-05 Low — English zod text for over-long number/notes (text() had no message). [FIXED]
- QALET-06 Low — corrupt JPG/PNG with valid magic bytes accepted; rejected uploads all show «فشل الرفع» without a reason.
- QALET-07 Info — letters list has no search or pagination (only 5 filter chips; counts matched DB).
- QALET-08 Info — unlimited files per letter (10-file limit is per batch); letter dates up to 2999 and duplicate numbers accepted. [dates now bounded 1990-2100]
- QALET-09 Info — files uploaded to an unsaved form stay on disk (17 abandoned = 17 orphans); removing an item from the list does not delete the file. [scripts/sweep-orphans.mjs + DEPLOY.md]
- QALET-10 Info — protected pages return HTTP 200 with the not-found body for unit managers (no leak; monitors see 200).
Verified working: all letter create/edit/delete/status-sync paths incl. 0016 guards; rejected uploads leave nothing on disk; signed links (403 tampered/expired/other file, 401 no session, 404 other unit's user; lifetime 1-2 h); upload token replay → 409, other path → 403, >10 MB → 413, missing/invalid token → 403, no session → 401; photo gallery (cap 12, viewer keyboard nav, inline delete, drag&drop, mobile, deleted vehicle → clear error); unit managers see only their unit in lists/dashboard/bell/reports/CSV with figures equal to DB; another unit's vehicle by URL denied; cross-unit photo access blocked; locked unit on registration works.
Needs decisions/infrastructure: real 1-hour link expiry (read from value only), Cloudflare/Caddy behaviour, very large PDFs in Chrome viewer (route has no Range support).
