"""Scheduled briefs for Telegram (C-20 / C-114)."""

from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone

from cortana_service.bot.schedule_checklist import load_schedule, render_schedule

logger = logging.getLogger(__name__)


def _parse_times(raw: str) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for part in (raw or "").split(","):
        part = part.strip()
        if not part or ":" not in part:
            continue
        h, m = part.split(":", 1)
        try:
            hour, minute = int(h), int(m)
        except ValueError:
            continue
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            out.append((hour, minute))
    return out


def briefs_are_enabled() -> bool:
    """Gate for scheduled (cron) briefs. Manual /brief ignores this."""
    try:
        from cortana_service.services.user_settings import get_briefs_enabled

        return get_briefs_enabled()
    except Exception:
        return True


async def brief_scheduler_loop(bot, chat_id: int | str) -> None:
    """Fire build_brief at BRIEF_TIMES (Europe/Moscow wall clock)."""
    times = _parse_times(os.environ.get("BRIEF_TIMES", "08:00,21:00"))
    if not times:
        logger.info("BRIEF_TIMES empty — scheduler idle")
        return
    tz = timezone(timedelta(hours=3))
    sent_today: set[str] = set()
    logger.info("Brief scheduler armed for %s -> chat %s", times, chat_id)
    while True:
        now = datetime.now(tz)
        day_key = now.strftime("%Y-%m-%d")
        # reset markers at midnight
        sent_today = {k for k in sent_today if k.startswith(day_key)}
        for hour, minute in times:
            stamp = f"{day_key}-{hour:02d}:{minute:02d}"
            if stamp in sent_today:
                continue
            if now.hour == hour and now.minute == minute:
                if not briefs_are_enabled():
                    sent_today.add(stamp)
                    logger.info("Brief skipped (paused) %s", stamp)
                    continue
                try:
                    plan = await asyncio.to_thread(load_schedule)
                    text, keyboard = render_schedule(plan, brief=True)
                    await bot.send_message(chat_id, text, reply_markup=keyboard)
                    sent_today.add(stamp)
                    logger.info("Brief sent %s", stamp)
                except Exception:
                    logger.exception("Brief send failed")
        await asyncio.sleep(30)
