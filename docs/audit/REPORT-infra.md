# REPORT-infra (saved by orchestrator from the agent's final message)

Counts: 0 Critical, 3 High, 5 Medium, 4 Low, 3 Info. All scratch containers/volumes/networks/images removed.

Verified working: fresh install (0001-0015 + seed + admin); /api/health 200; cookie HttpOnly+SameSite=Lax, Secure under COOKIE_SECURE=true; uploads persist on mounted volume as uid 1001, signed-link fetch OK, 11 MB → 413, wrong type → 415; image non-root, no .env/secrets in it (423 MB); app pool recovers after DB `docker restart` (~4 s) and `docker kill` (~1 s after DB back); backup → destroy → restore identical checksums incl. vehicles/ photos on same server AND on a fresh server with different secrets (13 tables, 2 file hashes, 3 sessions).

- INFRA-01 High — no real off-site copy: USB stays plugged at same site, .env unencrypted on it, dailies on same disk. RPO ≈ 24 h (software fault), ≈ 31 days (disk loss), ≈ 62 days if a monthly run fails; fire/theft/ransomware = total loss. Fix: weekly timer, encrypted copy (age/restic), second USB kept off-site.
- INFRA-02 High — no backup failure alerting (missing/full USB, failed daily only in journal/container log); monthly timer has no retry; boot catch-up may run before backup container is up. Fix: Restart=on-failure + RestartSec=15min; BACKUP_PING_URL ping or LAST_OK age check.
- INFRA-03 High — every daily backup is a full files.tar.gz: 30 dailies fill a 256 GB SSD at ~8 GB of files; USB keeps 12 months. Fix: rsync --link-dest or restic.
- INFRA-04 Medium — http://cdvms-server.local/ca.crt redirects to HTTPS so the documented CA download cannot work (global `auto_https disable_redirects` verified as a fix).
- INFRA-05 Medium — two `backup.sh now` in the same minute nest the 2nd inside the 1st; script reports success. Fix: stamp with seconds, refuse existing folder.
- INFRA-06 Medium — restoring onto a DB where `migrate` has not run: pg_restore exits 1 (role `authenticated` missing) and set -e stops before files are restored. restore.sh should run migrate first; DEPLOY.md needs a disaster-recovery runbook. Verified.
- INFRA-07 Medium — Caddy local CA key only in data/caddy, in no backup; rebuilt server = new CA, every device must trust it again.
- INFRA-08 Medium — update procedure takes no backup before migrating; image build needs internet; rollback = restore. Fix: deploy/update.sh (backup now, tag cdvms-app:prev, pull, build).
- INFRA-09 Low — disk full → generic 500, nothing logged, orphan .part files (confirmed on 700 KB tmpfs). Fix: remove temp in catch, log.
- INFRA-10 Low — .dockerignore lacks data/ and .env* (in build context, not in final image).
- INFRA-11 Low — no .gitattributes: CRLF working tree breaks backup.sh (`pipefail: invalid option name`) → container restart loop.
- INFRA-12 Low — backup verified only by pg_restore --list; folders/files world-readable (0755/0644).
- INFRA-13 Info — USB script copies .part folders (code review); restore revives old sessions (confirmed); no NTP/UPS shutdown config; app doesn't re-verify Cloudflare Access (if Access misconfigured only app login protects).
- Uncommitted restore.sh change (vehicles/) must ship.
cdvms-db after host restart: all restart:unless-stopped containers were Exited(255) with identical finish time — Docker Desktop on Windows did not re-apply restart policy after its VM was killed (artefact). On Ubuntu `systemctl enable docker` (install.sh already does) lets dockerd restart them at boot — untested here.
Could not verify: usb-backup.sh mount / full / read-only USB; Linux boot behaviour; Cloudflare tunnel/Access; NTP.
