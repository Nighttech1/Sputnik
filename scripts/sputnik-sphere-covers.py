"""Keep VPS-hosted sphere covers across releases without copying planner data."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tempfile
from urllib.parse import quote, unquote, urlsplit
from urllib.request import Request, urlopen

SITE = 'https://sputnik.nighttech.ru'
DATABASE = Path('/var/lib/sputnik/sputnik_data.db')
RELEASES = Path('/opt/sputnik/releases')
SHARED = Path('/opt/sputnik/shared')
WEB = Path('/var/www/sputnik.nighttech.ru')


def cover_paths():
    with sqlite3.connect(DATABASE.as_uri() + '?mode=ro', uri=True) as db:
        row = db.execute("SELECT value FROM sync_data WHERE key='spheres'").fetchone()
    if not row:
        raise ValueError('Missing spheres in the planner database')
    paths = set()
    for sphere in json.loads(row[0]):
        source = sphere.get('image') or sphere.get('imageUrl')
        if not isinstance(source, str):
            continue
        url = urlsplit(source)
        if url.scheme not in ('', 'https', 'http') or url.hostname not in (None, 'sputnik.nighttech.ru'):
            continue
        path = Path(unquote(url.path).lstrip('/'))
        if path.parts[:2] == ('images', 'vps') and len(path.parts) > 2 and '..' not in path.parts:
            paths.add(path)
    return sorted(paths)


def image_type(header):
    if header.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if header[:4] == b'RIFF' and header[8:12] == b'WEBP':
        return 'image/webp'
    if header.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if header.startswith((b'GIF87a', b'GIF89a')):
        return 'image/gif'
    if header[4:8] == b'ftyp' and header[8:12] in (b'avif', b'avis'):
        return 'image/avif'
    return None


def usable(root, path):
    file = (root / path).resolve()
    if file.is_relative_to(root.resolve()) and file.is_file():
        with file.open('rb') as stream:
            if image_type(stream.read(16)):
                return file


def copy_image(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and source.samefile(target):
        return
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as tmp:
        name = Path(tmp.name)
    try:
        shutil.copyfile(source, name)
        name.chmod(0o644)
        os.replace(name, target)
    finally:
        name.unlink(missing_ok=True)


def prepare(paths, release):
    previous = sorted((r for r in RELEASES.iterdir() if r.is_dir() and r != release),
                      key=lambda r: r.stat().st_mtime, reverse=True)
    for i, path in enumerate(paths, 1):
        for root in (release, WEB, SHARED, *previous):
            source = usable(root, path)
            if source:
                break
        else:
            raise ValueError(f'No original file for cover {i} of {len(paths)}')
        copy_image(source, SHARED / path)
        copy_image(SHARED / path, release / path)


def verify(paths, release):
    for i, path in enumerate(paths, 1):
        original = (release / path).read_bytes()
        request = Request(SITE + '/' + quote(path.as_posix()), headers={'Cache-Control': 'no-cache'})
        with urlopen(request, timeout=10) as response:
            served = response.read()
            mime = response.headers.get_content_type()
            # Old uploads can have a JPEG filename and WebP bytes. Keep their
            # original URL and file. Browsers decode the image from its bytes.
            if (not mime.startswith('image/') or not image_type(served[:16]) or
                    hashlib.sha256(served).digest() != hashlib.sha256(original).digest()):
                raise ValueError(f'Cover {i}/{len(paths)}: HTTP {response.status}, {mime}, '
                                 f'{len(served)} served bytes, {len(original)} expected')


if __name__ == '__main__':
    action, dest = sys.argv[1:]
    paths = cover_paths()
    {'prepare': prepare, 'verify': verify}[action](paths, Path(dest))
    print(f'Sphere cover files {action}: {len(paths)}')
