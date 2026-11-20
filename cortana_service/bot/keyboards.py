"""Telegram keyboards for Cortana."""

from __future__ import annotations

from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
)

MENU_BRIEF = "📋 Бриф"
MENU_SCHEDULE = "📅 Расписание"
MENU_FORM_SCHEDULE = "🗓 Сформировать расписание"
MENU_PROMPT = "🧠 Промт"
MENU_PORTRAIT = "🪞 Портрет"
MENU_CALENDAR = "📆 Календарь"
MENU_BRIEFS_PAUSE = "⏸ Брифы пауза"
MENU_BRIEFS_RESUME = "▶️ Брифы вкл"

MENU_LABELS = (
    MENU_BRIEF,
    MENU_SCHEDULE,
    MENU_FORM_SCHEDULE,
    MENU_PROMPT,
    MENU_PORTRAIT,
    MENU_CALENDAR,
    MENU_BRIEFS_PAUSE,
    MENU_BRIEFS_RESUME,
)


def briefs_toggle_label(briefs_enabled: bool = True) -> str:
    """Label reflecting current state: pause when on, resume when off."""
    return MENU_BRIEFS_PAUSE if briefs_enabled else MENU_BRIEFS_RESUME


def main_menu_keyboard(briefs_enabled: bool | None = None) -> ReplyKeyboardMarkup:
    if briefs_enabled is None:
        try:
            from cortana_service.services.user_settings import get_briefs_enabled

            briefs_enabled = get_briefs_enabled()
        except Exception:
            briefs_enabled = True
    toggle = briefs_toggle_label(bool(briefs_enabled))
    return ReplyKeyboardMarkup(
        keyboard=[
            [
                KeyboardButton(text=MENU_BRIEF),
                KeyboardButton(text=MENU_SCHEDULE),
                KeyboardButton(text=MENU_PROMPT),
            ],
            [
                KeyboardButton(text=MENU_FORM_SCHEDULE),
            ],
            [
                KeyboardButton(text=MENU_PORTRAIT),
            ],
            [
                KeyboardButton(text=MENU_CALENDAR),
                KeyboardButton(text=toggle),
            ],
        ],
        resize_keyboard=True,
        is_persistent=True,
        input_field_placeholder="Напиши или выбери кнопку…",
    )


def proposal_keyboard(proposal_id: str) -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(text="✅ Применить", callback_data=f"approve:{proposal_id}"),
                InlineKeyboardButton(text="✏️ Скорректировать", callback_data=f"correct:{proposal_id}"),
                InlineKeyboardButton(text="❌ Отменить", callback_data=f"reject:{proposal_id}"),
            ]
        ]
    )


def match_menu_action(text: str | None) -> str | None:
    """Return brief|schedule|form_schedule|prompt|portrait|calendar|briefs_toggle or None."""
    if not text:
        return None
    t = text.strip().lower()
    for label, action in (
        (MENU_BRIEF.lower(), "brief"),
        (MENU_FORM_SCHEDULE.lower(), "form_schedule"),
        (MENU_SCHEDULE.lower(), "schedule"),
        (MENU_PROMPT.lower(), "prompt"),
        (MENU_PORTRAIT.lower(), "portrait"),
        (MENU_CALENDAR.lower(), "calendar"),
        (MENU_BRIEFS_PAUSE.lower(), "briefs_toggle"),
        (MENU_BRIEFS_RESUME.lower(), "briefs_toggle"),
    ):
        if t == label:
            return action
    if t in ("бриф", "brief"):
        return "brief"
    if "сформировать расписание" in t or t in ("form_schedule", "сформировать"):
        return "form_schedule"
    if t in ("расписание", "schedule"):
        return "schedule"
    if t in ("промт", "промпт", "prompt"):
        return "prompt"
    if t in ("портрет", "portrait", "психпортрет", "/portrait", "/портрет"):
        return "portrait"
    if t in ("календарь", "calendar", "вставить ссылку на календарь"):
        return "calendar"
    if "бриф" in t and ("пауз" in t or "выкл" in t or "стоп" in t):
        return "briefs_toggle"
    if "бриф" in t and ("вкл" in t or "запуск" in t or "resume" in t):
        return "briefs_toggle"
    return None
