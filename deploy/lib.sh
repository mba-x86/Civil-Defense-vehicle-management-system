#!/usr/bin/env bash
# Shared helpers for install.sh and update.sh (sourced, not run). Expects the current directory to be the project folder.

rnd() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }

# Writes KEY='value' into .env (adds the line when missing). Single quotes stop Docker Compose from expanding $ in passwords.
set_env() {
  if grep -q "^$1=" .env; then
    K="$1" V="$2" awk 'BEGIN { FS = OFS = "=" } $1 == ENVIRON["K"] { print ENVIRON["K"] "='"'"'" ENVIRON["V"] "'"'"'"; next } { print }' .env > .env.tmp
  else
    { cat .env; printf "%s='%s'\n" "$1" "$2"; } > .env.tmp
  fi
  mv .env.tmp .env && chmod 600 .env
}
get_env() { grep "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | sed "s/^'//; s/'\$//"; }

# Printed once, when RESTIC_PASSWORD is created: it is the only key to the backups.
show_restic_box() {
  cat <<BOX

  +------------------------------------------------------------------------------+
  |  BACKUP PASSWORD (RESTIC_PASSWORD). Write it down NOW, on paper.             |
  |                                                                              |
  |      $1
  |                                                                              |
  |  Without it the backups cannot be opened, and if the server is lost its      |
  |  .env (which also holds this password) is lost too.                          |
  |  Keep the paper in a sealed envelope OFF the server (safe, manager's office).|
  |  It is shown only this once.                                                 |
  +------------------------------------------------------------------------------+

BOX
  read -rp "Press Enter after you have written it down: " _
}

# Warns when the backup folder is on the same disk as ./data (then a disk failure loses both).
check_backup_disk() {
  local bd; bd=$(get_env BACKUP_DIR); bd=${bd:-./backups}
  mkdir -p "$bd" data
  touch "$bd/.cdvms-backup-disk"   # marker: the backup container refuses to write if it is missing (disk not mounted)
  local a b; a=$(stat -c %d data); b=$(stat -c %d "$bd")
  if [[ "$a" == "$b" ]] || ! mountpoint -q "$(df --output=target "$bd" | tail -1)" 2>/dev/null; then
    echo
    echo "WARNING: backups ($bd) are on the SAME disk as the data. A disk failure would destroy both."
    echo "         Attach a second physical disk, mount it (e.g. /mnt/backup) and set BACKUP_DIR in .env (docs/DEPLOY.md §8)."
    echo
  fi
}
