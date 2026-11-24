"""Report only status counters, approximate body size, and sync rejection reasons."""
import collections
import datetime as dt
import glob
import re
import subprocess
import os
import json
from urllib.request import Request, urlopen
from urllib.error import HTTPError
cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=6)
counts = collections.Counter()
for path in glob.glob('/var/log/nginx/*access*.log') + glob.glob('/var/log/nginx/*access*.log.1'):
    with open(path, errors='replace') as inp:
        for line in inp:
            m = re.search(r'\[([^\]]+)\] "(GET|PUT) /api/sync(?:\?[^ ]*)? HTTP/[^"]+" (\d+) (\d+)',line)
            if not m: continue
            date=dt.datetime.strptime(m[1],'%d/%b/%Y:%H:%M:%S %z')
            if date < cutoff: continue
            agent='mobile' if re.search(r'Android|iPhone|Mobile',line,re.I) else 'desktop/other'
            counts[agent,m[2],m[3]]+=1
print('SYNC_HTTP_6H',dict(counts))
r=subprocess.run(['journalctl','-u','sputnik.service','--since','6 hours ago','-o','cat'],capture_output=True,text=True)
print('SYNC_BACKEND_6H',{s:r.stdout.count(s) for s in ['stale PUT','rejected shrink','rejected empty','PayloadTooLarge','too large','SQLITE_FULL','SYNC_STALE']})
# Same read route and credential configuration as the production web build.
try:
    with urlopen(Request('https://sputnik.nighttech.ru/api/sync',headers={'Accept':'application/json','Cache-Control':'no-cache'}),timeout=20) as response:
        raw=response.read(); data=json.loads(raw)
        print('WEB_READ',response.status,'bytes',len(raw),'revision',data.get('syncRevision'),'proofs',bool(data.get('sectionVersions')),'calendar_count',len(data.get('calendar_events',[])))
except HTTPError as exc: print('WEB_READ_HTTP',exc.code)
except Exception as exc: print('WEB_READ_ERROR',type(exc).__name__)
