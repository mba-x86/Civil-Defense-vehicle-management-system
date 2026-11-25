#!/usr/bin/env bash
# Restores one backup folder (e.g. backups/2026-11-26_0200) over the current data. Stops the app meanwhile.
#   sudo ./deploy/restore.sh backups/2026-11-26_0200
set -euo pipefail
cd "$(dirname "$0")/.."
src=${1:?usage: deploy/restore.sh backups/<folder>}
[[ -f "$src/cdvms.dump" && -f "$src/files.tar.gz" ]] || { echo "not a backup folder: $src"; exit 1; }
read -rp "This replaces ALL current data with $src. Type YES to continue: " ok
[[ "$ok" == "YES" ]] || exit 1
docker compose stop app
docker compose exec -T db pg_restore -U postgres -d cdvms --clean --if-exists --no-owner < "$src/cdvms.dump"
rm -rf data/files/letters && tar -C data/files -xzf "$src/files.tar.gz"
docker compose run --rm migrate
docker compose start app
echo "restored from $src"
