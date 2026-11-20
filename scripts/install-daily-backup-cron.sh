#!/usr/bin/env bash
# Installs daily cron job for Sputnik backup script.
#
# Usage:
#   bash scripts/install-daily-backup-cron.sh [hour] [minute]
# Example:
#   bash scripts/install-daily-backup-cron.sh 3 15

set -euo pipefail

ROOT_DIR="${ROOT_DIR:-/root/Sputnik}"
SCRIPT_PATH="${SCRIPT_PATH:-$ROOT_DIR/scripts/server-daily-backup.sh}"
BACKUP_LOG="${BACKUP_LOG:-$ROOT_DIR/backups/daily-backup.log}"
HOUR="${1:-3}"
MINUTE="${2:-15}"

if ! [[ "$HOUR" =~ ^[0-9]{1,2}$ ]] || ! [[ "$MINUTE" =~ ^[0-9]{1,2}$ ]]; then
  echo "ERROR: hour/minute must be numeric."
  exit 1
fi

if (( HOUR < 0 || HOUR > 23 || MINUTE < 0 || MINUTE > 59 )); then
  echo "ERROR: hour must be 0-23 and minute must be 0-59."
  exit 1
fi

mkdir -p "$(dirname "$BACKUP_LOG")"
chmod +x "$SCRIPT_PATH"

CRON_LINE="$MINUTE $HOUR * * * $SCRIPT_PATH >> $BACKUP_LOG 2>&1"
TMP_CRON="$(mktemp)"
trap 'rm -f "$TMP_CRON"' EXIT

crontab -l 2>/dev/null | awk '!/server-daily-backup\.sh/' > "$TMP_CRON" || true
echo "$CRON_LINE" >> "$TMP_CRON"
crontab "$TMP_CRON"

echo "OK: daily backup cron installed: $CRON_LINE"
