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
