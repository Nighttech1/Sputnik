#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"

other_timers=$(systemctl list-timers --all --no-legend --no-pager | awk '{for (i=1;i<=NF;i++) if ($i ~ /\.timer$/) print $i}' |
  awk 'tolower($0) ~ /sputnik/ && tolower($0) ~ /back/ && $0 != "sputnik-daily-backup.timer"')
if [[ -n "$other_timers" ]]; then
  printf 'An existing Sputnik backup timer needs to be checked: %s\n' "$other_timers" >&2
  exit 1
fi

install -d -m 0700 /var/backups/sputnik/daily
install -d -m 0755 /var/lib/sputnik-daily-backup
mkdir -p /usr/local/libexec
install -m 0644 sputnik-daily-backup.py /usr/local/libexec/sputnik-daily-backup.py
install -m 0644 sputnik-daily-backup.service sputnik-daily-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start sputnik-daily-backup.service
systemctl enable --now sputnik-daily-backup.timer
systemctl is-active --quiet sputnik-daily-backup.timer
systemctl show sputnik-daily-backup.timer -p UnitFileState -p ActiveState -p NextElapseUSecRealtime
cat /var/lib/sputnik-daily-backup/status.json
