#!/usr/bin/env bash
# Writes ${STATUS_DIR}/clock.json for the dashboard, from «chronyc tracking» (falls back to «timedatectl»):
#   {"timezone":"Asia/Hebron","synced":true,"offset_ms":0.012,"last_sync":"2026-11-27T15:44:10Z","source":"162.159.200.1","checked":"..."}
# synced is false when chrony has no real source (only its local fallback) or does not answer. offset_ms is signed (+ = clock fast).
# Run by cdvms-clock-status.timer; by hand: sudo STATUS_DIR=data/status ./deploy/clock-status.sh
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
STATUS_DIR=${STATUS_DIR:-data/status}
mkdir -p "$STATUS_DIR"

tz=$(timedatectl show -p Timezone --value 2>/dev/null || true); tz=${tz:-$(cat /etc/timezone 2>/dev/null || echo unknown)}
synced=false; offset=null; last=null; source='unknown'

if trk=$(chronyc tracking 2>/dev/null) && [[ -n "$trk" ]]; then
  field() { sed -n "s/^$1 *: *//p" <<<"$trk" | head -1; }
  refid=$(field 'Reference ID')                       # "A29FC801 (162.159.200.1)" | "7F7F0101 ()" | "00000000 ()"
  code=${refid%% *}; name=${refid#*(}; name=${name%)*}
  leap=$(field 'Leap status')
  if [[ "$code" == 7F7F0101 ]]; then source=local; elif [[ "$code" == 00000000 ]]; then source=none; else source=${name:-$code}; fi
  [[ "$leap" != "Not synchronised" && "$source" != local && "$source" != none ]] && synced=true
  # "0.000012345 seconds fast of NTP time" / "... slow of NTP time"
  sys=$(field 'System time')
  if [[ "$sys" =~ ^([0-9.eE+-]+)\ seconds\ (fast|slow) ]]; then
    offset=$(awk -v v="${BASH_REMATCH[1]}" -v d="${BASH_REMATCH[2]}" 'BEGIN { printf "%.3f", (d == "slow" ? -1 : 1) * v * 1000 }')
  fi
  ref=$(field 'Ref time (UTC)')                     # "Fri Nov 27 15:44:10 2026"
  if [[ -n "$ref" ]] && t=$(date -u -d "$ref UTC" +%s 2>/dev/null) && (( t > 86400 )); then
    last=\"$(date -u -d "@$t" +%Y-%m-%dT%H:%M:%SZ)\"
  fi
else
  # chrony not running: all we know is what timedatectl says (no offset, no last sync).
  [[ "$(timedatectl show -p NTPSynchronized --value 2>/dev/null)" == yes ]] && synced=true
  source=timedatectl
fi
source=$(tr -cd 'A-Za-z0-9._:-' <<<"$source")

tmp=$(mktemp "$STATUS_DIR/.clock.XXXXXX")
printf '{"timezone":"%s","synced":%s,"offset_ms":%s,"last_sync":%s,"source":"%s","checked":"%s"}\n' \
  "$tz" "$synced" "$offset" "$last" "$source" "$(date -Iseconds)" > "$tmp"
chmod 644 "$tmp" && mv -f "$tmp" "$STATUS_DIR/clock.json"
