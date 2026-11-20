#!/bin/bash
set -euo pipefail
id="$1"
[[ "$id" =~ ^[0-9]{14}$ ]] || exit 2
backup=/var/backups/sputnik/cortana-$id
mkdir -m 700 "$backup"
tar -czf "$backup/code.tgz" -C /opt/sputnik cortana_service cortana_rag
python3 - "$backup" <<'PY'
import sqlite3,sys
from pathlib import Path
p=Path('/var/lib/sputnik/cortana/data/checkpoints.sqlite')
if p.exists():
 c=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
 c.backup(sqlite3.connect(sys.argv[1]+'/checkpoints.sqlite'))
PY
systemctl stop cortana-bot
rollback() {
 tar -xf "$backup/code.tgz" -C /opt/sputnik
 systemctl start cortana-bot
}
trap rollback ERR
tar -xf "/tmp/cortana-$id.tgz" -C /opt/sputnik
/opt/sputnik/bot-venv/bin/pip install -q -r /opt/sputnik/cortana_service/requirements.lock.txt
/opt/sputnik/bot-venv/bin/pip check
/opt/sputnik/cortana-venv/bin/python -m compileall -q /opt/sputnik/cortana_rag
/opt/sputnik/bot-venv/bin/python -m compileall -q /opt/sputnik/cortana_service
systemctl start cortana-bot
sleep 3
systemctl is-active --quiet cortana-bot
trap - ERR
rm -f "/tmp/cortana-$id.tgz" "/tmp/publish-cortana-$id.sh"
echo 'Cortana code published; Telegram connectivity must be checked separately.'
