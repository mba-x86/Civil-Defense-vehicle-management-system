#!/usr/bin/env bash
# Human-readable backup status: last local / off-site copy, last check, errors, repository sizes.
#   ./deploy/backup-status.sh            (add --remote to also ask the off-site repository; needs internet)
cd "$(dirname "$0")/.." || exit 1
S=data/status
age() {   # age <file>: "<time> (<n> hours ago)" or "never"
  [[ -s "$S/$1" ]] || { echo "never"; return; }
  local t e; t=$(cat "$S/$1"); e=$(date -d "$t" +%s 2>/dev/null) || { echo "$t"; return; }
  printf '%s (%s h ago)\n' "$t" $(( ($(date +%s) - e) / 3600 ))
}
echo "Last local backup (verified):      $(age backup-local-ok)"
if [[ "$(cat $S/backup-remote-configured 2>/dev/null)" == 1 ]]; then
  echo "Last off-site copy (verified):     $(age backup-remote-ok)"
else
  echo "Off-site copy:                     NOT CONFIGURED (set BACKUP_REMOTE_REPO in .env, docs/DEPLOY.md §8)"
fi
echo "Last repository check passed:      $(age backup-check-ok)"
if [[ -s $S/backup-error ]]; then echo "LAST ERROR:                        $(cat $S/backup-error)"; else echo "Errors:                            none"; fi
echo
docker compose exec -T backup backup.sh status "$@" 2>&1 | grep -v '^backup-'
if [[ -s $S/clock.json ]]; then echo; echo "Clock: $(cat $S/clock.json)"; fi
