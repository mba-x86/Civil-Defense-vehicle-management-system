#!/usr/bin/env bash
# Runs inside the «backup» container (image built from deploy/backup/Dockerfile).
#
#   backup.sh                      loop forever (the container's normal mode)
#   backup.sh now [reason] [--local-only]
#                                  one backup right now, then exit. Exit code 0 = the LOCAL snapshot was made and verified.
#                                  A remote problem never fails it (offline is normal); it is only reported.
#   backup.sh restic local|remote <args>   plain restic on one repository (used by restore.sh)
#   backup.sh status [--remote]    human-readable repository numbers (used by deploy/backup-status.sh)
#
# What a snapshot holds: a fresh pg_dump (custom format), /files (letter scans + vehicle photos), .env (FILE_SECRET and the
# database passwords), and Caddy's certificate authority. Snapshots go to the LOCAL restic repository (/backups/repo, a second
# physical disk) first, so they always succeed offline; then «restic copy» sends them to the OFF-SITE repository
# (BACKUP_REMOTE_REPO) whenever it is reachable, and sends the whole backlog after an outage.
#
# Status files for the app and for people (in /status, each one ISO-8601 time, written only after the step was verified):
#   backup-local-ok  backup-remote-ok  backup-check-ok  backup-remote-configured (1|0)  backup-error (last failure, one line)
set -uo pipefail
umask 077   # backups hold personal data and passwords

STATUS=${STATUS_DIR:-/status}
ST=$STATUS/.state                       # private bookkeeping (not part of the contract)
LOCAL_REPO=/backups/repo
REMOTE_REPO=${BACKUP_REMOTE_REPO:-}
HOST_TAG=cdvms                          # fixed snapshot host name, so incremental runs always find their parent
LOCK=/tmp/cdvms-backup.lock

num() { [[ "${1:-}" =~ ^[0-9]+$ ]] && (( $1 > 0 )) && echo "$1" || echo "$2"; }
INTERVAL_H=$(num "${BACKUP_INTERVAL_HOURS:-}" 6)
RETRY_MIN=$(num "${BACKUP_RETRY_MINUTES:-}" 15)
MAINT_HOUR=$(num "${BACKUP_MAINTENANCE_HOUR:-}" 3)
REMOTE_MAX_MIN=$(num "${BACKUP_REMOTE_MAX_MINUTES:-}" 240)
MIN_FREE_MB=$(num "${BACKUP_MIN_FREE_MB:-}" 500)
KEEP_LOCAL=(--keep-last "${BACKUP_KEEP_LAST:-8}" --keep-daily "${BACKUP_KEEP_DAILY:-14}" --keep-weekly "${BACKUP_KEEP_WEEKLY:-8}" --keep-monthly "${BACKUP_KEEP_MONTHLY:-24}" --keep-yearly "${BACKUP_KEEP_YEARLY:-5}")
KEEP_REMOTE=(--keep-last "${BACKUP_REMOTE_KEEP_LAST:-${BACKUP_KEEP_LAST:-8}}" --keep-daily "${BACKUP_REMOTE_KEEP_DAILY:-${BACKUP_KEEP_DAILY:-14}}" --keep-weekly "${BACKUP_REMOTE_KEEP_WEEKLY:-${BACKUP_KEEP_WEEKLY:-8}}" --keep-monthly "${BACKUP_REMOTE_KEEP_MONTHLY:-${BACKUP_KEEP_MONTHLY:-24}}" --keep-yearly "${BACKUP_REMOTE_KEEP_YEARLY:-${BACKUP_KEEP_YEARLY:-5}}")

log() { echo "[backup] $(date -Iseconds) $*"; }

# An empty AWS_*/B2_* variable would make restic believe credentials were given.
for v in AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION B2_ACCOUNT_ID B2_ACCOUNT_KEY RESTIC_REST_USERNAME RESTIC_REST_PASSWORD; do
  [[ -z "${!v:-}" ]] && unset "$v"
done
export RESTIC_CACHE_DIR=/var/cache/restic
export RESTIC_FROM_PASSWORD=${RESTIC_PASSWORD:-}   # «restic copy --from-repo» reads the local repository with the same password

mkdir -p "$ST" && chmod 755 "$STATUS"

# ---------------------------------------------------------------- status files
write_status() {   # name text: atomic, world-readable (the app is not root)
  local f=$STATUS/$1
  printf '%s\n' "$2" > "$f.tmp" && chmod 644 "$f.tmp" && mv -f "$f.tmp" "$f"
}
refresh_error() {  # backup-error = the newest unresolved failure among all steps; removed when none is left
  local newest
  newest=$(ls -t "$ST"/err-* 2>/dev/null | head -1)
  if [[ -n "$newest" ]]; then write_status backup-error "$(tr -d '\r\n' < "$newest" | cut -c1-300)"; else rm -f "$STATUS/backup-error"; fi
}
set_err()   { printf '[%s] %s: %s\n' "$(date -Iseconds)" "$1" "$2" > "$ST/err-$1"; refresh_error; log "FAILED $1: $2"; }
clear_err() { rm -f "$ST/err-$1"; refresh_error; }
write_status backup-remote-configured "$([[ -n "$REMOTE_REPO" ]] && echo 1 || echo 0)"

# ---------------------------------------------------------------- restic helpers
REMOTE_OPTS=()
if [[ "$REMOTE_REPO" == sftp:* && -f /secrets/id_backup ]]; then
  hp=${REMOTE_REPO#sftp:}; hp=${hp%%:*}
  REMOTE_OPTS=(-o "sftp.command=ssh -i /secrets/id_backup -p ${BACKUP_SFTP_PORT:-22} -o BatchMode=yes -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=4 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/secrets/known_hosts $hp -s sftp")
fi
LIMIT=(); [[ -n "${BACKUP_LIMIT_UPLOAD_KIB:-}" ]] && LIMIT=(--limit-upload "$BACKUP_LIMIT_UPLOAD_KIB")

LOCKED_RE='unable to create lock|repository is already locked'
# rx local|remote <restic args>: result in OUT (stdout+stderr) and RC. T=<seconds> bounds the call (0 = unbounded).
# A lock left by a killed run is cleared once and the command retried: this container is the only writer by design.
OUT=""; RC=0
rx() {
  local kind=$1; shift
  local -a base
  if [[ $kind == local ]]; then base=(restic -r "$LOCAL_REPO"); else base=(restic -r "$REMOTE_REPO" "${REMOTE_OPTS[@]}"); fi
  OUT=$(timeout "${T:-0}" "${base[@]}" "$@" 2>&1); RC=$?
  if (( RC != 0 )) && grep -qiE "$LOCKED_RE" <<<"$OUT"; then
    log "$kind repository is locked; clearing stale locks"
    timeout 120 "${base[@]}" unlock > /dev/null 2>&1
    OUT=$(timeout "${T:-0}" "${base[@]}" "$@" 2>&1); RC=$?
    if (( RC != 0 )) && [[ "${BACKUP_FORCE_UNLOCK:-1}" == 1 ]] && grep -qiE "$LOCKED_RE" <<<"$OUT"; then
      log "$kind lock is not stale yet, but this container is the only writer: removing all locks"
      timeout 120 "${base[@]}" unlock --remove-all > /dev/null 2>&1
      OUT=$(timeout "${T:-0}" "${base[@]}" "$@" 2>&1); RC=$?
    fi
  fi
  return $RC
}
lastline() { grep -v '^[[:space:]]*$' <<<"$1" | tail -1 | cut -c1-200; }

# ---------------------------------------------------------------- local backup
local_ready() {
  if [[ ! -e /backups/.cdvms-backup-disk && "${BACKUP_ALLOW_UNMARKED:-0}" != 1 ]]; then
    set_err local "backup disk marker /backups/.cdvms-backup-disk missing: the backup disk is not mounted (or install.sh was not run). Not writing to the wrong disk"
    return 1
  fi
  local free_kb; free_kb=$(df -Pk /backups | awk 'NR==2{print $4}')
  if (( free_kb < MIN_FREE_MB * 1024 )); then
    set_err local "backup disk almost full ($((free_kb / 1024)) MB free)"; return 1
  fi
  if [[ ! -f $LOCAL_REPO/config ]]; then
    mkdir -p "$LOCAL_REPO"
    rx local init || { set_err local "cannot create the local repository: $(lastline "$OUT")"; return 1; }
    log "created local repository $LOCAL_REPO"
  fi
}

run_local() {   # run_local <reason>
  run_local_inner "$1"; local rc=$?
  rm -rf /stage
  return $rc
}
run_local_inner() {
  local reason=$1 stage=/stage
  date +%s > "$ST/last-local-attempt"
  local_ready || { touch "$ST/local-failed"; return 1; }
  rm -rf "$stage"; mkdir -p "$stage"
  local t0=$SECONDS err
  if ! err=$(pg_dump --format=custom --compress=0 --no-owner --file="$stage/cdvms.dump" 2>&1); then
    set_err local "pg_dump failed: $(lastline "$err")"; touch "$ST/local-failed"; return 1
  fi
  if ! pg_restore --list "$stage/cdvms.dump" > /dev/null 2>&1; then
    set_err local "the fresh database dump is not readable"; touch "$ST/local-failed"; return 1
  fi
  if [[ ! -s /project/.env ]]; then
    set_err local ".env is not visible at /project/.env (the compose mount is broken)"; touch "$ST/local-failed"; return 1
  fi
  local -a paths=("$stage/cdvms.dump" /files /project/.env)
  [[ -d /project/data/caddy/pki ]] && paths+=(/project/data/caddy/pki)

  rx local backup --host "$HOST_TAG" --tag cdvms --tag "reason=$reason" --exclude '*.part' --exclude-caches "${paths[@]}"
  local rc=$RC
  grep -E 'Files:|Added to the|processed|snapshot .* saved|Warning|error' <<<"$OUT" | tail -6 | sed 's/^/[backup]   /'
  if (( rc != 0 )); then
    set_err local "restic backup exit $rc: $(lastline "$OUT")"; touch "$ST/local-failed"; return 1
  fi

  # Verify by reading the snapshot back out of the repository: the dump must be byte-identical, .env must be in it.
  local id
  rx local snapshots --json --latest 1 --host "$HOST_TAG" --tag cdvms
  id=$(jq -r '.[-1].id // empty' <<<"$OUT" 2>/dev/null)
  if [[ -z "$id" ]]; then set_err local "cannot find the snapshot just written"; touch "$ST/local-failed"; return 1; fi
  if ! restic -r "$LOCAL_REPO" dump "$id" "$stage/cdvms.dump" > "$stage/readback.dump" 2> /dev/null \
     || ! cmp -s "$stage/cdvms.dump" "$stage/readback.dump"; then
    set_err local "snapshot ${id:0:8}: the dump read back from the repository differs from the one written"; touch "$ST/local-failed"; return 1
  fi
  if ! restic -r "$LOCAL_REPO" ls "$id" /project/.env 2> /dev/null | grep -c '/project/.env$' > /dev/null; then
    set_err local "snapshot ${id:0:8} does not contain .env"; touch "$ST/local-failed"; return 1
  fi
  rm -f "$ST/local-failed"
  write_status backup-local-ok "$(date -Iseconds)"
  clear_err local
  log "local snapshot ${id:0:8} ($reason) verified in $((SECONDS - t0)) s"
}

# ---------------------------------------------------------------- off-site copy
remote_ready() {   # the repository answers (created on first use); sets OUT on failure. 0 ok, 1 unreachable, 2 wrong password
  T=45 rx remote cat config > /dev/null && return 0
  if grep -qi 'wrong password' <<<"$OUT"; then return 2; fi
  local first=$OUT
  T=90 rx remote init --copy-chunker-params --from-repo "$LOCAL_REPO" && { log "created off-site repository"; return 0; }
  OUT=$first; return 1
}

run_remote() {
  [[ -n "$REMOTE_REPO" ]] || return 0
  [[ -f $LOCAL_REPO/config ]] || return 0
  date +%s > "$ST/last-remote-attempt"
  local t0=$SECONDS rc
  remote_ready; rc=$?
  if (( rc == 2 )); then set_err remote "off-site repository: wrong RESTIC_PASSWORD"; touch "$ST/remote-failed"; return 1; fi
  if (( rc != 0 )); then set_err remote "off-site repository not reachable: $(lastline "$OUT")"; touch "$ST/remote-failed"; return 1; fi

  T=$((REMOTE_MAX_MIN * 60)) rx remote copy --from-repo "$LOCAL_REPO" "${LIMIT[@]}"
  if (( RC != 0 )); then
    set_err remote "copy to off-site stopped (exit $RC, retried next cycle): $(lastline "$OUT")"; touch "$ST/remote-failed"; return 1
  fi
  # Verified = every local snapshot is present in the off-site repository (as itself or as the original of a copy).
  local mine theirs
  mine=$(restic -r "$LOCAL_REPO" snapshots --json 2> /dev/null | jq -r '.[].id' | sort -u)
  T=120 rx remote snapshots --json
  theirs=$(jq -r '.[] | .id, (.original // empty)' <<<"$OUT" 2> /dev/null | sort -u)
  if [[ -z "$mine" || -n "$(comm -23 <(echo "$mine") <(echo "$theirs"))" ]]; then
    set_err remote "after the copy, some local snapshots are still missing off-site"; touch "$ST/remote-failed"; return 1
  fi
  rm -f "$ST/remote-failed"
  write_status backup-remote-ok "$(date -Iseconds)"
  clear_err remote
  log "off-site copy verified in $((SECONDS - t0)) s"
}

# ---------------------------------------------------------------- maintenance
run_retention() {
  rx local forget --prune --group-by host "${KEEP_LOCAL[@]}"
  if (( RC != 0 )); then set_err retention "local forget/prune failed: $(lastline "$OUT")"; return 1; fi
  clear_err retention
  log "local retention done: $(grep -E 'remaining|snapshots' <<<"$OUT" | tail -1)"
  date +%F > "$ST/last-retention-day"
}
run_remote_retention() {
  [[ -n "$REMOTE_REPO" && ! -e "$ST/remote-failed" ]] || return 0
  T=$((REMOTE_MAX_MIN * 60)) rx remote forget --prune --group-by host "${KEEP_REMOTE[@]}"
  if (( RC != 0 )); then set_err remote-retention "off-site forget/prune failed: $(lastline "$OUT")"; return 1; fi
  clear_err remote-retention
  log "off-site retention done"
}
run_check() {
  rx local check --read-data-subset=10%
  if (( RC != 0 )); then set_err check "restic check of the local repository FAILED: $(lastline "$OUT")"; return 1; fi
  write_status backup-check-ok "$(date -Iseconds)"; clear_err check
  date +%s > "$ST/last-check"
  log "local repository check passed (10% of the data read)"
}
run_remote_check() {
  [[ -n "$REMOTE_REPO" && ! -e "$ST/remote-failed" ]] || return 0
  T=$((REMOTE_MAX_MIN * 60)) rx remote check --read-data-subset="${BACKUP_REMOTE_CHECK_SUBSET:-5%}"
  if (( RC != 0 )); then set_err remote-check "off-site repository check FAILED: $(lastline "$OUT")"; return 1; fi
  clear_err remote-check
  date +%s > "$ST/last-remote-check"
  log "off-site repository check passed"
}

# ---------------------------------------------------------------- scheduling
# «Due» never depends on a wall-clock target: it is now - last >= interval, or now < last (the clock was stepped back).
due() {   # due <state-file> <seconds>
  local last now; now=$(date +%s); last=$(cat "$ST/$1" 2> /dev/null || echo 0)
  [[ "$last" =~ ^[0-9]+$ ]] || last=0
  (( last == 0 || now - last >= $2 || now < last ))
}

cycle() {
  local w=$((INTERVAL_H * 3600))
  [[ -e "$ST/local-failed" ]] && w=$((RETRY_MIN * 60))
  due last-local-attempt "$w" && run_local scheduled

  if [[ -n "$REMOTE_REPO" ]]; then
    w=$((INTERVAL_H * 3600)); [[ -e "$ST/remote-failed" ]] && w=$((RETRY_MIN * 60))
    due last-remote-attempt "$w" && run_remote
  fi

  # Once a day, from MAINT_HOUR on (local time): prune. Weekly: read 10% of the data back. Monthly: check the off-site copy.
  if (( 10#$(date +%H) >= MAINT_HOUR )); then
    if [[ "$(cat "$ST/last-retention-day" 2> /dev/null)" != "$(date +%F)" ]]; then
      run_retention
      run_remote_retention
    fi
    due last-check $((7 * 86400)) && run_check
    due last-remote-check $((30 * 86400)) && run_remote_check
  fi
  return 0
}

locked() {   # run "$@" holding the single-writer lock (a manual «now» waits for a running cycle)
  (
    flock -w "${LOCK_WAIT:-3600}" 9 || { log "another backup is running and did not finish in time"; exit 99; }
    "$@"
  ) 9> "$LOCK"
}

show_status() {
  local f
  for f in backup-local-ok backup-remote-ok backup-check-ok backup-remote-configured backup-error; do
    printf '%-26s %s\n' "$f" "$(cat "$STATUS/$f" 2> /dev/null || echo '-')"
  done
  if [[ -f $LOCAL_REPO/config ]]; then
    restic -r "$LOCAL_REPO" snapshots --json 2> /dev/null | jq -r '"local snapshots:           \(length) (newest \(.[-1].time // "-"))"'
    restic -r "$LOCAL_REPO" stats --mode raw-data 2> /dev/null | grep -E 'Total Size' | sed 's/^ */local repository size:     /'
    restic -r "$LOCAL_REPO" stats --mode restore-size latest 2> /dev/null | grep -E 'Total Size' | sed 's/^ */data in newest snapshot:   /'
  else
    echo "local repository:          not created yet"
  fi
  if [[ "${1:-}" == "--remote" && -n "$REMOTE_REPO" ]]; then
    if T=60 rx remote snapshots --json; then
      jq -r '"off-site snapshots:         \(length) (newest \(.[-1].time // "-"))"' <<<"$OUT"
      T=120 rx remote stats --mode raw-data && grep -E 'Total Size' <<<"$OUT" | sed 's/^ */off-site repository size:   /'
    else
      echo "off-site repository:       NOT reachable now: $(lastline "$OUT")"
    fi
  fi
}

# ---------------------------------------------------------------- main
if [[ -z "${RESTIC_PASSWORD:-}" ]]; then
  set_err config "RESTIC_PASSWORD is not set in .env"; exit 1
fi

case "${1:-loop}" in
  now)
    reason=manual; local_only=0
    for a in "${@:2}"; do if [[ "$a" == --local-only ]]; then local_only=1; else reason=$a; fi; done
    locked run_local "$reason"; rc=$?
    (( rc == 99 )) && exit 1
    if (( rc == 0 && local_only == 0 )) && [[ -n "$REMOTE_REPO" ]]; then
      locked run_remote || echo "[backup] off-site copy did not complete (see above); it is retried automatically" >&2
    fi
    exit $rc
    ;;
  restic)   # backup.sh restic local|remote <restic args>: plain restic on one repository (deploy/restore.sh uses it)
    kind=${2:?local|remote}; shift 2
    if [[ $kind == local ]]; then exec restic -r "$LOCAL_REPO" "$@"; fi
    [[ -n "$REMOTE_REPO" ]] || { echo "BACKUP_REMOTE_REPO is not set in .env" >&2; exit 1; }
    exec restic -r "$REMOTE_REPO" "${REMOTE_OPTS[@]}" "$@" ;;
  status) show_status "${2:-}"; exit 0 ;;
  loop)
    log "started: every ${INTERVAL_H} h, off-site copy: $([[ -n "$REMOTE_REPO" ]] && echo yes || echo no)"
    while true; do
      locked cycle
      sleep 30
    done
    ;;
  *) echo "usage: backup.sh [now [reason] [--local-only] | status [--remote] | restic local|remote ...]" >&2; exit 2 ;;
esac
