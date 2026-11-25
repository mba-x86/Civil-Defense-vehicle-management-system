#!/usr/bin/env bash
# Monthly copy of the backups to a USB drive labelled CDVMS-BACKUP (systemd timer cdvms-usb-backup.timer).
# Makes a fresh backup first, copies backups/ and .env, keeps 12 months on the drive, then unmounts it.
#   Manual run: sudo systemctl start cdvms-usb-backup   (log: journalctl -u cdvms-usb-backup)
set -euo pipefail
cd "$(dirname "$0")/.."
LABEL=${USB_LABEL:-CDVMS-BACKUP}
MNT=/mnt/cdvms-usb

dev=$(blkid -L "$LABEL" || true)
if [[ -z "$dev" ]]; then
  echo "USB drive labelled $LABEL is not plugged in; nothing copied." >&2
  exit 1
fi

docker compose exec -T backup bash /backup.sh now

mkdir -p "$MNT"
mountpoint -q "$MNT" || mount "$dev" "$MNT"
trap 'sync; umount "$MNT" 2>/dev/null || true' EXIT

dest="$MNT/cdvms"
mkdir -p "$dest/backups"
rsync -rt --ignore-existing backups/ "$dest/backups/"
install -m 600 .env "$dest/env-$(date +%Y-%m).txt"
find "$dest/backups" -mindepth 1 -maxdepth 1 -type d -mtime +365 -exec rm -rf {} +
find "$dest" -maxdepth 1 -name 'env-*.txt' -mtime +365 -delete
date '+%Y-%m-%d %H:%M' > "$dest/LAST-COPY.txt"
echo "Copied to $LABEL ($dev): $(du -sh "$dest" | cut -f1) on the drive, $(df -h --output=avail "$MNT" | tail -1 | tr -d ' ') free."
