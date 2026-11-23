"""Create and validate a daily snapshot of the live Sputnik SQLite database."""

import json
import os
import re
import sqlite3
import tempfile
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

DATABASE = Path('/var/lib/sputnik/sputnik_data.db')
DESTINATION = Path('/var/backups/sputnik/daily')
STATUS = Path('/var/lib/sputnik-daily-backup/status.json')
RETAIN = 14
SNAPSHOT_NAME = re.compile(r'sputnik-\d{4}-\d{2}-\d{2}\.sqlite')


def publish_status(path, data):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            os.fchmod(stream.fileno(), 0o644)
            json.dump(data, stream)
            stream.flush()
            os.fsync(stream.fileno())
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)


def backup(source, destination, status):
    now = datetime.now(ZoneInfo('Europe/Moscow'))
    snapshot = destination / f'sputnik-{now.date().isoformat()}.sqlite'
    with tempfile.NamedTemporaryFile(dir=destination, delete=False) as f:
        temporary = Path(f.name)
    try:
        with closing(sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)) as live:
            with closing(sqlite3.connect(temporary)) as target:
                live.backup(target, pages=256)
                if target.execute('PRAGMA integrity_check(1)').fetchone() != ('ok',):
                    raise RuntimeError('SQLite integrity check failed')
                if not target.execute('SELECT EXISTS(SELECT 1 FROM sync_data)').fetchone()[0]:
                    raise RuntimeError('The snapshot has no Sputnik sync records')
        with temporary.open('rb') as stream:
            os.fsync(stream.fileno())
        temporary.replace(snapshot)
    finally:
        temporary.unlink(missing_ok=True)

    snapshots = sorted(path for path in destination.iterdir()
                       if SNAPSHOT_NAME.fullmatch(path.name) and path.is_file() and not path.is_symlink())
    for old in snapshots[:-RETAIN]:
        old.unlink()
    metadata = {
        'lastBackupAt': datetime.now(ZoneInfo('Europe/Moscow')).isoformat(timespec='seconds'),
        'file': snapshot.name,
        'bytes': snapshot.stat().st_size,
        'integrity': 'ok',
        'retained': min(RETAIN, len(snapshots)),
        'retain': RETAIN,
    }
    publish_status(status, metadata)
    return metadata


if __name__ == '__main__':
    print(json.dumps(backup(DATABASE, DESTINATION, STATUS)))
