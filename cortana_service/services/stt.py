from __future__ import annotations

import os
import tempfile
from pathlib import Path

import httpx


class SttError(Exception):
    pass


def transcribe_voice_file(file_path: str | Path, *, language: str = "ru") -> str:
    api_key = os.environ.get("OPENAI_API_KEY")
    if not api_key:
        raise SttError("OPENAI_API_KEY не задан — голосовые недоступны")

    path = Path(file_path)
    if not path.exists():
        raise SttError("Файл голосового не найден")

    base_url = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    with path.open("rb") as audio_file:
        with httpx.Client(timeout=120.0) as client:
            response = client.post(
                f"{base_url}/audio/transcriptions",
                headers={"Authorization": f"Bearer {api_key}"},
                data={"model": "whisper-1", "language": language},
                files={"file": (path.name, audio_file, "application/octet-stream")},
            )
    if response.status_code >= 400:
        raise SttError(f"Whisper API: {response.status_code} {response.text[:200]}")
    payload = response.json()
    text = (payload.get("text") or "").strip()
    if not text:
        raise SttError("Не удалось распознать речь")
    return text


async def download_telegram_file(bot_token: str, file_path: str) -> Path:
    url = f"https://api.telegram.org/file/bot{bot_token}/{file_path}"
    suffix = Path(file_path).suffix or ".ogg"
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    tmp.close()
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.get(url)
        if response.status_code >= 400:
            raise SttError("Не удалось скачать голосовое из Telegram")
        Path(tmp.name).write_bytes(response.content)
    return Path(tmp.name)
