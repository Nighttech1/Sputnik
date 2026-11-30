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
dir=$(dirname "$server")
stage=$(mktemp -d "$dir/.sputnik-sync-XXXXXX")
trap 'rm -rf -- "$stage"; rm -f -- "$delta" "$full_delta" "/tmp/publish-api-$release.sh" "/tmp/task-completion-$release.mjs" "/tmp/objective-titles-$release.mjs"' EXIT

# Preflight every change before touching the running installation.
changed=()
for module in objective-titles task-completion; do
  name="$module-v1.mjs"
  source="/tmp/$module-$release.mjs"
  node --check "$source"
  if [ -e "$dir/$name" ]; then
    if cmp -s -- "$source" "$dir/$name"; then continue; fi
    # Only replace the published C-183 helper. Preserve unknown local modifications.
    if [[ "$module" != task-completion ]] ||
       [[ $(sha256sum < "$dir/$name" | cut -d' ' -f1) != 4aea7b3a4bf9f4940f15775c4676830c9d97c81077db1c5eb62e25a15e824d6c ]]; then
      echo "Unexpected installed version of $name" >&2
      exit 1
    fi
    cp -p -- "$dir/$name" "$stage/old-$name"
  fi
  install -m 644 "$source" "$stage/$name"
  changed+=("$name")
done

if ! patch --silent --dry-run --force --reverse --fuzz=0 "$server" "$delta"; then
  if patch --silent --dry-run --batch --forward --fuzz=0 "$server" "$full_delta"; then
    delta_to_apply=$full_delta
  else
    delta_to_apply=$delta
  fi
  name=$(basename "$server")
  patch --reject-file=- --silent --batch --forward --fuzz=0 -o "$stage/$name" "$server" "$delta_to_apply"
  node --check "$stage/$name"
  install -m 600 "$server" "$backup"
  cp -p -- "$server" "$stage/old-$name"
  chmod --reference="$server" "$stage/$name"
  chown --reference="$server" "$stage/$name"
  changed+=("$name")
fi

if (( ${#changed[@]} == 0 )); then exit 0; fi
applied=()
rollback() {
  for name in "${applied[@]}"; do
    if [ -e "$stage/old-$name" ]; then
      mv -f -- "$stage/old-$name" "$dir/$name"
    else
      rm -f -- "$dir/$name"
    fi
  done
  systemctl restart "$unit"
}
for name in "${changed[@]}"; do
  if ! mv -f -- "$stage/$name" "$dir/$name"; then rollback; exit 1; fi
  applied+=("$name")
done
if systemctl restart "$unit" && curl -fsS --retry 15 --retry-all-errors --retry-delay 1 --max-time 8 'https://sputnik.nighttech.ru/api/sync' -o /dev/null; then
  echo "API_RELEASE=$release"
else
  rollback
  exit 1
fi
