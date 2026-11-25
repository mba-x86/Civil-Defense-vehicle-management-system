#!/usr/bin/env bash
# One-time move of the data from the Supabase cloud project into this server.
# Replaces the local data (units, vehicles, letters, maintenance, workshops, accounts). Passwords carry over.
#   SUPABASE_DB_URL='postgresql://postgres.<ref>:<db password>@aws-0-<region>.pooler.supabase.com:5432/postgres' ./deploy/import-supabase.sh
# (Supabase dashboard → Connect → Session pooler. The database password is under Project Settings → Database.)
set -euo pipefail
cd "$(dirname "$0")/.."
: "${SUPABASE_DB_URL:?set SUPABASE_DB_URL}"
read -rp "This REPLACES all local data with the cloud data. Type YES to continue: " ok
[[ "$ok" == "YES" ]] || exit 1

docker compose stop app
docker compose run --rm -T -e SRC="$SUPABASE_DB_URL" --entrypoint bash backup -s <<'SH'
set -euo pipefail
TABLES=(vehicle_types stations workshops vehicles letters maintenance_orders maintenance_stage_notes letter_files)
args=(); for t in "${TABLES[@]}"; do args+=(--table="public.$t"); done
COLS="instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, last_sign_in_at, created_at, updated_at"
{
  echo "set session_replication_role = replica;"
  echo "truncate $(IFS=,; echo "${TABLES[*]}") cascade;"
  echo "delete from auth.sessions; delete from auth.identities; delete from auth.users;"
  pg_dump "$SRC" --data-only --no-owner --no-privileges "${args[@]}" | grep -v '^SELECT pg_catalog.set_config(.search_path'
  echo "copy auth.users ($COLS) from stdin;"
  psql "$SRC" -Atqc "copy (select $COLS from auth.users) to stdout"
  echo '\.'
} | psql -v ON_ERROR_STOP=1 -q --single-transaction
psql -Atc "select 'imported: ' || (select count(*) from vehicles) || ' vehicles, ' || (select count(*) from letters) || ' letters, ' || (select count(*) from maintenance_orders) || ' orders, ' || (select count(*) from auth.users) || ' accounts'"
SH
docker compose start app
echo "Letter files are not copied (the cloud bucket was empty at the time of the move)."
