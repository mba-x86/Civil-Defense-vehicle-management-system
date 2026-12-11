#!/usr/bin/env bash
# Safe update: backup first, keep the previous image for a quick rollback, then pull, rebuild and migrate.
#   sudo ./deploy/update.sh            update to the latest commit of the current branch
# Run it at least monthly even without new code: «build --pull» renews the images' time-zone data (Palestine's DST dates
# change by government decision and reach the system only through updated tzdata).
# If the new version does not become healthy within 2 minutes, this script goes back to the previous version by itself.
# Roll back (code only, by hand): docker tag cdvms-app:prev cdvms-app && docker compose up -d --no-build app
# Roll back (data too): sudo ./deploy/restore.sh --from local <the snapshot id printed below>
set -euo pipefail
cd "$(dirname "$0")/.."
. deploy/lib.sh
[[ -n "$(get_env RESTIC_PASSWORD)" ]] || { echo "RESTIC_PASSWORD is missing from .env: run sudo ./deploy/install.sh once (it sets up the new backups)."; exit 1; }
echo "1/4 backup before updating (local snapshot, tagged pre-update)"
docker compose up -d backup
docker compose exec -T backup backup.sh now pre-update --local-only
snap=$(docker compose exec -T backup bash -c "restic -r /backups/repo snapshots --json --latest 1 --tag cdvms | jq -r '.[-1].short_id'" 2>/dev/null || echo "?")
echo "    restore point: snapshot $snap"
echo "2/4 keep the running image as cdvms-app:prev"
docker image inspect cdvms-app >/dev/null 2>&1 && docker tag cdvms-app cdvms-app:prev || echo "    (no previous image)"
echo "3/4 get the new code"
git pull --ff-only
echo "4/4 refresh base images (time-zone data), rebuild, migrate, restart"
docker compose build --pull app backup || echo "    (could not pull base images, offline? building from the local copies)"
docker compose up -d --build
for _ in $(seq 60); do
  if curl -fsSk https://localhost/api/health >/dev/null 2>&1; then
    docker tag cdvms-app cdvms-app:good   # the watchdog comes back to this version if a later one fails
    echo "Updated and healthy. Restore point: snapshot $snap"; ./deploy/tz-check.sh || echo "WARNING: time-zone data disagree (see above)."; exit 0
  fi
  sleep 2
done
echo "The new version did not answer within 2 minutes: going back to the previous version." >&2
if docker image inspect cdvms-app:prev >/dev/null 2>&1; then
  docker tag cdvms-app "cdvms-app:broken-$(date +%Y%m%d-%H%M)"
  docker tag cdvms-app:prev cdvms-app
  docker compose up -d --no-build --force-recreate app
  echo "Back on the previous version. The data were not changed; the database changes of the new version (if any) stay." >&2
  echo "If the old version misbehaves with them, restore the data too: sudo ./deploy/restore.sh --from local $snap" >&2
fi
exit 1
