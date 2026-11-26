import collections
import json
import sqlite3
from pathlib import Path
from urllib.parse import urlsplit, unquote
from urllib.request import urlopen

site = 'https://sputnik.nighttech.ru'
web = Path('/var/www/sputnik.nighttech.ru')
def photo(s):
    return s.get('image') or s.get('imageUrl') or ''

def kind(x):
    if not isinstance(x,str): return type(x).__name__
    if not x: return 'empty'
    if x.startswith('data:'): return x[:40].split(',')[0]
    parts=urlsplit(x)
    if parts.scheme or parts.netloc: return parts.scheme+':'+str(parts.hostname)
    return 'local/'+('/'.join(Path(parts.path).parts[:-1]).strip('/') or '.')

def summary(rows):
    return dict(collections.Counter(kind(photo(s)) for s in rows))
with urlopen(site+'/api/sync',timeout=15) as response: spheres=json.load(response)['spheres']
print('LIVE',len(spheres),summary(spheres))
with_images=[k for s in spheres for k in s if any(w in k.lower() for w in ['photo','image','cover','icon','picture'])]
print('FIELD_COUNTS',dict(collections.Counter(with_images)))
backups=sorted(Path('/var/backups/sputnik').rglob('*.db'),key=lambda x:x.stat().st_mtime,reverse=True)
seen=set()
for p in backups[:150]:
    try:
        with sqlite3.connect(p.as_uri()+'?mode=ro',uri=True) as db:
            row=db.execute("select value from sync_data where key='spheres'").fetchone()
            info=summary(json.loads(row[0]))
        key=str(info)
        if key not in seen: print('BACKUP',p.name,info);seen.add(key)
    except (sqlite3.Error, TypeError): pass
releases=list(Path('/opt/sputnik/releases').glob('*'))
for s in spheres:
    x=photo(s)
    if not isinstance(x,str) or not x or x.startswith('data:'): continue
    u=urlsplit(x)
    if u.hostname not in (None,'sputnik.nighttech.ru') or u.scheme not in ('','http','https'): continue
    path=Path(unquote(u.path).lstrip('/'))
    if '..' in path.parts: continue
    original=next((r/path for r in sorted(releases,reverse=True) if (r/path).is_file()),None)
    if original:
        with original.open('rb') as inp: print('ORIGINAL',path.suffix,inp.read(16).hex(),original.stat().st_size)
    group=str(path.parent)
    print('FILE',group,path.suffix,'current', (web/path).is_file(),'old-releases',sum((r/path).is_file() for r in releases))
    try:
        with urlopen(site+'/'+u.path.lstrip('/'),timeout=6) as r: print('HTTP',r.status,r.headers.get_content_type(),'signature',r.read(8).hex())
    except Exception as exc: print('HTTP_ERROR',type(exc).__name__)
print('SPUTNIK_ROOTS',[p.name for p in Path('/var/www').glob('*sputnik*')])
