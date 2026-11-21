"""Fair access to the shared Telegram keep-alive connection."""
from __future__ import annotations
import asyncio
import logging
logger = logging.getLogger(__name__)
class SerialTelegramRequests:
    def __init__(self):
        self._lock = asyncio.Lock()
    async def __call__(self, make_request, bot, method):
        async with self._lock:
            result = await make_request(bot, method)
            if type(method).__name__ != 'GetUpdates':
                logger.info('Telegram request completed: %s', type(method).__name__)
            return result


def split_message(text: str, limit: int = 3500) -> list[str]:
    raw = (text or "").strip() or "Я тут. Напиши ещё раз, что разобрать."
    if len(raw) <= limit:
        return [raw]
    parts: list[str] = []
    buf = ""
    for line in raw.splitlines(keepends=True):
        if len(buf) + len(line) > limit and buf:
            parts.append(buf.strip())
            buf = ""
        if len(line) > limit:
            for i in range(0, len(line), limit):
                parts.append(line[i : i + limit].strip())
            continue
        buf += line
    if buf.strip():
        parts.append(buf.strip())
    return parts or ["Я тут. Напиши ещё раз, что разобрать."]
