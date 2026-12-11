#!/usr/bin/env bash
# Prints the UTC offset of Asia/Hebron as seen by the host (tzdata), PostgreSQL and Node (the app's ICU), for now and for the next
# daylight-saving transitions found in the host's tzdata. Exit 1 if they disagree: then run the monthly image refresh
# (sudo docker compose build --pull app backup && sudo docker compose up -d), docs/DEPLOY.md §11.
#   ./deploy/tz-check.sh
# Test hooks: TZCHECK_PSQL and TZCHECK_NODE replace the «docker compose exec» commands.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
ZONE=Asia/Hebron
PSQL=${TZCHECK_PSQL:-docker compose exec -T db psql -U postgres -d cdvms -Atq}
NODE=${TZCHECK_NODE:-docker compose exec -T app node}

now=$(date +%s); y=$(date +%Y)
# Transition instants (epoch) in the next ~2 years, from the host's tzdata: the zdump line where isdst changes.
mapfile -t trans < <(zdump -v -c "$y,$((y + 2))" "$ZONE" 2>/dev/null | awk '{
  for (i = 1; i <= NF; i++) if ($i == "UT") ut = $(i-4) " " $(i-3) " " $(i-2) " " $(i-1)
  isdst = ""; for (i = 1; i <= NF; i++) if ($i ~ /^isdst=/) isdst = $i
  if (prev != "" && isdst != prev) print ut
  prev = isdst }' | while read -r line; do date -u -d "$line UTC" +%s; done | awk -v n="$now" '$1 > n' | sort -un | head -4)
points=("$now"); for t in "${trans[@]}"; do points+=("$t"); done

host_off() { TZ=$ZONE date -d "@$1" +%z; }
pg_off() {
  local s; s=$($PSQL -c "select (extract(epoch from (to_timestamp($1) at time zone '$ZONE') - (to_timestamp($1) at time zone 'UTC')))::int" 2>/dev/null) || return 1
  [[ "$s" =~ ^-?[0-9]+$ ]] || return 1
  printf '%+03d%02d' $((s / 3600)) $(( (s < 0 ? -s : s) % 3600 / 60 ))
}
node_off() {
  $NODE -e "const p=new Intl.DateTimeFormat('en-US',{timeZone:'$ZONE',timeZoneName:'longOffset'}).formatToParts(new Date($1*1000)).find(x=>x.type==='timeZoneName').value;console.log(p==='GMT'?'+0000':p.replace('GMT','').replace(':',''))" 2>/dev/null
}

bad=0
printf '%-20s %-12s %-12s %-12s\n' "UTC instant" host postgres node
for t in "${points[@]}"; do
  h=$(host_off "$t"); p=$(pg_off "$t") || p=unavailable; n=$(node_off "$t"); n=${n:-unavailable}
  flag=""; if [[ "$h" != "$p" || "$h" != "$n" ]]; then flag="  <-- DISAGREE"; bad=1; fi
  printf '%-20s %-12s %-12s %-12s%s\n' "$(date -u -d "@$t" '+%Y-%m-%d %H:%M')" "$h" "$p" "$n" "$flag"
done
(( ${#trans[@]} )) || echo "(no DST transitions in the host's tzdata for the next 2 years: abolished, or not announced yet)"
exit $bad
