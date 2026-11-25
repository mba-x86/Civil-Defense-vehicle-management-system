#!/usr/bin/env bash
# Installs and starts the system on Ubuntu Server 24.04 or 26.04 LTS. Run from the project folder:
#   sudo ./deploy/install.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $EUID -eq 0 ]] || { echo "run with sudo"; exit 1; }

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  apt-get update
  apt-get install -y docker.io docker-compose-v2
fi
command -v rsync >/dev/null || apt-get install -y rsync
command -v avahi-daemon >/dev/null || apt-get install -y avahi-daemon   # cdvms-server.local on the network
systemctl enable --now docker

if [[ ! -f .env ]]; then
  rnd() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }
  read -rp "System admin email: " email
  while :; do read -rsp "System admin password (8+ characters): " pass; echo; [[ ${#pass} -ge 8 ]] && break; done
  sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rnd 32)|" \
      -e "s|^APP_DB_PASSWORD=.*|APP_DB_PASSWORD=$(rnd 32)|" \
      -e "s|^FILE_SECRET=.*|FILE_SECRET=$(rnd 48)|" \
      -e "s|^ADMIN_EMAIL=.*|ADMIN_EMAIL=$email|" \
      -e "s|^SITE_HOSTS=.*|SITE_HOSTS=$(hostname).local, localhost|" \
      -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$pass|" .env.example > .env
  chmod 600 .env
fi

mkdir -p data/postgres data/files data/caddy backups
chown 1001:1001 data/files

# Monthly copy to the CDVMS-BACKUP USB drive.
dir=$(pwd)
for u in cdvms-usb-backup.service cdvms-usb-backup.timer; do sed "s|__DIR__|$dir|g" "deploy/$u" > "/etc/systemd/system/$u"; done
systemctl daemon-reload
systemctl enable --now cdvms-usb-backup.timer

docker compose up -d --build
echo "Waiting for the app..."
for _ in $(seq 60); do
  if curl -fsSk https://localhost/api/health >/dev/null 2>&1; then
    # The admin password is only needed for the first start.
    sed -i 's|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=|' .env
    echo "Ready: https://$(hostname).local/"
    echo "On each device, install the certificate first: http://$(hostname).local/ca.crt (see docs/DEPLOY.md)"
    exit 0
  fi
  sleep 2
done
echo "The app did not answer; see: docker compose logs app migrate caddy"; exit 1
