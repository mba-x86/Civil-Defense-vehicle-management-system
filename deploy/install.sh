#!/usr/bin/env bash
# Installs and starts the system on Ubuntu Server 24.04 or 26.04 LTS. Run from the project folder:
#   sudo ./deploy/install.sh
# Safe to run again (also after an update from the USB-backup version: it adds the new backup settings and the clock service).
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $EUID -eq 0 ]] || { echo "run with sudo"; exit 1; }
. deploy/lib.sh

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  apt-get update
  apt-get install -y docker.io docker-compose-v2
fi
command -v avahi-daemon >/dev/null || apt-get install -y avahi-daemon   # <server-name>.local on the office network
systemctl enable --now docker avahi-daemon
# The server's name on the network (office address: https://pcd-support-units-server.local/).
SERVER_NAME=${SERVER_NAME:-pcd-support-units-server}
if [[ "$(hostname)" != "$SERVER_NAME" ]]; then
  hostnamectl set-hostname "$SERVER_NAME"
  systemctl restart avahi-daemon
  echo "Server name set to $SERVER_NAME"
fi

if [[ ! -f .env ]]; then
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
  set_env SITE_HOSTS "$(hostname).local, localhost"   # pcd-support-units-server.local
  if [[ -n "$token" ]]; then
    set_env CLOUDFLARE_TUNNEL_TOKEN "$token"
    set_env COMPOSE_PROFILES tunnel
  fi

  echo
  echo "Backups: a second physical disk (mounted, e.g. /mnt/backup) keeps the local copy. Enter its folder, or Enter for ./backups"
  echo "(same disk as the data: NOT a real protection)."
  read -rp "Backup folder: " bdir
  [[ -n "$bdir" ]] && set_env BACKUP_DIR "$bdir"
  echo "Off-site backup (survives fire/theft): a restic repository URL such as s3:s3.amazonaws.com/bucket/cdvms, b2:bucket:cdvms,"
  echo "sftp:user@host:/path or rest:https://host/path. Credentials go in .env afterwards (docs/DEPLOY.md §8). Enter to skip."
  read -rp "Off-site repository: " remote
  [[ -n "$remote" ]] && set_env BACKUP_REMOTE_REPO "$remote"
  echo "Is this a RECOVERY of an existing system (you already have its backup password)? [y/N]"
  read -rp "> " rec
  if [[ "$rec" == [yY]* ]]; then
    read -rsp "Existing backup password (RESTIC_PASSWORD): " rp; echo
    set_env RESTIC_PASSWORD "$rp"
    echo "Now restore the data: sudo ./deploy/restore.sh --from remote   (docs/DEPLOY.md §10). Continuing with a fresh install first."
  fi
fi

# New (or upgraded) installs: the backup password. Generated once and shown once.
if [[ -z "$(get_env RESTIC_PASSWORD)" ]]; then
  rp=$(rnd 40)
  set_env RESTIC_PASSWORD "$rp"
  show_restic_box "$rp"
fi
unset rp

mkdir -p data/postgres data/files data/caddy data/status data/secrets
chown 1001:1001 data/files
chmod 755 data/status
chmod 700 data/secrets
check_backup_disk

# Server clock (Asia/Hebron, chrony) and its status file for the dashboard.
NTP_LAN_SERVER=$(get_env NTP_LAN_SERVER) ./deploy/clock.sh

# The system starts with the server (systemd service), whatever Docker does after a power cut.
dir=$(pwd)
sed "s|__DIR__|$dir|g" deploy/cdvms.service > /etc/systemd/system/cdvms.service
systemctl daemon-reload
systemctl enable cdvms.service

# Watchdog: brings the system back by itself after a power cut or crash, and rolls back a version that does not work.
dir=$(pwd)
for u in cdvms-watchdog.service cdvms-watchdog.timer; do sed "s|__DIR__|$dir|g" "deploy/$u" > "/etc/systemd/system/$u"; done
chmod +x deploy/watchdog.sh
systemctl daemon-reload
systemctl enable --now cdvms-watchdog.timer

# The old monthly USB copy is gone: remove its timer if this server had it.
systemctl disable --now cdvms-usb-backup.timer 2>/dev/null || true
rm -f /etc/systemd/system/cdvms-usb-backup.service /etc/systemd/system/cdvms-usb-backup.timer

docker compose up -d --build
echo "Waiting for the app..."
for _ in $(seq 60); do
  if curl -fsSk https://localhost/api/health >/dev/null 2>&1; then
    # The version that just started is the first one the watchdog can come back to.
    docker tag cdvms-app cdvms-app:good 2>/dev/null || true
    # The admin password is only needed for the first start.
    set_env ADMIN_PASSWORD ""
    echo "Ready."
    if grep -q "^COMPOSE_PROFILES='tunnel'" .env; then
      echo "Everyone uses the public link set in Cloudflare (protect it with Cloudflare Access: docs/DEPLOY.md §3)."
    else
      echo "Public link not set yet: docs/DEPLOY.md §2."
    fi
    echo "Emergency access inside the office (no internet): https://$(hostname).local/ (certificate: docs/DEPLOY.md §6)"
    [[ -n "$(get_env BACKUP_REMOTE_REPO)" ]] || echo "REMINDER: no off-site backup yet; the dashboard warns until BACKUP_REMOTE_REPO is set (docs/DEPLOY.md §8)."
    exit 0
  fi
  sleep 2
done
echo "The app did not answer; see: docker compose logs app migrate caddy"; exit 1
