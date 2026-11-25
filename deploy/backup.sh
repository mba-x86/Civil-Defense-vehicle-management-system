#!/usr/bin/env bash
# Runs inside the «backup» container: one database dump + one archive of the letter files per day,
# keeping KEEP_DAYS days. «backup.sh now» makes one immediately and exits.
set -euo pipefail

run() {
  local stamp; stamp=$(date +%Y-%m-%d_%H%M)
  local dir=/backups/$stamp
  mkdir -p "$dir.part"
  pg_dump --format=custom --no-owner --file="$dir.part/cdvms.dump"
  tar -C /files -czf "$dir.part/files.tar.gz" .
  pg_restore --list "$dir.part/cdvms.dump" > /dev/null   # the dump is readable
  mv "$dir.part" "$dir"
  find /backups -mindepth 1 -maxdepth 1 -type d -mtime +"${KEEP_DAYS:-30}" -exec rm -rf {} +
  echo "[backup] $dir ($(du -sh "$dir" | cut -f1))"
}

if [[ "${1:-}" == "now" ]]; then run; exit 0; fi

while true; do
  now=$(date +%s)
  next=$(date -d "today ${BACKUP_HOUR:-2}:00" +%s)
  (( next <= now )) && next=$(date -d "tomorrow ${BACKUP_HOUR:-2}:00" +%s)
  sleep $(( next - now ))
  run || echo "[backup] FAILED at $(date)" >&2
done
