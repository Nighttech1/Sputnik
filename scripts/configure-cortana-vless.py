"""Install an isolated Telegram-only VLESS client on the Cortana host."""

import json
import os
import subprocess
import sys
import tempfile
import time
import uuid
from zipfile import ZipFile
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlsplit

UNIT = "cortana-vless.service"
BOT_UNIT = "cortana-bot.service"
PROXY = "socks5://127.0.0.1:19187"


def client_config(link):
    try:
        url = urlsplit(link)
        params = dict(parse_qsl(url.query, keep_blank_values=True))
        if url.scheme != "vless" or not url.hostname or not url.port:
            raise ValueError
        identity = str(uuid.UUID(unquote(url.username or "")))
    except ValueError:
        raise SystemExit("The configured secret is not a usable VLESS URL.") from None

    transport = params.get("type", "tcp")
    security = params.get("security", "none")
    user = {"id": identity, "encryption": params.get("encryption", "none")}
    if params.get("flow"):
        user["flow"] = params["flow"]

    stream = {"network": {"tcp": "raw", "splithttp": "xhttp"}.get(transport, transport),
              "security": security}
    if stream["network"] == "raw":
        if params.get("headerType", "none") != "none":
            raise SystemExit("VLESS TCP headers need a provider-generated Xray client configuration.")
    elif stream["network"] == "ws":
        stream["wsSettings"] = {"path": params.get("path") or "/", "host": params.get("host", "")}
    elif stream["network"] == "grpc":
        stream["grpcSettings"] = {"serviceName": params.get("serviceName", ""),
                                  "authority": params.get("authority", ""),
                                  "multiMode": params.get("mode") == "multi"}
    elif stream["network"] == "xhttp":
        settings = {"path": params.get("path") or "/", "host": params.get("host", ""),
                    "mode": params.get("mode") or "auto"}
        if params.get("extra"):
            try:
                settings["extra"] = json.loads(params["extra"])
            except ValueError:
                raise SystemExit("The VLESS XHTTP extra settings are invalid.") from None
        stream["xhttpSettings"] = settings
    else:
        raise SystemExit("The VLESS transport is unsupported by this installer.")

    if security == "reality":
        if not params.get("pbk") or not params.get("sni"):
            raise SystemExit("The REALITY link is missing its public key or server name.")
        stream["realitySettings"] = {
            "serverName": params["sni"],
            "fingerprint": params.get("fp") or "chrome",
            "password": params["pbk"],
            "shortId": params.get("sid", ""),
            "spiderX": params.get("spx", ""),
        }
        if params.get("pqv"):
            stream["realitySettings"]["mldsa65Verify"] = params["pqv"]
    elif security == "tls":
        stream["tlsSettings"] = {"serverName": params.get("sni") or url.hostname}
        if params.get("fp"):
            stream["tlsSettings"]["fingerprint"] = params["fp"]
        if params.get("alpn"):
            stream["tlsSettings"]["alpn"] = params["alpn"].split(",")
    else:
        raise SystemExit("The VPN link must use TLS or REALITY.")

    return {
        "log": {"loglevel": "none"},
        "inbounds": [{"tag": "bot", "listen": "127.0.0.1", "port": 19187,
                      "protocol": "socks", "settings": {"auth": "noauth", "udp": False}}],
        "outbounds": [{"tag": "deny", "protocol": "blackhole"},
                      {"tag": "telegram", "protocol": "vless", "streamSettings": stream,
                       "settings": {"vnext": [{"address": url.hostname, "port": url.port,
                                               "users": [user]}]}}],
        "routing": {"rules": [{"type": "field", "inboundTag": ["bot"],
                               "domain": ["full:api.telegram.org"], "port": "443",
                               "outboundTag": "telegram"}]},
    }


def execute(*args, check=True):
    return subprocess.run(args, check=check, stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL).returncode


def atomic(path, data, mode):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp.write(data)
        temp.flush()
        os.fchmod(temp.fileno(), mode)
    os.replace(temp.name, path)


def main():
    config = client_config(sys.stdin.readline().strip())
    binary = Path("/opt/sputnik/cortana-xray")
    config_file = Path("/etc/sputnik-cortana-vless.json")
    service = Path("/etc/systemd/system") / UNIT
    dropin = Path("/etc/systemd/system/cortana-bot.service.d/90-cortana-vless.conf")
    dropin.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
    unit = """[Unit]
Description=Sputnik Cortana VLESS tunnel
After=network-online.target
Wants=network-online.target

[Service]
User=sputnik
Group=sputnik
LoadCredential=xray.json:/etc/sputnik-cortana-vless.json
ExecStart=/opt/sputnik/cortana-xray run -config ${CREDENTIALS_DIRECTORY}/xray.json
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
"""
    override = f"""[Unit]
Wants={UNIT}
After={UNIT}

[Service]
Environment=TELEGRAM_PROXY_URL={PROXY}
"""
    old = {path: (path.read_bytes(), path.stat().st_mode & 0o777) if path.exists() else None
           for path in (binary, config_file, service, dropin)}
    had_proxy = execute("systemctl", "is-active", "--quiet", UNIT, check=False) == 0
    journal = subprocess.check_output(
        ["journalctl", "-u", BOT_UNIT, "--since", "48 hours ago", "--no-pager", "-o", "cat"],
        text=True, errors="replace",
    )
    print("Recent bot journal entries:", len(journal.splitlines()),
          "| network errors:", journal.count("TelegramNetworkError"), flush=True)
    stage = "install"
    bot_restarted = False
    try:
        with ZipFile(sys.argv[1]) as archive:
            atomic(binary, archive.read("xray"), 0o755)
        atomic(config_file, json.dumps(config).encode(), 0o600)
        atomic(service, unit.encode(), 0o644)
        stage = "configuration validation"
        execute(str(binary), "run", "-test", "-config", str(config_file))
        execute("systemctl", "daemon-reload")
        execute("systemctl", "restart", UNIT)
        stage = "Telegram connectivity through VLESS"
        for _ in range(3):
            if execute("curl", "-sS", "--max-time", "10", "--socks5-hostname", "127.0.0.1:19187",
                       "https://api.telegram.org/", check=False) == 0:
                break
            time.sleep(2)
        else:
            raise RuntimeError
        stage = "Telegram bot identity through VLESS"
        probe = """import asyncio,os
from aiogram import Bot
from aiogram.client.session.aiohttp import AiohttpSession
import cortana_service.bot.main
async def main():
    async with Bot(os.environ['TELEGRAM_BOT_TOKEN'],session=AiohttpSession(timeout=15,proxy=os.environ['TELEGRAM_PROXY_URL'])) as bot:
        await bot.get_me()
asyncio.run(main())
"""
        subprocess.run(["runuser", "-u", "sputnik", "--", "/opt/sputnik/bot-venv/bin/python", "-c", probe],
                       cwd="/opt/sputnik", env=dict(os.environ, TELEGRAM_PROXY_URL=PROXY,
                       CORTANA_CHECKPOINT_DB=":memory:"), stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, check=True)
        stage = "bot restart"
        atomic(dropin, override.encode(), 0o644)
        execute("systemctl", "daemon-reload")
        bot_restarted = True
        execute("systemctl", "restart", BOT_UNIT)
        time.sleep(3)
        execute("systemctl", "is-active", "--quiet", BOT_UNIT)
        execute("systemctl", "is-active", "--quiet", UNIT)
        execute("systemctl", "enable", UNIT)
        print("Cortana is active. Telegram Bot API getMe passed through the VLESS tunnel.", flush=True)
    except Exception:
        execute("systemctl", "stop", UNIT, check=False)
        for path, previous in old.items():
            if previous is None:
                path.unlink(missing_ok=True)
            else:
                atomic(path, *previous)
        execute("systemctl", "daemon-reload", check=False)
        if had_proxy:
            execute("systemctl", "restart", UNIT, check=False)
        if bot_restarted:
            execute("systemctl", "restart", BOT_UNIT, check=False)
        raise SystemExit(f"Failed at {stage}. Previous setup restored.") from None


if __name__ == "__main__":
    main()
