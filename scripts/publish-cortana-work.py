"""Install the dedicated Work gateway using the token on stdin."""

import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path


def run(*args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL)


def status(url, token=None):
    headers = {"x-api-password": token} if token else {}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=12) as response:
            return response.status
    except urllib.error.HTTPError as exc:
        return exc.code


def main():
    token = sys.stdin.readline().strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
        raise SystemExit("Use a random URL-safe Work token with 32 to 128 characters.")
    source = Path(sys.argv[1])
    package = Path("/opt/sputnik/cortana_service")
    settings = Path("/etc/sputnik-cortana-work.env")
    service = Path("/etc/systemd/system/sputnik-cortana-work.service")
    target = package / "work_gateway.py"
    unit = """[Unit]
Description=Sputnik Cortana Work gateway
After=network.target sputnik.service

[Service]
Type=simple
User=sputnik
Group=sputnik
WorkingDirectory=/opt/sputnik
EnvironmentFile=-/opt/sputnik/cortana_service/.env
EnvironmentFile=/etc/sputnik-cortana-work.env
Environment=NO_PROXY=127.0.0.1,localhost,::1
ExecStart=/opt/sputnik/bot-venv/bin/python -m cortana_service.work_gateway
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
"""
    sites = set()
    for path in Path("/etc/nginx/sites-enabled").iterdir():
        if path.is_file():
            sites.add(path.resolve())
    choices = []
    marker = "location ^~ /cortana-work/"
    for path in sites:
        content = path.read_text()
        for block in re.finditer(r"(?m)^\s*server\s*\{[\s\S]*?(?=^\s*server\s*\{|\Z)", content):
            if re.search(r"server_name\s+sputnik\.nighttech\.ru\s*;", block[0]) and re.search(
                r"listen\s+[^;\n]*\b443\b", block[0]
            ):
                choices.append((path, content, block.start(), block[0]))
    if len(choices) != 1:
        raise SystemExit("Cannot unambiguously locate the Sputnik HTTPS vhost. No changes made.")
    site, old_site, offset, block = choices[0]
    end = offset + block.index("{") + 1
    location = """
    location ^~ /cortana-work/ {
        client_max_body_size 8m;
        proxy_pass http://127.0.0.1:9187/;
        proxy_set_header X-Api-Password $http_x_api_password;
        proxy_read_timeout 20s;
    }
"""
    new_site = old_site if marker in block else old_site[:end] + "\n" + location + old_site[end:]
    previous = {path: path.read_bytes() if path.exists() else None for path in (settings, service, target)}
    was_active = subprocess.call(["systemctl", "is-active", "--quiet", "sputnik-cortana-work.service"]) == 0
    try:
        target.write_bytes(source.read_bytes())
        fd = os.open(settings, os.O_WRONLY | os.O_TRUNC | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "w") as file:
            os.fchmod(file.fileno(), 0o600)
            file.write(f"CORTANA_WORK_API_TOKEN={token}\n")
        service.write_text(unit)
        run("systemctl", "daemon-reload")
        run("systemctl", "restart", "sputnik-cortana-work.service")
        run("systemctl", "is-active", "--quiet", "sputnik-cortana-work.service")
        site.write_text(new_site)
        run("nginx", "-t")
        run("systemctl", "reload", "nginx")
        endpoint = "https://sputnik.nighttech.ru/cortana-work/api/cortana/context"
        if status(endpoint) != 401 or status(endpoint, token) != 200:
            raise RuntimeError("Authenticated Work endpoint checks failed.")
        run("systemctl", "enable", "sputnik-cortana-work.service")
        print("Work endpoint verified: HTTP 401 without a token and HTTP 200 with its token.")
    except Exception:
        site.write_text(old_site)
        run("systemctl", "stop", "sputnik-cortana-work.service")
        for path, contents in previous.items():
            if contents is None:
                path.unlink(missing_ok=True)
            else:
                path.write_bytes(contents)
        run("systemctl", "daemon-reload")
        if was_active:
            run("systemctl", "start", "sputnik-cortana-work.service")
        run("nginx", "-t")
        run("systemctl", "reload", "nginx")
        raise SystemExit("Work gateway activation failed. Previous configuration restored.") from None


if __name__ == "__main__":
    main()
