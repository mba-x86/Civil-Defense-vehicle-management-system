#!/usr/bin/env bash
# Keeps the system up by itself. Run every 2 minutes and 1 minute after boot by cdvms-watchdog.timer (installed by install.sh).
#   1. Starts any container that is not running (after a power cut, a crash, a Docker restart). Postgres replays its own
#      journal on start, so the database comes back exactly as it was at the last saved change.
#   2. If the app stays unhealthy (it answers, and the database accepts a query, see the healthcheck in docker-compose.yml):
#        ~6 minutes  → restart the app
#        ~12 minutes → roll back to the last version that ran healthy (image cdvms-app:good) and restart on it
#      A version becomes «good» after it has run healthy for 10 minutes; deploy/update.sh also marks it right after a successful update.
#      Only the program is rolled back, never the data (rolling data back would lose everything recorded since: that stays a
#      person's decision, with deploy/restore.sh and the pre-update snapshot).
#   3. Warns when the disk is nearly full (the usual hidden cause of a database that stops accepting changes).
# Every action is written to data/status/watchdog-event, which the dashboard shows to admins for a week.
#   Manual run:  sudo ./deploy/watchdog.sh        Log: journalctl -u cdvms-watchdog -n 50
set -uo pipefail
cd "$(dirname "$0")/.."
STATUS=${STATUS_DIR:-./data/status}
STATE="$STATUS/.watchdog"
mkdir -p "$STATE"
DC=${DC:-docker compose}          # overridable for tests
RESTART_AFTER=${RESTART_AFTER:-3} # failed checks (2 min apart)
ROLLBACK_AFTER=${ROLLBACK_AFTER:-6}
GOOD_AFTER_SEC=${GOOD_AFTER_SEC:-600}

log() { echo "[watchdog] $*"; }
event() { # one line for the dashboard: time + Arabic message
  printf '%s %s\n' "$(date -Iseconds)" "$1" > "$STATUS/watchdog-event.tmp" && chmod 644 "$STATUS/watchdog-event.tmp" && mv -f "$STATUS/watchdog-event.tmp" "$STATUS/watchdog-event"
  log "$1"
}
num() { local v; v=$(cat "$1" 2>/dev/null); [[ "$v" =~ ^[0-9]+$ ]] && echo "$v" || echo 0; }
image_id() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null; }

# 1. Everything that should run, runs (no rebuild: the images on disk are used as they are).
$DC up -d --no-build >/dev/null 2>&1 || log "docker compose up failed (Docker not running yet?)"

# 3. Disk space (data and backups live here).
used=$(df -P ./data 2>/dev/null | awk 'NR==2 { gsub("%", "", $5); print $5 }')
if [[ -n "$used" && "$used" -ge 95 ]]; then
  [[ -f "$STATE/disk-warned" ]] || event "قرص السيرفر ممتلئ تقريباً (${used}%). أفرغ مساحة قبل أن تتوقف القاعدة عن حفظ البيانات."
  touch "$STATE/disk-warned"
else
  rm -f "$STATE/disk-warned"
fi

# 2. Health of the app.
cid=$($DC ps -q app 2>/dev/null | head -1)
health=missing
[[ -n "$cid" ]] && health=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid" 2>/dev/null || echo missing)
current=$([[ -n "$cid" ]] && docker inspect -f '{{.Image}}' "$cid" 2>/dev/null)

case "$health" in
  healthy)
    echo 0 > "$STATE/fails"
    rm -f "$STATE/rolled-back"
    [[ -f "$STATE/healthy-since" ]] || date +%s > "$STATE/healthy-since"
    since=$(num "$STATE/healthy-since")
    # Running healthy long enough: this version becomes the one to come back to.
    if [[ -n "$current" && "$current" != "$(image_id cdvms-app:good)" ]] && (( $(date +%s) - since >= GOOD_AFTER_SEC )); then
      docker tag "$current" cdvms-app:good && log "marked the running version as the last good one"
    fi
    exit 0 ;;
  starting)
    exit 0 ;;
esac

rm -f "$STATE/healthy-since"
fails=$(( $(num "$STATE/fails") + 1 ))
echo "$fails" > "$STATE/fails"
log "app is $health (check $fails)"

if (( fails == RESTART_AFTER )); then
  event "النظام لم يستجب لعدة دقائق، فأُعيد تشغيله تلقائياً."
  $DC restart app >/dev/null 2>&1 || $DC up -d --no-build --force-recreate app >/dev/null 2>&1
elif (( fails >= ROLLBACK_AFTER )) && [[ ! -f "$STATE/rolled-back" ]]; then
  good=$(image_id cdvms-app:good)
  if [[ -n "$good" && "$good" != "$current" ]]; then
    [[ -n "$current" ]] && docker tag "$current" "cdvms-app:broken-$(date +%Y%m%d-%H%M)"
    docker tag cdvms-app:good cdvms-app
    $DC up -d --no-build --force-recreate app >/dev/null 2>&1
    touch "$STATE/rolled-back"
    echo 0 > "$STATE/fails"
    event "النسخة الحالية من النظام لم تعمل، فأُعيد النظام تلقائياً إلى آخر نسخة كانت تعمل. البيانات لم تتغير. أبلغ مسؤول السيرفر."
  else
    touch "$STATE/rolled-back"   # nothing older to go back to (or already on it): do not loop
    event "النظام متوقف ولم تنجح إعادة التشغيل، ولا توجد نسخة سابقة للرجوع إليها. يحتاج تدخل مسؤول السيرفر (docker compose logs app db)."
  fi
fi
exit 0
