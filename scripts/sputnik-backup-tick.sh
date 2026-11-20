#!/usr/bin/env bash
# C-159: hourly tick — copy sputnik_data.db if backup frequency due.
# Crontab example: 0 * * * * /var/lib/sputnik/scripts/sputnik-backup-tick.sh >> /var/lib/sputnik/backup-tick.log 2>&1

set -euo pipefail

DATA_DIR="${DATA_DIR:-/var/lib/sputnik}"
DB_PATH="${SPUTNIK_DB_PATH:-$DATA_DIR/sputnik_data.db}"
# Prefer host-level config; fall back to memory_storage (API writes here on VPS)
if [[ -n "${BACKUP_CONFIG_PATH:-}" ]]; then
  CFG_PATH="$BACKUP_CONFIG_PATH"
elif [[ -f "$DATA_DIR/backup_config.json" ]]; then
  CFG_PATH="$DATA_DIR/backup_config.json"
else
  CFG_PATH="$DATA_DIR/memory_storage/backup_config.json"
fi
RETENTION_DEFAULT=14

if [[ ! -f "$DB_PATH" ]]; then
  echo "WARN: DB missing $DB_PATH"
  exit 0
fi

freq="24h"
last=""
retain="$RETENTION_DEFAULT"
if [[ -f "$CFG_PATH" ]]; then
  freq="$(python3 - <<PY
import json
try:
  c=json.load(open("$CFG_PATH"))
  print(c.get("frequency") or "24h")
except Exception:
  print("24h")
PY
)"
  last="$(python3 - <<PY
import json
try:
  c=json.load(open("$CFG_PATH"))
  print(c.get("lastBackupAt") or "")
except Exception:
  print("")
PY
)"
  retain="$(python3 - <<PY
import json
try:
  c=json.load(open("$CFG_PATH"))
  print(int(c.get("retain") or 14))
except Exception:
  print(14)
PY
)"
fi

if [[ "$freq" == "off" ]]; then
  echo "skip: frequency=off"
  exit 0
fi

hours=24
case "$freq" in
  6h) hours=6 ;;
  12h) hours=12 ;;
  24h) hours=24 ;;
  *) hours=24 ;;
esac

due="$(python3 - <<PY
from datetime import datetime, timezone, timedelta
last="$last".strip()
hours=int("$hours")
now=datetime.now(timezone.utc)
if not last:
  print("yes"); raise SystemExit
try:
  # accept Z or offset
  s=last.replace("Z","+00:00")
  prev=datetime.fromisoformat(s)
  if prev.tzinfo is None:
    prev=prev.replace(tzinfo=timezone.utc)
except Exception:
  print("yes"); raise SystemExit
print("yes" if now - prev >= timedelta(hours=hours) else "no")
PY
)"

if [[ "$due" != "yes" ]]; then
  echo "skip: not due (freq=$freq last=$last)"
  exit 0
fi

stamp="$(date -u +%Y%m%d-%H%M%S)"
dest="$DATA_DIR/sputnik_data.db.bak.$stamp"
cp -a "$DB_PATH" "$dest"
echo "OK: wrote $dest"

# update lastBackupAt
python3 - <<PY
import json, os
from datetime import datetime, timezone
p="$CFG_PATH"
cfg={}
if os.path.exists(p):
  try: cfg=json.load(open(p))
  except Exception: cfg={}
cfg["frequency"]=cfg.get("frequency") or "$freq"
cfg["retain"]=int(cfg.get("retain") or $retain)
cfg["lastBackupAt"]=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
open(p,"w").write(json.dumps(cfg, indent=2)+"\n")
PY

# retain last N dated baks (plus keep named historical)
python3 - <<PY
import glob, os
data_dir="$DATA_DIR"
retain=int("$retain")
files=sorted(glob.glob(os.path.join(data_dir, "sputnik_data.db.bak.20*")))
# only timestamped YYYYMMDD-HHMMSS (len after prefix)
keep=[]
for f in files:
  base=os.path.basename(f)
  # sputnik_data.db.bak.YYYYMMDD-HHMMSS
  suf=base.replace("sputnik_data.db.bak.","")
  if len(suf)>=15 and suf[8]=="-":
    keep.append(f)
keep=sorted(keep)
drop=keep[:-retain] if len(keep)>retain else []
for f in drop:
  try:
    os.remove(f)
    print("pruned", f)
  except Exception as e:
    print("prune fail", f, e)
PY
