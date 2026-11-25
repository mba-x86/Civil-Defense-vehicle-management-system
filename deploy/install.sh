#!/usr/bin/env bash
# Installs and starts the system on Ubuntu Server 24.04 LTS. Run from the project folder:
#   sudo ./deploy/install.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $EUID -eq 0 ]] || { echo "run with sudo"; exit 1; }

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  apt-get update
  apt-get install -y docker.io docker-compose-v2
fi
systemctl enable --now docker

if [[ ! -f .env ]]; then
  rnd() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }
  read -rp "System admin email: " email
  while :; do read -rsp "System admin password (8+ characters): " pass; echo; [[ ${#pass} -ge 8 ]] && break; done
  sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rnd 32)|" \
      -e "s|^APP_DB_PASSWORD=.*|APP_DB_PASSWORD=$(rnd 32)|" \
      -e "s|^FILE_SECRET=.*|FILE_SECRET=$(rnd 48)|" \
      -e "s|^ADMIN_EMAIL=.*|ADMIN_EMAIL=$email|" \
      -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$pass|" .env.example > .env
  chmod 600 .env
fi

mkdir -p data/postgres data/files backups
chown 1001:1001 data/files

docker compose up -d --build
echo "Waiting for the app..."
for _ in $(seq 60); do
  if curl -fsS "http://127.0.0.1:$(grep -E '^HTTP_PORT=' .env | cut -d= -f2)/api/health" >/dev/null 2>&1; then
    # The admin password is only needed for the first start.
    sed -i 's|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=|' .env
    echo "Ready: http://$(hostname -I | awk '{print $1}')/"
    exit 0
  fi
  sleep 2
done
echo "The app did not answer; see: docker compose logs app migrate"; exit 1
