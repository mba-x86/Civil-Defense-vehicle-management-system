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

# Writes KEY='value' into .env. Single quotes stop Docker Compose from expanding $ in passwords and tokens.
set_env() {
  K="$1" V="$2" awk 'BEGIN { FS = OFS = "=" } $1 == ENVIRON["K"] { print ENVIRON["K"] "='"'"'" ENVIRON["V"] "'"'"'"; next } { print }' .env > .env.tmp
  mv .env.tmp .env && chmod 600 .env
}

if [[ ! -f .env ]]; then
  rnd() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }
  install -m 600 .env.example .env
  read -rp "System admin email: " email
  while :; do
    read -rsp "System admin password (8+ characters, no ' character): " pass; echo
    [[ ${#pass} -ge 8 && "$pass" != *"'"* ]] && break
  done
  echo "Public link: paste the Cloudflare tunnel token (docs/DEPLOY.md §2), or press Enter to add it later."
  read -rp "Tunnel token: " token
  set_env POSTGRES_PASSWORD "$(rnd 32)"
  set_env APP_DB_PASSWORD "$(rnd 32)"
  set_env FILE_SECRET "$(rnd 48)"
  set_env ADMIN_EMAIL "$email"
  set_env ADMIN_PASSWORD "$pass"
  set_env SITE_HOSTS "$(hostname).local, localhost"
  if [[ -n "$token" ]]; then
    set_env CLOUDFLARE_TUNNEL_TOKEN "$token"
    set_env COMPOSE_PROFILES tunnel
  fi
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
    set_env ADMIN_PASSWORD ""
    echo "Ready."
    if grep -q "^COMPOSE_PROFILES='tunnel'" .env; then
      echo "Everyone uses the public link set in Cloudflare (protect it with Cloudflare Access: docs/DEPLOY.md §3)."
    else
      echo "Public link not set yet: docs/DEPLOY.md §2."
    fi
    echo "Emergency access inside the office (no internet): https://$(hostname).local/ (certificate: docs/DEPLOY.md §6)"
    exit 0
  fi
  sleep 2
done
echo "The app did not answer; see: docker compose logs app migrate caddy"; exit 1
