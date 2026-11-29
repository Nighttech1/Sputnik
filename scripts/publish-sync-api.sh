#!/usr/bin/env bash
# Install the tested sync change in the running service and retain the existing environment.
set -euo pipefail
release=$1
[[ $release =~ ^[0-9]{14}-[a-f0-9]{8}$ ]]
unit=sputnik.service
pid=$(systemctl show "$unit" --property=MainPID --value)
test "$pid" -gt 1
root=$(readlink -f "/proc/$pid/cwd")
server=$(python3 - "$root" "$pid" <<'PY'
import sys
from pathlib import Path
root=Path(sys.argv[1])
args=Path('/proc',sys.argv[2],'cmdline').read_bytes().split(b'\0')
candidates=[root / a.decode() for a in args if Path(a.decode()).name=='server.js']
candidates.append(root / 'server.js')
for path in candidates:
    if path.is_file() and "app.put('/api/sync'" in path.read_text():
        print(path.resolve())
        break
else:
    raise SystemExit('Cannot identify running Sputnik API entry point')
PY
)
delta="/tmp/sputnik-api-$release.diff"
full_delta="/tmp/sputnik-api-full-$release.diff"
backup="/var/backups/sputnik/api-$release.js"
tmp=$(mktemp "$(dirname "$server")/.sputnik-sync-XXXXXX.js")
trap 'rm -f -- "$tmp" "$delta" "$full_delta" "/tmp/publish-api-$release.sh" "/tmp/task-completion-$release.mjs" "/tmp/objective-titles-$release.mjs"' EXIT
for module in objective-titles task-completion; do
  helper="$(dirname "$server")/$module-v1.mjs"
  source="/tmp/$module-$release.mjs"
  node --check "$source"
  if [ -e "$helper" ]; then
    cmp -- "$source" "$helper"
  else
    install -m 644 "$source" "$helper"
  fi
done
if patch --silent --dry-run --force --reverse --fuzz=0 "$server" "$delta"; then exit 0; fi
# The complete patch also installs revision notifications on older servers.
if patch --silent --dry-run --batch --forward --fuzz=0 "$server" "$full_delta"; then
  delta_to_apply=$full_delta
else
  delta_to_apply=$delta
fi
patch --reject-file=- --silent --batch --forward --fuzz=0 -o "$tmp" "$server" "$delta_to_apply"
node --check "$tmp"
install -m 600 "$server" "$backup"
chmod --reference="$server" "$tmp"
chown --reference="$server" "$tmp"
mv -f "$tmp" "$server"
if systemctl restart "$unit" && curl -fsS --retry 15 --retry-all-errors --retry-delay 1 --max-time 8 'https://sputnik.nighttech.ru/api/sync' -o /dev/null; then
  echo "API_RELEASE=$release"
else
  cp "$backup" "$server"
  systemctl restart "$unit"
  exit 1
fi
