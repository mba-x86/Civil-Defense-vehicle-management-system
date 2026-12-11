#!/usr/bin/env bash
# Restores a backup over the current data. Stops the app meanwhile.
#   sudo ./deploy/restore.sh [--from local|remote] [--with-secrets] [snapshot-id|latest]
#   sudo ./deploy/restore.sh backups/<old-folder>          legacy folder (cdvms.dump + files.tar.gz) from the previous backup system
# Works on a brand-new server: it needs only .env with RESTIC_PASSWORD (the one from the sealed envelope) and, for --from remote,
# BACKUP_REMOTE_REPO + its credentials; for --from local the backup disk mounted at BACKUP_DIR (docs/DEPLOY.md §10).
#   --with-secrets  also writes the backed-up .env to .env.restored (never overwrites .env) and restores Caddy's certificate authority.
# Sign-in sessions come back with the data, so people who were signed in at backup time are signed in again.
set -euo pipefail
cd "$(dirname "$0")/.."
. deploy/lib.sh

FROM=local; SECRETS=0; SNAP=latest; LEGACY=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --from) FROM=${2:?local|remote}; shift 2 ;;
    --with-secrets) SECRETS=1; shift ;;
    -h|--help) sed -n 2,9p "$0"; exit 0 ;;
    *) if [[ -d "$1" ]]; then LEGACY=$1; else SNAP=$1; fi; shift ;;
  esac
done
[[ "$FROM" == local || "$FROM" == remote ]] || { echo "--from local|remote"; exit 1; }
[[ -f .env ]] || { echo ".env is missing: run deploy/install.sh first (answer y to the recovery question)"; exit 1; }

wait_db() { for _ in $(seq 60); do docker compose exec -T db pg_isready -U postgres -d cdvms >/dev/null 2>&1 && return 0; sleep 2; done; echo "database did not start"; exit 1; }
# Commands that run in the backup image with write access to what is restored (service «restore»).
rbash() { docker compose run --rm -T --no-deps --entrypoint bash restore -c "$1" </dev/null; }

if [[ -n "$LEGACY" ]]; then
  [[ -f "$LEGACY/cdvms.dump" && -f "$LEGACY/files.tar.gz" ]] || { echo "not a legacy backup folder: $LEGACY"; exit 1; }
  read -rp "This replaces ALL current data with $LEGACY. Type YES to continue: " ok
  [[ "$ok" == "YES" ]] || exit 1
  docker compose up -d db; wait_db
  docker compose stop app
  docker compose run --rm migrate
  docker compose exec -T db pg_restore -U postgres -d cdvms --clean --if-exists --no-owner < "$LEGACY/cdvms.dump"
  rm -rf data/files/letters data/files/vehicles && tar -C data/files -xzf "$LEGACY/files.tar.gz"
  chown -R 1001:1001 data/files
  docker compose run --rm migrate
  docker compose up -d
  echo "restored from $LEGACY"; exit 0
fi

R="backup.sh restic $FROM"
info=$(rbash "$R snapshots --json $SNAP | jq -r '.[-1] | \"\(.short_id)  \(.time)  tags: \(.tags // [] | join(\",\"))\"'") \
  || { echo "cannot open the $FROM repository or find snapshot '$SNAP' (wrong RESTIC_PASSWORD, disk not mounted, or no internet?)"; exit 1; }
[[ -n "$info" && "$info" != null* ]] || { echo "no snapshot found in the $FROM repository"; exit 1; }
echo "Snapshot: $info   (repository: $FROM)"
read -rp "This replaces ALL current data (database, letters, vehicle photos) with that snapshot. Type YES to continue: " ok
[[ "$ok" == "YES" ]] || exit 1
ID=${info%% *}

docker compose up -d db; wait_db
docker compose stop app
# Roles and schema first: the dump refers to them, and on a new server they do not exist yet.
docker compose run --rm migrate

tmp=$(mktemp); trap 'rm -f "$tmp"' EXIT; chmod 600 "$tmp"
rbash "$R dump $ID /stage/cdvms.dump" > "$tmp"
[[ -s "$tmp" ]] || { echo "the snapshot has no database dump"; exit 1; }
docker compose exec -T db pg_restore --list < "$tmp" >/dev/null
docker compose exec -T db pg_restore -U postgres -d cdvms --clean --if-exists --no-owner < "$tmp"
echo "database restored"

rbash "set -e; rm -rf /files/.restore
$R restore $ID --target /files/.restore --include /files >/dev/null
rm -rf /files/letters /files/vehicles
for d in letters vehicles; do [ -d /files/.restore/files/\$d ] && mv /files/.restore/files/\$d /files/\$d || true; done
rm -rf /files/.restore; chown -R 1001:1001 /files"
echo "files restored"

if [[ $SECRETS == 1 ]]; then
  rbash "set -e; $R dump $ID /project/.env > /project/.env.restored; chmod 600 /project/.env.restored"
  docker compose stop caddy || true
  rbash "set -e; rm -rf /tmp/pki; $R restore $ID --target /tmp/pki --include /project/data/caddy/pki >/dev/null || true
if [ -d /tmp/pki/project/data/caddy/pki ]; then rm -rf /caddy/pki.old; [ -d /caddy/pki ] && mv /caddy/pki /caddy/pki.old; cp -a /tmp/pki/project/data/caddy/pki /caddy/pki; echo 'caddy CA restored'; fi"
  echo "The backed-up .env is in .env.restored (compare with .env; copy over FILE_SECRET etc. if you need old signed links to stay valid)."
fi

docker compose run --rm migrate
docker compose up -d
echo "restored from snapshot $ID ($FROM)"
