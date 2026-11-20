#!/bin/bash
set -euo pipefail
release="$1"
[[ "$release" =~ ^[0-9]{14}-[a-f0-9]{8}$ ]] || exit 2
web=/var/www/sputnik.nighttech.ru
dest=/opt/sputnik/releases/$release
mkdir -p "$dest" /var/backups/sputnik
python3 - "$release" <<'PY'
import sqlite3,sys
from pathlib import Path
p=Path('/var/lib/sputnik/sputnik_data.db')
if not p.exists(): raise SystemExit('Missing database: refusing deploy')
s=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
s.backup(sqlite3.connect('/var/backups/sputnik/pre-web-'+sys.argv[1]+'.db'))
PY
tar -xf "/tmp/sputnik-$release.tar.gz" -C "$dest"
test -s "$dest/index.html"
chmod -R a+rX "$dest"
if [ -d "$web" ] && [ ! -L "$web" ]; then
 # Only an empty web root may be converted without an explicit migration.
 rmdir "$web"
fi
previous=$(readlink "$web" || true)
ln -s "$dest" "$web.next"
mv -Tf "$web.next" "$web"
if ! curl -fsS -H 'Host: sputnik.nighttech.ru' http://127.0.0.1:83/ >/dev/null; then
 if [ -n "$previous" ]; then ln -s "$previous" "$web.rollback"; mv -Tf "$web.rollback" "$web"; fi
 exit 1
fi
rm -f "/tmp/sputnik-$release.tar.gz" "/tmp/publish-sputnik-$release.sh"
echo "WEB_RELEASE=$release"
